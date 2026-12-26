import { test, expect, request } from "@playwright/test";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

// Needs a verified account: E2E_USER and E2E_PASSWORD sign in through /login,
// or COOKIE="name=value" supplies a session directly.
// The composer's Recent list holds the newest 8 items, so these specs use an
// account of their own when one is given (make e2e-isolated creates it):
// uploads by the other specs running in parallel would push the clip out of
// the list before its teaser is made.
const user = process.env.E2E_MEDIA_USER || process.env.E2E_USER;
const password = process.env.E2E_MEDIA_USER ? process.env.E2E_MEDIA_PASSWORD : process.env.E2E_PASSWORD;
const cookie = process.env.COOKIE;
test.skip(!(user && password) && !cookie, "set E2E_USER and E2E_PASSWORD (or COOKIE) for a verified account");

// The stats classifier drops HeadlessChrome; look like a desktop browser.
test.use({ userAgent: "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/159.0.0.0 Safari/537.36" });

// A 4 s 320x240 H.264 clip (ffmpeg testsrc2), about 75 KB.
const CLIP = fileURLToPath(new URL("../fixtures/clip.mp4", import.meta.url));

async function signIn(page) {
  if (cookie) {
    const [name, ...v] = cookie.split("=");
    await page.context().addCookies([{ name, value: v.join("="), url: test.info().project.use.baseURL }]);
  } else {
    await page.goto("/login");
    await page.locator('input[name="login"]').fill(user);
    await page.locator('input[name="password"]').fill(password);
    await page.getByRole("button", { name: "Sign in", exact: true }).click();
  }
  await page.goto("/");
  await expect(page.getByRole("tab", { name: "Upload" })).toBeVisible();
}

// uploadClip uploads the fixture through the composer and waits until its
// recent-uploads card carries the teaser (the media job has run).
async function uploadClip(page) {
  await page.locator("[data-file-input]").setInputFiles(CLIP);
  const row = page.locator("[data-filelist] .app-result").first();
  await expect(row).toBeVisible({ timeout: 20_000 });
  const href = await row.getByRole("link", { name: "Open" }).getAttribute("href");
  const slug = new URL(href).pathname.slice(1);
  const card = page.locator(`[data-recent] [data-teaser="/${slug}/preview"]`);
  await expect.poll(async () => {
    await page.goto("/");
    return card.count();
  }, { timeout: 60_000, intervals: [1_000] }).toBe(1);
  return { slug, card };
}

test("hovering a recent video plays its teaser over the poster", async ({ page }) => {
  test.setTimeout(120_000);
  const errors = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  await signIn(page);
  const { slug, card } = await uploadClip(page);

  const poster = card.locator("img");
  await expect(poster).toHaveAttribute("src", `/${slug}/thumb`);
  expect(await poster.evaluate((i) => i.complete && i.naturalWidth)).toBeGreaterThan(0);
  await expect(card.locator(".app-vis")).toContainText("unlisted");

  await page.mouse.move(0, 0);
  await card.hover();
  const video = card.locator("video.pb-teaser__video");
  await expect(video).toHaveCount(1);
  await expect(video).toHaveAttribute("data-state", "on", { timeout: 10_000 });
  for (const a of ["playsinline", "loop"]) await expect(video).toHaveAttribute(a, "");
  expect(await video.evaluate((v) => v.muted)).toBe(true);
  await expect.poll(() => video.evaluate((v) => !v.paused && v.currentTime > 0)).toBe(true);
  await expect.poll(() => card.locator(".pb-teaser__progress").evaluate((p) => p.style.getPropertyValue("--value"))).not.toBe("");
  expect(await page.locator("video.pb-teaser__video").count()).toBe(1); // one at a time

  // Leaving removes the teaser and the poster shows again.
  await page.mouse.move(0, 0);
  await expect(video).toHaveCount(0);
  await expect(card.locator(".pb-teaser__progress")).toHaveCount(0);
  await expect(poster).toBeVisible();

  // The share page embeds the video for chat apps and shows the poster.
  const res = await page.request.get(`/${slug}`, { headers: { "User-Agent": "Mozilla/5.0 (compatible; Discordbot/2.0; +https://discordapp.com)" } });
  const html = await res.text();
  expect(html).toContain('<meta property="og:video:type" content="video/mp4">');
  expect(html).toContain(`<meta property="og:image" content="${new URL(`/${slug}/thumb`, page.url())}">`);
  await page.goto(`/${slug}`);
  await expect(page.locator("figure.pb-player[data-player] video")).toHaveAttribute("poster", new RegExp(`/${slug}/thumb$`));
  await expect(page.locator("video[controls]")).toHaveCount(0); // the kit MediaPlayer, not native controls
  await expect(page.locator(".app-share-meta dl")).toContainText("320×240 · 0:04");
  expect(errors).toEqual([]);
});

test("focusing a tile's link plays its teaser", async ({ page }) => {
  test.setTimeout(120_000);
  await signIn(page);
  const { slug } = await uploadClip(page);
  await page.goto("/dashboard?view=grid");
  const tile = page.locator(`.pb-media[data-teaser$="/${slug}/preview"]`);
  await page.mouse.move(0, 0);
  // Tab from the control before the link, so the browser shows keyboard focus.
  await tile.locator('a:not([tabindex="-1"])').first().focus();
  await page.keyboard.press("Shift+Tab");
  await page.keyboard.press("Tab");
  await expect(tile.locator("video.pb-teaser__video")).toHaveAttribute("data-state", "on", { timeout: 10_000 });
});

