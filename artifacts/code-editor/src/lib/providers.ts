import { decryptJson, encryptJson } from "@/lib/secure-store";
import { httpRequest } from "@/lib/http";

export interface Provider {
  id: string;
  name: string;
  baseUrl: string;
  apiKey: string;
  model: string;
  vision: boolean;
}

export interface ProviderStore {
  providers: Provider[];
  activeId: string | null;
  autoSwitch: boolean;
}

export const EMPTY_STORE: ProviderStore = { providers: [], activeId: null, autoSwitch: true };

export const PRESETS: Array<{ name: string; baseUrl: string }> = [
  { name: "OpenAI", baseUrl: "https://api.openai.com/v1" },
  { name: "Gemini", baseUrl: "https://generativelanguage.googleapis.com/v1beta/openai" },
  { name: "DeepSeek", baseUrl: "https://api.deepseek.com/v1" },
];

const LS_KEY = "drevix.providers.v1";

interface Saved {
  v: 1;
  secure: boolean;
  data: string;
}

export interface LoadedStore {
  store: ProviderStore;
  /** false when the keys could not be encrypted on this device */
  secure: boolean;
  /** true when saved keys exist but could not be decrypted (e.g. app data was cleared) */
  unreadable: boolean;
}

export function getActive(store: ProviderStore): Provider | null {
  return store.providers.find((p) => p.id === store.activeId) ?? store.providers[0] ?? null;
}

export async function loadStore(): Promise<LoadedStore> {
  try {
    const raw = localStorage.getItem(LS_KEY);
    if (!raw) return { store: EMPTY_STORE, secure: true, unreadable: false };
    const saved = JSON.parse(raw) as Saved;
    const parsed = saved.secure ? await decryptJson<ProviderStore>(saved.data) : (JSON.parse(saved.data) as ProviderStore);
    if (!parsed || !Array.isArray(parsed.providers)) {
      return { store: EMPTY_STORE, secure: true, unreadable: true };
    }
    return {
      store: { providers: parsed.providers, activeId: parsed.activeId ?? null, autoSwitch: parsed.autoSwitch !== false },
      secure: saved.secure,
      unreadable: false,
    };
  } catch {
    return { store: EMPTY_STORE, secure: true, unreadable: true };
  }
}

/** Returns true when the keys were stored encrypted. */
export async function saveStore(store: ProviderStore): Promise<boolean> {
  try {
    const data = await encryptJson(store);
    localStorage.setItem(LS_KEY, JSON.stringify({ v: 1, secure: true, data } satisfies Saved));
    return true;
  } catch {
    localStorage.setItem(LS_KEY, JSON.stringify({ v: 1, secure: false, data: JSON.stringify(store) } satisfies Saved));
    return false;
  }
}

export type UrlCheck = { ok: true; url: string } | { ok: false; error: string };

export function validateBaseUrl(raw: string): UrlCheck {
  let value = raw.trim().replace(/\/+$/, "");
  value = value.replace(/\/chat\/completions$/i, "").replace(/\/+$/, "");
  if (!value) return { ok: false, error: "Endpoint likho (jaise https://api.example.com/v1)" };
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return { ok: false, error: "Endpoint sahi nahi hai. https:// se shuru karo." };
  }
  const loopback = ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
  if (url.protocol !== "https:" && !(url.protocol === "http:" && loopback)) {
    return { ok: false, error: "https:// chahiye. http sirf phone ke andar ke server (127.0.0.1) ke liye chalta hai." };
  }
  return { ok: true, url: value };
}

export function authHeaders(p: Provider): Record<string, string> {
  const headers: Record<string, string> = { "Content-Type": "application/json", Accept: "application/json" };
  if (p.apiKey.trim()) headers.Authorization = `Bearer ${p.apiKey.trim()}`;
  return headers;
}

export async function fetchModels(p: Provider): Promise<string[]> {
  const check = validateBaseUrl(p.baseUrl);
  if (!check.ok) throw new Error(check.error);
  const res = await httpRequest({ url: `${check.url}/models`, headers: authHeaders(p), timeoutMs: 30_000 });
  if (res.status === 401 || res.status === 403) throw new Error("API key galat hai ya allowed nahi.");
  if (res.status >= 400) throw new Error(`Models list nahi mili (HTTP ${res.status}). Endpoint ke end mein /v1 hai?`);
  const json = res.json as { data?: Array<{ id?: string }>; models?: Array<{ name?: string; id?: string }> } | null;
  const ids = [
    ...(json?.data ?? []).map((m) => m.id),
    ...(json?.models ?? []).map((m) => m.id ?? m.name),
  ]
    .filter((id): id is string => typeof id === "string" && id.length > 0)
    .map((id) => id.replace(/^models\//, ""));
  const unique = Array.from(new Set(ids)).sort();
  if (unique.length === 0) throw new Error("Is endpoint ne koi model nahi bataya. Model ka naam haath se likho.");
  return unique;
}
