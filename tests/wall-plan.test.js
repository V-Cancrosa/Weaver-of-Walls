import { test } from "node:test";
import assert from "node:assert/strict";
import { loadClipper } from "./foundry-mock.js";
import { rectPoints } from "../scripts/geometry/shapes.js";
import { planWalls } from "../scripts/rooms/wall-plan.js";

const C = loadClipper();
const F = "flags.weaver-of-walls.wall";
const room = (id, order, [x0, y0, x1, y1], extra = {}) => ({
  id, name: id, order, levels: [], source: { kind: "rect", points: rectPoints(x0, y0, x1, y1) },
  wall: { move: 20, sight: 20, light: 20, sound: 20, threshold: null }, suppressed: [], ...extra
});
let n = 0;
/** Apply a plan to a plain wall list, like Foundry would. */
function apply(walls, plan) {
  const byId = new Map(walls.map(w => [w.id, structuredClone(w)]));
  for (const id of plan.delete) byId.delete(id);
  for (const u of plan.update) {
    const w = byId.get(u._id);
    for (const [k, v] of Object.entries(u)) {
      if (k === "_id") continue;
      if (k.startsWith(F + ".")) w.flags["weaver-of-walls"].wall[k.slice(F.length + 1)] = v;
      else w[k] = v;
    }
  }
  for (const c of plan.create) byId.set(`w${++n}`, { id: `w${n}`, door: 0, ...structuredClone(c) });
  return [...byId.values()];
}
const plan = (rooms, walls, extra = {}) => planWalls({ rooms, walls, clipper: C, withLevels: false, ...extra });
const isEmpty = p => !p.create.length && !p.update.length && !p.delete.length;

test("one room on an empty scene: four flagged walls; planning again changes nothing", () => {
  const rooms = [room("A", 1, [0, 0, 200, 200])];
  const p = plan(rooms, []);
  assert.equal(p.create.length, 4);
  for (const c of p.create) {
    assert.deepEqual(c.flags["weaver-of-walls"].wall.rooms, ["A"]);
    assert.equal(c.sight, 20);
    assert.equal("levels" in c, false);
  }
  assert.ok(isEmpty(plan(rooms, apply([], p))));
});

test("plain walls and Threshold helper walls are never touched", () => {
  const foreign = [
    { id: "x1", c: [0, 0, 200, 0], move: 20, sight: 20, light: 20, sound: 20, door: 0, flags: {} },
    { id: "x2", c: [0, 0, 0, 200], move: 20, sight: 0, light: 0, sound: 0, door: 0, flags: { threshold: { helperOf: "d1" } } }
  ];
  const p = plan([room("A", 1, [0, 0, 200, 200])], foreign);
  assert.equal(p.create.length, 4);
  assert.deepEqual(p.delete, []);
  assert.deepEqual(p.update, []);
});

test("deleting a room keeps the shared wall (same id) and removes only its own", () => {
  const rooms = [room("A", 1, [0, 0, 200, 200]), room("B", 2, [200, 0, 400, 200])];
  const walls = apply([], plan(rooms, []));
  const shared = walls.find(w => w.flags["weaver-of-walls"].wall.rooms.length === 2);
  const p = plan([rooms[0]], walls);
  assert.equal(p.delete.length, 3);
  assert.ok(!p.delete.includes(shared.id));
  assert.deepEqual(p.update, [{ _id: shared.id, [`${F}.rooms`]: ["A"] }]);
  assert.equal(p.create.length, 0);
});

test("detached walls are left alone and their segment is not recreated", () => {
  const rooms = [room("A", 1, [0, 0, 200, 200])];
  const walls = apply([], plan(rooms, []));
  walls[0].flags["weaver-of-walls"].wall.detached = true;
  walls[0].c = [0, 0, 150, 30];
  assert.ok(isEmpty(plan(rooms, walls)));
});

test("suppressed segments are not created", () => {
  const p = plan([room("A", 1, [0, 0, 200, 200], { suppressed: ["0,0:200,0@"] })], []);
  assert.equal(p.create.length, 3);
});

test("overridden fields survive a change of the room's defaults", () => {
  const rooms = [room("A", 1, [0, 0, 200, 200])];
  const walls = apply([], plan(rooms, []));
  walls[0].sight = 0;
  walls[0].flags["weaver-of-walls"].wall.overrides = ["sight"];
  rooms[0].wall = { ...rooms[0].wall, sight: 10, sound: 10 };
  const p = plan(rooms, walls);
  const u0 = p.update.find(u => u._id === walls[0].id);
  assert.equal("sight" in u0, false);
  assert.equal(u0.sound, 10);
  assert.equal(p.update.length, 4);
});

test("a shared wall takes the older room's settings", () => {
  const rooms = [room("A", 2, [0, 0, 200, 200]), room("B", 1, [200, 0, 400, 200], { wall: { move: 20, sight: 0, light: 0, sound: 0 } })];
  const shared = plan(rooms, []).create.find(c => c.flags["weaver-of-walls"].wall.rooms.length === 2);
  assert.equal(shared.sight, 0);
});

test("a moved room updates its walls in place instead of recreating them", () => {
  const rooms = [room("A", 1, [0, 0, 200, 200])];
  const walls = apply([], plan(rooms, []));
  const moved = [room("A", 2, [100, 0, 300, 200])];
  const p = plan(moved, walls, { moved: { roomId: "A", dx: 100, dy: 0 } });
  assert.equal(p.create.length, 0);
  assert.equal(p.delete.length, 0);
  assert.equal(p.update.length, 4);
  assert.ok(p.update.every(u => u.c && u[`${F}.key`]));
});

test("levels are written only when asked", () => {
  const p = planWalls({ rooms: [room("A", 1, [0, 0, 200, 200], { levels: ["L1"] })], walls: [], clipper: C, withLevels: true });
  assert.deepEqual(p.create[0].levels, ["L1"]);
});

test("a managed wall whose ends drifted is put back where its segment is", () => {
  const rooms = [room("A", 1, [0, 0, 200, 200])];
  const walls = apply([], plan(rooms, []));
  const w = walls.find(x => x.flags["weaver-of-walls"].wall.key === "0,0:200,0@");
  w.c = [0, 0, 150, 30];
  const p = plan(rooms, walls);
  assert.deepEqual(p.update, [{ _id: w.id, c: [0, 0, 200, 0] }]);
});
