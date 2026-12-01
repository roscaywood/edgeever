import { describe, expect, test } from "bun:test";
import { getSchema } from "@tiptap/core";
import { createEdgeEverDocumentExtensions } from "@edgeever/shared";
import { createEdgeEverMathematics } from "@edgeever/shared/mathematics";
import { freezeColumnWidths, scaleColumnWidths } from "./table-column-resizing.ts";

const schema = getSchema(createEdgeEverDocumentExtensions({ mathematics: createEdgeEverMathematics() }));
const cell = (colwidth, colspan = 1) =>
  schema.nodes.tableCell.create({ colwidth, colspan }, schema.nodes.paragraph.create());
const table = (...rows) => schema.nodes.table.create(null, rows.map((r) => schema.nodes.tableRow.create(null, r)));

describe("freezeColumnWidths", () => {
  test("fills missing widths from measured columns, keeps saved ones", () => {
    const t = table([cell(null), cell(null), cell([120])], [cell(null), cell(null), cell([120])]);
    const changes = freezeColumnWidths(t, [300, 250, 400]);
    expect(changes.map((c) => c.colwidth)).toEqual([[300], [250], [300], [250]]);
  });

  test("handles colspan and skips fully sized tables", () => {
    const t = table([cell(null, 2), cell(null)], [cell(null), cell([90]), cell(null)]);
    const widths = freezeColumnWidths(t, [100, 200, 150]).map((c) => c.colwidth);
    expect(widths).toEqual([[100, 200], [150], [100], [150]]);
    expect(freezeColumnWidths(table([cell([50]), cell([60])]), [1, 1])).toEqual([]);
  });
});

describe("scaleColumnWidths", () => {
  test("scales saved widths, keeps a 48px minimum and skips unsized cells", () => {
    const t = table([cell([600]), cell([60]), cell(null)]);
    expect(scaleColumnWidths(t, 0.5).map((c) => c.colwidth)).toEqual([[300], [48]]);
  });
});
