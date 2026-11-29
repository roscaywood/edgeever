import { Extension, type Editor } from "@tiptap/core";
import type { Node as ProseMirrorNode } from "@tiptap/pm/model";
import { NodeSelection, Plugin, PluginKey, TextSelection, type EditorState, type Transaction } from "@tiptap/pm/state";
import type { EditorView } from "@tiptap/pm/view";

/**
 * Reorder list items (bullets, numbers, checklists) like Evernote:
 * - a 4-dot grip appears left of the hovered item; drag it to move the item
 *   together with its nested children (ProseMirror's drop cursor shows where);
 * - Mod-Shift-ArrowUp / Mod-Shift-ArrowDown move the item under the cursor.
 */
const LIST_ITEM_TYPES = new Set(["listItem", "taskItem"]);
const HANDLE_CLASS = "edgeever-list-drag-handle";
const listItemReorderKey = new PluginKey("edgeever-list-item-reorder");

const findListItemDepth = (state: EditorState) => {
  const { $from } = state.selection;
  for (let depth = $from.depth; depth > 0; depth -= 1) {
    if (LIST_ITEM_TYPES.has($from.node(depth).type.name)) return depth;
  }
  return null;
};

/** Move the list item containing the selection one place up (-1) or down (1) among its siblings. */
export const moveListItem = (
  state: EditorState,
  direction: -1 | 1,
  dispatch?: (tr: Transaction) => void,
): boolean => {
  const depth = findListItemDepth(state);
  if (depth === null) return false;
  const { $from, $to } = state.selection;
  const parent = $from.node(depth - 1);
  const index = $from.index(depth - 1);
  const target = index + direction;
  // At the first/last item the shortcut does nothing (rather than selecting to the document edge).
  if (target < 0 || target >= parent.childCount) return true;

  const item = $from.node(depth);
  const start = $from.before(depth);
  const end = $from.after(depth);
  const sibling = parent.child(target);
  const shift = direction < 0 ? -sibling.nodeSize : sibling.nodeSize;
  const insertAt = direction < 0 ? start - sibling.nodeSize : start + sibling.nodeSize;

  if (dispatch) {
    const tr = state.tr.delete(start, end).insert(insertAt, item);
    const anchor = Math.min(Math.max($from.pos + shift, 0), tr.doc.content.size);
    const head = Math.min(Math.max($to.pos + shift, 0), tr.doc.content.size);
    tr.setSelection(TextSelection.create(tr.doc, anchor, head)).scrollIntoView();
    dispatch(tr);
  }
  return true;
};

/**
 * Move the list item at `sourcePos` next to the list item at `targetPos`
 * (before or after it). Moving an item into its own subtree is ignored, and a
 * move the schema rejects (e.g. a bullet into a checklist) returns false.
 */
export const moveListItemTo = (
  state: EditorState,
  sourcePos: number,
  targetPos: number,
  placeBefore: boolean,
  dispatch?: (tr: Transaction) => void,
): boolean => {
  const source = state.doc.nodeAt(sourcePos);
  const target = state.doc.nodeAt(targetPos);
  if (!source || !target || !LIST_ITEM_TYPES.has(source.type.name) || !LIST_ITEM_TYPES.has(target.type.name)) return false;
  const sourceEnd = sourcePos + source.nodeSize;
  const insertAt = placeBefore ? targetPos : targetPos + target.nodeSize;
  // Dropping onto itself or inside its own children changes nothing.
  if (insertAt >= sourcePos && insertAt <= sourceEnd) return insertAt === sourcePos || insertAt === sourceEnd;
  const $insert = state.doc.resolve(insertAt);
  if (!$insert.parent.canReplaceWith($insert.index(), $insert.index(), source.type)) return false;
  if (dispatch) {
    const tr = state.tr.delete(sourcePos, sourceEnd);
    const mapped = tr.mapping.map(insertAt);
    tr.insert(mapped, source);
    const inside = Math.min(mapped + 2, tr.doc.content.size);
    tr.setSelection(TextSelection.near(tr.doc.resolve(inside))).scrollIntoView();
    dispatch(tr);
  }
  return true;
};

type DragState = { sourcePos: number; sourceElement: HTMLElement } | null;

export type DropLine = { id: string; top: number; bottom: number; left: number; firstChildId: string | null };

/**
 * Pick where a dragged item lands from the pointer's height only: the nearest
 * visible line; its top half means "before it", its bottom half "after it at
 * its level", and below a line with sub-items means "first sub-item".
 */
