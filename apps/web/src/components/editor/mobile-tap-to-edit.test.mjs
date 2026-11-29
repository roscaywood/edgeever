import { describe, expect, test } from "bun:test";
import { estimateMarkdownOffset, focusMobilePlainTextElement } from "./editor-pane-helpers.ts";

const markdown = [
  "# Grocery",
  "",
  "- **MONDAY** waffles",
  "- spaghetti and corn dog",
  "",
  "Notes: buy milk before Friday.",
].join("\n");

describe("phone tap-to-edit caret position", () => {
  test("lands right after the tapped text, skipping Markdown syntax", () => {
    const offset = estimateMarkdownOffset(markdown, { before: "spaghetti and ", after: "corn dog", ratio: 0.5 });
    expect(markdown.slice(offset, offset + 8)).toBe("corn dog");
  });

  test("works when formatting splits the text before the tap", () => {
    // Rendered "MONDAY waffles" — the Markdown has ** between the words.
    const offset = estimateMarkdownOffset(markdown, { before: "MONDAY waf", after: "fles", ratio: 0.3 });
    expect(markdown.slice(offset, offset + 4)).toBe("fles");
  });

  test("at the start of a line it uses the text after the tap", () => {
    const offset = estimateMarkdownOffset(markdown, { before: "", after: "Notes: buy milk", ratio: 0.8 });
    expect(markdown.slice(offset, offset + 6)).toBe("Notes:");
  });

  test("repeated text picks the occurrence nearest the tap", () => {
    const repeated = "milk\n\nbread\n\nmilk\n\nbread";
    const late = estimateMarkdownOffset(repeated, { before: "mi", after: "lk", ratio: 0.75 });
    expect(late).toBe(repeated.lastIndexOf("milk") + 2);
    const early = estimateMarkdownOffset(repeated, { before: "mi", after: "lk", ratio: 0.1 });
    expect(early).toBe(2);
  });

  test("falls back to the relative position when nothing matches", () => {
    expect(estimateMarkdownOffset("abcdefghij", { before: "zzz", after: "", ratio: 0.5 })).toBe(5);
  });

  test("the text box puts the caret at the requested offset, or at the end by default", () => {
    const calls = [];
    const element = {
      value: "hello world",
      focus: (options) => calls.push(["focus", options]),
      setSelectionRange: (start, end) => calls.push(["select", start, end]),
    };
    focusMobilePlainTextElement(element, 6);
    focusMobilePlainTextElement(element);
    expect(calls).toEqual([
      ["focus", { preventScroll: false }], ["select", 6, 6],
      ["focus", { preventScroll: true }], ["select", 11, 11],
    ]);
  });
});

import { parseHTML } from "linkedom";
import { isPlainNoteTextTap } from "./editor-pane-helpers.ts";
import { resolveStandaloneMobileEditorCaret, takeStandaloneMobileEditorCaret, writeStandaloneMobileEditorCaret } from "../../lib/mobile-editor.ts";

describe("tap targets in the read view", () => {
  const { document } = parseHTML(`<div class="ProseMirror" contenteditable="false">
    <p id="text">plain <strong id="bold">bold</strong> <a id="link" href="#memo=x">link</a></p>
    <ul data-type="taskList"><li><label><input id="box" type="checkbox"></label><div><p id="task">todo</p></div></li></ul>
    <div class="widget" contenteditable="false"><span id="widget">embed</span></div>
  </div><p id="outside">outside</p>`);
  test("text, even in a non-editable read view, starts editing", () => {
    expect(isPlainNoteTextTap(document.getElementById("text"))).toBe(true);
    expect(isPlainNoteTextTap(document.getElementById("bold"))).toBe(true);
    expect(isPlainNoteTextTap(document.getElementById("task"))).toBe(true);
  });
  test("links, checkboxes, embedded widgets and outside taps keep their behavior", () => {
    expect(isPlainNoteTextTap(document.getElementById("link"))).toBe(false);
    expect(isPlainNoteTextTap(document.getElementById("box"))).toBe(false);
    expect(isPlainNoteTextTap(document.getElementById("widget"))).toBe(false);
    expect(isPlainNoteTextTap(document.getElementById("outside"))).toBe(false);
  });
});

describe("handing the tap to the phone editor page", () => {
  test("stored once for the same note, then cleared", () => {
    const store = new Map();
    globalThis.sessionStorage = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, v), removeItem: (k) => store.delete(k) };
    writeStandaloneMobileEditorCaret({ memoId: "m1", pos: 12, before: "pract" });
    expect(takeStandaloneMobileEditorCaret("other")).toBeNull();
    writeStandaloneMobileEditorCaret({ memoId: "m1", pos: 12, before: "pract" });
    expect(takeStandaloneMobileEditorCaret("m1")).toEqual({ memoId: "m1", pos: 12, before: "pract" });
    expect(takeStandaloneMobileEditorCaret("m1")).toBeNull();
    delete globalThis.sessionStorage;
  });

  test("uses the position when the text still matches, else searches for the text", () => {
    const textBefore = (pos) => (pos === 12 ? "pract" : "something else");
    const find = (text) => (text === "pract" ? 40 : null);
    expect(resolveStandaloneMobileEditorCaret({ pos: 12, before: "pract" }, 100, textBefore, find)).toBe(12);
    expect(resolveStandaloneMobileEditorCaret({ pos: 30, before: "pract" }, 100, textBefore, find)).toBe(40);
    expect(resolveStandaloneMobileEditorCaret({ pos: 30, before: "missing" }, 100, textBefore, find)).toBeNull();
    expect(resolveStandaloneMobileEditorCaret({ pos: 500, before: "" }, 100, textBefore, find)).toBe(100);
  });
});
