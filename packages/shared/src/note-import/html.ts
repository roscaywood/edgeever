import TurndownService from "turndown";
import { createDocument } from "@mixmark-io/domino";
import { tables, taskListItems } from "@joplin/turndown-plugin-gfm";
import type { ImportResource } from "./types";
import { resourceLinkToMarkdown, resourceNodeToMarkdown } from "../resource-links";
import { DEFAULT_HIGHLIGHT_COLOR, normalizeHighlightColor } from "../highlight";
import { escapeTableTagsOutsideCode } from "../markdown-table";

const evernoteHighlightColor = (node: Element) =>
  normalizeHighlightColor(/(?:^|;)\s*--en-highlight\s*:\s*([^;]+)/i.exec(node.getAttribute("style") ?? "")?.[1]);

const hasStyleFlag = (node: Element, name: string) => new RegExp(`(?:^|;)\\s*${name}\\s*:\\s*true\\s*(?:;|$)`, "i").test(node.getAttribute("style") ?? "");

/** Normalize Evernote's current ENML to the HTML semantics Turndown supports. */
const prepareEnml = (source: string, resources: readonly ImportResource[] | undefined) => {
  const document = createDocument(source);
  const root = document.body;
  for (const node of Array.from(root.querySelectorAll("div[style]"))) {
    const style = node.getAttribute("style") ?? "";
    if (/(?:^|;)\s*--en-chs\s*:/i.test(style) && /(?:^|;)\s*display\s*:\s*none\s*(?:;|$)/i.test(style)) {
      node.remove();
    } else if (hasStyleFlag(node, "--en-codeblock")) {
      const pre = document.createElement("pre");
      const code = document.createElement("code");
      code.textContent = Array.from(node.childNodes, line => line.textContent ?? "").join("\n");
      pre.appendChild(code);
      node.parentNode!.replaceChild(pre, node);
    }
  }
  for (const list of Array.from(root.querySelectorAll("ul[style]"))) if (hasStyleFlag(list, "--en-todo")) {
    for (const item of Array.from(list.children)) if (item.nodeName === "LI") {
      const label = item.firstElementChild;
      if (label?.nodeName === "DIV") {
        while (label.firstChild) item.insertBefore(label.firstChild, label);
        label.remove();
      }
      const checkbox = document.createElement("input");
      checkbox.setAttribute("type", "checkbox");
      if (hasStyleFlag(item, "--en-checked")) checkbox.setAttribute("checked", "");
      item.insertBefore(checkbox, item.firstChild);
    }
  }
  // Evernote writes nested lists as siblings of their parent item
  // (`<ul><li>a</li><ul><li>b</li></ul></ul>`). Move them into that item.
  for (const list of Array.from(root.querySelectorAll("ul, ol")).reverse()) {
    const parent = list.parentElement;
    if (!parent || (parent.nodeName !== "UL" && parent.nodeName !== "OL")) continue;
    let previous = list.previousElementSibling;
    if (!previous || previous.nodeName !== "LI") {
      previous = document.createElement("li");
      parent.insertBefore(previous, list);
    }
    previous.appendChild(list);
  }
  for (const table of Array.from(root.querySelectorAll("table"))) {
    const row = table.querySelector("tr");
    if (!row?.children.length || row.parentElement?.nodeName === "THEAD" || Array.from(row.children).some(cell => cell.nodeName !== "TH")) continue;
    const head = document.createElement("thead");
    table.insertBefore(head, row.parentElement === table ? row : row.parentElement);
    head.appendChild(row);
  }
  for (const node of Array.from(root.querySelectorAll("en-media"))) {
    const hash = node.getAttribute("hash") || "missing";
    // Evernote sometimes exports a reference whose file it no longer has.
    // Keep a visible note of it instead of a link that can never resolve.
    if (resources && !resources.some(resource => resource.hash === hash)) {
      const kind = (node.getAttribute("type") || "").split("/").pop()?.toUpperCase() || "file";
      const placeholder = document.createElement("div");
      const emphasis = document.createElement("em");
      emphasis.textContent = `Missing Evernote attachment (${kind})`;
      placeholder.appendChild(emphasis);
      node.parentNode!.replaceChild(placeholder, node);
      continue;
    }
    const label = (node.getAttribute("alt") || resources?.find(resource => resource.hash === hash)?.filename || "Attachment").replace(/[\r\n]+/g, " ");
    const image = node.getAttribute("type")?.startsWith("image/");
    const media = document.createElement(image ? "img" : "a");
    media.setAttribute(image ? "src" : "href", `evernote-resource:${hash}`);
    if (image) media.setAttribute("alt", label);
    else media.textContent = label;
    const replacement = image && node.closest("a") ? media : document.createElement("div");
    if (replacement !== media) replacement.appendChild(media);
    node.parentNode!.replaceChild(replacement, node);
  }
  return root;
};

