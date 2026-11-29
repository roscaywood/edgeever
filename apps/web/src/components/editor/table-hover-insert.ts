import { Extension, type Editor } from "@tiptap/core";
import { Plugin, PluginKey, TextSelection } from "@tiptap/pm/state";
import type { EditorView } from "@tiptap/pm/view";

/**
 * Evernote-style table inserters. Hovering near a row's bottom border shows a
 * "+" at the table's left edge (adds a row below); hovering near a column's
 * right border shows a "+" above the table (adds a column to the right). A
 * guide line marks where the row/column will appear. Editable notes only.
 */
const BORDER_THRESHOLD_PX = 7;
const tableHoverInsertKey = new PluginKey("edgeever-table-hover-insert");

type Target =
  | { kind: "row"; table: HTMLTableElement; row: HTMLTableRowElement; y: number }
  | { kind: "column"; table: HTMLTableElement; cell: HTMLTableCellElement; x: number };

/** Find the row border or column border nearest to the pointer, if close enough. */
export const findTableInsertTarget = (
  table: HTMLTableElement,
  clientX: number,
  clientY: number,
  threshold = BORDER_THRESHOLD_PX,
): Target | null => {
  const tableRect = table.getBoundingClientRect();
  if (clientX < tableRect.left - 24 || clientX > tableRect.right + threshold
    || clientY < tableRect.top - 24 || clientY > tableRect.bottom + threshold) return null;

  let best: Target | null = null;
  let bestDistance = threshold;
  for (const row of Array.from(table.rows)) {
    const distance = Math.abs(row.getBoundingClientRect().bottom - clientY);
    if (distance <= bestDistance) {
      best = { kind: "row", table, row, y: row.getBoundingClientRect().bottom };
      bestDistance = distance;
    }
  }
  const firstRow = table.rows[0];
  if (firstRow) {
    for (const cell of Array.from(firstRow.cells)) {
      const right = cell.getBoundingClientRect().right;
      const distance = Math.abs(right - clientX);
      // Rows win ties so the left-edge "+" stays reachable at corners.
      if (distance < bestDistance) {
        best = { kind: "column", table, cell, x: right };
        bestDistance = distance;
      }
    }
  }
  return best;
};

const createInsertView = (view: EditorView, editor: Editor, getLabels: () => { row: string; column: string }) => {
  const button = document.createElement("button");
  button.type = "button";
  button.className = "edgeever-table-insert-button";
  button.innerHTML = '<svg viewBox="0 0 16 16" width="12" height="12" aria-hidden="true"><path d="M8 3v10M3 8h10" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>';
  button.hidden = true;
  const guide = document.createElement("div");
  guide.className = "edgeever-table-insert-guide";
  guide.hidden = true;
  document.body.appendChild(button);
  document.body.appendChild(guide);

  let target: Target | null = null;
  let hideTimer = 0;

  const hide = () => {
    button.hidden = true;
    guide.hidden = true;
    target = null;
  };

  const show = (next: Target) => {
    window.clearTimeout(hideTimer);
    target = next;
    const rect = next.table.getBoundingClientRect();
    const labels = getLabels();
    if (next.kind === "row") {
      button.style.left = `${rect.left - 22}px`;
      button.style.top = `${next.y - 9}px`;
      guide.style.left = `${rect.left}px`;
      guide.style.top = `${next.y - 1}px`;
      guide.style.width = `${rect.width}px`;
      guide.style.height = "2px";
      button.setAttribute("aria-label", labels.row);
    } else {
      button.style.left = `${next.x - 9}px`;
      button.style.top = `${rect.top - 22}px`;
      guide.style.left = `${next.x - 1}px`;
      guide.style.top = `${rect.top}px`;
      guide.style.width = "2px";
      guide.style.height = `${rect.height}px`;
      button.setAttribute("aria-label", labels.column);
    }
    button.hidden = false;
    guide.hidden = false;
  };

  const tableNear = (event: MouseEvent) => {
    const element = event.target instanceof Element ? event.target : null;
    const table = element?.closest<HTMLTableElement>("table");
    if (table && view.dom.contains(table)) return table;
    // The pointer may sit just outside the table, over the "+" lane.
    return target?.table ?? null;
  };

  const onMouseMove = (event: MouseEvent) => {
    if (!view.editable || !window.matchMedia?.("(hover: hover) and (pointer: fine)").matches) return;
    const table = tableNear(event);
    const next = table ? findTableInsertTarget(table, event.clientX, event.clientY) : null;
    if (next) show(next);
    else if (!button.matches(":hover")) {
      window.clearTimeout(hideTimer);
      hideTimer = window.setTimeout(hide, 150);
    }
  };

  const onLeave = () => {
    window.clearTimeout(hideTimer);
    hideTimer = window.setTimeout(() => {
      if (!button.matches(":hover")) hide();
    }, 200);
  };

  button.addEventListener("mousedown", (event) => event.preventDefault());
  button.addEventListener("mouseleave", onLeave);
  button.addEventListener("click", () => {
    if (!target || !view.editable) return;
    const cell = target.kind === "row" ? target.row.cells[0] : target.cell;
    if (!cell) return;
    let pos: number;
    try {
      pos = view.posAtDOM(cell, 0);
    } catch {
      return;
    }
    const kind = target.kind;
    const tr = view.state.tr.setSelection(TextSelection.near(view.state.doc.resolve(pos)));
    view.dispatch(tr);
    const chain = editor.chain().focus();
    if (kind === "row") chain.addRowAfter().run();
    else chain.addColumnAfter().run();
    hide();
  });

  view.dom.addEventListener("mousemove", onMouseMove);
  view.dom.addEventListener("mouseleave", onLeave);
  const onScroll = () => hide();
  window.addEventListener("scroll", onScroll, true);

  return {
    update: () => {
      if (!view.editable) hide();
    },
    destroy: () => {
      window.clearTimeout(hideTimer);
      view.dom.removeEventListener("mousemove", onMouseMove);
      view.dom.removeEventListener("mouseleave", onLeave);
      window.removeEventListener("scroll", onScroll, true);
      button.remove();
      guide.remove();
    },
  };
};

export const createTableHoverInsertExtension = ({ getLabels }: { getLabels: () => { row: string; column: string } }) =>
  Extension.create({
    name: "edgeeverTableHoverInsert",
    addProseMirrorPlugins() {
      const editor = this.editor;
      return [new Plugin({
        key: tableHoverInsertKey,
        view: (view) => createInsertView(view, editor, getLabels),
      })];
    },
  });
