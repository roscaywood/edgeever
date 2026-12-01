import { expect, test, type Page } from "@playwright/test";

test.use({ locale: "en-US", viewport: { width: 1400, height: 900 } });
test.setTimeout(90_000);

const createMemo = async (page: Page, title: string, contentMarkdown: string) => {
  const notebooks = await (await page.request.get("/api/v1/notebooks")).json() as { notebooks: Array<{ id: string }> };
  const response = await page.request.post("/api/v1/memos", {
    data: { notebookId: notebooks.notebooks[0]!.id, title, contentMarkdown },
  });
  expect(response.status()).toBe(201);
  return (await response.json() as { memo: { id: string } }).memo;
};

test("dragging the last column border inward shrinks the table", async ({ page }) => {
  const title = `Resize last column ${Date.now()}`;
  const memo = await createMemo(page, title, "| A | B | C |\n| --- | --- | --- |\n| 1 | 2 | 3 |\n");
  try {
    await page.goto("/");
    await page.getByRole("button", { name: "All notes", exact: true }).click();
    await page.getByPlaceholder("Search notes").fill(title);
    await page.locator(`[data-memo-id="${memo.id}"]`).locator("button").first().click();
    const editor = page.locator(".ProseMirror[contenteditable='true']");
    await expect(editor).toBeEditable();

    const table = editor.locator("table").first();
    const lastCell = table.locator("tr").first().locator("th, td").last();
    const before = (await table.boundingBox())!;
    const cellsBefore = await table.locator("tr").first().locator("th, td").evaluateAll((els) => els.map((e) => e.getBoundingClientRect().width));
    const cell = (await lastCell.boundingBox())!;

    const x = cell.x + cell.width - 2;
    const y = cell.y + cell.height / 2;
    await page.mouse.move(x - 20, y);
    await page.mouse.move(x, y, { steps: 5 });
    await expect(editor).toHaveClass(/resize-cursor/);
    await page.mouse.down();
    await page.mouse.move(x - 150, y, { steps: 10 });
    await page.mouse.up();

    const after = (await table.boundingBox())!;
    const cellsAfter = await table.locator("tr").first().locator("th, td").evaluateAll((els) => els.map((e) => e.getBoundingClientRect().width));
    expect(after.width).toBeLessThan(before.width - 100);
    // The bordered box shrinks with the table.
    const wrapper = (await editor.locator(".tableWrapper").first().boundingBox())!;
    expect(wrapper.width).toBeLessThan(after.width + 4);
    // Other columns keep their width.
    expect(Math.abs(cellsAfter[0]! - cellsBefore[0]!)).toBeLessThan(3);
    expect(Math.abs(cellsAfter[1]! - cellsBefore[1]!)).toBeLessThan(3);
    expect(cellsAfter[2]!).toBeLessThan(cellsBefore[2]! - 100);

    // Still resizable after the note is reopened.
    await page.reload();
    await page.getByRole("button", { name: "All notes", exact: true }).click();
    await page.getByPlaceholder("Search notes").fill(title);
    await page.locator(`[data-memo-id="${memo.id}"]`).locator("button").first().click();
    await expect(editor).toBeEditable();
    const again = (await table.locator("tr").first().locator("th, td").last().boundingBox())!;
    const x2 = again.x + again.width - 2;
    await page.mouse.move(x2 - 20, y);
    await page.mouse.move(x2, again.y + again.height / 2, { steps: 5 });
    await expect(editor).toHaveClass(/resize-cursor/);
    await page.mouse.down();
    await page.mouse.move(x2 + 80, again.y + again.height / 2, { steps: 10 });
    await page.mouse.up();
    const widened = (await table.locator("tr").first().locator("th, td").last().boundingBox())!;
    expect(widened.width).toBeGreaterThan(again.width + 60);
  } finally {
    await page.request.delete(`/api/v1/memos/${memo.id}`);
    await page.request.delete(`/api/v1/memos/${memo.id}?permanent=1`);
  }
});

test("Tab indents a bullet inside a table cell, Shift-Tab outdents it", async ({ page }) => {
  const title = `Table bullet indent ${Date.now()}`;
  const memo = await createMemo(page, title, "| A | B |\n| --- | --- |\n| x | y |\n");
  try {
    await page.goto("/");
    await page.getByRole("button", { name: "All notes", exact: true }).click();
    await page.getByPlaceholder("Search notes").fill(title);
    await page.locator(`[data-memo-id="${memo.id}"]`).locator("button").first().click();
    const editor = page.locator(".ProseMirror[contenteditable='true']");
    await expect(editor).toBeEditable();
    const cell = editor.locator("td").filter({ hasText: "x" }).first();
    await cell.click();
    await page.keyboard.press("End");
    await page.keyboard.press("Enter");
    await page.keyboard.type("- one");
    await page.keyboard.press("Enter");
    await page.keyboard.type("two");
    await page.keyboard.press("ArrowLeft");
    await page.keyboard.press("Tab");
    await expect(cell.locator("ul ul li")).toHaveText("two");
    await page.keyboard.press("Shift+Tab");
    await expect(cell.locator("ul ul")).toHaveCount(0);
    await expect(cell.locator("ul > li")).toHaveCount(2);
    // At the end of the last bullet, Tab moves to the next cell.
    await cell.locator("li").last().click();
    await page.keyboard.press("End");
    await page.keyboard.press("Tab");
    await expect(cell.locator("ul ul")).toHaveCount(0);
    await page.keyboard.type("Z");
    await expect(editor.locator("td").nth(1)).toHaveText("Z");
    // First bullet cannot indent: Tab moves to the next cell.
    await cell.locator("li").first().click();
    await page.keyboard.press("Tab");
    await expect(cell.locator("ul ul")).toHaveCount(0);
  } finally {
    await page.request.delete(`/api/v1/memos/${memo.id}`);
    await page.request.delete(`/api/v1/memos/${memo.id}?permanent=1`);
  }
});