const directRows = (table: Element) => Array.from(table.querySelectorAll("tr")).filter(row => row.closest("table") === table);
const directCells = (row: Element) => Array.from(row.children).filter(cell => cell.nodeName === "TD" || cell.nodeName === "TH");
const BLOCK_IN_CELL = /^(UL|OL|TABLE|PRE|BLOCKQUOTE|H[1-6]|HR|IMG|EN-MEDIA)$/;

const columnWidths = (table: Element) => Array.from(table.querySelectorAll("col"))
  .filter(col => col.closest("table") === table)
  .map(col => {
    const match = /(?:^|;)\s*width\s*:\s*([\d.]+)px/i.exec(col.getAttribute("style") ?? "") ?? /^([\d.]+)$/.exec(col.getAttribute("width") ?? "");
    return match ? Math.round(Number(match[1])) : 0;
  });

// Evernote widths can add up to more than the editor is wide, which hides the
// last column border off screen. Scale them down to fit this width.
export const MAX_IMPORT_TABLE_WIDTH = 680;
export const fitImportColumnWidths = (widths: number[], max = MAX_IMPORT_TABLE_WIDTH) => {
  const total = widths.reduce((sum, width) => sum + width, 0);
  if (total <= max) return widths;
  return widths.map(width => (width > 0 ? Math.max(48, Math.floor(width * max / total)) : width));
};

/** Tables GFM cannot express: block content or several lines in a cell, spans, widths. */
export const isRichImportTable = (table: Element) => {
  // Evernote writes widths on every table; only resized (unequal) columns are worth keeping.
  const widths = columnWidths(table).filter(width => width > 0);
  if (new Set(widths).size > 1) return true;
  return directRows(table).some(row => directCells(row).some(cell => {
    if (Number(cell.getAttribute("colspan") ?? 1) > 1 || Number(cell.getAttribute("rowspan") ?? 1) > 1) return true;
    const elements = Array.from(cell.querySelectorAll("*"));
    if (elements.some(element => BLOCK_IN_CELL.test(element.nodeName))) return true;
    const lines = Array.from(cell.children).filter(child => child.nodeName === "DIV" || child.nodeName === "P").length;
    return lines > 1 || cell.querySelectorAll("br").length > 0 && lines > 0;
  }));
};

export const richImportTableMarkdown = (table: Element, toMarkdown: (html: string) => string) => {
  const widths = fitImportColumnWidths(columnWidths(table));
  const lines = ["<table>"];
  for (const row of directRows(table)) {
    lines.push("<tr>");
    let column = 0;
    for (const cell of directCells(row)) {
      const tag = cell.nodeName === "TH" ? "th" : "td";
      const colspan = Math.max(1, Number.parseInt(cell.getAttribute("colspan") ?? "1", 10) || 1);
      const rowspan = Math.max(1, Number.parseInt(cell.getAttribute("rowspan") ?? "1", 10) || 1);
      const cellWidths = widths.slice(column, column + colspan);
      column += colspan;
      const attrs = [
        colspan > 1 ? `colspan="${colspan}"` : "",
        rowspan > 1 ? `rowspan="${rowspan}"` : "",
        cellWidths.length === colspan && cellWidths.every(width => width > 0) ? `data-colwidth="${cellWidths.join(",")}"` : "",
      ].filter(Boolean).join(" ");
      const body = escapeTableTagsOutsideCode(toMarkdown(cell.innerHTML).trim());
      lines.push(`<${tag}${attrs ? ` ${attrs}` : ""}>`, "", body, "", `</${tag}>`);
    }
    lines.push("</tr>");
  }
  lines.push("</table>");
  return lines.join("\n");
};

