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

/* ---------------- 0.3: chains and openings ---------------- */

async function toolLayer(toolName) {
  const { MockScene } = await import("./foundry-mock.js");
  installFoundryMock({ isGM: true });
  globalThis.ClipperLib = loadClipper();
  globalThis.foundry.canvas = { layers: { InteractionLayer: class {} } };
  globalThis.ui.controls = { tool: { name: toolName } };
  globalThis.Hooks.callAll = (...args) => (globalThis.__hookCalls ??= []).push(args);
  const scene = new MockScene();
  scene.grid = { size: 100, distance: 5 };
  globalThis.canvas = { scene, grid: { size: 100, isGridless: true }, stage: { scale: { x: 1 } } };
  const { getWeaverLayerClass } = await import("../scripts/canvas/weaver-layer.js");
  const layer = new (getWeaverLayerClass())();
  return { layer, scene, setTool: name => (globalThis.ui.controls.tool.name = name) };
}
const at = (x, y) => ({ getLocalPosition: () => ({ x, y }), interactionData: { origin: { x, y } } });
const flag = w => w.flags["weaver-of-walls"].wall;

test("chain tool: click points, right-click finishes an open line of walls", async () => {
  const { layer, scene } = await toolLayer("chain");
  await layer._onClickLeft(at(0, 0));
  await layer._onClickLeft(at(300, 0));
  await layer._onClickLeft(at(300, 200));
  // a drag in between does not end it
  layer._onDragLeftStart(at(300, 200));
  assert.equal(layer.gesture.tool, "chain");
  layer._onClickRight(at(300, 200));
  await new Promise(r => setTimeout(r, 0));
  const { getRooms } = await import("../scripts/rooms/room-store.js");
  await new Promise(r => setTimeout(r, 10));
  assert.equal(getRooms(scene)[0].source.kind, "chain");
  assert.equal(scene.walls.size, 2);
});

test("opening tool: a click on a wall puts the palette's door there; Delete removes it", async () => {
  const { layer, scene } = await toolLayer("opening");
  const { addRoom, getRooms } = await import("../scripts/rooms/room-store.js");
  const { rectPoints } = await import("../scripts/geometry/shapes.js");
  await addRoom(scene, { kind: "rect", points: rectPoints(0, 0, 400, 200), levels: [] });
  await layer._onClickLeft(at(205, 4));
  const op = getRooms(scene)[0].openings[0];
  assert.equal(op.kind, "door");
  assert.deepEqual(op.at, [205, 0]);
  assert.equal(layer.selectedOpening, op.id);
  assert.equal([...scene.walls.values()].filter(w => flag(w).opening).length, 1);
  assert.equal(layer._onDeleteKey({}), true);
  await new Promise(r => setTimeout(r, 10));
  assert.equal(getRooms(scene)[0].openings.length, 0);
});

test("opening tool: a click on the GM's own wall cuts the door into it (and a Weaver wall still wins)", async () => {
  const { layer, scene } = await toolLayer("opening");
  const { addRoom, getRooms } = await import("../scripts/rooms/room-store.js");
  const { rectPoints } = await import("../scripts/geometry/shapes.js");
  await scene.createEmbeddedDocuments("Wall", [{ c: [0, 500, 400, 500], move: 20, sight: 20, light: 20, sound: 20, door: 0 }]);
  await addRoom(scene, { kind: "rect", points: rectPoints(0, 0, 400, 200), levels: [] });
  await layer._onClickLeft(at(205, 503));
  const plain = [...scene.walls.values()].filter(w => !w.flags["weaver-of-walls"]);
  assert.deepEqual(plain.map(w => [w.c, w.door]).sort((a, b) => a[0][0] - b[0][0]), [[[0, 500, 155, 500], 0], [[155, 500, 255, 500], 1], [[255, 500, 400, 500], 0]]);
  assert.equal(getRooms(scene)[0].openings.length, 0, "no Weaver opening for a plain wall");
  await layer._onClickLeft(at(205, 4));
  assert.equal(getRooms(scene)[0].openings.length, 1);
});

