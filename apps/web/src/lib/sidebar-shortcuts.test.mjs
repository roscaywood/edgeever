import { describe, expect, test } from "bun:test";
import {
  mergeSidebarShortcuts,
  moveSidebarShortcutIn,
  parseRecentMemos,
  pushRecentMemo,
  parseSidebarShortcuts,
  remapSidebarShortcutIds,
  toggleSidebarShortcutIn,
} from "./sidebar-shortcuts.ts";

const memo = { kind: "memo", id: "memo_1", label: "Plan" };
const notebook = { kind: "notebook", id: "nb_1", label: "Work" };
const tag = { kind: "tag", id: "todo", label: "todo" };

describe("sidebar shortcuts", () => {
  test("parses stored shortcuts defensively and drops duplicates", () => {
    expect(parseSidebarShortcuts(null)).toEqual([]);
    expect(parseSidebarShortcuts("not json")).toEqual([]);
    expect(parseSidebarShortcuts(JSON.stringify({ kind: "memo" }))).toEqual([]);
    expect(parseSidebarShortcuts(JSON.stringify([
      memo,
      { ...memo, label: "duplicate" },
      { kind: "unknown", id: "x" },
      { kind: "tag", id: "" },
      { kind: "notebook", id: "nb_1" },
    ]))).toEqual([memo, { kind: "notebook", id: "nb_1", label: "" }]);
  });

  test("toggles a shortcut on and off by kind and id", () => {
    const added = toggleSidebarShortcutIn([memo], notebook);
    expect(added).toEqual([memo, notebook]);
    expect(toggleSidebarShortcutIn(added, { ...memo, label: "renamed" })).toEqual([notebook]);
    // The same id under another kind is a different shortcut.
    expect(toggleSidebarShortcutIn([memo], { kind: "tag", id: "memo_1", label: "" })).toHaveLength(2);
  });

  test("reorders within bounds", () => {
    expect(moveSidebarShortcutIn([memo, notebook, tag], 0, 2)).toEqual([notebook, tag, memo]);
    expect(moveSidebarShortcutIn([memo, notebook, tag], 2, 0)).toEqual([tag, memo, notebook]);
    expect(moveSidebarShortcutIn([memo, notebook], 5, 0)).toEqual([memo, notebook]);
  });

  test("follows offline ids remapped on first sync", () => {
    const local = { kind: "memo", id: "local_memo_1", label: "Draft" };
    expect(remapSidebarShortcutIds([local, notebook], "memo", new Map([["local_memo_1", "memo_9"]])))
      .toEqual([{ ...local, id: "memo_9" }, notebook]);
    expect(remapSidebarShortcutIds([local], "notebook", new Map([["local_memo_1", "nb_9"]]))).toBeNull();
  });

  test("starred notes join Shortcuts in stored order, and unstarred notes drop out", () => {
    const stored = [notebook, { kind: "memo", id: "memo_b", label: "old" }, { kind: "memo", id: "memo_gone", label: "x" }, tag];
    const pinned = [{ id: "memo_a", title: "A" }, { id: "memo_b", title: "B" }];
    expect(mergeSidebarShortcuts(stored, pinned)).toEqual([
      notebook,
      { kind: "memo", id: "memo_b", label: "B" },
      tag,
      { kind: "memo", id: "memo_a", label: "A" },
    ]);
    // While the starred list loads, keep what is stored.
    expect(mergeSidebarShortcuts(stored, undefined)).toEqual(stored);
    expect(mergeSidebarShortcuts([], [{ id: "memo_c", title: null }])).toEqual([{ kind: "memo", id: "memo_c", label: "" }]);
  });
});

describe("recent notes", () => {
  test("keeps the newest first without duplicates, capped at ten", () => {
    let recent = [];
    for (let index = 0; index < 12; index += 1) recent = pushRecentMemo(recent, { id: `memo_${index}`, label: `Note ${index}` });
    expect(recent).toHaveLength(10);
    expect(recent[0].id).toBe("memo_11");
    recent = pushRecentMemo(recent, { id: "memo_5", label: "Renamed" });
    expect(recent[0]).toEqual({ id: "memo_5", label: "Renamed" });
    expect(recent.filter((item) => item.id === "memo_5")).toHaveLength(1);
  });

  test("parses stored recent notes defensively", () => {
    expect(parseRecentMemos("oops")).toEqual([]);
    expect(parseRecentMemos(JSON.stringify([{ kind: "memo", id: "memo_1", label: "A" }, { kind: "tag", id: "x" }])))
      .toEqual([{ id: "memo_1", label: "A" }]);
  });
});
