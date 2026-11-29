import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import { ChevronRight } from "lucide-react";
import type { Notebook } from "@edgeever/shared";
import { cn } from "@/lib/utils";

/** Notebook ancestry, root first. Guards against cycles and missing parents. */
export const getNotebookTrail = (notebooks: readonly Notebook[], notebookId: string | null | undefined) => {
  const byId = new Map(notebooks.map((notebook) => [notebook.id, notebook]));
  const trail: Notebook[] = [];
  const seen = new Set<string>();
  let current = notebookId ? byId.get(notebookId) : undefined;
  while (current && !seen.has(current.id)) {
    seen.add(current.id);
    trail.unshift(current);
    current = current.parentId ? byId.get(current.parentId) : undefined;
  }
  return trail;
};

/**
 * Evernote-style location line for the note header: "Stack > Notebook > Note".
 * Every segment but the note itself opens that notebook.
 */
export const NoteBreadcrumbs = ({
  className,
  notebooks,
  notebookId,
  title,
  onOpenNotebook,
}: {
  className?: string;
  notebooks: readonly Notebook[];
  notebookId: string | null | undefined;
  title: string;
  onOpenNotebook?: (notebookId: string) => void;
}) => {
  const { t } = useTranslation();
  const trail = useMemo(() => getNotebookTrail(notebooks, notebookId), [notebookId, notebooks]);
  const noteLabel = title.trim() || t("common.untitledMemo");

  // Narrow top bars keep the nearest notebook and drop the rest first
  // (container queries on the wrapper, not the window).
  return (
    <div className={cn("@container min-w-0 flex-1", className)}>
      <nav
        aria-label={t("editor.breadcrumbs")}
        className="flex min-w-0 items-center gap-0.5 overflow-hidden text-xs text-slate-500"
        data-note-breadcrumbs=""
      >
        {trail.map((notebook, index) => {
          const isNearest = index === trail.length - 1;
          return (
            <span
              key={notebook.id}
              className={cn("min-w-0 shrink items-center gap-0.5", isNearest ? "flex" : "hidden @[24rem]:flex")}
            >
              {onOpenNotebook ? (
                <button
                  type="button"
                  className="max-w-[10rem] truncate rounded px-1 py-0.5 text-left transition-colors hover:bg-slate-100 hover:text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-400/70"
                  onClick={() => onOpenNotebook(notebook.id)}
                >
                  {notebook.name}
                </button>
              ) : (
                <span className="max-w-[10rem] truncate px-1">{notebook.name}</span>
              )}
              <ChevronRight className="h-3 w-3 shrink-0 text-slate-400" aria-hidden="true" />
            </span>
          );
        })}
        <span className="hidden min-w-0 truncate px-1 text-slate-700 @[12rem]:inline" aria-current="page">{noteLabel}</span>
      </nav>
    </div>
  );
};
