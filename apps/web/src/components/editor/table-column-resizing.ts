import { Extension } from "@tiptap/core";
import { columnResizing } from "@tiptap/pm/tables";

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
    return [columnResizing({ handleWidth: 6, cellMinWidth: 48, View: null, lastColumnResizable: true })];
  },
});
