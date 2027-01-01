import type { ChatMsg } from "@/lib/chat-types";
import { authHeaders, getActive, validateBaseUrl, type Provider, type ProviderStore } from "@/lib/providers";
import { httpRequest } from "@/lib/http";

export class LlmError extends Error {
  status?: number;
  retryable: boolean;
  constructor(message: string, opts: { status?: number; retryable?: boolean } = {}) {
    super(message);
    this.status = opts.status;
    this.retryable = opts.retryable ?? false;
  }
}

function abortError(): Error {
  const e = new Error("Aborted");
  e.name = "AbortError";
  return e;
}

export function isAbort(e: unknown): boolean {
  return (e as { name?: string } | null)?.name === "AbortError";
}

function sleep(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) return reject(abortError());
    const t = setTimeout(resolve, ms);
    signal?.addEventListener("abort", () => { clearTimeout(t); reject(abortError()); }, { once: true });
  });
}

function raceAbort<T>(p: Promise<T>, signal?: AbortSignal): Promise<T> {
  if (!signal) return p;
  if (signal.aborted) return Promise.reject(abortError());
  return new Promise<T>((resolve, reject) => {
    const onAbort = () => reject(abortError());
    signal.addEventListener("abort", onAbort, { once: true });
    p.then(
      (v) => { signal.removeEventListener("abort", onAbort); resolve(v); },
      (e) => { signal.removeEventListener("abort", onAbort); reject(e); },
    );
  });
}

function extractText(json: unknown): string {
  const msg = (json as { choices?: Array<{ message?: { content?: unknown } }> } | null)?.choices?.[0]?.message;
  const content = msg?.content;
  if (typeof content === "string") return content;
  if (Array.isArray(content)) {
    return content
      .map((part) => (typeof part === "string" ? part : (part as { text?: string })?.text ?? ""))
      .join("");
  }
  return "";
}

function describeHttpError(status: number, bodyText: string): LlmError {
  const snippet = bodyText.replace(/\s+/g, " ").slice(0, 160);
  if (status === 401 || status === 403) return new LlmError("API key galat hai ya is model ke liye allowed nahi.", { status });
  if (status === 404) return new LlmError("Endpoint ya model galat hai. Endpoint ke end mein /v1 likha hai? Model ka naam sahi hai?", { status });
  if (status === 429) return new LlmError("Limit khatam ya bahut zyada requests (429).", { status, retryable: true });
  if (status === 408 || status >= 500) return new LlmError(`Server abhi busy hai (HTTP ${status}).`, { status, retryable: true });
  return new LlmError(`Request fail hui (HTTP ${status}). ${snippet}`, { status });
}

export async function chatOnce(
  p: Provider,
  messages: ChatMsg[],
  opts: { maxTokens?: number; temperature?: number } = {},
): Promise<string> {
  const check = validateBaseUrl(p.baseUrl);
  if (!check.ok) throw new LlmError(check.error);
  if (!p.model.trim()) throw new LlmError("Model ka naam likho.");
  const body: Record<string, unknown> = {
    model: p.model.trim(),
    messages,
    temperature: opts.temperature ?? 0.2,
  };
  if (opts.maxTokens) body.max_tokens = opts.maxTokens;

  let res;
  try {
    res = await httpRequest({ url: `${check.url}/chat/completions`, method: "POST", headers: authHeaders(p), body });
  } catch {
    throw new LlmError("Network error. Internet ya endpoint check karo.", { retryable: true });
  }
  if (res.status >= 400) throw describeHttpError(res.status, res.text);
  const text = extractText(res.json);
  if (!text.trim()) throw new LlmError("Model ne khali jawab diya.", { retryable: true });
  return text;
}

export interface FallbackHooks {
  signal?: AbortSignal;
  maxTokens?: number;
  onStatus?: (text: string) => void;
}

/** Tries the active provider (with retries), then the others when auto-switch is on. */
export async function chatWithFallback(
  store: ProviderStore,
  messages: ChatMsg[],
  hooks: FallbackHooks = {},
): Promise<{ text: string; provider: Provider }> {
  const active = getActive(store);
  if (!active) throw new LlmError("Koi AI provider nahi hai. Pehle provider jodo.");
  const order = store.autoSwitch ? [active, ...store.providers.filter((p) => p.id !== active.id)] : [active];

  let lastErr: unknown = null;
  for (let i = 0; i < order.length; i++) {
    const provider = order[i];
    for (let attempt = 0; attempt < 3; attempt++) {
      if (hooks.signal?.aborted) throw abortError();
      try {
        const text = await raceAbort(chatOnce(provider, messages, { maxTokens: hooks.maxTokens }), hooks.signal);
        return { text, provider };
      } catch (e) {
        if (isAbort(e)) throw e;
        lastErr = e;
        const retryable = e instanceof LlmError && e.retryable;
        if (retryable && attempt < 2) {
          hooks.onStatus?.(`${provider.name}: dobara koshish ${attempt + 1}/2…`);
          await sleep(1500 * (attempt + 1), hooks.signal);
          continue;
        }
        break;
      }
    }
    if (i < order.length - 1) hooks.onStatus?.(`${provider.name} fail hua, ${order[i + 1].name} par ja raha hoon…`);
  }
  throw lastErr instanceof Error ? lastErr : new LlmError("AI se jawab nahi mila.");
}

export async function testProvider(p: Provider): Promise<{ ok: boolean; message: string }> {
  try {
    await chatOnce(p, [{ role: "user", content: "Reply with the single word: OK" }], { maxTokens: 16 });
    return { ok: true, message: "Connected ✓ key aur model dono sahi hain." };
  } catch (e) {
    return { ok: false, message: e instanceof Error ? e.message : "Test fail hua." };
  }
}
