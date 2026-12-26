// Album page tools for the owner. Rearrange shows the custom order and puts a
// drag handle on every tile (the kit Sortable: drag it, or focus it and use
// Space and the arrows) and Move earlier and Move later in its menu; Done
// takes them away again, so an order can only be changed while it is the one
// shown. A tile's menu also takes it out of the album. Both are
// POST /api/v1/albums/{id}/items. The member item itself is not
// changed. Removing asks first (the kit's data-confirm on the menu item);
// both changes say so with a toast when they worked and with a notice above
// the tiles when they did not. Rename (tile menu) changes the member's name
// in place: its title, or a file's name when it has no title, so what is
// renamed is what the tile shows; the album heading renames the album.
// Files dropped or pasted on the page upload (js/upload.js) with the owner's
// defaults. Each joins the album as it finishes, in the order they were
// picked (js/album-queue.js), and its tile comes from the page the server
// renders, in the order shown (js/album-sort.js).

import { pbGuardUnload, pbNoticeInto, pbToast } from "../vendor/patchbay/patchbay.mjs";
import { startRename } from "./inline-rename.js";
import { init as bind } from "./kit.js";
import { albumQueue } from "./album-queue.js";
import { albumSort, CUSTOM, place } from "./album-sort.js";
import { dropZone, notAdded, pasteZone, uploads } from "./upload.js";

const root = document.querySelector("[data-album]");
const list = root?.querySelector("[data-sortable]");
if (list) init(root, list);

