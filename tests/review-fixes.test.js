// Regression tests for the final review findings (0.2).
import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { installFoundryMock, loadClipper, MockScene } from "./foundry-mock.js";
import { rectPoints } from "../scripts/geometry/shapes.js";
import { snapPoint } from "../scripts/geometry/snapping.js";
import { planWalls } from "../scripts/rooms/wall-plan.js";
import { priorityOrder } from "../scripts/rooms/layout.js";
import { previewModel } from "../scripts/canvas/preview.js";
import { addControls } from "../scripts/canvas/controls.js";
import { addRoom, deleteRoom, getRooms, reshapeRoom, updateRoom, moveRoom } from "../scripts/rooms/room-store.js";
import { undo, clearUndo } from "../scripts/rooms/undo.js";
import { classifyWallChange, registerWallWatch, restoreRoomWalls, stripCopiedFlag } from "../scripts/rooms/wall-watch.js";
import { readRoomPanelForm } from "../scripts/ui/room-panel.js";

const C = loadClipper();
const F = "weaver-of-walls";
let scene;
beforeEach(() => {
  installFoundryMock();
  globalThis.ClipperLib = C;
  scene = new MockScene();
  clearUndo(scene);
  registerWallWatch();
});
const rect = (x0, y0, x1, y1) => ({ kind: "rect", points: rectPoints(x0, y0, x1, y1), levels: [] });
const roomData = (id, order, [x0, y0, x1, y1]) => ({ id, name: id, order, levels: [], source: { kind: "rect", points: rectPoints(x0, y0, x1, y1) }, wall: {}, suppressed: [] });
const walls = () => [...scene.walls.values()];
const wallAt = key => walls().find(w => w.flags[F]?.wall?.key === key);
const tick = () => new Promise(r => setTimeout(r, 5));

test("C1: a later rebuild leaves the native fields of a Threshold barrier wall alone", async () => {
  const r = await addRoom(scene, rect(0, 0, 200, 200));
  for (const w of walls()) { w.sight = 0; w.flags.threshold = { barrier: { profile: "glass" } }; }
  await addRoom(scene, rect(500, 500, 600, 600));
  assert.ok(walls().filter(w => w.flags[F].wall.rooms[0] === r.id).every(w => w.sight === 0));
});

test("C2: the edit tool is not named 'select' (core Canvas hijacks that name for marquee selection)", () => {
  const controls = {};
  addControls(controls);
  assert.equal("select" in controls.weaver.tools, false);
  assert.ok(controls.weaver.tools.edit);
});

test("I1: overlapping room operations run one after another (no duplicate walls)", async () => {
  scene = new MockScene({ id: "slow", latency: 2 });
  clearUndo(scene);
  await Promise.all([addRoom(scene, rect(0, 0, 200, 200)), addRoom(scene, rect(200, 0, 400, 200))]);
  assert.equal(getRooms(scene).length, 2);
  assert.equal(scene.walls.size, 7);
  const keys = walls().map(w => w.flags[F].wall.key);
  assert.equal(new Set(keys).size, keys.length);
});

test("I2: a wall's id and hand settings follow it when a neighbour splits its edge, and back", async () => {
  await addRoom(scene, rect(0, 0, 200, 200));
  const door = wallAt("200,0:200,200@");
  await door.update({ door: 1 });
  Hooks.callAll("updateWall", door, { door: 1 }, {}, "u1");
  await tick();
  const b = await addRoom(scene, rect(200, 0, 300, 100));
  assert.ok(scene.walls.get(door.id), "the door wall survives the split");
  assert.equal(scene.walls.get(door.id).door, 1);
  await deleteRoom(scene, b.id);
  assert.ok(scene.walls.get(door.id), "and the merge back");
  assert.equal(scene.walls.get(door.id).flags[F].wall.key, "200,0:200,200@");
});

test("I2: a hand setting that has nowhere to go is dropped with a warning", async () => {
  const a = await addRoom(scene, rect(0, 0, 200, 200));
  const w = wallAt("200,0:200,200@");
  await w.update({ sight: 0 });
  Hooks.callAll("updateWall", w, { sight: 0 }, {}, "u1");
  await tick();
  await reshapeRoom(scene, a.id, rectPoints(0, 0, 100, 200));
  assert.ok(ui.notifications.notes.some(([k, m]) => k === "warn" && String(m).startsWith("WOW.Room.OverrideLost")));
});

