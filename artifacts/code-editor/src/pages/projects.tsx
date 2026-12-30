import { useState, useEffect } from "react";
import { useLocation } from "wouter";
import { useAuth } from "@/hooks/use-auth";
import { deleteProject, listProjects, updateProject, type ProjectSummary } from "@/lib/projects";
import {
  ChevronLeft, Search, Plus, Loader2, LogIn, Code2,
  Trash2, Clock, FolderOpen, PencilLine, Check, X,
  LayoutGrid, List, ChevronDown, Lock, MoreVertical, Link2, FileCode2,
} from "lucide-react";
import { cn } from "@/lib/utils";

function getFileCount(fileCount: unknown): number {
  if (Array.isArray(fileCount)) return fileCount.length;
  return 0;
}

function timeAgo(dateStr: string): string {
  const date = new Date(dateStr);
  const diff = Math.floor((Date.now() - date.getTime()) / 1000);
  if (diff < 60) return "just now";
  if (diff < 3600) return `${Math.floor(diff / 60)}m ago`;
  if (diff < 86400) return `${Math.floor(diff / 3600)}h ago`;
  return `${Math.floor(diff / 86400)}d ago`;
}

export function ProjectsPage() {
  const [, setLocation] = useLocation();
  const { isLoading: authLoading, isAuthenticated, login } = useAuth();
  const [projects, setProjects] = useState<ProjectSummary[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameValue, setRenameValue] = useState("");
  const [viewMode, setViewMode] = useState<"grid" | "list">("list");
  const [searchQuery, setSearchQuery] = useState("");
  const [searchOpen, setSearchOpen] = useState(false);

  useEffect(() => {
    if (!isAuthenticated && !authLoading) return;
    if (!isAuthenticated) return;
    fetchProjects();
  }, [isAuthenticated, authLoading]);

  async function fetchProjects() {
    setIsLoading(true);
    try {
      setProjects(await listProjects());
    } finally {
      setIsLoading(false);
    }
  }

  async function handleDelete(id: string) {
    setDeletingId(id);
    try {
      await deleteProject(id);
      setProjects((prev) => prev.filter((p) => p.id !== id));
    } finally {
      setDeletingId(null);
    }
  }

  async function handleRenameConfirm(id: string) {
    const newName = renameValue.trim();
    if (!newName) { setRenamingId(null); return; }
    await updateProject(id, { name: newName });
    setProjects((prev) => prev.map((p) => p.id === id ? { ...p, name: newName } : p));
    setRenamingId(null);
  }

  const filteredProjects = projects.filter((p) =>
    p.name.toLowerCase().includes(searchQuery.toLowerCase())
  );

  if (authLoading) {
    return (
      <div className="min-h-screen bg-[#0d1117] flex items-center justify-center">
        <Loader2 className="w-6 h-6 animate-spin text-white/30" />
      </div>
    );
  }

  if (!isAuthenticated) {
    return (
      <div className="min-h-screen bg-[#0d1117] flex flex-col items-center justify-center gap-6 px-4">
        <div className="flex items-center gap-2.5 select-none">
          <div className="w-8 h-8 rounded-lg bg-primary flex items-center justify-center shadow-lg shadow-primary/30">
            <Code2 className="w-4 h-4 text-primary-foreground" />
          </div>
          <span className="text-xl font-bold text-white tracking-tight">Drevix AI</span>
        </div>
        <div className="text-center">
          <h2 className="text-2xl font-bold text-white mb-2">Sign in to view your projects</h2>
          <p className="text-white/40 mb-6 text-sm">Your saved projects are tied to your account.</p>
          <button
            onClick={login}
            className="flex items-center gap-2 px-5 py-2.5 rounded-xl bg-primary text-primary-foreground font-semibold text-sm hover:opacity-90 transition-opacity mx-auto"
          >
            <LogIn className="w-4 h-4" />
            Log in
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#0d1117] text-white">

      {/* Header */}
      <header className="flex items-center justify-between px-3 py-3 border-b border-white/5 sticky top-0 z-10 bg-[#0d1117]/95 backdrop-blur-sm">
        <button
          onClick={() => setLocation("/")}
          className="p-2 rounded-lg text-white/60 hover:text-white hover:bg-white/5 transition-colors"
        >
          <ChevronLeft className="w-5 h-5" />
        </button>
        <h1 className="text-base font-semibold text-white absolute left-1/2 -translate-x-1/2">Projects</h1>
        <div className="flex items-center gap-1">
          <button
            onClick={() => setSearchOpen((v) => !v)}
            className="p-2 rounded-lg text-white/60 hover:text-white hover:bg-white/5 transition-colors"
          >
            <Search className="w-5 h-5" />
          </button>
          <button
            onClick={() => setLocation("/editor")}
            className="p-2 rounded-lg text-white/60 hover:text-white hover:bg-white/5 transition-colors"
          >
            <Plus className="w-5 h-5" />
          </button>
        </div>
      </header>

      {/* Search bar */}
      {searchOpen && (
        <div className="px-4 py-3 border-b border-white/5">
          <div className="flex items-center gap-2 px-3 py-2 rounded-xl bg-white/5 border border-white/8">
            <Search className="w-4 h-4 text-white/30 flex-none" />
            <input
              autoFocus
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search projects..."
              className="flex-1 bg-transparent text-sm text-white placeholder:text-white/25 outline-none"
            />
            {searchQuery && (
              <button onClick={() => setSearchQuery("")} className="text-white/30 hover:text-white">
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>
      )}

      <main className="px-4 pt-4 pb-10">

        {/* Filters row */}
        <div className="flex items-center gap-2 mb-3 flex-wrap">
          <button className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/5 border border-white/8 text-xs text-white/60 hover:bg-white/8 transition-colors">
            Any status
            <ChevronDown className="w-3 h-3" />
          </button>
          <button className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/5 border border-white/8 text-xs text-white/60 hover:bg-white/8 transition-colors">
            Any artifact type
            <ChevronDown className="w-3 h-3" />
          </button>
        </div>

        {/* View controls */}
        <div className="flex items-center justify-between mb-4">
          <button className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/5 border border-white/8 text-xs text-white/60 hover:bg-white/8 transition-colors">
            <FolderOpen className="w-3.5 h-3.5" />
            All projects
            <ChevronDown className="w-3 h-3" />
          </button>
          <div className="flex items-center gap-1 p-1 rounded-lg bg-white/5 border border-white/8">
            <button
              onClick={() => setViewMode("grid")}
              className={cn(
                "p-1.5 rounded-md transition-colors",
                viewMode === "grid" ? "bg-white/10 text-white" : "text-white/40 hover:text-white"
              )}
            >
              <LayoutGrid className="w-3.5 h-3.5" />
            </button>
            <button
              onClick={() => setViewMode("list")}
              className={cn(
                "p-1.5 rounded-md transition-colors",
                viewMode === "list" ? "bg-white/10 text-white" : "text-white/40 hover:text-white"
              )}
            >
              <List className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {/* Content */}
        {isLoading ? (
          <div className="flex justify-center py-20">
            <Loader2 className="w-6 h-6 animate-spin text-white/20" />
          </div>
        ) : filteredProjects.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-20 gap-4 text-center">
            <div className="w-16 h-16 rounded-2xl bg-white/[0.04] flex items-center justify-center">
              <FolderOpen className="w-8 h-8 text-white/20" />
            </div>
            <div>
              <h3 className="font-semibold text-white mb-1">
                {searchQuery ? "No projects match your search" : "No projects yet"}
              </h3>
              <p className="text-white/35 text-sm max-w-xs">
                {searchQuery ? "Try a different search term." : "Start coding and hit Save in the editor to create your first project."}
              </p>
            </div>
            {!searchQuery && (
              <button
                onClick={() => setLocation("/editor")}
                className="flex items-center gap-2 px-4 py-2 rounded-xl bg-primary text-primary-foreground font-semibold text-sm hover:opacity-90 transition-opacity mt-1"
              >
                <Plus className="w-4 h-4" />
                Start Coding
              </button>
            )}
          </div>
        ) : viewMode === "list" ? (
          /* ── LIST VIEW ── */
          <div className="space-y-2">
            {filteredProjects.map((project) => (
              <div
                key={project.id}
                className="group flex items-center gap-3 px-3 py-3 rounded-xl bg-white/[0.03] border border-white/5 hover:bg-white/[0.05] hover:border-white/10 transition-all cursor-pointer"
                onClick={() => setLocation(`/editor?projectId=${project.id}`)}
              >
                {/* Thumbnail */}
                <div className="w-12 h-12 rounded-lg bg-[#0d1117] border border-white/8 flex items-center justify-center flex-none">
                  <Code2 className="w-5 h-5 text-primary/50" />
                </div>

                {/* Info */}
                <div className="flex-1 min-w-0">
                  {renamingId === project.id ? (
                    <div
                      className="flex items-center gap-1.5"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <input
                        autoFocus
                        value={renameValue}
                        onChange={(e) => setRenameValue(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === "Enter") handleRenameConfirm(project.id);
                          if (e.key === "Escape") setRenamingId(null);
                        }}
                        className="flex-1 bg-white/5 border border-white/15 rounded-lg px-2 py-1 text-sm text-white outline-none focus:border-primary"
                      />
                      <button onClick={() => handleRenameConfirm(project.id)} className="p-1 text-green-400">
                        <Check className="w-3.5 h-3.5" />
                      </button>
                      <button onClick={() => setRenamingId(null)} className="p-1 text-white/40">
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ) : (
                    <p className="text-sm font-medium text-white truncate">{project.name}</p>
                  )}
                  <div className="flex items-center gap-2 mt-0.5">
                    <Lock className="w-3 h-3 text-white/25 flex-none" />
                    <span className="text-xs text-white/35">{timeAgo(project.updatedAt)}</span>
                    <span className="text-xs text-white/25">Waiting for you</span>
                  </div>
                </div>

                {/* Actions */}
                <div
                  className="flex items-center gap-0.5 opacity-0 group-hover:opacity-100 transition-opacity"
                  onClick={(e) => e.stopPropagation()}
                >
                  <button
                    onClick={() => { setRenamingId(project.id); setRenameValue(project.name); }}
                    className="p-1.5 rounded-lg text-white/30 hover:text-white hover:bg-white/10 transition-colors"
                    title="Rename"
                  >
                    <PencilLine className="w-3.5 h-3.5" />
                  </button>
                  <button
                    onClick={() => handleDelete(project.id)}
                    className="p-1.5 rounded-lg text-white/30 hover:text-red-400 hover:bg-red-400/10 transition-colors"
                    title="Delete"
                    disabled={deletingId === project.id}
                  >
                    {deletingId === project.id
                      ? <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      : <Trash2 className="w-3.5 h-3.5" />}
                  </button>
                  <button className="p-1.5 rounded-lg text-white/30 hover:text-white hover:bg-white/10 transition-colors">
                    <MoreVertical className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        ) : (
          /* ── GRID VIEW ── */
          <div className="grid grid-cols-2 gap-3">
            {filteredProjects.map((project) => (
              <button
                key={project.id}
                onClick={() => setLocation(`/editor?projectId=${project.id}`)}
                className="rounded-xl bg-white/[0.03] border border-white/5 hover:bg-white/[0.06] hover:border-white/10 transition-all text-left overflow-hidden"
              >
                <div className="h-24 bg-[#0a0d12] flex items-center justify-center border-b border-white/5">
                  <Code2 className="w-8 h-8 text-primary/30" />
                </div>
                <div className="p-3">
                  <p className="text-sm font-medium text-white truncate">{project.name}</p>
                  <div className="flex items-center gap-1.5 mt-1">
                    <Lock className="w-2.5 h-2.5 text-white/25" />
                    <span className="text-xs text-white/35">{timeAgo(project.updatedAt)}</span>
                  </div>
                </div>
              </button>
            ))}
          </div>
        )}
      </main>
    </div>
  );
}
