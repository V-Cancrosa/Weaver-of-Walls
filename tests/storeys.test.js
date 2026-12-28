import { test } from "node:test";
import assert from "node:assert/strict";
import { installFoundryMock, loadClipper, MockCollection, MockScene } from "./foundry-mock.js";
import { rectPoints } from "../scripts/geometry/shapes.js";
import { planWalls } from "../scripts/rooms/wall-plan.js";
import { computeShapes } from "../scripts/rooms/layout.js";
import { lookDownChanges, storeyLevels } from "../scripts/levels/floors.js";

const clipper = loadClipper();
const room = (id, order, levels, rect, extra = {}) => ({
  id, name: id, order, levels, source: { kind: "rect", points: rectPoints(...rect) },
  wall: { move: 20, sight: 20, light: 20, sound: 20, threshold: null }, suppressed: [], openings: [], ...extra
});
const plan = rooms => planWalls({ rooms, walls: [], clipper, withLevels: true, gridSize: 100 }).create;
const find = (walls, c) => walls.filter(w => JSON.stringify(w.c) === JSON.stringify(c) || JSON.stringify(w.c) === JSON.stringify([c[2], c[3], c[0], c[1]]));

// The barn: a hall two storeys tall, a loft along its north wall on the upper storey.
const hall = () => room("hall", 1, ["g", "f"], [0, 0, 400, 300]);
const loft = (extra = {}) => room("loft", 2, ["f"], [0, 0, 400, 100], extra);

test("a room two storeys tall: one wall per side, on both levels", () => {
  const walls = plan([hall()]);
  assert.equal(walls.length, 4);
  for (const w of walls) assert.deepEqual(w.levels, ["f", "g"]);
  assert.ok(walls.every(w => w.flags["weaver-of-walls"].wall.key.endsWith("@f|g")));
});

test("a loft in the hall's void: a railing toward the void, walls where it meets the hall's outline", () => {
  const walls = plan([hall(), loft()]);
  const [edge] = find(walls, [0, 100, 400, 100]);
  assert.ok(edge, "the loft's edge over the hall");
  assert.deepEqual([edge.move, edge.sight, edge.light, edge.sound], [20, 0, 0, 0], "a railing");
  assert.deepEqual(edge.levels, ["f"]);
  assert.deepEqual(edge.flags["weaver-of-walls"].wall.rooms, ["hall", "loft"]);
  const north = walls.filter(w => w.c[1] === 0 && w.c[3] === 0);
  assert.deepEqual(north.map(w => [w.levels, w.sight, w.flags["weaver-of-walls"].wall.rooms]).sort(), [[["f"], 20, ["loft"]], [["g"], 20, ["hall"]]].sort());
  const [south] = find(walls, [0, 300, 400, 300]);
  assert.deepEqual(south.levels, ["f", "g"], "the south wall is the same on both storeys");
});

test("a loft that wants no railing gets its own walls there", () => {
  const [edge] = find(plan([hall(), loft({ railing: false })]), [0, 100, 400, 100]);
  assert.deepEqual([edge.sight, edge.sound], [20, 20]);
});

test("two tall halls side by side share a plain wall on every storey, not a railing", () => {
  const walls = plan([hall(), room("barn2", 2, ["g", "f"], [400, 0, 700, 300])]);
  const [shared] = find(walls, [400, 0, 400, 300]);
  assert.deepEqual([shared.sight, shared.levels], [20, ["f", "g"]]);
});

test("an opening goes on its own storey: by default the lowest", () => {
  const door = { id: "gate", kind: "door", width: 1, double: false, at: [200, 300] };
  const low = plan([{ ...hall(), openings: [door] }]);
  const gate = low.filter(w => w.flags["weaver-of-walls"].wall.opening === "gate");
  assert.deepEqual(gate.map(w => w.levels), [["g"]]);
  assert.equal(find(low, [0, 300, 400, 300])[0].levels[0], "f", "the upper storey's wall stays whole");
  const high = plan([{ ...hall(), openings: [{ ...door, level: "f" }] }]);
  assert.deepEqual(high.filter(w => w.flags["weaver-of-walls"].wall.opening === "gate").map(w => w.levels), [["f"]]);
});

