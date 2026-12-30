import { useMemo, useState } from "react";
import { DiffEditor, type BeforeMount } from "@monaco-editor/react";
import { structuredPatch } from "diff";
import {
  AlertCircle,
  ArrowLeft,
  Check,
  ChevronDown,
  ChevronUp,
  FileCode2,
  FilePlus,
  FileText,
  Loader2,
  MinusCircle,
  Search,
  Terminal,
  Wrench,
} from "lucide-react";
import { cn } from "@/lib/utils";

export type AiActionStatus = "running" | "done" | "failed" | "cancelled";

export interface AiAction {
  id: string;
  label: string;
  status: AiActionStatus;
  kind?: string;
  fileName?: string;
  changeType?: string;
  diff?: {
    oldContent: string;
    newContent: string;
    language: string;
  };
}

export interface ActionGroupProps {
  actions: AiAction[];
  onOpenDiff?: (action: AiAction) => void;
  showThinking?: boolean;
  className?: string;
}

export interface DiffScreenProps {
  action: AiAction;
  onBack: () => void;
  className?: string;
}

function actionIcon(action: AiAction) {
  if (action.changeType === "created") return FilePlus;
  if (action.kind === "terminal" || action.kind === "command") return Terminal;
  if (action.kind === "search") return Search;
  if (action.kind === "tool") return Wrench;
  if (action.fileName || action.kind === "file") return FileCode2;
  return FileText;
}

function StatusIcon({ action, compact = false }: { action: AiAction; compact?: boolean }) {
  const Icon = actionIcon(action);
  const iconClass = compact ? "h-3 w-3" : "h-3.5 w-3.5";

  if (action.status === "running") {
    return (
      <Loader2
        aria-label="Running"
        className={cn(iconClass, "shrink-0 animate-spin text-primary")}
      />
    );
  }
  if (action.status === "failed") {
    return (
      <AlertCircle
        aria-label="Failed"
        className={cn(iconClass, "shrink-0 text-red-400")}
      />
    );
  }
  if (action.status === "cancelled") {
    return (
      <MinusCircle
        aria-label="Cancelled"
        className={cn(iconClass, "shrink-0 text-muted-foreground/45")}
      />
    );
  }
  return (
    <Icon
      aria-label="Done"
      className={cn(iconClass, "shrink-0 text-foreground/65")}
    />
  );
}

function statusLabel(status: AiActionStatus): string {
  return status.charAt(0).toUpperCase() + status.slice(1);
}

function pathParts(fileName?: string) {
  const normalized = (fileName || "Untitled").replace(/\\/g, "/");
  const parts = normalized.split("/").filter(Boolean);
  return {
    name: parts.pop() || normalized,
    path: parts.length ? parts.join("/") : ".",
  };
}

function getHunkCounts(lines: string[]) {
  return lines.reduce(
    (counts, line) => {
      if (line.startsWith("+") && !line.startsWith("+++")) counts.additions += 1;
      if (line.startsWith("-") && !line.startsWith("---")) counts.deletions += 1;
      return counts;
    },
    { additions: 0, deletions: 0 },
  );
}

