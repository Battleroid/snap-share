// The kit's behaviours (vendor/patchbay/patchbay.mjs) for every page, bound
// with the hooks snap leaves out. app.js runs init(document) on load and
// init(el) on htmx:load; scripts that add markup (composer.js) call init(el)
// too. pbInit binds each element once, so a second call on the same markup
// does nothing.

import pbInit from "../vendor/patchbay/patchbay.mjs";
import { prepare } from "./listfilter.js";

// Hooks snap does not take from the kit:
//   table      tables sort and select on the server (dashboard.js, admin)
//   inbox      inbox.js binds the bell and the page itself, with the
//              server's unread count (the bare hook would show the empty
//              panel's zero until then)
export const SKIP = ["table", "inbox"];

// narrowColumns hides the columns of a kit TableTools table that its box is
// too narrow for: a column's "min" is the table width in rem it needs. It is
// set before the kit reads the columns, so the Columns menu shows them as off
// and can turn them back on. A row's expanded detail has the values either way.
export function narrowColumns(columns, rem) {
  return columns.map((c) => (c.min && rem < c.min ? { ...c, hidden: true } : c));
}

function fitTables(root) {
  const rem = parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
  for (const el of root.querySelectorAll("[data-dt]:not([data-fit])")) {
    let data = el.querySelector('script[type="application/json"]');
    if (!data && el.dataset.table) {
      // htmx drops every script from what it swaps in, so a table inside a
      // swap carries its JSON in an attribute; the kit reads it from a block.
      data = document.createElement("script");
      data.type = "application/json";
      data.textContent = el.dataset.table;
      el.removeAttribute("data-table");
      el.append(data);
    }
    if (!data || !el.clientWidth) continue;
    el.dataset.fit = "";
    const t = JSON.parse(data.textContent);
    data.textContent = JSON.stringify({ ...t, columns: narrowColumns(t.columns, el.clientWidth / rem) });
  }
}

// init binds the kit hooks under root.
export function init(root = document) {
  fitTables(root);
  prepare(root);
  pbInit(root, { skip: SKIP });
}
