import { useState, useRef, useCallback, useEffect } from "react";
import {
  Sparkles, Send, Loader2, Code2, CheckCircle2, AlertCircle, Bot,
  ChevronRight, Moon, Sun, Zap, Layers, Pencil, ArrowDown,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { DEFAULT_SNIPPETS } from "@/lib/snippets";
import { CopyButton, HtmlPreviewCard, isHtmlFile } from "@/components/html-preview-card";

// ── Types ──────────────────────────────────────────────────────────────────

type BuildOptions = {
  theme: "dark" | "light" | "auto";
  complexity: "simple" | "advanced";
  color: string;
  colorName: string;
};

type GenStep = "analyzing" | "writing" | "reviewing" | "done";
type Phase = "idle" | "collecting" | "generating" | "editing";

type ChatMessage = {
  id: string;
  role: "user" | "assistant";
  mode: "text" | "options" | "progress";
  text: string;
  // options mode
  optionStep?: number;
  buildOptions?: Partial<BuildOptions>;
  // progress mode
  genStep?: GenStep;
  codeLineCount?: number;
  retryCount?: number;
  files?: Array<{ name: string; content: string; language: string; action?: "created" | "updated" }>;
  reviewed?: boolean;
  // text mode
  applied?: boolean;
  isEdit?: boolean;
  error?: string;
  streaming?: boolean;
};

type FileData = { name: string; content: string; language: string; action?: "created" | "updated" };

export interface AiChatSidebarProps {
  language: string;
  activeFileCode?: string;
  activeFileName?: string;
  projectFiles?: FileData[];
  onCodeGenerated: (code: string) => void;
  onFilesGenerated?: (files: FileData[]) => void;
  initialPrompt?: string;
  className?: string;
}

// ── Color palette ──────────────────────────────────────────────────────────

const COLORS = [
  { name: "Blue", hex: "#3b82f6" },
  { name: "Purple", hex: "#8b5cf6" },
  { name: "Emerald", hex: "#10b981" },
  { name: "Orange", hex: "#f97316" },
  { name: "Rose", hex: "#f43f5e" },
  { name: "Cyan", hex: "#06b6d4" },
];

const DEFAULT_OPTIONS: BuildOptions = {
  theme: "dark",
  complexity: "advanced",
  color: "#3b82f6",
  colorName: "Blue",
};

// ── Step labels ────────────────────────────────────────────────────────────

const GEN_STEPS: { key: GenStep; label: string }[] = [
  { key: "analyzing", label: "Analyzing your request" },
  { key: "writing",   label: "Writing code" },
  { key: "reviewing", label: "Reviewing for quality" },
  { key: "done",      label: "Complete" },
];

function genStepIndex(step: GenStep): number {
  return GEN_STEPS.findIndex((s) => s.key === step);
}

// ── SSE streaming helper ───────────────────────────────────────────────────

async function streamSse(
  url: string,
  body: Record<string, unknown>,
  signal: AbortSignal,
  onChunk: (parsed: Record<string, unknown>) => void
): Promise<void> {
  const base = import.meta.env.BASE_URL.replace(/\/$/, "");
  const res = await fetch(`${base}${url}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
    signal,
  });

  if (!res.ok) {
    const text = await res.text().catch(() => res.statusText);
    throw new Error(`Request failed (${res.status}): ${text}`);
  }

  const reader = res.body?.getReader();
  if (!reader) throw new Error("No response stream");

  const decoder = new TextDecoder();
  let buffer = "";

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split("\n");
    buffer = lines.pop() ?? "";

    for (const line of lines) {
      if (!line.startsWith("data: ")) continue;
      const json = line.slice(6).trim();
      if (!json) continue;
      try {
        const parsed = JSON.parse(json) as Record<string, unknown>;
        if (parsed["error"]) throw new Error(String(parsed["error"]));
        onChunk(parsed);
        if (parsed["done"]) return;
      } catch (e) {
        if (e instanceof SyntaxError) continue;
        throw e;
      }
    }
  }
}

// ── Options wizard card ────────────────────────────────────────────────────

function OptionsCard({
  msg,
  onSelect,
}: {
  msg: ChatMessage;
  onSelect: (step: number, key: string, value: string) => void;
}) {
  const step = msg.optionStep ?? 0;
  const opts = msg.buildOptions ?? {};

  const steps = [
    {
      label: "Choose a theme",
      choices: [
        { value: "dark",  label: "Dark",  icon: <Moon className="w-3.5 h-3.5" /> },
        { value: "light", label: "Light", icon: <Sun  className="w-3.5 h-3.5" /> },
        { value: "auto",  label: "Auto",  icon: <Layers className="w-3.5 h-3.5" /> },
      ],
      key: "theme",
    },
    {
      label: "Complexity level",
      choices: [
        { value: "simple",   label: "Simple",   icon: <Sparkles className="w-3.5 h-3.5" /> },
        { value: "advanced", label: "Advanced", icon: <Zap       className="w-3.5 h-3.5" /> },
      ],
      key: "complexity",
    },
    {
      label: "Accent color",
      choices: COLORS.map((c) => ({ value: c.hex, label: c.name, color: c.hex })),
      key: "color",
    },
  ];

  const current = steps[step];

  return (
    <div className="rounded-xl border border-border/50 overflow-hidden bg-muted/10 w-full">
      {/* Progress dots */}
      <div className="flex items-center gap-1.5 px-3 pt-3 pb-2">
        {steps.map((_, i) => (
          <div
            key={i}
            className={cn(
              "h-1 rounded-full transition-all",
              i < step ? "bg-primary w-4" : i === step ? "bg-primary w-6" : "bg-muted w-4"
            )}
          />
        ))}
        <span className="ml-auto text-[10px] text-muted-foreground/50">
          {step + 1} of {steps.length}
        </span>
      </div>

      {/* Question */}
      <div className="px-3 pb-2">
        <p className="text-xs font-medium text-foreground/80">{current.label}</p>
      </div>

      {/* Choices */}
      <div className={cn(
        "flex flex-wrap gap-1.5 px-3 pb-3",
        step === 2 ? "gap-2" : ""
      )}>
        {current.choices.map((choice) => {
          if ("color" in choice) {
            return (
              <button
                key={choice.value}
                onClick={() => onSelect(step, current.key, choice.value)}
                title={choice.label}
                className="w-7 h-7 rounded-full border-2 border-transparent hover:border-white/40 transition-all hover:scale-110 active:scale-95"
                style={{ backgroundColor: choice.value }}
              />
            );
          }
          return (
            <button
              key={choice.value}
              onClick={() => onSelect(step, current.key, choice.value)}
              className={cn(
                "flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs transition-all",
                "border-border/60 text-muted-foreground",
                "hover:border-primary/50 hover:text-foreground hover:bg-primary/5",
                "active:scale-95"
              )}
            >
              {"icon" in choice && choice.icon}
              {choice.label}
            </button>
          );
        })}
      </div>

      {/* Skip */}
      <div className="flex justify-end px-3 pb-2.5">
        <button
          onClick={() => {
            for (let i = step; i < steps.length; i++) {
              const defaultVal = i === 0 ? "dark" : i === 1 ? "advanced" : "#3b82f6";
              onSelect(i, steps[i].key, defaultVal);
            }
          }}
          className="text-[10px] text-muted-foreground/40 hover:text-muted-foreground flex items-center gap-0.5 transition-colors"
        >
          Skip all <ChevronRight className="w-3 h-3" />
        </button>
      </div>
    </div>
  );
}

// ── Build progress card ────────────────────────────────────────────────────

function ProgressCard({ msg }: { msg: ChatMessage }) {
  const currentIdx = genStepIndex(msg.genStep ?? "analyzing");
  const done = msg.genStep === "done";

  return (
    <div className="rounded-xl border border-border/50 overflow-hidden bg-muted/10 w-full">
      <div className="flex items-center gap-2 px-3 py-2.5 border-b border-border/30 bg-muted/20">
        {done ? (
          <CheckCircle2 className="w-3 h-3 text-emerald-500 flex-none" />
        ) : (
          <Loader2 className="w-3 h-3 animate-spin text-primary flex-none" />
        )}
        <span className="text-[10px] font-medium text-muted-foreground truncate">
          {done
            ? "Code ready"
            : msg.retryCount
              ? `AI busy · retrying ${msg.retryCount}/2`
              : "Building…"}
        </span>
        {msg.codeLineCount != null && msg.codeLineCount > 0 && (
          <span className="ml-auto text-[10px] text-muted-foreground/40 font-mono">
            {msg.codeLineCount}L
          </span>
        )}
      </div>

      {/* Steps */}
      <div className="px-3 py-2.5 space-y-2">
        {GEN_STEPS.filter((s) => s.key !== "done").map((s, i) => {
          const idx = i;
          const isDone = idx < currentIdx || done;
          const isActive = idx === currentIdx && !done;
          return (
            <div key={s.key} className="flex items-center gap-2">
              <div className={cn(
                "w-4 h-4 rounded-full flex items-center justify-center flex-none transition-all",
                isDone ? "bg-emerald-500/20" : isActive ? "bg-primary/20" : "bg-muted/40"
              )}>
                {isDone ? (
                  <CheckCircle2 className="w-2.5 h-2.5 text-emerald-500" />
                ) : isActive ? (
                  <Loader2 className="w-2.5 h-2.5 animate-spin text-primary" />
                ) : (
                  <div className="w-1.5 h-1.5 rounded-full bg-muted-foreground/30" />
                )}
              </div>
              <span className={cn(
                "text-[11px] transition-colors",
                isDone ? "text-foreground/60" : isActive ? "text-foreground/90 font-medium" : "text-muted-foreground/40"
              )}>
                {s.label}
                {isActive && s.key === "writing" && "…"}
              </span>
            </div>
          );
        })}
      </div>

      {/* Files result: HTML gets a live preview card, other files a copyable chip */}
      {done && msg.files && msg.files.length > 0 && (
        <div className="px-3 pb-2.5 space-y-2">
          {msg.files.filter((f) => isHtmlFile(f.name)).map((f) => (
            <HtmlPreviewCard key={f.name} name={f.name} html={f.content} siblings={msg.files} />
          ))}
          <div className="flex flex-wrap gap-1">
            {msg.files.filter((f) => !isHtmlFile(f.name)).map((f) => (
              <span
                key={f.name}
                className="inline-flex items-center gap-0.5 text-[10px] pl-2 pr-0.5 py-0.5 rounded bg-muted/40 text-muted-foreground font-mono"
              >
                {f.name}
                <CopyButton text={f.content} />
              </span>
            ))}
          </div>
        </div>
      )}

      {/* Applied */}
      {done && (
        <div className="flex items-center gap-1.5 px-3 pb-2.5">
          <CheckCircle2 className="w-3 h-3 text-emerald-500 flex-none" />
          <span className="text-[10px] text-muted-foreground/60">
            Applied to editor{msg.reviewed ? " · reviewed ✓" : ""}
          </span>
        </div>
      )}
    </div>
  );
}

// ── Main component ─────────────────────────────────────────────────────────

export function AiChatSidebar({
  language,
  activeFileCode,
  activeFileName,
  projectFiles = [],
  onCodeGenerated,
  onFilesGenerated,
  initialPrompt,
  className,
}: AiChatSidebarProps) {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState("");
  const [phase, setPhase] = useState<Phase>("idle");
  const [currentCode, setCurrentCode] = useState<string>("");
  const abortRef = useRef<AbortController | null>(null);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const initFiredRef = useRef(false);
  const busy = phase === "collecting" || phase === "generating";

  // Smart scroll: follow the answer only while the person is at the bottom.
  // Swiping up pauses it (no more fighting the finger) and shows a jump button.
  const listRef = useRef<HTMLDivElement>(null);
  const stickRef = useRef(true);
  const rafRef = useRef(0);
  const [showJump, setShowJump] = useState(false);

  const handleListScroll = useCallback(() => {
    const el = listRef.current;
    if (!el) return;
    const nearBottom = el.scrollHeight - el.scrollTop - el.clientHeight < 80;
    stickRef.current = nearBottom;
    setShowJump((prev) => (prev === !nearBottom ? prev : !nearBottom));
  }, []);

  const jumpToLatest = useCallback(() => {
    const el = listRef.current;
    if (!el) return;
    stickRef.current = true;
    setShowJump(false);
    el.scrollTop = el.scrollHeight;
  }, []);

  useEffect(() => {
    const last = messages[messages.length - 1];
    if (last?.role === "user") stickRef.current = true; // just sent: follow the reply
    if (!stickRef.current) return;
    cancelAnimationFrame(rafRef.current);
    rafRef.current = requestAnimationFrame(() => {
      const el = listRef.current;
      if (el) el.scrollTop = el.scrollHeight;
    });
  }, [messages]);

  useEffect(() => () => cancelAnimationFrame(rafRef.current), []);

  const updateMessage = useCallback((id: string, patch: Partial<ChatMessage>) => {
    setMessages((prev) => prev.map((m) => (m.id === id ? { ...m, ...patch } : m)));
  }, []);

  // Build immediately from the user's prompt; do not force a setup questionnaire.
  const startBuild = useCallback(async (promptText: string) => {
    const trimmed = promptText.trim();
    if (!trimmed) return;

    const userId = crypto.randomUUID();
    const progressId = crypto.randomUUID();

    setMessages((prev) => [
      ...prev,
      { id: userId, role: "user", mode: "text", text: trimmed },
      {
        id: progressId,
        role: "assistant",
        mode: "progress",
        text: trimmed,
        genStep: "analyzing",
        codeLineCount: 0,
      },
    ]);
    setInput("");
    setPhase("generating");

    const controller = new AbortController();
    abortRef.current = controller;
    let accumulated = "";
    let finalFiles: FileData[] | undefined;
    let wasReviewed = false;

    try {
      await streamSse(
        "/api/ai/build",
        {
          prompt: trimmed,
          language,
          options: {},
          multiFile: true,
          activeFileName,
          projectFiles,
        },
        controller.signal,
        (parsed) => {
          if (parsed["reset"] === true) accumulated = "";
          if (typeof parsed["retry"] === "number") {
            updateMessage(progressId, {
              retryCount: parsed["retry"] as number,
              ...(parsed["reset"] === true ? { codeLineCount: 0 } : {}),
            });
          }
          if (parsed["step"]) {
            updateMessage(progressId, { genStep: parsed["step"] as GenStep });
          }
          if (parsed["content"]) {
            accumulated += parsed["content"] as string;
            updateMessage(progressId, {
              codeLineCount: accumulated.split("\n").length,
              retryCount: undefined,
            });
          }
          if (parsed["reviewed"]) wasReviewed = true;
          if (parsed["files"]) finalFiles = parsed["files"] as FileData[];
        }
      );

      updateMessage(progressId, { genStep: "done", reviewed: wasReviewed, files: finalFiles });
      setCurrentCode(accumulated);
      if (finalFiles?.length && onFilesGenerated) {
        onFilesGenerated(finalFiles);
      } else if (accumulated) {
        onCodeGenerated(accumulated);
      }
      setPhase("editing");
    } catch (err) {
      if ((err as Error).name === "AbortError") return;
      updateMessage(progressId, {
        mode: "text",
        error: err instanceof Error ? err.message : "Something went wrong",
      });
      setPhase("idle");
    }
  }, [
    language,
    activeFileName,
    projectFiles,
    onCodeGenerated,
    onFilesGenerated,
    updateMessage,
  ]);

  // Handle an option button click in the wizard
  const handleOptionSelect = useCallback(
    async (msgId: string, step: number, key: string, value: string) => {
      const colorEntry = key === "color" ? COLORS.find((c) => c.hex === value) : null;
      const extra = colorEntry ? { colorName: colorEntry.name } : {};

      // Grab current options from existing state (not stale via closure)
      const currentMsg = messages.find((m) => m.id === msgId);
      const merged: Partial<BuildOptions> = {
        ...(currentMsg?.buildOptions ?? {}),
        [key]: value,
        ...extra,
      };

      if (step < 2) {
        updateMessage(msgId, { buildOptions: merged, optionStep: step + 1 });
        return;
      }

      // All 3 options collected — switch to progress mode and start generating
      updateMessage(msgId, {
        mode: "progress",
        buildOptions: merged,
        genStep: "analyzing",
        codeLineCount: 0,
      });
      setPhase("generating");

      const finalOptions: BuildOptions = { ...DEFAULT_OPTIONS, ...merged } as BuildOptions;
      const originalPrompt = currentMsg?.text ?? "";

      const controller = new AbortController();
      abortRef.current = controller;
      let accumulated = "";
      let finalFiles: FileData[] | undefined;
      let wasReviewed = false;

      try {
        await streamSse(
          "/api/ai/build",
          {
            prompt: originalPrompt,
            language,
            options: finalOptions,
            multiFile: finalOptions.complexity === "advanced",
            activeFileName,
            projectFiles,
          },
          controller.signal,
          (parsed) => {
              if (parsed["reset"] === true) accumulated = "";
              if (typeof parsed["retry"] === "number") {
                updateMessage(msgId, {
                  retryCount: parsed["retry"] as number,
                  ...(parsed["reset"] === true ? { codeLineCount: 0 } : {}),
                });
              }
            if (parsed["step"]) {
              updateMessage(msgId, { genStep: parsed["step"] as GenStep });
            }
            if (parsed["content"]) {
              accumulated += parsed["content"] as string;
                updateMessage(msgId, {
                  codeLineCount: accumulated.split("\n").length,
                  retryCount: undefined,
                });
            }
            if (parsed["reviewed"]) wasReviewed = true;
            if (parsed["files"]) finalFiles = parsed["files"] as FileData[];
          }
        );

        updateMessage(msgId, { genStep: "done", reviewed: wasReviewed, files: finalFiles });
        setCurrentCode(accumulated);

        if (finalFiles && onFilesGenerated) {
          onFilesGenerated(finalFiles);
        } else if (accumulated) {
          onCodeGenerated(accumulated);
        }
        setPhase("editing");
      } catch (err) {
        if ((err as Error).name === "AbortError") return;
        updateMessage(msgId, {
          mode: "text",
          error: err instanceof Error ? err.message : "Something went wrong",
        });
        setPhase("idle");
      }
    },
    [messages, language, activeFileName, projectFiles, onCodeGenerated, onFilesGenerated, updateMessage]
  );

  const applyProjectEdit = useCallback(async (promptText: string) => {
    const trimmed = promptText.trim();
    if (!trimmed || busy) return;

    const userId = crypto.randomUUID();
    const asstId = crypto.randomUUID();
    setMessages((prev) => [
      ...prev,
      { id: userId, role: "user", mode: "text", text: trimmed },
      {
        id: asstId,
        role: "assistant",
        mode: "text",
        text: "Reading the project files and planning the smallest set of changes…",
        streaming: true,
        isEdit: true,
      },
    ]);
    setInput("");
    setPhase("generating");

    const controller = new AbortController();
    abortRef.current = controller;
    let summary = "";
    let updatedFiles: FileData[] = [];

    try {
      await streamSse(
        "/api/ai/edit",
        {
          prompt: trimmed,
          activeFileName,
          files: projectFiles,
          currentCode: activeFileCode,
          language,
        },
        controller.signal,
        (parsed) => {
          if (typeof parsed["retry"] === "number") {
            setMessages((prev) => prev.map((message) =>
              message.id === asstId
                ? {
                    ...message,
                    retryCount: parsed["retry"] as number,
                    text: "AI service is busy. Retrying automatically…",
                    streaming: true,
                  }
                : message
            ));
          }
          if (typeof parsed["summary"] === "string") summary = parsed["summary"];
          if (Array.isArray(parsed["files"])) updatedFiles = parsed["files"] as FileData[];
          if (parsed["step"] === "writing") {
            setMessages((prev) => prev.map((message) =>
              message.id === asstId
                ? { ...message, text: "Editing the relevant project files…", streaming: true }
                : message
            ));
          }
        }
      );

      const filesWithActions = updatedFiles.map((file) => ({
        ...file,
        action: projectFiles.some((existing) =>
          existing.name.replace(/\\/g, "/").replace(/^\.?\//, "").toLowerCase() ===
          file.name.replace(/\\/g, "/").replace(/^\.?\//, "").toLowerCase()
        ) ? "updated" as const : "created" as const,
      }));
      setMessages((prev) => prev.map((message) =>
        message.id === asstId
          ? { ...message, text: summary || "Project updated.", streaming: false, applied: true, files: filesWithActions }
          : message
      ));
      if (updatedFiles.length) {
        const orderedFiles = [...filesWithActions].sort((a, b) =>
          Number(b.name === activeFileName) - Number(a.name === activeFileName)
        );
        onFilesGenerated?.(orderedFiles);
        const selectedFile = updatedFiles.find((file) => file.name === activeFileName);
        setCurrentCode(selectedFile?.content ?? updatedFiles[0].content);
      }
      setPhase("editing");
    } catch (err) {
      if ((err as Error).name === "AbortError") return;
      setMessages((prev) => prev.map((message) =>
        message.id === asstId
          ? { ...message, text: "", streaming: false, error: err instanceof Error ? err.message : "Error" }
          : message
      ));
      setPhase(projectFiles.length ? "editing" : "idle");
    }
  }, [
    busy,
    activeFileName,
    projectFiles,
    activeFileCode,
    language,
    onFilesGenerated,
  ]);

  const isStarterProject = projectFiles.length === 0 || (
    projectFiles.length === 1 &&
    projectFiles[0].name === "main.js" &&
    projectFiles[0].content.trim() === DEFAULT_SNIPPETS.javascript.trim()
  );

  // Start a guided build for a blank project; edit the existing file tree otherwise.
  const sendMessage = useCallback(
    async (promptText: string) => {
      const trimmed = promptText.trim();
      if (!trimmed || busy) return;

      // No prior code — start a new build wizard
      if (phase === "idle" || !currentCode) {
        if (isStarterProject) {
          startBuild(trimmed);
        } else {
          await applyProjectEdit(trimmed);
        }
        return;
      }

      await applyProjectEdit(trimmed);
    },
    [busy, phase, currentCode, isStarterProject, startBuild, applyProjectEdit]
  );

  // Initial prompt from parent
  const sendRef = useRef(sendMessage);
  useEffect(() => { sendRef.current = sendMessage; }, [sendMessage]);

  useEffect(() => {
    if (initialPrompt?.trim() && !initFiredRef.current) {
      initFiredRef.current = true;
      setTimeout(() => sendRef.current(initialPrompt), 0);
    }
  }, [initialPrompt]);

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      sendMessage(input);
    }
  };

  const handleInputChange = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
    setInput(e.target.value);
    const ta = e.target;
    ta.style.height = "auto";
    ta.style.height = Math.min(ta.scrollHeight, 96) + "px";
  };

  const examplePrompts = [
    "Build a snake game",
    "Create a sales dashboard",
    "Make a Pomodoro timer",
  ];

  return (
    <div className={cn("w-72 flex-none border-r border-border/50 bg-background flex flex-col h-full", className)}>
      {/* Header */}
      <div className="flex-none px-4 py-3 border-b border-border/50 flex items-center gap-2 bg-muted/20">
        <div className="w-5 h-5 rounded-md bg-primary/15 flex items-center justify-center">
          <Bot className="w-4 h-4 text-primary" />
        </div>
        <span className="text-xs font-semibold text-foreground tracking-wide">AI Assistant</span>
        {phase === "editing" && (
          <div className="ml-auto flex items-center gap-1 text-[10px] text-emerald-500 bg-emerald-500/10 px-1.5 py-0.5 rounded-full">
            <Pencil className="w-2.5 h-2.5" />
            Edit mode
          </div>
        )}
        {phase !== "editing" && (
          <span className="ml-auto text-[10px] text-muted-foreground/50 font-mono bg-muted/40 px-1.5 py-0.5 rounded">
            {language}
          </span>
        )}
      </div>

      {/* Message list */}
      <div className="relative flex-1 min-h-0">
      <div
        ref={listRef}
        onScroll={handleListScroll}
        className="absolute inset-0 overflow-y-auto overscroll-contain px-3 py-4 space-y-4"
      >
        {/* Empty state */}
        {messages.length === 0 && (
          <div className="flex flex-col items-center justify-center h-full gap-4 pb-8 text-center">
            <div className="w-12 h-12 rounded-2xl bg-white flex items-center justify-center shadow-[0_0_22px_rgba(255,255,255,0.16)]">
              <Bot className="w-7 h-7 text-[#087CFF]" />
            </div>
            <div className="space-y-1">
              <p className="text-sm font-semibold bg-gradient-to-r from-[#2563FF] via-[#087CFF] to-[#00C7FF] bg-clip-text text-transparent">
                Drevix AI
              </p>
              <p className="text-xs text-muted-foreground/40 leading-relaxed max-w-[200px]">
                Describe what you want — AI will ask a few quick questions, then generate polished code.
              </p>
            </div>
            <div className="flex flex-col gap-1.5 w-full mt-2">
              {examplePrompts.map((ex) => (
                <button
                  key={ex}
                  onClick={() => { setInput(ex); textareaRef.current?.focus(); }}
                  className="text-left text-xs px-3 py-2 rounded-lg border border-border/50 text-muted-foreground hover:text-foreground hover:border-primary/40 hover:bg-primary/5 transition-all"
                >
                  {ex}
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Messages */}
        {messages.map((msg) => (
          <div
            key={msg.id}
            className={cn(
              "flex flex-col gap-1.5",
              msg.role === "user" ? "items-end" : "items-start w-full"
            )}
          >
            {msg.role === "assistant" && (
              <div className="flex items-center gap-1.5 px-1 text-[9px] font-medium text-muted-foreground/60">
                <Bot className="w-3.5 h-3.5 text-primary" />
                <span>Drevix AI</span>
              </div>
            )}
            {msg.role === "user" && (
              <div className="bg-primary text-primary-foreground text-xs px-3 py-2 rounded-2xl rounded-tr-sm max-w-[85%] leading-relaxed">
                {msg.text}
              </div>
            )}

            {msg.role === "assistant" && msg.mode === "options" && (
              <OptionsCard
                msg={msg}
                onSelect={(step, key, value) => handleOptionSelect(msg.id, step, key, value)}
              />
            )}

            {msg.role === "assistant" && msg.mode === "progress" && (
              <ProgressCard msg={msg} />
            )}

            {msg.role === "assistant" && msg.mode === "text" && (
              <div className="w-full space-y-1">
                <div className="rounded-xl rounded-tl-sm border border-border/50 overflow-hidden bg-muted/10">
                  {msg.isEdit ? (
                    <>
                      <div className="flex items-center gap-2 px-3 py-2 border-b border-border/30 bg-muted/30">
                        {msg.streaming ? (
                          <Loader2 className="w-3 h-3 animate-spin text-primary flex-none" />
                        ) : (
                          <CheckCircle2 className="w-3 h-3 text-emerald-500 flex-none" />
                        )}
                        <span className="text-[10px] font-medium text-muted-foreground">
                          {msg.streaming
                            ? msg.retryCount
                              ? `AI busy · retrying ${msg.retryCount}/2`
                              : "Working in your project…"
                            : "Project changes"}
                        </span>
                      </div>
                      {msg.text && (
                        <p className="px-3 py-2.5 text-xs leading-relaxed text-foreground/80">
                          {msg.text}
                        </p>
                      )}
                      {!!msg.files?.length && (
                        <div className="px-3 pb-2.5 space-y-1">
                          {msg.files.map((file) => (
                            <div key={file.name} className="flex items-center gap-2 text-[10px]">
                              <Code2 className="w-3 h-3 text-primary flex-none" />
                              <span className="font-mono text-foreground/70 truncate">{file.name}</span>
                              <span className={cn(
                                "ml-auto flex-none",
                                file.action === "created" ? "text-sky-400" : "text-emerald-500"
                              )}>
                                {file.action === "created" ? "Created" : "Edited"}
                              </span>
                              {!isHtmlFile(file.name) && <CopyButton text={file.content} />}
                            </div>
                          ))}
                          {msg.files.filter((file) => isHtmlFile(file.name)).map((file) => (
                            <HtmlPreviewCard key={`preview-${file.name}`} name={file.name} html={file.content} siblings={msg.files} />
                          ))}
                        </div>
                      )}
                    </>
                  ) : (
                    <>
                      {msg.streaming && !msg.text && (
                        <div className="flex items-center gap-2 px-3 py-3 text-xs text-muted-foreground">
                          <Loader2 className="w-3 h-3 animate-spin text-primary" />
                          <span>Thinking…</span>
                        </div>
                      )}
                      {msg.text && !msg.error && (
                        <>
                          <div className="flex items-center gap-1.5 px-3 py-1.5 border-b border-border/30 bg-muted/30">
                            {msg.streaming ? (
                              <Loader2 className="w-2.5 h-2.5 animate-spin text-primary flex-none" />
                            ) : (
                              <Code2 className="w-2.5 h-2.5 text-muted-foreground flex-none" />
                            )}
                            <span className="text-[10px] text-muted-foreground">
                              {msg.streaming ? "Generating…" : "Code ready"}
                            </span>
                            <span className="ml-auto text-[10px] text-muted-foreground/40 font-mono">
                              {msg.text.split("\n").length}L
                            </span>
                            {!msg.streaming && <CopyButton text={msg.text} label="Copy" />}
                          </div>
                          <pre className="text-[10px] leading-relaxed font-mono text-foreground/60 px-3 py-2.5 overflow-auto max-h-36 whitespace-pre-wrap break-all">
                            {msg.text}
                          </pre>
                        </>
                      )}
                    </>
                  )}
                  {/* Error */}
                  {msg.error && (
                    <div className="flex items-start gap-2 px-3 py-2.5 text-xs text-destructive">
                      <AlertCircle className="w-3 h-3 flex-none mt-0.5" />
                      {msg.error}
                    </div>
                  )}
                </div>
                {msg.applied && (
                  <div className="flex items-center gap-1.5 px-1">
                    <CheckCircle2 className="w-3 h-3 text-emerald-500 flex-none" />
                    <span className="text-[10px] text-muted-foreground/60">
                      {msg.isEdit ? "Edit applied" : "Applied to editor"}
                    </span>
                  </div>
                )}
              </div>
            )}
          </div>
        ))}

        <div ref={messagesEndRef} />
      </div>
      {showJump && (
        <button
          type="button"
          onClick={jumpToLatest}
          className="absolute bottom-3 right-3 flex h-9 w-9 items-center justify-center rounded-full border border-border/60 bg-background/90 text-foreground shadow-lg backdrop-blur"
          aria-label="Jump to latest"
        >
          <ArrowDown className="h-4 w-4" />
        </button>
      )}
      </div>

      {/* Input */}
      <div className="flex-none border-t border-border/50 p-3">
        {phase === "editing" && (
          <p className="text-[10px] text-muted-foreground/40 mb-2 px-1">
            Ask for changes · AI will edit only what you describe
          </p>
        )}
        <div
          className={cn(
            "flex flex-col rounded-xl border bg-muted/20 overflow-hidden transition-colors",
            busy
              ? "border-primary/40 opacity-60"
              : "border-border/60 focus-within:border-primary/50"
          )}
        >
          <textarea
            ref={textareaRef}
            value={input}
            onChange={handleInputChange}
            onKeyDown={handleKeyDown}
            disabled={busy}
            placeholder={
              phase === "editing"
                ? "Add dark mode, change color, add a feature…"
                : "What do you want to build?"
            }
            rows={2}
            style={{ resize: "none" }}
            className="bg-transparent px-3 py-2.5 text-xs text-foreground placeholder:text-muted-foreground/40 outline-none font-sans leading-relaxed"
          />
          <div className="flex items-center justify-between px-3 pb-2.5">
            <span className="text-[10px] text-muted-foreground/30 select-none">
              Enter to send · Shift↵ newline
            </span>
            <button
              onClick={() => sendMessage(input)}
              disabled={!input.trim() || busy}
              className={cn(
                "flex items-center justify-center w-6 h-6 rounded-lg transition-all",
                input.trim() && !busy
                  ? "bg-primary text-primary-foreground hover:opacity-90 shadow-sm shadow-primary/30"
                  : "bg-muted text-muted-foreground/30 cursor-not-allowed"
              )}
              data-testid="ai-chat-send"
            >
              {busy ? (
                <Loader2 className="w-3 h-3 animate-spin" />
              ) : (
                <Send className="w-3 h-3" />
              )}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
