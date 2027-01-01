import type { ChatMsg } from "@/lib/chat-types";

export interface AgentFile {
  name: string;
  content: string;
  language: string;
}

export interface AgentHost {
  getFiles(): AgentFile[];
  writeFile(file: AgentFile): void;
}

export interface AgentStep {
  id: string;
  tool: string;
  title: string;
  status: "running" | "done" | "error";
  args: Record<string, unknown>;
  result?: string;
  error?: string;
}

export interface AgentEvents {
  onPlan(items: string[]): void;
  onThought(text: string): void;
  onStatus(text: string): void;
  onStep(step: AgentStep): void;
  onFinish(summary: string): void;
  onAsk(question: string): void;
  onError(message: string): void;
  onNeedContinue(): Promise<boolean>;
}

export type CompleteFn = (messages: ChatMsg[]) => Promise<string>;

export interface RunAgentParams {
  complete: CompleteFn;
  history: ChatMsg[];
  userText: string;
  images: string[];
  host: AgentHost;
  events: AgentEvents;
  signal: AbortSignal;
  maxSteps?: number;
}

export const MAX_LINES_PER_CALL = 150;
const MAX_FILE_CHARS = 120_000;
const MAX_RESULT_CHARS = 6_000;
const MAX_MESSAGES = 40;

export const SYSTEM_PROMPT = `You are Drevix, a careful coding agent inside a phone IDE. You change the user's project files one small step at a time.

OUTPUT FORMAT: every reply must be exactly ONE JSON object and nothing else (no markdown fences, no extra text):
{"thought":"<one short plain sentence>","tool":"<tool name>","args":{...}}

TOOLS
- plan {"items":["step 1","step 2"]}  3 to 6 short steps. Call this first for any task that changes files.
- list_files {}
- read_file {"path":"index.html","start":1,"end":80}  start/end are optional line numbers
- write_file {"path":"index.html","content":"..."}  creates or overwrites. Max ${MAX_LINES_PER_CALL} lines per call.
- append_file {"path":"index.html","content":"..."}  adds to the end of a file. Max ${MAX_LINES_PER_CALL} lines per call.
- replace_in_file {"path":"app.js","find":"exact old text","replace":"new text"}  "find" must match exactly once.
- finish {"summary":"what you did, or your answer"}  ends the task.
- ask_user {"question":"..."}  only when you truly cannot continue.

RULES
1. ONE tool per reply. Wait for the TOOL_RESULT before the next step.
2. Never put code in "thought" or "summary". Code goes only into write_file, append_file or replace_in_file.
3. Big files: write the skeleton first, then add sections with append_file, each at most ${MAX_LINES_PER_CALL} lines.
4. After changing files, check your work (read_file or list_files) before finish. If a tool returns ERROR, fix that first.
5. For plain questions or chat, call finish directly with your answer.
6. Use plain HTML, CSS and JS unless the user asks for something else. Link project files by relative path (style.css, script.js).
7. Answer in the user's language style (Hinglish if they write Hinglish). Keep summaries short.`;

/* ───────────── parsing ───────────── */

export interface ParsedAction {
  thought: string;
  tool: string;
  args: Record<string, unknown>;
}

function extractFirstObject(raw: string): string | null {
  const start = raw.indexOf("{");
  if (start < 0) return null;
  let depth = 0;
  let inString = false;
  let escaped = false;
  for (let i = start; i < raw.length; i++) {
    const ch = raw[i];
    if (inString) {
      if (escaped) escaped = false;
      else if (ch === "\\") escaped = true;
      else if (ch === '"') inString = false;
      continue;
    }
    if (ch === '"') inString = true;
    else if (ch === "{") depth++;
    else if (ch === "}") {
      depth--;
      if (depth === 0) return raw.slice(start, i + 1);
    }
  }
  return null;
}

