import { test } from "node:test";
import assert from "node:assert/strict";
import { installFoundryMock, loadClipper } from "./foundry-mock.js";

test("I5: a click that turns into a drag does not throw away a polygon in progress", async () => {
  installFoundryMock();
  globalThis.foundry.canvas = { layers: { InteractionLayer: class {} } };
  globalThis.ui.controls = { tool: { name: "polygon" } };
  globalThis.canvas = { scene: { walls: [], grid: {} }, grid: { size: 100, isGridless: true }, stage: { scale: { x: 1 } } };
  const { getWeaverLayerClass } = await import("../scripts/canvas/weaver-layer.js");
  const Layer = getWeaverLayerClass();
  const layer = new Layer();
  const gesture = { tool: "polygon", points: [[0, 0], [100, 0]], cursor: null };
  layer.gesture = gesture;
  const event = { getLocalPosition: () => ({ x: 100, y: 100 }) };
  layer._onDragLeftStart(event);
  layer._onDragLeftMove(event);
  await layer._onDragLeftDrop(event);
  assert.equal(layer.gesture, gesture);
  assert.equal(layer.gesture.points.length, 2);
});

async function edgeLayer(scale = 1) {
  installFoundryMock({ isGM: true });
  globalThis.ClipperLib = loadClipper();
  globalThis.foundry.canvas = { layers: { InteractionLayer: class {} } };
  globalThis.ui.controls = { tool: { name: "edit" } };
  const room = { id: "r1", name: "R", order: 1, levels: [], source: { kind: "rect", points: [[0, 0], [200, 0], [200, 200], [0, 200]] }, wall: {}, suppressed: [] };
  globalThis.canvas = {
    scene: { walls: [], grid: {}, flags: { "weaver-of-walls": { rooms: [room] } }, getFlag: (m, k) => (k === "rooms" ? [room] : undefined) },
    grid: { size: 100, isGridless: true },
    stage: { scale: { x: scale } }
  };
  const { getWeaverLayerClass } = await import("../scripts/canvas/weaver-layer.js");
  const layer = new (getWeaverLayerClass())();
  layer.selected = "r1";
  return layer;
}

test("a corner is grabbed where the button went down, not where the drag was recognised", async () => {
  const layer = await edgeLayer(0.5);
  // Foundry starts a drag only after ~10 screen px of travel: at 50% zoom the pointer is
  // already 20+ scene px away from the corner the GM pressed on.
  const event = { getLocalPosition: () => ({ x: 30, y: 4 }), interactionData: { origin: { x: 3, y: 2 } } };
  layer._onDragLeftStart(event);
  assert.equal(layer.gesture?.tool, "vertex");
  assert.equal(layer.gesture.index, 0);
});

test("a corner handle can be grabbed within a few screen pixels even when zoomed out", async () => {
  const layer = await edgeLayer(0.25);
  // 40 scene px = 10 screen px at 25% zoom: beyond grid/4, still on the drawn handle.
  const event = { getLocalPosition: () => ({ x: 240, y: 0 }), interactionData: { origin: { x: 240, y: 0 } } };
  layer._onDragLeftStart(event);
  assert.equal(layer.gesture?.tool, "vertex");
  assert.equal(layer.gesture.index, 1);
});

test("Alt on a rectangle's corner frees that one corner", async () => {
  const layer = await edgeLayer(1);
  layer._onDragLeftStart({ altKey: true, getLocalPosition: () => ({ x: 200, y: 0 }), interactionData: { origin: { x: 200, y: 0 } } });
  assert.equal(layer.gesture?.tool, "vertex");
  assert.equal(layer.gesture.free, true);
  layer._onDragLeftStart({ getLocalPosition: () => ({ x: 200, y: 0 }), interactionData: { origin: { x: 200, y: 0 } } });
  assert.equal(layer.gesture.free, false);
});
