import { test, expect } from "@playwright/test";

// The album page's order: sorting it for a visitor and for the owner, and
// Rearrange, the only way to change the custom order.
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

// sorted is an album whose custom order is c, a, d, b, by size d, a, c, b.
async function sorted(page) {
  const t = tag();
  const ids = {};
  for (const [n, size] of [["a", 20], ["b", 400], ["c", 30], ["d", 10]]) {
    const res = await page.request.put(`/api/v1/upload/${t}-${n}.txt`, { data: "x".repeat(size), headers: json });
    ids[n] = (await res.json()).id;
  }
  const res = await page.request.post("/api/v1/albums", { data: { title: `${t} sorted`, items: [..."cadb"].map((n) => ids[n]) }, headers: json });
  const al = await res.json();
  return { id: al.id, href: new URL(al.page_url || al.url).pathname, t, is: (s) => [...s].map((n) => `${t}-${n}.txt`) };
}

const custom = async (page, al) => (await (await page.request.get(`/api/v1/albums/${al.id}`, { headers: json })).json()).items.map((i) => i.name);
const sortBy = (page) => page.getByRole("combobox", { name: "Sort" });
// The kit's segments cover their radios; click the label.
const direction = (page, name) => page.locator(`label[title="${name}"]`).click();

test("the owner's sort is what visitors start in, and a visitor's own is in the URL", async ({ browser }) => {
  const { page, errors } = await open(browser);
  const al = await sorted(page);
  await page.goto(al.href);
  await expect(names(page)).toHaveText(al.is("cadb"));

  await sortBy(page).selectOption("name");
  await expect(names(page)).toHaveText(al.is("abcd"));
  await expect(page.locator(".pb-toast", { hasText: "Visitors now start in order of name" })).toBeVisible();
  await direction(page, "Descending");
  await expect(names(page)).toHaveText(al.is("dcba"));
  expect(new URL(page.url()).search).toBe("");
  await expect.poll(async () => (await (await page.request.get(`/api/v1/albums/${al.id}`, { headers: json })).json()).sort).toBe("name-desc");
  expect(await custom(page, al)).toEqual(al.is("cadb"));

  const { page: visitor, errors: theirs } = await open(browser, false);
  await visitor.goto(al.href);
  await expect(names(visitor)).toHaveText(al.is("dcba"));
  await expect(visitor.getByRole("button", { name: "Rearrange" })).toHaveCount(0);
  await expect(visitor.getByRole("link", { name: "Add items" })).toHaveCount(0);
  await direction(visitor, "Ascending");
  await sortBy(visitor).selectOption("size");
  await expect(names(visitor)).toHaveText(al.is("dacb"));
  await expect(visitor).toHaveURL(/\?sort=size$/);
  await visitor.reload();
  await expect(names(visitor)).toHaveText(al.is("dacb"));
  await expect(sortBy(visitor)).toHaveValue("size");
  await page.reload();
  await expect(names(page)).toHaveText(al.is("dcba")); // the visitor's choice is theirs

  // A refused save puts the control and the tiles back.
  await page.route("**/api/v1/albums/*/sort", (r) => r.fulfill({ status: 500, contentType: "application/json", body: JSON.stringify({ error: "Try again later." }) }), { times: 1 });
  await sortBy(page).selectOption("size");
  await expect(page.locator(".pb-toast", { hasText: "The order was not saved: Try again later." })).toBeVisible();
  await expect(sortBy(page)).toHaveValue("name");
  await expect(names(page)).toHaveText(al.is("dcba"));
  expect(errors).toEqual([]);
  expect(theirs).toEqual([]);
});

test("a file uploaded in a sorted view lands in its place, and last in the custom order", async ({ browser }) => {
  const { page, errors } = await open(browser);
  const al = await sorted(page);
  await page.goto(al.href);
  await sortBy(page).selectOption("name");
  await expect(names(page)).toHaveText(al.is("abcd"));
  await page.locator("[data-album-upload] input[type=file]").setInputFiles({ name: `${al.t}-bb.txt`, mimeType: "text/plain", buffer: Buffer.from("bb") });
  await expect(names(page)).toHaveText([...al.is("ab"), `${al.t}-bb.txt`, ...al.is("cd")]);
  expect(await custom(page, al)).toEqual([...al.is("cadb"), `${al.t}-bb.txt`]);
  expect(errors).toEqual([]);
});

test("ordering controls appear with Rearrange, which shows the custom order, and go with Done", async ({ browser }) => {
  const { page, errors } = await open(browser);
  const al = await sorted(page);
  await page.goto(al.href);
  const handles = page.getByRole("button", { name: /^Reorder/ });
  const tile = page.locator("[data-member]").first();
  const actions = async () => {
    await tile.getByRole("button", { name: /^Actions for/ }).click();
    const items = await page.locator(".pb-menu[popover]:popover-open").getByRole("menuitem").allTextContents();
    await page.keyboard.press("Escape");
    return items.map((s) => s.trim());
  };
  await sortBy(page).selectOption("name");
  await expect(names(page)).toHaveText(al.is("abcd"));
  await expect(handles).toHaveCount(0);
  expect(await actions()).toEqual(["Rename", "Remove from album"]);

  await page.getByRole("button", { name: "Rearrange" }).click();
  await expect(names(page)).toHaveText(al.is("cadb"));
  await expect(handles).toHaveCount(4);
  await expect(sortBy(page)).toBeHidden();
  await expect(page.getByRole("button", { name: "Done" })).toBeFocused();
  expect(await actions()).toEqual(["Rename", "Move earlier", "Move later", "Remove from album"]);
  expect(await custom(page, al)).toEqual(al.is("cadb")); // looking changed nothing

  // Drag the first tile past the second.
  const from = await handles.first().boundingBox();
  const to = await page.locator("[data-member]").nth(1).boundingBox();
  await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
  await page.mouse.down();
  await page.mouse.move(to.x + to.width * 0.8, to.y + to.height / 2, { steps: 8 });
  await page.mouse.up();
  await expect(page.locator(".pb-toast", { hasText: "Order saved" })).toBeVisible();
  await expect(names(page)).toHaveText(al.is("acdb"));
  expect(await custom(page, al)).toEqual(al.is("acdb"));

  // A tile picked up with the keyboard and left there goes back with Done.
  await handles.first().focus();
  await page.keyboard.press("Space");
  await page.keyboard.press("ArrowRight");
  await expect(names(page)).toHaveText(al.is("cadb"));
  await page.getByRole("button", { name: "Done" }).click();
  await expect(names(page)).toHaveText(al.is("acdb"));
  await expect(handles).toHaveCount(0);
  await expect(sortBy(page)).toHaveValue("custom");
  expect(await actions()).toEqual(["Rename", "Remove from album"]);

  // Sorting afterwards leaves the arrangement alone.
  await sortBy(page).selectOption("size");
  await expect(names(page)).toHaveText(al.is("dacb"));
  expect(await custom(page, al)).toEqual(al.is("acdb"));
  expect(errors).toEqual([]);
});
