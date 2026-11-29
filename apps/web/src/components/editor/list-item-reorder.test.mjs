import { describe, expect, test } from "bun:test";
import { getSchema } from "@tiptap/core";
import StarterKit from "@tiptap/starter-kit";
import { TaskList, TaskItem } from "@tiptap/extension-list";
import { EditorState, TextSelection } from "@tiptap/pm/state";
import { isInListItemHoverRow, LIST_GRIP_OFFSET_PX, moveListItem, moveListItemTo, pickListDropTarget } from "./list-item-reorder.ts";

const schema = getSchema([StarterKit, TaskList, TaskItem.configure({ nested: true })]);
const item = (text, nested) => ({
  type: "listItem",
  content: [{ type: "paragraph", content: [{ type: "text", text }] }, ...(nested ? [nested] : [])],
});
const docWith = (...items) => schema.nodeFromJSON({ type: "doc", content: [{ type: "bulletList", content: items }] });
const texts = (doc) => doc.firstChild.content.content.map((node) => node.textContent);
const stateAt = (doc, text) => {
  let pos = null;
  doc.descendants((node, nodePos) => {
    if (pos === null && node.isText && node.text === text) pos = nodePos + 1;
  });
  return EditorState.create({ doc, selection: TextSelection.create(doc, pos) });
};
const run = (state, direction) => {
  let next = state;
  const handled = moveListItem(state, direction, (tr) => { next = state.apply(tr); });
  return { handled, next };
};

describe("moving list items", () => {
  test("moves an item up and down with its nested children, keeping the cursor in it", () => {
    const doc = docWith(item("a"), item("b", { type: "bulletList", content: [item("b1")] }), item("c"));
    const up = run(stateAt(doc, "b"), -1);
    expect(up.handled).toBe(true);
    expect(texts(up.next.doc)).toEqual(["bb1", "a", "c"]);
    expect(up.next.selection.$from.parent.textContent).toBe("b");

    const down = run(stateAt(doc, "b"), 1);
    expect(texts(down.next.doc)).toEqual(["a", "c", "bb1"]);
    expect(down.next.selection.$from.parent.textContent).toBe("b");
  });

  test("moves a nested item only among its siblings", () => {
    const doc = docWith(item("a", { type: "bulletList", content: [item("x"), item("y")] }));
    const { next } = run(stateAt(doc, "y"), -1);
    expect(next.doc.firstChild.firstChild.lastChild.content.content.map((node) => node.textContent)).toEqual(["y", "x"]);
  });

  test("does nothing at the ends, and leaves non-list text to the default behavior", () => {
    const doc = docWith(item("a"), item("b"));
    const top = run(stateAt(doc, "a"), -1);
    expect(top.handled).toBe(true);
    expect(texts(top.next.doc)).toEqual(["a", "b"]);

    const plain = schema.nodeFromJSON({ type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "p" }] }] });
    expect(run(stateAt(plain, "p"), 1).handled).toBe(false);
  });

  test("works for checklist items", () => {
    const doc = schema.nodeFromJSON({ type: "doc", content: [{ type: "taskList", content: ["one", "two"].map((text) => ({
      type: "taskItem", attrs: { checked: false }, content: [{ type: "paragraph", content: [{ type: "text", text }] }],
    })) }] });
    const { next } = run(stateAt(doc, "two"), -1);
    expect(next.doc.firstChild.content.content.map((node) => node.textContent)).toEqual(["two", "one"]);
  });

  test("drag-drop placement moves an item before or after another, including across nesting", () => {
    const doc = docWith(item("a"), item("b", { type: "bulletList", content: [item("b1"), item("b2")] }), item("c"));
    const posOf = (state, text) => {
      let found = null;
      state.doc.descendants((node, pos) => {
        if (found === null && (node.type.name === "listItem") && node.firstChild?.textContent === text) found = pos;
      });
      return found;
    };
    const apply = (state, from, to, before) => {
      let next = state;
      const ok = moveListItemTo(state, posOf(state, from), posOf(state, to), before, (tr) => { next = state.apply(tr); });
      return { ok, next };
    };
    const base = EditorState.create({ doc });
    const before = apply(base, "c", "a", true);
    expect(texts(before.next.doc)).toEqual(["c", "a", "bb1b2"]);
    const after = apply(base, "a", "c", false);
    expect(texts(after.next.doc)).toEqual(["bb1b2", "c", "a"]);
    // A nested child can move out to the top level.
    const out = apply(base, "b2", "a", true);
    expect(texts(out.next.doc)).toEqual(["b2", "a", "bb1", "c"]);
    // Dropping an item into its own children does nothing.
    const self = apply(base, "b", "b1", false);
    expect(texts(self.next.doc)).toEqual(["a", "bb1b2", "c"]);
  });

  test("the grip stays reachable: its hover row spans from the grip across the gap to the text", () => {
    const item = { left: 300, right: 800, top: 100, bottom: 200 };
    const firstLine = { left: 300, right: 800, top: 100, bottom: 126 };
    const gripCenterX = item.left - LIST_GRIP_OFFSET_PX + 10;
    // Every point on the way from the text to the grip keeps it shown.
    for (let x = 400; x >= gripCenterX; x -= 5) {
      expect(isInListItemHoverRow(item, firstLine, x, 113)).toBe(true);
    }
    // Slightly off the line vertically is tolerated; other rows and far left are not.
    expect(isInListItemHoverRow(item, firstLine, 320, 98)).toBe(true);
    expect(isInListItemHoverRow(item, firstLine, 320, 160)).toBe(false);
    expect(isInListItemHoverRow(item, firstLine, item.left - LIST_GRIP_OFFSET_PX - 30, 113)).toBe(false);
  });

  test("drop placement follows the pointer's height, line by line, like Evernote", () => {
    // A, B (B1, B2), C — each line 24px tall, 10px apart.
    const line = (id, index, left, firstChildId = null) => ({ id, top: index * 34, bottom: index * 34 + 24, left, firstChildId });
    const lines = [line("A", 0, 300), line("B", 1, 300, "B1"), line("B1", 2, 324), line("B2", 3, 324), line("C", 4, 300)];
    const at = (index, fraction) => index * 34 + 24 * fraction;
    expect(pickListDropTarget(lines, at(1, 0.25))).toEqual({ id: "B", placeBefore: true, intoChildren: false });
    // Lower half of a line with sub-items lands right below it: first sub-item.
    expect(pickListDropTarget(lines, at(1, 0.75))).toEqual({ id: "B1", placeBefore: true, intoChildren: true });
    // Lower half of the last sub-item lands after it, still inside the group.
    expect(pickListDropTarget(lines, at(3, 0.75))).toEqual({ id: "B2", placeBefore: false, intoChildren: false });
    // Upper half of the next top-level line lands after the whole group.
    expect(pickListDropTarget(lines, at(4, 0.25))).toEqual({ id: "C", placeBefore: true, intoChildren: false });
    // In the gap between lines, the nearest line decides.
    expect(pickListDropTarget(lines, 31)?.id).toBe("B");
    // Far away from any line: no drop target.
    expect(pickListDropTarget(lines, 2000)).toBeNull();
  });
});
