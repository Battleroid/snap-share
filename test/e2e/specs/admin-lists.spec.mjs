// The admin lists: the filter bar, sortable headers, bulk delete, and the
// same page on a phone and without script.
//
// Needs the admin account from `make e2e-isolated` (E2E_USER / E2E_PASSWORD).
import { test, expect } from "@playwright/test";

const user = process.env.E2E_USER;
const password = process.env.E2E_PASSWORD;
test.skip(!(user && password), "set E2E_USER and E2E_PASSWORD for an admin account");

const UA = "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36";
const contextOptions = { baseURL: process.env.BASE_URL, ignoreHTTPSErrors: true, userAgent: UA, viewport: { width: 1280, height: 900 } };

// One sign-in for the file (sign-ins per account are rate limited).
test.describe.configure({ mode: "serial" });
let session;
const contexts = [];
const tag = `lst${Date.now().toString(36)}`;

async function open(browser, options = {}) {
  const context = await browser.newContext({ ...contextOptions, storageState: session, ...options });
  contexts.push(context);
  const page = await context.newPage();
  page.errors = [];
  page.on("pageerror", (e) => page.errors.push(String(e)));
  page.on("console", (m) => { if (m.type() === "error" && !m.text().startsWith("Failed to load resource")) page.errors.push(m.text()); });
  return page;
}

test.beforeAll(async ({ browser }) => {
  const page = await open(browser, { storageState: undefined });
  await page.goto("/login");
  await page.locator('input[name="login"]').fill(user);
  await page.locator('input[name="password"]').fill(password);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page.getByRole("tab", { name: "Upload" })).toBeVisible();
  // Three pastes of different sizes, all with the tag in their names.
  for (const [name, size] of [["small", 10], ["large", 4000], ["middle", 300]]) {
    const res = await page.request.post("/api/v1/pastes", { data: { name: `${tag}-${name}.txt`, content: "x".repeat(size) }, headers: { "Sec-Fetch-Site": "same-origin" } });
    expect(res.ok()).toBe(true);
  }
  session = await page.context().storageState();
  await page.context().close();
});

test.afterEach(async () => { for (const c of contexts.splice(0)) await c.close(); });

const names = (page) => page.locator("#list-results tbody .pb-table__name");
const order = (...parts) => parts.map((p) => `${tag}-${p}.txt`);

test("typing a filter narrows the list in place, and Back undoes it", async ({ browser }) => {
  const page = await open(browser);
  await page.goto(`/admin/content?q=${tag}`);
  await expect(page.locator(".pb-qf__chip")).toHaveCount(1);
  await expect(names(page)).toHaveText(order("middle", "large", "small"));

  const field = page.getByRole("combobox", { name: "Filter items" });
  await field.click();
  await expect(page.getByRole("option", { name: /^size/ })).toBeVisible();
  await field.pressSequentially("size>200b");
  await field.press("Enter");
  await expect(names(page)).toHaveText(order("middle", "large"));
  await expect(page).toHaveURL(/size%3E200b/);
  await expect(field).toBeFocused(); // only the results were replaced

  // Leaving the owner out empties it; removing that chip brings it back.
  await field.pressSequentially(`-owner:${user}`);
  await field.press("Enter");
  await expect(page.getByRole("heading", { name: "Nothing matches" })).toBeVisible();
  await page.getByRole("button", { name: `Remove -owner:${user}` }).click();
  await expect(names(page)).toHaveText(order("middle", "large"));

  // Editing a chip changes nothing until it is entered.
  const before = page.url();
  await page.getByRole("button", { name: "Edit size>200b" }).click();
  await expect(field).toHaveValue("size>200b");
  await page.waitForTimeout(300);
  expect(page.url()).toBe(before);
  await field.fill("size>1kb");
  await field.press("Enter");
  await expect(names(page)).toHaveText(order("large"));

  await page.goBack();
  await expect(names(page)).toHaveText(order("middle", "large"));
  await expect(page.locator(".pb-qf__chip")).toHaveCount(2);

  await page.locator("[data-listfilter-clear]").click();
  await expect(page.locator(".pb-qf__chip")).toHaveCount(0);
  await expect(page).not.toHaveURL(/size/);
  expect(page.errors).toEqual([]);
});

test("a part the server can't use is named, not silently dropped", async ({ browser }) => {
  const page = await open(browser);
  await page.goto(`/admin/content?q=${tag}+kind:nope`);
  await expect(page.getByText("Part of the filter was ignored")).toBeVisible();
  await expect(page.locator(".pb-qf__chip[data-invalid]")).toHaveCount(1);
});

