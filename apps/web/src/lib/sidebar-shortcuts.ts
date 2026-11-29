import { createContext, useCallback, useContext, useEffect, useMemo, useSyncExternalStore } from "react";
import { MEMO_ID_REMAPPED_EVENT, NOTEBOOK_ID_REMAPPED_EVENT } from "@/lib/sync-events";

/**
 * Sidebar Shortcuts: one ordered list of favorite notes, notebooks and tags.
 * Notes are favorites when they are starred (`isPinned`, synced with the note).
 * Notebook and tag entries plus the display order are a per-account device
 * preference kept in localStorage (like other sidebar preferences).
 */
export type SidebarShortcutKind = "memo" | "notebook" | "tag";

export type SidebarShortcut = {
  kind: SidebarShortcutKind;
  id: string;
  /** Last known title, shown when the live entity is not loaded. */
  label: string;
};

const STORAGE_KEY_PREFIX = "edgeever.sidebar-shortcuts.v1:";
const CHANGE_EVENT = "edgeever:sidebar-shortcuts-changed";
const MAX_SHORTCUTS = 200;
const EMPTY: readonly SidebarShortcut[] = Object.freeze([]);

const storageKey = (scope: string) => `${STORAGE_KEY_PREFIX}${scope}`;
const isKind = (value: unknown): value is SidebarShortcutKind => value === "memo" || value === "notebook" || value === "tag";

export const sameShortcut = (left: Pick<SidebarShortcut, "kind" | "id">, right: Pick<SidebarShortcut, "kind" | "id">) =>
  left.kind === right.kind && left.id === right.id;

export const parseSidebarShortcuts = (raw: string | null): SidebarShortcut[] => {
  if (!raw) return [];
  try {
    const value: unknown = JSON.parse(raw);
    if (!Array.isArray(value)) return [];
    const result: SidebarShortcut[] = [];
    for (const item of value) {
      if (!item || typeof item !== "object") continue;
      const { kind, id, label } = item as Record<string, unknown>;
      if (!isKind(kind) || typeof id !== "string" || !id) continue;
      const shortcut = { kind, id, label: typeof label === "string" ? label : "" };
      if (!result.some((existing) => sameShortcut(existing, shortcut))) result.push(shortcut);
      if (result.length >= MAX_SHORTCUTS) break;
    }
    return result;
  } catch {
    return [];
  }
};

// Cache parsed snapshots so useSyncExternalStore receives a stable reference.
const snapshotCache = new Map<string, { raw: string | null; value: readonly SidebarShortcut[] }>();

export const readSidebarShortcuts = (scope: string): readonly SidebarShortcut[] => {
  let raw: string | null = null;
  try {
    raw = window.localStorage.getItem(storageKey(scope));
  } catch {
    // Local storage can be unavailable in private or restricted browser contexts.
  }
  const cached = snapshotCache.get(scope);
  if (cached && cached.raw === raw) return cached.value;
  const value = raw ? parseSidebarShortcuts(raw) : EMPTY;
  snapshotCache.set(scope, { raw, value });
  return value;
};

export const writeSidebarShortcuts = (scope: string, shortcuts: readonly SidebarShortcut[]) => {
  try {
    window.localStorage.setItem(storageKey(scope), JSON.stringify(shortcuts.slice(0, MAX_SHORTCUTS)));
  } catch {
    // Keep the in-memory UI usable when storage is unavailable.
  }
  window.dispatchEvent(new CustomEvent(CHANGE_EVENT, { detail: scope }));
};

export const toggleSidebarShortcutIn = (shortcuts: readonly SidebarShortcut[], shortcut: SidebarShortcut) =>
  shortcuts.some((item) => sameShortcut(item, shortcut))
    ? shortcuts.filter((item) => !sameShortcut(item, shortcut))
    : [...shortcuts, shortcut];

export const moveSidebarShortcutIn = (shortcuts: readonly SidebarShortcut[], fromIndex: number, toIndex: number) => {
  if (fromIndex === toIndex || fromIndex < 0 || fromIndex >= shortcuts.length) return [...shortcuts];
  const next = [...shortcuts];
  const [moved] = next.splice(fromIndex, 1);
  next.splice(Math.max(0, Math.min(toIndex, next.length)), 0, moved);
  return next;
};

export const remapSidebarShortcutIds = (
  shortcuts: readonly SidebarShortcut[],
  kind: SidebarShortcutKind,
  mappings: ReadonlyMap<string, string>,
) => {
  let changed = false;
  const next = shortcuts.map((item) => {
    const remoteId = item.kind === kind ? mappings.get(item.id) : undefined;
    if (!remoteId) return item;
    changed = true;
    return { ...item, id: remoteId };
  });
  return changed ? parseSidebarShortcuts(JSON.stringify(next)) : null;
};

const subscribe = (onChange: () => void) => {
  window.addEventListener(CHANGE_EVENT, onChange);
  window.addEventListener("storage", onChange);
  return () => {
    window.removeEventListener(CHANGE_EVENT, onChange);
    window.removeEventListener("storage", onChange);
  };
};

