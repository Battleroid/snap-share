// The admin lists' filter bar (_partials/list.html): the kit's QueryFilter
// over a plain GET form. Without script the form has one text field named q.
// Here the kit turns that text into chips, and a hidden field named q carries
// them; the form is submitted (htmx swaps #list-results) whenever they change.

import { pbAnnounce } from "../vendor/patchbay/patchbay.mjs";

const quote = (v) => (v === "" || /\s/.test(v) ? `"${v.replace(/"/g, "")}"` : v.replace(/"/g, ""));

// serialize writes the kit's tokens as the text they were parsed from. Free
// text is quoted when it would otherwise read as several words or a filter.
export function serialize(tokens) {
  return tokens.map((t) => {
    if (t.text == null) return `${t.not ? "-" : ""}${t.key}${t.op}${quote(t.value)}`;
    return /[\s:<>]/.test(t.text) ? `"${t.text.replace(/"/g, "")}"` : t.text;
  }).join(" ");
}

// prepare readies the bars under root for the kit's qf hook, which must run
// after it: the field's text becomes the starting filters, and the hidden
// field takes its name.
export function prepare(root) {
  for (const el of root.querySelectorAll("[data-listfilter]:not([data-ready])")) {
    el.dataset.ready = "";
    const input = el.querySelector("input[name=q]");
    const form = input.form;
    const hidden = document.createElement("input");
    hidden.type = "hidden";
    hidden.name = "q";
    hidden.value = input.value;
    el.append(hidden);
    el.dataset.value = input.value;
    input.removeAttribute("name");
    input.value = "";

    const clear = form.querySelector("[data-listfilter-clear]");
    form.querySelector("[data-listfilter-button]").hidden = true;
    const example = input.placeholder;
    let applied = null;
    // The kit fires while it still holds the typed text, and also when a chip
    // goes back into the field to be edited: look once it is done, and leave
    // a half-edited filter alone.
    const sync = () => setTimeout(() => {
      const now = serialize(el.pbTokens());
      clear.hidden = !now;
      input.placeholder = now ? "" : example; // beside chips it would read as more filters
      if (applied === null) { // the starting filters
        applied = now;
        return;
      }
      if (now === applied || input.value.trim()) return;
      applied = hidden.value = now;
      form.requestSubmit();
    });
    el.addEventListener("pb:change", sync);
    if (!hidden.value) applied = "";
    clear.addEventListener("click", () => { input.value = ""; el.pbSet(""); input.focus(); });
  }
}

if (typeof document !== "undefined") {
  document.addEventListener("change", (e) => {
    if (e.target.matches?.("[data-listfilter-sort]")) e.target.form?.requestSubmit();
  });
  // Say how many rows are left; the count itself is in the table's foot.
  document.addEventListener("htmx:afterSettle", (e) => {
    if (e.target.id !== "list-results") return;
    const count = e.target.querySelector(".pb-table__foot > span");
    if (count) pbAnnounce(count.textContent);
  });
}
