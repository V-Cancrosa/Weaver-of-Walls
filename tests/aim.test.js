import { test } from "node:test";
import assert from "node:assert/strict";
import { along, nearestWall, onPolyline, placeOnWall, toSegment } from "../scripts/canvas/aim.js";

test("distance to a segment and position along it", () => {
  assert.deepEqual(toSegment([50, 10], [0, 0], [100, 0]), { dist: 10, t: 50, L: 100 });
  assert.equal(toSegment([-30, 40], [0, 0], [100, 0]).dist, 50, "clamped to the end");
  assert.deepEqual(along([0, 0], [0, 200], 50), [0, 50]);
});

test("the nearest wall within tolerance", () => {
  const walls = [{ id: "a", c: [0, 0, 100, 0] }, { id: "b", c: [0, 20, 100, 20] }];
  assert.equal(nearestWall(walls, [50, 14], 10).wall.id, "b");
  assert.equal(nearestWall(walls, [50, 60], 10), null);
});

test("an opening sits centred on the pointer, kept inside the wall", () => {
  assert.deepEqual(placeOnWall([0, 0], [400, 0], [200, 5], { width: 1, gridSize: 100 }), { at: [200, 0], a: [150, 0], b: [250, 0] });
  assert.deepEqual(placeOnWall([0, 0], [400, 0], [20, 0], { width: 2, gridSize: 100 }), { at: [100, 0], a: [0, 0], b: [200, 0] });
  assert.equal(placeOnWall([0, 0], [100, 0], [50, 0], { width: 2, gridSize: 100 }), null, "too wide");
});

test("with grid snapping the opening starts on a grid line", () => {
  const snap = ([x, y]) => [Math.round(x / 100) * 100, Math.round(y / 100) * 100];
  assert.deepEqual(placeOnWall([0, 0], [400, 0], [230, 0], { width: 1, gridSize: 100, snap }), { at: [250, 0], a: [200, 0], b: [300, 0] });
});

test("full width covers the whole wall", () => {
  assert.deepEqual(placeOnWall([0, 0], [300, 0], [40, 0], { width: "full", gridSize: 100 }), { at: [150, 0], a: [0, 0], b: [300, 0] });
});

test("hitting an open polyline", () => {
  const line = [[0, 0], [100, 0], [100, 100]];
  assert.equal(onPolyline(line, [104, 50], 10), true);
  assert.equal(onPolyline(line, [50, 50], 10), false, "no closing edge");
});
