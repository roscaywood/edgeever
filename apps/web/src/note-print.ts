import { Previewer } from "pagedjs";
import hljs from "highlight.js/lib/common";
import { MERMAID_THEME_PALETTES } from "@/components/ThemeProvider";
import { renderThemedMermaidSvg } from "@/lib/mermaid-renderer";
import {
  NOTE_PRINT_MESSAGE,
  NOTE_PRINT_READY_MESSAGE,
  type NotePrintPayload,
} from "@/lib/note-print";
import type { MermaidThemeName } from "@/components/ThemeProvider";
import { getMessageTargetOrigin } from "@/lib/app-page-path";
import { withEnvironmentTitlePrefix } from "@/lib/environment-title";
import { notePrintAppearanceCss } from "@/lib/note-print-appearance";
import { installEditorBodyFontFaces } from "@/lib/editor-body-font-faces";
import { downloadNotePrintPdf } from "@/lib/note-print-pdf";
import katexStyles from "katex/dist/katex.min.css?inline";
import githubHighlightStyles from "highlight.js/styles/github.css?inline";
import printStyles from "@/styles/note-print.css?inline";
import "@fontsource-variable/noto-sans-sc/wght.css";
import "@/styles/note-print-screen.css";

const PRINT_FONT_FAMILY = '-apple-system, BlinkMacSystemFont, "Segoe UI", "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", "Noto Sans SC", "Noto Sans SC Variable", sans-serif';
let printTitle = "EdgeEver";
let printPreparingLabel = "";
let printReadyLabel = "";
const toolbar = document.getElementById("print-toolbar");
const status = document.getElementById("print-status");
const hint = document.getElementById("print-hint");
const closeButton = document.getElementById("print-close") as HTMLButtonElement | null;
const printButton = document.getElementById("print-action") as HTMLButtonElement | null;
const printDirectButton = document.getElementById("print-direct") as HTMLButtonElement | null;
const includeTitleInput = document.getElementById("print-include-title") as HTMLInputElement | null;
const includeTitleLabel = document.getElementById("print-include-title-label");
const includeDetailsInput = document.getElementById("print-include-details") as HTMLInputElement | null;
const includeDetailsLabel = document.getElementById("print-include-details-label");
const pageNumbersInput = document.getElementById("print-page-numbers") as HTMLInputElement | null;
const pageNumbersLabel = document.getElementById("print-page-numbers-label");
const orientationSelect = document.getElementById("print-orientation") as HTMLSelectElement | null;
const scaleSelect = document.getElementById("print-scale") as HTMLSelectElement | null;
const ORIENTATION_STORAGE_KEY = "edgeever:note-print:orientation";
const SCALE_STORAGE_KEY = "edgeever:note-print:scale";
const marginsSelect = document.getElementById("print-margins") as HTMLSelectElement | null;
const MARGINS_STORAGE_KEY = "edgeever:note-print:margins";
/** Scales tried, largest first, when "Fit to 1 page" is selected. */
const FIT_SCALES = [1, 0.9, 0.8, 0.7, 0.6, 0.5, 0.45, 0.4];
const INCLUDE_TITLE_STORAGE_KEY = "edgeever:note-print:include-title";
const INCLUDE_DETAILS_STORAGE_KEY = "edgeever:note-print:include-details";
const PAGE_NUMBERS_STORAGE_KEY = "edgeever:note-print:page-numbers";
let currentPayload: NotePrintPayload | null = null;
let rendering = false;

const readToggle = (key: string, fallback: boolean) => {
  try {
    const value = window.localStorage.getItem(key);
    return value === null ? fallback : value === "1";
  } catch {
    return fallback;
  }
};

const writeToggle = (key: string, value: boolean) => {
  try {
    window.localStorage.setItem(key, value ? "1" : "0");
  } catch {
    // Storage can be unavailable; the toggle still works for this window.
  }
};

if (includeTitleInput) {
  includeTitleInput.checked = readToggle(INCLUDE_TITLE_STORAGE_KEY, true);
}
if (includeDetailsInput) {
  includeDetailsInput.checked = readToggle(INCLUDE_DETAILS_STORAGE_KEY, false);
}
if (pageNumbersInput) {
  pageNumbersInput.checked = readToggle(PAGE_NUMBERS_STORAGE_KEY, true);
}

