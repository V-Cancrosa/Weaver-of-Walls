import { test } from "node:test";
import assert from "node:assert/strict";
import { loadClipper } from "./foundry-mock.js";
import { rectPoints, difference, normalize, containsPolygon, pieceArea } from "../scripts/geometry/shapes.js";

const C = loadClipper();
const rect = (x0, y0, x1, y1) => rectPoints(x0, y0, x1, y1);

test("rectPoints accepts corners in any order", () => {
  const pts = rectPoints(10, 10, 0, 0);
  assert.equal(pts.length, 4);
  const xs = pts.map(p => p[0]).sort((a, b) => a - b);
  const ys = pts.map(p => p[1]).sort((a, b) => a - b);
  assert.deepEqual([xs[0], xs[3], ys[0], ys[3]], [0, 10, 0, 10]);
});

test("difference: overlap removed, one piece", () => {
  const pieces = difference(rect(0, 0, 200, 100), [rect(100, 0, 300, 200)], C);
  assert.equal(pieces.length, 1);
  assert.equal(pieceArea(pieces[0]), 10000);
  assert.deepEqual(pieces[0].holes, []);
});

test("difference: fully covered subject leaves nothing", () => {
  assert.deepEqual(difference(rect(10, 10, 20, 20), [rect(0, 0, 100, 100)], C), []);
});

test("difference: a clip in the middle makes a hole", () => {
  const pieces = difference(rect(0, 0, 300, 300), [rect(100, 100, 200, 200)], C);
  assert.equal(pieces.length, 1);
  assert.equal(pieces[0].holes.length, 1);
  assert.equal(pieceArea(pieces[0]), 90000 - 10000);
});

test("difference: a band cut across splits into two pieces", () => {
  const pieces = difference(rect(0, 0, 300, 100), [rect(100, -50, 200, 150)], C);
  assert.equal(pieces.length, 2);
  assert.deepEqual(pieces.map(pieceArea).sort(), [10000, 10000]);
});

test("normalize splits a bow-tie without throwing", () => {
  const pieces = normalize([[0, 0], [100, 100], [100, 0], [0, 100]], C);
  assert.equal(pieces.length, 2);
  for (const p of pieces) assert.equal(p.outer.length, 3);
});

test("containsPolygon", () => {
  assert.equal(containsPolygon(rect(0, 0, 300, 300), rect(100, 100, 200, 200), C), true);
  assert.equal(containsPolygon(rect(0, 0, 300, 300), rect(0, 100, 100, 200), C), true, "touching an edge from inside");
  assert.equal(containsPolygon(rect(0, 0, 300, 300), rect(250, 100, 350, 200), C), false);
});
