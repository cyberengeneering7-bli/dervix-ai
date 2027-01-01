import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { AlertCircle, ArrowDown, Bot, Check, ChevronDown, ChevronRight, Code2, Copy, FileCode, FilePlus, Loader2, Pencil, Play, Search, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { AgentComposer, type ComposerPayload } from "@/components/agent-composer";
import { ProvidersPanel } from "@/components/providers-panel";
import { runAgent, type AgentFile, type AgentHost, type AgentStep, type CompleteFn } from "@/lib/agent";
import type { ChatMsg } from "@/lib/chat-types";
import { chatWithFallback } from "@/lib/llm";
import { getActive, loadStore, saveStore, EMPTY_STORE, type ProviderStore } from "@/lib/providers";

/* ───────────── message model ───────────── */

interface UserMsg {
  id: string;
  role: "user";
  text: string;
  prompt: string;
  images: string[];
  pasteLines: number[];
}

type RunState = "running" | "done" | "asking" | "error" | "stopped";

interface AssistantMsg {
  id: string;
  role: "assistant";
  plan: string[];
  steps: AgentStep[];
  thought: string;
  status: string;
  final: string;
  error: string;
  waiting: boolean;
  state: RunState;
}

type Msg = UserMsg | AssistantMsg;

const FILE_TOOLS = ["write_file", "append_file", "replace_in_file"];

function changedFiles(steps: AgentStep[]): string[] {
  const set = new Map<string, string>();
  for (const s of steps) {
    if (s.status === "done" && FILE_TOOLS.includes(s.tool) && typeof s.args.path === "string") {
      set.set(s.args.path.toLowerCase(), s.args.path);
    }
  }
  return Array.from(set.values());
}

function buildHistory(messages: Msg[]): ChatMsg[] {
  const out: ChatMsg[] = [];
  for (const m of messages.slice(-16)) {
    if (m.role === "user") {
      out.push({ role: "user", content: m.text || m.prompt });
    } else if (m.state !== "running") {
      const summary = m.final || m.error || "(stopped)";
      out.push({ role: "assistant", content: JSON.stringify({ thought: "", tool: "finish", args: { summary } }) });
    }
  }
  // Must start with a user message and alternate.
  while (out.length > 0 && out[0].role !== "user") out.shift();
  const cleaned: ChatMsg[] = [];
  for (const m of out) {
    if (cleaned.length > 0 && cleaned[cleaned.length - 1].role === m.role) cleaned.pop();
    cleaned.push(m);
  }
  if (cleaned.length > 0 && cleaned[cleaned.length - 1].role === "user") cleaned.pop();
  return cleaned;
}

function StepIcon({ tool }: { tool: string }) {
  const cls = "h-4 w-4";
  if (tool === "write_file") return <FilePlus className={cls} />;
  if (tool === "append_file") return <FilePlus className={cls} />;
  if (tool === "replace_in_file") return <Pencil className={cls} />;
  if (tool === "read_file") return <FileCode className={cls} />;
  return <Search className={cls} />;
}

/* ───────────── step log sheet ───────────── */

function clipText(text: string, max: number): string {
  return text.length <= max ? text : `${text.slice(0, max)}\n…`;
}

function stepAsText(step: AgentStep): string {
  const { content, ...rest } = step.args as Record<string, unknown>;
  const parts = [`${step.tool} ${JSON.stringify(rest)}`];
  if (typeof content === "string") parts.push(`--- content ---\n${content}`);
  if (step.result) parts.push(`--- result ---\n${step.result}`);
  if (step.error) parts.push(`--- error ---\n${step.error}`);
  return parts.join("\n\n");
}

function StepSheet({ step, onClose }: { step: AgentStep; onClose: () => void }) {
  const [copied, setCopied] = useState(false);
  const { content, ...rest } = step.args as Record<string, unknown>;
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(stepAsText(step));
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1500);
    } catch {
      /* clipboard blocked: ignore */
    }
  };
  return createPortal(
    <div className="fixed inset-0 z-[100] flex items-end" onClick={onClose}>
      <div className="absolute inset-0 bg-black/60 backdrop-blur-sm" />
      <div
        onClick={(e) => e.stopPropagation()}
        className="relative flex max-h-[80dvh] w-full flex-col overflow-hidden rounded-t-3xl border border-border bg-card shadow-2xl"
      >
        <div className="flex items-center gap-4 border-b border-border p-4">
          <div className="min-w-0 flex-1">
            <p className="t-heading truncate">{step.title}</p>
            <p className="t-caption text-muted-foreground">{step.tool} · {step.status}</p>
          </div>
          <button onClick={copy} className="press flex h-10 w-10 items-center justify-center rounded-xl text-muted-foreground hover:bg-muted/50" aria-label="Copy log">
            {copied ? <Check className="h-5 w-5 text-emerald-500" /> : <Copy className="h-5 w-5" />}
          </button>
          <button onClick={onClose} className="press flex h-10 w-10 items-center justify-center rounded-xl text-muted-foreground hover:bg-muted/50" aria-label="Close">
            <X className="h-5 w-5" />
          </button>
        </div>
        <div className="space-y-4 overflow-y-auto p-4 pb-[max(16px,env(safe-area-inset-bottom))]">
          <section>
            <p className="t-caption mb-2 uppercase text-muted-foreground" style={{ letterSpacing: "0.1em" }}>Action</p>
            <pre className="t-caption overflow-x-auto rounded-2xl bg-muted/40 p-4 font-mono">{step.tool} {JSON.stringify(rest, null, 2)}</pre>
          </section>
          {typeof content === "string" && (
            <section>
              <p className="t-caption mb-2 uppercase text-muted-foreground" style={{ letterSpacing: "0.1em" }}>Content</p>
              <pre className="t-caption max-h-64 overflow-auto rounded-2xl bg-muted/40 p-4 font-mono">{clipText(content, 8000)}</pre>
            </section>
          )}
          {step.result && (
            <section>
              <p className="t-caption mb-2 uppercase text-muted-foreground" style={{ letterSpacing: "0.1em" }}>Result</p>
              <pre className="t-caption max-h-64 overflow-auto whitespace-pre-wrap rounded-2xl bg-muted/40 p-4 font-mono">{clipText(step.result, 6000)}</pre>
            </section>
          )}
          {step.error && (
            <section>
              <p className="t-caption mb-2 uppercase text-red-400" style={{ letterSpacing: "0.1em" }}>Error</p>
              <pre className="t-caption whitespace-pre-wrap rounded-2xl border border-red-500/30 bg-red-500/10 p-4 font-mono text-red-400">{step.error}</pre>
            </section>
          )}
        </div>
      </div>
    </div>,
    document.body,
  );
}