export function parseAction(raw: string): ParsedAction | null {
  const objText = extractFirstObject(raw);
  if (!objText) return null;
  let obj: Record<string, unknown>;
  try {
    obj = JSON.parse(objText) as Record<string, unknown>;
  } catch {
    return null;
  }
  const fn = obj.function as { name?: unknown; arguments?: unknown } | undefined;
  const toolRaw = obj.tool ?? obj.action ?? obj.name ?? fn?.name;
  if (typeof toolRaw !== "string" || !toolRaw.trim()) return null;
  let args: unknown = obj.args ?? obj.arguments ?? obj.parameters ?? obj.input ?? fn?.arguments ?? {};
  if (typeof args === "string") {
    try {
      args = JSON.parse(args);
    } catch {
      args = {};
    }
  }
  if (typeof args !== "object" || args === null || Array.isArray(args)) args = {};
  return {
    thought: typeof obj.thought === "string" ? obj.thought : "",
    tool: toolRaw.trim().toLowerCase(),
    args: args as Record<string, unknown>,
  };
}

/* ───────────── helpers ───────────── */

function clip(text: string, max: number): string {
  return text.length <= max ? text : `${text.slice(0, max)}\n…[${text.length - max} more characters cut]`;
}

function cleanPath(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const p = raw.trim().replace(/\\/g, "/").replace(/^(\.\/)+/, "").replace(/^\/+/, "");
  if (!p || p.length > 120 || p.includes("..") || p.includes("\0")) return null;
  return p;
}

function lineCount(text: string): number {
  return text === "" ? 0 : text.split("\n").length;
}

/* ───────────── the loop ───────────── */

