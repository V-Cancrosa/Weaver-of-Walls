import { test } from "node:test";
import assert from "node:assert/strict";
import { installFoundryMock } from "./foundry-mock.js";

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
