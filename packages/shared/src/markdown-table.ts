import { Extension, type JSONContent, type MarkdownRendererHelpers, type MarkdownToken } from "@tiptap/core";
import { TableKit } from "@tiptap/extension-table";

// GFM cells use <br> for line breaks, including our own table serializer.
// Recognize only this attribute-free token inside cells; arbitrary HTML and
// literal tags inside text/code keep the normal Markdown safety boundary.
const cellTokens = (tokens: MarkdownToken[]): MarkdownToken[] => tokens.map((token) =>
  token.type === "html" && /^<br\s*\/?>$/i.test(token.raw || "")
    ? { type: "br", raw: token.raw }
    : token.tokens ? { ...token, tokens: cellTokens(token.tokens) } : token,
);

/*
 * Rich tables in Markdown.
 *
 * GFM tables hold one line of inline text per cell. Tables whose cells contain
 * lists, several paragraphs or other blocks, merged cells or column widths are
 * written as an HTML table whose cells hold Markdown (separated by blank lines):
 *
 *   <table>
 *   <tr>
 *   <th data-colwidth="120">
 *
 *   - item
 *
 *   </th>
 *   </tr>
 *   </table>
 *
 * The tokenizer below reads that form without a DOM, so Worker-side codecs and
 * imports keep the full structure. Plain tables still use GFM.
 */
const HTML_TABLE_TOKEN = "edgeeverHtmlTable";

type HtmlTableCellToken = {
  header: boolean;
  colspan: number;
  rowspan: number;
  colwidth: number[] | null;
  tokens: MarkdownToken[];
};

const attribute = (attrs: string, name: string) =>
  new RegExp(`\\b${name}\\s*=\\s*"([^"]*)"`, "i").exec(attrs)?.[1]
  ?? new RegExp(`\\b${name}\\s*=\\s*'([^']*)'`, "i").exec(attrs)?.[1]
  ?? new RegExp(`\\b${name}\\s*=\\s*([^\\s"'>]+)`, "i").exec(attrs)?.[1];

