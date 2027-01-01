import { useEffect, useRef, useState } from "react";
import { ArrowUp, FileCode, Loader2, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { ImageIcon } from "@/components/mini-icons";

const PASTE_LINES = 20;
const PASTE_CHARS = 1500;
const MAX_IMAGES = 4;
const MAX_HEIGHT = 144; // 18 × 8

export interface ComposerPayload {
  /** full text sent to the model (typed text + pasted blocks) */
  prompt: string;
  /** what the chat bubble shows */
  display: string;
  images: string[];
  pasteLines: number[];
}

interface Props {
  running: boolean;
  /** false while no provider is set up */
  ready: boolean;
  vision: boolean;
  initialText?: string;
  onSend: (payload: ComposerPayload) => void;
  onStop: () => void;
}

async function compressImage(file: File): Promise<string> {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error("image"));
      el.src = url;
    });
    const scale = Math.min(1, 1600 / Math.max(img.width, img.height));
    const w = Math.max(1, Math.round(img.width * scale));
    const h = Math.max(1, Math.round(img.height * scale));
    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("canvas");
    ctx.drawImage(img, 0, 0, w, h);
    return canvas.toDataURL("image/jpeg", 0.82);
  } finally {
    URL.revokeObjectURL(url);
  }
}

export function AgentComposer({ running, ready, vision, initialText, onSend, onStop }: Props) {
  const [text, setText] = useState(initialText ?? "");
  const [pastes, setPastes] = useState<Array<{ id: string; text: string; lines: number }>>([]);
  const [images, setImages] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const taRef = useRef<HTMLTextAreaElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  // Grow with the text, then scroll inside the box once it is 6 lines tall.
  useEffect(() => {
    const el = taRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, MAX_HEIGHT)}px`;
  }, [text]);

  const hasContent = text.trim().length > 0 || pastes.length > 0 || images.length > 0;
  const canSend = hasContent && ready && !running && !busy;

  const send = () => {
    if (!canSend) return;
    if (images.length > 0 && !vision) {
      setNotice("Is provider mein Vision OFF hai. Providers mein Vision ON karo, ya image hata do.");
      return;
    }
    const typed = text.trim();
    const pastedBlocks = pastes.map((p) => `\n\n[Pasted text]\n${p.text}\n[/Pasted text]`).join("");
    onSend({
      prompt: `${typed}${pastedBlocks}`.trim(),
      display: typed,
      images,
      pasteLines: pastes.map((p) => p.lines),
    });
    setText("");
    setPastes([]);
    setImages([]);
    setNotice(null);
  };

  const onKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    // On a phone Enter makes a new line (send with the button). On a computer Enter sends.
    const touch = window.matchMedia("(pointer: coarse)").matches;
    if (e.key === "Enter" && !e.shiftKey && !touch && !e.nativeEvent.isComposing) {
      e.preventDefault();
      send();
    }
  };

  const onPaste = (e: React.ClipboardEvent<HTMLTextAreaElement>) => {
    const pasted = e.clipboardData.getData("text");
    if (!pasted) return;
    const lines = pasted.split("\n").length;
    if (lines > PASTE_LINES || pasted.length > PASTE_CHARS) {
      e.preventDefault();
      setPastes((prev) => [...prev, { id: crypto.randomUUID(), text: pasted, lines }]);
    }
  };

  const onPickImages = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const picked = Array.from(e.target.files ?? []);
    e.target.value = "";
    if (picked.length === 0) return;
    const room = MAX_IMAGES - images.length;
    if (room <= 0) {
      setNotice(`Ek baar mein ${MAX_IMAGES} image tak.`);
      return;
    }
    setBusy(true);
    setNotice(null);
    try {
      const done: string[] = [];
      for (const file of picked.slice(0, room)) done.push(await compressImage(file));
      setImages((prev) => [...prev, ...done]);
      if (picked.length > room) setNotice(`Sirf ${MAX_IMAGES} image jodi gayi.`);
    } catch {
      setNotice("Image nahi khul payi. Doosri image try karo.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="px-4 pb-[max(16px,env(safe-area-inset-bottom))] pt-2">
      {notice && <p className="t-caption mb-2 text-amber-500">{notice}</p>}
      <div className="prompt-card rounded-3xl border border-border bg-card/90 shadow-lg backdrop-blur">
        {(pastes.length > 0 || images.length > 0) && (
          <div className="flex flex-wrap gap-2 p-3 pb-0">
            {images.map((src, i) => (
              <div key={i} className="relative h-14 w-14 overflow-hidden rounded-xl border border-border">
                <img src={src} alt="" className="h-full w-full object-cover" />
                <button
                  onClick={() => setImages((prev) => prev.filter((_, idx) => idx !== i))}
                  className="absolute right-0.5 top-0.5 flex h-5 w-5 items-center justify-center rounded-full bg-black/70 text-white"
                  aria-label="Remove image"
                >
                  <X className="h-3 w-3" />
                </button>
              </div>
            ))}
            {pastes.map((p) => (
              <div key={p.id} className="t-caption flex h-14 items-center gap-2 rounded-xl border border-border bg-muted/40 pl-3 pr-1">
                <FileCode className="h-4 w-4 text-primary" />
                <span>Pasted text · {p.lines} lines</span>
                <button
                  onClick={() => setPastes((prev) => prev.filter((x) => x.id !== p.id))}
                  className="flex h-8 w-8 items-center justify-center rounded-lg text-muted-foreground hover:text-foreground"
                  aria-label="Remove pasted text"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            ))}
          </div>
        )}

        <textarea
          ref={taRef}
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={onKeyDown}
          onPaste={onPaste}
          rows={1}
          placeholder={ready ? "Kya banana hai? Likho…" : "Pehle AI provider jodo"}
          className="t-body block max-h-36 w-full resize-none bg-transparent px-4 pb-1 pt-4 text-foreground outline-none placeholder:text-muted-foreground/60"
        />

        <div className="flex items-center justify-between p-2">
          <button
            onClick={() => fileRef.current?.click()}
            disabled={busy || running}
            className="press flex h-10 w-10 items-center justify-center rounded-xl text-muted-foreground hover:bg-muted/50 hover:text-foreground disabled:opacity-40"
            aria-label="Attach image"
          >
            {busy ? <Loader2 className="h-5 w-5 animate-spin" /> : <ImageIcon className="h-5 w-5" />}
          </button>
          <input ref={fileRef} type="file" accept="image/*" multiple hidden onChange={onPickImages} />

          {running ? (
            <button
              onClick={onStop}
              className="press flex h-10 w-10 items-center justify-center rounded-xl bg-red-500/90 text-white"
              aria-label="Stop"
            >
              <span className="h-3 w-3 rounded-[2px] bg-white" />
            </button>
          ) : (
            <button
              onClick={send}
              disabled={!canSend}
              className={cn("btn-primary press flex h-10 w-10 items-center justify-center rounded-xl")}
              aria-label="Send"
            >
              <ArrowUp className="h-5 w-5" />
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
