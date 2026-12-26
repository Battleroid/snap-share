import { test, expect } from "@playwright/test";

// Putting files in an album: dropped (or browsed) on the owner's album page,
// and one item from its own page.
//
// Needs an account: E2E_USER and E2E_PASSWORD (make e2e-isolated provides one).
const user = process.env.E2E_USER;
const password = process.env.E2E_PASSWORD;
test.skip(!(user && password), "set E2E_USER and E2E_PASSWORD for an account");

const UA = "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36";
const contextOptions = { baseURL: process.env.BASE_URL, ignoreHTTPSErrors: true, userAgent: UA, viewport: { width: 1280, height: 900 } };

test.describe.configure({ mode: "serial" });
let session;

test.beforeAll(async ({ browser }) => {
  const context = await browser.newContext(contextOptions);
  const page = await context.newPage();
  await page.goto("/login");
  await page.locator('input[name="login"]').fill(user);
  await page.locator('input[name="password"]').fill(password);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page.getByRole("tab", { name: "Upload" })).toBeVisible();
  session = await context.storageState();
  await context.close();
});

async function open(browser, signedIn = true) {
  const context = await browser.newContext({ ...contextOptions, ...(signedIn ? { storageState: session } : {}) });
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
  return { page, errors };
}

const tag = () => `aa${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`;
const names = (page) => page.locator("[data-member] .pb-media__name");

async function album(page, title) {
  const res = await page.request.post("/api/v1/albums", { data: { title }, headers: { Accept: "application/json" } });
  expect(res.status()).toBe(201);
  const a = await res.json();
  return { ...a, href: new URL(a.page_url || a.url).pathname };
}

// drag fires the events a drag of files from the desktop does, over the page.
async function drag(page, files, types) {
  const data = await page.evaluateHandle((list) => {
    const dt = new DataTransfer();
    for (const [name, text] of list) dt.items.add(new File([text], name, { type: "text/plain" }));
    return dt;
  }, files);
  for (const type of types) await page.dispatchEvent("body", type, { dataTransfer: data });
}

test("files dropped on an empty album upload and join it in order, then more by browsing", async ({ browser }) => {
  const { page, errors } = await open(browser);
  const t = tag();
  const al = await album(page, `${t} album`);
  await page.goto(al.href);
  await expect(page.getByText("This album is empty")).toBeVisible();

  const files = [[`${t}-b.txt`, "b".repeat(5000)], [`${t}-a.txt`, "a"], [`${t}-c.txt`, "c"]];
  const zone = page.locator("[data-album-upload] [data-drop]");
  await drag(page, files, ["dragenter", "dragover"]);
  await expect(zone).toHaveAttribute("data-state", "over");
  await expect(zone).toContainText("Release to upload 3 files");
  await drag(page, files, ["drop"]);

  await expect(page.locator(".pb-toast", { hasText: "Added 3 files to the album" })).toBeVisible();
  await expect(names(page)).toHaveText(files.map((f) => f[0]));
  await expect(page.getByText("This album is empty")).toHaveCount(0);
  await expect(page.locator(".app-album-head dl > div").filter({ hasText: "items" }).locator("dd")).toHaveText("3");
  await expect(page.locator(".app-album-head dl")).toContainText(/just now|ago/);
  await expect(zone).not.toHaveAttribute("data-state", "over");

  await zone.locator("input[type=file]").setInputFiles({ name: `${t}-d.txt`, mimeType: "text/plain", buffer: Buffer.from("d") });
  await expect(names(page)).toHaveCount(4);

  // A tile added without a reload works like the others: its menu, and moving it.
  await page.getByRole("button", { name: "Rearrange" }).click();
  const last = page.locator("[data-member]").last();
  await last.getByRole("button", { name: /^Actions for/ }).click();
  await page.getByRole("menuitem", { name: "Move earlier" }).click();
  await expect(page.locator(".pb-toast", { hasText: "Order saved" })).toBeVisible();
  const want = [files[0][0], files[1][0], `${t}-d.txt`, files[2][0]];
  await expect(names(page)).toHaveText(want);
  await page.reload();
  await expect(names(page)).toHaveText(want);
  expect(errors).toEqual([]);

  const { page: visitor } = await open(browser, false);
  await visitor.goto(al.href);
  await expect(names(visitor)).toHaveCount(4);
  await expect(visitor.locator("[data-drop]")).toHaveCount(0);
});

test("dragging a tile's own link or picture over the page is not an upload", async ({ browser }) => {
  const { page } = await open(browser);
  const al = await album(page, `${tag()} own`);
  await page.goto(al.href);
  await drag(page, [["x.txt", "x"]], ["dragstart", "dragenter", "dragover", "drop", "dragend"]);
  await expect(page.locator("[data-upq]")).toBeHidden();
  await expect(names(page)).toHaveCount(0);
});

test("an item's own page adds it to an album, and to a new one", async ({ browser }) => {
  const { page, errors } = await open(browser);
  const t = tag();
  const al = await album(page, `${t} first`);
  const res = await page.request.put(`/api/v1/upload/${t}.txt`, { data: "hello", headers: { Accept: "application/json" } });
  const item = await res.json();
  await page.goto(`/dashboard/items/${item.id}`);
  const button = page.getByRole("button", { name: "Add to album" }).first();
  const dlg = page.locator("#item-album");

  await button.click();
  await dlg.locator("select").selectOption(String(al.id));
  await expect(dlg.getByLabel("name")).toBeHidden();
  await dlg.getByRole("button", { name: "Add to album" }).click();
  await expect(page.locator(".pb-toast", { hasText: `Added to ${t} first.` })).toBeVisible();
  await expect(page.locator(".app-itemcard").getByRole("link", { name: `${t} first` })).toBeVisible();

  // It is in that album now, so the dialog no longer offers it.
  await button.click();
  await expect(dlg.locator(`option[value="${al.id}"]`)).toHaveCount(0);
  await dlg.locator("select").selectOption("new");
  await dlg.getByLabel("name").fill(`${t} second`);
  await dlg.getByRole("button", { name: "Add to album" }).click();
  await expect(page.locator(".pb-toast", { hasText: `Added to ${t} second.` })).toBeVisible();
  await expect(page.locator(".app-itemcard").getByRole("link", { name: `${t} second` })).toBeVisible();
  expect(errors).toEqual([]);
});
