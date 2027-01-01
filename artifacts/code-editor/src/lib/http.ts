import { Capacitor, CapacitorHttp } from "@capacitor/core";

export interface HttpResult {
  status: number;
  text: string;
  json: unknown;
}

function safeParse(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

/**
 * On the phone the request goes through Android's native HTTP stack, so it is
 * not blocked by browser CORS rules. In a normal browser (dev) it uses fetch.
 */
export async function httpRequest(opts: {
  url: string;
  method?: "GET" | "POST";
  headers?: Record<string, string>;
  body?: unknown;
  timeoutMs?: number;
}): Promise<HttpResult> {
  const { url, method = "GET", headers = {}, body, timeoutMs = 120_000 } = opts;

  if (Capacitor.isNativePlatform()) {
    const res = await CapacitorHttp.request({
      url,
      method,
      headers,
      data: body,
      responseType: "text",
      connectTimeout: 30_000,
      readTimeout: timeoutMs,
    });
    const text = typeof res.data === "string" ? res.data : JSON.stringify(res.data ?? "");
    return { status: res.status, text, json: safeParse(text) };
  }

  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: ctrl.signal,
    });
    const text = await res.text();
    return { status: res.status, text, json: safeParse(text) };
  } finally {
    clearTimeout(timer);
  }
}
