// The admin filter bar writes the kit's chips back as the text the server parses.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

// listfilter.js imports the kit, which needs a browser; serialize needs neither.
const src = readFileSync(new URL("../../internal/web/static/js/listfilter.js", import.meta.url), "utf8");
const body = src.match(/const quote = .*\n/)[0] + src.match(/export (function serialize[\s\S]*?\n})/)[1];
const serialize = new Function(`${body}; return serialize;`)();

test("tokens become filter text, quoted where it is needed", () => {
  assert.equal(serialize([]), "");
  assert.equal(serialize([
    { key: "owner", op: ":", value: "casey", not: true },
    { key: "size", op: ">", value: "100mb" },
    { key: "owner", op: ":", value: "two words" },
    { text: "plain" }, { text: "two words" }, { text: "kind:video" },
  ]), '-owner:casey size>100mb owner:"two words" plain "two words" "kind:video"');
});
