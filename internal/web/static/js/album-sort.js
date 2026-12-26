// The album page's order: the Sort select and the direction switch
// ([data-album-sort]). The server sorts, so a change fetches the page in the
// new order and moves the tiles to match; nothing reloads, and uploads carry
// on. A visitor's choice goes in the URL (?sort=name-desc). The owner's
// (data-album-sort-save) is the album's default, and goes back with a toast
// if that fails. It never changes the custom order.
//
// album-view.js and album.js both import this, so it is one instance; it is
// not a page script of its own.

import { pbToast } from "../vendor/patchbay/patchbay.mjs";

export const CUSTOM = "custom";

// splitSort and joinSort take "name-desc" apart and put it together.
export const splitSort = (sort) => ({ key: sort.replace(/-desc$/, ""), desc: sort.endsWith("-desc") });
export const joinSort = (key, desc) => (desc ? `${key}-desc` : key);

// sortURL is href with ?sort= set for sort, or removed when it is def.
export function sortURL(href, sort, def) {
  const u = new URL(href);
  if (sort === def) u.searchParams.delete("sort");
  else u.searchParams.set("sort", sort);
  return u.pathname + u.search + u.hash;
}

// place puts the children of list in the order of nodes, moving only those
// that are out of place (a moved node loses focus and restarts its media).
export function place(list, nodes) {
  let at = nodes.length ? list.firstElementChild : null;
  for (const n of nodes) {
    if (n === at) at = at.nextElementSibling;
    else list.insertBefore(n, at);
  }
}

const root = globalThis.document?.querySelector("[data-album-sort]");
const list = root && document.querySelector(".app-album-grid");

// albumSort is null on a page without the control. current is the order
// shown; set(sort) changes it and resolves to { ok, doc }, where doc is the
// page it fetched (null when nothing changed); page() fetches the page in the
// current order; arrange(ids) moves the tiles.
export const albumSort = root && list ? init(root, list) : null;

function init(root, list) {
  const select = root.querySelector("select");
  const dirs = [...root.querySelectorAll("input[name=album-dir]")];
  const save = root.dataset.albumSortSave;
  let def = root.dataset.albumSortDefault || CUSTOM;
  let current = root.dataset.albumSort || def;
  let last = 0;
  let queue = Promise.resolve();

  const show = (sort) => {
    const { key, desc } = splitSort(sort);
    select.value = key;
    for (const d of dirs) d.checked = d.value === (desc ? "desc" : "asc");
  };

  async function load(sort) {
    try {
      const u = new URL(location.href);
      u.searchParams.set("sort", sort);
      u.hash = "";
      const res = await fetch(u, { credentials: "same-origin" });
      if (!res.ok) return null;
      const doc = new DOMParser().parseFromString(await res.text(), "text/html");
      return doc.querySelector("[data-album]") ? doc : null;
    } catch {
      return null;
    }
  }

  async function store(sort) {
    try {
      const res = await fetch(save, {
        method: "PUT",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify({ sort }),
      });
      if (res.ok) return null;
      return (await res.json().catch(() => null))?.error || `Request failed (${res.status}).`;
    } catch {
      return "The server could not be reached.";
    }
  }

  function arrange(ids) {
    const by = new Map([...list.querySelectorAll(":scope > [data-member]")].map((li) => [li.dataset.member, li]));
    place(list, ids.map((id) => by.get(String(id))).filter(Boolean));
  }

  async function change(sort) {
    if (sort === current && (!save || sort === def)) return { ok: true, doc: null };
    const back = (msg) => {
      show(current);
      pbToast({ status: "down", title: msg });
      return { ok: false, doc: null };
    };
    const doc = await load(sort);
    if (!doc) return back("The items could not be sorted: the server could not be reached.");
    if (save && sort !== def) {
      const err = await store(sort);
      if (err) return back(`The order was not saved: ${err}`);
      def = sort;
      const { key, desc } = splitSort(sort);
      const label = [...select.options].find((o) => o.value === key)?.textContent || key;
      pbToast({ status: "ok", title: `Visitors now start in ${key === CUSTOM ? label : `order of ${label}`}${desc ? ", descending" : ""}` });
    }
    current = sort;
    arrange([...doc.querySelectorAll("[data-album] [data-member]")].map((li) => li.dataset.member));
    history.replaceState(history.state, "", sortURL(location.href, sort, def));
    return { ok: true, doc };
  }

  // Changes run one after the other; one that is no longer the last is skipped.
  function set(sort) {
    const n = ++last;
    show(sort);
    const run = queue.then(() => (n === last ? change(sort) : { ok: false, doc: null }));
    queue = run.catch(() => {});
    return run;
  }

  root.addEventListener("change", () => {
    set(joinSort(select.value, dirs.some((d) => d.checked && d.value === "desc")));
  });
  show(current); // a browser may restore an older choice on reload

  return { get current() { return current; }, set, page: () => load(current), arrange };
}