export type SidebarShortcutsApi = {
  shortcuts: readonly SidebarShortcut[];
  isShortcut: (kind: SidebarShortcutKind, id: string) => boolean;
  toggleShortcut: (shortcut: SidebarShortcut) => void;
  removeShortcut: (shortcut: Pick<SidebarShortcut, "kind" | "id">) => void;
  /** Persist a reordered copy of the merged (displayed) list. */
  reorderShortcuts: (displayed: readonly SidebarShortcut[], fromIndex: number, toIndex: number) => void;
  /** Point a shortcut at a renamed entity (e.g. a renamed tag) in place. */
  replaceShortcut: (previous: Pick<SidebarShortcut, "kind" | "id">, next: SidebarShortcut) => void;
};

export const useSidebarShortcutsStore = (scope: string): SidebarShortcutsApi => {
  const shortcuts = useSyncExternalStore(subscribe, () => readSidebarShortcuts(scope), () => EMPTY);

  // Offline-created notes and notebooks receive a permanent id on first sync.
  useEffect(() => {
    const remap = (kind: SidebarShortcutKind, mappings: ReadonlyMap<string, string>) => {
      const next = remapSidebarShortcutIds(readSidebarShortcuts(scope), kind, mappings);
      if (next) writeSidebarShortcuts(scope, next);
    };
    const handleMemoRemap = (event: Event) => {
      const detail = (event as CustomEvent<ReadonlyMap<string, string>>).detail;
      if (detail instanceof Map) remap("memo", detail);
    };
    const handleNotebookRemap = (event: Event) => {
      const detail = (event as CustomEvent<{ temporaryId: string; remoteId: string }>).detail;
      if (detail?.temporaryId && detail.remoteId) remap("notebook", new Map([[detail.temporaryId, detail.remoteId]]));
    };
    window.addEventListener(MEMO_ID_REMAPPED_EVENT, handleMemoRemap);
    window.addEventListener(NOTEBOOK_ID_REMAPPED_EVENT, handleNotebookRemap);
    return () => {
      window.removeEventListener(MEMO_ID_REMAPPED_EVENT, handleMemoRemap);
      window.removeEventListener(NOTEBOOK_ID_REMAPPED_EVENT, handleNotebookRemap);
    };
  }, [scope]);

  const isShortcut = useCallback(
    (kind: SidebarShortcutKind, id: string) => shortcuts.some((item) => item.kind === kind && item.id === id),
    [shortcuts],
  );
  const toggleShortcut = useCallback((shortcut: SidebarShortcut) => {
    writeSidebarShortcuts(scope, toggleSidebarShortcutIn(readSidebarShortcuts(scope), shortcut));
  }, [scope]);
  const removeShortcut = useCallback((shortcut: Pick<SidebarShortcut, "kind" | "id">) => {
    writeSidebarShortcuts(scope, readSidebarShortcuts(scope).filter((item) => !sameShortcut(item, shortcut)));
  }, [scope]);
  const reorderShortcuts = useCallback((displayed: readonly SidebarShortcut[], fromIndex: number, toIndex: number) => {
    // Keep stored entries that are not displayed (e.g. a note whose pin state is loading).
    const reordered = moveSidebarShortcutIn(displayed, fromIndex, toIndex);
    const hidden = readSidebarShortcuts(scope).filter((item) => !displayed.some((shown) => sameShortcut(shown, item)));
    writeSidebarShortcuts(scope, [...reordered, ...hidden]);
  }, [scope]);

  const replaceShortcut = useCallback((previous: Pick<SidebarShortcut, "kind" | "id">, next: SidebarShortcut) => {
    const current = readSidebarShortcuts(scope);
    if (!current.some((item) => sameShortcut(item, previous))) return;
    const replaced = current.map((item) => (sameShortcut(item, previous) ? next : item));
    writeSidebarShortcuts(scope, parseSidebarShortcuts(JSON.stringify(replaced)));
  }, [scope]);

  return useMemo(
    () => ({ shortcuts, isShortcut, toggleShortcut, removeShortcut, reorderShortcuts, replaceShortcut }),
    [shortcuts, isShortcut, toggleShortcut, removeShortcut, reorderShortcuts, replaceShortcut],
  );
};

/**
 * Merge starred notes into the stored order. Stored note entries only fix the
 * position of a starred note; unstarred notes drop out. Starred notes without a
 * stored position follow in the order given. While `pinnedMemos` is unknown
 * (still loading), stored note entries are kept as they are.
 */
export const mergeSidebarShortcuts = (
  stored: readonly SidebarShortcut[],
  pinnedMemos: readonly { id: string; title: string | null }[] | undefined,
): SidebarShortcut[] => {
  if (!pinnedMemos) return [...stored];
  const pinnedById = new Map(pinnedMemos.map((memo) => [memo.id, memo]));
  const placed = new Set<string>();
  const result: SidebarShortcut[] = [];
  for (const item of stored) {
    if (item.kind !== "memo") {
      result.push(item);
      continue;
    }
    const memo = pinnedById.get(item.id);
    if (!memo || placed.has(memo.id)) continue;
    placed.add(memo.id);
    result.push({ kind: "memo", id: memo.id, label: memo.title ?? "" });
  }
  for (const memo of pinnedMemos) {
    if (!placed.has(memo.id)) result.push({ kind: "memo", id: memo.id, label: memo.title ?? "" });
  }
  return result;
};

