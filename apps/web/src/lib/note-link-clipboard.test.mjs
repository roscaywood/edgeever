import { describe, expect, test } from "bun:test";
import { getSchema } from "@tiptap/core";
import { DOMParser as ProseMirrorDOMParser } from "@tiptap/pm/model";
import { parseHTML } from "linkedom";
import StarterKit from "@tiptap/starter-kit";
import { EdgeEverLink } from "@edgeever/shared/editor-link";
import { parseMemoLinkHref } from "@edgeever/shared";
import { buildNoteLinkClipboard } from "./note-link-clipboard.ts";

describe("note link clipboard", () => {
  test("builds an internal #memo link with escaped title and a Markdown fallback", () => {
    const { html, text } = buildNoteLinkClipboard({ id: "memo_1", title: "  A <b>&</b> [x] " }, "Untitled");
    expect(html).toBe('<a href="#memo=memo_1" class="edgeever-note-link">A &lt;b&gt;&amp;&lt;/b&gt; [x]</a>');
    expect(text).toBe("[A <b>&</b> \\[x\\]](#memo=memo_1)");
    expect(buildNoteLinkClipboard({ id: "memo_2", title: null }, "Untitled").text).toBe("[Untitled](#memo=memo_2)");
  });

  test("the copied HTML becomes an internal note link in the editor", () => {
    const schema = getSchema([StarterKit.configure({ link: false }), EdgeEverLink.configure({ openOnClick: false })]);
    const { document } = parseHTML(`<html><body><p>${buildNoteLinkClipboard({ id: "memo_1", title: "Plan" }, "Untitled").html}</p></body></html>`);
    const doc = ProseMirrorDOMParser.fromSchema(schema).parse(document.body).toJSON();
    const [node] = doc.content[0].content;
    expect(node.text).toBe("Plan");
    expect(parseMemoLinkHref(node.marks[0].attrs.href)).toBe("memo_1");
  });
});
