import { Extension } from "@tiptap/core";
import type { Node as PMNode } from "@tiptap/pm/model";
import { Plugin } from "@tiptap/pm/state";
import type { EditorView } from "@tiptap/pm/view";
import { columnResizing, columnResizingPluginKey, TableMap } from "@tiptap/pm/tables";

/**
 * Give every cell without a saved width the width its column has on screen.
 * `measured[col]` is the rendered width of column `col`. Returns cell
 * position (relative to the table start) and new colwidth for each cell
 * to change.
 */
export function freezeColumnWidths(table: PMNode, measured: number[]) {
  const map = TableMap.get(table);
  const changes: Array<{ pos: number; colwidth: number[] }> = [];
  const seen = new Set<number>();
  for (const pos of map.map) {
    if (seen.has(pos)) continue;
    seen.add(pos);
    const cell = table.nodeAt(pos);
    if (!cell) continue;
    const colspan: number = cell.attrs.colspan ?? 1;
    const current: Array<number | null> | null = cell.attrs.colwidth;
    if (current && current.length === colspan && current.every((w) => w && w > 0)) continue;
    const col = map.colCount(pos);
    const colwidth = Array.from({ length: colspan }, (_, i) => current?.[i] || Math.round(measured[col + i] || 0));
    if (colwidth.some((w) => w <= 0)) continue;
    changes.push({ pos, colwidth });
  }
  return changes;
}

/**
 * Scale every saved column width by `factor` (min 48px). Returns cell
 * position (relative to the table start) and new colwidth per changed cell.
 */
export function scaleColumnWidths(table: PMNode, factor: number) {
  const changes: Array<{ pos: number; colwidth: number[] }> = [];
  table.descendants((node, pos) => {
    if (node.type.spec.tableRole !== "cell" && node.type.spec.tableRole !== "header_cell") return true;
    const current: Array<number | null> | null = node.attrs.colwidth;
    if (current?.some((w) => w && w > 0)) {
      changes.push({ pos, colwidth: current.map((w) => (w && w > 0 ? Math.max(48, Math.floor(w * factor)) : (w as number))) });
    }
    return false;
  });
  return changes;
}

// Tables saved wider than the editor (e.g. Evernote imports) hide their last
// column border in the box's scroll area, so it cannot be dragged. Shrink
// them to fit once, when the note is editable.
function fitWideTables(view: EditorView) {
  if (!view.editable) return;
  const tr = view.state.tr;
  view.state.doc.descendants((node, pos) => {
    if (node.type.spec.tableRole !== "table") return true;
    const dom = view.nodeDOM(pos);
    const wrapper = dom instanceof HTMLElement ? (dom.classList.contains("tableWrapper") ? dom : dom.closest(".tableWrapper")) : null;
    const table = wrapper?.querySelector("table");
    if (wrapper instanceof HTMLElement && table && table.offsetWidth > wrapper.clientWidth + 2 && wrapper.clientWidth > 0) {
      for (const { pos: cellPos, colwidth } of scaleColumnWidths(node, wrapper.clientWidth / table.offsetWidth)) {
        const cell = node.nodeAt(cellPos)!;
        tr.setNodeMarkup(pos + 1 + cellPos, undefined, { ...cell.attrs, colwidth });
      }
    }
    return false;
  });
  if (tr.docChanged) view.dispatch(tr.setMeta("addToHistory", false));
}

// Before a column drag starts, lock all other columns at their current
// width. Otherwise unresized columns keep stretching the table to full
// width, so shrinking the last column only widens the others.
function freezeBeforeResize(view: EditorView) {
  const handle = columnResizingPluginKey.getState(view.state)?.activeHandle ?? -1;
  if (handle < 0 || !view.editable) return;
  const $cell = view.state.doc.resolve(handle);
  const table = $cell.node(-1);
  if (table?.type.spec.tableRole !== "table") return;
  const tableStart = $cell.start(-1);
  const map = TableMap.get(table);
  const measured: number[] = [];
  for (let col = 0; col < map.width; col++) {
    // Use a cell that spans just this column, if any row has one.
    for (let row = 0; row < map.height; row++) {
      const pos = map.map[row * map.width + col];
      const cell = table.nodeAt(pos);
      if ((cell?.attrs.colspan ?? 1) !== 1) continue;
      const dom = view.nodeDOM(tableStart + pos);
      if (dom instanceof HTMLElement) measured[col] = dom.getBoundingClientRect().width;
      break;
    }
  }
  const changes = freezeColumnWidths(table, measured);
  if (!changes.length) return;
  const tr = view.state.tr;
  for (const { pos, colwidth } of changes) {
    const cell = table.nodeAt(pos)!;
    tr.setNodeMarkup(tableStart + pos, undefined, { ...cell.attrs, colwidth });
  }
  view.dispatch(tr);
}

/**
 * Drag a column border to resize it. Widths are stored on the cells (colwidth),
 * so they persist with the note and are used by print/PDF export.
 *
 * Tiptap's `Table.resizable` option only adds this plugin when the editor is
 * editable at creation. EditorPane starts read-only until the note hydrates, so
 * the plugin is added here unconditionally; it ignores input while read-only.
 * `View: null` keeps the table's own node view (with its .tableWrapper).
 * Priority above the table extension so this runs before tableEditing.
 */
export const TableColumnResizing = Extension.create({
  name: "edgeeverTableColumnResizing",
  priority: 101,
  addProseMirrorPlugins() {
    return [
      // Listed first so its mousedown runs before columnResizing reads the widths.
      new Plugin({
        view(view) {
          let frame = 0;
          let wasEditable = false;
          const check = () => {
            cancelAnimationFrame(frame);
            frame = requestAnimationFrame(() => fitWideTables(view));
          };
          return {
            update(updated, previous) {
              // When the note becomes editable and after document changes (once per frame).
              const becameEditable = updated.editable && !wasEditable;
              wasEditable = updated.editable;
              if (becameEditable || updated.state.doc !== previous.doc) check();
            },
            destroy() {
              cancelAnimationFrame(frame);
            },
          };
        },
        props: {
          handleDOMEvents: {
            mousedown(view, event) {
              if (event.button === 0) freezeBeforeResize(view);
              return false;
            },
          },
        },
      }),
      columnResizing({ handleWidth: 6, cellMinWidth: 48, View: null, lastColumnResizable: true }),
    ];
  },
});