test("a room's shape without a level is its shape on its lowest storey", () => {
  const shapes = computeShapes([hall(), loft()], clipper);
  assert.equal(shapes.get("hall")[0].outer.length, 4, "the whole hall on the ground floor, not carved by the loft");
  assert.equal(computeShapes([hall(), loft()], clipper, "f").get("hall")[0].outer.length, 4);
});

test("storeys: the base level and the ones above it, from the lowest up", () => {
  const L = (id, bottom) => ({ id, elevation: { bottom, top: bottom + 10 } });
  const levels = [L("f", 10), L("c", -10), L("g", 0), L("a", 20)];
  assert.deepEqual(storeyLevels(levels, "g", 2), ["g", "f"]);
  assert.deepEqual(storeyLevels(levels, "c", 4), ["c", "g", "f", "a"]);
  assert.equal(storeyLevels(levels, "f", 3), null, "not enough levels above");
});

test("upper storeys of a tall room see down through the void; what is set already stays", () => {
  const rooms = [{ levels: ["g", "f", "a"] }, { levels: ["g"] }];
  const levels = [{ id: "g" }, { id: "f", visibility: { levels: ["x"] } }, { id: "a", visibility: { levels: ["g", "f"] } }];
  assert.deepEqual(lookDownChanges(rooms, levels), [{ _id: "f", "visibility.levels": ["x", "g"] }]);
});

test("the room panel sets the storeys on the scene's levels; railing off is remembered", async () => {
  installFoundryMock({ isGM: true });
  globalThis.game.release = { generation: 14 };
  globalThis.ClipperLib = clipper;
  const scene = new MockScene();
  scene.levels = new MockCollection(
    [["g", 0], ["f", 10]].map(([id, bottom]) => [id, { id, elevation: { bottom, top: bottom + 10 } }])
  );
  const { addRoom, getRooms, updateRoom } = await import("../scripts/rooms/room-store.js");
  const made = await addRoom(scene, { kind: "rect", points: rectPoints(0, 0, 400, 300), levels: ["g"] });
  await updateRoom(scene, made.id, { storeys: 2, railing: false });
  assert.deepEqual(getRooms(scene)[0].levels, ["g", "f"]);
  assert.equal(getRooms(scene)[0].railing, false);
  assert.ok([...scene.walls.values()].every(w => w.levels.length === 2));
  let warned = 0;
  globalThis.ui.notifications.warn = () => warned++;
  await updateRoom(scene, made.id, { storeys: 3, railing: true });
  assert.equal(warned, 1, "only two levels on the scene");
  assert.deepEqual(getRooms(scene)[0].levels, ["g", "f"]);
  assert.equal("railing" in getRooms(scene)[0], false, "railings are the default again");
});

test("the room panel shows storeys and railing on V14 only, and reads them back", async () => {
  const { readRoomPanelForm, renderRoomPanelHTML } = await import("../scripts/ui/room-panel.js");
  const r = { ...hall(), railing: false };
  const html = renderRoomPanelHTML({ room: r, profiles: null, counts: { detached: 0, suppressed: 0 }, t: k => k, storeys: { max: 3 } });
  assert.match(html, /name="storeys" min="1" max="3" step="1" value="2"/);
  assert.match(html, /<input type="checkbox" name="railing">/, "unchecked");
  assert.doesNotMatch(renderRoomPanelHTML({ room: r, profiles: null, counts: { detached: 0, suppressed: 0 }, t: k => k }), /storeys/);
  const form = readRoomPanelForm({ name: "Hala", move: "20", sight: "20", light: "20", sound: "20", storeys: "2", railing: "on" });
  assert.deepEqual([form.storeys, form.railing], [2, true]);
  assert.deepEqual(Object.keys(readRoomPanelForm({ name: "x", move: "20", sight: "20", light: "20", sound: "20" })), ["name", "wall"]);
});
