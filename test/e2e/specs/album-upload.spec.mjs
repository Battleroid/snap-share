import { test, expect } from "@playwright/test";

// Uploading into an album and carrying on: the composer keeps the album it
// was given until Stop, and the album page takes files as they finish.
//
// Needs an account: E2E_USER and E2E_PASSWORD (make e2e-isolated provides one).
const user = process.env.E2E_USER;
const password = process.env.E2E_PASSWORD;
test.skip(!(user && password), "set E2E_USER and E2E_PASSWORD for an account");

const contextOptions = { baseURL: process.env.BASE_URL, ignoreHTTPSErrors: true, viewport: { width: 1280, height: 900 } };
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
  page.on("console", (m) => { if (m.type() === "error" && !m.text().startsWith("Failed to load resource")) errors.push(m.text()); });
  return { page, errors };
}

const tag = () => `au${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`;
const names = (page) => page.locator("[data-member] .pb-media__name");
const json = { Accept: "application/json" };

async function album(page, title, ids = []) {
  const res = await page.request.post("/api/v1/albums", { data: { title, items: ids }, headers: json });
  expect(res.status()).toBe(201);
  const a = await res.json();
  return { ...a, href: new URL(a.page_url || a.url).pathname };
}

const pick = (page, ...list) => page.locator("[data-drop] input[type=file]").first()
  .setInputFiles(list.map((name) => ({ name, mimeType: "text/plain", buffer: Buffer.from(name) })));

// paste puts an image on the clipboard event the way a screenshot arrives.
const paste = (page, target = "body") => page.locator(target).first().evaluate((el) => {
  const dt = new DataTransfer();
  dt.items.add(new File([Uint8Array.from(atob("iVBORw0KGgoAAAANSUhEUgAAAAIAAAABCAIAAAB7QOjdAAAADUlEQVR4nGP4zwAE/wEHAAH/4iOeWQAAAABJRU5ErkJggg=="), (c) => c.charCodeAt(0))], "image.png", { type: "image/png" }));
  el.dispatchEvent(new ClipboardEvent("paste", { clipboardData: dt, bubbles: true, cancelable: true }));
});

// hold keeps the upload of any file whose name contains part from starting
// until the function it returns is called.
async function hold(page, part) {
  let release;
  const gate = new Promise((r) => { release = r; });
  await page.route("**/api/v1/uploads", async (r) => {
    if (r.request().method() === "POST" && r.request().postDataJSON()?.name?.includes(part)) await gate;
    await r.continue().catch(() => {}); // the page may be gone
  });
  return release;
}

test("composer: create an album from one file, keep uploading into it, then Stop", async ({ browser }) => {
  const { page, errors } = await open(browser);
  await page.goto("/");
  const t = tag();
  const box = page.locator("[data-album-offers]");
  await pick(page, `${t}-1.txt`);
  await expect(box.locator(".pb-notice__title")).toHaveText("1 file uploaded");
  await box.getByLabel("Album title").fill(`${t} trip`);
  await box.getByRole("button", { name: "Create album" }).click();
  await expect(box.locator(".pb-notice__title")).toHaveText(`Adding to ${t} trip`);
  await expect(box).toContainText("1 file");
  const href = await box.locator("a").getAttribute("href");

  // The next ones join without asking, in picked order though -2 is last to finish.
  const release = await hold(page, `${t}-2`);
  await pick(page, `${t}-2.txt`, `${t}-3.txt`, `${t}-4.txt`);
  await expect(box).toContainText("3 files");
  release();
  await expect(box).toContainText("4 files");
  await expect(box.locator(".pb-notice")).toHaveCount(1);

  await box.getByRole("button", { name: "Stop" }).click();
  await expect(box.locator(".pb-notice")).toHaveCount(0);
  await pick(page, `${t}-5.txt`);
  await expect(box.locator(".pb-notice__title")).toHaveText("1 file uploaded");

  // That album is among the choices now; picking it needs no title.
  await box.getByLabel("Album", { exact: true }).selectOption({ label: `${t} trip` });
  await expect(box.getByLabel("Album title")).toBeHidden();
  await box.getByRole("button", { name: "Add to album" }).click();
  await expect(page.locator(".pb-toast", { hasText: `Added 1 file to ${t} trip` })).toBeVisible();
  await expect(box.locator(".pb-notice__title")).toHaveText(`Adding to ${t} trip`);

  await page.goto(href);
  await expect(names(page)).toHaveText([1, 2, 3, 4, 5].map((n) => `${t}-${n}.txt`));
  expect(errors).toEqual([]);
});

