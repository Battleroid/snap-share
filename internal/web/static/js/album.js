// Album page tools for the owner: reorder the members (the kit Sortable:
// drag a tile's handle, or focus it and use Space and the arrows; each
// tile's menu has Move earlier and Move later too) or take one out of the
// album (POST /api/v1/albums/{id}/items). The member item itself is not
// changed. Removing asks first (the kit's data-confirm on the menu item);
// both changes say so with a toast when they worked and with a notice above
// the tiles when they did not. Rename (tile menu) changes the member's name
// in place: its title, or a file's name when it has no title, so what is
// renamed is what the tile shows; the album heading renames the album.
// Files dropped on the page upload (js/upload.js) with the owner's defaults;
// once all are up they join the album in the order they were picked, and
// their tiles come from the page the server renders.

import { pbNoticeInto, pbToast } from "../vendor/patchbay/patchbay.mjs";
import { startRename } from "./inline-rename.js";
import { init as bind } from "./kit.js";
import { dropZone, uploads } from "./upload.js";

const root = document.querySelector("[data-album]");
const list = root?.querySelector("[data-sortable]");
if (list) init(root, list);

function init(root, list) {
  const id = root.dataset.album;
  const members = () => [...list.querySelectorAll(":scope > [data-member]")];
  const ids = () => members().map((li) => Number(li.dataset.member));
  let saved = ids(); // the order the server has

  async function change(body) {
    try {
      const res = await fetch(`/api/v1/albums/${id}/items`, {
        method: "POST",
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
    for (const m of order) if (by.has(m)) list.append(by.get(m));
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

  // Saves the order on the page; on failure the tiles go back.
  async function saveOrder() {
    const order = ids();
    if (order.join() === saved.join()) return true;
    const err = await change({ order });
    if (err) {
      arrange(saved);
      fail(err);
    } else {
      saved = order;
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
  syncMenus();

  const area = root.querySelector("[data-album-upload]");
  if (area) {
    const zone = area.querySelector("[data-drop]");
    let batch = []; // uploaded, not in the album yet
    dropZone(zone, uploads(zone, area.querySelector("[data-upq]"), {
      onUploaded: (item, _file, order) => { batch.push({ item, order }); },
      onSettled: () => {
        const add = batch.sort((a, b) => a.order - b.order).map((b) => b.item);
        batch = [];
        if (add.length) addUploaded(add);
      },
    }));
  }

  async function addUploaded(added) {
    const err = await change({ add: added.map((i) => i.id) });
    const one = added.length === 1;
    const what = one ? added[0].name : `${added.length} files`;
    if (err) return fail(`${what} uploaded, but not added to the album: ${err} ${one ? "It is" : "They are"} in Items.`);
    clearError();
    pbToast({ status: "ok", title: `Added ${what} to the album` });
    await showNew();
  }

  // Puts the members the page does not have yet after its tiles, and brings
  // the album's cover and details up to date.
  async function showNew() {
    let doc;
    try {
      const res = await fetch(location.href, { credentials: "same-origin" });
      if (!res.ok) throw new Error();
      doc = new DOMParser().parseFromString(await res.text(), "text/html");
    } catch {
      location.reload();
      return;
    }
    const have = new Set(ids());
    for (const li of doc.querySelectorAll("[data-album] [data-sortable] > [data-member]")) {
      if (have.has(Number(li.dataset.member))) continue;
      list.append(li);
      bind(li);
      globalThis.htmx?.process(li); // a preview still being made polls
    }
    saved = ids();
    root.querySelector("[data-album-empty]")?.remove();
    root.querySelector("[data-album-body]").hidden = false;
    const head = root.querySelector(".app-album-head");
    const fresh = doc.querySelector(".app-album-head");
    head.querySelector(".app-album-cover")?.remove();
    const cover = fresh?.querySelector(".app-album-cover");
    if (cover) head.prepend(cover);
    const details = fresh?.querySelector("dl");
    if (details) head.querySelector("dl").replaceWith(details);
    bind(head); // the details' relative time
    syncMenus();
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
