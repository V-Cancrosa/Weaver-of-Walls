import { test } from "node:test";
import assert from "node:assert/strict";
import { loadClipper } from "./foundry-mock.js";
import { rectPoints } from "../scripts/geometry/shapes.js";
import { planWalls } from "../scripts/rooms/wall-plan.js";
import { computeShapes } from "../scripts/rooms/layout.js";

const C = loadClipper();
const F = "flags.weaver-of-walls.wall";
const WALL = { move: 20, sight: 20, light: 20, sound: 20, threshold: null };
const room = (id, order, [x0, y0, x1, y1], extra = {}) => ({
  id, name: id, order, levels: [], source: { kind: "rect", points: rectPoints(x0, y0, x1, y1) },
  wall: { ...WALL }, suppressed: [], openings: [], ...extra
});
const chain = (id, order, points, extra = {}) => ({
  id, name: id, order, levels: [], source: { kind: "chain", points }, wall: { ...WALL }, suppressed: [], openings: [], ...extra
});
let n = 0;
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
  for (const c of plan.create) byId.set(`w${++n}`, { id: `w${n}`, ...structuredClone(c) });
  return [...byId.values()];
}
const plan = (rooms, walls = [], extra = {}) => planWalls({ rooms, walls, clipper: C, withLevels: false, gridSize: 100, ...extra });
const isEmpty = p => !p.create.length && !p.update.length && !p.delete.length;
const flagOf = w => w.flags["weaver-of-walls"].wall;
const onLine = (walls, y) => walls.filter(w => w.c[1] === y && w.c[3] === y).sort((a, b) => Math.min(a.c[0], a.c[2]) - Math.min(b.c[0], b.c[2]));
const span = w => [Math.min(w.c[0], w.c[2]), Math.max(w.c[0], w.c[2])];

/* ---------------- chains ---------------- */

test("a chain is an open line: one wall per stretch, no closing wall", () => {
  const p = plan([chain("F", 1, [[0, 0], [300, 0], [300, 200]])]);
  assert.equal(p.create.length, 2);
  assert.ok(p.create.every(c => flagOf(c).rooms[0] === "F"));
});

test("a chain takes no space: rooms neither wrap around it nor cut it", () => {
  const rooms = [chain("F", 1, [[-100, 100], [300, 100]]), room("A", 2, [0, 0, 200, 200])];
  const shapes = computeShapes(rooms, C);
  assert.equal(shapes.has("F"), false);
  assert.equal(shapes.get("A").length, 1, "room A is whole");
  const p = plan(rooms);
  // the fence crosses the room: 1 fence wall + 4 room walls, room walls not split by the fence line
  assert.equal(p.create.filter(c => flagOf(c).rooms.includes("F")).length, 1);
});

test("a fence along a room wall does not double it: one wall, both owners, eldest settings", () => {
  const rooms = [room("A", 1, [0, 0, 200, 200]), chain("F", 2, [[0, 0], [200, 0]], { wall: { ...WALL, sight: 0 } })];
  const p = plan(rooms);
  assert.equal(p.create.length, 4);
  const top = p.create.find(c => c.c[1] === 0 && c.c[3] === 0);
  assert.deepEqual(flagOf(top).rooms, ["A", "F"]);
  assert.equal(top.sight, 20, "the room is older");
});

/* ---------------- openings ---------------- */

const withDoor = (opening, rect = [0, 0, 400, 200]) => room("A", 1, rect, { openings: [{ id: "o1", kind: "door", width: 1, double: false, ...opening }] });

test("a door cuts its wall into wall | door | wall, the door centred on its point", () => {
  const p = plan([withDoor({ at: [200, 0] })]);
  const top = onLine(p.create, 0);
  assert.deepEqual(top.map(span), [[0, 150], [150, 250], [250, 400]]);
  const door = top[1];
  assert.equal(door.door, 1);
  assert.equal(flagOf(door).opening, "o1");
  assert.equal(top[0].door, 0);
  assert.equal(p.create.length, 6);
});

test("planning a door again changes nothing", () => {
  const rooms = [withDoor({ at: [200, 0] })];
  const walls = apply([], plan(rooms));
  assert.ok(isEmpty(plan(rooms, walls)));
});

test("a door near a corner slides along the wall until it fits", () => {
  const p = plan([withDoor({ at: [10, 0], width: 2 })]);
  assert.deepEqual(onLine(p.create, 0).map(span), [[0, 200], [200, 400]]);
  assert.equal(onLine(p.create, 0)[0].door, 1);
});

test("a full-width passage removes the whole wall stretch", () => {
  const p = plan([withDoor({ at: [120, 0], kind: "passage", width: "full" })]);
  assert.equal(onLine(p.create, 0).length, 0);
  assert.equal(p.create.length, 3);
});

test("full width covers only the stretch between corners and junctions", () => {
  // B stands on A's top wall from 100 to 300: A's top is split into three stretches.
  const rooms = [withDoor({ at: [50, 0], kind: "passage", width: "full" }), room("B", 2, [100, -200, 300, 0])];
  const top = onLine(plan(rooms).create, 0);
  assert.deepEqual(top.map(span), [[100, 300], [300, 400]]);
});