export async function runAgent(params: RunAgentParams): Promise<void> {
  const { complete, history, userText, images, host, events, signal } = params;
  const maxSteps = params.maxSteps ?? 25;

  // Virtual copy of the project: every write is applied here AND sent to the editor.
  const vfs = new Map<string, { name: string; content: string }>();
  for (const f of host.getFiles()) vfs.set(f.name.toLowerCase(), { name: f.name, content: f.content });

  const fileSummary = () =>
    vfs.size === 0
      ? "(project is empty)"
      : Array.from(vfs.values()).map((f) => `- ${f.name} (${lineCount(f.content)} lines)`).join("\n");

  const baseUserText = `PROJECT FILES:\n${fileSummary()}\n\nREQUEST:\n${userText}`;
  const firstUser: ChatMsg =
    images.length > 0
      ? {
          role: "user",
          content: [
            { type: "text", text: baseUserText },
            ...images.map((url) => ({ type: "image_url" as const, image_url: { url } })),
          ],
        }
      : { role: "user", content: baseUserText };

  const messages: ChatMsg[] = [{ role: "system", content: SYSTEM_PROMPT }, firstUser];
  // Earlier turns go BEFORE the new request but after the system prompt.
  if (history.length > 0) messages.splice(1, 0, ...history);
  const firstUserIndex = 1 + history.length;

  let plan: string[] = [];
  const changed = new Set<string>();
  let stepNo = 0;
  let segmentSteps = 0;
  let parseFailures = 0;
  let lastSig = "";
  let repeats = 0;

  const progressNote = () =>
    `${baseUserText}\n\nPROGRESS SO FAR:\nPlan: ${plan.join(" | ") || "(none)"}\nFiles changed: ${Array.from(changed).join(", ") || "(none)"}\nCurrent files:\n${fileSummary()}`;

  const trim = () => {
    if (messages.length <= MAX_MESSAGES) return;
    while (messages.length > MAX_MESSAGES) messages.splice(firstUserIndex + 1, 2);
    const m = messages[firstUserIndex];
    if (m) {
      const text = progressNote();
      if (typeof m.content === "string") m.content = text;
      else {
        const idx = m.content.findIndex((part) => part.type === "text");
        if (idx >= 0) m.content[idx] = { type: "text", text };
      }
    }
  };

  while (!signal.aborted) {
    if (segmentSteps >= maxSteps) {
      const goOn = await events.onNeedContinue();
      if (!goOn || signal.aborted) return;
      segmentSteps = 0;
    }

    events.onStatus("Soch raha hoon…");
    let reply: string;
    try {
      reply = await complete(messages);
    } catch (e) {
      if (signal.aborted || (e as { name?: string })?.name === "AbortError") return;
      events.onError(e instanceof Error ? e.message : "AI se jawab nahi mila.");
      return;
    }
    if (signal.aborted) return;

    let action = parseAction(reply);
    if (!action) {
      const looksLikeChat = !reply.includes("{") && !reply.includes("```") && reply.trim().length > 0 && reply.length < 1200 && stepNo === 0;
      if (looksLikeChat) {
        events.onFinish(reply.trim());
        return;
      }
      parseFailures++;
      if (parseFailures > 2) {
        events.onError("Model sahi format mein jawab nahi de pa raha. Doosra model try karo.");
        return;
      }
      messages.push({ role: "assistant", content: clip(reply, 500) });
      messages.push({
        role: "user",
        content: 'ERROR: reply was not a single JSON object. Reply again with ONLY {"thought":"...","tool":"...","args":{...}}',
      });
      continue;
    }
    parseFailures = 0;
    if (action.thought) events.onThought(clip(action.thought.replace(/```[\s\S]*?```/g, ""), 300));

    // Only the first action is executed; its normalized form goes back into the history.
    messages.push({ role: "assistant", content: JSON.stringify({ thought: action.thought, tool: action.tool, args: action.args }) });

    const { tool, args } = action;
    const signature = `${tool}:${JSON.stringify(args)}`;
    repeats = signature === lastSig ? repeats + 1 : 0;
    lastSig = signature;
    if (repeats >= 2) {
      events.onError("Model ek hi kaam baar-baar dohra raha hai, isliye maine rok diya.");
      return;
    }

    /* ── tools that are not shown as step cards ── */
    if (tool === "finish") {
      const summary = typeof args.summary === "string" && args.summary.trim() ? args.summary.trim() : "Kaam ho gaya.";
      events.onFinish(summary);
      return;
    }
    if (tool === "ask_user") {
      events.onAsk(typeof args.question === "string" ? args.question : "Aage kya karun?");
      return;
    }
    if (tool === "plan") {
      const items = Array.isArray(args.items)
        ? args.items.filter((x): x is string => typeof x === "string" && x.trim().length > 0).map((x) => x.trim()).slice(0, 8)
        : [];
      if (items.length === 0) {
        messages.push({ role: "user", content: 'TOOL_RESULT plan: ERROR items must be a non-empty list of strings.' });
        continue;
      }
      plan = items;
      events.onPlan(items);
      messages.push({ role: "user", content: "TOOL_RESULT plan: OK. Now do step 1 only." });
      continue;
    }

    /* ── file tools (each is shown as a step card) ── */
    stepNo++;
    segmentSteps++;
    const step: AgentStep = {
      id: `s${stepNo}`,
      tool,
      title: runningTitle(tool, args),
      status: "running",
      args,
    };
    events.onStep({ ...step });

    const outcome = executeTool(tool, args, vfs, host, changed, plan.length > 0);
    step.status = outcome.ok ? "done" : "error";
    step.title = outcome.ok ? outcome.title : step.title;
    if (outcome.ok) step.result = outcome.message;
    else step.error = outcome.message;
    events.onStep({ ...step });

    messages.push({
      role: "user",
      content: `TOOL_RESULT ${tool}: ${outcome.ok ? "" : "ERROR: "}${clip(outcome.message, MAX_RESULT_CHARS)}`,
    });
    trim();
  }
}

/* ───────────── tool execution ───────────── */

function runningTitle(tool: string, args: Record<string, unknown>): string {
  const p = typeof args.path === "string" ? args.path : "file";
  switch (tool) {
    case "write_file": return `Writing ${p}…`;
    case "append_file": return `Adding to ${p}…`;
    case "replace_in_file": return `Editing ${p}…`;
    case "read_file": return `Reading ${p}…`;
    case "list_files": return "Checking files…";
    default: return `Running ${tool}…`;
  }
}

type Outcome = { ok: true; message: string; title: string } | { ok: false; message: string };