/* ───────────── one assistant turn ───────────── */

function AssistantBlock({
  msg,
  open,
  onToggle,
  onOpenStep,
  onAnswerContinue,
  onRetry,
  onViewCode,
  onViewPreview,
}: {
  msg: AssistantMsg;
  open: boolean;
  onToggle: () => void;
  onOpenStep: (s: AgentStep) => void;
  onAnswerContinue: (go: boolean) => void;
  onRetry: () => void;
  onViewCode?: () => void;
  onViewPreview?: () => void;
}) {
  const files = changedFiles(msg.steps);
  const failed = msg.steps.filter((s) => s.status === "error").length;
  const running = msg.state === "running";

  return (
    <div className="space-y-3">
      <div className="t-caption flex items-center gap-2 text-muted-foreground">
        <Bot className="h-4 w-4 text-primary" /> Drevix
      </div>

      {msg.plan.length > 0 && (
        <div className="rounded-2xl border border-border bg-card/60 p-4">
          <p className="t-caption mb-2 uppercase text-muted-foreground" style={{ letterSpacing: "0.1em" }}>Plan</p>
          <ol className="t-body space-y-1">
            {msg.plan.map((item, i) => (
              <li key={i} className="flex gap-2">
                <span className="text-muted-foreground">{i + 1}.</span>
                <span>{item}</span>
              </li>
            ))}
          </ol>
        </div>
      )}

      {msg.steps.length > 0 && (
        <div className="overflow-hidden rounded-2xl border border-border bg-card/60">
          <button onClick={onToggle} className="t-caption flex h-12 w-full items-center gap-2 px-4 text-left text-muted-foreground">
            {open ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}
            <span className="flex-1">
              Ran {msg.steps.length} step{msg.steps.length === 1 ? "" : "s"}
              {files.length > 0 && ` · Edited ${files.length} file${files.length === 1 ? "" : "s"}`}
              {failed > 0 && ` · ${failed} failed`}
            </span>
          </button>
          {open && (
            <div className="border-t border-border">
              {msg.steps.map((s) => (
                <button
                  key={s.id}
                  onClick={() => onOpenStep(s)}
                  className="press flex h-12 w-full items-center gap-4 px-4 text-left hover:bg-muted/30"
                >
                  <span className={cn("flex-none", s.status === "error" ? "text-red-400" : "text-muted-foreground")}>
                    <StepIcon tool={s.tool} />
                  </span>
                  <span className="t-body min-w-0 flex-1 truncate">{s.title}</span>
                  {s.status === "running" ? (
                    <Loader2 className="h-4 w-4 flex-none animate-spin text-primary" />
                  ) : s.status === "done" ? (
                    <Check className="h-4 w-4 flex-none text-emerald-500" />
                  ) : (
                    <AlertCircle className="h-4 w-4 flex-none text-red-400" />
                  )}
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {running && !msg.waiting && (
        <div className="t-caption flex items-center gap-2 text-muted-foreground">
          <Loader2 className="h-4 w-4 animate-spin text-primary" />
          <span className="min-w-0 flex-1 truncate">{msg.thought || msg.status || "Kaam chal raha hai…"}</span>
        </div>
      )}

      {msg.waiting && (
        <div className="rounded-2xl border border-primary/30 bg-primary/10 p-4">
          <p className="t-body">Kaafi steps ho gaye. Aage badhun?</p>
          <div className="mt-4 flex gap-2">
            <button onClick={() => onAnswerContinue(true)} className="btn-primary press t-caption h-10 rounded-xl px-6 font-semibold">Haan, aage</button>
            <button onClick={() => onAnswerContinue(false)} className="press t-caption h-10 rounded-xl border border-border px-6">Ruko</button>
          </div>
        </div>
      )}

      {msg.final && <p className="t-body whitespace-pre-wrap">{msg.final}</p>}

      {msg.state === "done" && files.length > 0 && (
        <div className="rounded-2xl border border-emerald-500/30 bg-emerald-500/10 p-4">
          <p className="t-body flex items-center gap-2 font-medium text-emerald-500">
            <Check className="h-4 w-4" /> Task completed
          </p>
          <p className="t-caption mt-1 text-muted-foreground">{files.join(", ")}</p>
          {(onViewCode || onViewPreview) && (
            <div className="mt-4 flex gap-2">
              {onViewCode && (
                <button onClick={onViewCode} className="press t-caption flex h-10 items-center gap-2 rounded-xl bg-muted/60 px-4">
                  <Code2 className="h-4 w-4" /> Code
                </button>
              )}
              {onViewPreview && (
                <button onClick={onViewPreview} className="btn-primary press t-caption flex h-10 items-center gap-2 rounded-xl px-4 font-semibold">
                  <Play className="h-4 w-4" /> Preview
                </button>
              )}
            </div>
          )}
        </div>
      )}

      {msg.state === "stopped" && <p className="t-caption text-muted-foreground">Roka gaya.</p>}

      {msg.state === "error" && (
        <div className="rounded-2xl border border-red-500/30 bg-red-500/10 p-4">
          <p className="t-body flex gap-2 text-red-400">
            <AlertCircle className="mt-0.5 h-4 w-4 flex-none" /> <span>{msg.error}</span>
          </p>
          <button onClick={onRetry} className="press t-caption mt-4 h-10 rounded-xl border border-red-500/30 px-6 text-red-400">Dobara try karo</button>
        </div>
      )}
    </div>
  );
}

/* ───────────── the chat ───────────── */

export interface AgentChatProps {
  className?: string;
  /** false while the chat is hidden behind another tab */
  active?: boolean;
  projectFiles: AgentFile[];
  onFilesGenerated: (files: AgentFile[]) => void;
  onViewCode?: () => void;
  onViewPreview?: () => void;
  initialPrompt?: string;
}

export function AgentChat({ className, active = true, projectFiles, onFilesGenerated, onViewCode, onViewPreview, initialPrompt }: AgentChatProps) {
  const [loaded, setLoaded] = useState(false);
  const [store, setStore] = useState<ProviderStore>(EMPTY_STORE);
  const [secure, setSecure] = useState(true);
  const [unreadable, setUnreadable] = useState(false);
  const [panelOpen, setPanelOpen] = useState(false);
  const [messages, setMessages] = useState<Msg[]>([]);
  const [running, setRunning] = useState(false);
  const [sheetStep, setSheetStep] = useState<AgentStep | null>(null);
  const [openMap, setOpenMap] = useState<Record<string, boolean>>({});
  const [showJump, setShowJump] = useState(false);

  const storeRef = useRef(store);
  const messagesRef = useRef(messages);
  const runningRef = useRef(false);
  const abortRef = useRef<AbortController | null>(null);
  const continueRef = useRef<((go: boolean) => void) | null>(null);
  const filesRef = useRef(projectFiles);
  const writeRef = useRef(onFilesGenerated);
  const autoSentRef = useRef(false);
  const listRef = useRef<HTMLDivElement>(null);
  const stickRef = useRef(true);
  const rafRef = useRef(0);

  storeRef.current = store;
  messagesRef.current = messages;
  filesRef.current = projectFiles;
  writeRef.current = onFilesGenerated;

  const provider = getActive(store);

  useEffect(() => {
    let alive = true;
    loadStore().then((res) => {
      if (!alive) return;
      setStore(res.store);
      setSecure(res.secure);
      setUnreadable(res.unreadable);
      setLoaded(true);
    });
    return () => { alive = false; };
  }, []);

  const changeStore = useCallback(async (next: ProviderStore) => {
    setStore(next);
    storeRef.current = next;
    setSecure(await saveStore(next));
  }, []);

  /* smart scroll: follow the answer only while you are at the bottom */
  const onScroll = useCallback(() => {
    const el = listRef.current;
    if (!el) return;
    const near = el.scrollHeight - el.scrollTop - el.clientHeight < 80;
    stickRef.current = near;
    setShowJump((prev) => (prev === !near ? prev : !near));
  }, []);

  const jump = useCallback(() => {
    const el = listRef.current;
    if (!el) return;
    stickRef.current = true;
    setShowJump(false);
    el.scrollTop = el.scrollHeight;
  }, []);

  useEffect(() => {
    const last = messages[messages.length - 1];
    if (last?.role === "user") stickRef.current = true;
    if (!stickRef.current || !active) return;
    cancelAnimationFrame(rafRef.current);
    rafRef.current = requestAnimationFrame(() => {
      const el = listRef.current;
      if (el) el.scrollTop = el.scrollHeight;
    });
  }, [messages, active]);

  useEffect(() => () => cancelAnimationFrame(rafRef.current), []);

  /* ── run ── */
  const send = useCallback(async (payload: ComposerPayload) => {
    if (runningRef.current) return;
    const current = getActive(storeRef.current);
    if (!current) {
      setPanelOpen(true);
      return;
    }
    const userMsg: UserMsg = {
      id: crypto.randomUUID(),
      role: "user",
      text: payload.display,
      prompt: payload.prompt,
      images: payload.images,
      pasteLines: payload.pasteLines,
    };
    const asstId = crypto.randomUUID();
    const asst: AssistantMsg = {
      id: asstId, role: "assistant", plan: [], steps: [], thought: "", status: "", final: "", error: "", waiting: false, state: "running",
    };
    const history = buildHistory(messagesRef.current);
    setMessages((prev) => [...prev, userMsg, asst]);
    runningRef.current = true;
    setRunning(true);

    const ctrl = new AbortController();
    abortRef.current = ctrl;
    const patch = (fn: (m: AssistantMsg) => AssistantMsg) =>
      setMessages((prev) => prev.map((m) => (m.id === asstId && m.role === "assistant" ? fn(m) : m)));

    const complete: CompleteFn = async (msgs) => {
      const res = await chatWithFallback(storeRef.current, msgs, {
        signal: ctrl.signal,
        maxTokens: 4096,
        onStatus: (status) => patch((m) => ({ ...m, status })),
      });
      return res.text;
    };
    const host: AgentHost = {
      getFiles: () => filesRef.current,
      writeFile: (f) => writeRef.current([f]),
    };

    try {
      await runAgent({
        complete,
        history,
        userText: payload.prompt,
        images: payload.images,
        host,
        signal: ctrl.signal,
        events: {
          onPlan: (items) => patch((m) => ({ ...m, plan: items })),
          onThought: (thought) => patch((m) => ({ ...m, thought })),
          onStatus: (status) => patch((m) => ({ ...m, status, thought: status === "Soch raha hoon…" ? "" : m.thought })),
          onStep: (step) =>
            patch((m) => {
              const exists = m.steps.some((s) => s.id === step.id);
              return { ...m, steps: exists ? m.steps.map((s) => (s.id === step.id ? step : s)) : [...m.steps, step] };
            }),
          onFinish: (summary) => patch((m) => ({ ...m, final: summary, state: "done", thought: "" })),
          onAsk: (question) => patch((m) => ({ ...m, final: question, state: "asking", thought: "" })),
          onError: (message) => patch((m) => ({ ...m, error: message, state: "error", thought: "" })),
          onNeedContinue: () => {
            patch((m) => ({ ...m, waiting: true }));
            return new Promise<boolean>((resolve) => {
              continueRef.current = (go) => {
                continueRef.current = null;
                patch((m) => ({ ...m, waiting: false }));
                resolve(go);
              };
            });
          },
        },
      });
    } catch (e) {
      if (!ctrl.signal.aborted) {
        patch((m) => ({ ...m, state: "error", error: e instanceof Error ? e.message : "Kuch gadbad ho gayi." }));
      }
    } finally {
      patch((m) => (m.state === "running" ? { ...m, state: "stopped", thought: "", waiting: false } : m));
      runningRef.current = false;
      setRunning(false);
      abortRef.current = null;
    }
  }, []);

  const stop = useCallback(() => {
    abortRef.current?.abort();
    continueRef.current?.(false);
  }, []);

  useEffect(() => () => { abortRef.current?.abort(); }, []);

  // A prompt that arrives from the Home screen is sent once, as soon as a provider exists.
  useEffect(() => {
    if (!loaded || !initialPrompt || autoSentRef.current) return;
    autoSentRef.current = true;
    if (getActive(store)) void send({ prompt: initialPrompt, display: initialPrompt, images: [], pasteLines: [] });
  }, [loaded, initialPrompt, store, send]);

  const retry = useCallback(() => {
    const lastUser = [...messagesRef.current].reverse().find((m): m is UserMsg => m.role === "user");
    if (lastUser) void send({ prompt: lastUser.prompt, display: lastUser.text, images: lastUser.images, pasteLines: lastUser.pasteLines });
  }, [send]);

  const chipLabel = useMemo(() => (provider ? provider.model : "Add provider"), [provider]);

  return (
    <div className={cn("relative flex h-full w-[420px] max-w-full flex-col bg-background text-foreground", className)}>
      {/* header */}
      <div className="flex items-center gap-4 border-b border-border px-4 py-3">
        <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-primary/15 text-primary">
          <Bot className="h-5 w-5" />
        </div>
        <span className="t-heading flex-1">Drevix Agent</span>
        <button
          onClick={() => setPanelOpen(true)}
          className="press t-caption flex h-8 max-w-[160px] items-center gap-2 rounded-full border border-border bg-card px-3"
        >
          <span className={cn("h-2 w-2 flex-none rounded-full", provider ? "bg-emerald-500" : "bg-amber-500")} />
          <span className="truncate">{chipLabel}</span>
        </button>
      </div>

      {/* messages */}
      <div className="relative min-h-0 flex-1">
        <div ref={listRef} onScroll={onScroll} className="absolute inset-0 space-y-6 overflow-y-auto overscroll-contain px-4 py-6">
          {messages.length === 0 && loaded && (
            <div className="mt-8 rounded-3xl border border-dashed border-border p-8 text-center">
              {provider ? (
                <>
                  <p className="t-heading">Kya banana hai?</p>
                  <p className="t-caption mt-2 text-muted-foreground">Main ek-ek step karke karunga, aur har step ka log dikhaunga.</p>
                </>
              ) : (
                <>
                  <p className="t-heading">Pehle AI provider jodo</p>
                  <p className="t-caption mt-2 text-muted-foreground">Endpoint, API key aur model naam chahiye.</p>
                  <button onClick={() => setPanelOpen(true)} className="btn-primary press t-body mt-6 h-12 rounded-2xl px-8 font-semibold">
                    Add provider
                  </button>
                </>
              )}
            </div>
          )}

          {messages.map((m) =>
            m.role === "user" ? (
              <div key={m.id} className="flex flex-col items-end gap-2">
                {m.images.length > 0 && (
                  <div className="flex flex-wrap justify-end gap-2">
                    {m.images.map((src, i) => (
                      <img key={i} src={src} alt="" className="h-20 w-20 rounded-2xl border border-border object-cover" />
                    ))}
                  </div>
                )}
                {m.pasteLines.map((n, i) => (
                  <span key={i} className="t-caption flex items-center gap-2 rounded-xl border border-border bg-muted/40 px-3 py-2">
                    <FileCode className="h-4 w-4 text-primary" /> Pasted text · {n} lines
                  </span>
                ))}
                {m.text && (
                  <div className="t-body max-w-[85%] whitespace-pre-wrap rounded-3xl rounded-br-lg bg-primary px-4 py-3 text-primary-foreground">
                    {m.text}
                  </div>
                )}
              </div>
            ) : (
              <AssistantBlock
                key={m.id}
                msg={m}
                open={openMap[m.id] ?? m.state === "running"}
                onToggle={() => setOpenMap((prev) => ({ ...prev, [m.id]: !(prev[m.id] ?? m.state === "running") }))}
                onOpenStep={setSheetStep}
                onAnswerContinue={(go) => continueRef.current?.(go)}
                onRetry={retry}
                onViewCode={onViewCode}
                onViewPreview={onViewPreview}
              />
            ),
          )}
        </div>

        {showJump && (
          <button
            onClick={jump}
            className="absolute bottom-4 right-4 flex h-10 w-10 items-center justify-center rounded-full border border-border bg-card/90 shadow-lg backdrop-blur"
            aria-label="Jump to latest"
          >
            <ArrowDown className="h-5 w-5" />
          </button>
        )}
      </div>

      {loaded && (
        <AgentComposer
          running={running}
          ready={!!provider}
          vision={!!provider?.vision}
          initialText={!provider ? initialPrompt : undefined}
          onSend={(p) => void send(p)}
          onStop={stop}
        />
      )}

      {panelOpen && (
        <ProvidersPanel store={store} secure={secure} unreadable={unreadable} onChange={changeStore} onClose={() => setPanelOpen(false)} />
      )}
      {sheetStep && <StepSheet step={sheetStep} onClose={() => setSheetStep(null)} />}
    </div>
  );
}
