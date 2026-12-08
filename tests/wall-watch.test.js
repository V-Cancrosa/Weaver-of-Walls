import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { installFoundryMock, loadClipper, MockScene } from "./foundry-mock.js";
import { rectPoints } from "../scripts/geometry/shapes.js";
import { addRoom, getRooms } from "../scripts/rooms/room-store.js";
import { rebuild } from "../scripts/rooms/rebuild.js";
import { classifyWallChange, overrideFields, registerWallWatch, restoreRoomWalls } from "../scripts/rooms/wall-watch.js";

const managed = { flags: { "weaver-of-walls": { wall: { key: "0,0:200,0@", rooms: ["A"] } } } };
const plain = { flags: {} };
let scene;
beforeEach(() => {
  installFoundryMock();
  globalThis.ClipperLib = loadClipper();
  scene = new MockScene();
  registerWallWatch();
});
const rect = (x0, y0, x1, y1) => ({ kind: "rect", points: rectPoints(x0, y0, x1, y1), levels: [] });
const wallAt = key => [...scene.walls.values()].find(w => w.flags["weaver-of-walls"]?.wall.key === key);

test("classifying wall changes", () => {
  assert.equal(classifyWallChange(plain, { c: [0, 0, 1, 1] }, {}), "ignore");
  assert.equal(classifyWallChange(managed, { c: [0, 0, 1, 1] }, { weaverSync: true }), "ignore");
  assert.equal(classifyWallChange(managed, { c: [0, 0, 1, 1] }, {}), "detach");
  assert.equal(classifyWallChange(managed, { sight: 0 }, {}), "override");
  assert.equal(classifyWallChange(managed, { ds: 1 }, {}), "ignore", "opening a door is play, not a hand edit");
  assert.equal(classifyWallChange(managed, { door: 2 }, {}), "override", "changing the door type is");
  assert.equal(classifyWallChange(managed, { flags: { threshold: { barrier: {} } } }, {}), "override");
  assert.equal(classifyWallChange(managed, { flags: { "weaver-of-walls": { wall: { detached: true } } } }, {}), "ignore");
  assert.deepEqual(overrideFields({ sight: 0, ds: 1, c: [1] }), ["sight"]);
  assert.deepEqual(overrideFields({ flags: { threshold: {} } }), ["threshold"]);
});

test("dragging a wall's end detaches it; changing its settings records an override", async () => {
  await addRoom(scene, rect(0, 0, 200, 200));
  const w = wallAt("0,0:200,0@");
  Hooks.callAll("updateWall", w, { c: [0, 0, 150, 30] }, {}, "u1");
  await new Promise(r => setTimeout(r));
  assert.equal(w.flags["weaver-of-walls"].wall.detached, true);
  const v = wallAt("200,0:200,200@");
  Hooks.callAll("updateWall", v, { sight: 0 }, {}, "u1");
  await new Promise(r => setTimeout(r));
  assert.deepEqual(v.flags["weaver-of-walls"].wall.overrides, ["sight"]);
});

test("other users' changes are handled on their own client", async () => {
  await addRoom(scene, rect(0, 0, 200, 200));
  const w = wallAt("0,0:200,0@");
  Hooks.callAll("updateWall", w, { c: [0, 0, 150, 30] }, {}, "someone-else");
  await new Promise(r => setTimeout(r));
  assert.equal(w.flags["weaver-of-walls"].wall.detached, undefined);
});

test("deleting a shared wall by hand suppresses it for both rooms; a rebuild does not bring it back", async () => {
  await addRoom(scene, rect(0, 0, 200, 200));
  await addRoom(scene, rect(200, 0, 400, 200));
  const shared = wallAt("200,0:200,200@");
  await scene.deleteEmbeddedDocuments("Wall", [shared.id], {});
  Hooks.callAll("deleteWall", shared, {}, "u1");
  await new Promise(r => setTimeout(r, 5));
  assert.ok(getRooms(scene).every(r => r.suppressed.includes("200,0:200,200@")));
  await rebuild(scene);
  assert.equal(wallAt("200,0:200,200@"), undefined);
});

test("restoring a room's walls puts a detached wall back (same id) and recreates a deleted one", async () => {
  const a = await addRoom(scene, rect(0, 0, 200, 200));
  const w = wallAt("0,0:200,0@");
  await w.update({ c: [0, 0, 150, 30] });
  Hooks.callAll("updateWall", w, { c: [0, 0, 150, 30] }, {}, "u1");
  const gone = wallAt("0,200:200,200@");
  await scene.deleteEmbeddedDocuments("Wall", [gone.id], {});
  Hooks.callAll("deleteWall", gone, {}, "u1");
  await new Promise(r => setTimeout(r, 5));
  await restoreRoomWalls(scene, a.id);
  assert.deepEqual(wallAt("0,0:200,0@").c, [0, 0, 200, 0]);
  assert.equal(wallAt("0,0:200,0@").id, w.id);
  assert.ok(wallAt("0,200:200,200@"));
  assert.equal(scene.walls.size, 4);
});

test("deleting a door's wall by hand leaves a gap: the opening becomes a passage", async () => {
  const { addOpening } = await import("../scripts/rooms/room-store.js");
  scene.grid = { size: 100 };
  const r = await addRoom(scene, rect(0, 0, 400, 200));
  await addOpening(scene, r.id, { kind: "door", width: 1, at: [200, 0] });
  const door = [...scene.walls.values()].find(w => w.flags["weaver-of-walls"].wall.opening);
  await scene.deleteEmbeddedDocuments("Wall", [door.id], {});
  Hooks.callAll("deleteWall", door, {}, "u1");
  await new Promise(r => setTimeout(r, 5));
  assert.equal(getRooms(scene)[0].openings[0].kind, "passage");
  await rebuild(scene);
  assert.equal([...scene.walls.values()].filter(w => w.c[1] === 0 && w.c[3] === 0).length, 2, "the gap stays");
});
