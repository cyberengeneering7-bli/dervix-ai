import { useState, useRef, useCallback, useEffect } from "react";
import { X, Send, Loader2, Bot } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

interface AskAiProps {
  language: string;
  onCodeGenerated: (code: string) => void;
  initialPrompt?: string;
}

export function AskAi({ language, onCodeGenerated, initialPrompt }: AskAiProps) {
  const [open, setOpen] = useState(false);
  const [prompt, setPrompt] = useState("");
  const [streaming, setStreaming] = useState(false);
  const [retrying, setRetrying] = useState(false);
  const [preview, setPreview] = useState("");
  const [error, setError] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  const handleClose = useCallback(() => {
    abortRef.current?.abort();
    setOpen(false);
    setStreaming(false);
    setRetrying(false);
    setPreview("");
    setError(null);
  }, []);

  const generateCode = useCallback(async (promptText: string) => {
    if (!promptText.trim()) return;
    setStreaming(true);
    setRetrying(false);
    setPreview("");
    setError(null);

    const controller = new AbortController();
    abortRef.current = controller;
    let accumulated = "";

    try {
      const base = import.meta.env.BASE_URL.replace(/\/$/, "");
      const response = await fetch(`${base}/api/ai/generate`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ prompt: promptText.trim(), language }),
        signal: controller.signal,
      });

      if (!response.ok) {
        const text = await response.text().catch(() => response.statusText);
        throw new Error(`Request failed (${response.status}): ${text}`);
      }

      const reader = response.body?.getReader();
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
            const parsed = JSON.parse(json) as {
              content?: string;
              done?: boolean;
              error?: string;
              reset?: boolean;
              retry?: number;
            };
            if (parsed.error) throw new Error(parsed.error);
            if (parsed.reset) {
              accumulated = "";
              setPreview("");
            }
            if (typeof parsed.retry === "number") setRetrying(true);
            if (parsed.content) {
              accumulated += parsed.content;
              setPreview(accumulated);
              setRetrying(false);
            }
            if (parsed.done) break;
          } catch (e) {
            if (e instanceof SyntaxError) continue;
            throw e;
          }
        }
      }

      if (accumulated) {
        onCodeGenerated(accumulated);
        handleClose();
      }
    } catch (err) {
      if ((err as Error).name === "AbortError") return;
      setRetrying(false);
      setError(err instanceof Error ? err.message : "Something went wrong");
    } finally {
      setStreaming(false);
      setRetrying(false);
    }
  }, [language, onCodeGenerated, handleClose]);

  const generateCodeRef = useRef(generateCode);
  useEffect(() => { generateCodeRef.current = generateCode; }, [generateCode]);

  useEffect(() => {
    if (initialPrompt?.trim()) {
      const trimmed = initialPrompt.trim();
      setPrompt(trimmed);
      setOpen(true);
      generateCodeRef.current(trimmed);
    }
  }, [initialPrompt]);

  const handleOpen = () => {
    setOpen(true);
    setPreview("");
    setError(null);
    setTimeout(() => textareaRef.current?.focus(), 50);
  };

  const handleSubmit = useCallback(async () => {
    if (!prompt.trim() || streaming) return;
    await generateCode(prompt.trim());
  }, [prompt, streaming, generateCode]);

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if ((e.metaKey || e.ctrlKey) && e.key === "Enter") {
      e.preventDefault();
      handleSubmit();
    }
  };

  return (
    <>
      <Button
        variant="ghost"
        size="sm"
        onClick={handleOpen}
        className="gap-1.5 text-primary border border-primary/30 hover:bg-primary/10 font-semibold text-xs px-3"
        data-testid="button-ask-ai"
      >
        <Bot className="w-4 h-4 text-primary" />
        <span className="bg-gradient-to-r from-[#2563FF] via-[#087CFF] to-[#00C7FF] bg-clip-text text-transparent">
          Drevix AI
        </span>
      </Button>

      {open && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm">
          <div
            className="relative w-full max-w-xl mx-4 rounded-xl border border-border bg-card shadow-2xl flex flex-col overflow-hidden"
            data-testid="ask-ai-panel"
          >
            {/* Header */}
            <div className="flex items-center justify-between px-4 py-3 border-b border-border/60 bg-muted/30">
              <div className="flex items-center gap-2 text-primary font-semibold text-sm">
                <Bot className="w-5 h-5 text-primary" />
                <span className="bg-gradient-to-r from-[#2563FF] via-[#087CFF] to-[#00C7FF] bg-clip-text text-transparent">
                  Drevix AI
                </span>
                <span className="text-muted-foreground font-normal text-xs">
                  — generating {language} code
                </span>
              </div>
              <button
                onClick={handleClose}
                className="text-muted-foreground hover:text-foreground transition-colors"
                data-testid="button-close-ask-ai"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Prompt input */}
            <div className="px-4 pt-4 pb-2">
              <textarea
                ref={textareaRef}
                className="w-full bg-background border border-border rounded-lg px-3 py-2.5 text-sm text-foreground placeholder:text-muted-foreground/50 resize-none outline-none focus:border-primary transition-colors font-sans leading-relaxed"
                rows={3}
                placeholder={`Describe the code you want (e.g. "create a snake game in ${language}")…`}
                value={prompt}
                onChange={(e) => setPrompt(e.target.value)}
                onKeyDown={handleKeyDown}
                disabled={streaming}
                data-testid="input-ai-prompt"
              />
              <p className="text-muted-foreground/40 text-xs mt-1 text-right">
                Cmd/Ctrl+Enter to generate
              </p>
            </div>

            {/* Streaming preview */}
            {(streaming || preview) && (
              <div className="mx-4 mb-3 rounded-lg bg-background border border-border/50 overflow-hidden">
                <div className="flex items-center gap-2 px-3 py-1.5 border-b border-border/30 bg-muted/20 text-xs text-muted-foreground">
                  {streaming && (
                    <Loader2 className="w-3 h-3 animate-spin text-primary" />
                  )}
                  <span>
                    {streaming
                      ? retrying
                        ? "AI busy · retrying automatically…"
                        : "Generating…"
                      : "Preview"}
                  </span>
                </div>
                <pre className="p-3 text-xs text-foreground/80 font-mono overflow-auto max-h-52 whitespace-pre-wrap break-words">
                  {preview || " "}
                </pre>
              </div>
            )}

            {/* Error */}
            {error && (
              <div className="mx-4 mb-3 rounded-lg bg-destructive/10 border border-destructive/30 px-3 py-2 text-xs text-destructive">
                {error}
              </div>
            )}

            {/* Footer */}
            <div className="flex justify-end gap-2 px-4 py-3 border-t border-border/60 bg-muted/20">
              <Button
                variant="ghost"
                size="sm"
                onClick={handleClose}
                className="text-muted-foreground"
                data-testid="button-cancel-ask-ai"
              >
                Cancel
              </Button>
              <Button
                size="sm"
                onClick={handleSubmit}
                disabled={!prompt.trim() || streaming}
                className="gap-2 font-semibold"
                data-testid="button-submit-ask-ai"
              >
                {streaming ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Send className="w-3.5 h-3.5" />
                )}
                {streaming ? "Generating…" : "Generate"}
              </Button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
