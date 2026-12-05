import { test } from "node:test";
import assert from "node:assert/strict";
import { snapPoint } from "../scripts/geometry/snapping.js";

const grid50 = ([x, y]) => [Math.round(x / 50) * 50, Math.round(y / 50) * 50];
const base = { gridSnap: grid50, lines: [], vertices: [], tolerance: 12.5 };

test("near a vertical wall line: x sticks to the line exactly, y follows the grid", () => {
  const r = snapPoint([203, 57], { ...base, lines: [[[200, 0], [200, 400]]] });
  assert.deepEqual(r, { point: [200, 50], snappedTo: "line" });
});

test("the line holds even far from the wall itself (aligning with a neighbour)", () => {
  const r = snapPoint([196, 980], { ...base, lines: [[[200, 0], [200, 400]]] });
  assert.deepEqual(r.point, [200, 1000]);
});

test("near two lines: their crossing", () => {
  const r = snapPoint([205, 395], { ...base, lines: [[[200, 0], [200, 400]], [[0, 400], [400, 400]]] });
  assert.deepEqual(r, { point: [200, 400], snappedTo: "lines" });
});

test("near a vertex: the vertex wins", () => {
  const r = snapPoint([131, 77], { ...base, vertices: [[133, 71]], lines: [[[133, 71], [133, 500]]] });
  assert.deepEqual(r, { point: [133, 71], snappedTo: "vertex" });
});

test("Shift (free): no snapping at all", () => {
  const r = snapPoint([203.4, 57.2], { ...base, lines: [[[200, 0], [200, 400]]], free: true });
  assert.deepEqual(r, { point: [203, 57], snappedTo: "none" });
});

test("gridless scene: lines still snap, otherwise nothing", () => {
  const opts = { ...base, gridSnap: () => null, lines: [[[200, 0], [200, 400]]] };
  assert.deepEqual(snapPoint([203, 57], opts), { point: [200, 57], snappedTo: "line" });
  assert.deepEqual(snapPoint([303, 57], opts), { point: [303, 57], snappedTo: "none" });
});

test("diagonal line: projection onto it", () => {
  const r = snapPoint([105, 95], { ...base, lines: [[[0, 0], [400, 400]]] });
  assert.deepEqual(r, { point: [100, 100], snappedTo: "line" });
});

test("far from everything: the grid", () => {
  assert.deepEqual(snapPoint([120, 80], base), { point: [100, 100], snappedTo: "grid" });
});
