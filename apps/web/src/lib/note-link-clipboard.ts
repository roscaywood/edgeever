import { createMemoLinkHref } from "@edgeever/shared";
import { copyHtmlToClipboard, copyTextToClipboard } from "@/lib/clipboard";

const escapeHtml = (value: string) =>
  value.replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;", "'": "&#39;" })[char] ?? char);

const escapeMarkdownLabel = (value: string) => value.replace(/([\\[\]])/g, "\\$1");

/**
 * An internal note link uses the same `#memo=<id>` href the editor's note
 * picker inserts. Rich text pastes as a working link; the plain-text fallback is
 * the Markdown form, which the editor also turns into a link.
 */
export const buildNoteLinkClipboard = (memo: { id: string; title: string | null }, untitledLabel: string) => {
  const title = memo.title?.trim() || untitledLabel;
  const href = createMemoLinkHref(memo.id);
  return {
    html: `<a href="${escapeHtml(href)}" class="edgeever-note-link">${escapeHtml(title)}</a>`,
    text: `[${escapeMarkdownLabel(title)}](${href})`,
  };
};

export const copyNoteLinkToClipboard = async (memo: { id: string; title: string | null }, untitledLabel: string) => {
  const { html, text } = buildNoteLinkClipboard(memo, untitledLabel);
  try {
    await copyHtmlToClipboard(html, text);
    return true;
  } catch {
    return copyTextToClipboard(text);
  }
};
