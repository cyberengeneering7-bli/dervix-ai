import { useEffect, useRef, useState, type CSSProperties } from "react";
import { useLocation } from "wouter";
import { ArrowUp, ChevronRight, Clock, Code2, FolderOpen, Home, LayoutGrid, LogOut, Menu, Plus, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { useAuth } from "@/hooks/use-auth";
import { listProjects, type ProjectSummary } from "@/lib/projects";
import { DrevixMark } from "@/components/drevix-mark";
import { AmbientLight } from "@/components/ambient-light";

function timeAgo(dateStr: string): string {
  const diff = Math.floor((Date.now() - new Date(dateStr).getTime()) / 1000);
  if (diff < 60) return "just now";
  if (diff < 3600) return `${Math.floor(diff / 60)}m ago`;
  if (diff < 86400) return `${Math.floor(diff / 3600)}h ago`;
  return `${Math.floor(diff / 86400)}d ago`;
}

const delay = (ms: number) => ({ "--d": `${ms}ms` }) as CSSProperties;

function Avatar({ url, initial, size }: { url: string | null; initial: string; size: string }) {
  const [failed, setFailed] = useState(false);
  return url && !failed ? (
    <img
      src={url}
      alt=""
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={cn(size, "flex-none rounded-full object-cover")}
    />
  ) : (
    <div
      className={cn(
        size,
        "t-heading accent-gradient flex flex-none items-center justify-center rounded-full text-[#031a16]",
      )}
    >
      {initial}
    </div>
  );
}

export function HomePage() {
  const [, setLocation] = useLocation();
  const [prompt, setPrompt] = useState("");
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [projects, setProjects] = useState<ProjectSummary[]>([]);
  const [loadingProjects, setLoadingProjects] = useState(true);
  const touchStartX = useRef<number | null>(null);
  const { user, isAuthenticated, logout } = useAuth();

  useEffect(() => {
    if (!isAuthenticated) return;
    setLoadingProjects(true);
    listProjects(5)
      .then(setProjects)
      .catch(() => {})
      .finally(() => setLoadingProjects(false));
  }, [isAuthenticated]);

  const handleSubmit = () => {
    const trimmed = prompt.trim();
    if (!trimmed) return;
    setLocation(`/editor?prompt=${encodeURIComponent(trimmed)}`);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      handleSubmit();
    }
  };

  const go = (path: string) => {
    setSidebarOpen(false);
    setLocation(path);
  };

  const firstName = user?.firstName ?? null;
  const initial = firstName?.[0]?.toUpperCase() ?? user?.email?.[0]?.toUpperCase() ?? "U";
  const displayName = [user?.firstName, user?.lastName].filter(Boolean).join(" ") || "Drevix user";

  const nav = [
    { label: "Home", icon: Home, active: true, action: () => setSidebarOpen(false) },
    { label: "Projects", icon: LayoutGrid, active: false, action: () => go("/projects") },
  ];

  return (
    <div className="relative min-h-[100dvh] overflow-x-hidden text-white">
      <AmbientLight />

      {/* ── Sidebar backdrop ── */}
      <div
        className={cn(
          "fixed inset-0 z-40 bg-black/50 backdrop-blur-sm transition-opacity duration-300",
          sidebarOpen ? "opacity-100" : "pointer-events-none opacity-0",
        )}
        onClick={() => setSidebarOpen(false)}
      />

      {/* ── Sidebar ── */}
      <aside
        aria-hidden={!sidebarOpen}
        onTouchStart={(e) => { touchStartX.current = e.touches[0].clientX; }}
        onTouchEnd={(e) => {
          if (touchStartX.current !== null && e.changedTouches[0].clientX - touchStartX.current < -64) {
            setSidebarOpen(false);
          }
          touchStartX.current = null;
        }}
        className={cn(
          "glass-2 fixed bottom-0 left-0 top-0 z-50 flex w-[304px] max-w-[88vw] flex-col rounded-r-3xl",
          "transition-transform duration-[360ms] [transition-timing-function:var(--ease-sheet)]",
          sidebarOpen ? "translate-x-0" : "-translate-x-full",
        )}
      >
        {/* Profile */}
        <div className={cn("flex items-center gap-4 p-4 pt-6", sidebarOpen && "anim-fade-up")} style={delay(40)}>
          <Avatar url={user?.profileImageUrl ?? null} initial={initial} size="h-12 w-12" />
          <div className="min-w-0 flex-1">
            <p className="t-heading truncate">{displayName}</p>
            <p className="t-caption truncate text-white/50">{user?.email ?? ""}</p>
          </div>
          <button
            onClick={() => setSidebarOpen(false)}
            className="press flex h-10 w-10 flex-none items-center justify-center rounded-xl text-white/60 hover:bg-white/10 hover:text-white"
            aria-label="Close menu"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Primary action */}
        <div className={cn("px-4 pb-4", sidebarOpen && "anim-fade-up")} style={delay(100)}>
          <button
            onClick={() => go("/editor")}
            className="btn-primary press t-body flex h-12 w-full items-center justify-center gap-2 rounded-2xl font-semibold"
          >
            <Plus className="h-5 w-5" />
            New project
          </button>
        </div>

        {/* Navigation */}
        <nav className="flex-1 px-4">
          <p className={cn("t-caption px-4 pb-2 uppercase text-white/35", sidebarOpen && "anim-fade-up")} style={{ ...delay(140), letterSpacing: "0.12em" }}>
            Workspace
          </p>
          <div className="space-y-1">
            {nav.map(({ label, icon: Icon, active, action }, i) => (
              <button
                key={label}
                onClick={action}
                style={delay(180 + i * 48)}
                className={cn(
                  "press t-body relative flex h-12 w-full items-center gap-4 rounded-2xl px-4 text-left",
                  sidebarOpen && "anim-fade-up",
                  active ? "glass-1 font-medium text-white" : "text-white/60 hover:bg-white/5 hover:text-white",
                )}
              >
                {active && <span className="absolute left-0 top-3 h-6 w-1 rounded-r-full accent-gradient" />}
                <Icon className="h-5 w-5 flex-none" />
                {label}
              </button>
            ))}
          </div>
        </nav>

        {/* Footer */}
        <div className="p-4 pb-6">
          <button
            onClick={() => { setSidebarOpen(false); void logout(); }}
            className="press t-body flex h-12 w-full items-center gap-4 rounded-2xl px-4 text-white/60 hover:bg-red-500/10 hover:text-red-300"
          >
            <LogOut className="h-5 w-5 flex-none" />
            Log out
          </button>
          <p className="t-caption pt-4 text-center text-white/25">Drevix AI · v0.1</p>
        </div>
      </aside>

      {/* ── Page ── */}
      <div className="relative z-10">
        <header className="flex items-center gap-4 px-4 pb-2 pt-[max(16px,env(safe-area-inset-top))]">
          <button
            onClick={() => setSidebarOpen(true)}
            className="glass-1 press flex h-10 w-10 items-center justify-center rounded-xl text-white/80 hover:text-white"
            aria-label="Open menu"
          >
            <Menu className="h-5 w-5" />
          </button>
          <div className="flex items-center gap-2">
            <DrevixMark className="h-6 w-6" />
            <span className="t-heading">Drevix AI</span>
          </div>
        </header>

        <main className="px-4 pb-10 pt-8">
          {/* Greeting */}
          <h1 className="t-title anim-fade-up mb-6" style={delay(0)}>
            {firstName ? `Hi ${firstName},` : "Hi,"}
            <span className="block text-white/55">what do you want to make?</span>
          </h1>

          {/* Prompt */}
          <div className="glass-2 prompt-card anim-fade-up mb-10 rounded-3xl" style={delay(80)}>
            <textarea
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              onKeyDown={handleKeyDown}
              placeholder="Create a mobile app that…"
              rows={3}
              className="t-body w-full resize-none bg-transparent p-4 pb-2 text-white outline-none placeholder:text-white/30"
            />
            <div className="flex justify-end p-4 pt-0">
              <button
                onClick={handleSubmit}
                disabled={!prompt.trim()}
                className="btn-primary press flex h-10 w-10 items-center justify-center rounded-xl"
                aria-label="Send"
              >
                <ArrowUp className="h-5 w-5" />
              </button>
            </div>
          </div>

          {/* Recent projects */}
          <section className="anim-fade-up" style={delay(160)}>
            <div className="mb-4 flex items-center justify-between">
              <h2 className="t-heading">Recent projects</h2>
              <button
                onClick={() => setLocation("/projects")}
                className="t-caption press flex h-8 items-center gap-1 rounded-lg px-2 text-[hsl(168,85%,55%)] hover:bg-white/5"
              >
                View all
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>

            {loadingProjects ? (
              <div className="space-y-2">
                {[0, 1].map((i) => (
                  <div key={i} className="skeleton h-20 rounded-2xl" />
                ))}
              </div>
            ) : projects.length === 0 ? (
              <div className="glass-1 flex flex-col items-center gap-2 rounded-2xl p-8 text-center">
                <FolderOpen className="h-8 w-8 text-white/30" />
                <p className="t-body text-white/60">No projects yet</p>
                <p className="t-caption text-white/35">Describe your idea above to start your first one.</p>
              </div>
            ) : (
              <div className="space-y-2">
                {projects.map((project, i) => (
                  <button
                    key={project.id}
                    onClick={() => setLocation(`/editor?projectId=${project.id}`)}
                    style={delay(200 + i * 64)}
                    className="glass-1 press anim-fade-up flex w-full items-center gap-4 rounded-2xl p-4 text-left hover:bg-white/[0.07]"
                  >
                    <div className="thumb-gradient flex h-12 w-12 flex-none items-center justify-center rounded-xl">
                      <Code2 className="h-6 w-6 text-[hsl(168,85%,60%)]" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="t-body truncate font-medium">{project.name}</p>
                      <p className="t-caption mt-1 flex items-center gap-1 text-white/45">
                        <Clock className="h-3 w-3" />
                        {timeAgo(project.updatedAt)}
                      </p>
                    </div>
                    <ChevronRight className="h-5 w-5 flex-none text-white/25" />
                  </button>
                ))}
              </div>
            )}
          </section>
        </main>
      </div>
    </div>
  );
}
