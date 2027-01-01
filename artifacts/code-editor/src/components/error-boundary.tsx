import { Component, type ErrorInfo, type ReactNode } from "react";

interface State {
  failed: boolean;
}

/** If any screen throws, show a calm recovery screen instead of a blank white app. */
export class ErrorBoundary extends Component<{ children: ReactNode }, State> {
  state: State = { failed: false };

  static getDerivedStateFromError(): State {
    return { failed: true };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error("App error:", error, info.componentStack);
  }

  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <div className="flex min-h-[100dvh] flex-col items-center justify-center gap-4 bg-[#0d1117] p-8 text-center text-white">
        <p className="t-title">Kuch gadbad ho gayi</p>
        <p className="t-body max-w-xs text-white/60">App ko dobara kholne se aksar theek ho jata hai. Tera saved kaam safe hai.</p>
        <button
          onClick={() => window.location.reload()}
          className="btn-primary press t-body h-12 rounded-2xl px-8 font-semibold"
        >
          Reload
        </button>
      </div>
    );
  }
}
