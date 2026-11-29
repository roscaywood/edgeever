import { useEffect, useMemo, useState, type DragEvent, type ReactNode } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { ChevronDown, Clock3, FileText, Notebook as NotebookIcon, Star, StarOff, Tag, X } from "lucide-react";
import type { Notebook } from "@edgeever/shared";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuTrigger,
} from "@/components/ui/context-menu";
import { cn } from "@/lib/utils";
import type { EdgeEverRepository } from "@/lib/repository";
import {
  mergeSidebarShortcuts,
  useSidebarShortcuts,
  VISIBLE_RECENT_MEMOS,
  type SidebarShortcut,
} from "@/lib/sidebar-shortcuts";

const SHORTCUT_DRAG_MIME = "application/x-edgeever-sidebar-shortcut";
const SHORTCUTS_COLLAPSED_KEY = "edgeever.sidebar-shortcuts.collapsed";
const RECENT_COLLAPSED_KEY = "edgeever.sidebar-recent-notes.collapsed";
const PINNED_MEMOS_LIMIT = 100;
const SIDEBAR_PINNED_MEMOS_QUERY_KEY = ["sidebar-shortcuts-pinned-memos"] as const;

const readFlag = (key: string) => {
  try {
    return window.localStorage.getItem(key) === "true";
  } catch {
    return false;
  }
};

const writeFlag = (key: string, value: boolean) => {
  try {
    window.localStorage.setItem(key, value ? "true" : "false");
  } catch {
    // Local storage can be unavailable in private or restricted browser contexts.
  }
};

const useCollapsedFlag = (key: string) => {
  const [collapsed, setCollapsed] = useState(() => readFlag(key));
  const toggle = () => setCollapsed((current) => {
    writeFlag(key, !current);
    return !current;
  });
  return [collapsed, toggle] as const;
};

const shortcutIcon = (kind: SidebarShortcut["kind"]) =>
  kind === "notebook" ? <NotebookIcon className="h-4 w-4" /> : kind === "tag" ? <Tag className="h-4 w-4" /> : <FileText className="h-4 w-4" />;

/** Starred notes (synced `isPinned`) merged with stored notebook/tag shortcuts and order. */
const useDisplayedShortcuts = (repository: EdgeEverRepository) => {
  const store = useSidebarShortcuts();
  const queryClient = useQueryClient();
  // Not under ["memos"]: those entries are paged note lists, and list-cache
  // helpers walk every one of them. Refresh whenever the note lists refresh.
  useEffect(() => queryClient.getQueryCache().subscribe((event) => {
    if (event.type === "updated" && event.action.type === "invalidate" && event.query.queryKey[0] === "memos") {
      void queryClient.invalidateQueries({ queryKey: SIDEBAR_PINNED_MEMOS_QUERY_KEY });
    }
  }), [queryClient]);
  const pinnedQuery = useQuery({
    queryKey: SIDEBAR_PINNED_MEMOS_QUERY_KEY,
    queryFn: () => repository.listMemos({ filter: "pinned", limit: PINNED_MEMOS_LIMIT, includeTotal: false }),
    enabled: Boolean(store),
  });
  const pinnedMemos = pinnedQuery.data?.memos;
  const stored = store?.shortcuts;
  const shortcuts = useMemo(
    () => (stored ? mergeSidebarShortcuts(stored, pinnedMemos?.filter((memo) => !memo.isDeleted)) : []),
    [pinnedMemos, stored],
  );
  return { store, shortcuts };
};

const SectionHeader = ({
  icon,
  label,
  collapsed,
  onToggle,
  toggleLabel,
  variant = "section",
}: {
  icon?: ReactNode;
  label: string;
  collapsed: boolean;
  onToggle: () => void;
  toggleLabel: string;
  variant?: "section" | "caption";
}) => (
  <Tooltip>
    <TooltipTrigger asChild>
      <button
        className={cn(
          "flex w-full min-w-0 items-center rounded-md text-left transition-colors hover:bg-slate-50 hover:text-slate-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-400/70",
          variant === "section"
            ? "h-9 gap-3 px-3 text-xs font-medium leading-none tracking-wide text-slate-500"
            : "mt-1 h-7 gap-1 px-3 text-[10px] font-semibold uppercase leading-none tracking-[0.08em] text-slate-400",
        )}
        type="button"
        aria-expanded={!collapsed}
        aria-label={toggleLabel}
        onClick={onToggle}
      >
        {icon ? <span className="flex h-4 w-4 shrink-0 items-center justify-center">{icon}</span> : null}
        <span className="flex min-w-0 items-center gap-1">
          <span className="truncate">{label}</span>
          <ChevronDown
            className={cn("h-3.5 w-3.5 shrink-0 text-slate-400 transition-transform duration-150 ease-out", collapsed ? "-rotate-90" : "rotate-0")}
            aria-hidden="true"
          />
        </span>
      </button>
    </TooltipTrigger>
    <TooltipContent side="bottom">{toggleLabel}</TooltipContent>
  </Tooltip>
);