test("I3: pasted copies of Weaver walls lose Weaver's flag", () => {
  const data = { c: [0, 0, 1, 1], flags: { [F]: { wall: { key: "k", rooms: ["A"] } } } };
  assert.deepEqual(stripCopiedFlag(data, {}), { [`flags.${F}.wall`]: null });
  assert.equal(stripCopiedFlag(data, { weaverSync: true }), null);
});

test("I4: Threshold's own writes are never taken as hand edits", () => {
  const w = { flags: { [F]: { wall: { key: "k", rooms: ["A"] } }, threshold: { barrier: {} } } };
  assert.equal(classifyWallChange(w, { c: [0, 0, 1, 1] }, { thresholdSync: true }), "ignore");
  assert.equal(classifyWallChange(w, { sight: 0, ds: 1 }, { thresholdSync: true }), "ignore");
});

test("I6: a detached wall stops blocking its segment once its room is gone", () => {
  const detached = { id: "d", c: [0, 0, 150, 30], move: 20, sight: 20, light: 20, sound: 20, door: 0, flags: { [F]: { wall: { key: "0,0:200,0@", rooms: ["A"], detached: true } } } };
  const p = planWalls({ rooms: [roomData("B", 2, [0, 0, 200, 200])], walls: [detached], clipper: C, withLevels: false });
  assert.equal(p.create.length, 4);
});

/** A ClipperLib that counts the Clipper instances made. */
function countingClipper() {
  const counter = { n: 0 };
  const lib = Object.create(C);
  lib.Clipper = function (...args) { counter.n++; return new C.Clipper(...args); };
  return { lib, counter };
}

test("I7: containment checks skip rooms whose boxes cannot contain each other", () => {
  const rooms = Array.from({ length: 50 }, (_, i) => roomData(`R${i}`, i + 1, [i * 300, 0, i * 300 + 200, 200]));
  const { lib, counter } = countingClipper();
  priorityOrder(rooms, lib);
  assert.ok(counter.n < 100, `made ${counter.n} Clippers`);
});

test("I7: the preview only looks at rooms near the one being drawn", () => {
  const rooms = Array.from({ length: 50 }, (_, i) => roomData(`R${i}`, i + 1, [i * 300, 0, i * 300 + 200, 200]));
  const { lib, counter } = countingClipper();
  const m = previewModel(rooms, { points: rectPoints(200, 0, 300, 200), levels: [] }, lib);
  assert.equal(m.segments.filter(s => s.shared).length, 2);
  assert.ok(counter.n < 20, `made ${counter.n} Clippers`);
});

test("M1: restoring a room brings back a hand-deleted wall it shares with a neighbour", async () => {
  const a = await addRoom(scene, rect(0, 0, 200, 200));
  await addRoom(scene, rect(200, 0, 400, 200));
  const shared = wallAt("200,0:200,200@");
  await scene.deleteEmbeddedDocuments("Wall", [shared.id], {});
  Hooks.callAll("deleteWall", shared, {}, "u1");
  await tick();
  await restoreRoomWalls(scene, a.id);
  assert.ok(wallAt("200,0:200,200@"));
});

test("M3: an edit that changes nothing does not reorder rooms or add an undo step", async () => {
  const a = await addRoom(scene, rect(0, 0, 200, 200));
  await addRoom(scene, rect(100, 100, 300, 300));
  await reshapeRoom(scene, a.id, getRooms(scene).find(r => r.id === a.id).source.points);
  await moveRoom(scene, a.id, 0, 0);
  assert.equal(getRooms(scene).find(r => r.id === a.id).order, 1);
  assert.equal(await undo(scene), true);
  assert.equal(getRooms(scene).length, 1, "the only undo step left was the second room");
});

test("M7: saving the panel without Threshold keeps the room's profile setting", () => {
  const { wall } = readRoomPanelForm({ name: "x", move: "20", sight: "20", light: "20", sound: "20" });
  assert.equal("threshold" in wall, false);
});

test("M11: snapping to a diagonal wall lands exactly on its line", () => {
  const r = snapPoint([140, 67], { gridSnap: null, lines: [[[0, 0], [300, 140]]], vertices: [], tolerance: 12.5 });
  const [x, y] = r.point;
  assert.equal(x * 140 - y * 300, 0, `(${x},${y}) is on the line`);
});
