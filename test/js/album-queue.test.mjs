// Files join the album as they finish, in the order they were picked
// (js/album-queue.js).
import { test } from "node:test";
import assert from "node:assert/strict";

import { albumQueue, beforeID } from "../../internal/web/static/js/album-queue.js";

const item = (id) => ({ id, name: `${id}.txt` });

// album applies what a queue sends the way the server does.
function album(ids = [], fail = () => null) {
  return {
    ids,
    sent: [],
    async send(body) {
      this.sent.push(body);
      await new Promise((r) => setTimeout(r));
      const err = fail(body);
      if (err) return err;
      const at = this.ids.indexOf(body.before);
      this.ids.splice(at < 0 ? this.ids.length : at, 0, ...body.add);
      return null;
    },
  };
}

// run adds [id, order] pairs in the order they finish and waits for the queue.
const run = (al, pairs, opts = {}) => new Promise((resolve) => {
  const q = albumQueue((b) => al.send(b), { ...opts, onIdle: () => resolve(q) });
  for (const [id, order] of pairs) q.add(item(id), order);
});

test("the next picked file that is already in is what a file goes in front of", () => {
  const placed = [{ item: item(10), order: 1 }, { item: item(40), order: 4 }, { item: item(30), order: 3 }];
  assert.equal(beforeID(placed, 2), 30);
  assert.equal(beforeID(placed, 5), 0);
  assert.equal(beforeID([], 1), 0);
});

test("files that finish out of turn end up in picked order, after what was there", async () => {
  const al = album([7, 8]);
  await run(al, [[2, 2], [1, 1], [4, 4], [3, 3]]);
  assert.deepEqual(al.ids, [7, 8, 1, 2, 3, 4]);
  assert.deepEqual(al.sent[0], { add: [2] });
  assert.deepEqual(al.sent[1], { add: [1], before: 2 });
});

test("files already placed count, so a late one still goes among them", async () => {
  const al = album([1, 3]);
  await run(al, [[2, 2]], { placed: [{ item: item(1), order: 1 }, { item: item(3), order: 3 }] });
  assert.deepEqual(al.ids, [1, 2, 3]);
});

test("a failed add is reported with its place, and the others go on", async () => {
  const al = album([], (b) => (b.add[0] === 2 ? "No." : null));
  const failed = [];
  const added = [];
  const q = await run(al, [[1, 1], [2, 2], [3, 3]], { onAdded: (i) => added.push(i.id), onFailed: (i, err, order) => failed.push([i.id, err, order]) });
  assert.deepEqual(added, [1, 3]);
  assert.deepEqual(failed, [[2, "No.", 2]]);
  assert.equal(q.pending, 0);
});

test("pending counts what has not joined yet", async () => {
  const al = album();
  let q;
  await new Promise((resolve) => {
    q = albumQueue((b) => al.send(b), { onIdle: resolve });
    q.add(item(1), 1);
    q.add(item(2), 2);
    assert.equal(q.pending, 2);
  });
  assert.equal(q.pending, 0);
});