const readChoice = (key: string) => {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
};

const writeChoice = (key: string, value: string) => {
  try {
    window.localStorage.setItem(key, value);
  } catch {
    // Storage can be unavailable; the choice still applies to this window.
  }
};

const restoreSelect = (select: HTMLSelectElement | null, key: string) => {
  const stored = readChoice(key);
  if (select && stored && Array.from(select.options).some((option) => option.value === stored)) {
    select.value = stored;
  }
};
restoreSelect(orientationSelect, ORIENTATION_STORAGE_KEY);
restoreSelect(scaleSelect, SCALE_STORAGE_KEY);
restoreSelect(marginsSelect, MARGINS_STORAGE_KEY);

/** Overrides the footer counter from note-print.css when page numbers are off. */
const NO_PAGE_NUMBERS_CSS = "@page { @bottom-center { content: none; } }";

const setActionsDisabled = (disabled: boolean) => {
  if (printButton) printButton.disabled = disabled;
  if (printDirectButton) printDirectButton.disabled = disabled;
  if (includeTitleInput) includeTitleInput.disabled = disabled;
  if (includeDetailsInput) includeDetailsInput.disabled = disabled;
  if (pageNumbersInput) pageNumbersInput.disabled = disabled;
  if (orientationSelect) orientationSelect.disabled = disabled;
  if (scaleSelect) scaleSelect.disabled = disabled;
  if (marginsSelect) marginsSelect.disabled = disabled;
};
const preview = document.getElementById("print-preview");
const token = new URLSearchParams(window.location.search).get("token");

const setText = (element: HTMLElement | null, value: string) => {
  if (element) {
    element.textContent = value;
  }
};

const renderMermaidBlocks = async (root: HTMLElement, theme: MermaidThemeName, font: string) => {
  const blocks = Array.from(root.querySelectorAll<HTMLElement>("pre > code.language-mermaid"));
  const palette = MERMAID_THEME_PALETTES[theme] ?? MERMAID_THEME_PALETTES["zinc-light"];
  await Promise.all(blocks.map(async (code) => {
    const source = code.textContent?.trim();
    const container = code.closest("pre");
    if (!source || !container) {
      return;
    }

    try {
      const svg = await renderThemedMermaidSvg(source, {
        palette,
        font,
        padding: 24,
      });
      const figure = document.createElement("figure");
      figure.className = "edgeever-print-mermaid";
      figure.innerHTML = svg;
      container.replaceWith(figure);
    } catch {
      // Keep invalid Mermaid source readable in the exported document.
    }
  }));
};

const highlightCodeBlocks = (root: HTMLElement) => {
  root.querySelectorAll<HTMLElement>("pre > code:not(.language-mermaid)").forEach((code) => {
    hljs.highlightElement(code);
  });
};

const waitForImages = async (root: HTMLElement) => {
  const images = Array.from(root.querySelectorAll<HTMLImageElement>("img"));
  await Promise.all(images.map(async (image) => {
    if (image.complete && image.naturalWidth > 0) {
      return;
    }
    try {
      await image.decode();
    } catch {
      // A failed external image should not prevent the rest of the note printing.
    }
  }));
};

const waitForPrintFonts = async (text: string, fontId: NotePrintPayload["appearance"]["fontId"]) => {
  installEditorBodyFontFaces();
  if (fontId) {
    const { loadBodyFont } = await import("@edgeever/shared/font-loader");
    await loadBodyFont(fontId, text);
  }
  await document.fonts.ready;
};

