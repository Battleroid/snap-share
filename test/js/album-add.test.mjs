// Tests the Add to album dialog's choice (js/album-add.js).
import { test } from "node:test";
import assert from "node:assert/strict";

import { albumChange, syncAlbum } from "../../internal/web/static/js/album-add.js";

const form = (album, title = "") => {
  const field = { hidden: false };
  return { field, elements: { album_id: { value: album }, title: { value: title } }, querySelector: () => field };
};

test("an existing album is add_to_album, New album is new_album with its name", () => {
  assert.deepEqual(albumChange(form("42", "ignored")), { action: "add_to_album", params: { album_id: 42 } });
  assert.deepEqual(albumChange(form("new", "Trip")), { action: "new_album", params: { title: "Trip" } });
});

test("the name field shows only for a new album", () => {
  const f = form("42");
  syncAlbum(f);
  assert.equal(f.field.hidden, true);
  f.elements.album_id.value = "new";
  syncAlbum(f);
  assert.equal(f.field.hidden, false);
});