function init(root, list) {
  const id = root.dataset.album;
  const members = () => [...list.querySelectorAll(":scope > [data-member]")];
  const ids = () => members().map((li) => Number(li.dataset.member));
  const orderIn = (ul) => (ul.dataset.albumOrder || "").split(",").filter(Boolean).map(Number);
  let saved = orderIn(list); // the custom order the server has, whatever order is shown
  let rearranging = false;

  // Changes go one at a time, in the order they were made.
  let last = Promise.resolve();
  function change(body) {
    last = last.then(() => post(body));
    return last;
  }

  async function post(body) {
    try {
      const res = await fetch(`/api/v1/albums/${id}/items`, {
        method: "POST",
        keepalive: true, // a file that is up still joins if the page is left now
        credentials: "same-origin",
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify(body),
      });
      if (res.ok) return null;
      const data = await res.json().catch(() => null);
      return data?.error || `Request failed (${res.status}).`;
    } catch {
      return "The server could not be reached.";
    }
  }

  // A failure stays above the tiles until it is dismissed or the next
  // change works.
  function fail(msg) {
    let box = root.querySelector("[data-album-error]");
    if (!box) {
      box = document.createElement("div");
      box.dataset.albumError = "";
      list.closest("[data-imageviewer]").before(box);
    }
    box.hidden = false;
    pbNoticeInto(box, { variant: "down", title: msg, dismissible: true });
  }
  const clearError = () => {
    const box = root.querySelector("[data-album-error]");
    if (!box) return;
    box.hidden = true;
    box.replaceChildren();
  };

  // Puts the tiles in the given order of member ids.
  function arrange(order) {
    const by = new Map(members().map((li) => [Number(li.dataset.member), li]));
    place(list, order.map((m) => by.get(m)).filter(Boolean));
  }

  // The first tile cannot move earlier, the last cannot move later.
  function syncMenus() {
    const all = members();
    all.forEach((li, i) => {
      const earlier = li.querySelector('[data-row-action="album-earlier"]');
      const later = li.querySelector('[data-row-action="album-later"]');
      if (earlier) earlier.disabled = i === 0;
      if (later) later.disabled = i === all.length - 1;
    });
  }

  // Saves the order on the page as the custom order; on failure the tiles go
  // back. Only while rearranging: any other time the page may be sorted.
  async function saveOrder() {
    if (!rearranging) return false;
    const order = ids();
    if (order.join() === saved.join()) return true;
    const err = await change({ order });
    if (err) {
      if (albumSort.current === CUSTOM) arrange(saved);
      fail(err);
    } else {
      // Members added or removed while it was being saved.
      saved = [...order.filter((m) => saved.includes(m)), ...saved.filter((m) => !order.includes(m))];
      clearError();
      pbToast({ status: "ok", title: "Order saved" });
    }
    syncMenus();
    return !err;
  }

  // The kit Sortable has moved a tile (drag, or the keyboard on its handle).
  list.addEventListener("pb:reorder", () => { saveOrder(); });

  list.addEventListener("click", async (e) => {
    const b = e.target instanceof Element ? e.target.closest("[data-row-action^='album-']") : null;
    if (!b) return;
    const li = b.closest("[data-member]");
    b.closest("[popover]")?.hidePopover();
    const menu = li.querySelector("[popovertarget]");
    if (b.dataset.rowAction === "album-rename") {
      renameTile(li, menu);
      return;
    }
    if (b.dataset.rowAction === "album-remove") {
      const member = Number(li.dataset.member);
      const err = await change({ remove: [member] });
      if (err) return fail(err);
      const name = li.querySelector(".pb-media__name")?.textContent || "The item";
      li.remove();
      clearError();
      saved = saved.filter((m) => m !== member);
      pbToast({ status: "ok", title: `Removed ${name} from the album` });
      if (!saved.length) return location.reload(); // the empty state
      syncMenus();
      return;
    }
    const all = members();
    const i = all.indexOf(li);
    const j = i + (b.dataset.rowAction === "album-earlier" ? -1 : 1);
    if (j < 0 || j >= all.length) return;
    if (j < i) list.insertBefore(li, all[j]);
    else all[j].after(li);
    await saveOrder();
    menu?.focus();
  });

  // ---- Rearrange ----

  const start = root.querySelector("[data-rearrange]");
  const stop = root.querySelector("[data-rearrange-done]");
  const sortTools = root.querySelector("[data-album-sort]");
  const handleOf = root.querySelector("template[data-rearrange-handle]");
  const movesOf = root.querySelector("template[data-rearrange-moves]");

  function addTools(li) {
    const handle = handleOf.content.firstElementChild.cloneNode(true);
    handle.setAttribute("aria-label", `Reorder ${li.querySelector(".pb-media__name")?.textContent || "item"}`);
    li.append(handle);
    li.querySelector('[data-row-action="album-rename"]')?.after(movesOf.content.cloneNode(true));
  }

  function removeTools(li) {
    for (const x of li.querySelectorAll(".pb-sort__handle, [data-row-action='album-earlier'], [data-row-action='album-later']")) x.remove();
  }

  function setRearranging(on) {
    rearranging = on;
    start.hidden = on;
    stop.hidden = !on;
    sortTools.hidden = on;
    members().forEach(on ? addTools : removeTools);
    syncMenus();
    (on ? stop : start).focus();
  }

  start.addEventListener("click", async () => {
    start.disabled = true;
    const { ok, doc } = await albumSort.set(CUSTOM);
    start.disabled = false;
    if (!ok || rearranging) return;
    if (doc) saved = orderIn(doc.querySelector("[data-album] [data-sortable]"));
    setRearranging(true);
  });
  stop.addEventListener("click", () => {
    // A tile picked up with Space and not put down goes back (the kit's Escape).
    list.querySelector("[data-grabbed] .pb-sort__handle")?.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    setRearranging(false);
  });

  // ---- Uploads ----

  const area = root.querySelector("[data-album-upload]");
  if (area) initUploads(area);

  function initUploads(area) {
    const zone = area.querySelector("[data-drop]");
    const queueBox = area.querySelector("[data-upq]");
    let added = []; // since the queue was last empty
    let failed = 0;
    let follow = false;

    const joining = albumQueue(change, {
      onAdded(item) {
        added.push(item);
        refresh(item);
      },
      onFailed(item, err) {
        failed++;
        fail(notAdded(failed === 1 ? item.name : `${failed} files`, failed, "the album", err));
      },
      onIdle: settle,
    });
    pbGuardUnload(null, () => joining.pending > 0);

    const send = uploads(zone, queueBox, {
      onUploaded: (item, _file, order) => joining.add(item, order),
      onSettled: settle,
    });
    const accept = (picked) => {
      if (!busy()) {
        if (failed) clearError();
        failed = 0;
      }
      follow = true;
      send(picked);
    };
    dropZone(zone, accept);
    pasteZone(accept);

    // The page scrolls to each new tile until the person scrolls or types.
    for (const type of ["wheel", "touchmove", "keydown", "pointerdown"]) {
      window.addEventListener(type, () => { follow = false; }, { passive: true });
    }

    const busy = () => queueBox.pbActive() > 0 || joining.pending > 0;

    // One toast for all of them, once nothing is left to send or add.
    function settle() {
      if (busy() || !added.length) return;
      const what = added.length === 1 ? added[0].name : `${added.length} files`;
      added = [];
      pbToast({ status: "ok", title: `Added ${what} to the album` });
      if (stale) refresh();
    }

    // The page is fetched once more if files joined while it was being
    // fetched, never once per file.
    let running = false;
    let again = false;
    let stale = false;
    let newest = null;
    async function refresh(item) {
      if (item) newest = item;
      again = true;
      if (running) return;
      running = true;
      while (again) {
        again = false;
        const target = newest;
        stale = !(await showNew());
        if (stale || !target || !follow || rearranging) continue;
        const smooth = !matchMedia("(prefers-reduced-motion: reduce)").matches;
        list.querySelector(`:scope > [data-member="${target.id}"]`)?.scrollIntoView({ block: "nearest", behavior: smooth ? "smooth" : "auto" });
      }
      running = false;
      if (stale && !busy()) location.reload();
    }
  }

  // Puts the members the page does not have yet among its tiles, in the order
  // shown, and brings the album's cover and details up to date. It resolves
  // to false when the page could not be fetched.
  async function showNew() {
    let doc;
    let sort;
    await last; // an order being saved is in the page then
    do {
      sort = albumSort.current;
      doc = await albumSort.page();
      if (!doc) return false;
    } while (sort !== albumSort.current);
    const fresh = doc.querySelector("[data-album] [data-sortable]");
    const have = new Set(ids());
    const tiles = [...fresh.querySelectorAll(":scope > [data-member]")]; // new ones move out of the fetched page
    for (const li of tiles) {
      if (have.has(Number(li.dataset.member))) continue;
      list.append(li);
      if (rearranging) addTools(li);
      bind(li);
      globalThis.htmx?.process(li); // a preview still being made polls
    }
    const order = orderIn(fresh);
    if (rearranging) {
      // A move may be under way: leave the tiles, and the new ones last.
      saved = [...saved, ...order.filter((m) => !saved.includes(m))];
    } else {
      saved = order;
      arrange(tiles.map((li) => Number(li.dataset.member)));
    }
    root.querySelector("[data-album-empty]")?.remove();
    root.querySelector("[data-album-body]").hidden = false;
    const head = root.querySelector(".app-album-head");
    const freshHead = doc.querySelector(".app-album-head");
    head.querySelector(".app-album-cover")?.remove();
    const cover = freshHead?.querySelector(".app-album-cover");
    if (cover) head.prepend(cover);
    const details = freshHead?.querySelector("dl");
    if (details) head.querySelector("dl").replaceWith(details);
    bind(head); // the details' relative time
    syncMenus();
    return true;
  }
}