function executeTool(
  tool: string,
  args: Record<string, unknown>,
  vfs: Map<string, { name: string; content: string }>,
  host: AgentHost,
  changed: Set<string>,
  planned: boolean,
): Outcome {
  const fail = (message: string): Outcome => ({ ok: false, message });

  if (tool === "list_files") {
    const rows = Array.from(vfs.values()).map((f) => `${f.name} (${lineCount(f.content)} lines)`);
    return { ok: true, message: rows.length ? rows.join("\n") : "(no files yet)", title: `Listed ${rows.length} files` };
  }

  if (!["read_file", "write_file", "append_file", "replace_in_file"].includes(tool)) {
    return fail(`Unknown tool "${tool}". Use: plan, list_files, read_file, write_file, append_file, replace_in_file, finish, ask_user.`);
  }

  const path = cleanPath(args.path);
  if (!path) return fail("Invalid or missing path. Use a relative name like index.html or css/style.css.");
  const key = path.toLowerCase();
  const existing = vfs.get(key);

  if (tool !== "read_file" && !planned) {
    return fail("Call plan first (3-6 short steps), then change files.");
  }

  if (tool === "read_file") {
    if (!existing) return fail(`File not found: ${path}. Use list_files to see the files.`);
    const lines = existing.content.split("\n");
    const start = Math.max(1, Number(args.start) || 1);
    const end = Math.min(lines.length, Number(args.end) || lines.length);
    const slice = lines.slice(start - 1, end).join("\n");
    return {
      ok: true,
      message: `FILE ${existing.name} (lines ${start}-${end} of ${lines.length}):\n${slice}`,
      title: `Read ${existing.name}`,
    };
  }

  if (tool === "replace_in_file") {
    if (!existing) return fail(`File not found: ${path}.`);
    const find = typeof args.find === "string" ? args.find : "";
    const replace = typeof args.replace === "string" ? args.replace : "";
    if (!find) return fail('"find" must be a non-empty string.');
    const parts = existing.content.split(find);
    if (parts.length === 1) return fail(`"find" text not found in ${existing.name}. Use read_file and copy the exact text.`);
    if (parts.length > 2) return fail(`"find" matches ${parts.length - 1} places in ${existing.name}. Make it longer so it matches once.`);
    const next = parts.join(replace);
    if (next.length > MAX_FILE_CHARS) return fail("File would become too large.");
    commit(vfs, host, changed, existing.name, next);
    return { ok: true, message: `Replaced 1 occurrence in ${existing.name}.`, title: `Edited ${existing.name}` };
  }

  // write_file / append_file
  const content = typeof args.content === "string" ? args.content : null;
  if (content === null) return fail('"content" must be a string.');
  const n = lineCount(content);
  if (n > MAX_LINES_PER_CALL) {
    return fail(
      `Too long: ${n} lines in one call (max ${MAX_LINES_PER_CALL}). Write the first part with ${tool}, then add the rest in parts with append_file.`,
    );
  }

  if (tool === "write_file") {
    commit(vfs, host, changed, existing?.name ?? path, content);
    return { ok: true, message: `Wrote ${existing?.name ?? path} (${n} lines).`, title: `Wrote ${existing?.name ?? path} · ${n} lines` };
  }

  const base = existing?.content ?? "";
  const next = base === "" ? content : `${base}${base.endsWith("\n") ? "" : "\n"}${content}`;
  if (next.length > MAX_FILE_CHARS) return fail("File would become too large.");
  commit(vfs, host, changed, existing?.name ?? path, next);
  return {
    ok: true,
    message: `Appended ${n} lines to ${existing?.name ?? path}. It now has ${lineCount(next)} lines.`,
    title: `Added ${n} lines to ${existing?.name ?? path}`,
  };
}

function commit(
  vfs: Map<string, { name: string; content: string }>,
  host: AgentHost,
  changed: Set<string>,
  name: string,
  content: string,
): void {
  vfs.set(name.toLowerCase(), { name, content });
  changed.add(name);
  host.writeFile({ name, content, language: "javascript" });
}
