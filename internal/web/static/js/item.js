// The item page: Edit opens the shared drawer (js/item-edit.js) with the
// item's JSON from the button, and a save reloads the page. The reload would
// lose the toast, so a save leaves a note in sessionStorage that the next
// load turns into the toast, as the dashboard's saves do. Add to album opens
// the shared dialog (js/album-add.js) and reloads the same way.

import { pbBusy, pbNoticeInto, pbToast } from "../vendor/patchbay/patchbay.mjs";
import { albumChange, syncAlbum } from "./album-add.js";
import { api } from "./api.js";
import { openEdit } from "./item-edit.js";
import "./inline-rename.js";

// A name changed in place shows in the heading, the crumbs and the drawer's
// copy of the item: reload, as Save in the drawer does.
document.addEventListener("app:renamed", () => location.reload());

const KEY = "snap-item-saved";

try {
  const note = sessionStorage.getItem(KEY);
  if (note !== null) {
    sessionStorage.removeItem(KEY);
    pbToast({ status: "ok", title: note });
  }
} catch {
  // storage unavailable: the page just updates
}

// reload shows the page again, then note as a toast.
function reload(note) {
  try {
    if (note) sessionStorage.setItem(KEY, note);
  } catch {
    // storage unavailable
  }
  location.reload();
}

document.addEventListener("click", (e) => {
  const b = e.target instanceof Element ? e.target.closest("[data-item-edit]") : null;
  if (!b) return;
  const item = JSON.parse(b.dataset.item);
  // data-item-edit="filename" is Rename: the drawer starts on the file name.
  openEdit(item, (_saved, state) => {
    reload(state?.partial ? "" : item.name ? `Saved ${item.name}.` : "Saved.");
  }, { focus: b.dataset.itemEdit || undefined });
});

const albumButton = document.querySelector("[data-item-album]");
const albumDialog = document.getElementById("item-album");
if (albumButton && albumDialog) {
  const form = albumDialog.querySelector("form");
  const error = albumDialog.querySelector("[data-error]");
  albumButton.addEventListener("click", () => {
    form.reset();
    syncAlbum(form);
    error.hidden = true;
    error.replaceChildren();
    albumDialog.showModal();
  });
  form.addEventListener("submit", async (e) => {
    if (e.submitter?.value === "cancel") return; // method=dialog closes it
    e.preventDefault();
    const { action, params } = albumChange(form);
    const picked = form.elements.album_id.selectedOptions[0].textContent;
    const submit = e.submitter || form.querySelector("button[type=submit]:not([value=cancel])");
    pbBusy(true, submit);
    const res = await api("POST", "/api/v1/items/bulk", { ids: [Number(albumButton.dataset.itemAlbum)], action, params });
    pbBusy(false, submit);
    if (!res.ok) {
      pbNoticeInto(error, { variant: "down", title: res.error });
      error.hidden = false;
      return;
    }
    albumDialog.close();
    const name = res.data.album?.name ?? picked;
    reload(res.data.count ? `Added to ${name}.` : `Already in ${name}.`);
  });
}
