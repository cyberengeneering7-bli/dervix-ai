import { useEffect, useRef, useState } from "react";
import { Check, Loader2, ShieldCheck } from "lucide-react";
import { DrevixMark } from "@/components/drevix-mark";
import { isLoginCancelled, useAuth } from "@/hooks/use-auth";

/* ── Animated dotted background (light canvas, ~30fps, pauses when hidden) ── */

const BLOBS = [
  { color: [59, 130, 246], x: 0.5, y: 0.12, r: 0.3, sx: 0.00012, sy: 0.00009 },
  { color: [249, 115, 22], x: 0.18, y: 0.45, r: 0.26, sx: 0.0001, sy: 0.00013 },
  { color: [45, 212, 191], x: 0.85, y: 0.62, r: 0.24, sx: 0.00014, sy: 0.0001 },
  { color: [236, 72, 153], x: 0.3, y: 0.85, r: 0.22, sx: 0.00009, sy: 0.00012 },
  { color: [234, 179, 8], x: 0.1, y: 0.7, r: 0.18, sx: 0.00011, sy: 0.00008 },
];

function DotBackground() {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const GAP = 14;
    let w = 0;
    let h = 0;
    let raf = 0;
    let last = 0;

    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      w = canvas.clientWidth;
      h = canvas.clientHeight;
      canvas.width = Math.floor(w * dpr);
      canvas.height = Math.floor(h * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    const draw = (t: number) => {
      ctx.clearRect(0, 0, w, h);
      const pos = BLOBS.map((b, i) => ({
        ...b,
        cx: (b.x + Math.sin(t * b.sx + i) * 0.08) * w,
        cy: (b.y + Math.cos(t * b.sy + i * 2) * 0.06) * h,
        rad: b.r * Math.max(w, h) * (0.9 + 0.1 * Math.sin(t * 0.0006 + i)),
      }));
      for (let y = GAP / 2; y < h; y += GAP) {
        for (let x = GAP / 2; x < w; x += GAP) {
          let r = 255, g = 255, b = 255, a = 0.07;
          for (const p of pos) {
            const d = Math.hypot(x - p.cx, y - p.cy) / p.rad;
            if (d < 1) {
              const k = (1 - d) * (1 - d);
              if (k * 0.7 > a - 0.07) {
                r = p.color[0]; g = p.color[1]; b = p.color[2];
                a = 0.07 + k * 0.6;
              }
            }
          }
          ctx.fillStyle = `rgba(${r},${g},${b},${a})`;
          ctx.fillRect(x - 1, y - 1, 2, 2);
        }
      }
    };

    const loop = (t: number) => {
      raf = requestAnimationFrame(loop);
      if (document.hidden || t - last < 33) return;
      last = t;
      draw(t);
    };

    resize();
    draw(0);
    if (!reduce) raf = requestAnimationFrame(loop);
    window.addEventListener("resize", resize);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("resize", resize);
    };
  }, []);

  return <canvas ref={ref} className="absolute inset-0 h-full w-full" aria-hidden="true" />;
}

/* ── "Verify you are human" box (UI only — real protection is Google sign-in) ── */

type VerifyState = "idle" | "checking" | "ok";

function VerifyBox({ state, onStart }: { state: VerifyState; onStart: () => void }) {
  return (
    <button
      type="button"
      onClick={state === "idle" ? onStart : undefined}
      disabled={state !== "idle"}
      className="flex w-full items-center justify-between rounded-xl border border-white/15 bg-white/[0.04] px-4 py-3.5 text-left"
      aria-live="polite"
    >
      <span className="flex items-center gap-3">
        {state === "ok" ? (
          <span className="flex h-7 w-7 items-center justify-center rounded-full bg-emerald-500">
            <Check className="h-4 w-4 text-white" strokeWidth={3} />
          </span>
        ) : state === "checking" ? (
          <Loader2 className="h-7 w-7 animate-spin text-white/60" />
        ) : (
          <span className="h-7 w-7 rounded-md border-2 border-white/35" />
        )}
        <span className="text-[15px] text-white/90">
          {state === "ok" ? "Success!" : state === "checking" ? "Verifying…" : "Verify you are human"}
        </span>
      </span>
      <span className="flex flex-col items-end text-[10px] leading-tight text-white/40">
        <span className="flex items-center gap-1 text-[11px] font-semibold tracking-wide text-white/60">
          <ShieldCheck className="h-3.5 w-3.5" /> DREVIX
        </span>
        <span>Security</span>
      </span>
    </button>
  );
}

function GoogleG() {
  return (
    <svg viewBox="0 0 48 48" className="h-5 w-5" aria-hidden="true">
      <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" />
      <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" />
      <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z" />
      <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" />
    </svg>
  );
}

/* ── Screen ── */

export function LoginScreen() {
  const { login } = useAuth();
  const [verify, setVerify] = useState<VerifyState>("idle");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const startVerify = () => {
    setVerify("checking");
    window.setTimeout(() => setVerify("ok"), 1100);
  };

  const handleLogin = async () => {
    if (verify !== "ok" || busy) return;
    if (!navigator.onLine) {
      setError("Internet check karo 📶");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await login();
    } catch (err) {
      if (!isLoginCancelled(err)) {
        console.error("Login failed:", err);
        setError("Login nahi ho paya. Dobara try karo.");
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="relative flex min-h-[100dvh] flex-col overflow-hidden bg-[#0d1117] text-white">
      <DotBackground />

      <div className="relative z-10 flex flex-1 flex-col items-center justify-center px-8 pt-[env(safe-area-inset-top)]">
        <DrevixMark className="h-20 w-20" />
        <h1
          className="mt-8 text-center text-[34px] font-semibold leading-tight tracking-tight"
          style={{ fontFamily: 'Georgia, "Times New Roman", serif' }}
        >
          Welcome to Drevix
        </h1>
        <p className="mt-2 text-center text-sm text-white/45">Write, run and ship code with AI</p>
      </div>

      <div className="relative z-10 space-y-3 px-5 pb-[max(1.5rem,env(safe-area-inset-bottom))]">
        <VerifyBox state={verify} onStart={startVerify} />

        <button
          type="button"
          onClick={handleLogin}
          disabled={verify !== "ok" || busy}
          className="flex w-full items-center justify-center gap-3 rounded-xl bg-white py-3.5 text-[15px] font-medium text-black transition-opacity disabled:opacity-35"
        >
          {busy ? <Loader2 className="h-5 w-5 animate-spin" /> : <GoogleG />}
          {busy ? "Signing in…" : "Continue with Google"}
        </button>

        {error && <p className="text-center text-sm text-red-400">{error}</p>}

        <p className="px-4 pt-2 text-center text-xs leading-relaxed text-white/35">
          By continuing, you agree to our <span className="underline">Terms of Service</span> and have read our{" "}
          <span className="underline">Privacy Policy</span>.
        </p>
      </div>
    </div>
  );
}

export function SplashScreen() {
  return (
    <div className="flex min-h-[100dvh] items-center justify-center bg-[#0d1117]">
      <DrevixMark className="h-16 w-16 animate-pulse" />
    </div>
  );
}
