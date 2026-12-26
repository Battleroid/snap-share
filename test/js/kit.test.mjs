// narrowColumns picks the audit columns that start hidden in a narrow table.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

// kit.js imports the kit, which needs a browser; the function needs neither.
const src = readFileSync(new URL("../../internal/web/static/js/kit.js", import.meta.url), "utf8");
const body = src.match(/export (function narrowColumns[\s\S]*?\n})/)[1];
const narrowColumns = new Function(`${body}; return narrowColumns;`)();

test("columns the table is too narrow for start hidden, the rest are untouched", () => {
  const columns = [{ key: "at" }, { key: "actor", min: 38 }, { key: "ip", min: 80 }];
  const hidden = (rem) => narrowColumns(columns, rem).filter((c) => c.hidden).map((c) => c.key);
  assert.deepEqual(hidden(100), []);
  assert.deepEqual(hidden(80), []);
  assert.deepEqual(hidden(60), ["ip"]);
  assert.deepEqual(hidden(20), ["actor", "ip"]);
  assert.equal(columns[2].hidden, undefined);
});