test("window and bars have their own senses; passage has no wall", () => {
  const rooms = [room("A", 1, [0, 0, 400, 400], { openings: [
    { id: "w", kind: "window", width: 1, at: [200, 0] },
    { id: "b", kind: "bars", width: 1, at: [200, 400] },
    { id: "p", kind: "passage", width: 1, at: [0, 200] }
  ] })];
  const walls = plan(rooms).create;
  const win = walls.find(w => flagOf(w).opening === "w");
  const bars = walls.find(w => flagOf(w).opening === "b");
  assert.deepEqual([win.move, win.sight, win.light, win.sound, win.door], [20, 0, 0, 10, 0]);
  assert.deepEqual([bars.move, bars.sight, bars.light, bars.sound, bars.door], [20, 0, 0, 0, 0]);
  assert.equal(walls.some(w => flagOf(w).opening === "p"), false);
  const left = walls.filter(w => w.c[0] === 0 && w.c[2] === 0);
  assert.equal(left.length, 2, "the passage leaves a gap in the left wall");
});

test("a double door is two leaves meeting in the middle", () => {
  const p = plan([withDoor({ at: [200, 0], width: 2, double: true })]);
  const leaves = p.create.filter(c => flagOf(c).opening === "o1");
  assert.deepEqual(leaves.map(span).sort((a, b) => a[0] - b[0]), [[100, 200], [200, 300]]);
  assert.ok(leaves.every(l => l.door === 1));
});

test("two openings on one wall both cut it", () => {
  const r = room("A", 1, [0, 0, 600, 200], { openings: [
    { id: "a", kind: "door", width: 1, at: [150, 0] },
    { id: "b", kind: "window", width: 1, at: [450, 0] }
  ] });
  assert.deepEqual(onLine(plan([r]).create, 0).map(span), [[0, 100], [100, 200], [200, 400], [400, 500], [500, 600]]);
});

test("an opening that no longer fits anywhere is reported and skipped", () => {
  const p = plan([withDoor({ at: [50, 0], width: 3 }, [0, 0, 200, 200])]);
  assert.deepEqual(p.lostOpenings, ["o1"]);
  assert.equal(p.create.length, 4);
});

test("an opening off its wall (room reshaped) goes to the nearest wall of its room", () => {
  const p = plan([withDoor({ at: [200, -60] })]);
  assert.equal(onLine(p.create, 0)[1].door, 1);
});

test("a door gets the door profile from the opening-profile map, not the room's profile", () => {
  const r = withDoor({ at: [200, 0] });
  r.wall.threshold = "stone";
  const p = plan([r], [], { openingProfiles: { door: "oak-door" } });
  const door = p.create.find(c => flagOf(c).opening === "o1");
  assert.equal(flagOf(door).profile, "oak-door");
  const plain = p.create.find(c => !flagOf(c).opening);
  assert.equal(flagOf(plain).profile, "stone");
  const own = withDoor({ at: [200, 0], threshold: "iron-door" });
  assert.equal(flagOf(plan([own], [], { openingProfiles: { door: "oak-door" } }).create.find(c => flagOf(c).opening)).profile, "iron-door");
  const bare = withDoor({ at: [200, 0], threshold: "none" });
  assert.equal(flagOf(plan([bare], [], { openingProfiles: { door: "oak-door" } }).create.find(c => flagOf(c).opening)).profile, undefined);
});

test("moving a room keeps its door wall's id (Threshold stays)", () => {
  const before = [withDoor({ at: [200, 0] })];
  const walls = apply([], plan(before));
  const doorId = walls.find(w => flagOf(w).opening === "o1").id;
  const after = [withDoor({ at: [300, 100] }, [100, 100, 500, 300])];
  const p = plan(after, walls, { moved: { roomId: "A", dx: 100, dy: 100 } });
  assert.equal(p.create.length, 0);
  assert.equal(p.delete.length, 0);
  const moved = apply(walls, p).find(w => w.id === doorId);
  assert.deepEqual(span(moved), [250, 350]);
});

test("sliding a door along its wall keeps the door wall's id", () => {
  const walls = apply([], plan([withDoor({ at: [200, 0] })]));
  const doorId = walls.find(w => flagOf(w).opening === "o1").id;
  const p = plan([withDoor({ at: [300, 0] })], walls);
  const after = apply(walls, p);
  assert.equal(after.find(w => flagOf(w).opening === "o1").id, doorId);
  assert.ok(isEmpty(plan([withDoor({ at: [300, 0] })], after)));
});

test("removing an opening deletes its wall rather than reusing it as plain wall", () => {
  const walls = apply([], plan([withDoor({ at: [200, 0] })]));
  const doorId = walls.find(w => flagOf(w).opening === "o1").id;
  const p = plan([room("A", 1, [0, 0, 400, 200])], walls);
  assert.ok(p.delete.includes(doorId));
  const after = apply(walls, p);
  assert.equal(after.length, 4);
  assert.ok(after.every(w => !w.door));
});

test("the door state is never touched by a rebuild", () => {
  const rooms = [withDoor({ at: [200, 0] })];
  const walls = apply([], plan(rooms));
  walls.find(w => flagOf(w).opening === "o1").ds = 2;
  assert.ok(isEmpty(plan(rooms, walls)));
});

test("a chain can have a gate", () => {
  const f = chain("F", 1, [[0, 0], [600, 0]], { openings: [{ id: "g", kind: "door", width: 1, at: [300, 0] }] });
  assert.deepEqual(onLine(plan([f]).create, 0).map(span), [[0, 250], [250, 350], [350, 600]]);
});
