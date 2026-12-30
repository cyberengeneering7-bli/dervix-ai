import { useState, useEffect, useCallback, useRef, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { Switch, Route, Router as WouterRouter, useSearch, useLocation } from "wouter";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Toaster } from "@/components/ui/toaster";
import { TooltipProvider } from "@/components/ui/tooltip";
import { ThemeProvider } from "@/components/theme-provider";
import NotFound from "@/pages/not-found";
import { HomePage } from "@/pages/home";
import { ProjectsPage } from "@/pages/projects";
import { Panel, PanelGroup, PanelResizeHandle } from "react-resizable-panels";
import Editor, { type OnMount } from "@monaco-editor/react";
import {
  Play, SquareTerminal, Trash2, Moon, Sun, Loader2, Monitor, Terminal, Bot,
  Maximize2, X, Check, Save, FolderOpen, LogIn, LogOut, Settings2, FilePlus, Pencil,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useTheme } from "next-themes";
import { LANGUAGES, Language } from "@/lib/snippets";
import { useCodeExecutor } from "@/hooks/use-code-executor";
import { cn } from "@/lib/utils";
import {
  EditorFile,
  INITIAL_FILES,
  createFile,
  LANGUAGE_EXTENSIONS,
} from "@/lib/files";
import { FileSidebar } from "@/components/file-sidebar";
import { FileTypeIcon } from "@/components/file-type-icon";
import { DrevixMark } from "@/components/drevix-mark";
import { useIsMobile } from "@/hooks/use-mobile";
import { AiChatSidebar } from "@/components/ai-chat-sidebar";
import { AuthProvider, useAuth } from "@/hooks/use-auth";
import { LoginScreen, SplashScreen } from "@/components/login-screen";
import { createProject, getProject, updateProject } from "@/lib/projects";

const queryClient = new QueryClient();

type HistoryEntry = {
  timestamp: Date;
  type: "success" | "error" | "info";
  text: string;
};

const LANGUAGE_BY_EXTENSION = Object.entries(LANGUAGE_EXTENSIONS) as Array<[Language, string]>;

function getLanguageForFilename(name: string): Language | undefined {
  const extension = name.split(".").pop()?.toLowerCase();
  return LANGUAGE_BY_EXTENSION.find(([, ext]) => ext === extension)?.[0];
}

function getFilenameForLanguage(name: string, oldLanguage: Language, newLanguage: Language): string {
  const oldSuffix = `.${LANGUAGE_EXTENSIONS[oldLanguage]}`;
  const newExtension = LANGUAGE_EXTENSIONS[newLanguage];

  if (name.toLowerCase().endsWith(oldSuffix)) {
    return `${name.slice(0, -oldSuffix.length)}.${newExtension}`;
  }
  if (!name.includes(".")) {
    return `${name}.${newExtension}`;
  }
  return name;
}

function normalizeFilename(name: string, language: Language): string {
  const trimmed = name.trim();
  return trimmed.includes(".") ? trimmed : `${trimmed}.${LANGUAGE_EXTENSIONS[language]}`;
}

function normalizeProjectPath(path: string): string {
  const parts: string[] = [];
  for (const part of path.replace(/\\/g, "/").split("/")) {
    if (!part || part === ".") continue;
    if (part === "..") {
      parts.pop();
    } else {
      parts.push(part);
    }
  }
  return parts.join("/");
}

