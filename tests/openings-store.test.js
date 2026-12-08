import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { installFoundryMock, loadClipper, MockScene } from "./foundry-mock.js";
import { rectPoints } from "../scripts/geometry/shapes.js";
import { addChain, addOpening, addRoom, deleteOpening, findOpening, getRooms, moveRoom, reshapeRoom, updateOpening } from "../scripts/rooms/room-store.js";
import { undo, clearUndo } from "../scripts/rooms/undo.js";
import { guessOpeningProfiles } from "../scripts/core/settings.js";

let scene;
beforeEach(() => {
  installFoundryMock();
  globalThis.ClipperLib = loadClipper();
  scene = new MockScene();
  scene.grid = { size: 100 };
  clearUndo(scene);
});
const walls = () => [...scene.walls.values()];
const doorWalls = () => walls().filter(w => w.flags["weaver-of-walls"].wall.opening);

test("a fence chain makes open walls with the fence senses", async () => {
  const f = await addChain(scene, { points: [[0, 0], [300, 0], [300, 0], [300, 200]], preset: "fence" });
  assert.deepEqual(f.source.points, [[0, 0], [300, 0], [300, 200]], "repeated point dropped");
  assert.equal(walls().length, 2);
  assert.ok(walls().every(w => w.move === 20 && w.sight === 0));
});

test("a chain needs two distinct points", async () => {
  assert.equal(await addChain(scene, { points: [[0, 0], [0, 0]] }), null);
  assert.equal(walls().length, 0);
});

test("reshaping a chain keeps it open", async () => {
  const f = await addChain(scene, { points: [[0, 0], [300, 0]] });
  await reshapeRoom(scene, f.id, [[0, 0], [300, 0], [300, 300]]);
  assert.equal(getRooms(scene)[0].source.kind, "chain");
  assert.equal(walls().length, 2);
});

test("adding, moving, changing and deleting a door; undo brings it back", async () => {
  const r = await addRoom(scene, { kind: "rect", points: rectPoints(0, 0, 400, 200), levels: [] });
  const op = await addOpening(scene, r.id, { kind: "door", width: 1, at: [200, 0] });
  assert.equal(doorWalls().length, 1);
  const doorId = doorWalls()[0].id;
  await updateOpening(scene, r.id, op.id, { at: [300, 0] });
  assert.equal(doorWalls()[0].id, doorId, "slid, same wall");
  await updateOpening(scene, r.id, op.id, { kind: "window" });
  assert.equal(doorWalls()[0].sight, 0);
  await deleteOpening(scene, r.id, op.id);
  assert.equal(doorWalls().length, 0);
  assert.equal(walls().length, 4);
  await undo(scene);
  assert.equal(doorWalls().length, 1);
  assert.equal(findOpening(getRooms(scene), op.id).opening.kind, "window");
});

test("a door travels with its room", async () => {
  const r = await addRoom(scene, { kind: "rect", points: rectPoints(0, 0, 400, 200), levels: [] });
  await addOpening(scene, r.id, { kind: "door", width: 1, at: [200, 0] });
  const doorId = doorWalls()[0].id;
  await moveRoom(scene, r.id, 100, 100);
  const door = scene.walls.get(doorId);
  assert.ok(door, "same wall");
  assert.deepEqual([door.c[1], door.c[3]], [100, 100]);
  assert.deepEqual(getRooms(scene)[0].openings[0].at, [300, 100]);
});

test("an opening that no longer fits warns once and comes back when there is room again", async () => {
  const r = await addRoom(scene, { kind: "rect", points: rectPoints(0, 0, 400, 200), levels: [] });
  await addOpening(scene, r.id, { kind: "door", width: 3, at: [200, 0] });
  await reshapeRoom(scene, r.id, rectPoints(0, 0, 200, 200));
  assert.equal(doorWalls().length, 0);
  const warnings = () => globalThis.ui.notifications.notes.filter(([k, m]) => k === "warn" && m.includes("WOW.Opening.Lost")).length;
  assert.equal(warnings(), 1);
  await reshapeRoom(scene, r.id, rectPoints(0, 0, 200, 250));
  assert.equal(warnings(), 1, "not warned again");
  await reshapeRoom(scene, r.id, rectPoints(0, 0, 400, 200));
  assert.equal(doorWalls().length, 1);
});

test("profile guesses from profile names, keeping choices already made", () => {
  const ids = ["stone-wall", "oak-door", "glass-window", "iron-bars"];
  assert.deepEqual(guessOpeningProfiles(ids), { door: "oak-door", window: "glass-window", bars: "iron-bars" });
  assert.deepEqual(guessOpeningProfiles(["drzwi-debowe", "krata"], { door: "x" }), { door: "x", bars: "krata" });
});
