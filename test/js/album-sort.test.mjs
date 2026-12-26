// The album page's order: what goes in the URL, and moving tiles
// (js/album-sort.js).
import { test } from "node:test";
import assert from "node:assert/strict";

import { albumSort, joinSort, place, sortURL, splitSort } from "../../internal/web/static/js/album-sort.js";

test("a sort is a key and a direction", () => {
  assert.deepEqual(splitSort("name-desc"), { key: "name", desc: true });
  assert.deepEqual(splitSort("custom"), { key: "custom", desc: false });
  assert.equal(joinSort("size", true), "size-desc");
  assert.equal(joinSort("size", false), "size");
});

test("an order other than the default goes in the URL beside the view", () => {
  assert.equal(sortURL("https://snap.test/abc?view=list", "name-desc", "custom"), "/abc?view=list&sort=name-desc");
  assert.equal(sortURL("https://snap.test/abc?sort=name#x", "custom", "custom"), "/abc#x");
  assert.equal(sortURL("https://snap.test/abc", "custom", "name"), "/abc?sort=custom");
});

test("a page without the control has no albumSort", () => {
  assert.equal(albumSort, null);
});

test("place moves only what is out of place", () => {
  const nodes = {};
  const list = {
    kids: [],
    moved: [],
    get firstElementChild() { return this.kids[0] ?? null; },
    insertBefore(n, at) {
      this.moved.push(n.id);
      this.kids = this.kids.filter((k) => k !== n);
      this.kids.splice(at ? this.kids.indexOf(at) : this.kids.length, 0, n);
    },
  };
  for (const id of "abcd") {
    nodes[id] = { id, get nextElementSibling() { return list.kids[list.kids.indexOf(this) + 1] ?? null; } };
    list.kids.push(nodes[id]);
  }
  const order = (s) => [...s].map((id) => nodes[id]);
  const now = () => list.kids.map((k) => k.id).join("");

  place(list, order("abcd"));
  assert.deepEqual(list.moved, []);
  place(list, order("dabc"));
  assert.equal(now(), "dabc");
  assert.deepEqual(list.moved, ["d"]);
  place(list, order("cbad"));
  assert.equal(now(), "cbad");
  place(list, []);
  assert.equal(now(), "cbad");
});