const positiveInt = (value: string | undefined) => {
  const parsed = Number.parseInt(value ?? "", 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 1;
};

export const parseColwidthAttribute = (value: string | undefined): number[] | null => {
  if (!value) return null;
  const widths = value.split(",").map((part) => Number.parseInt(part.trim(), 10));
  return widths.length && widths.every((width) => Number.isFinite(width) && width > 0) ? widths : null;
};

const TAG = /<\/?(table|tr|th|td|thead|tbody|tfoot)\b([^>]*)>/gi;
const CODE_SPANS = /```[\s\S]*?```|~~~[\s\S]*?~~~|`[^`\n]*`/g;

/** Blank out code (fences and inline) so table tags inside it are not structure. */
const maskCode = (src: string) => src.replace(CODE_SPANS, (code) => code.replace(/[^\n]/g, " "));

const TABLE_TAG_TEXT = /<(\/?(?:table|tr|th|td|thead|tbody|tfoot)\b)/gi;

/**
 * Escape table tags that appear as text (outside code) in a cell body, so they
 * cannot be mistaken for the table's own structure. Markdown decodes `&lt;`.
 */
export const escapeTableTagsOutsideCode = (body: string) => {
  let result = "";
  let last = 0;
  for (const match of body.matchAll(CODE_SPANS)) {
    result += body.slice(last, match.index).replace(TABLE_TAG_TEXT, "&lt;$1") + match[0];
    last = (match.index ?? 0) + match[0].length;
  }
  return result + body.slice(last).replace(TABLE_TAG_TEXT, "&lt;$1");
};

/** Length of a balanced `<table>…</table>` at the start of `src`, or 0. */
const balancedTableLength = (src: string) => {
  const pattern = /<\/?table\b[^>]*>/gi;
  const masked = maskCode(src);
  let depth = 0;
  for (let match = pattern.exec(masked); match; match = pattern.exec(masked)) {
    depth += match[0][1] === "/" ? -1 : 1;
    if (depth === 0) return match.index + match[0].length;
  }
  return 0;
};

/** Split a table's inner HTML into rows and cells, ignoring nested tables. */
export const splitHtmlTableCells = (inner: string) => {
  const rows: Array<Array<{ header: boolean; attrs: string; inner: string }>> = [];
  let row: Array<{ header: boolean; attrs: string; inner: string }> | null = null;
  let cell: { header: boolean; attrs: string; start: number } | null = null;
  let nested = 0;
  const masked = maskCode(inner);
  TAG.lastIndex = 0;
  for (let match = TAG.exec(masked); match; match = TAG.exec(masked)) {
    const closing = match[0][1] === "/";
    const name = match[1].toLowerCase();
    if (name === "table") {
      nested += closing ? -1 : 1;
      continue;
    }
    if (nested > 0) continue;
    if (name === "tr") {
      if (!closing) row = [];
      else if (row) {
        rows.push(row);
        row = null;
      }
    } else if (name === "th" || name === "td") {
      if (!closing) {
        if (!row) row = [];
        cell = { header: name === "th", attrs: match[2], start: match.index + match[0].length };
      } else if (cell && row) {
        row.push({ header: cell.header, attrs: cell.attrs, inner: inner.slice(cell.start, match.index) });
        cell = null;
      }
    }
  }
  if (row?.length) rows.push(row);
  return rows;
};

const isComplexCell = (cell: JSONContent) => {
  const attrs = cell.attrs ?? {};
  if ((attrs.colspan ?? 1) > 1 || (attrs.rowspan ?? 1) > 1) return true;
  if (Array.isArray(attrs.colwidth) && attrs.colwidth.some((width: unknown) => typeof width === "number" && width > 0)) return true;
  const content = cell.content ?? [];
  return content.length > 1 || content.some((child) => child.type !== "paragraph");
};

/** True when a table cannot be written as GFM without losing structure. */
export const isRichMarkdownTable = (table: JSONContent) =>
  (table.content ?? []).some((row) => (row.content ?? []).some(isComplexCell));

const escapeAttribute = (value: string) => value.replace(/&/g, "&amp;").replace(/"/g, "&quot;");

export const renderRichMarkdownTable = (table: JSONContent, h: MarkdownRendererHelpers) => {
  const lines = ["<table>"];
  for (const row of table.content ?? []) {
    lines.push("<tr>");
    for (const cell of row.content ?? []) {
      const tag = cell.type === "tableHeader" ? "th" : "td";
      const attrs = cell.attrs ?? {};
      const parts: string[] = [];
      if ((attrs.colspan ?? 1) > 1) parts.push(`colspan="${attrs.colspan}"`);
      if ((attrs.rowspan ?? 1) > 1) parts.push(`rowspan="${attrs.rowspan}"`);
      if (Array.isArray(attrs.colwidth) && attrs.colwidth.length) {
        parts.push(`data-colwidth="${escapeAttribute(attrs.colwidth.map((width: number | null) => width ?? 0).join(","))}"`);
      }
      const body = escapeTableTagsOutsideCode(h.renderChildren(cell.content ?? [], "\n\n").trim());
      lines.push(`<${tag}${parts.length ? ` ${parts.join(" ")}` : ""}>`, "", body, "", `</${tag}>`);
    }
    lines.push("</tr>");
  }
  lines.push("</table>");
  return lines.join("\n");
};

export const EdgeEverHtmlTableMarkdown = Extension.create({
  name: HTML_TABLE_TOKEN,

  markdownTokenizer: {
    name: HTML_TABLE_TOKEN,
    level: "block",
    // Only at the start of a line, and only where a complete table follows,
    // so prose or code that merely mentions "<table" is never split.
    start: (src: string) => {
      const pattern = /^<table\b/gim;
      for (let match = pattern.exec(src); match; match = pattern.exec(src)) {
        if (balancedTableLength(src.slice(match.index))) return match.index;
      }
      return -1;
    },
    tokenize(src, _tokens, helpers) {
      if (!/^<table\b/i.test(src)) return undefined;
      const length = balancedTableLength(src);
      if (!length) return undefined;
      const raw = src.slice(0, length);
      const inner = raw.replace(/^<table\b[^>]*>/i, "").replace(/<\/table>$/i, "");
      const rows = splitHtmlTableCells(inner).map((cells) => cells.map((cell): HtmlTableCellToken => ({
        header: cell.header,
        colspan: positiveInt(attribute(cell.attrs, "colspan")),
        rowspan: positiveInt(attribute(cell.attrs, "rowspan")),
        colwidth: parseColwidthAttribute(attribute(cell.attrs, "data-colwidth")),
        tokens: helpers.blockTokens(cell.inner.trim()),
      })));
      if (!rows.length) return undefined;
      // Consume one trailing newline so the next block starts cleanly.
      const trailing = src.slice(length).startsWith("\n") ? "\n" : "";
      return { type: HTML_TABLE_TOKEN, raw: raw + trailing, rows };
    },
  },

  parseMarkdown(token, helpers) {
    const rows = (token as unknown as { rows: HtmlTableCellToken[][] }).rows ?? [];
    return helpers.createNode("table", undefined, rows.map((cells) => helpers.createNode(
      "tableRow",
      {},
      cells.map((cell) => {
        const content = helpers.parseChildren(cell.tokens);
        return helpers.createNode(
          cell.header ? "tableHeader" : "tableCell",
          {
            ...(cell.colspan > 1 ? { colspan: cell.colspan } : {}),
            ...(cell.rowspan > 1 ? { rowspan: cell.rowspan } : {}),
            ...(cell.colwidth ? { colwidth: cell.colwidth } : {}),
          },
          content.length ? content : [{ type: "paragraph" }],
        );
      }),
    )));
  },
});

export const EdgeEverTableKit = TableKit.extend({
  addExtensions() {
    const extensions = (this.parent?.() ?? []).map((extension) => {
      if (extension.name !== "table") return extension;
      const parseMarkdown = extension.config.parseMarkdown!;
      const renderMarkdown = extension.config.renderMarkdown!;
      return extension.extend({
        parseMarkdown(token, helpers) {
          const cell = (value: { tokens: MarkdownToken[] }) => ({ ...value, tokens: cellTokens(value.tokens) });
          return parseMarkdown.call(this, {
            ...token,
            header: token.header?.map(cell),
            rows: token.rows?.map((row: Array<{ tokens: MarkdownToken[] }>) => row.map(cell)),
          }, helpers);
        },
        renderMarkdown(node, helpers, context) {
          return isRichMarkdownTable(node)
            ? renderRichMarkdownTable(node, helpers)
            : renderMarkdown.call(this, node, helpers, context);
        },
      });
    });
    return [...extensions, EdgeEverHtmlTableMarkdown];
  },
});
