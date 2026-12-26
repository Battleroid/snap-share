// albumQueue puts uploaded files in an album one by one as they finish, for
// the album page (album.js) and the composer (upload.js). Files upload two at
// a time, so one may finish before a file picked ahead of it: each is added
// in front of the next picked file that is already in, which keeps the album
// in the order the files were picked.

// beforeID is the id of the item an item picked at order goes in front of,
// among placed ({ item, order }): the next one picked after it. 0 is the end.
export function beforeID(placed, order) {
  let next = null;
  for (const p of placed) if (p.order > order && (!next || p.order < next.order)) next = p;
  return next ? next.item.id : 0;
}

// send(body) posts to the album's items and resolves to null, or to what went
// wrong. placed is what is in the album from these picks already. onAdded(item)
// and onFailed(item, error, order) follow each one; onIdle() runs when none is left.
export function albumQueue(send, { placed = [], onAdded = () => {}, onFailed = () => {}, onIdle = () => {} } = {}) {
  const done = [...placed];
  const waiting = [];
  let busy = false;

  async function run() {
    if (busy) return;
    busy = true;
    while (waiting.length) {
      const e = waiting.shift();
      const before = beforeID(done, e.order);
      const err = await send(before ? { add: [e.item.id], before } : { add: [e.item.id] });
      if (err) onFailed(e.item, err, e.order);
      else {
        done.push(e);
        onAdded(e.item);
      }
    }
    busy = false;
    onIdle();
  }

  return {
    add(item, order) {
      waiting.push({ item, order });
      run();
    },
    // pending counts the files that are not in the album yet.
    get pending() { return waiting.length + (busy ? 1 : 0); },
  };
}
