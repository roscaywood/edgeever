import { describe, expect, test } from "bun:test";
import { convertImportHtml } from "./html.ts";
import { docToMarkdown, markdownToDoc } from "../content.ts";

const enml = (body) => `<?xml version="1.0" encoding="UTF-8"?><!DOCTYPE en-note SYSTEM "http://xml.evernote.com/pub/enml2.dtd"><en-note>${body}</en-note>`;
const importDoc = (body) => markdownToDoc(convertImportHtml(enml(body)));
const find = (node, type, found = []) => {
  if (node.type === type) found.push(node);
  node.content?.forEach((child) => find(child, type, found));
  return found;
};

describe("Evernote import keeps rich formatting", () => {
  test("imported tables wider than the editor are scaled down to fit", () => {
    const doc = importDoc(`<table><colgroup><col style="width: 300px;" /><col style="width: 825px;" /></colgroup><tbody>
      <tr><td><div>A</div></td><td><div>B</div></td></tr></tbody></table>`);
    const [table] = find(doc, "table");
    const widths = table.content[0].content.map((cell) => cell.attrs?.colwidth?.[0]);
    expect(widths).toEqual([181, 498]);
    expect(widths[0] + widths[1]).toBeLessThanOrEqual(680);
  });

  test("tables with lists in cells and resized columns become real tables", () => {
    const doc = importDoc(`<div><b>NOV 16-22</b></div>
      <table><colgroup><col style="width: 138px;" /><col style="width: 327px;" /></colgroup><tbody>
      <tr><td><div><b>DAY</b></div></td><td><div><b>SCHEDULE</b></div></td></tr>
      <tr><td><div>MONDAY</div></td><td><ul><li><div>ros laser 10:20</div></li><li><div>practice 5:00</div></li></ul></td></tr>
      </tbody></table>`);
    const [table] = find(doc, "table");
    expect(table).toBeDefined();
    expect(table.content).toHaveLength(2);
    const scheduleCell = table.content[1].content[1];
    expect(find(scheduleCell, "listItem")).toHaveLength(2);
    expect(table.content[0].content.map((cell) => cell.attrs?.colwidth)).toEqual([[138], [327]]);
    // No raw HTML is left as text.
    expect(JSON.stringify(doc)).not.toContain("<td");
  });

  test("simple equal-width tables stay plain Markdown tables", () => {
    const markdown = convertImportHtml(enml(`<table><colgroup><col style="width: 188px;" /><col style="width: 188px;" /></colgroup>
      <tr><td><div>a</div></td><td><div>b</div></td></tr><tr><td><div>1</div></td><td><div>2</div></td></tr></table>`));
    expect(markdown).toContain("| a");
    expect(markdown).not.toContain("<table");
  });

  test("merged cells keep their spans", () => {
    const doc = importDoc(`<table><tr><td colspan="2"><div>wide</div></td></tr><tr><td><div>a</div></td><td><div>b</div></td></tr></table>`);
    const [table] = find(doc, "table");
    expect(table.content[0].content[0].attrs?.colspan).toBe(2);
  });

  test("Evernote's sibling nested lists become real nested lists", () => {
    const doc = importDoc(`<ul><li><div>week one</div></li><ul><li><div>mop kitchen</div></li><li><div>dust</div></li></ul><li><div>week two</div></li></ul>`);
    const [outer] = find(doc, "bulletList");
    expect(outer.content).toHaveLength(2);
    const nested = find(outer.content[0], "bulletList");
    expect(nested).toHaveLength(1);
    expect(nested[0].content.map((item) => item.content[0].content[0].text)).toEqual(["mop kitchen", "dust"]);
  });

  test("underline, strikethrough and highlights survive; Evernote note links keep their text", () => {
    const doc = importDoc(`<div><u>under</u> <span style="text-decoration: line-through;">gone</span> <span style="--en-highlight:yellow;background-color: #ffef9e;">marked</span> <a href="evernote:///view/1/s1/abc/abc/">Syrup</a></div>`);
    const marks = [];
    find(doc, "text").forEach((node) => marks.push([node.text.trim(), (node.marks ?? []).map((mark) => mark.type)]));
    expect(marks).toContainEqual(["under", ["underline"]]);
    expect(marks).toContainEqual(["gone", ["strike"]]);
    expect(marks).toContainEqual(["marked", ["highlight"]]);
    expect(JSON.stringify(doc)).not.toContain("evernote:");
    expect(JSON.stringify(doc)).toContain("Syrup");
  });
});

