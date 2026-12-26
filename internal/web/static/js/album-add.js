// The Add to album dialog (_partials/album-add.html), used by the dashboard
// and the item page: the name field shows while "New album" is chosen, and
// albumChange reads the form as a bulk action (POST /api/v1/items/bulk).

export function syncAlbum(form) {
  form.querySelector("[data-album-new]").hidden = form.elements.album_id.value !== "new";
}

export function albumChange(form) {
  const { album_id: album, title } = form.elements;
  if (album.value === "new") return { action: "new_album", params: { title: title.value } };
  return { action: "add_to_album", params: { album_id: Number(album.value) } };
}

globalThis.document?.addEventListener("change", (e) => {
  if (e.target instanceof Element && e.target.matches("[data-album-select]")) syncAlbum(e.target.form);
});