const buildSource = (payload: NotePrintPayload, includeTitle: boolean, includeDetails: boolean) => {
  const article = document.createElement("article");
  article.className = "edgeever-print-document edgeever-editor";
  article.dataset.notePalette = payload.appearance.palette;
  article.lang = payload.language;

  if (includeTitle) {
    const title = document.createElement("h1");
    title.className = "edgeever-print-title";
    title.textContent = payload.title;
    article.appendChild(title);
  }

  if (includeDetails) {
    const metadata = document.createElement("div");
    metadata.className = "edgeever-print-meta";
    const metadataParts = [payload.notebook, payload.updatedAt, ...payload.tags.map((tag) => `#${tag}`)].filter(Boolean);
    metadata.textContent = metadataParts.join(" · ");
    if (metadataParts.length > 0) {
      article.appendChild(metadata);
    }
  }

  const content = document.createElement("div");
  content.className = "edgeever-print-content ProseMirror";
  content.innerHTML = payload.html;
  normalizePrintTables(content);
  article.appendChild(content);
  return article;
};

const parsePx = (value: string | null | undefined) => {
  const match = /^\s*([\d.]+)px\s*$/.exec(value ?? "");
  return match ? Number.parseFloat(match[1]) : null;
};

/**
 * Editor tables carry fixed pixel widths (colgroup + table min-width). On paper that
 * pushes right-hand columns past the page edge, where they get cut off. Convert the
 * pixel widths to percentages so every column fits the page width.
 */
const normalizePrintTables = (root: HTMLElement) => {
  // The editor's .tableWrapper is only a scroll frame. paged.js cannot measure rows
  // inside it (display: contents has no box), so the last rows were placed past the
  // page bottom and clipped. Unwrap it so rows break onto the next page instead.
  root.querySelectorAll<HTMLElement>(".tableWrapper").forEach((wrapper) => {
    wrapper.replaceWith(...Array.from(wrapper.childNodes));
  });
  root.querySelectorAll<HTMLTableElement>("table").forEach((table) => {
    table.style.removeProperty("width");
    table.style.removeProperty("min-width");
    const cols = Array.from(table.querySelectorAll<HTMLTableColElement>(":scope > colgroup > col"));
    if (cols.length === 0) return;
    const widths = cols.map((col) => parsePx(col.style.width) ?? parsePx(col.getAttribute("width")));
    const known = widths.filter((width): width is number => width !== null);
    const fallback = known.length > 0 ? known.reduce((sum, width) => sum + width, 0) / known.length : 1;
    const resolved = widths.map((width) => width ?? fallback);
    const total = resolved.reduce((sum, width) => sum + width, 0);
    cols.forEach((col, index) => {
      col.removeAttribute("width");
      col.style.removeProperty("min-width");
      col.style.width = `${((resolved[index] / total) * 100).toFixed(3)}%`;
    });
  });
};

/** paged.js can leave an empty trailing page (e.g. after a final break). Drop it. */
const removeEmptyTrailingPages = (root: HTMLElement) => {
  const pages = Array.from(root.querySelectorAll<HTMLElement>(".pagedjs_page"));
  for (let index = pages.length - 1; index > 0; index -= 1) {
    const content = pages[index].querySelector<HTMLElement>(".pagedjs_page_content");
    const hasText = (content?.textContent ?? "").trim().length > 0;
    const hasMedia = !!content?.querySelector("img, svg, video, canvas, table, hr, iframe");
    if (hasText || hasMedia) break;
    pages[index].remove();
  }
};

const pxValue = (value: string | undefined, fallback: number) => {
  const parsed = Number.parseFloat(value ?? "");
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
};

/**
 * Print-only CSS for paper orientation and content scale. paged.js ignores CSS `zoom`,
 * so scale the font-size variables the print styles are built on instead.
 */
const layoutCss = (landscape: boolean, scale: number, appearance: NotePrintPayload["appearance"], marginInches: number) => {
  const rules: string[] = [`@page { margin: ${marginInches}in; }`];
  if (landscape) rules.push("@page { size: A4 landscape; }");
  if (scale !== 1) {
    const body = pxValue(appearance.cssVariables["--editor-body-font-size"], 16) * scale;
    const code = pxValue(appearance.cssVariables["--editor-code-font-size"], 14) * scale;
    rules.push(
      `:root { --editor-body-font-size: ${body.toFixed(2)}px; --editor-code-font-size: ${code.toFixed(2)}px; }`,
      `.edgeever-print-content th, .edgeever-print-content td { padding: ${(0.48 * scale).toFixed(3)}rem ${(0.8 * scale).toFixed(3)}rem; }`,
      `.edgeever-print-content ul, .edgeever-print-content ol { margin-bottom: ${scale}rem; padding-left: ${(1.5 * scale).toFixed(3)}rem; }`,
      `.edgeever-print-content li { margin: ${(0.25 * scale).toFixed(3)}rem 0; }`,
    );
  }
  return rules.join("\n");
};

