// Weak-signal regression: with the network hanging (navigator.onLine stays true),
// opening a saved note on the phone web app must show the local copy, and the
// server copy must never be overwritten with an empty note.
// Run: bun run build:web && node tests/web-flaky-note.integration.mjs
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { chromium, devices } from "@playwright/test";

const HOST = "edgeever.test";
const APP = `http://${HOST}:4173`;
const SHOTS = process.env.SHOTS || "";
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
const shot = (page, name) => SHOTS && page.screenshot({ path: `${SHOTS}/${name}.png` });

const browser = await chromium.launch({
  channel: "chrome",
  args: [`--host-resolver-rules=MAP ${HOST} 127.0.0.1`, `--unsafely-treat-insecure-origin-as-secure=${APP}`],
});
try {
  await waitFor("http://127.0.0.1:5173/api/v1/auth/session");
  await waitFor("http://127.0.0.1:4173/");
  const context = await browser.newContext({ ...devices["iPhone 13"], locale: "en-US" });
  const title = `Grocery ${Date.now()}`;
  const items = "milk eggs bread";

  const online = await context.newPage();
  await online.goto("http://127.0.0.1:5173/api/v1/auth/session");
  const cookies = await context.cookies("http://127.0.0.1:5173");
  await context.addCookies(cookies.map(({ name, value }) => ({ name, value, domain: HOST, path: "/" })));
  await online.goto(`${APP}/`);
  const memoId = await online.evaluate(async ({ title, items }) => {
    const { notebooks } = await (await fetch("/api/v1/notebooks")).json();
    const res = await fetch("/api/v1/memos", { method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ notebookId: (notebooks.find((n) => n.name === "Feature Demos") ?? notebooks[0]).id, title, contentMarkdown: items }) });
    return (await res.json()).memo.id;
  }, { title, items });
  await online.waitForTimeout(15_000);
  await online.reload();
  await online.waitForTimeout(10_000);
  await online.getByRole("button", { name: "Got it" }).click().catch(() => {});
  // Open the note once while online so the device has it, like the real phone.
  await shot(online, "0-online-list");
  await online.getByText(title).first().click();
  await online.waitForTimeout(5_000);
  await shot(online, "1-online-open");
  await online.close();

  // Weak signal: the device says it is online but API requests hang, then fail.
  // PORTAL=1: hotspot login page answers every request with HTML instead.
  await context.route(/\/api\//, async (route) => {
    if (process.env.PORTAL) return route.fulfill({ status: 200, contentType: "text/html", body: "<html>Sign in to Wi-Fi</html>" });
    await new Promise((resolve) => setTimeout(resolve, 25_000));
    await route.abort("timedout").catch(() => {});
  });
  const weak = await context.newPage();
  await weak.goto(`${APP}/`);
  await weak.waitForTimeout(8_000);
  await shot(weak, "2-weak-list");
  await weak.getByText(title).first().click();
  await weak.waitForTimeout(6_000);
  await shot(weak, "3-weak-open");
  const readText = await weak.innerText("body");
  await weak.getByText(items).first().click();
  await weak.waitForTimeout(8_000);
  await shot(weak, "4-weak-edit");
  const editText = await weak.innerText("body");
  await weak.locator(".ProseMirror").last().click({ force: true });
  await weak.keyboard.press("End");
  await weak.keyboard.type(" butter");
  await weak.waitForTimeout(30_000);
  await shot(weak, "5-weak-edit-later");
  const editLater = await weak.innerText("body");
  await weak.goBack().catch(() => {});
  await weak.waitForTimeout(3_000);
  await weak.close();

  await context.unroute(/\/api\//);
  const fresh = await context.newPage();
  await fresh.goto(`${APP}/`);
  await fresh.waitForTimeout(15_000);
  const server = await fresh.evaluate(async (id) => (await (await fetch(`/api/v1/memos/${id}`)).json()).memo, memoId);
  console.log(JSON.stringify({ readHasItems: readText.includes(items), editHasItems: editText.includes(items), editLaterHasItems: editLater.includes(items), serverTitle: server.title, serverMd: server.contentMarkdown ?? server.contentText }, null, 1));
  assert.ok(readText.includes(items), "read view shows the local copy");
  assert.ok(editText.includes(items), "editor shows the local copy within seconds");
  assert.equal(server.title, title, "server title kept");
  assert.match(server.contentMarkdown ?? "", /milk eggs bread butter/, "weak-signal edit reaches the server without losing text");
} finally {
  await browser.close();
  stopServers();
}