export function ActionGroup({
  actions,
  onOpenDiff,
  showThinking = false,
  className,
}: ActionGroupProps) {
  const [expanded, setExpanded] = useState(false);

  return (
    <section
      aria-label="AI actions"
      className={cn("w-full min-w-0 text-xs", className)}
      data-testid="ai-action-group"
    >
      <button
        type="button"
        aria-expanded={expanded}
        aria-controls="ai-action-list"
        aria-label={`${expanded ? "Collapse" : "Expand"} ${actions.length} AI actions`}
        className="group flex min-h-9 w-full min-w-0 items-center gap-2 rounded-lg px-2 py-1.5 text-left transition-colors hover:bg-muted/35 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-primary/60"
        data-testid="button-toggle-ai-actions"
        onClick={() => setExpanded((value) => !value)}
      >
        <span className="flex min-w-0 items-center gap-1.5 overflow-hidden" aria-label="Action status icons">
          {actions.slice(0, 5).map((action) => (
            <span
              key={action.id}
              role="img"
              aria-label={`${action.label}: ${statusLabel(action.status)}`}
              className="flex h-5 w-5 shrink-0 items-center justify-center rounded-md border border-border/50 bg-muted/25"
              data-testid={`action-chip-${action.id}`}
            >
              <StatusIcon action={action} compact />
            </span>
          ))}
          {actions.length > 5 && (
            <span className="shrink-0 text-[10px] text-muted-foreground/55">
              +{actions.length - 5}
            </span>
          )}
        </span>
        <span
          className="shrink-0 font-medium text-muted-foreground"
          data-testid="text-ai-action-count"
        >
          {actions.length} {actions.length === 1 ? "action" : "actions"}
        </span>
        {expanded ? (
          <span className="ml-auto flex shrink-0 items-center gap-1 text-[11px] text-muted-foreground/70 group-hover:text-foreground/80">
            Show less <ChevronUp aria-hidden="true" className="h-3 w-3" />
          </span>
        ) : (
          <ChevronDown
            aria-hidden="true"
            className="ml-auto h-3.5 w-3.5 shrink-0 text-muted-foreground/55 transition-transform group-hover:translate-y-0.5"
          />
        )}
      </button>

      {expanded && (
        <div
          id="ai-action-list"
          className="mt-1 space-y-0.5 border-l border-border/45 pl-2"
          data-testid="list-ai-actions"
        >
          {actions.map((action) => {
            const canOpenDiff = Boolean(action.fileName || action.changeType || action.kind === "file");
            const rowClassName = cn(
              "flex h-8 w-full min-w-0 items-center gap-2 rounded-md px-2 text-left",
              "transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-primary/60",
              canOpenDiff && onOpenDiff
                ? "cursor-pointer hover:bg-muted/35"
                : "cursor-default",
            );
            const rowContents = (
              <>
                <StatusIcon action={action} />
                <span className="min-w-0 flex-1 truncate text-[11px] text-foreground/80">
                  {action.label}
                </span>
                {action.fileName && (
                  <span className="max-w-[38%] shrink truncate font-mono text-[10px] text-muted-foreground/55">
                    {action.fileName}
                  </span>
                )}
                <span className="sr-only">{statusLabel(action.status)}</span>
              </>
            );

            return canOpenDiff && onOpenDiff ? (
              <button
                key={action.id}
                type="button"
                className={rowClassName}
                aria-label={`${action.label}${action.fileName ? `, ${action.fileName}` : ""}. ${statusLabel(action.status)}. Open file diff`}
                data-testid={`button-open-action-diff-${action.id}`}
                onClick={() => onOpenDiff(action)}
              >
                {rowContents}
              </button>
            ) : (
              <div
                key={action.id}
                className={rowClassName}
                aria-label={`${action.label}: ${statusLabel(action.status)}`}
                data-testid={`row-ai-action-${action.id}`}
              >
                {rowContents}
              </div>
            );
          })}
        </div>
      )}

      {showThinking && (
        <div
          className="mt-2 flex items-center gap-2 px-2 text-[11px] text-muted-foreground/65"
          role="status"
          aria-label="Thinking"
          data-testid="status-ai-thinking"
        >
          <span className="relative flex h-1.5 w-1.5 shrink-0" aria-hidden="true">
            <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-primary/45 opacity-60" />
            <span className="relative inline-flex h-1.5 w-1.5 rounded-full bg-primary/80" />
          </span>
          Thinking…
        </div>
      )}
    </section>
  );
}