// paged.js adds <style> tags to <head> on every run. Drop the previous run's tags so
// an old orientation/scale cannot leak into the next layout.
let headSnapshot: Set<Node> | null = null;
const resetPagedStyles = () => {
  if (!headSnapshot) {
    headSnapshot = new Set(Array.from(document.head.childNodes));
    return;
  }
  Array.from(document.head.childNodes).forEach((node) => {
    if (!headSnapshot?.has(node) && node.nodeName === "STYLE") node.remove();
  });
};

const renderPages = async (root: HTMLElement, source: HTMLElement, css: string) => {
  resetPagedStyles();
  root.innerHTML = "";
  const previewer = new Previewer();
  await previewer.preview(
    source.cloneNode(true) as HTMLElement,
    [{ [window.location.href]: css }],
    root,
  );
  await document.fonts.ready;
  removeEmptyTrailingPages(root);
};

const renderPreview = async (payload: NotePrintPayload) => {
  currentPayload = payload;
  printTitle = payload.title;
  printPreparingLabel = payload.labels.preparing;
  printReadyLabel = payload.labels.ready;
  document.documentElement.lang = payload.language;
  document.title = withEnvironmentTitlePrefix(`${payload.title} · EdgeEver`, {
    development: import.meta.env.DEV,
    profile: __EDGEEVER_DEVELOPMENT_PROFILE__,
  });
  setText(status, payload.labels.preparing);
  setText(hint, "");
  setText(closeButton, payload.labels.close);
  setText(printButton, payload.labels.print);
  setText(printDirectButton, payload.labels.printDirect ?? "Print");
  setText(includeTitleLabel, payload.labels.includeTitle ?? "Title");
  setText(includeDetailsLabel, payload.labels.includeDetails ?? "Details");
  setText(pageNumbersLabel, payload.labels.pageNumbers ?? "Page numbers");
  setText(document.getElementById("print-orientation-label"), payload.labels.orientation ?? "Orientation");
  setText(document.getElementById("print-orientation-portrait"), payload.labels.portrait ?? "Portrait");
  setText(document.getElementById("print-orientation-landscape"), payload.labels.landscape ?? "Landscape");
  setText(document.getElementById("print-scale-label"), payload.labels.scale ?? "Scale");
  setText(document.getElementById("print-scale-fit"), payload.labels.fitOnePage ?? "Fit to 1 page");
  setText(document.getElementById("print-margins-label"), payload.labels.margins ?? "Margins");
  const showPageNumbers = pageNumbersInput?.checked ?? true;
  document.documentElement.dataset.pageNumbers = showPageNumbers ? "on" : "off";
  setActionsDisabled(true);

  const source = buildSource(payload, includeTitleInput?.checked ?? false, includeDetailsInput?.checked ?? false);
  const printFont = payload.appearance.fontFamily ?? PRINT_FONT_FAMILY;
  await renderMermaidBlocks(source, payload.appearance.mermaidTheme, printFont);
  highlightCodeBlocks(source);
  await Promise.all([
    waitForPrintFonts(source.textContent ?? "", payload.appearance.fontId),
    waitForImages(source),
  ]);

  if (!preview) {
    throw new Error("Print preview root not found");
  }

  const baseCss = `${katexStyles}\n${githubHighlightStyles}\n${printStyles}\n${notePrintAppearanceCss(payload.appearance)}${showPageNumbers ? "" : `\n${NO_PAGE_NUMBERS_CSS}`}`;
  const landscape = orientationSelect?.value === "landscape";
  document.documentElement.dataset.printOrientation = landscape ? "landscape" : "portrait";
  const scaleChoice = scaleSelect?.value ?? "1";
  const scales = scaleChoice === "fit" ? FIT_SCALES : [Number.parseFloat(scaleChoice) || 1];
  const marginInches = Number.parseFloat(marginsSelect?.value ?? "0.5") || 0.5;

  for (const scale of scales) {
    await renderPages(preview, source, `${baseCss}\n${layoutCss(landscape, scale, payload.appearance, marginInches)}`);
    if (scaleChoice !== "fit" || preview.querySelectorAll(".pagedjs_page").length <= 1) break;
  }

  toolbar?.classList.add("is-ready");
  setText(status, payload.labels.ready);
  setText(hint, payload.labels.hint);
  setActionsDisabled(false);
};

