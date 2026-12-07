import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { installFoundryMock, loadClipper, MockScene } from "./foundry-mock.js";
import { rectPoints } from "../scripts/geometry/shapes.js";
import { addRoom, deleteRoom, getRooms, moveRoom, reshapeRoom, updateRoom } from "../scripts/rooms/room-store.js";
import { undo, clearUndo } from "../scripts/rooms/undo.js";

let scene;
beforeEach(() => {
  installFoundryMock();
  globalThis.ClipperLib = loadClipper();
  scene = new MockScene();
  clearUndo(scene);
});
const rect = (x0, y0, x1, y1) => ({ kind: "rect", points: rectPoints(x0, y0, x1, y1), levels: [] });
const wallIds = () => [...scene.walls.keys()].sort();

test("adding a room makes four walls, every write marked as Weaver's", async () => {
  const r = await addRoom(scene, rect(0, 0, 200, 200));
  assert.equal(r.order, 1);
  assert.equal(getRooms(scene).length, 1);
  assert.equal(scene.walls.size, 4);
  assert.ok(scene.calls.every(c => c.options.weaverSync === true));
});

test("a second room alongside shares one wall", async () => {
  await addRoom(scene, rect(0, 0, 200, 200));
  await addRoom(scene, rect(200, 0, 400, 200));
  assert.equal(scene.walls.size, 7);
});

test("moving a room keeps its walls' ids", async () => {
  const r = await addRoom(scene, rect(0, 0, 200, 200));
  const before = wallIds();
  await moveRoom(scene, r.id, 100, 0);
  assert.deepEqual(wallIds(), before);
  assert.ok(getRooms(scene)[0].source.points.some(([x, y]) => x === 100 && y === 0), "outline moved by 100");
});

test("reshaping and updating a room", async () => {
  const r = await addRoom(scene, rect(0, 0, 200, 200));
  await reshapeRoom(scene, r.id, rectPoints(0, 0, 300, 200));
  await updateRoom(scene, r.id, { name: "Hall", wall: { sight: 0 } });
  const room = getRooms(scene)[0];
  assert.equal(room.name, "Hall");
  assert.equal(room.wall.sight, 0);
  assert.equal(room.wall.move, 20, "other settings kept");
  assert.ok([...scene.walls.values()].every(w => w.sight === 0));
});

test("deleting a room removes its walls; undo brings room and walls back", async () => {
  await addRoom(scene, rect(0, 0, 200, 200));
  const b = await addRoom(scene, rect(200, 0, 400, 200));
  await deleteRoom(scene, b.id);
  assert.equal(scene.walls.size, 4);
  assert.equal(await undo(scene), true);
  assert.equal(getRooms(scene).length, 2);
  assert.equal(scene.walls.size, 7);
});

test("undo keeps the last 20 operations", async () => {
  for (let i = 0; i < 21; i++) await addRoom(scene, rect(i * 100, 0, i * 100 + 100, 100));
  let undone = 0;
  while (await undo(scene)) undone++;
  assert.equal(undone, 20);
  assert.equal(getRooms(scene).length, 1);
});

test("a room left with nothing is not added", async () => {
  await addRoom(scene, rect(0, 0, 200, 200));
  assert.equal(await addRoom(scene, rect(0, 0, 200, 200)), null);
  assert.deepEqual(ui.notifications.notes.at(-1), ["warn", "WOW.Room.Empty"]);
  assert.equal(getRooms(scene).length, 1);
});

test("a self-intersecting outline is refused and the scene is unchanged", async () => {
  const calls = scene.calls.length;
  assert.equal(await addRoom(scene, { kind: "polygon", points: [[0, 0], [100, 100], [100, 0], [0, 100]], levels: [] }), null);
  assert.deepEqual(ui.notifications.notes.at(-1), ["warn", "WOW.Room.Invalid"]);
  assert.equal(scene.calls.length, calls);
  assert.equal(await undo(scene), false, "nothing to undo");
});

test("moving one corner of a rectangle on its own turns the room into a polygon", async () => {
  const r = await addRoom(scene, rect(0, 0, 200, 200));
  await reshapeRoom(scene, r.id, [[0, 0], [300, -100], [200, 200], [0, 200]], { kind: "polygon" });
  const room = getRooms(scene)[0];
  assert.equal(room.source.kind, "polygon");
  assert.ok(room.source.points.some(([x, y]) => x === 300 && y === -100));
  assert.equal(scene.walls.size, 4);
});
