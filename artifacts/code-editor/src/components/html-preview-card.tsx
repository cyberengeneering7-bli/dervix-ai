import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Check, Copy, FileCode2, Play, X } from "lucide-react";
import { cn } from "@/lib/utils";

/* ── Copy helper (works in browsers and in the Android WebView) ── */

export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    try {
      const ta = document.createElement("textarea");
      ta.value = text;
      ta.style.position = "fixed";
      ta.style.opacity = "0";
      document.body.appendChild(ta);
      ta.select();
      const ok = document.execCommand("copy");
      document.body.removeChild(ta);
      return ok;
    } catch {
      return false;
    }
  }
}

export function CopyButton({
  text,
  label,
  className,
}: {
  text: string;
  label?: string;
  className?: string;
}) {
  const [copied, setCopied] = useState(false);
  return (
    <button
      type="button"
      onClick={async () => {
        if (await copyText(text)) {
          setCopied(true);
          window.setTimeout(() => setCopied(false), 1500);
        }
      }}
      className={cn(
        "inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[10px] text-muted-foreground hover:text-foreground hover:bg-muted/50 transition-colors",
        className,
      )}
      aria-label="Copy code"
    >
      {copied ? <Check className="h-3 w-3 text-emerald-500" /> : <Copy className="h-3 w-3" />}
      {label && <span>{copied ? "Copied" : label}</span>}
    </button>
  );
}

/* ── Put linked CSS / JS files of the project inside the HTML so the preview works ── */

type SiblingFile = { name: string; content: string };

function baseName(path: string): string {
  return path.replace(/\\/g, "/").split("/").pop()!.toLowerCase();
}

export function inlineProjectAssets(html: string, siblings: SiblingFile[] = []): string {
  const find = (href: string) => siblings.find((f) => baseName(f.name) === baseName(href));
  let out = html.replace(/<link\b[^>]*rel=["']stylesheet["'][^>]*>/gi, (tag) => {
    const href = /href=["']([^"']+)["']/i.exec(tag)?.[1];
    const file = href && !/^https?:|^\/\//i.test(href) ? find(href) : undefined;
    return file ? `<style>\n${file.content}\n</style>` : tag;
  });
  out = out.replace(/<script\b[^>]*\bsrc=["']([^"']+)["'][^>]*>\s*<\/script>/gi, (tag, src: string) => {
    const file = !/^https?:|^\/\//i.test(src) ? find(src) : undefined;
    return file ? `<script>\n${file.content.replace(/<\/script/gi, "<\\/script")}\n</script>` : tag;
  });
  return out;
}

export function isHtmlFile(name: string): boolean {
  return /\.html?$/i.test(name);
}

/* ── Preview card: small live thumbnail + Preview (full screen) + Copy ── */

const THUMB_W = 1024;
const THUMB_H = 640;

export function HtmlPreviewCard({
  name,
  html,
  siblings,
}: {
  name: string;
  html: string;
  siblings?: SiblingFile[];
}) {
  const [full, setFull] = useState(false);
  const [scale, setScale] = useState(0.33);
  const boxRef = useRef<HTMLDivElement>(null);
  const doc = useMemo(() => inlineProjectAssets(html, siblings), [html, siblings]);

  useEffect(() => {
    const el = boxRef.current;
    if (!el) return;
    const update = () => setScale(Math.max(el.clientWidth, 1) / THUMB_W);
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  return (
    <>
      <div className="overflow-hidden rounded-xl border border-border/50 bg-background/40">
        <div className="flex items-center gap-2 border-b border-border/30 bg-muted/20 px-3 py-2">
          <FileCode2 className="h-3.5 w-3.5 flex-none text-primary" />
          <span className="truncate font-mono text-[11px] text-foreground/80">{name}</span>
          <CopyButton text={html} label="Copy" className="ml-auto" />
        </div>

        <div
          ref={boxRef}
          className="relative w-full overflow-hidden bg-white"
          style={{ height: THUMB_H * scale }}
        >
          <iframe
            title={`preview-${name}`}
            srcDoc={doc}
            sandbox="allow-scripts"
            tabIndex={-1}
            style={{
              width: THUMB_W,
              height: THUMB_H,
              border: 0,
              transform: `scale(${scale})`,
              transformOrigin: "top left",
              pointerEvents: "none",
            }}
          />
        </div>

        <button
          type="button"
          onClick={() => setFull(true)}
          className="flex w-full items-center justify-center gap-1.5 border-t border-border/30 bg-primary/10 py-2 text-[11px] font-medium text-primary hover:bg-primary/15 transition-colors"
        >
          <Play className="h-3 w-3" /> Preview
        </button>
      </div>

      {full &&
        createPortal(
          <div className="fixed inset-0 z-[100] flex flex-col bg-[#0d1117]">
            <div className="flex items-center gap-2 px-3 py-2 pt-[max(0.5rem,env(safe-area-inset-top))] border-b border-white/10">
              <FileCode2 className="h-4 w-4 text-primary" />
              <span className="truncate font-mono text-xs text-white/80">{name}</span>
              <button
                type="button"
                onClick={() => setFull(false)}
                className="ml-auto rounded-lg p-2 text-white/70 hover:bg-white/10"
                aria-label="Close preview"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <iframe
              title={`preview-full-${name}`}
              srcDoc={doc}
              sandbox="allow-scripts allow-forms allow-modals"
              className="w-full flex-1 border-0 bg-white"
            />
          </div>,
          document.body,
        )}
    </>
  );
}