/* Recently opened notes, newest first, per account on this device. */
export type RecentMemo = { id: string; label: string };

const RECENT_KEY_PREFIX = "edgeever.sidebar-recent-notes.v1:";
const RECENT_CHANGE_EVENT = "edgeever:sidebar-recent-notes-changed";
const MAX_RECENT_MEMOS = 10;
export const VISIBLE_RECENT_MEMOS = 5;
const EMPTY_RECENT: readonly RecentMemo[] = Object.freeze([]);
const recentSnapshotCache = new Map<string, { raw: string | null; value: readonly RecentMemo[] }>();

export const parseRecentMemos = (raw: string | null): RecentMemo[] =>
  parseSidebarShortcuts(raw).filter((item) => item.kind === "memo").map(({ id, label }) => ({ id, label })).slice(0, MAX_RECENT_MEMOS);

export const pushRecentMemo = (recent: readonly RecentMemo[], memo: RecentMemo) =>
  [memo, ...recent.filter((item) => item.id !== memo.id)].slice(0, MAX_RECENT_MEMOS);

const readRecentMemos = (scope: string): readonly RecentMemo[] => {
  let raw: string | null = null;
  try {
    raw = window.localStorage.getItem(`${RECENT_KEY_PREFIX}${scope}`);
  } catch {
    // Local storage can be unavailable in private or restricted browser contexts.
  }
  const cached = recentSnapshotCache.get(scope);
  if (cached && cached.raw === raw) return cached.value;
  const value = raw ? parseRecentMemos(raw) : EMPTY_RECENT;
  recentSnapshotCache.set(scope, { raw, value });
  return value;
};

const writeRecentMemos = (scope: string, recent: readonly RecentMemo[]) => {
  try {
    window.localStorage.setItem(
      `${RECENT_KEY_PREFIX}${scope}`,
      JSON.stringify(recent.map((item) => ({ kind: "memo", id: item.id, label: item.label }))),
    );
  } catch {
    // Keep the in-memory UI usable when storage is unavailable.
  }
  window.dispatchEvent(new CustomEvent(RECENT_CHANGE_EVENT, { detail: scope }));
};

const subscribeRecent = (onChange: () => void) => {
  window.addEventListener(RECENT_CHANGE_EVENT, onChange);
  window.addEventListener("storage", onChange);
  return () => {
    window.removeEventListener(RECENT_CHANGE_EVENT, onChange);
    window.removeEventListener("storage", onChange);
  };
};

export type RecentMemosApi = {
  recentMemos: readonly RecentMemo[];
  recordRecentMemo: (memo: RecentMemo) => void;
  removeRecentMemo: (memoId: string) => void;
};

export const useRecentMemosStore = (scope: string): RecentMemosApi => {
  const recentMemos = useSyncExternalStore(subscribeRecent, () => readRecentMemos(scope), () => EMPTY_RECENT);

  useEffect(() => {
    const handleMemoRemap = (event: Event) => {
      const detail = (event as CustomEvent<ReadonlyMap<string, string>>).detail;
      if (!(detail instanceof Map)) return;
      const current = readRecentMemos(scope);
      if (!current.some((item) => detail.has(item.id))) return;
      writeRecentMemos(scope, current.map((item) => ({ ...item, id: detail.get(item.id) ?? item.id })));
    };
    window.addEventListener(MEMO_ID_REMAPPED_EVENT, handleMemoRemap);
    return () => window.removeEventListener(MEMO_ID_REMAPPED_EVENT, handleMemoRemap);
  }, [scope]);

  const recordRecentMemo = useCallback((memo: RecentMemo) => {
    const current = readRecentMemos(scope);
    if (current[0]?.id === memo.id && current[0].label === memo.label) return;
    writeRecentMemos(scope, pushRecentMemo(current, memo));
  }, [scope]);
  const removeRecentMemo = useCallback((memoId: string) => {
    const current = readRecentMemos(scope);
    if (current.some((item) => item.id === memoId)) writeRecentMemos(scope, current.filter((item) => item.id !== memoId));
  }, [scope]);

  return useMemo(() => ({ recentMemos, recordRecentMemo, removeRecentMemo }), [recentMemos, recordRecentMemo, removeRecentMemo]);
};

export type SidebarShortcutsContextValue = SidebarShortcutsApi & RecentMemosApi & {
  /** Star or unstar a note; starred notes are the note entries in Shortcuts. */
  setMemoPinned: (memoId: string, isPinned: boolean) => void;
};

/** Provided by the workspace; components outside it (note windows) get null. */
export const SidebarShortcutsContext = createContext<SidebarShortcutsContextValue | null>(null);
export const useSidebarShortcuts = () => useContext(SidebarShortcutsContext);
