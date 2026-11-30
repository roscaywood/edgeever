import { getAppEntryPath, getAppPagePath } from "@/lib/app-page-path";
import { isBrowserOffline } from "@/lib/network-status";

export const STANDALONE_MOBILE_EDITOR_PATH = getAppPagePath("mobile-edit.html", import.meta.env.BASE_URL);
export const MOBILE_EDITOR_RETURN_PARAM = "mobileEditorReturn";
const STANDALONE_MOBILE_EDITOR_MEMO_KEY = "edgeever-standalone-mobile-editor-memo-id";
const STANDALONE_MOBILE_EDITOR_RETURN_KEY = "edgeever-standalone-mobile-editor-return-memo-id";
const STANDALONE_MOBILE_EDITOR_RETURN_PREVIEW_KEY = "edgeever-standalone-mobile-editor-return-preview";
const STANDALONE_MOBILE_EDITOR_CARET_KEY = "edgeever-standalone-mobile-editor-caret";

/** Where the user tapped in the read view, so the editor page opens there. */
export type StandaloneMobileEditorCaret = { memoId: string; pos: number; before: string };

export const writeStandaloneMobileEditorCaret = (caret: StandaloneMobileEditorCaret) => {
  try {
    sessionStorage.setItem(STANDALONE_MOBILE_EDITOR_CARET_KEY, JSON.stringify(caret));
  } catch {
    // Without storage the editor simply opens at the end.
  }
};

export const takeStandaloneMobileEditorCaret = (memoId: string | null): StandaloneMobileEditorCaret | null => {
  try {
    const raw = sessionStorage.getItem(STANDALONE_MOBILE_EDITOR_CARET_KEY);
    sessionStorage.removeItem(STANDALONE_MOBILE_EDITOR_CARET_KEY);
    if (!raw || !memoId) return null;
    const caret = JSON.parse(raw) as Partial<StandaloneMobileEditorCaret>;
    return caret.memoId === memoId && typeof caret.pos === "number" && Number.isFinite(caret.pos)
      ? { memoId, pos: caret.pos, before: typeof caret.before === "string" ? caret.before : "" }
      : null;
  } catch {
    return null;
  }
};

/**
 * Resolve a stored tap to a document position: use it directly when the text
 * before it still matches, else search for that text; null means "no match".
 */
export const resolveStandaloneMobileEditorCaret = (
  caret: Pick<StandaloneMobileEditorCaret, "pos" | "before">,
  docSize: number,
  textBefore: (pos: number) => string | null,
  findAfterText: (text: string) => number | null,
) => {
  const pos = Math.min(Math.max(caret.pos, 0), docSize);
  const anchor = caret.before.slice(-24);
  if (!anchor) return pos;
  const actual = textBefore(pos);
  if (actual !== null && actual.endsWith(anchor)) return pos;
  return findAfterText(anchor);
};

export type MobileEditorReturnPreview = {
  memoId: string;
  baseRevision: number;
  title: string | null;
  excerpt: string;
  tags: string[];
  updatedAt: string;
};

// The standalone web editor opens in a separate document and creates a server
// edit session immediately, so it must never receive a local-first temporary ID.
// Offline the phone editor opens the local copy, so notes are created locally and sync later.
export const requiresRemoteMemoForStandaloneMobileEditor = ({
  mobileViewport,
  desktopRuntime,
  offline = isBrowserOffline(),
}: {
  mobileViewport: boolean;
  desktopRuntime: boolean;
  offline?: boolean;
}) => mobileViewport && !desktopRuntime && !offline;

export const getStandaloneMobileEditorReturnPath = (memoId: string) => {
  const params = new URLSearchParams({
    [MOBILE_EDITOR_RETURN_PARAM]: memoId,
  });

  return `${getAppEntryPath(import.meta.env.BASE_URL)}?${params.toString()}`;
};

export const getStandaloneMobileEditorHref = (memoId: string, returnTo = getStandaloneMobileEditorReturnPath(memoId)) => {
  const params = new URLSearchParams({
    memoId,
    returnTo,
  });
  return `${STANDALONE_MOBILE_EDITOR_PATH}#${params.toString()}`;
};

export const openStandaloneMobileEditor = (memoId: string, returnTo = getStandaloneMobileEditorReturnPath(memoId)) => {
  markStandaloneMobileEditorOpened(memoId);
  window.location.href = getStandaloneMobileEditorHref(memoId, returnTo);
};

export const markStandaloneMobileEditorOpened = (memoId: string) => {
  sessionStorage.setItem(STANDALONE_MOBILE_EDITOR_MEMO_KEY, memoId);
  sessionStorage.removeItem(STANDALONE_MOBILE_EDITOR_RETURN_KEY);
  sessionStorage.removeItem(STANDALONE_MOBILE_EDITOR_RETURN_PREVIEW_KEY);
};

export const markStandaloneMobileEditorReturning = (memoId: string | null) => {
  if (!memoId) {
    return;
  }

  sessionStorage.setItem(STANDALONE_MOBILE_EDITOR_RETURN_KEY, memoId);
};

export const getStandaloneMobileEditorReturningMemoId = () =>
  sessionStorage.getItem(STANDALONE_MOBILE_EDITOR_RETURN_KEY);

export const writeMobileEditorReturnPreview = (preview: MobileEditorReturnPreview) => {
  sessionStorage.setItem(STANDALONE_MOBILE_EDITOR_RETURN_PREVIEW_KEY, JSON.stringify(preview));
};

export const readMobileEditorReturnPreview = (memoId: string | null): MobileEditorReturnPreview | null => {
  if (!memoId) {
    return null;
  }

  try {
    const raw = sessionStorage.getItem(STANDALONE_MOBILE_EDITOR_RETURN_PREVIEW_KEY);
    const preview = raw ? (JSON.parse(raw) as Partial<MobileEditorReturnPreview>) : null;

    if (
      preview?.memoId !== memoId ||
      typeof preview.baseRevision !== "number" ||
      typeof preview.excerpt !== "string" ||
      !Array.isArray(preview.tags) ||
      typeof preview.updatedAt !== "string"
    ) {
      return null;
    }

    return {
      memoId: preview.memoId,
      baseRevision: preview.baseRevision,
      title: typeof preview.title === "string" ? preview.title : null,
      excerpt: preview.excerpt,
      tags: preview.tags.filter((tag): tag is string => typeof tag === "string"),
      updatedAt: preview.updatedAt,
    };
  } catch {
    return null;
  }
};

export const clearMobileEditorReturnPreview = (memoId: string | null) => {
  const preview = readMobileEditorReturnPreview(memoId);
  if (preview) {
    sessionStorage.removeItem(STANDALONE_MOBILE_EDITOR_RETURN_PREVIEW_KEY);
  }
};

export const consumeStandaloneMobileEditorReturn = (memoId: string | null) => {
  if (!memoId) {
    return false;
  }

  const returningMemoId = sessionStorage.getItem(STANDALONE_MOBILE_EDITOR_RETURN_KEY);
  const matched = returningMemoId === memoId;

  if (matched) {
    sessionStorage.removeItem(STANDALONE_MOBILE_EDITOR_RETURN_KEY);
    sessionStorage.removeItem(STANDALONE_MOBILE_EDITOR_MEMO_KEY);
  }

  return matched;
};
