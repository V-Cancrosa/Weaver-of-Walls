import { test } from "node:test";
import assert from "node:assert/strict";
import { loadClipper } from "./foundry-mock.js";
import { rectPoints, pieceArea } from "../scripts/geometry/shapes.js";
import { levelKey, priorityOrder, computeShapes } from "../scripts/rooms/layout.js";

const C = loadClipper();
const room = (id, order, [x0, y0, x1, y1], levels = []) => ({
  id, name: id, order, levels, source: { kind: "rect", points: rectPoints(x0, y0, x1, y1) }, wall: {}, suppressed: []
});
const area = (shapes, id) => (shapes.get(id) ?? []).reduce((s, p) => s + pieceArea(p), 0);

test("levelKey sorts and joins; empty = all levels", () => {
  assert.equal(levelKey({ levels: ["b", "a"] }), "a|b");
  assert.equal(levelKey({ levels: [] }), "");
});

test("a newer room wraps around an older one (L shape)", () => {
  const s = computeShapes([room("A", 1, [0, 0, 200, 200]), room("B", 2, [100, 100, 300, 300])], C);
  assert.equal(area(s, "A"), 40000);
  assert.equal(area(s, "B"), 30000);
});

test("an edited room becomes newest and yields; the other grows back", () => {
  const s = computeShapes([room("A", 3, [0, 0, 200, 200]), room("B", 2, [100, 100, 300, 300])], C);
  assert.equal(area(s, "A"), 30000);
  assert.equal(area(s, "B"), 40000);
});

test("a room wholly inside another carves a cavity, whichever is older", () => {
  for (const [ho, co] of [[1, 2], [2, 1]]) {
    const s = computeShapes([room("H", ho, [0, 0, 400, 400]), room("C", co, [100, 100, 200, 200])], C);
    assert.equal(area(s, "C"), 10000);
    assert.equal(area(s, "H"), 160000 - 10000);
    assert.equal(s.get("H")[0].holes.length, 1);
  }
});

test("nested cavities: column in closet in hall", () => {
  const rooms = [room("H", 1, [0, 0, 600, 600]), room("C", 2, [100, 100, 400, 400]), room("K", 3, [200, 200, 300, 300])];
  assert.deepEqual(priorityOrder(rooms, C).map(r => r.id), ["K", "C", "H"]);
  const s = computeShapes(rooms, C);
  assert.equal(area(s, "K"), 10000);
  assert.equal(area(s, "C"), 90000 - 10000);
  assert.equal(area(s, "H"), 360000 - 90000);
});

test("rooms on different levels do not wrap", () => {
  const s = computeShapes([room("A", 1, [0, 0, 200, 200], ["L0"]), room("B", 2, [100, 100, 300, 300], ["L1"])], C);
  assert.equal(area(s, "B"), 40000);
});

test("identical sources: the newer room is left with nothing", () => {
  const s = computeShapes([room("A", 1, [0, 0, 200, 200]), room("B", 2, [0, 0, 200, 200])], C);
  assert.equal(area(s, "A"), 40000);
  assert.deepEqual(s.get("B"), []);
});
