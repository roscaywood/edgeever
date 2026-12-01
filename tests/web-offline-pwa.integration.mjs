// Phone web app offline regression: cold start, Edit and New note work with no
// network, and the changes reach the server after reconnecting.
//
// Run: bun run build:web && bun run verify:web-offline
// Needs Google Chrome installed (Playwright channel "chrome"). Starts the local
// DEV API (bun run dev) and the production build (vite preview) itself.
// A non-loopback host is used because the app never treats loopback as offline.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { chromium, devices } from "@playwright/test";

const HOST = "edgeever.test";
const APP = `http://${HOST}:4173`;
// Clean URLs: /mobile-edit.html redirects like on Cloudflare (Safari/Chrome refuse cached redirects offline).
const env = { ...process.env, __VITE_ADDITIONAL_SERVER_ALLOWED_HOSTS: HOST, EDGEEVER_PREVIEW_CLEAN_URLS: "1" };
const servers = [
  spawn("bun", ["run", "dev"], { env, stdio: "ignore", detached: true }),
  spawn("bun", ["run", "preview:web"], { env, stdio: "ignore", detached: true }),
];
const stopServers = () => servers.forEach((child) => { try { process.kill(-child.pid); } catch {} });

const waitFor = async (url) => {
  for (let i = 0; i < 90; i += 1) {
    try { if ((await fetch(url)).ok) return; } catch {}
    await new Promise((resolve) => setTimeout(resolve, 1000));
  }
  throw new Error(`Server did not start: ${url}`);
};

const queue = (page) => page.evaluate(() => new Promise((resolve) => {
  const open = indexedDB.open("edgeever-local");
  open.onsuccess = () => {
    const request = open.result.transaction("syncQueue").objectStore("syncQueue").getAll();
    request.onsuccess = () => resolve(request.result.map((item) => item.kind));
  };
}));

const browser = await chromium.launch({
  channel: "chrome",
  args: [`--host-resolver-rules=MAP ${HOST} 127.0.0.1`, `--unsafely-treat-insecure-origin-as-secure=${APP}`],
});
try {
  await waitFor("http://127.0.0.1:5173/api/v1/auth/session");
  await waitFor("http://127.0.0.1:4173/");
  const context = await browser.newContext({ ...devices["iPhone 13"], locale: "en-US" });
  const marker = `offline-${Date.now()}`;

  // Online: sign in (local dev auth cookie), load the app twice so the service worker caches it.
  const online = await context.newPage();
  await online.goto("http://127.0.0.1:5173/api/v1/auth/session");
  const cookies = await context.cookies("http://127.0.0.1:5173");
  await context.addCookies(cookies.map(({ name, value }) => ({ name, value, domain: HOST, path: "/" })));
  await online.goto(`${APP}/`);
  await online.waitForTimeout(20_000);
  await online.reload();
  await online.waitForTimeout(15_000);
  assert.ok(await online.evaluate(() => Boolean(navigator.serviceWorker.controller)), "service worker controls the page");

  // A copy stored by an older version: the redirected editor page.
  assert.ok(await online.evaluate(async () => {
    const response = await fetch("/mobile-edit.html");
    await (await caches.open("edgeever-app-shell")).put("/mobile-edit.html", response);
    return response.redirected;
  }), "stale redirected editor page is planted");

  await context.setOffline(true);

  // Cold start offline shows the note list, not the error screen.
  const list = await context.newPage();
  await list.goto(`${APP}/`);
  await list.waitForTimeout(8_000);
  const listText = await list.innerText("body");
  assert.doesNotMatch(listText, /encountered a page error|Sign in to EdgeEver/, "offline cold start opens the workspace");
  await list.getByRole("button", { name: "Got it" }).click().catch(() => {});

  // New note offline is created locally and queued.
  await list.getByRole("button", { name: "New note", exact: true }).first().click();
  await list.getByText("Regular note", { exact: true }).first().click();
  await list.waitForURL(/mobile-edit\.html/, { timeout: 20_000 });
  const editor = list.locator(".ProseMirror").last();
  await editor.waitFor({ timeout: 20_000 });
  await editor.click({ force: true });
  await list.keyboard.type(marker);
  await list.waitForTimeout(3_000);
  assert.ok((await queue(list)).includes("memo.create"), "offline note creation is queued");

  // Back online: the queue drains and the note reaches the server.
  await context.setOffline(false);
  const fresh = await context.newPage();
  await fresh.goto(`${APP}/`);
  await fresh.waitForTimeout(20_000);
  assert.deepEqual(await queue(fresh), [], "sync queue drains after reconnecting");
  const onServer = await fresh.evaluate(async (text) => {
    const { memos } = await (await fetch("/api/v1/memos?limit=200")).json();
    return memos.some((memo) => (memo.excerpt ?? "").includes(text));
  }, marker);
  assert.ok(onServer, "offline note text is on the server");
  console.log(JSON.stringify({ ok: true }));
} finally {
  await browser.close();
  stopServers();
}