closeButton?.addEventListener("click", () => window.close());
printDirectButton?.addEventListener("click", () => {
  if (printDirectButton.disabled) return;
  window.print();
});
// Cmd/Ctrl+P in the preview prints the paginated preview (toolbar is hidden in print CSS).
window.addEventListener("keydown", (event) => {
  if (event.key.toLowerCase() !== "p" || !(event.metaKey || event.ctrlKey) || event.altKey || event.shiftKey) return;
  event.preventDefault();
  if (!printDirectButton || printDirectButton.disabled) return;
  window.print();
});
const rerenderPreview = () => {
  if (!currentPayload || rendering) return;
  rendering = true;
  const payload = currentPayload;
  void renderPreview(payload).catch((error) => {
    console.error("Failed to rebuild note print preview", error);
    setText(status, payload.labels.error);
    // Let the user try another option instead of leaving every control locked.
    setActionsDisabled(false);
  }).finally(() => {
    rendering = false;
  });
};
includeTitleInput?.addEventListener("change", () => {
  writeToggle(INCLUDE_TITLE_STORAGE_KEY, includeTitleInput.checked);
  rerenderPreview();
});
includeDetailsInput?.addEventListener("change", () => {
  writeToggle(INCLUDE_DETAILS_STORAGE_KEY, includeDetailsInput.checked);
  rerenderPreview();
});
pageNumbersInput?.addEventListener("change", () => {
  writeToggle(PAGE_NUMBERS_STORAGE_KEY, pageNumbersInput.checked);
  rerenderPreview();
});
orientationSelect?.addEventListener("change", () => {
  writeChoice(ORIENTATION_STORAGE_KEY, orientationSelect.value);
  rerenderPreview();
});
scaleSelect?.addEventListener("change", () => {
  writeChoice(SCALE_STORAGE_KEY, scaleSelect.value);
  rerenderPreview();
});
marginsSelect?.addEventListener("change", () => {
  writeChoice(MARGINS_STORAGE_KEY, marginsSelect.value);
  rerenderPreview();
});
printButton?.addEventListener("click", () => {
  if (!preview || !printButton || printButton.disabled || rendering) return;
  // Lock every option while the PDF is captured, so the preview can't be
  // rebuilt (e.g. a new orientation) halfway through the save.
  setActionsDisabled(true);
  setText(status, printPreparingLabel);
  void downloadNotePrintPdf(preview, printTitle, "EdgeEver").then(() => {
    setText(status, printReadyLabel);
  }).catch((error) => {
    console.error("Failed to save note PDF", error);
    setText(status, printReadyLabel);
    window.print();
  }).finally(() => {
    setActionsDisabled(false);
  });
});

window.addEventListener("message", (event: MessageEvent<NotePrintPayload>) => {
  if (
    event.origin !== window.location.origin ||
    event.source !== window.opener ||
    event.data?.type !== NOTE_PRINT_MESSAGE ||
    event.data.token !== token
  ) {
    return;
  }

  void renderPreview(event.data).catch((error) => {
    console.error("Failed to build note print preview", error);
    setText(status, event.data.labels.error);
    setText(hint, "");
    setText(closeButton, event.data.labels.close);
  });
}, { once: true });

if (window.opener && token) {
  window.opener.postMessage(
    { type: NOTE_PRINT_READY_MESSAGE, token },
    getMessageTargetOrigin(window.location.origin)
  );
} else {
  setText(status, "EdgeEver");
}