// renameTile opens the rename field in place of the tile's name. A saved
// name reaches every place the tile names its item.
function renameTile(li, menu) {
  const head = li.querySelector(".app-mtile__head");
  const link = head?.querySelector(".pb-media__name");
  if (!link) return;
  const field = li.dataset.renameField;
  startRename(head, {
    url: `/api/v1/items/${li.dataset.member}`,
    field,
    value: li.dataset.renameValue,
    label: `Rename ${link.textContent}`,
    hide: [link, head.querySelector(".app-mtile__dl")].filter(Boolean),
    onSaved: (data) => {
      const name = data.name || link.textContent;
      li.dataset.renameValue = data[field] ?? "";
      if (field === "title" && !data.title && data.kind === "file") {
        // A cleared title shows the file name again; rename that next time.
        li.dataset.renameField = "filename";
        li.dataset.renameValue = data.filename || "";
      }
      link.textContent = name;
      link.title = name;
      const frame = li.querySelector(".pb-media__frame");
      if (frame) {
        frame.dataset.name = name;
        frame.setAttribute("aria-label", name);
      }
      li.querySelector(".app-mtile__dl")?.setAttribute("aria-label", `Download ${name}`);
      li.querySelector(".pb-sort__handle")?.setAttribute("aria-label", `Reorder ${name}`);
      const remove = li.querySelector('[data-row-action="album-remove"]');
      if (remove) remove.dataset.confirm = `Remove ${name} from this album?`;
      menu?.setAttribute("aria-label", menu.getAttribute("aria-label")?.replace(/ for .*$/, ` for ${name}`) || "");
      pbToast({ status: "ok", title: `Renamed to ${name}` });
      menu?.focus();
    },
  });
}
