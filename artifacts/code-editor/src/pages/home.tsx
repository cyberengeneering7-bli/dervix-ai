import { useState, useRef, useEffect } from "react";
import { useLocation } from "wouter";
import {
  PanelLeft, Maximize2, Search, Plus, Mic, ArrowUp, Download,
  Home, LayoutGrid, Globe, Layers, Shield, Gift, Settings,
  Lightbulb, BookOpen, ChevronDown, Link2, MoreVertical,
  Lock, Code2, ArrowRight, Loader2, LogOut,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { useAuth } from "@/hooks/use-auth";
import { listProjects, type ProjectSummary } from "@/lib/projects";

function timeAgo(dateStr: string): string {
  const date = new Date(dateStr);
  const diff = Math.floor((Date.now() - date.getTime()) / 1000);
  if (diff < 60) return "just now";
  if (diff < 3600) return `${Math.floor(diff / 60)}m ago`;
  if (diff < 86400) return `${Math.floor(diff / 3600)}h ago`;
  return `${Math.floor(diff / 86400)}d ago`;
}

export function HomePage() {
  const [, setLocation] = useLocation();
  const [prompt, setPrompt] = useState("");
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [projects, setProjects] = useState<ProjectSummary[]>([]);
  const [loadingProjects, setLoadingProjects] = useState(false);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const { user, isAuthenticated, isLoading, logout } = useAuth();

  useEffect(() => {
    if (!isAuthenticated) return;
    setLoadingProjects(true);
    listProjects(5)
      .then((list) => setProjects(list))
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

  const greeting = user?.firstName
    ? `Hi ${user.firstName}, what do you want to make?`
    : "Hi, what do you want to make?";

  const userInitial = user?.firstName?.[0]?.toUpperCase() ?? user?.email?.[0]?.toUpperCase() ?? "U";
  const workspaceName = user?.firstName ? `${user.firstName}'s Works...` : "My Workspace";

  return (
    <div className="min-h-screen bg-[#0d1117] text-white overflow-x-hidden relative">

      {/* ── SIDEBAR BACKDROP ── */}
      <div
        className={cn(
          "fixed inset-0 z-40 bg-black/60 transition-opacity duration-300",
          sidebarOpen ? "opacity-100 pointer-events-auto" : "opacity-0 pointer-events-none"
        )}
        onClick={() => setSidebarOpen(false)}
      />

      {/* ── SLIDE-OUT SIDEBAR ── */}
      <aside
        className={cn(
          "fixed top-0 left-0 bottom-0 z-50 w-[280px] bg-[#1c1f26] flex flex-col",
          "transition-transform duration-300 ease-in-out shadow-2xl",
          sidebarOpen ? "translate-x-0" : "-translate-x-full"
        )}
      >
        {/* Sidebar top bar */}
        <div className="flex items-center justify-between px-2 pt-3 pb-2">
          <button className="flex items-center gap-2 px-2 py-1.5 rounded-lg hover:bg-white/5 transition-colors cursor-pointer min-w-0">
            <div className="w-7 h-7 rounded-full bg-primary flex items-center justify-center text-xs font-bold text-primary-foreground flex-none">
              {userInitial}
            </div>
            <span className="text-sm font-medium text-white/90 truncate">{workspaceName}</span>
            <ChevronDown className="w-3.5 h-3.5 text-white/40 flex-none" />
          </button>
          <button className="p-2 rounded-lg text-white/40 hover:text-white hover:bg-white/5 transition-colors">
            <Search className="w-4 h-4" />
          </button>
        </div>

        {/* Create / Import buttons */}
        <div className="px-2 pb-2 flex flex-col gap-1.5">
          <button
            onClick={() => { setSidebarOpen(false); setLocation("/editor"); }}
            className="flex items-center gap-2.5 px-3 py-2.5 rounded-lg border border-white/10 text-sm font-medium text-white hover:bg-white/5 transition-colors w-full text-left"
          >
            <Plus className="w-4 h-4" />
            Create something new
          </button>
          <button className="flex items-center gap-2.5 px-3 py-2.5 rounded-lg border border-white/10 text-sm text-white/60 hover:bg-white/5 transition-colors w-full text-left">
            <Download className="w-4 h-4" />
            Import code or design
          </button>
        </div>

        {/* Nav items */}
        <nav className="flex-1 px-2 py-1 overflow-y-auto">
          {[
            { label: "Home", icon: Home, active: true, action: () => setSidebarOpen(false) },
            { label: "Projects", icon: LayoutGrid, action: () => { setSidebarOpen(false); setLocation("/projects"); } },
            { label: "Published Projects", icon: Globe, action: () => {} },
            { label: "Integrations", icon: Layers, action: () => {} },
            { label: "Security", icon: Shield, action: () => {} },
            { label: "Promotions", icon: Gift, action: () => {} },
            { label: "Settings", icon: Settings, action: () => {} },
          ].map(({ label, icon: Icon, active, action }) => (
            <button
              key={label}
              onClick={action}
              className={cn(
                "flex items-center gap-3 w-full px-3 py-2.5 rounded-lg text-sm transition-colors text-left",
                active
                  ? "bg-white/10 text-white font-medium"
                  : "text-white/60 hover:bg-white/5 hover:text-white"
              )}
            >
              <Icon className="w-4 h-4 flex-none" />
              {label}
            </button>
          ))}
        </nav>

        {/* Bottom section */}
        <div className="px-2 pb-4 space-y-1">
          <div className="border-t border-white/5 pt-2">
            {[
              { label: "Learn", icon: Lightbulb },
              { label: "Documentation", icon: BookOpen },
            ].map(({ label, icon: Icon }) => (
              <button
                key={label}
                className="flex items-center gap-3 w-full px-3 py-2 rounded-lg text-sm text-white/40 hover:text-white hover:bg-white/5 transition-colors text-left"
              >
                <Icon className="w-4 h-4 flex-none" />
                {label}
              </button>
            ))}
          </div>

          {/* Auth row */}
          {!isLoading && isAuthenticated && (
            <button
              onClick={() => { setSidebarOpen(false); logout(); }}
              className="flex items-center gap-3 w-full px-3 py-2 rounded-lg text-sm text-white/40 hover:text-white hover:bg-white/5 transition-colors"
            >
              <LogOut className="w-4 h-4" />
              Log out
            </button>
          )}

          <p className="text-center text-[10px] text-white/20 pt-1">
            Drevix AI • v0.1
          </p>
        </div>
      </aside>

      {/* ── TOP HEADER ── */}
      <header className="flex items-center justify-between px-3 py-2.5 sticky top-0 z-30 bg-[#0d1117]/90 backdrop-blur-sm">
        <div className="flex items-center gap-1">
          <button
            onClick={() => setSidebarOpen(true)}
            className="p-2 rounded-lg text-white/60 hover:text-white hover:bg-white/5 transition-colors"
          >
            <PanelLeft className="w-5 h-5" />
          </button>
          <button className="p-2 rounded-lg text-white/60 hover:text-white hover:bg-white/5 transition-colors">
            <Maximize2 className="w-4 h-4" />
          </button>
        </div>
        <div className="flex items-center gap-1">
          <button className="p-2 rounded-lg text-white/60 hover:text-white hover:bg-white/5 transition-colors">
            <Search className="w-5 h-5" />
          </button>
        </div>
      </header>

      {/* ── MAIN CONTENT ── */}
      <main className="px-4 pt-6 pb-10">

        {/* Greeting */}
        <h1 className="text-[22px] font-bold text-white mb-5 leading-snug">
          {isAuthenticated ? greeting : "Hi, what do you want to make?"}
        </h1>

        {/* Prompt input box */}
        <div
          className={cn(
            "rounded-2xl border bg-white/[0.04] mb-4 transition-colors duration-200",
            prompt ? "border-primary/50" : "border-white/10 focus-within:border-white/20"
          )}
        >
          <textarea
            ref={textareaRef}
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder="Create a mobile app that..."
            rows={3}
            className="w-full bg-transparent px-4 pt-4 pb-2 text-sm text-white placeholder:text-white/25 resize-none outline-none font-sans leading-relaxed"
          />
          <div className="flex items-center justify-between px-3 pb-3 pt-1">
            <button className="p-1.5 rounded-lg text-white/30 hover:text-white hover:bg-white/5 transition-colors">
              <Plus className="w-4 h-4" />
            </button>
            <div className="flex items-center gap-1">
              <button className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs text-white/40 hover:text-white border border-white/8 hover:bg-white/5 transition-colors">
                <div className="w-3 h-3 rounded-sm border border-white/25 flex-none" />
                Plan
              </button>
              <button className="p-1.5 rounded-lg text-white/30 hover:text-white hover:bg-white/5 transition-colors">
                <Mic className="w-4 h-4" />
              </button>
              <button
                onClick={handleSubmit}
                disabled={!prompt.trim()}
                className={cn(
                  "p-1.5 rounded-lg transition-colors",
                  prompt.trim()
                    ? "bg-primary text-primary-foreground hover:opacity-90"
                    : "text-white/15 cursor-not-allowed"
                )}
              >
                <ArrowUp className="w-4 h-4" />
              </button>
            </div>
          </div>
        </div>

        {/* Recent projects */}
        {isAuthenticated && (
          <section>
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-[15px] font-semibold text-white">Your recent Projects</h2>
              <button
                onClick={() => setLocation("/projects")}
                className="flex items-center gap-1 text-sm text-white/40 hover:text-white transition-colors"
              >
                View All
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>

            {loadingProjects ? (
              <div className="flex justify-center py-10">
                <Loader2 className="w-5 h-5 animate-spin text-white/20" />
              </div>
            ) : projects.length === 0 ? (
              <div className="py-10 text-center text-sm text-white/25">
                No projects yet — create your first one above!
              </div>
            ) : (
              <div className="space-y-2">
                {projects.map((project) => (
                  <button
                    key={project.id}
                    onClick={() => setLocation(`/editor?projectId=${project.id}`)}
                    className="group flex items-center gap-3 w-full px-3 py-3 rounded-xl bg-white/[0.03] border border-white/5 hover:bg-white/[0.06] hover:border-white/10 transition-all text-left"
                  >
                    {/* Thumbnail */}
                    <div className="w-12 h-12 rounded-lg bg-[#0d1117] border border-white/8 flex items-center justify-center flex-none overflow-hidden">
                      <Code2 className="w-5 h-5 text-primary/50" />
                    </div>

                    {/* Info */}
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-medium text-white truncate">{project.name}</p>
                      <div className="flex items-center gap-2 mt-0.5">
                        <Lock className="w-3 h-3 text-white/25 flex-none" />
                        <span className="text-xs text-white/35">{timeAgo(project.updatedAt)}</span>
                        <span className="text-xs text-white/25">Waiting for you</span>
                      </div>
                    </div>

                    {/* Action icons */}
                    <div className="flex items-center gap-0.5 opacity-0 group-hover:opacity-100 transition-opacity flex-none">
                      <span className="p-1.5 rounded-lg text-white/35 hover:text-white hover:bg-white/10">
                        <Link2 className="w-3.5 h-3.5" />
                      </span>
                      <span className="p-1.5 rounded-lg text-white/35 hover:text-white hover:bg-white/10">
                        <MoreVertical className="w-3.5 h-3.5" />
                      </span>
                    </div>
                  </button>
                ))}
              </div>
            )}
          </section>
        )}

      </main>
    </div>
  );
}