const rowClassName = (active: boolean, missing = false) => cn(
  "flex h-8 w-full min-w-0 items-center gap-3 rounded-md pl-6 pr-8 text-left text-xs font-normal leading-none transition-colors duration-150",
  active ? "edgeever-workspace-selection text-slate-950 font-medium" : "text-slate-700 hover:bg-slate-50 hover:text-slate-950",
  missing && "text-slate-400 line-through hover:text-slate-500",
);

export const SidebarShortcutsSection = ({
  repository,
  notebooks,
  notebooksLoaded,
  selectedNotebookId,
  selectedMemoId,
  view,
  onSelectNotebook,
  onSelectTag,
  onOpenMemo,
}: {
  repository: EdgeEverRepository;
  notebooks: Notebook[];
  notebooksLoaded: boolean;
  selectedNotebookId: string | null;
  selectedMemoId?: string | null;
  view: string;
  onSelectNotebook: (notebookId: string) => void;
  onSelectTag?: (tag: string) => void;
  onOpenMemo?: (memoId: string) => void;
}) => {
  const { t } = useTranslation();
  const { store, shortcuts } = useDisplayedShortcuts(repository);
  const [shortcutsCollapsed, toggleShortcutsCollapsed] = useCollapsedFlag(SHORTCUTS_COLLAPSED_KEY);
  const [recentCollapsed, toggleRecentCollapsed] = useCollapsedFlag(RECENT_COLLAPSED_KEY);
  const [dragIndex, setDragIndex] = useState<number | null>(null);
  const [dropIndex, setDropIndex] = useState<number | null>(null);
  const notebooksById = useMemo(() => new Map(notebooks.map((notebook) => [notebook.id, notebook])), [notebooks]);

  if (!store) return null;
  const { reorderShortcuts, removeShortcut, setMemoPinned, recentMemos } = store;
  const visibleRecent = recentMemos.slice(0, VISIBLE_RECENT_MEMOS);

  const resolve = (shortcut: SidebarShortcut) => {
    if (shortcut.kind === "notebook") {
      const notebook = notebooksById.get(shortcut.id);
      // Only call a notebook missing once the list has loaded.
      return { label: notebook?.name ?? shortcut.label, missing: notebooksLoaded && !notebook };
    }
    if (shortcut.kind === "tag") return { label: `#${shortcut.id}`, missing: false };
    return { label: shortcut.label || t("common.untitledMemo"), missing: false };
  };

  const open = (shortcut: SidebarShortcut) => {
    if (shortcut.kind === "notebook") onSelectNotebook(shortcut.id);
    else if (shortcut.kind === "tag") onSelectTag?.(shortcut.id);
    else onOpenMemo?.(shortcut.id);
  };

  // Removing a note from Shortcuts unstars it, so every device agrees.
  const remove = (shortcut: SidebarShortcut) => {
    if (shortcut.kind === "memo") setMemoPinned(shortcut.id, false);
    removeShortcut(shortcut);
  };

  const isActive = (shortcut: SidebarShortcut) =>
    shortcut.kind === "notebook"
      ? view === "notebook" && selectedNotebookId === shortcut.id
      : shortcut.kind === "memo" && selectedMemoId === shortcut.id;

  const handleDragStart = (event: DragEvent<HTMLElement>, index: number) => {
    event.dataTransfer.effectAllowed = "move";
    event.dataTransfer.setData(SHORTCUT_DRAG_MIME, String(index));
    setDragIndex(index);
  };

  const handleDragOver = (event: DragEvent<HTMLElement>, index: number) => {
    if (dragIndex === null || !event.dataTransfer.types.includes(SHORTCUT_DRAG_MIME)) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = "move";
    const rect = event.currentTarget.getBoundingClientRect();
    setDropIndex(event.clientY > rect.top + rect.height / 2 ? index + 1 : index);
  };

  const handleDrop = (event: DragEvent<HTMLElement>) => {
    if (dragIndex === null || dropIndex === null) return;
    event.preventDefault();
    reorderShortcuts(shortcuts, dragIndex, dropIndex > dragIndex ? dropIndex - 1 : dropIndex);
    setDragIndex(null);
    setDropIndex(null);
  };

  const resetDrag = () => {
    setDragIndex(null);
    setDropIndex(null);
  };

  return (
    <TooltipProvider delayDuration={0} skipDelayDuration={0}>
      <section className="mb-2" aria-label={t("sidebarShortcuts.title")} data-sidebar-shortcuts>
        <SectionHeader
          icon={<Star className="h-4 w-4" />}
          label={t("sidebarShortcuts.title")}
          collapsed={shortcutsCollapsed}
          onToggle={toggleShortcutsCollapsed}
          toggleLabel={t(shortcutsCollapsed ? "sidebarShortcuts.expand" : "sidebarShortcuts.collapse")}
        />

        {shortcutsCollapsed ? null : shortcuts.length === 0 ? (
          <p className="px-3 pb-2 pt-1 text-[11px] leading-4 text-slate-400">{t("sidebarShortcuts.empty")}</p>
        ) : (
          <ul
            className="space-y-px"
            onDragLeave={(event) => {
              if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setDropIndex(null);
            }}
          >
            {shortcuts.map((shortcut, index) => {
              const { label, missing } = resolve(shortcut);
              const active = isActive(shortcut);
              const removeLabel = shortcut.kind === "memo" ? t("sidebarShortcuts.unstar") : t("sidebarShortcuts.remove");
              return (
                <li
                  key={`${shortcut.kind}:${shortcut.id}`}
                  className={cn("group relative", dragIndex === index && "opacity-50")}
                  draggable
                  onDragStart={(event) => handleDragStart(event, index)}
                  onDragOver={(event) => handleDragOver(event, index)}
                  onDrop={handleDrop}
                  onDragEnd={resetDrag}
                >
                  {dropIndex === index && dragIndex !== null && (
                    <div className="absolute inset-x-2 top-0 z-10 h-[2px] rounded-full bg-slate-400" aria-hidden="true" />
                  )}
                  <ContextMenu>
                    <ContextMenuTrigger asChild>
                      <button
                        className={rowClassName(active, missing)}
                        type="button"
                        aria-current={active ? "page" : undefined}
                        aria-disabled={missing || undefined}
                        onClick={() => {
                          if (!missing) open(shortcut);
                        }}
                      >
                        <span className="flex h-4 w-4 shrink-0 items-center justify-center text-slate-500">{shortcutIcon(shortcut.kind)}</span>
                        <span className="min-w-0 flex-1 truncate">{label}</span>
                        {missing && <span className="sr-only">{t("sidebarShortcuts.missing")}</span>}
                      </button>
                    </ContextMenuTrigger>
                    <ContextMenuContent className="w-48 rounded-md border border-slate-200 bg-card py-1 shadow-md">
                      <ContextMenuItem
                        className="flex h-9 cursor-pointer items-center gap-2 px-3 text-xs text-slate-700 outline-none hover:bg-slate-50"
                        onClick={() => remove(shortcut)}
                      >
                        <StarOff className="h-4 w-4" />
                        {removeLabel}
                      </ContextMenuItem>
                    </ContextMenuContent>
                  </ContextMenu>
                  <Tooltip>
                    <TooltipTrigger asChild>
                      <button
                        className="absolute right-1 top-1/2 hidden h-6 w-6 -translate-y-1/2 items-center justify-center rounded-md text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-800 focus-visible:flex focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-400/70 group-hover:flex group-focus-within:flex"
                        type="button"
                        aria-label={t("sidebarShortcuts.removeAria", { name: label })}
                        onClick={() => remove(shortcut)}
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    </TooltipTrigger>
                    <TooltipContent side="right">{missing ? t("sidebarShortcuts.missing") : removeLabel}</TooltipContent>
                  </Tooltip>
                  {index === shortcuts.length - 1 && dropIndex === shortcuts.length && dragIndex !== null && (
                    <div className="absolute inset-x-2 bottom-0 z-10 h-[2px] rounded-full bg-slate-400" aria-hidden="true" />
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </section>

      {visibleRecent.length > 0 && (
        <section className="mb-2" aria-label={t("sidebarShortcuts.recentNotes")} data-sidebar-recent-notes>
          <SectionHeader
            variant="caption"
            label={t("sidebarShortcuts.recentNotes")}
            collapsed={recentCollapsed}
            onToggle={toggleRecentCollapsed}
            toggleLabel={t(recentCollapsed ? "sidebarShortcuts.expandRecent" : "sidebarShortcuts.collapseRecent")}
          />
          {recentCollapsed ? null : (
            <ul className="space-y-px">
              {visibleRecent.map((memo) => {
                const active = selectedMemoId === memo.id;
                return (
                  <li key={memo.id}>
                    <button
                      className={cn(rowClassName(active), "pr-3")}
                      type="button"
                      aria-current={active ? "page" : undefined}
                      onClick={() => onOpenMemo?.(memo.id)}
                    >
                      <span className="flex h-4 w-4 shrink-0 items-center justify-center text-slate-500"><FileText className="h-4 w-4" /></span>
                      <span className="min-w-0 flex-1 truncate">{memo.label || t("common.untitledMemo")}</span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      )}
    </TooltipProvider>
  );
};

/**
 * Collapsed-sidebar rail entry: Shortcuts and Recent notes as one menu, so they
 * stay reachable when the notebook pane is collapsed.
 */
export const SidebarShortcutsRailMenu = ({
  repository,
  notebooks,
  notebooksLoaded,
  onSelectNotebook,
  onSelectTag,
  onOpenMemo,
}: {
  repository: EdgeEverRepository;
  notebooks: Notebook[];
  notebooksLoaded: boolean;
  onSelectNotebook: (notebookId: string) => void;
  onSelectTag?: (tag: string) => void;
  onOpenMemo?: (memoId: string) => void;
}) => {
  const { t } = useTranslation();
  const { store, shortcuts } = useDisplayedShortcuts(repository);
  const notebooksById = useMemo(() => new Map(notebooks.map((notebook) => [notebook.id, notebook])), [notebooks]);
  if (!store) return null;
  const label = t("sidebarShortcuts.title");
  const recent = store.recentMemos
    .slice(0, VISIBLE_RECENT_MEMOS);

  return (
    <DropdownMenu>
      <Tooltip>
        <TooltipTrigger asChild>
          <DropdownMenuTrigger asChild>
            <button
              type="button"
              aria-label={label}
              className="relative flex h-9 w-9 items-center justify-center rounded-lg text-slate-600 transition-colors duration-150 hover:bg-slate-100 hover:text-slate-950 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-900/20 data-[state=open]:bg-slate-100"
            >
              <Star className="h-4 w-4" />
            </button>
          </DropdownMenuTrigger>
        </TooltipTrigger>
        <TooltipContent side="right">{label}</TooltipContent>
      </Tooltip>
      <DropdownMenuContent align="start" side="right" sideOffset={8} className="max-h-[min(32rem,var(--radix-dropdown-menu-content-available-height))] w-60 overflow-y-auto">
        <DropdownMenuLabel className="text-xs text-slate-500">{label}</DropdownMenuLabel>
        {shortcuts.length === 0 ? (
          <p className="px-2 pb-2 text-[11px] leading-4 text-slate-400">{t("sidebarShortcuts.empty")}</p>
        ) : shortcuts.map((shortcut) => {
          const notebook = shortcut.kind === "notebook" ? notebooksById.get(shortcut.id) : undefined;
          const missing = shortcut.kind === "notebook" && notebooksLoaded && !notebook;
          const itemLabel = shortcut.kind === "notebook"
            ? notebook?.name ?? shortcut.label
            : shortcut.kind === "tag" ? `#${shortcut.id}` : shortcut.label || t("common.untitledMemo");
          return (
            <DropdownMenuItem
              key={`${shortcut.kind}:${shortcut.id}`}
              className={cn("gap-2 text-xs leading-5", missing && "text-slate-400 line-through")}
              disabled={missing}
              onSelect={() => {
                if (shortcut.kind === "notebook") onSelectNotebook(shortcut.id);
                else if (shortcut.kind === "tag") onSelectTag?.(shortcut.id);
                else onOpenMemo?.(shortcut.id);
              }}
            >
              <span className="flex h-4 w-4 shrink-0 items-center justify-center text-slate-500">{shortcutIcon(shortcut.kind)}</span>
              <span className="min-w-0 flex-1 truncate">{itemLabel}</span>
            </DropdownMenuItem>
          );
        })}
        {recent.length > 0 && (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuLabel className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-[0.08em] text-slate-400">
              <Clock3 className="h-3 w-3" />
              {t("sidebarShortcuts.recentNotes")}
            </DropdownMenuLabel>
            {recent.map((memo) => (
              <DropdownMenuItem key={memo.id} className="gap-2 text-xs leading-5" onSelect={() => onOpenMemo?.(memo.id)}>
                <span className="flex h-4 w-4 shrink-0 items-center justify-center text-slate-500"><FileText className="h-4 w-4" /></span>
                <span className="min-w-0 flex-1 truncate">{memo.label || t("common.untitledMemo")}</span>
              </DropdownMenuItem>
            ))}
          </>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
};

