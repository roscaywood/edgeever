import { test } from "bun:test";
import { Editor } from "@tiptap/core";
import { TextSelection } from "@tiptap/pm/state";
import { createEdgeEverDocumentExtensions } from "@edgeever/shared";
import { createEdgeEverMathematics } from "@edgeever/shared/mathematics";
import { ensureTestWindowDom } from "./restore-test-global.mjs";
import { preserveEmptyListIndentOnBackspace } from "./editor-shortcuts.ts";
const li = (t, kids) => ({ type: "listItem", content: [{ type: "paragraph", content: t ? [{ type: "text", text: t }] : undefined }, ...(kids ? [{ type: "bulletList", content: kids }] : [])] });
const make = () => { ensureTestWindowDom(); const e = new Editor({ extensions: createEdgeEverDocumentExtensions({ mathematics: createEdgeEverMathematics() }), content: { type: "doc", content: [{ type: "bulletList", content: [li("A", [li("B"), li("C"), li("D")])] }] } }); e.view.updateState(e.state.reconfigure({ plugins: e.extensionManager.plugins })); return e; };
const bs = (e) => { if (!preserveEmptyListIndentOnBackspace(e.state, (t) => e.view.dispatch(t))) e.commands.keyboardShortcut("Backspace"); };
const show = (e) => { const out = []; e.state.doc.descendants((n, p) => { if (n.type.name === "paragraph") out.push(`${e.state.doc.resolve(p).depth}:${n.textContent || "∅"}`); }); return out.join(" "); };
const posOf = (e, txt) => { let r; e.state.doc.descendants((n, p) => { if (n.isText && n.text === txt) r = p; }); return r; };
test("repro", () => {
  let e = make(); e.view.dispatch(e.state.tr.setSelection(TextSelection.create(e.state.doc, posOf(e, "B")))); console.log("start", show(e)); bs(e); console.log("bs@start B:", show(e));
  e = make(); const b = posOf(e, "B"); e.view.dispatch(e.state.tr.setSelection(TextSelection.create(e.state.doc, b, b + 1))); bs(e); console.log("sel+bs:", show(e)); bs(e); console.log("then bs:", show(e)); bs(e); console.log("bs3:", show(e));
});