test("opening tool: dragging an opening slides it to where it is dropped on its room's walls", async () => {
  const { layer, scene } = await toolLayer("opening");
  const { addOpening, addRoom, getRooms } = await import("../scripts/rooms/room-store.js");
  const { rectPoints } = await import("../scripts/geometry/shapes.js");
  const r = await addRoom(scene, { kind: "rect", points: rectPoints(0, 0, 400, 200), levels: [] });
  await addOpening(scene, r.id, { kind: "door", width: 1, at: [200, 0] });
  const doorId = [...scene.walls.values()].find(w => flag(w).opening).id;
  layer._onDragLeftStart(at(200, 0));
  assert.equal(layer.gesture.tool, "slide");
  await layer._onDragLeftDrop(at(300, 230));
  assert.deepEqual(getRooms(scene)[0].openings[0].at, [300, 200]);
  assert.equal(scene.walls.get(doorId).c[1], 200, "same wall, now on the bottom side");
});

test("edit tool picks a chain by its line", async () => {
  const { layer, scene } = await toolLayer("edit");
  const { addChain } = await import("../scripts/rooms/room-store.js");
  const f = await addChain(scene, { points: [[0, 0], [300, 0]] });
  await layer._onClickLeft(at(150, 5));
  assert.equal(layer.selected, f.id);
});

test("edit: pressing a selected corner preserves selection and dragging rebuilds the room", async () => {
  const { layer, scene } = await toolLayer("edit");
  const { addRoom, getRooms } = await import("../scripts/rooms/room-store.js");
  const { rectPoints } = await import("../scripts/geometry/shapes.js");
  const room = await addRoom(scene, { kind: "rect", points: rectPoints(100, 100, 300, 300), levels: [] });
  await layer._onClickLeft(at(200, 200));
  assert.equal(layer.selected, room.id);
  // Foundry dispatches clickLeft on pointer-down, before recognising the drag.
  // The press is just outside the bottom-right corner, but within its handle.
  await layer._onClickLeft(at(305, 305));
  assert.equal(layer.selected, room.id, "pressing the handle must not deselect the room");
  layer._onDragLeftStart({ ...at(335, 335), interactionData: { origin: { x: 305, y: 305 } } });
  assert.equal(layer.gesture?.tool, "vertex");
  assert.deepEqual(layer.gesture.room.source.points[layer.gesture.index], [300, 300]);
  await layer._onDragLeftDrop(at(400, 350));
  const updated = getRooms(scene).find(r => r.id === room.id);
  assert.equal(updated.source.kind, "rect");
  assert.deepEqual(updated.source.points.map(String).sort(), rectPoints(100, 100, 400, 350).map(String).sort());
  assert.equal(scene.walls.size, 4);
  assert.ok([...scene.walls.values()].some(w => w.c.includes(400)));
  assert.equal(layer.selected, room.id);
  assert.equal(layer.gesture, null);
  await layer._onClickLeft(at(900, 900));
  assert.equal(layer.selected, null, "clicking empty space still deselects");
});

test("edit: an exact corner on a room boundary wins over an adjacent room", async () => {
  const { layer, scene } = await toolLayer("edit");
  const { addRoom } = await import("../scripts/rooms/room-store.js");
  const { rectPoints } = await import("../scripts/geometry/shapes.js");
  const room = await addRoom(scene, { kind: "rect", points: rectPoints(100, 100, 300, 300), levels: [] });
  await addRoom(scene, { kind: "rect", points: rectPoints(300, 100, 500, 300), levels: [] });
  await layer._onClickLeft(at(200, 200));
  await layer._onClickLeft(at(300, 100));
  assert.equal(layer.selected, room.id);
  layer._onDragLeftStart(at(300, 100));
  assert.equal(layer.gesture?.tool, "vertex");
  assert.equal(layer.gesture.roomId, room.id);
  assert.deepEqual(layer.gesture.room.source.points[layer.gesture.index], [300, 100]);
});

test("edit: Alt dragging a selected rectangle handle changes just the grabbed corner", async () => {
  const { layer, scene } = await toolLayer("edit");
  const { addRoom, getRooms } = await import("../scripts/rooms/room-store.js");
  const { rectPoints } = await import("../scripts/geometry/shapes.js");
  const room = await addRoom(scene, { kind: "rect", points: rectPoints(100, 100, 300, 300), levels: [] });
  await layer._onClickLeft(at(200, 200));
  await layer._onClickLeft(at(300, 300));
  layer._onDragLeftStart({ ...at(300, 300), altKey: true });
  assert.equal(layer.gesture?.free, true);
  await layer._onDragLeftDrop(at(380, 350));
  const updated = getRooms(scene).find(r => r.id === room.id);
  assert.equal(updated.source.kind, "polygon");
  assert.deepEqual(updated.source.points.map(String).sort(), [[100, 100], [300, 100], [380, 350], [100, 300]].map(String).sort());
});