export const pickListDropTarget = (lines: readonly DropLine[], y: number) => {
  let best: DropLine | null = null;
  let bestDistance = Infinity;
  for (const line of lines) {
    const distance = Math.abs(y - (line.top + line.bottom) / 2);
    if (distance < bestDistance) {
      best = line;
      bestDistance = distance;
    }
  }
  if (!best || bestDistance > (best.bottom - best.top) * 2 + 30) return null;
  const placeBefore = y < (best.top + best.bottom) / 2;
  if (!placeBefore && best.firstChildId) return { id: best.firstChildId, placeBefore: true, intoChildren: true };
  return { id: best.id, placeBefore, intoChildren: false };
};

/** How far left of the item's text the grip sits (grip + bullet + gap). */
export const LIST_GRIP_OFFSET_PX = 46;

type Box = { left: number; right: number; top: number; bottom: number };

/**
 * The area that keeps an item's grip visible: the item's first line, widened
 * leftwards to include the bullet, the gap and the grip itself.
 */
export const isInListItemHoverRow = (itemRect: Box, firstLineRect: Box, x: number, y: number) =>
  x >= itemRect.left - LIST_GRIP_OFFSET_PX - 8
  && x <= itemRect.right
  && y >= firstLineRect.top - 4
  && y <= firstLineRect.bottom + 4;

// Evernote-style 4-dot (2x2) grip.
const GRIP_SVG = `<svg viewBox="0 0 10 10" width="10" height="10" aria-hidden="true" focusable="false">${
  [2.5, 7.5].flatMap((y) => [2.5, 7.5].map((x) => `<circle cx="${x}" cy="${y}" r="1.5" fill="currentColor"/>`)).join("")
}</svg>`;

const canHover = () => typeof window !== "undefined" && window.matchMedia?.("(hover: hover) and (pointer: fine)").matches;

/** Position of the list item node rendered by `element`, or null. */
const listItemPosFromDom = (view: EditorView, element: HTMLElement) => {
  let pos: number;
  try {
    pos = view.posAtDOM(element, 0);
  } catch {
    return null;
  }
  const $pos = view.state.doc.resolve(Math.min(pos, view.state.doc.content.size));
  for (let depth = $pos.depth; depth > 0; depth -= 1) {
    const node: ProseMirrorNode = $pos.node(depth);
    if (LIST_ITEM_TYPES.has(node.type.name)) {
      const before = $pos.before(depth);
      if (view.nodeDOM(before) === element) return before;
    }
  }
  return null;
};