describe("attachments missing from the export", () => {
  test("become a visible placeholder instead of a dead link", () => {
    const body = `<div>Guide</div><en-media hash="aaaa" type="application/pdf" /><en-media hash="bbbb" type="image/png" />`;
    const markdown = convertImportHtml(enml(body), [{ key: "r1", hash: "bbbb", filename: "shot.png", mimeType: "image/png", byteSize: 1, enex: true }]);
    expect(markdown).toContain("*Missing Evernote attachment (PDF)*");
    expect(markdown).not.toContain("evernote-resource:aaaa");
    expect(markdown).toContain("evernote-resource:bbbb");
  });

  test("without a resource list every reference is kept", () => {
    expect(convertImportHtml(enml(`<en-media hash="aaaa" type="application/pdf" />`))).toContain("evernote-resource:aaaa");
  });
});

describe("rich Markdown tables", () => {
  const p = (text) => ({ type: "paragraph", content: [{ type: "text", text }] });
  const richTable = {
    type: "table",
    content: [
      { type: "tableRow", content: [
        { type: "tableHeader", attrs: { colspan: 1, rowspan: 1, colwidth: [140] }, content: [p("DAY")] },
        { type: "tableHeader", attrs: { colspan: 1, rowspan: 1, colwidth: null }, content: [p("PLAN")] },
      ] },
      { type: "tableRow", content: [
        { type: "tableCell", attrs: { colspan: 1, rowspan: 1, colwidth: [140] }, content: [p("MON")] },
        { type: "tableCell", attrs: { colspan: 1, rowspan: 1, colwidth: null }, content: [
          { type: "bulletList", content: [{ type: "listItem", content: [p("one")] }, { type: "listItem", content: [p("two")] }] },
          p("a | b"),
        ] },
      ] },
    ],
  };

  test("round-trip losslessly and stay stable", () => {
    const markdown = docToMarkdown({ type: "doc", content: [p("before"), richTable, p("after")] });
    expect(markdown).toContain("<table>");
    const doc = markdownToDoc(markdown);
    expect(doc.content.map((node) => node.type)).toEqual(["paragraph", "table", "paragraph"]);
    const [table] = find(doc, "table");
    expect(table.content[1].content[1].content.map((node) => node.type)).toEqual(["bulletList", "paragraph"]);
    expect(table.content[0].content[0].attrs.colwidth).toEqual([140]);
    expect(docToMarkdown(doc)).toBe(markdown);
  });

  test("prose that mentions <table> is not split into paragraphs", () => {
    for (const markdown of ["Use `<table>` here", "Write <table> tags in HTML"]) {
      expect(markdownToDoc(markdown).content).toHaveLength(1);
    }
  });

  test("table tags inside cell code or text survive a round trip", () => {
    const doc = { type: "doc", content: [{ type: "table", content: [{ type: "tableRow", content: [
      { type: "tableCell", attrs: { colspan: 1, rowspan: 1, colwidth: null }, content: [
        { type: "codeBlock", attrs: { language: "html" }, content: [{ type: "text", text: "<td>x</td>\n</table>" }] },
        p("a </td> b"),
      ] },
      { type: "tableCell", attrs: { colspan: 1, rowspan: 1, colwidth: null }, content: [
        { type: "bulletList", content: [{ type: "listItem", content: [p("item")] }] },
      ] },
    ] }] }] };
    const markdown = docToMarkdown(doc);
    const cell = markdownToDoc(markdown).content[0].content[0].content[0];
    expect(cell.content[0].content[0].text).toBe("<td>x</td>\n</table>");
    expect(cell.content[1].content[0].text).toBe("a </td> b");
    expect(docToMarkdown(markdownToDoc(markdown))).toBe(markdown);
  });

  test("long notes are not split inside a rich table", () => {
    const filler = Array.from({ length: 400 }, (_, index) => p(`Paragraph ${index} with some words to make the note long.`));
    const markdown = docToMarkdown({ type: "doc", content: [...filler, richTable, ...filler] });
    const doc = markdownToDoc(markdown);
    expect(find(doc, "table")).toHaveLength(1);
    expect(JSON.stringify(doc)).not.toContain("<table");
  });
});
