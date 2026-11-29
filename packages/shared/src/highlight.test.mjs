import { describe, expect, test } from "bun:test";
import { getSchema } from "@tiptap/core";
import StarterKit from "@tiptap/starter-kit";
import { DOMParser as ProseMirrorDOMParser, DOMSerializer } from "@tiptap/pm/model";
import { parseHTML } from "linkedom";
import { docToMarkdown, markdownToDoc } from "./content.ts";
import { EdgeEverHighlight, normalizeHighlightColor } from "./highlight.ts";
import { convertImportHtml } from "./note-import/html.ts";

const paragraph = (...content) => ({ type: "doc", content: [{ type: "paragraph", content }] });
const text = (value, color) => ({
  type: "text",
  text: value,
  marks: [{ type: "highlight", attrs: { color } }],
});

describe("text highlight", () => {
  test("normalizes preset, alias, Evernote and custom colors", () => {
    expect(normalizeHighlightColor("Green")).toBe("green");
    expect(normalizeHighlightColor("red")).toBe("pink");
    expect(normalizeHighlightColor("#ffef9e")).toBe("#ffef9e");
    expect(normalizeHighlightColor("url(javascript:alert(1))")).toBeNull();
    expect(normalizeHighlightColor("")).toBeNull();
  });

  test("keeps every color through Markdown", () => {
    const doc = paragraph(
      { type: "text", text: "Use " },
      text("simple syrup", null),
      { type: "text", text: " and " },
      text("lime", "green"),
      { type: "text", text: " or " },
      text("mint", "purple"),
    );
    const markdown = docToMarkdown(doc);
    expect(markdown).toContain("==simple syrup==");
    expect(markdown).toContain('<mark data-color="green">lime</mark>');
    const back = markdownToDoc(markdown).content[0].content;
    const highlighted = back.filter((node) => node.marks?.some((mark) => mark.type === "highlight"));
    expect(highlighted.map((node) => [node.text, node.marks.find((mark) => mark.type === "highlight").attrs?.color ?? null]))
      .toEqual([["simple syrup", null], ["lime", "green"], ["mint", "purple"]]);
  });

  test("parses <mark> and Evernote --en-highlight spans, and renders presets for theme CSS", () => {
    const schema = getSchema([StarterKit, EdgeEverHighlight]);
    const { document } = parseHTML(`<html><body><p><mark data-color="blue">a</mark><span style="--en-highlight:orange;background-color:#ffd1b0">b</span><span>c</span></p></body></html>`);
    const doc = ProseMirrorDOMParser.fromSchema(schema).parse(document.body);
    const marks = [];
    doc.descendants((node) => { if (node.isText) marks.push([node.text, node.marks.map((mark) => mark.attrs.color ?? mark.type)]); });
    expect(marks).toEqual([["a", ["blue"]], ["b", ["orange"]], ["c", []]]);

    const fragment = DOMSerializer.fromSchema(schema).serializeFragment(doc.content, { document });
    const wrapper = document.createElement("div");
    wrapper.appendChild(fragment);
    expect(wrapper.innerHTML).toContain('<mark data-color="blue">a</mark>');
    expect(wrapper.innerHTML).not.toContain("background-color");
  });

  test("Evernote highlighter spans import with their color", () => {
    const markdown = convertImportHtml('<en-note><div>Add <span style="--en-highlight:yellow;background-color: #ffef9e;">syrup</span> and <span style="--en-highlight:green;background-color: #b7f7d1;">lime</span><span style="color:red">x</span></div></en-note>');
    expect(markdown).toContain("==syrup==");
    expect(markdown).toContain('<mark data-color="green">lime</mark>');
    const nodes = markdownToDoc(markdown).content[0].content;
    expect(nodes.filter((node) => node.marks?.some((mark) => mark.type === "highlight")).map((node) => node.text)).toEqual(["syrup", "lime"]);
  });
});