test("composer: an existing album is offered, and one deleted meanwhile gives its file back to the prompt", async ({ browser }) => {
  const { page, errors } = await open(browser);
  const t = tag();
  const al = await album(page, `${t} old`);
  await page.goto("/");
  const box = page.locator("[data-album-offers]");
  await pick(page, `${t}-1.txt`);
  await box.getByLabel("Album", { exact: true }).selectOption(String(al.id));
  await box.getByRole("button", { name: "Add to album" }).click();
  await expect(box.locator(".pb-notice__title")).toHaveText(`Adding to ${t} old`);

  expect((await page.request.delete(`/api/v1/albums/${al.id}`, { headers: json })).status()).toBe(204);
  await pick(page, `${t}-2.txt`);
  await expect(page.locator(".pb-toast", { hasText: `${t} old is gone` })).toBeVisible();
  await expect(box.locator(".pb-notice__title")).toHaveText("1 file uploaded");
  expect(errors).toEqual([]);
});

test("album page: each file joins as it finishes, in picked order, and stays if the page is left mid-queue", async ({ browser }) => {
  const { page, errors } = await open(browser);
  const t = tag();
  const al = await album(page, `${t} live`);
  await page.goto(al.href);
  const releaseA = await hold(page, `${t}-a`);
  await pick(page, `${t}-a.txt`, `${t}-b.txt`, `${t}-c.txt`);
  // b and c are in while a is still going; no toast until all are done.
  await expect(names(page)).toHaveText([`${t}-b.txt`, `${t}-c.txt`]);
  await expect(page.locator(".pb-upq__item", { hasText: `${t}-a.txt` })).toHaveAttribute("data-state", "uploading");
  await expect(page.locator(".pb-toast", { hasText: "to the album" })).toHaveCount(0);
  releaseA();
  await expect(names(page)).toHaveText([`${t}-a.txt`, `${t}-b.txt`, `${t}-c.txt`]);
  await expect(page.locator(".pb-toast", { hasText: "Added 3 files to the album" })).toBeVisible();

  await hold(page, `${t}-never`);
  await pick(page, `${t}-never.txt`, `${t}-d.txt`);
  await expect(names(page)).toHaveCount(4);
  expect(errors).toEqual([]);
  await page.close(); // with -never still going

  const { page: again } = await open(browser);
  await again.goto(al.href);
  await expect(names(again)).toHaveText(["a", "b", "c", "d"].map((n) => `${t}-${n}.txt`));
});

test("album page: a file the album refuses is named in a notice, and the others join", async ({ browser }) => {
  const { page, errors } = await open(browser);
  const t = tag();
  const al = await album(page, `${t} refuse`);
  await page.goto(al.href);
  await page.route("**/api/v1/albums/*/items", (r) => r.fulfill({ status: 500, contentType: "application/json", body: JSON.stringify({ error: "Try again later." }) }), { times: 1 });
  await pick(page, `${t}-1.txt`);
  const notice = page.locator('[data-album-error] .pb-notice[data-status="down"]');
  await expect(notice).toContainText(`${t}-1.txt uploaded, but not added to the album: Try again later. It is in Items.`);
  await pick(page, `${t}-2.txt`);
  await expect(names(page)).toHaveText([`${t}-2.txt`]);
  expect(errors).toEqual([]);
});

test("album page: new tiles scroll into view, and Add items is always there", async ({ browser }) => {
  const { page, errors } = await open(browser);
  const t = tag();
  const ids = [];
  for (let i = 0; i < 24; i++) {
    ids.push((await (await page.request.put(`/api/v1/upload/${t}-${String(i).padStart(2, "0")}.txt`, { data: "x", headers: json })).json()).id);
  }
  const al = await album(page, `${t} long`, ids);
  await page.goto(al.href);
  await expect(page.getByRole("link", { name: "Add items" })).toHaveAttribute("href", `/dashboard?add_to=${al.id}`);
  await pick(page, `${t}-new.txt`);
  await expect(names(page)).toHaveCount(25);
  await expect(names(page).last()).toBeInViewport();
  expect(errors).toEqual([]);
});

test("a pasted image uploads on the composer and joins the album on its page, but not while typing", async ({ browser }) => {
  const { page, errors } = await open(browser);
  const t = tag();
  await page.goto("/");
  await paste(page);
  await expect(page.locator("[data-filelist] .app-result").first()).toContainText(/pasted-.*\.png/);

  const al = await album(page, `${t} paste`);
  await page.goto(al.href);
  await page.getByRole("button", { name: "Rename album" }).click();
  await paste(page, ".app-album-title input");
  await page.keyboard.press("Escape");
  await expect(page.locator("[data-upq]")).toBeHidden();
  await paste(page);
  await expect(names(page)).toHaveText([/^pasted-.*\.png$/]);
  expect(errors).toEqual([]);
});