function resolveProjectPath(requestPath: string, fromFile: string): string {
  const cleanPath = decodeURIComponent(requestPath.split(/[?#]/)[0]).replace(/^\/+/, "");
  if (!cleanPath || /^(?:[a-z]+:|\/\/)/i.test(requestPath)) return "";
  if (requestPath.startsWith("/")) return normalizeProjectPath(cleanPath);

  const basePath = normalizeProjectPath(fromFile).split("/");
  basePath.pop();
  return normalizeProjectPath([...basePath, cleanPath].join("/"));
}

function getProjectFile(
  requestPath: string,
  fromFile: string,
  editorFiles: EditorFile[]
): EditorFile | undefined {
  const resolvedPath = resolveProjectPath(requestPath, fromFile).toLowerCase();
  if (!resolvedPath) return undefined;

  const exact = editorFiles.find(
    (file) => normalizeProjectPath(file.name).toLowerCase() === resolvedPath
  );
  if (exact) return exact;

  // AI-generated projects sometimes omit the folder prefix in HTML links.
  const basename = resolvedPath.split("/").pop();
  return basename
    ? editorFiles.find(
        (file) => normalizeProjectPath(file.name).split("/").pop()?.toLowerCase() === basename
      )
    : undefined;
}

function getAssetMimeType(name: string): string {
  const extension = name.split(".").pop()?.toLowerCase();
  return {
    svg: "image/svg+xml",
    png: "image/png",
    jpg: "image/jpeg",
    jpeg: "image/jpeg",
    gif: "image/gif",
    webp: "image/webp",
    json: "application/json",
    txt: "text/plain",
    woff: "font/woff",
    woff2: "font/woff2",
    ttf: "font/ttf",
  }[extension ?? ""] ?? "text/plain";
}

function fileToDataUrl(file: EditorFile): string {
  return `data:${getAssetMimeType(file.name)};charset=utf-8,${encodeURIComponent(file.code)}`;
}

function inlineCss(
  css: string,
  cssFile: EditorFile,
  editorFiles: EditorFile[],
  stack = new Set<string>()
): string {
  const fileKey = normalizeProjectPath(cssFile.name).toLowerCase();
  if (stack.has(fileKey)) return "";
  const nextStack = new Set(stack).add(fileKey);

  let result = css.replace(
    /@import\s+(?:url\(\s*)?["']?([^"')\s]+)["']?\s*\)?\s*([^;]*);/gi,
    (statement, href, media) => {
      const importedFile = getProjectFile(href, cssFile.name, editorFiles);
      if (!importedFile) return statement;
      const importedCss = inlineCss(importedFile.code, importedFile, editorFiles, nextStack);
      return media.trim() ? `@media ${media.trim()} {\n${importedCss}\n}` : importedCss;
    }
  );

  result = result.replace(
    /url\(\s*(["']?)([^"')]+)\1\s*\)/gi,
    (value, quote, assetPath) => {
      if (/^(?:data:|https?:|\/\/|#|blob:)/i.test(assetPath.trim())) return value;
      const asset = getProjectFile(assetPath.trim(), cssFile.name, editorFiles);
      return asset ? `url("${fileToDataUrl(asset)}")` : value;
    }
  );

  return result;
}

function inlineJavaScript(
  code: string,
  jsFile: EditorFile,
  editorFiles: EditorFile[],
  stack = new Set<string>()
): string {
  const fileKey = normalizeProjectPath(jsFile.name).toLowerCase();
  if (stack.has(fileKey)) return "";
  const nextStack = new Set(stack).add(fileKey);

  // Support the common side-effect module form used by small browser games.
  return code.replace(
    /^\s*import\s+["']([^"']+)["'];?\s*$/gm,
    (statement, importPath) => {
      const importedFile = getProjectFile(importPath, jsFile.name, editorFiles);
      return importedFile
        ? inlineJavaScript(importedFile.code, importedFile, editorFiles, nextStack)
        : statement;
    }
  );
}

function buildHtmlPreview(source: string, entryFile: EditorFile, editorFiles: EditorFile[]): string {
  let preview = source.replace(/<link\b([^>]*)>/gi, (tag, attributes) => {
    const hrefMatch = attributes.match(/\bhref\s*=\s*(["'])([^"']+)\1/i);
    const relMatch = attributes.match(/\brel\s*=\s*(["'])([^"']+)\1/i);
    if (!hrefMatch || !/(?:stylesheet|\.css(?:[?#]|$))/i.test(`${relMatch?.[2] ?? ""} ${hrefMatch[2]}`)) {
      return tag;
    }

    const cssFile = getProjectFile(hrefMatch[2], entryFile.name, editorFiles);
    return cssFile
      ? `<style data-inlined-from="${hrefMatch[2]}">\n${inlineCss(cssFile.code, cssFile, editorFiles)}\n</style>`
      : tag;
  });

  preview = preview.replace(
    /<style\b([^>]*)>([\s\S]*?)<\/style>/gi,
    (tag, attributes, css) => `<style${attributes}>${inlineCss(css, entryFile, editorFiles)}</style>`
  );

  preview = preview.replace(
    /<script\b([^>]*)>([\s\S]*?)<\/script>/gi,
    (tag, attributes, inlineCode) => {
      const srcMatch = attributes.match(/\bsrc\s*=\s*(["'])([^"']+)\1/i);
      if (!srcMatch) return tag;

      const jsFile = getProjectFile(srcMatch[2], entryFile.name, editorFiles);
      if (!jsFile) return tag;

      const inlineAttributes = attributes.replace(
        /\s+src\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/i,
        ""
      );
      return `<script${inlineAttributes}>\n${inlineJavaScript(jsFile.code, jsFile, editorFiles)}\n</script>`;
    }
  );

  preview = preview.replace(
    /\b(src|poster)\s*=\s*(["'])([^"']+)\2/gi,
    (attribute, name, quote, assetPath) => {
      if (/^(?:data:|https?:|\/\/|#|blob:|javascript:)/i.test(assetPath.trim())) return attribute;
      const asset = getProjectFile(assetPath.trim(), entryFile.name, editorFiles);
      return asset ? `${name}=${quote}${fileToDataUrl(asset)}${quote}` : attribute;
    }
  );

  preview = preview.replace(
    /\bstyle\s*=\s*(["'])([\s\S]*?)\1/gi,
    (attribute, quote, styles) =>
      `style=${quote}${inlineCss(styles, entryFile, editorFiles)}${quote}`
  );

  return preview;
}

async function copyClipboardText(text: string): Promise<void> {
  try {
    await navigator.clipboard.writeText(text);
    return;
  } catch {
    const textarea = document.createElement("textarea");
    textarea.value = text;
    textarea.setAttribute("readonly", "");
    textarea.style.position = "fixed";
    textarea.style.opacity = "0";
    document.body.appendChild(textarea);
    textarea.select();
    document.execCommand("copy");
    textarea.remove();
  }
}

function SaveDialog({
  open,
  value,
  isSaving,
  onChange,
  onConfirm,
  onClose,
}: {
  open: boolean;
  value: string;
  isSaving: boolean;
  onChange: (v: string) => void;
  onConfirm: () => void;
  onClose: () => void;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (open) setTimeout(() => inputRef.current?.select(), 50);
  }, [open]);

  if (!open) return null;

  return createPortal(
    <div
      style={{ position: "fixed", inset: 0, zIndex: 99998, background: "rgba(0,0,0,0.6)" }}
      onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}
    >
      <div
        style={{
          position: "absolute",
          top: "50%",
          left: "50%",
          transform: "translate(-50%,-50%)",
          background: "hsl(var(--card))",
          border: "1px solid hsl(var(--border))",
          borderRadius: 16,
          padding: "28px 32px",
          width: 380,
          boxShadow: "0 24px 64px rgba(0,0,0,0.4)",
        }}
      >
        <h2 style={{ margin: "0 0 6px", fontWeight: 700, fontSize: 18, color: "hsl(var(--foreground))" }}>
          Save Project
        </h2>
        <p style={{ margin: "0 0 18px", fontSize: 14, color: "hsl(var(--muted-foreground))" }}>
          Give your project a name to save it.
        </p>
        <input
          ref={inputRef}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") onConfirm();
            if (e.key === "Escape") onClose();
          }}
          placeholder="My Project"
          style={{
            width: "100%",
            boxSizing: "border-box",
            background: "hsl(var(--background))",
            border: "1px solid hsl(var(--border))",
            borderRadius: 8,
            padding: "8px 12px",
            fontSize: 14,
            color: "hsl(var(--foreground))",
            outline: "none",
            marginBottom: 16,
          }}
        />
        <div style={{ display: "flex", gap: 8, justifyContent: "flex-end" }}>
          <button
            onClick={onClose}
            style={{
              padding: "7px 16px",
              borderRadius: 8,
              border: "1px solid hsl(var(--border))",
              background: "transparent",
              color: "hsl(var(--muted-foreground))",
              cursor: "pointer",
              fontSize: 14,
              fontWeight: 500,
            }}
          >
            Cancel
          </button>
          <button
            onClick={onConfirm}
            disabled={!value.trim() || isSaving}
            style={{
              padding: "7px 16px",
              borderRadius: 8,
              border: "none",
              background: "hsl(var(--primary))",
              color: "hsl(var(--primary-foreground))",
              cursor: value.trim() && !isSaving ? "pointer" : "not-allowed",
              opacity: value.trim() && !isSaving ? 1 : 0.5,
              fontSize: 14,
              fontWeight: 600,
              display: "flex",
              alignItems: "center",
              gap: 6,
            }}
          >
            {isSaving ? "Saving…" : "Save"}
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}

function CodeRunApp() {
  const search = useSearch();
  const [, setLocation] = useLocation();
  const urlParams = new URLSearchParams(search);
  const initialAiPrompt = urlParams.get("prompt") ?? undefined;
  const urlProjectId = urlParams.get("projectId");

  const { user, isAuthenticated, login, logout } = useAuth();
  const { theme, setTheme } = useTheme();
  const [files, setFiles] = useState<EditorFile[]>(INITIAL_FILES);
  const [activeFileId, setActiveFileId] = useState<string>(INITIAL_FILES[0].id);
  const [pendingRenameId, setPendingRenameId] = useState<string | null>(null);
  const [mobileRenameId, setMobileRenameId] = useState<string | null>(null);
  const [mobileRenameValue, setMobileRenameValue] = useState("");
  const mobileRenameInputRef = useRef<HTMLInputElement>(null);
  const pendingCodeRef = useRef<{ fileId: string; code: string } | null>(null);
  const codeUpdateFrameRef = useRef<number | null>(null);
  const latestCodeRef = useRef(new Map<string, string>());
  const { execute, isRunning, result, error, executionTimeMs, clearResult } = useCodeExecutor();
  const isMobile = useIsMobile();
  const [mobileTab, setMobileTab] = useState<"code" | "files" | "chat" | "preview" | "console" | "settings">("code");
  const [chatOpen, setChatOpen] = useState(false);
  const [rightPanel, setRightPanel] = useState<"preview" | "console">("preview");
  const [previewSrc, setPreviewSrc] = useState<string>("");
  const [previewFullscreen, setPreviewFullscreen] = useState(false);
  const [history, setHistory] = useState<HistoryEntry[]>([
    {
      timestamp: new Date(),
      type: "info",
      text: "Welcome to Drevix AI. Select a file and click Run (or Cmd/Ctrl+Enter).",
    },
  ]);

  // Project persistence state
  const [projectId, setProjectId] = useState<string | null>(null);
  const [projectName, setProjectName] = useState<string>("");
  const [showSaveDialog, setShowSaveDialog] = useState(false);
  const [saveInputName, setSaveInputName] = useState("My Project");
  const [isSaving, setIsSaving] = useState(false);
  const [justSaved, setJustSaved] = useState(false);

  // Keep the document title in sync with the project
  useEffect(() => {
    document.title = projectName ? `${projectName} — Drevix AI` : "Drevix AI";
  }, [projectName, projectId]);

  // Load project from URL
  useEffect(() => {
    if (!urlProjectId) return;
    getProject(urlProjectId)
      .then((project) => {
        if (project) {
          setFiles(project.files);
          setActiveFileId(project.files[0]?.id ?? INITIAL_FILES[0].id);
          setProjectId(project.id);
          setProjectName(project.name);
        }
      })
      .catch(() => {});
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const activeFile = files.find((f) => f.id === activeFileId) ?? files[0];

  useEffect(() => {
    if (mobileRenameId !== null && mobileRenameInputRef.current) {
      mobileRenameInputRef.current.focus();
      mobileRenameInputRef.current.select();
    }
  }, [mobileRenameId]);

  const flushPendingCode = useCallback(() => {
    const pending = pendingCodeRef.current;
    if (codeUpdateFrameRef.current !== null) {
      cancelAnimationFrame(codeUpdateFrameRef.current);
      codeUpdateFrameRef.current = null;
    }
    if (!pending) return;

    pendingCodeRef.current = null;
    setFiles((prev) =>
      prev.map((file) => (file.id === pending.fileId ? { ...file, code: pending.code } : file))
    );
  }, []);

  useEffect(() => () => {
    if (codeUpdateFrameRef.current !== null) {
      cancelAnimationFrame(codeUpdateFrameRef.current);
    }
  }, []);

  const handleEditorMount: OnMount = useCallback((editor, monaco) => {
    editor.addAction({
      id: "drevix.selectAll",
      label: "Select All",
      keybindings: [monaco.KeyMod.CtrlCmd | monaco.KeyCode.KeyA],
      contextMenuGroupId: "9_cutcopypaste",
      contextMenuOrder: 5,
      run: (instance: Parameters<OnMount>[0]) => {
        const model = instance.getModel();
        if (!model) return;
        instance.setSelection(model.getFullModelRange());
        instance.focus();
      },
    });

    editor.addAction({
      id: "drevix.copyAll",
      label: "Copy All",
      contextMenuGroupId: "9_cutcopypaste",
      contextMenuOrder: 6,
      run: (instance: Parameters<OnMount>[0]) => {
        const model = instance.getModel();
        if (model) void copyClipboardText(model.getValue());
      },
    });

    editor.addAction({
      id: "drevix.cutAll",
      label: "Cut All",
      contextMenuGroupId: "9_cutcopypaste",
      contextMenuOrder: 7,
      run: (instance: Parameters<OnMount>[0]) => {
        const model = instance.getModel();
        if (!model) return;
        const value = model.getValue();
        void copyClipboardText(value);
        instance.pushUndoStop();
        instance.executeEdits("drevix.cutAll", [{
          range: model.getFullModelRange(),
          text: "",
          forceMoveMarkers: true,
        }]);
        instance.pushUndoStop();
      },
    });

    editor.addAction({
      id: "drevix.paste",
      label: "Paste",
      contextMenuGroupId: "9_cutcopypaste",
      contextMenuOrder: 8,
      run: async (instance: Parameters<OnMount>[0]) => {
        try {
          const text = await navigator.clipboard.readText();
          const selection = instance.getSelection();
          if (!text || !selection) return;
          instance.pushUndoStop();
          instance.executeEdits("drevix.paste", [{
            range: selection,
            text,
            forceMoveMarkers: true,
          }]);
          instance.pushUndoStop();
        } catch {
          // Let Monaco's native clipboard handler try the platform paste menu.
          instance.trigger("drevix", "editor.action.clipboardPasteAction", {});
        }
      },
    });
  }, []);

  const updateActiveFile = useCallback(
    (patch: Partial<Pick<EditorFile, "code" | "language" | "name">>) => {
      setFiles((prev) =>
        prev.map((f) => (f.id === activeFile.id ? { ...f, ...patch } : f))
      );
    },
    [activeFile.id]
  );

  const handleLanguageChange = (newLang: string) => {
    const language = newLang as Language;
    updateActiveFile({
      language,
      name: getFilenameForLanguage(activeFile.name, activeFile.language, language),
    });
  };

  const handleCodeChange = (val: string | undefined) => {
    const code = val ?? "";
    latestCodeRef.current.set(activeFile.id, code);
    pendingCodeRef.current = { fileId: activeFile.id, code };
    if (codeUpdateFrameRef.current === null) {
      codeUpdateFrameRef.current = requestAnimationFrame(() => {
        codeUpdateFrameRef.current = null;
        flushPendingCode();
      });
    }
  };

  const handleRun = useCallback(async () => {
    if (isRunning) return;
    const code = latestCodeRef.current.get(activeFile.id) ?? activeFile.code;
    flushPendingCode();
    const previewFiles = files.map((file) => ({
      ...file,
      code: latestCodeRef.current.get(file.id) ?? file.code,
    }));

    const indexFile = previewFiles.find(
      (file) => normalizeProjectPath(file.name).toLowerCase() === "index.html"
    );
    if (activeFile.language === "svg" && !indexFile) {
      setPreviewSrc(`<!doctype html><html><head><meta name="viewport" content="width=device-width, initial-scale=1"><style>html,body{margin:0;width:100%;height:100%;display:grid;place-items:center;background:#f8fafc}svg{width:min(80vmin,640px);height:min(80vmin,640px)}</style></head><body>${code}</body></html>`);
      setRightPanel("preview");
      setMobileTab("preview");
      return;
    }
    const htmlEntry = activeFile.language === "html"
      ? { ...activeFile, code }
      : indexFile;

    if (htmlEntry) {
      setPreviewSrc(buildHtmlPreview(htmlEntry.code, htmlEntry, previewFiles));
      setRightPanel("preview");
      setMobileTab("preview");
      return;
    }

    setRightPanel("console");
    setMobileTab("console");
    setHistory((prev) => [
      ...prev,
      {
        timestamp: new Date(),
        type: "info",
        text: `Running ${activeFile.name} (${activeFile.language})...`,
      },
    ]);
    await execute(code, activeFile.language);
  }, [execute, activeFile, files, flushPendingCode, isRunning]);

  useEffect(() => {
    if (result) {
      const entries: HistoryEntry[] = [];
      if (result.compile_output) {
        entries.push({
          timestamp: new Date(),
          type: "error",
          text: `Compilation error:\n${result.compile_output}`,
        });
      }
      if (result.stdout) {
        entries.push({ timestamp: new Date(), type: "success", text: result.stdout });
      }
      if (result.stderr) {
        entries.push({ timestamp: new Date(), type: "error", text: result.stderr });
      }
      if (entries.length === 0) {
        entries.push({
          timestamp: new Date(),
          type: "success",
          text: result.code === 0 ? "(no output)" : `Process exited with status ${result.code}`,
        });
      }
      setHistory((prev) => [...prev, ...entries]);
    } else if (error) {
      setHistory((prev) => [
        ...prev,
        { timestamp: new Date(), type: "error", text: error },
      ]);
    }
  }, [result, error]);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key === "Enter") {
        e.preventDefault();
        handleRun();
      }
      if (e.key === "Escape") {
        setPreviewFullscreen(false);
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [handleRun]);

  const handleClear = () => {
    setHistory([]);
    clearResult();
  };

  const handleSave = async () => {
    const pending = pendingCodeRef.current;
    const filesToSave = pending
      ? files.map((file) => (file.id === pending.fileId ? { ...file, code: pending.code } : file))
      : files;
    flushPendingCode();

    if (!isAuthenticated) {
      login();
      return;
    }
    if (projectId) {
      setIsSaving(true);
      try {
        await updateProject(projectId, { files: filesToSave });
      } catch (err) {
        console.error("Save failed:", err);
      }
      setIsSaving(false);
      setJustSaved(true);
      setTimeout(() => setJustSaved(false), 2000);
    } else {
      setSaveInputName(projectName || "My Project");
      setShowSaveDialog(true);
    }
  };

  const handleSaveConfirm = async () => {
    const name = saveInputName.trim();
    if (!name) return;
    const pending = pendingCodeRef.current;
    const filesToSave = pending
      ? files.map((file) => (file.id === pending.fileId ? { ...file, code: pending.code } : file))
      : files;
    flushPendingCode();
    setIsSaving(true);
    try {
      const project = await createProject(name, filesToSave);
      setProjectId(project.id);
      setProjectName(name);
      setJustSaved(true);
      setTimeout(() => setJustSaved(false), 2000);
    } catch (err) {
      console.error("Create failed:", err);
    }
    setIsSaving(false);
    setShowSaveDialog(false);
  };

  const handleFilesGenerated = useCallback(
    (files: Array<{ name: string; content: string; language: string }>) => {
      if (!files.length) return;
      setFiles((prev) => {
        let next = [...prev];
        for (const f of files) {
          const normalizedName = normalizeProjectPath(f.name).toLowerCase();
          const existing = next.find(
            (entry) => normalizeProjectPath(entry.name).toLowerCase() === normalizedName
          );
          const language = getLanguageForFilename(f.name) ?? (
            LANGUAGES.some((item) => item.id === f.language)
              ? f.language as Language
              : "javascript"
          );
          if (existing) {
            next = next.map((e) =>
              e.id === existing.id
                ? { ...e, name: f.name, code: f.content, language }
                : e
            );
          } else {
            const newFile: EditorFile = {
              id: crypto.randomUUID(),
              name: f.name,
              code: f.content,
              language,
            };
            next = [...next, newFile];
          }
        }
        const preferredName = normalizeProjectPath(files[0].name).toLowerCase();
        const preferredFile = next.find(
          (file) => normalizeProjectPath(file.name).toLowerCase() === preferredName
        );
        if (preferredFile) setActiveFileId(preferredFile.id);
        return next;
      });
    },
    []
  );

  const handleCodeGenerated = useCallback((code: string) => {
    const trimmed = code.trimStart();
    const isHtml =
      /^<!doctype\s+html/i.test(trimmed) || /^<html[\s>]/i.test(trimmed);

    if (isHtml) {
      const existing = files.find((f) => f.name === "index.html");
      if (existing) {
        setFiles((prev) =>
          prev.map((f) =>
            f.id === existing.id ? { ...f, code, language: "html" as Language } : f
          )
        );
        setActiveFileId(existing.id);
      } else {
        const newFile: EditorFile = {
          id: crypto.randomUUID(),
          name: "index.html",
          code,
          language: "html",
        };
        setFiles((prev) => [...prev, newFile]);
        setActiveFileId(newFile.id);
      }
    } else {
      updateActiveFile({ code });
    }
  }, [files, updateActiveFile]);

  const handleFileCreate = () => {
    const newFile = createFile(activeFile.language);
    setFiles((prev) => [...prev, newFile]);
    setActiveFileId(newFile.id);
    setPendingRenameId(newFile.id);
    setMobileRenameId(newFile.id);
    setMobileRenameValue(newFile.name);
  };

  const handleFileSelect = (id: string) => {
    flushPendingCode();
    setActiveFileId(id);
  };

  const handleFileRename = (id: string, newName: string) => {
    setFiles((prev) =>
      prev.map((f) => {
        if (f.id !== id) return f;
        const name = normalizeFilename(newName, f.language);
        const language = getLanguageForFilename(name) ?? f.language;
        return { ...f, name, language };
      })
    );
  };

  const commitMobileRename = (id: string) => {
    if (mobileRenameValue.trim()) handleFileRename(id, mobileRenameValue);
    setMobileRenameId(null);
    setMobileRenameValue("");
  };

  const cancelMobileRename = () => {
    setMobileRenameId(null);
    setMobileRenameValue("");
  };

  const handleFileDelete = (id: string) => {
    if (mobileRenameId === id) cancelMobileRename();
    setFiles((prev) => {
      const remaining = prev.filter((f) => f.id !== id);
      if (activeFileId === id && remaining.length > 0) {
        setActiveFileId(remaining[remaining.length - 1].id);
      }
      return remaining;
    });
  };

  const monacoLanguage =
    activeFile.language === "bash"
      ? "shell"
      : activeFile.language === "svg"
        ? "html"
        : activeFile.language;

  const userInitials = user?.firstName
    ? user.firstName[0].toUpperCase()
    : user?.email
    ? user.email[0].toUpperCase()
    : "?";

  return (
    <div
      className={cn(
        "flex flex-col min-h-0 w-full bg-background overflow-hidden",
        isMobile ? "h-dvh" : "h-screen"
      )}
    >
      {isMobile ? (
        /* ── MOBILE LAYOUT ─────────────────────────────────────── */
        <>
          {/* Mobile top bar */}
          <header className="flex-none h-12 border-b flex items-center px-3 gap-2 justify-between bg-card text-card-foreground">
            <button
              onClick={() => setLocation("/")}
              className="flex items-center gap-1.5 text-primary font-bold flex-none hover:opacity-80 transition-opacity"
            >
              <DrevixMark className="w-5 h-5" />
              <span className="text-sm">Drevix AI</span>
            </button>
            {(mobileTab === "files" || mobileTab === "code") && (
              <Select value={activeFile.language} onValueChange={handleLanguageChange}>
                <SelectTrigger
                  className="h-8 text-xs w-[130px] bg-background border-border flex-none"
                  data-testid="select-language"
                >
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {LANGUAGES.map((lang) => (
                    <SelectItem key={lang.id} value={lang.id}>{lang.label}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}
            <Button
              onClick={handleRun}
              disabled={isRunning}
              size="sm"
              className="gap-1.5 h-8 font-semibold text-xs flex-none"
              data-testid="button-run"
            >
              {isRunning
                ? <Loader2 className="w-3.5 h-3.5 animate-spin" />
                : <Play className="w-3.5 h-3.5 fill-current" />}
              {isRunning ? "Running" : "Run"}
            </Button>
          </header>

          {/* Mobile panel area */}
          <div className="flex-1 min-h-0 relative overflow-hidden">

            {/* Editor — always mounted; sits at z-0, panels overlay at z-20 */}
            <div className={cn("absolute inset-0", mobileTab === "code" ? "z-10" : "z-0")}>
              <Editor
                height="100%"
                language={monacoLanguage}
                theme={theme === "dark" ? "vs-dark" : "vs"}
                value={activeFile.code}
                onChange={handleCodeChange}
                        onMount={handleEditorMount}
                options={{
                  minimap: { enabled: false },
                          contextmenu: true,
                          selectionClipboard: false,
                          copyWithSyntaxHighlighting: false,
                  fontSize: 14,
                  fontFamily: "var(--font-mono)",
                  padding: { top: 12, bottom: 12 },
                  scrollBeyondLastLine: false,
                  smoothScrolling: true,
                  cursorBlinking: "smooth",
                }}
              />
            </div>

            {/* Files panel */}
            {mobileTab === "files" && (
              <div className="absolute inset-0 z-20 bg-card flex flex-col">
                <div className="flex items-center justify-between px-4 py-3 border-b">
                  <span className="text-xs font-semibold tracking-widest uppercase text-muted-foreground">Files</span>
                  <button
                    onClick={handleFileCreate}
                    className="p-1.5 rounded text-muted-foreground hover:text-foreground hover:bg-muted transition-colors"
                    title="New file"
                  >
                    <FilePlus className="w-4 h-4" />
                  </button>
                </div>
                <ul className="flex-1 overflow-y-auto py-2 px-2">
                  {files.map((file) => {
                    const isActive = file.id === activeFile.id;
                    const isRenaming = file.id === mobileRenameId;
                    return (
                      <li key={file.id}>
                        <div
                          role="button"
                          tabIndex={0}
                          onClick={() => {
                            if (!isRenaming) {
                              handleFileSelect(file.id);
                              setMobileTab("code");
                            }
                          }}
                          onKeyDown={(e) => {
                            if (e.key === "Enter" && !isRenaming) {
                              handleFileSelect(file.id);
                              setMobileTab("code");
                            }
                          }}
                          className={cn(
                            "flex items-center gap-3 px-3 py-3 rounded-xl cursor-pointer select-none transition-colors",
                            isActive
                              ? "bg-primary/10 text-foreground"
                              : "text-muted-foreground hover:bg-muted/50 hover:text-foreground"
                          )}
                        >
                          {file.name.includes("/") && (
                            <FolderOpen className="h-3.5 w-3.5 flex-none text-muted-foreground/70" />
                          )}
                          <FileTypeIcon language={file.language} className="h-5 w-5" />
                          {isRenaming ? (
                            <input
                              ref={mobileRenameInputRef}
                              value={mobileRenameValue}
                              onChange={(e) => setMobileRenameValue(e.target.value)}
                              onKeyDown={(e) => {
                                if (e.key === "Enter") commitMobileRename(file.id);
                                if (e.key === "Escape") cancelMobileRename();
                                e.stopPropagation();
                              }}
                              onClick={(e) => e.stopPropagation()}
                              className="flex-1 min-w-0 bg-background border border-primary rounded-lg px-2 py-1 text-sm text-foreground outline-none"
                              aria-label={`Rename ${file.name}`}
                            />
                          ) : (
                            <span className="flex-1 min-w-0 truncate font-mono text-sm">{file.name}</span>
                          )}
                          {isRenaming ? (
                            <span className="flex-none flex items-center gap-0.5">
                              <button
                                type="button"
                                className="p-2 rounded-lg text-emerald-500 hover:bg-emerald-500/10"
                                onMouseDown={(e) => e.preventDefault()}
                                onClick={() => commitMobileRename(file.id)}
                                title="Save file name"
                                aria-label="Save file name"
                              >
                                <Check className="w-4 h-4" />
                              </button>
                              <button
                                type="button"
                                className="p-2 rounded-lg text-muted-foreground hover:bg-muted"
                                onMouseDown={(e) => e.preventDefault()}
                                onClick={cancelMobileRename}
                                title="Cancel rename"
                                aria-label="Cancel rename"
                              >
                                <X className="w-4 h-4" />
                              </button>
                            </span>
                          ) : (
                            <button
                              className="p-2 rounded-lg hover:text-foreground text-muted-foreground/50 flex-none"
                              onClick={(e) => {
                                e.stopPropagation();
                                setMobileRenameId(file.id);
                                setMobileRenameValue(file.name);
                              }}
                              title="Rename file"
                              aria-label={`Rename ${file.name}`}
                            >
                              <Pencil className="w-3.5 h-3.5" />
                            </button>
                          )}
                          {files.length > 1 && !isRenaming && (
                            <button
                              className="p-1 rounded hover:text-destructive text-muted-foreground/30 flex-none"
                              onClick={(e) => { e.stopPropagation(); handleFileDelete(file.id); }}
                              title="Delete file"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </li>
                    );
                  })}
                </ul>
              </div>
            )}

            {/* AI Chat panel */}
            {mobileTab === "chat" && (
              <div className="absolute inset-0 z-20">
                <AiChatSidebar
                    className="!w-full !flex-1 !border-r-0"
                  language={activeFile.language}
                  activeFileCode={latestCodeRef.current.get(activeFile.id) ?? activeFile.code}
                  activeFileName={activeFile.name}
                  projectFiles={files.map((file) => ({
                    name: file.name,
                    content: latestCodeRef.current.get(file.id) ?? file.code,
                    language: file.language,
                  }))}
                  onCodeGenerated={(code) => { handleCodeGenerated(code); setMobileTab("code"); }}
                  onFilesGenerated={(generatedFiles) => { handleFilesGenerated(generatedFiles); setMobileTab("code"); }}
                  initialPrompt={initialAiPrompt}
                />
              </div>
            )}

            {/* Preview panel */}
            {mobileTab === "preview" && (
              <div className="absolute inset-0 z-20 bg-white" data-testid="preview-panel">
                {previewSrc ? (
                  <iframe
                    srcDoc={previewSrc}
                    sandbox="allow-scripts allow-same-origin allow-forms allow-modals"
                    className="w-full h-full border-0"
                    title="HTML Preview"
                  />
                ) : (
                  <div className="flex flex-col items-center justify-center h-full gap-3 bg-background">
                    <Monitor className="w-10 h-10 opacity-20 text-muted-foreground" />
                    <p className="text-sm text-muted-foreground/60 text-center px-6">
                      Run an HTML file to see the live preview here.
                    </p>
                  </div>
                )}
              </div>
            )}

            {/* Console panel */}
            {mobileTab === "console" && (
              <div className="absolute inset-0 z-20 bg-[#0a0a0a] flex flex-col" data-testid="console-output">
                <div className="flex items-center justify-between px-4 py-2.5 border-b border-white/[0.06]">
                  <span className="text-xs font-semibold tracking-widest uppercase text-muted-foreground">Console</span>
                  {executionTimeMs !== null && !isRunning && (
                    <span className="text-xs text-muted-foreground/50">{executionTimeMs.toFixed(0)}ms</span>
                  )}
                </div>
                <div className="flex-1 overflow-auto p-4 space-y-2 font-mono text-sm">
                  {history.length === 0 ? (
                    <div className="text-muted-foreground/50 italic">No output yet. Tap Run to execute.</div>
                  ) : (
                    history.map((entry, i) => (
                      <div key={i} className="flex gap-3 leading-relaxed">
                        <span className="text-muted-foreground/40 select-none whitespace-nowrap flex-none text-xs mt-0.5">
                          {entry.timestamp.toLocaleTimeString(undefined, { hour12: false, hour: "2-digit", minute: "2-digit", second: "2-digit" })}
                        </span>
                        <pre className={cn(
                          "whitespace-pre-wrap break-words flex-1 font-mono",
                          entry.type === "error" ? "text-destructive" : entry.type === "info" ? "text-primary/80 italic" : "text-foreground"
                        )}>{entry.text}</pre>
                      </div>
                    ))
                  )}
                  {isRunning && (
                    <div className="flex gap-3 animate-pulse text-muted-foreground">
                      <span className="opacity-0">00:00:00</span>
                      <span>Executing…</span>
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* Settings panel */}
            {mobileTab === "settings" && (
              <div className="absolute inset-0 z-20 bg-background flex flex-col">
                <div className="px-4 py-3 border-b">
                  <span className="text-xs font-semibold tracking-widest uppercase text-muted-foreground">Settings</span>
                </div>
                <div className="flex-1 overflow-auto p-4 flex flex-col gap-3">
                  <button
                    onClick={() => setTheme(theme === "dark" ? "light" : "dark")}
                    className="flex items-center justify-between p-4 rounded-xl bg-card border border-border w-full text-left"
                  >
                    <div>
                      <p className="text-sm font-medium">Appearance</p>
                      <p className="text-xs text-muted-foreground capitalize">{theme} mode</p>
                    </div>
                    {theme === "dark"
                      ? <Sun className="w-4 h-4 text-muted-foreground" />
                      : <Moon className="w-4 h-4 text-muted-foreground" />}
                  </button>

                  <button
                    onClick={handleSave}
                    disabled={isSaving}
                    className={cn(
                      "flex items-center justify-between p-4 rounded-xl bg-card border w-full text-left transition-all",
                      justSaved ? "border-green-500/30 bg-green-500/5" : "border-border"
                    )}
                  >
                    <div>
                      <p className={cn("text-sm font-medium", justSaved && "text-green-500")}>
                        {justSaved ? "Saved!" : "Save Project"}
                      </p>
                      <p className="text-xs text-muted-foreground">
                        {isAuthenticated ? (projectId ? "Save changes" : "Save as new project") : "Log in to save"}
                      </p>
                    </div>
                    {isSaving
                      ? <Loader2 className="w-4 h-4 animate-spin text-muted-foreground" />
                      : <Save className="w-4 h-4 text-muted-foreground" />}
                  </button>

                  {isAuthenticated && (
                    <button
                      onClick={() => setLocation("/projects")}
                      className="flex items-center justify-between p-4 rounded-xl bg-card border border-border w-full text-left"
                    >
                      <div>
                        <p className="text-sm font-medium">My Projects</p>
                        <p className="text-xs text-muted-foreground">View all saved projects</p>
                      </div>
                      <FolderOpen className="w-4 h-4 text-muted-foreground" />
                    </button>
                  )}

                  <button
                    onClick={handleClear}
                    className="flex items-center justify-between p-4 rounded-xl bg-card border border-border w-full text-left"
                  >
                    <div>
                      <p className="text-sm font-medium">Clear Console</p>
                      <p className="text-xs text-muted-foreground">Remove all output history</p>
                    </div>
                    <Trash2 className="w-4 h-4 text-muted-foreground" />
                  </button>

                  <div className="flex items-center justify-between p-4 rounded-xl bg-card border border-border">
                    <div>
                      <p className="text-sm font-medium">Account</p>
                      <p className="text-xs text-muted-foreground">
                        {isAuthenticated ? (user?.firstName ?? user?.email ?? "Logged in") : "Not signed in"}
                      </p>
                    </div>
                    {isAuthenticated ? (
                      <button
                        onClick={logout}
                        className="text-xs text-muted-foreground flex items-center gap-1.5 font-medium px-3 py-1.5 rounded-lg bg-muted"
                      >
                        <LogOut className="w-3.5 h-3.5" />
                        Log out
                      </button>
                    ) : (
                      <button
                        onClick={login}
                        className="text-xs text-primary flex items-center gap-1.5 font-semibold px-3 py-1.5 rounded-lg bg-primary/10"
                      >
                        <LogIn className="w-3.5 h-3.5" />
                        Log in
                      </button>
                    )}
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* Mobile bottom navigation */}
          <nav
            aria-label="Main navigation"
            className="flex-none border-t bg-card"
            style={{ paddingBottom: "env(safe-area-inset-bottom)" }}
          >
            <div className="grid h-16 grid-cols-5">
              {([
                { id: "files" as const, Icon: FolderOpen, label: "Files" },
                { id: "chat" as const, Icon: Bot, label: "AI" },
                { id: "code" as const, Icon: SquareTerminal, label: "Code" },
                { id: "preview" as const, Icon: Monitor, label: "Preview" },
                { id: "settings" as const, Icon: Settings2, label: "Settings" },
              ]).map(({ id, Icon, label }) => (
                <button
                  key={id}
                  onClick={() => setMobileTab(id)}
                  aria-current={mobileTab === id ? "page" : undefined}
                  className={cn(
                    "flex flex-col items-center justify-center gap-0.5 transition-colors",
                    mobileTab === id ? "text-primary" : "text-muted-foreground hover:text-foreground"
                  )}
                >
                  <Icon className="w-5 h-5" />
                  <span className="text-[10px] font-medium">{label}</span>
                </button>
              ))}
            </div>
          </nav>
        </>
      ) : (
        /* ── DESKTOP LAYOUT ─────────────────────────────────────── */
        <>
          {/* Desktop toolbar */}
          <header className="flex-none h-14 border-b flex items-center px-4 justify-between bg-card text-card-foreground">
            <div className="flex items-center gap-4">
              <button
                onClick={() => setLocation("/")}
                className="flex items-center gap-2 text-primary font-bold text-lg tracking-tight hover:opacity-80 transition-opacity"
              >
                <DrevixMark className="w-6 h-6" />
                <span>Drevix AI</span>
              </button>
              <div className="h-6 w-px bg-border mx-2" />
              {!chatOpen && (
                <Select value={activeFile.language} onValueChange={handleLanguageChange}>
                  <SelectTrigger
                    className="w-[180px] bg-background border-border"
                    data-testid="select-language"
                  >
                    <SelectValue placeholder="Select Language" />
                  </SelectTrigger>
                  <SelectContent>
                    {LANGUAGES.map((lang) => (
                      <SelectItem key={lang.id} value={lang.id}>
                        {lang.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              )}
              {projectName && (
                <span className="text-xs text-muted-foreground/70 max-w-[160px] truncate">
                  {projectName}
                </span>
              )}
            </div>

            <div className="flex items-center gap-2">
              <Button
                variant="ghost"
                size="sm"
                onClick={() => setChatOpen((v) => !v)}
                className={cn(
                  "gap-1.5 text-primary border border-primary/30 font-semibold text-xs px-3",
                  chatOpen ? "bg-primary/10" : "hover:bg-primary/10"
                )}
                data-testid="button-ask-ai"
              >
                <Bot className="w-4 h-4" />
                {chatOpen ? (
                  "Hide AI"
                ) : (
                  <span className="bg-gradient-to-r from-[#2563FF] via-[#087CFF] to-[#00C7FF] bg-clip-text text-transparent">
                    Drevix AI
                  </span>
                )}
              </Button>
              <div className="h-6 w-px bg-border" />

              {isAuthenticated && (
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => setLocation("/projects")}
                  className="gap-1.5 text-xs text-muted-foreground hover:text-foreground px-2"
                  title="My Projects"
                >
                  <FolderOpen className="w-3.5 h-3.5" />
                  Projects
                </Button>
              )}
              <Button
                variant="ghost"
                size="sm"
                onClick={handleSave}
                disabled={isSaving}
                className={cn(
                  "gap-1.5 text-xs px-3 font-semibold transition-all",
                  justSaved
                    ? "text-green-500 border border-green-500/30 bg-green-500/5"
                    : "text-muted-foreground hover:text-foreground"
                )}
                title={isAuthenticated ? (projectId ? "Save changes" : "Save project") : "Log in to save"}
              >
                {isSaving ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Save className="w-3.5 h-3.5" />
                )}
                {justSaved ? "Saved!" : "Save"}
              </Button>

              <div className="h-6 w-px bg-border" />
              <Button
                variant="ghost"
                size="icon"
                onClick={handleClear}
                title="Clear Console"
                className="text-muted-foreground hover:text-foreground"
                data-testid="button-clear-console"
              >
                <Trash2 className="w-4 h-4" />
              </Button>
              <Button
                variant="ghost"
                size="icon"
                onClick={() => setTheme(theme === "dark" ? "light" : "dark")}
                title="Toggle Theme"
                className="text-muted-foreground hover:text-foreground"
                data-testid="button-toggle-theme"
              >
                {theme === "dark" ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
              </Button>
              <div className="h-6 w-px bg-border mx-2" />
              <Button
                onClick={handleRun}
                disabled={isRunning}
                className="gap-2 font-semibold shadow-md hover:shadow-primary/20 transition-all min-w-[100px]"
                data-testid="button-run"
              >
                {isRunning ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Play className="w-4 h-4 fill-current" />
                )}
                {isRunning ? "Running" : "Run"}
              </Button>

              <div className="h-6 w-px bg-border mx-1" />

              {isAuthenticated ? (
                <div className="flex items-center gap-1">
                  <div
                    className="w-7 h-7 rounded-full bg-primary flex items-center justify-center text-primary-foreground text-xs font-bold select-none cursor-default"
                    title={user?.email ?? user?.firstName ?? "You"}
                  >
                    {userInitials}
                  </div>
                  <button
                    onClick={logout}
                    className="p-1.5 rounded text-muted-foreground hover:text-foreground hover:bg-muted transition-colors"
                    title="Log out"
                  >
                    <LogOut className="w-3.5 h-3.5" />
                  </button>
                </div>
              ) : (
                <Button variant="ghost" size="sm" onClick={login} className="gap-1.5 text-xs">
                  <LogIn className="w-3.5 h-3.5" />
                  Log in
                </Button>
              )}
            </div>
          </header>

          {/* Desktop body: file sidebar + main area */}
          <div className="flex flex-1 min-h-0">
            <FileSidebar
              files={files}
              activeFileId={activeFile.id}
              pendingRenameId={pendingRenameId}
              onSelect={handleFileSelect}
              onCreate={handleFileCreate}
              onRename={handleFileRename}
              onDelete={handleFileDelete}
              onRenameDismiss={() => setPendingRenameId(null)}
            />

            {/* Main area */}
            <div className="relative flex-1 min-w-0 overflow-hidden">
              {/* AI chat slide-over overlay from left */}
              <div
                className={cn(
                  "absolute left-0 top-0 bottom-0 z-30 shadow-2xl transition-transform duration-300 ease-in-out",
                  chatOpen ? "translate-x-0" : "-translate-x-full"
                )}
              >
                <AiChatSidebar
                  language={activeFile.language}
                  activeFileCode={activeFile.code}
                  activeFileName={activeFile.name}
                  projectFiles={files.map((file) => ({
                    name: file.name,
                    content: latestCodeRef.current.get(file.id) ?? file.code,
                    language: file.language,
                  }))}
                  onCodeGenerated={handleCodeGenerated}
                  onFilesGenerated={handleFilesGenerated}
                  initialPrompt={initialAiPrompt}
                />
              </div>

              {/* Backdrop */}
              {chatOpen && (
                <div
                  className="absolute inset-0 z-20 bg-black/40 backdrop-blur-[1px]"
                  onClick={() => setChatOpen(false)}
                />
              )}

              {/* Horizontal split: Editor (left) | Preview + Console (right) */}
              <PanelGroup direction="horizontal" className="h-full">
                <Panel defaultSize={62} minSize={25}>
                  <div className="h-full w-full">
                    <Editor
                      height="100%"
                      language={monacoLanguage}
                      theme={theme === "dark" ? "vs-dark" : "vs"}
                      value={activeFile.code}
                      onChange={handleCodeChange}
                      onMount={handleEditorMount}
                      options={{
                        minimap: { enabled: false },
                        contextmenu: true,
                        selectionClipboard: false,
                        copyWithSyntaxHighlighting: false,
                        fontSize: 14,
                        fontFamily: "var(--font-mono)",
                        padding: { top: 16, bottom: 16 },
                        scrollBeyondLastLine: false,
                        smoothScrolling: true,
                        cursorBlinking: "smooth",
                      }}
                    />
                  </div>
                </Panel>

                <PanelResizeHandle className="w-1.5 bg-border/40 hover:bg-primary/50 transition-colors cursor-col-resize flex items-center justify-center">
                  <div className="h-8 w-0.5 rounded-full bg-muted-foreground/30" />
                </PanelResizeHandle>

                <Panel defaultSize={38} minSize={18}>
                  <div className="h-full flex flex-col border-l border-border/40">
                    {/* Tab bar */}
                    <div className="flex-none flex items-center border-b border-border/50 bg-muted/20 text-xs font-semibold">
                      <button
                        onClick={() => setRightPanel("preview")}
                        className={cn(
                          "flex items-center gap-1.5 px-4 py-2 border-b-2 transition-colors",
                          rightPanel === "preview"
                            ? "border-primary text-foreground"
                            : "border-transparent text-muted-foreground hover:text-foreground"
                        )}
                        data-testid="tab-preview"
                      >
                        <Monitor className="w-3 h-3" />
                        PREVIEW
                      </button>
                      <button
                        onClick={() => setRightPanel("console")}
                        className={cn(
                          "flex items-center gap-1.5 px-4 py-2 border-b-2 transition-colors",
                          rightPanel === "console"
                            ? "border-primary text-foreground"
                            : "border-transparent text-muted-foreground hover:text-foreground"
                        )}
                        data-testid="tab-console"
                      >
                        <Terminal className="w-3 h-3" />
                        CONSOLE
                      </button>
                      <div className="flex-1" />
                      {rightPanel === "console" && executionTimeMs !== null && !isRunning && (
                        <span className="text-muted-foreground/70 px-4 tracking-normal font-normal">
                          {executionTimeMs.toFixed(0)}ms
                        </span>
                      )}
                      {rightPanel === "preview" && previewSrc && (
                        <button
                          onClick={() => setPreviewFullscreen(true)}
                          className="p-2 mr-1 text-muted-foreground hover:text-foreground transition-colors rounded"
                          title="Fullscreen preview"
                          data-testid="preview-fullscreen-btn"
                        >
                          <Maximize2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>

                    {/* Console panel */}
                    {rightPanel === "console" && (
                      <div
                        className="flex-1 overflow-auto p-4 space-y-2 bg-[#0a0a0a] dark:bg-[#050505] font-mono text-sm"
                        data-testid="console-output"
                      >
                        {history.length === 0 ? (
                          <div className="text-muted-foreground/50 italic">No output</div>
                        ) : (
                          history.map((entry, i) => (
                            <div key={i} className="flex gap-3 leading-relaxed tracking-tight group">
                              <span className="text-muted-foreground/40 select-none whitespace-nowrap flex-none mt-0.5 text-xs">
                                {entry.timestamp.toLocaleTimeString(undefined, {
                                  hour12: false,
                                  hour: "2-digit",
                                  minute: "2-digit",
                                  second: "2-digit",
                                })}
                              </span>
                              <pre
                                className={cn(
                                  "whitespace-pre-wrap break-words flex-1 font-mono",
                                  entry.type === "error"
                                    ? "text-destructive"
                                    : entry.type === "info"
                                    ? "text-primary/80 italic"
                                    : "text-foreground"
                                )}
                              >
                                {entry.text}
                              </pre>
                            </div>
                          ))
                        )}
                        {isRunning && (
                          <div className="flex gap-3 animate-pulse text-muted-foreground">
                            <span className="opacity-0">00:00:00</span>
                            <span>Executing...</span>
                          </div>
                        )}
                      </div>
                    )}

                    {/* Preview panel */}
                    {rightPanel === "preview" && (
                      <div className="flex-1 bg-white relative" data-testid="preview-panel">
                        {previewSrc ? (
                          <iframe
                            srcDoc={previewSrc}
                            sandbox="allow-scripts allow-same-origin allow-forms allow-modals"
                            className="w-full h-full border-0"
                            title="HTML Preview"
                          />
                        ) : (
                          <div className="flex flex-col items-center justify-center h-full gap-3 text-muted-foreground bg-background">
                            <Monitor className="w-10 h-10 opacity-20" />
                            <p className="text-sm text-muted-foreground/60 text-center px-4">
                              Run an HTML file to see the live preview here.
                            </p>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                </Panel>
              </PanelGroup>
            </div>
          </div>
        </>
      )}

      {/* Fullscreen preview overlay */}
      {previewFullscreen && createPortal(
        <div
          style={{ position: "fixed", inset: 0, zIndex: 99999, margin: 0, padding: 0, border: 0 }}
          data-testid="preview-fullscreen-overlay"
        >
          <iframe
            srcDoc={previewSrc}
            sandbox="allow-scripts allow-same-origin allow-forms allow-modals"
            style={{ position: "absolute", inset: 0, width: "100%", height: "100%", border: "none", display: "block" }}
            title="HTML Preview Fullscreen"
          />
          <button
            onClick={() => setPreviewFullscreen(false)}
            style={{ position: "absolute", top: 12, right: 12, zIndex: 1, background: "rgba(0,0,0,0.55)", border: "none", borderRadius: 8, padding: "6px 8px", cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "center" }}
            data-testid="preview-fullscreen-close"
            title="Exit fullscreen (Esc)"
          >
            <X style={{ width: 18, height: 18, color: "#fff" }} />
          </button>
        </div>,
        document.body
      )}

      {/* Save dialog */}
      <SaveDialog
        open={showSaveDialog}
        value={saveInputName}
        isSaving={isSaving}
        onChange={setSaveInputName}
        onConfirm={handleSaveConfirm}
        onClose={() => setShowSaveDialog(false)}
      />
    </div>
  );
}

function AuthGate({ children }: { children: ReactNode }) {
  const { isLoading, isAuthenticated } = useAuth();
  if (isLoading) return <SplashScreen />;
  if (!isAuthenticated) return <LoginScreen />;
  return <>{children}</>;
}

function Router() {
  return (
    <Switch>
      <Route path="/" component={HomePage} />
      <Route path="/editor" component={CodeRunApp} />
      <Route path="/projects" component={ProjectsPage} />
      <Route component={NotFound} />
    </Switch>
  );
}

function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <ThemeProvider attribute="class" defaultTheme="dark" enableSystem={false}>
        <TooltipProvider>
          <AuthProvider>
            <AuthGate>
              <WouterRouter base={import.meta.env.BASE_URL.replace(/\/$/, "")}>
                <Router />
              </WouterRouter>
            </AuthGate>
          </AuthProvider>
          <Toaster />
        </TooltipProvider>
      </ThemeProvider>
    </QueryClientProvider>
  );
}

export default App;