/** Parse in an inert DOM; no imported HTML is inserted into the application. */
/**
 * Pass the note's resources to also replace references to attachments missing
 * from the export with a visible placeholder (omit them to keep every link).
 */
export const convertImportHtml = (enml: string, resources?: readonly ImportResource[]) => {
  const converter = new TurndownService({ headingStyle: "atx", bulletListMarker: "-", codeBlockStyle: "fenced", emDelimiter: "*" });
  converter.use([tables, taskListItems]);
  // Rich tables (lists or several lines in a cell, merged cells, column
  // widths) keep their structure in EdgeEver's HTML-table Markdown form.
  converter.addRule("evernote-rich-table", {
    filter: node => node.nodeName === "TABLE" && isRichImportTable(node as Element),
    replacement: (_, node) => `\n\n${richImportTableMarkdown(node as Element, html => converter.turndown(html))}\n\n`,
  });
  converter.addRule("underline", {
    filter: node => node.nodeName === "U" || (node.nodeName === "SPAN" && /text-decoration(?:-line)?\s*:[^;]*underline/i.test(node.getAttribute("style") ?? "")),
    replacement: content => content.trim() ? `++${content}++` : content,
  });
  converter.addRule("strikethrough", {
    filter: node => ["S", "DEL", "STRIKE"].includes(node.nodeName) || (node.nodeName === "SPAN" && /text-decoration(?:-line)?\s*:[^;]*line-through/i.test(node.getAttribute("style") ?? "")),
    replacement: content => content.trim() ? `~~${content}~~` : content,
  });
  // Links to other Evernote notes cannot be followed after import; keep the text.
  converter.addRule("evernote-note-link", {
    filter: node => node.nodeName === "A" && /^\s*evernote:/i.test(node.getAttribute("href") ?? ""),
    replacement: content => content,
  });
  converter.remove(["script", "style", "iframe", "object", "embed"]);
  converter.addRule("evernote-media", {
    filter: node => (node.nodeName === "IMG" && node.getAttribute("src")?.startsWith("evernote-resource:"))
      || (node.nodeName === "A" && node.getAttribute("href")?.startsWith("evernote-resource:")) || false,
    replacement: (_, node) => node.nodeName === "IMG"
      ? resourceNodeToMarkdown({ type: "image", url: node.getAttribute("src")!, alt: node.getAttribute("alt") ?? "" })
      : resourceLinkToMarkdown(node.textContent ?? "", node.getAttribute("href")!),
  });
  // Evernote highlighter: `<span style="--en-highlight:yellow;background-color:…">`.
  converter.addRule("evernote-highlight", {
    filter: node => node.nodeName === "SPAN" && Boolean(evernoteHighlightColor(node)),
    replacement: (content, node) => {
      if (!content.trim()) return content;
      const color = evernoteHighlightColor(node);
      return !color || color === DEFAULT_HIGHLIGHT_COLOR || color.includes("\"")
        ? `==${content}==`
        : `<mark data-color="${color}">${content}</mark>`;
    },
  });
    converter.addRule("evernote-todo", { filter: "en-todo" as never, replacement: (_, node) => node.getAttribute("checked") === "true" ? "- [x] " : "- [ ] " });
  converter.addRule("evernote-crypt", { filter: "en-crypt" as never, replacement: (_, node) => `\n\n[Encrypted Evernote content]\n\n\`\`\`text\n${node.textContent?.replaceAll("```", "` ` `") ?? ""}\n\`\`\`\n\n` });
  converter.addRule("unsafe-links", { filter: node => node.nodeName === "A" && /^\s*(?:javascript|vbscript|file):/i.test(node.getAttribute("href") ?? ""), replacement: content => content });
  const source = enml.replace(/<\?xml[\s\S]*?\?>/gi, "").replace(/<!DOCTYPE[\s\S]*?>/gi, "")
    .replace(/<en-todo([^>]*?)(?:\/>|>\s*<\/en-todo>)/gi, "<en-todo$1>_</en-todo>")
    .replace(/<en-media([^>]*?)(?:\/>|>\s*<\/en-media>)/gi, "<en-media$1>_</en-media>");
  return converter.turndown(prepareEnml(source, resources));
};