const createHandleView = (
  view: EditorView,
  getLabel: () => string,
  drag: { current: DragState; indicator: HTMLDivElement | null },
) => {
  const handle = document.createElement("div");
  handle.className = HANDLE_CLASS;
  handle.draggable = true;
  handle.setAttribute("role", "button");
  handle.setAttribute("aria-label", getLabel());
  handle.contentEditable = "false";
  handle.innerHTML = GRIP_SVG;
  handle.hidden = true;
  document.body.appendChild(handle);

  let current: HTMLElement | null = null;
  let hideTimer = 0;

  let pressed = false;
  const hide = () => {
    // Hiding the drag source cancels a native drag, so keep it while the grip
    // is pressed (before the drag threshold) and during the drag.
    if (pressed || drag.current) return;
    handle.hidden = true;
    current = null;
  };

  const HIDE_DELAY_MS = 300;
  const GRIP_WIDTH = 20;
  const GRIP_HEIGHT = 24;

  const firstLineRect = (item: HTMLElement) => ((item.firstElementChild as HTMLElement | null) ?? item).getBoundingClientRect();

  /**
   * The item's hover row: its first line from the grip's left edge to the
   * text's right edge, so moving from the text left to the grip (across the
   * bullet and the gap, which sit outside the editor element) keeps it shown.
   */
  const inHoverRow = (item: HTMLElement, x: number, y: number) =>
    isInListItemHoverRow(item.getBoundingClientRect(), firstLineRect(item), x, y);

  const show = (item: HTMLElement) => {
    window.clearTimeout(hideTimer);
    current = item;
    const line = firstLineRect(item);
    handle.style.top = `${line.top + line.height / 2 - GRIP_HEIGHT / 2}px`;
    handle.style.left = `${item.getBoundingClientRect().left - LIST_GRIP_OFFSET_PX}px`;
    handle.style.width = `${GRIP_WIDTH}px`;
    handle.style.height = `${GRIP_HEIGHT}px`;
    handle.setAttribute("aria-label", getLabel());
    handle.hidden = false;
  };

  const scheduleHide = () => {
    window.clearTimeout(hideTimer);
    hideTimer = window.setTimeout(hide, HIDE_DELAY_MS);
  };

  const listItemAt = (target: EventTarget | null, x: number, y: number) => {
    const element = target instanceof Element ? target.closest<HTMLElement>("li") : null;
    if (element && view.dom.contains(element) && listItemPosFromDom(view, element) !== null) return element;
    // In the left gutter (outside the editor element): find the row by position.
    for (const item of Array.from(view.dom.querySelectorAll<HTMLElement>("li")).reverse()) {
      if (inHoverRow(item, x, y) && listItemPosFromDom(view, item) !== null) return item;
    }
    return null;
  };

  // Tracked on the whole document: the grip and gutter are outside view.dom.
  const onPointerMove = (event: MouseEvent) => {
    if (pressed || drag.current) return;
    if (!view.editable || !canHover()) {
      if (!handle.hidden) hide();
      return;
    }
    if (event.target instanceof Node && handle.contains(event.target)) {
      window.clearTimeout(hideTimer);
      return;
    }
    if (current && !handle.hidden && inHoverRow(current, event.clientX, event.clientY)) {
      window.clearTimeout(hideTimer);
      return;
    }
    const item = listItemAt(event.target, event.clientX, event.clientY);
    if (item) {
      if (item !== current || handle.hidden) show(item);
      else window.clearTimeout(hideTimer);
      return;
    }
    if (!handle.hidden) scheduleHide();
  };

  handle.addEventListener("mouseenter", () => window.clearTimeout(hideTimer));
  handle.addEventListener("mousedown", () => {
    pressed = true;
    window.clearTimeout(hideTimer);
  });
  const release = () => {
    if (!pressed) return;
    pressed = false;
    if (!drag.current && !handle.matches(":hover")) hide();
  };
  window.addEventListener("mouseup", release, true);
  handle.addEventListener("mouseleave", () => {
    if (!pressed && !drag.current) scheduleHide();
  });

  handle.addEventListener("dragstart", (event) => {
    if (!current || !event.dataTransfer) return;
    const pos = listItemPosFromDom(view, current);
    if (pos === null) {
      event.preventDefault();
      return;
    }
    const selection = NodeSelection.create(view.state.doc, pos);
    view.dispatch(view.state.tr.setSelection(selection));
    event.dataTransfer.effectAllowed = "move";
    event.dataTransfer.setData("text/plain", current.textContent ?? "");
    event.dataTransfer.setDragImage(current, 0, 0);
    // The plugin's own dragover/drop handlers place the item (see below);
    // ProseMirror's generic drop cannot put a list item mid-line.
    drag.current = { sourcePos: pos, sourceElement: current };
    view.dragging = { slice: selection.content(), move: true };
    handle.classList.add("is-dragging");
    // Listen on the whole document (capture), so the left gutter and the
    // bullets — outside the editor element — are valid drop areas, and
    // ProseMirror's own drop never sees this drag.
    document.addEventListener("dragover", onDocumentDragOver, true);
    document.addEventListener("drop", onDocumentDrop, true);
  });

  /** Visible list lines (each item's own first line), excluding the dragged subtree. */
  const dropLines = (sourceElement: HTMLElement) => {
    const lines: Array<DropLine & { element: HTMLElement }> = [];
    const ids = new Map<HTMLElement, string>();
    const idOf = (element: HTMLElement) => {
      let id = ids.get(element);
      if (!id) {
        id = String(ids.size);
        ids.set(element, id);
      }
      return id;
    };
    for (const element of Array.from(view.dom.querySelectorAll<HTMLElement>("li"))) {
      if (sourceElement.contains(element) || listItemPosFromDom(view, element) === null) continue;
      const line = firstLineRect(element);
      if (line.height <= 0) continue;
      const childList = Array.from(element.children).find((child) => child.matches("ul, ol"));
      const firstChild = childList ? Array.from(childList.children).find((child): child is HTMLElement => child.nodeName === "LI") ?? null : null;
      lines.push({
        id: idOf(element),
        element,
        top: line.top,
        bottom: line.bottom,
        left: element.getBoundingClientRect().left,
        firstChildId: firstChild ? idOf(firstChild) : null,
      });
    }
    const byId = new Map<string, HTMLElement>();
    ids.forEach((id, element) => byId.set(id, element));
    return { lines, byId };
  };

  const resolveDrop = (event: DragEvent) => {
    const state = drag.current;
    if (!state) return null;
    const editorRect = view.dom.getBoundingClientRect();
    // Anywhere across the note column, from the grip gutter to the right edge.
    if (event.clientX < editorRect.left - 160 || event.clientX > editorRect.right + 60) return null;
    const { lines, byId } = dropLines(state.sourceElement);
    const picked = pickListDropTarget(lines, event.clientY);
    if (!picked) return null;
    const element = byId.get(picked.id);
    if (!element) return null;
    return { element, placeBefore: picked.placeBefore };
  };

  const showIndicator = (element: HTMLElement, placeBefore: boolean) => {
    if (!drag.indicator) {
      drag.indicator = document.createElement("div");
      drag.indicator.className = "edgeever-list-drop-indicator";
      document.body.appendChild(drag.indicator);
    }
    const line = firstLineRect(element);
    const left = element.getBoundingClientRect().left - 16;
    const right = view.dom.getBoundingClientRect().right;
    drag.indicator.style.left = `${left}px`;
    drag.indicator.style.width = `${Math.max(40, right - left)}px`;
    drag.indicator.style.top = `${(placeBefore ? line.top - 2 : line.bottom + 2) - 1}px`;
    drag.indicator.hidden = false;
  };

  function onDocumentDragOver(event: DragEvent) {
    if (!drag.current) return;
    event.preventDefault();
    event.stopPropagation();
    if (event.dataTransfer) event.dataTransfer.dropEffect = "move";
    const target = resolveDrop(event);
    if (target) showIndicator(target.element, target.placeBefore);
    else if (drag.indicator) drag.indicator.hidden = true;
  }

  function onDocumentDrop(event: DragEvent) {
    if (!drag.current) return;
    event.preventDefault();
    event.stopPropagation();
    const target = resolveDrop(event);
    const sourcePos = drag.current.sourcePos;
    finishDrag();
    if (!target) return;
    const targetPos = listItemPosFromDom(view, target.element);
    if (targetPos !== null) moveListItemTo(view.state, sourcePos, targetPos, target.placeBefore, (tr) => view.dispatch(tr));
    view.focus();
  }

  const finishDrag = () => {
    document.removeEventListener("dragover", onDocumentDragOver, true);
    document.removeEventListener("drop", onDocumentDrop, true);
    drag.current = null;
    if (drag.indicator) drag.indicator.hidden = true;
    view.dragging = null;
  };

  handle.addEventListener("dragend", () => {
    finishDrag();
    pressed = false;
    handle.classList.remove("is-dragging");
    current = null;
    hide();
  });

  document.addEventListener("mousemove", onPointerMove, { passive: true });
  const onScroll = () => hide();
  window.addEventListener("scroll", onScroll, true);

  return {
    update: () => {
      if (!view.editable) hide();
    },
    destroy: () => {
      window.clearTimeout(hideTimer);
      document.removeEventListener("mousemove", onPointerMove);
      document.removeEventListener("dragover", onDocumentDragOver, true);
      document.removeEventListener("drop", onDocumentDrop, true);
      window.removeEventListener("scroll", onScroll, true);
      window.removeEventListener("mouseup", release, true);
      handle.remove();
    },
  };
};

export const createListItemReorderExtension = ({ getDragLabel }: { getDragLabel: () => string }) =>
  Extension.create({
    name: "edgeeverListItemReorder",

    addKeyboardShortcuts() {
      const run = (editor: Editor, direction: -1 | 1) =>
        editor.isEditable && moveListItem(editor.state, direction, (tr) => editor.view.dispatch(tr));
      return {
        "Mod-Shift-ArrowUp": ({ editor }) => run(editor, -1),
        "Mod-Shift-ArrowDown": ({ editor }) => run(editor, 1),
      };
    },

    // Above the drop cursor so a list-item drag uses our placement and line.
    priority: 1000,

    addProseMirrorPlugins() {
      const drag: { current: DragState; indicator: HTMLDivElement | null } = { current: null, indicator: null };

      return [new Plugin({
        key: listItemReorderKey,
        view: (view) => {
          const handleView = createHandleView(view, getDragLabel, drag);
          return {
            update: handleView.update,
            destroy: () => {
              handleView.destroy();
              drag.indicator?.remove();
              drag.indicator = null;
            },
          };
        },
      })];
    },
  });