export function DiffScreen({ action, onBack, className }: DiffScreenProps) {
  const { name, path } = pathParts(action.fileName);
  const diff = action.diff;
  const patch = useMemo(
    () =>
      diff
        ? structuredPatch(
            action.fileName || name,
            action.fileName || name,
            diff.oldContent,
            diff.newContent,
            undefined,
            undefined,
            { context: 3 },
          )
        : null,
    [action.fileName, diff, name],
  );
  const hunks = patch?.hunks ?? [];
  const totals = hunks.reduce(
    (counts, hunk) => {
      const current = getHunkCounts(hunk.lines);
      counts.additions += current.additions;
      counts.deletions += current.deletions;
      return counts;
    },
    { additions: 0, deletions: 0 },
  );
  const defineEditorTheme: BeforeMount = (monaco) => {
    monaco.editor.defineTheme("drevix-action-diff", {
      base: "vs-dark",
      inherit: true,
      rules: [],
      colors: {
        "editor.background": "#0d1210",
        "editorGutter.background": "#0d1210",
        "editorLineNumber.foreground": "#68766f",
        "editorLineNumber.activeForeground": "#c1d0c8",
        "diffEditor.insertedTextBackground": "#1b5037",
        "diffEditor.removedTextBackground": "#5a292d",
        "diffEditor.insertedLineBackground": "#102b1e",
        "diffEditor.removedLineBackground": "#301b1e",
        "diffEditor.diagonalFill": "#18221e",
        "scrollbarSlider.background": "#78877c33",
        "scrollbarSlider.hoverBackground": "#78877c66",
        "scrollbarSlider.activeBackground": "#78877c88",
      },
    });
  };

  return (
    <div
      className={cn(
        "fixed inset-0 z-[9999] flex min-h-[100dvh] flex-col overflow-hidden bg-background text-foreground",
        className,
      )}
      role="dialog"
      aria-modal="true"
      aria-labelledby="ai-diff-title"
      data-testid="screen-ai-diff"
    >
      <header className="z-10 flex min-h-[62px] shrink-0 items-center gap-3 border-b border-border/60 bg-background/95 px-3 py-2 backdrop-blur sm:px-5">
        <button
          type="button"
          onClick={onBack}
          aria-label="Back to chat"
          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-border/55 bg-muted/20 text-muted-foreground transition-colors hover:bg-muted/55 hover:text-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-primary/60"
          data-testid="button-back-from-diff"
        >
          <ArrowLeft aria-hidden="true" className="h-4 w-4" />
        </button>
        <div className="min-w-0 flex-1">
          <div className="flex min-w-0 items-center gap-2">
            <FileCode2 aria-hidden="true" className="h-4 w-4 shrink-0 text-primary" />
            <h1
              id="ai-diff-title"
              className="truncate text-sm font-semibold tracking-tight"
              data-testid="text-diff-file-name"
            >
              {name}
            </h1>
            {action.changeType && (
              <span className="hidden shrink-0 rounded border border-border/55 bg-muted/30 px-1.5 py-0.5 text-[10px] capitalize text-muted-foreground sm:inline-flex">
                {action.changeType}
              </span>
            )}
          </div>
          <p
            className="truncate pl-6 font-mono text-[10px] text-muted-foreground/60"
            data-testid="text-diff-file-path"
          >
            {path}
          </p>
        </div>
        <span
          className="hidden shrink-0 items-center gap-2 font-mono text-[10px] sm:flex"
          aria-label={`${totals.additions} lines added, ${totals.deletions} lines removed`}
          data-testid="text-diff-summary"
        >
          <span className="text-emerald-400">+{totals.additions}</span>
          <span className="text-red-400">−{totals.deletions}</span>
          <span className="text-muted-foreground/45">·</span>
          <span className="text-muted-foreground/65">{hunks.length} {hunks.length === 1 ? "hunk" : "hunks"}</span>
        </span>
      </header>

      <div className="flex min-h-0 flex-1 flex-col">
        <section
          aria-label="Diff summary and hunks"
          className="shrink-0 border-b border-border/50 bg-card/55 px-3 py-2.5 sm:px-5"
          data-testid="section-diff-hunks"
        >
          <div className="mb-2 flex items-center justify-between gap-3 sm:hidden">
            <span className="text-[10px] text-muted-foreground">Change summary</span>
            <span className="font-mono text-[10px]" data-testid="text-diff-summary-mobile">
              <span className="text-emerald-400">+{totals.additions}</span>
              <span className="px-1.5 text-muted-foreground/40">/</span>
              <span className="text-red-400">−{totals.deletions}</span>
            </span>
          </div>
          <div className="flex min-h-6 items-center gap-2 overflow-x-auto pb-0.5">
            {hunks.length ? (
              hunks.map((hunk, index) => {
                const counts = getHunkCounts(hunk.lines);
                const oldEnd = hunk.oldLines ? hunk.oldStart + hunk.oldLines - 1 : hunk.oldStart;
                const newEnd = hunk.newLines ? hunk.newStart + hunk.newLines - 1 : hunk.newStart;
                return (
                  <div
                    key={`${hunk.oldStart}-${hunk.newStart}-${index}`}
                    className="inline-flex shrink-0 items-center gap-2 rounded-md border border-border/45 bg-background/60 px-2 py-1 font-mono text-[10px]"
                    data-testid={`hunk-summary-${index + 1}`}
                  >
                    <span className="text-muted-foreground/65">
                      Hunk {index + 1}
                    </span>
                    <span className="text-muted-foreground/45">
                      L{hunk.oldStart}–{oldEnd} → L{hunk.newStart}–{newEnd}
                    </span>
                    <span className="text-emerald-400">+{counts.additions}</span>
                    <span className="text-red-400">−{counts.deletions}</span>
                  </div>
                );
              })
            ) : (
              <span className="text-[11px] text-muted-foreground/65" data-testid="text-no-diff-hunks">
                {diff ? "No line changes" : "Diff contents are unavailable"}
              </span>
            )}
          </div>
        </section>

        <main className="min-h-0 flex-1 overflow-auto bg-[#0d1210]" data-testid="region-diff-editor">
          {diff ? (
            <div className="h-full min-h-[320px] min-w-[760px] lg:min-w-0">
              <DiffEditor
                height="100%"
                width="100%"
                language={diff.language || "plaintext"}
                original={diff.oldContent}
                modified={diff.newContent}
                theme="drevix-action-diff"
                beforeMount={defineEditorTheme}
                loading={
                  <div className="flex h-full min-h-[320px] items-center justify-center p-6" aria-label="Loading diff">
                    <div className="w-full max-w-3xl space-y-3">
                      <div className="h-4 w-1/3 animate-pulse rounded bg-muted/70" />
                      <div className="h-3 w-full animate-pulse rounded bg-muted/45" />
                      <div className="h-3 w-4/5 animate-pulse rounded bg-muted/45" />
                      <div className="h-3 w-2/3 animate-pulse rounded bg-muted/45" />
                    </div>
                  </div>
                }
                options={{
                  readOnly: true,
                  originalEditable: false,
                  renderSideBySide: true,
                  renderOverviewRuler: false,
                  overviewRulerLanes: 0,
                  minimap: { enabled: false },
                  automaticLayout: true,
                  scrollBeyondLastLine: false,
                  wordWrap: "off",
                  lineNumbers: "on",
                  glyphMargin: false,
                  folding: false,
                  lineDecorationsWidth: 8,
                  renderIndicators: true,
                  ignoreTrimWhitespace: false,
                  scrollbar: {
                    horizontal: "visible",
                    horizontalScrollbarSize: 10,
                    verticalScrollbarSize: 10,
                    useShadows: false,
                  },
                  padding: { top: 12, bottom: 20 },
                }}
              />
            </div>
          ) : (
            <div className="flex h-full min-h-[320px] items-center justify-center px-6 text-center">
              <div className="max-w-sm">
                <FileText aria-hidden="true" className="mx-auto mb-3 h-6 w-6 text-muted-foreground/45" />
                <p className="text-sm text-muted-foreground">No diff is available for this action.</p>
                <p className="mt-1 text-xs text-muted-foreground/55">Return to the chat to review the action details.</p>
              </div>
            </div>
          )}
        </main>
      </div>
    </div>
  );
}