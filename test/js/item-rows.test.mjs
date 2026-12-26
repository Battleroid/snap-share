// The type word beside a row's size comes from the server (list_type).
import { test } from "node:test";
import assert from "node:assert/strict";

import { TYPE_WORDS, typeWord, processingAttrs, linkPreview } from "../../internal/web/static/js/item-rows.js";

test("a row shows the type word the server gave it", () => {
  for (const w of TYPE_WORDS) assert.equal(typeWord({ list_type: w, type: "image/png", name: "a.png" }), w);
});

test("an unknown or missing word is other, never an extension", () => {
  assert.equal(typeWord({ type: "image/png", name: "a.png" }), "other");
  assert.equal(typeWord({ list_type: "png" }), "other");
});

test("the processing marker polls its own item's fragment every 5 s", () => {
  const a = processingAttrs({ id: 42 });
  assert.deepEqual(a, { "hx-get": "/dashboard/items/42/media?as=lead", "hx-trigger": "every 5s", "hx-swap": "outerHTML" });
  // Nothing that runs script: no inline handlers, no hx-on.
  assert.deepEqual(Object.keys(a).filter((k) => /^(on|hx-on|data-hx-on)/.test(k)), []);
});

test("the link preview note stays until the item's copy is ready", async (t) => {
  let removed = false;
  const answers = [{ ok: true, status: 200, body: { link_preview: "pending" } }, null, { ok: true, status: 200, body: {} }];
  let asked = 0;
  t.mock.method(globalThis, "fetch", async (url) => {
    assert.equal(url, "/api/v1/items/7");
    const a = answers[asked++];
    if (!a) throw new Error("offline");
    return { ok: a.ok, status: a.status, json: async () => a.body };
  });
  globalThis.document = { createElement: () => ({ isConnected: true, setAttribute() {}, remove() { removed = true; } }) };
  t.after(() => { delete globalThis.document; });
  const note = linkPreview({ id: 7 }, { every: 1 });
  assert.match(note.textContent, /link preview/);
  while (!removed) await new Promise((r) => setTimeout(r, 1));
  assert.equal(asked, 3);
});

test("the link preview note stops asking once its row is gone", async (t) => {
  const f = t.mock.method(globalThis, "fetch", async () => ({ ok: true, status: 200, json: async () => ({ link_preview: "pending" }) }));
  globalThis.document = { createElement: () => ({ isConnected: false, setAttribute() {}, remove() {} }) };
  t.after(() => { delete globalThis.document; });
  linkPreview({ id: 7 }, { every: 1 });
  await new Promise((r) => setTimeout(r, 20));
  assert.equal(f.mock.callCount(), 0);
});
