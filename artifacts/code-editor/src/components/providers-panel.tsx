import { useState } from "react";
import { createPortal } from "react-dom";
import { AlertCircle, Check, ChevronRight, Loader2, Pencil, Plus, Trash2, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { EyeIcon, EyeOffIcon, RefreshIcon } from "@/components/mini-icons";
import { testProvider } from "@/lib/llm";
import { PRESETS, fetchModels, getActive, validateBaseUrl, type Provider, type ProviderStore } from "@/lib/providers";

interface Props {
  store: ProviderStore;
  secure: boolean;
  unreadable: boolean;
  onChange: (next: ProviderStore) => Promise<void>;
  onClose: () => void;
}

const blank = (): Provider => ({
  id: crypto.randomUUID(),
  name: "",
  baseUrl: "",
  apiKey: "",
  model: "",
  vision: false,
});

function host(url: string): string {
  try {
    return new URL(url).host;
  } catch {
    return url;
  }
}

function Field({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) {
  return (
    <label className="block space-y-2">
      <span className="t-caption uppercase text-muted-foreground" style={{ letterSpacing: "0.1em" }}>{label}</span>
      {children}
      {hint && <span className="t-caption block text-muted-foreground/70">{hint}</span>}
    </label>
  );
}

const inputCls =
  "t-body h-12 w-full rounded-2xl border border-border bg-background/60 px-4 text-foreground outline-none focus:border-primary/60 placeholder:text-muted-foreground/50";

export function ProvidersPanel({ store, secure, unreadable, onChange, onClose }: Props) {
  const [draft, setDraft] = useState<Provider | null>(null);
  const [isNew, setIsNew] = useState(false);
  const [showKey, setShowKey] = useState(false);
  const [testing, setTesting] = useState(false);
  const [result, setResult] = useState<{ ok: boolean; message: string } | null>(null);
  const [models, setModels] = useState<string[]>([]);
  const [fetching, setFetching] = useState(false);
  const [modelError, setModelError] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null);

  const active = getActive(store);

  const openForm = (p: Provider | null) => {
    setDraft(p ? { ...p } : blank());
    setIsNew(!p);
    setShowKey(false);
    setResult(null);
    setModels([]);
    setModelError(null);
  };

  const set = <K extends keyof Provider>(key: K, value: Provider[K]) =>
    setDraft((d) => (d ? { ...d, [key]: value } : d));

  const persist = async (p: Provider) => {
    const exists = store.providers.some((x) => x.id === p.id);
    const providers = exists ? store.providers.map((x) => (x.id === p.id ? p : x)) : [...store.providers, p];
    const activeId = store.activeId && providers.some((x) => x.id === store.activeId) ? store.activeId : p.id;
    await onChange({ ...store, providers, activeId });
    setDraft(null);
  };

  const prepared = (): Provider | null => {
    if (!draft) return null;
    const check = validateBaseUrl(draft.baseUrl);
    if (!check.ok) {
      setResult({ ok: false, message: check.error });
      return null;
    }
    if (!draft.model.trim()) {
      setResult({ ok: false, message: "Model ka naam likho (ya Fetch models dabao)." });
      return null;
    }
    return { ...draft, name: draft.name.trim() || host(check.url), baseUrl: check.url, model: draft.model.trim(), apiKey: draft.apiKey.trim() };
  };

  const saveAndTest = async () => {
    const p = prepared();
    if (!p) return;
    setTesting(true);
    setResult(null);
    const res = await testProvider(p);
    setTesting(false);
    setResult(res);
    if (res.ok) {
      await persist(p);
    }
  };

  const saveAnyway = async () => {
    const p = prepared();
    if (p) await persist(p);
  };

  const loadModels = async () => {
    if (!draft) return;
    setFetching(true);
    setModelError(null);
    try {
      const check = validateBaseUrl(draft.baseUrl);
      if (!check.ok) throw new Error(check.error);
      setModels(await fetchModels({ ...draft, baseUrl: check.url }));
    } catch (e) {
      setModelError(e instanceof Error ? e.message : "Models nahi mile.");
    } finally {
      setFetching(false);
    }
  };

  const remove = async (id: string) => {
    if (confirmDelete !== id) {
      setConfirmDelete(id);
      return;
    }
    const providers = store.providers.filter((p) => p.id !== id);
    await onChange({ ...store, providers, activeId: store.activeId === id ? (providers[0]?.id ?? null) : store.activeId });
    setConfirmDelete(null);
  };

  return createPortal(
    <div className="fixed inset-0 z-[90] flex flex-col bg-background text-foreground">
      {/* header */}
      <div className="flex items-center gap-4 border-b border-border px-4 py-4 pt-[max(16px,env(safe-area-inset-top))]">
        <button
          onClick={draft ? () => setDraft(null) : onClose}
          className="press flex h-10 w-10 items-center justify-center rounded-xl text-muted-foreground hover:bg-muted/50 hover:text-foreground"
          aria-label="Back"
        >
          <X className="h-5 w-5" />
        </button>
        <h2 className="t-heading">{draft ? (isNew ? "Add provider" : "Edit provider") : "AI providers"}</h2>
      </div>

      <div className="flex-1 space-y-4 overflow-y-auto p-4">
        {!secure && (
          <div className="t-caption flex gap-2 rounded-2xl border border-amber-500/30 bg-amber-500/10 p-4 text-amber-500">
            <AlertCircle className="mt-0.5 h-4 w-4 flex-none" />
            Is phone par keys encrypt nahi ho paayi, isliye wo sadi (bina encryption) save hongi.
          </div>
        )}
        {unreadable && (
          <div className="t-caption flex gap-2 rounded-2xl border border-amber-500/30 bg-amber-500/10 p-4 text-amber-500">
            <AlertCircle className="mt-0.5 h-4 w-4 flex-none" />
            Pehle ki saved keys padhi nahi ja saki (app data clear hua hoga). Provider dobara jodo.
          </div>
        )}

        {!draft && (
          <>
            {store.providers.length === 0 && (
              <div className="rounded-3xl border border-dashed border-border p-8 text-center">
                <p className="t-body text-muted-foreground">Abhi koi provider nahi hai.</p>
                <p className="t-caption mt-2 text-muted-foreground/70">Endpoint, API key aur model naam chahiye.</p>
              </div>
            )}

            {store.providers.map((p) => {
              const isActive = active?.id === p.id;
              return (
                <div key={p.id} className={cn("rounded-3xl border bg-card p-4", isActive ? "border-primary/50" : "border-border")}>
                  <div className="flex items-center gap-4">
                    <div className="min-w-0 flex-1">
                      <p className="t-heading truncate">{p.name}</p>
                      <p className="t-caption truncate text-muted-foreground">{host(p.baseUrl)} · {p.model}</p>
                    </div>
                    {isActive && <span className="t-caption rounded-full bg-primary/15 px-3 py-1 text-primary">Active</span>}
                  </div>
                  <div className="mt-4 flex items-center gap-2">
                    {!isActive && (
                      <button
                        onClick={() => onChange({ ...store, activeId: p.id })}
                        className="press t-caption flex h-10 items-center gap-1 rounded-xl bg-primary/10 px-4 text-primary"
                      >
                        <Check className="h-4 w-4" /> Use this
                      </button>
                    )}
                    <button
                      onClick={() => openForm(p)}
                      className="press t-caption flex h-10 items-center gap-1 rounded-xl bg-muted/50 px-4"
                    >
                      <Pencil className="h-4 w-4" /> Edit
                    </button>
                    <button
                      onClick={() => remove(p.id)}
                      className={cn(
                        "press t-caption ml-auto flex h-10 items-center gap-1 rounded-xl px-4",
                        confirmDelete === p.id ? "bg-red-500 text-white" : "bg-muted/50 text-muted-foreground",
                      )}
                    >
                      <Trash2 className="h-4 w-4" /> {confirmDelete === p.id ? "Tap again" : "Delete"}
                    </button>
                  </div>
                </div>
              );
            })}

            <button
              onClick={() => openForm(null)}
              className="btn-primary press t-body flex h-12 w-full items-center justify-center gap-2 rounded-2xl font-semibold"
            >
              <Plus className="h-5 w-5" /> Add provider
            </button>

            {store.providers.length > 1 && (
              <button
                role="switch"
                aria-checked={store.autoSwitch}
                onClick={() => onChange({ ...store, autoSwitch: !store.autoSwitch })}
                className="flex w-full items-center gap-4 rounded-3xl border border-border bg-card p-4 text-left"
              >
                <div className="flex-1">
                  <p className="t-body font-medium">Auto-switch</p>
                  <p className="t-caption text-muted-foreground">Limit ya error aane par list ke agle provider par chala jaye.</p>
                </div>
                <span className={cn("flex h-6 w-10 flex-none items-center rounded-full p-0.5 transition-colors", store.autoSwitch ? "bg-primary" : "bg-muted")}>
                  <span className={cn("h-5 w-5 rounded-full bg-white shadow transition-transform", store.autoSwitch && "translate-x-4")} />
                </span>
              </button>
            )}

            <p className="t-caption px-2 text-muted-foreground/70">
              Keys sirf is phone par encrypt hokar rehti hain aur sirf tere chune hue provider ko jati hain.
            </p>
          </>
        )}

        {draft && (
          <div className="space-y-6">
            {isNew && (
              <div className="flex flex-wrap gap-2">
                {PRESETS.map((preset) => (
                  <button
                    key={preset.name}
                    onClick={() => setDraft((d) => (d ? { ...d, name: preset.name, baseUrl: preset.baseUrl } : d))}
                    className="press t-caption flex h-10 items-center gap-1 rounded-xl border border-border bg-card px-4"
                  >
                    {preset.name} <ChevronRight className="h-3 w-3 text-muted-foreground" />
                  </button>
                ))}
              </div>
            )}

            <Field label="Name">
              <input className={inputCls} value={draft.name} onChange={(e) => set("name", e.target.value)} placeholder="My provider" autoCapitalize="none" />
            </Field>

            <Field label="Endpoint" hint="OpenAI-style endpoint, aakhir mein /v1 tak likho. /chat/completions mat likho.">
              <input
                className={inputCls}
                value={draft.baseUrl}
                onChange={(e) => set("baseUrl", e.target.value)}
                placeholder="https://api.example.com/v1"
                inputMode="url"
                autoCapitalize="none"
                autoCorrect="off"
                spellCheck={false}
              />
            </Field>

            <Field label="API key">
              <div className="relative">
                <input
                  className={cn(inputCls, "pr-14")}
                  type={showKey ? "text" : "password"}
                  value={draft.apiKey}
                  onChange={(e) => set("apiKey", e.target.value)}
                  placeholder="sk-…"
                  autoCapitalize="none"
                  autoCorrect="off"
                  spellCheck={false}
                />
                <button
                  type="button"
                  onClick={() => setShowKey((s) => !s)}
                  className="absolute right-2 top-1/2 flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded-xl text-muted-foreground"
                  aria-label={showKey ? "Hide key" : "Show key"}
                >
                  {showKey ? <EyeOffIcon className="h-5 w-5" /> : <EyeIcon className="h-5 w-5" />}
                </button>
              </div>
            </Field>

            <Field label="Model">
              <div className="flex gap-2">
                <input
                  className={cn(inputCls, "flex-1")}
                  value={draft.model}
                  onChange={(e) => set("model", e.target.value)}
                  placeholder="model-name"
                  autoCapitalize="none"
                  autoCorrect="off"
                  spellCheck={false}
                />
                <button
                  type="button"
                  onClick={loadModels}
                  disabled={fetching}
                  className="press t-caption flex h-12 flex-none items-center gap-1 rounded-2xl border border-border bg-card px-4 disabled:opacity-50"
                >
                  {fetching ? <Loader2 className="h-4 w-4 animate-spin" /> : <RefreshIcon className="h-4 w-4" />} Fetch
                </button>
              </div>
              {modelError && <span className="t-caption block text-red-400">{modelError}</span>}
              {models.length > 0 && (
                <div className="flex max-h-40 flex-wrap gap-2 overflow-y-auto rounded-2xl border border-border p-2">
                  {models.slice(0, 60).map((m) => (
                    <button
                      key={m}
                      onClick={() => set("model", m)}
                      className={cn("t-caption rounded-lg px-3 py-2", draft.model === m ? "bg-primary text-primary-foreground" : "bg-muted/50")}
                    >
                      {m}
                    </button>
                  ))}
                </div>
              )}
            </Field>

            <button
              role="switch"
              aria-checked={draft.vision}
              onClick={() => set("vision", !draft.vision)}
              className="flex w-full items-center gap-4 rounded-2xl border border-border bg-card p-4 text-left"
            >
              <div className="flex-1">
                <p className="t-body font-medium">Vision (image dekh sakta hai)</p>
                <p className="t-caption text-muted-foreground">Sirf tab ON karo jab ye model images support karta ho.</p>
              </div>
              <span className={cn("flex h-6 w-10 flex-none items-center rounded-full p-0.5 transition-colors", draft.vision ? "bg-primary" : "bg-muted")}>
                <span className={cn("h-5 w-5 rounded-full bg-white shadow transition-transform", draft.vision && "translate-x-4")} />
              </span>
            </button>

            {result && (
              <div className={cn("t-caption flex gap-2 rounded-2xl border p-4", result.ok ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-500" : "border-red-500/30 bg-red-500/10 text-red-400")}>
                {result.ok ? <Check className="mt-0.5 h-4 w-4 flex-none" /> : <AlertCircle className="mt-0.5 h-4 w-4 flex-none" />}
                <span>{result.message}</span>
              </div>
            )}

            <div className="space-y-2 pb-6">
              <button
                onClick={saveAndTest}
                disabled={testing}
                className="btn-primary press t-body flex h-12 w-full items-center justify-center gap-2 rounded-2xl font-semibold"
              >
                {testing ? <Loader2 className="h-5 w-5 animate-spin" /> : null}
                {testing ? "Testing…" : "Save & Test"}
              </button>
              {result && !result.ok && (
                <button onClick={saveAnyway} className="press t-body h-12 w-full rounded-2xl border border-border text-muted-foreground">
                  Phir bhi save karo
                </button>
              )}
            </div>
          </div>
        )}
      </div>
    </div>,
    document.body,
  );
}
