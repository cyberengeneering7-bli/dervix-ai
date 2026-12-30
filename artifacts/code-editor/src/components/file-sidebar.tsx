import { useState, useRef, useEffect } from "react";
import { Check, FilePlus, Pencil, Trash2, FileCode, FolderOpen, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { EditorFile } from "@/lib/files";
import { FileTypeIcon } from "@/components/file-type-icon";

interface FileSidebarProps {
  files: EditorFile[];
  activeFileId: string;
  pendingRenameId: string | null;
  onSelect: (id: string) => void;
  onCreate: () => void;
  onRename: (id: string, newName: string) => void;
  onDelete: (id: string) => void;
  onRenameDismiss: () => void;
}

export function FileSidebar({
  files,
  activeFileId,
  pendingRenameId,
  onSelect,
  onCreate,
  onRename,
  onDelete,
  onRenameDismiss,
}: FileSidebarProps) {
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameValue, setRenameValue] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (pendingRenameId !== null) {
      const file = files.find((f) => f.id === pendingRenameId);
      if (file) {
        setRenamingId(pendingRenameId);
        setRenameValue(file.name);
        onRenameDismiss();
      }
    }
  }, [pendingRenameId, files, onRenameDismiss]);

  useEffect(() => {
    if (renamingId !== null && inputRef.current) {
      inputRef.current.focus();
      inputRef.current.select();
    }
  }, [renamingId]);

  const startRename = (file: EditorFile, e: React.MouseEvent) => {
    e.stopPropagation();
    setRenamingId(file.id);
    setRenameValue(file.name);
  };

  const commitRename = (id: string) => {
    const trimmed = renameValue.trim();
    if (trimmed) onRename(id, trimmed);
    setRenamingId(null);
  };

  const cancelRename = () => {
    setRenamingId(null);
  };

  return (
    <aside
      className="flex flex-col w-52 flex-none border-r bg-card text-card-foreground overflow-hidden"
      data-testid="file-sidebar"
    >
      <div className="flex items-center justify-between px-3 py-2 border-b">
        <span className="text-xs font-semibold tracking-widest uppercase text-muted-foreground select-none">
          Files
        </span>
        <Button
          variant="ghost"
          size="icon"
          className="h-6 w-6 text-muted-foreground hover:text-foreground"
          onClick={onCreate}
          title="New File"
          data-testid="button-new-file"
        >
          <FilePlus className="w-3.5 h-3.5" />
        </Button>
      </div>

      <ul className="flex-1 overflow-y-auto py-1">
        {files.map((file) => {
          const isActive = file.id === activeFileId;
          const isRenaming = file.id === renamingId;
          return (
            <li key={file.id}>
              <div
                role="button"
                tabIndex={0}
                data-testid={`file-item-${file.id}`}
                onClick={() => {
                  if (!isRenaming) onSelect(file.id);
                }}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !isRenaming) onSelect(file.id);
                }}
                className={cn(
                  "group flex items-center gap-2 px-2 py-1.5 mx-1 rounded cursor-pointer select-none text-sm transition-colors",
                  isActive
                    ? "bg-primary/10 text-foreground"
                    : "text-muted-foreground hover:bg-muted/50 hover:text-foreground"
                )}
              >
                {file.name.includes("/") && (
                  <FolderOpen className="h-3.5 w-3.5 flex-none text-muted-foreground/70" />
                )}
                <FileTypeIcon language={file.language} className="h-4 w-4" />

                {isRenaming ? (
                  <input
                    ref={inputRef}
                    className="flex-1 min-w-0 bg-background border border-border rounded px-1 text-sm text-foreground outline-none focus:border-primary"
                    value={renameValue}
                    onChange={(e) => setRenameValue(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") commitRename(file.id);
                      if (e.key === "Escape") cancelRename();
                      e.stopPropagation();
                    }}
                    onClick={(e) => e.stopPropagation()}
                    data-testid={`input-rename-${file.id}`}
                  />
                ) : (
                  <span
                    className="flex-1 min-w-0 truncate font-mono text-xs leading-5"
                    title={file.name}
                  >
                    {file.name}
                  </span>
                )}

                {isRenaming ? (
                  <span className="flex-none flex gap-0.5">
                    <button
                      type="button"
                      className="p-1 rounded text-emerald-500 hover:bg-emerald-500/10"
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => commitRename(file.id)}
                      title="Save file name"
                      aria-label="Save file name"
                    >
                      <Check className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      className="p-1 rounded text-muted-foreground hover:bg-muted"
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={cancelRename}
                      title="Cancel rename"
                      aria-label="Cancel rename"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </span>
                ) : (
                  <span className="flex-none flex gap-0.5 opacity-0 group-hover:opacity-100 transition-opacity">
                    <button
                      className="p-0.5 rounded hover:text-foreground text-muted-foreground/60"
                      onClick={(e) => startRename(file, e)}
                      title="Rename"
                      data-testid={`button-rename-${file.id}`}
                    >
                      <Pencil className="w-3 h-3" />
                    </button>
                    {files.length > 1 && (
                      <button
                        className="p-0.5 rounded hover:text-destructive text-muted-foreground/60"
                        onClick={(e) => {
                          e.stopPropagation();
                          onDelete(file.id);
                        }}
                        title="Delete"
                        data-testid={`button-delete-${file.id}`}
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    )}
                  </span>
                )}
              </div>
            </li>
          );
        })}
      </ul>

      {files.length === 0 && (
        <div className="flex flex-col items-center justify-center flex-1 gap-2 text-muted-foreground/40 text-xs px-4 text-center">
          <FileCode className="w-8 h-8" />
          <p>No files yet. Create one to get started.</p>
        </div>
      )}
    </aside>
  );
}
