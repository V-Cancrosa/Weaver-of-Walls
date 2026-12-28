import { test } from "node:test";
import assert from "node:assert/strict";
import { installFoundryMock, MockScene } from "./foundry-mock.js";
import { aimRun, collinearRun, cutWall, isCuttable, planCut } from "../scripts/rooms/wall-cut.js";
import { undo } from "../scripts/rooms/undo.js";

const W = (id, c, extra = {}) => ({ id, c, move: 20, sight: 20, light: 20, sound: 20, door: 0, ds: 0, flags: {}, ...extra });
const coords = walls => walls.map(w => w.c).sort((a, b) => a[0] - b[0] || a[1] - b[1]);

function setup(walls, { profiles = {}, threshold = null } = {}) {
  installFoundryMock(threshold ? { modules: { threshold: { active: true, api: threshold } } } : {});
  game.settings = { get: (_, k) => (k === "openingProfiles" ? profiles : undefined), set: async () => {} };
  return new MockScene({ walls });
}

test("only the GM's own plain walls can be cut", () => {
  assert.equal(isCuttable(W("a", [0, 0, 100, 0])), true);
  assert.equal(isCuttable(W("a", [0, 0, 100, 0], { door: 1 })), false, "a door");
  assert.equal(isCuttable(W("a", [0, 0, 100, 0], { flags: { "weaver-of-walls": { wall: { key: "k", rooms: [] } } } })), false, "Weaver's");
  assert.equal(isCuttable(W("a", [0, 0, 100, 0], { flags: { threshold: { helperOf: "x" } } })), false, "a Threshold helper");
});

test("a run joins straight neighbours end to end, either way round, and stops at a gap or a bend", () => {
  const walls = [
    W("a", [0, 0, 100, 0]),
    W("b", [200, 0, 100, 0]), // drawn backwards
    W("c", [200, 0, 300, 0]),
    W("gap", [400, 0, 500, 0]),
    W("bend", [300, 0, 300, 100]),
    W("door", [300, 0, 350, 0], { door: 1 })
  ];
  const run = collinearRun(walls, walls[1]);
  assert.deepEqual(run.members.map(m => m.wall.id).sort(), ["a", "b", "c"]);
  assert.deepEqual([run.a, run.b].map(p => p.map(Math.round)).sort((x, y) => x[0] - y[0]), [[0, 0], [300, 0]]);
  assert.equal(run.members.find(m => m.wall.id === "b").flip, run.members.find(m => m.wall.id === "a").flip === false);
});

test("a door cut across a joint: pieces keep their own wall's data and direction, the door takes the clicked wall's", () => {
  const a = W("a", [0, 0, 100, 0], { sight: 10 });
  const b = W("b", [200, 0, 100, 0], { flags: { other: { x: 1 } } });
  const run = collinearRun([a, b], b);
  const aim = aimRun([a, b], b, [100, 5], { width: 1, gridSize: 100 });
  const plan = planCut(run, { t1: aim.t1, t2: aim.t2, kind: "door", base: b });
  assert.deepEqual(plan.delete.sort(), ["a", "b"]);
  assert.deepEqual(coords(plan.pieces), [[0, 0, 50, 0], [200, 0, 150, 0]]);
  assert.equal(plan.pieces.find(p => p.c[0] === 0).sight, 10, "a's own senses");
  assert.deepEqual(plan.pieces.find(p => p.c[0] === 200).flags, { other: { x: 1 } }, "b's own flags");
  assert.equal(plan.leaves.length, 1);
  assert.deepEqual(plan.leaves[0].c, [150, 0, 50, 0], "runs the way b runs");
  assert.equal(plan.leaves[0].door, 1);
  assert.equal(plan.leaves[0].sight, 20);
});

test("window and bars get their kind's senses, a passage leaves a gap, a double door two leaves", () => {
  const a = W("a", [0, 0, 400, 0]);
  const run = collinearRun([a], a);
  const win = planCut(run, { t1: 100, t2: 200, kind: "window", base: a }).leaves[0];
  assert.deepEqual([win.move, win.sight, win.light, win.sound, win.door], [20, 0, 0, 10, 0]);
  const bars = planCut(run, { t1: 100, t2: 200, kind: "bars", base: a }).leaves[0];
  assert.deepEqual([bars.sight, bars.sound], [0, 0]);
  const gap = planCut(run, { t1: 100, t2: 200, kind: "passage", base: a });
  assert.equal(gap.leaves.length, 0);
  assert.deepEqual(coords(gap.pieces), [[0, 0, 100, 0], [200, 0, 400, 0]]);
  const dbl = planCut(run, { t1: 100, t2: 300, kind: "door", double: true, base: a });
  assert.deepEqual(coords(dbl.leaves), [[100, 0, 200, 0], [200, 0, 300, 0]]);
});

test("the door never copies a Threshold barrier; 'whole wall' is the clicked wall, not the run", () => {
  const a = W("a", [0, 0, 100, 0]);
  const b = W("b", [100, 0, 300, 0], { flags: { threshold: { something: 1 } } });
  const aim = aimRun([a, b], b, [250, 0], { width: "full", gridSize: 100 });
  assert.deepEqual([aim.t1, aim.t2], [100, 300]);
  const plan = planCut(aim.run, { t1: aim.t1, t2: aim.t2, kind: "door", base: b });
  assert.deepEqual(plan.delete, ["b"], "a is left alone");
  assert.equal(plan.pieces.length, 0);
  assert.deepEqual(plan.leaves[0].flags, {});
});

test("too wide for the run: nothing is cut", async () => {
  const scene = setup([W("a", [0, 0, 100, 0])]);
  assert.equal(await cutWall(scene, { wallId: "a", point: [50, 0], kind: "door", width: 2, gridSize: 100 }), null);
  assert.equal(scene.walls.size, 1);
});

test("a cut is one undo step: the old walls come back with their ids", async () => {
  const scene = setup([W("a", [0, 0, 300, 0], { sight: 10 })]);
  const made = await cutWall(scene, { wallId: "a", point: [150, 0], kind: "door", width: 1, gridSize: 100 });
  assert.equal(made.length, 3);
  assert.deepEqual(coords(Array.from(scene.walls.values())), [[0, 0, 100, 0], [100, 0, 200, 0], [200, 0, 300, 0]]);
  assert.ok(scene.calls.every(c => c.options.weaverSync));
  assert.equal(await undo(scene), true);
  const back = Array.from(scene.walls.values());
  assert.deepEqual(back.map(w => [w.id, w.c, w.sight]), [["a", [0, 0, 300, 0], 10]]);
});

test("with Threshold: the kind's profile goes on the new leaves, a double door is hung as a pair", async () => {
  const applied = [];
  const hung = [];
  const api = {
    apply: async (profile, walls) => {
      applied.push([profile, walls.length]);
      for (const w of walls) w.flags.threshold = { barrier: { profile, geometry: { hinge: "a", swing: 1 } } };
    },
    barriers: { update: async (wall, changes) => hung.push(changes) }
  };
  const scene = setup([W("a", [0, 0, 400, 0])], { profiles: { door: "oak" }, threshold: api });
  await cutWall(scene, { wallId: "a", point: [200, 0], kind: "door", width: 2, double: true, gridSize: 100 });
  assert.deepEqual(applied, [["oak", 2]]);
  assert.equal(hung.length, 2, "both leaves hung");
  await cutWall(scene, { wallId: Array.from(scene.walls.values()).find(w => w.c[0] === 0).id, point: [50, 0], kind: "window", width: 1, gridSize: 100 });
  assert.equal(applied.length, 1, "no profile mapped for windows");
});