test("PDF export defaults to 0.5 in margins and lets the user change them", async ({ page }) => {
  const title = `Print margins ${Date.now()}`;
  const memo = await createMemo(page, title, "Hello margins");
  try {
    await page.goto("/");
    await page.getByRole("button", { name: "All notes", exact: true }).click();
    await page.getByPlaceholder("Search notes").fill(title);
    await page.locator(`[data-memo-id="${memo.id}"]`).locator("button").first().click();
    await expect(page.locator(".ProseMirror[contenteditable='true']")).toBeEditable();
    await page.getByRole("button", { name: "More note actions", exact: true }).click();
    const popupPromise = page.waitForEvent("popup");
    await page.getByRole("menuitem", { name: "Export PDF" }).click();
    const preview = await popupPromise;
    const margins = preview.locator("#print-margins");
    await expect(margins).toHaveValue("0.5");
    await expect(preview.locator("#print-margins-label")).toHaveText("Margins");
    // paged.js draws the page content box inset by the @page margin (96 px per inch).
    const contentLeft = async () => preview.locator(".pagedjs_page").first().evaluate((pageEl) => {
      const area = pageEl.querySelector(".pagedjs_page_content")!.getBoundingClientRect();
      return Math.round(area.left - pageEl.getBoundingClientRect().left);
    });
    await expect(preview.locator("#print-action")).toBeEnabled();
    expect(await contentLeft()).toBe(48);
    await margins.selectOption("1");
    await expect.poll(contentLeft).toBe(96);
    await expect(preview.locator("#print-action")).toBeEnabled();
    await preview.close();
  } finally {
    await page.request.delete(`/api/v1/memos/${memo.id}`);
    await page.request.delete(`/api/v1/memos/${memo.id}?permanent=1`);
  }
});

test("a table saved wider than the editor keeps its widths and its last border can be dragged after scrolling", async ({ page }) => {
  const cell = (text: string, width: number) => ({ type: "tableCell", attrs: { colspan: 1, rowspan: 1, colwidth: [width] }, content: [{ type: "paragraph", content: [{ type: "text", text }] }] });
  const contentJson = { type: "doc", content: [{ type: "table", content: [{ type: "tableRow", content: [cell("wide A", 900), cell("wide B", 900)] }] }] };
  const notebooks = await (await page.request.get("/api/v1/notebooks")).json() as { notebooks: Array<{ id: string }> };
  const title = `Wide table ${Date.now()}`;
  const { memo } = await (await page.request.post("/api/v1/memos", { data: { notebookId: notebooks.notebooks[0]!.id, title, contentMarkdown: "wide", contentJson } })).json() as { memo: { id: string } };
  try {
    await page.goto("/");
    await page.getByRole("button", { name: "All notes", exact: true }).click();
    await page.getByPlaceholder("Search notes").fill(title);
    await page.locator(`[data-memo-id="${memo.id}"]`).locator("button").first().click();
    const editor = page.locator(".ProseMirror[contenteditable='true']");
    await expect(editor).toBeEditable();
    const wrapper = editor.locator(".tableWrapper").first();
    // Not auto-shrunk: the box scrolls instead.
    await page.waitForTimeout(300);
    expect(await wrapper.evaluate((e) => e.scrollWidth - e.clientWidth)).toBeGreaterThan(100);
    await wrapper.evaluate((e) => { e.scrollLeft = e.scrollWidth; });
    const last = (await editor.locator("td").last().boundingBox())!;
    const x = last.x + last.width - 2, y = last.y + last.height / 2;
    await page.mouse.move(x - 20, y);
    await page.mouse.move(x, y, { steps: 5 });
    await expect(editor).toHaveClass(/resize-cursor/);
    await page.mouse.down();
    await page.mouse.move(x - 100, y, { steps: 5 });
    await page.mouse.up();
    // The drag result sticks: nothing rescales the columns afterwards.
    await page.waitForTimeout(300);
    const widths = await editor.locator("col").evaluateAll((cols) => cols.map((c) => parseInt((c as HTMLElement).style.width)));
    expect(widths[0]).toBe(900);
    expect(widths[1]).toBeGreaterThan(780);
    expect(widths[1]).toBeLessThan(820);
  } finally {
    await page.request.delete(`/api/v1/memos/${memo.id}`);
    await page.request.delete(`/api/v1/memos/${memo.id}?permanent=1`);
  }
});
