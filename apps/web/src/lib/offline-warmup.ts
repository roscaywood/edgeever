import { STANDALONE_MOBILE_EDITOR_PATH } from "@/lib/mobile-editor";

/** Script and style URLs an HTML page loads (entry, modulepreload, CSS). */
export const extractPageAssetUrls = (html: string) => [
  ...new Set([...html.matchAll(/(?:src|href)="((?:\.?\/)?assets\/[^"]+\.(?:js|css))"/g)].map((match) => match[1])),
];

/**
 * Lazy pages and chunks are cached by the service worker only once loaded.
 * Load the phone editor page, its scripts and the local note store while
 * online, so creating and editing notes still works after going offline.
 */
export const warmOfflineEditing = async () => {
  const sw = navigator.serviceWorker;
  if (!sw || !navigator.onLine) return;
  await sw.ready;
  if (!sw.controller) {
    await new Promise((resolve) => sw.addEventListener("controllerchange", resolve, { once: true }));
  }
  const html = await (await fetch(STANDALONE_MOBILE_EDITOR_PATH, { credentials: "same-origin" })).text();
  const base = new URL(STANDALONE_MOBILE_EDITOR_PATH, window.location.href);
  await Promise.all(extractPageAssetUrls(html).map((url) => fetch(new URL(url, base)).catch(() => undefined)));
  await import("@/lib/local-mirror");
};