test("the teaser plays under reduced motion, without the fade", async ({ page }) => {
  test.setTimeout(120_000);
  await signIn(page);
  const { card } = await uploadClip(page);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.mouse.move(0, 0);
  await card.hover();
  const video = card.locator("video.pb-teaser__video");
  await expect(video).toHaveAttribute("data-state", "on", { timeout: 10_000 });
  expect(await video.evaluate((v) => getComputedStyle(v).transitionDuration)).toBe("0s");
});

test("a new video says processing until its poster is made", async ({ page }) => {
  test.setTimeout(120_000);
  const errors = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  await signIn(page);
  await page.locator("[data-file-input]").setInputFiles(CLIP);
  const row = page.locator("[data-filelist] .app-result").first();
  await expect(row).toBeVisible({ timeout: 20_000 });
  const slug = new URL(await row.getByRole("link", { name: "Open" }).getAttribute("href")).pathname.slice(1);

  // The upload response says the preview is pending, and the first poll is
  // 5 s away, so the marker is there whatever the job's speed.
  const marker = row.locator(".pb-proc");
  await expect(marker).toContainText("processing");
  await expect(marker).toHaveAttribute("hx-get", /\/dashboard\/items\/\d+\/media\?as=lead$/);
  await expect(marker.locator(".pb-skel")).toBeVisible();

  // The poll swaps the poster in, in the same row, without a reload.
  const poster = row.locator(".pb-item__lead img");
  await expect(poster).toHaveAttribute("src", new RegExp(`/${slug}/thumb`), { timeout: 60_000 });
  expect(await poster.evaluate((i) => i.complete && i.naturalWidth)).toBeGreaterThan(0);
  await expect(row.locator(".pb-proc")).toHaveCount(0);

  // A visitor never sees the marker or the item's state.
  const visitor = await request.newContext({ baseURL: test.info().project.use.baseURL, ignoreHTTPSErrors: true });
  try {
    const html = await (await visitor.get(`/${slug}`)).text();
    expect(html).not.toContain("processing");
    expect(html).not.toContain("/media?as=");
  } finally {
    await visitor.dispose();
  }
  expect(errors).toEqual([]);
});

// tailIndex is the clip as a screen recorder writes it: the index (moov) at
// the end of the file, with pad bytes of free space before it.
function tailIndex(pad) {
  const b = readFileSync(CLIP);
  const boxes = {};
  for (let p = 0; p < b.length; p += b.readUInt32BE(p)) boxes[b.toString("latin1", p + 4, p + 8)] = b.subarray(p, p + b.readUInt32BE(p));
  const moov = Buffer.from(boxes.moov);
  const at = moov.indexOf("stco") + 8; // past the name, version and flags: the chunk count, then the offsets
  const moved = boxes.moov.length + boxes.free.length;
  for (let i = 0; i < moov.readUInt32BE(at); i++) moov.writeUInt32BE(moov.readUInt32BE(at + 4 + 4 * i) - moved, at + 4 + 4 * i);
  const free = Buffer.alloc(8 + pad);
  free.writeUInt32BE(free.length);
  free.write("free", 4);
  return Buffer.concat([boxes.ftyp, boxes.mdat, free, moov]);
}

for (const { name, pad } of [{ name: "tail-index.mp4", pad: 0 }, { name: "large.mp4", pad: 46_000_000 }]) {
  test(`chat apps get a copy of ${name} that starts at once`, async ({ page }) => {
    test.setTimeout(150_000);
    await signIn(page);
    const file = tailIndex(pad);
    // setInputFiles takes at most 50 MB from memory.
    await page.locator("[data-file-input]").setInputFiles({ name, mimeType: "video/mp4", buffer: file });
    const row = page.locator("[data-filelist] .app-result").first();
    await expect(row).toBeVisible({ timeout: 60_000 });
    const slug = new URL(await row.getByRole("link", { name: "Open" }).getAttribute("href")).pathname.slice(1);
    // The row says so until the copy is there.
    await expect(row.getByText("Preparing link preview")).toHaveCount(0, { timeout: 90_000 });

    const res = await page.request.get(`/${slug}`, { headers: { "User-Agent": "Mozilla/5.0 (compatible; Discordbot/2.0; +https://discordapp.com)" } });
    const html = await res.text();
    const url = new URL(`/${slug}/embed`, page.url());
    expect(html).toContain(`<meta property="og:video" content="${url}">`);
    expect(html).toContain('<meta property="og:video:width" content="320">');
    expect(html).toContain(`<meta property="og:image" content="${new URL(`/${slug}/thumb`, page.url())}">`);
    const copy = await page.request.get(url.pathname);
    expect(copy.headers()["content-type"]).toBe("video/mp4");
    const body = await copy.body();
    expect(body.length).toBeLessThan(5_000_000);
    expect(body.indexOf("moov")).toBeLessThan(body.indexOf("mdat"));

    // It plays, in the page that other sites frame; the download is the original.
    await page.goto(`/${slug}/player`);
    const video = page.locator("video");
    await expect(video).toHaveAttribute("src", url.href);
    await expect.poll(() => video.evaluate((v) => v.readyState)).toBeGreaterThan(0);
    expect(await video.evaluate((v) => [v.videoWidth, v.videoHeight, Math.round(v.duration)])).toEqual([320, 240, 4]);
    const head = await page.request.head(`/${slug}/download`);
    expect(Number(head.headers()["content-length"])).toBe(file.length);
  });
}
