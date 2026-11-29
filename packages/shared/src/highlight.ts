import { getStyleProperty } from "@tiptap/core";
import Highlight from "@tiptap/extension-highlight";

/**
 * Text highlight with Evernote-style preset colors.
 *
 * The mark stores a preset name (`yellow`, `green`, …) rather than a hex value,
 * so the rendered tone can follow the light/dark theme via CSS. Colors that are
 * not presets (pasted HTML) are kept as-is and rendered inline.
 *
 * Markdown: the default (yellow) highlight is `==text==`; other colors use
 * `<mark data-color="green">text</mark>`. Both are read back without a DOM, so
 * Worker-side Markdown codecs keep the color too.
 */
export const HIGHLIGHT_COLORS = ["yellow", "green", "blue", "pink", "purple", "orange"] as const;
export type HighlightColor = (typeof HIGHLIGHT_COLORS)[number];
export const DEFAULT_HIGHLIGHT_COLOR: HighlightColor = "yellow";

const PRESETS = new Set<string>(HIGHLIGHT_COLORS);
const ALIASES: Record<string, HighlightColor> = { red: "pink", magenta: "pink", violet: "purple", cyan: "blue" };
const SAFE_CUSTOM_COLOR = /^(?:#[0-9a-f]{3,8}|rgba?\([\d\s.,%]+\)|hsla?\([\d\s.,%deg]+\))$/i;

export const isHighlightPreset = (value: unknown): value is HighlightColor =>
  typeof value === "string" && PRESETS.has(value);

/** Map stored, pasted or Evernote (`--en-highlight`) color names to a preset when possible. */
export const normalizeHighlightColor = (value: unknown): string | null => {
  if (typeof value !== "string") return null;
  const trimmed = value.trim().toLowerCase();
  if (!trimmed) return null;
  if (PRESETS.has(trimmed)) return trimmed;
  if (ALIASES[trimmed]) return ALIASES[trimmed];
  return SAFE_CUSTOM_COLOR.test(trimmed) ? trimmed : null;
};

const escapeAttribute = (value: string) => value.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");

const MARK_HTML_PATTERN = /^<mark(?:\s+data-color="([^"<>]*)")?\s*>([\s\S]*?)<\/mark>/i;
const MARK_EQUALS_PATTERN = /^(==)([^=]+)(==)/;

export const EdgeEverHighlight = Highlight.extend({
  addOptions() {
    return { HTMLAttributes: {}, ...this.parent?.(), multicolor: true };
  },

  addAttributes() {
    return {
      color: {
        default: null,
        parseHTML: (element: HTMLElement) =>
          normalizeHighlightColor(element.getAttribute("data-color"))
          ?? normalizeHighlightColor(getStyleProperty(element, "--en-highlight"))
          ?? normalizeHighlightColor(getStyleProperty(element, "background-color")),
        renderHTML: (attributes: { color?: unknown }) => {
          const color = normalizeHighlightColor(attributes.color);
          if (!color) return { "data-color": DEFAULT_HIGHLIGHT_COLOR };
          // Presets are styled by theme-aware CSS; custom colors render inline.
          return isHighlightPreset(color)
            ? { "data-color": color }
            : { "data-color": color, style: `background-color: ${color}; color: inherit` };
        },
      },
    };
  },

  parseHTML() {
    return [
      { tag: "mark" },
      // Evernote ENML marks highlights on spans with `--en-highlight`.
      {
        tag: "span",
        getAttrs: (element: HTMLElement) =>
          normalizeHighlightColor(getStyleProperty(element, "--en-highlight")) ? null : false,
      },
    ];
  },

  // No keyboard shortcut: the stock Mod-Shift-H binding is intentionally not added.
  addKeyboardShortcuts() {
    return {};
  },

  renderMarkdown: (node, helpers) => {
    const content = helpers.renderChildren(node);
    const color = normalizeHighlightColor((node as { attrs?: { color?: unknown } }).attrs?.color);
    return !color || color === DEFAULT_HIGHLIGHT_COLOR
      ? `==${content}==`
      : `<mark data-color="${escapeAttribute(color)}">${content}</mark>`;
  },

  parseMarkdown: (token, helpers) => {
    const color = normalizeHighlightColor((token as { color?: unknown }).color);
    return helpers.applyMark(
      "highlight",
      helpers.parseInline(token.tokens || []),
      color && color !== DEFAULT_HIGHLIGHT_COLOR ? { color } : undefined,
    );
  },

  markdownTokenizer: {
    name: "highlight",
    level: "inline",
    start: (src: string) => {
      const candidates = [src.indexOf("=="), src.search(/<mark\b/i)].filter((index) => index >= 0);
      return candidates.length ? Math.min(...candidates) : -1;
    },
    tokenize(src, _tokens, helpers) {
      const html = MARK_HTML_PATTERN.exec(src);
      if (html) {
        return {
          type: "highlight",
          raw: html[0],
          text: html[2],
          color: html[1] ?? null,
          tokens: helpers.inlineTokens(html[2]),
        };
      }
      const equals = MARK_EQUALS_PATTERN.exec(src);
      if (!equals) return undefined;
      const inner = equals[2].trim();
      return { type: "highlight", raw: equals[0], text: inner, color: null, tokens: helpers.inlineTokens(inner) };
    },
  },
});