test("headers sort, keep the filter, and turn around on a second click", async ({ browser }) => {
  const page = await open(browser);
  await page.goto(`/admin/content?q=${tag}`);
  const size = page.getByRole("button", { name: "Size", exact: true });
  await size.click();
  await expect(names(page)).toHaveText(order("large", "middle", "small"));
  await expect(page.locator("th", { has: size })).toHaveAttribute("aria-sort", "descending");
  await size.click();
  await expect(names(page)).toHaveText(order("small", "middle", "large"));
  // Filtering again keeps the order.
  const field = page.getByRole("combobox", { name: "Filter items" });
  await field.fill("size>200b");
  await field.press("Enter");
  await expect(names(page)).toHaveText(order("middle", "large"));
  await expect(page.locator("th", { has: size })).toHaveAttribute("aria-sort", "ascending");
});

test("on a phone a select sorts, and nothing scrolls sideways", async ({ browser }) => {
  const page = await open(browser, { viewport: { width: 375, height: 800 } });
  await page.goto(`/admin/content?q=${tag}`);
  await page.getByRole("combobox", { name: "Sort" }).selectOption("size");
  await expect(names(page)).toHaveText(order("small", "middle", "large"));
  for (const path of ["/admin/users", "/admin/content", "/admin/secrets", "/admin/invites", "/admin/audit"]) {
    await page.goto(path);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), path).toBe(true);
  }
  // A row is a name with its details under it, not a card a screen tall.
  await page.goto(`/admin/content?q=${tag}`);
  const row = page.locator("#list-results tbody tr").first();
  await expect(row.locator(".app-list-sub")).toContainText(`${user} · paste · 300 B`);
  expect((await row.boundingBox()).height).toBeLessThan(100);
});

test("secrets start with the active ones, as a filter that can be removed", async ({ browser }) => {
  const page = await open(browser);
  await page.goto("/admin/secrets");
  await expect(page.locator(".pb-qf__chip")).toHaveCount(1);
  await page.getByRole("button", { name: "Remove state:active" }).click();
  await expect(page).toHaveURL(/[?&]q=(&|$)/);
  await page.reload();
  await expect(page.locator(".pb-qf__box")).toBeVisible();
  await expect(page.locator(".pb-qf__chip")).toHaveCount(0);
});

test("the audit log filters by a group of actions and sorts by its select", async ({ browser }) => {
  const page = await open(browser);
  await page.goto("/admin/audit?q=action:auth.*");
  const cells = page.locator('.app-audit td[data-k="action"]');
  await expect(cells.first()).toBeVisible();
  for (const c of await cells.allTextContents()) expect(c).toMatch(/^auth\./);
  await page.getByRole("combobox", { name: "Sort" }).selectOption("date");
  await expect(page).toHaveURL(/sort=date/);
  await expect(cells.first()).toBeVisible(); // the kit drew the swapped-in table
  expect(page.errors).toEqual([]);
});

test("without script the filter is a text field and the headers still sort", async ({ browser }) => {
  const page = await open(browser, { javaScriptEnabled: false });
  await page.goto("/admin/content");
  await page.getByRole("textbox", { name: "Filter items" }).fill(tag);
  await page.getByRole("button", { name: "Filter" }).click();
  await page.getByRole("button", { name: "Size", exact: true }).click();
  await expect(names(page)).toHaveText(order("large", "middle", "small"));
});

test("bulk delete asks with the count, then deletes the checked rows", async ({ browser }) => {
  const page = await open(browser);
  await page.goto(`/admin/content?q=${tag}`);
  await page.getByRole("checkbox", { name: `Select ${tag}-small.txt` }).check();
  await page.getByRole("checkbox", { name: `Select ${tag}-large.txt` }).check();
  const del = page.getByRole("region", { name: "Bulk actions" }).getByRole("button", { name: "Delete…" });
  await del.click();
  const dialog = page.getByRole("dialog", { name: "Delete 2 items?" });
  await dialog.getByRole("button", { name: "Cancel" }).click();
  await expect(dialog).toHaveCount(0);
  await expect(names(page)).toHaveCount(3);
  await del.click();
  await dialog.getByRole("button", { name: "Delete items" }).click();
  await expect(page.locator(".pb-toast__title")).toHaveText("The selected items are deleted.");
  await expect(names(page)).toHaveText(order("middle"));
  expect(page.errors).toEqual([]);
});
