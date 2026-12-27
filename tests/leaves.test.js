import { test } from "node:test";
import assert from "node:assert/strict";
import { installFoundryMock, loadClipper, MockScene } from "./foundry-mock.js";
import { rectPoints } from "../scripts/geometry/shapes.js";
import { hangDoubleDoors, mirrorLeaves, repairDoubleDoors } from "../scripts/rooms/leaves.js";
import { addOpening, addRoom, moveRoom } from "../scripts/rooms/room-store.js";

/** Where the free end of a leaf goes when it turns 90° (1 = clockwise on screen, as in Threshold). */
function opened(c, { hinge, swing }) {
  const [hx, hy, fx, fy] = hinge === "b" ? [c[2], c[3], c[0], c[1]] : c;
  return [hx - swing * (fy - hy), hy + swing * (fx - hx)];
}

test("leaves hang on the outer ends and open to the same side, however their walls run", () => {
  const L = [100, 0, 200, 0];
  const R = [200, 0, 300, 0];
  const flip = c => [c[2], c[3], c[0], c[1]];
  for (const pair of [[L, R], [flip(L), R], [L, flip(R)], [flip(L), flip(R)], [R, L]]) {
    const hang = mirrorLeaves(pair.map(c => ({ c, hinge: "a", swing: 1 })));
    if (!hang.length) continue; // both walls already start at the jambs
    const [p, q] = pair.map((c, i) => opened(c, hang[i]));
    assert.deepEqual([p[0], q[0]].sort((a, b) => a - b), [100, 300], "both hinges at the jambs");
    assert.equal(p[1], q[1], "same side");
    assert.equal(Math.abs(p[1]), 100);
  }
});

test("a pair that is hung right, or was set up by the GM, stays as it is", () => {
  const pair = (s1, s2) => [{ c: [100, 0, 200, 0], hinge: "a", swing: s1 }, { c: [200, 0, 300, 0], hinge: "b", swing: s2 }];
  assert.deepEqual(mirrorLeaves(pair(1, -1)), []);
  assert.deepEqual(mirrorLeaves(pair(-1, 1)), [], "opening to the other side is fine too");
  assert.deepEqual(mirrorLeaves([{ c: [0, 0, 100, 0] }]), [], "a single leaf is not a pair");
  assert.deepEqual(mirrorLeaves([{ c: [0, 0, 100, 0] }, { c: [300, 0, 400, 0] }]), [], "not touching");
});

test("the side of the rightly hung leaf decides", () => {
  const hang = mirrorLeaves([{ c: [100, 0, 200, 0], hinge: "a", swing: -1 }, { c: [200, 0, 300, 0], hinge: "a", swing: -1 }]);
  assert.deepEqual(hang, [{ hinge: "a", swing: -1 }, { hinge: "b", swing: 1 }]);
});

/** Threshold as far as Weaver needs it: apply() gives every wall the same barrier. */
function fakeThreshold() {
  const updates = [];
  const api = {
    apply: async (profile, walls) => {
      for (const w of walls) w.flags.threshold = { barrier: { profile, state: "closed", geometry: { hinge: "a", swing: 1, closedC: [...w.c] } } };
    },
    barriers: {
      update: async (wall, changes) => {
        updates.push([wall.id, changes]);
        const b = wall.flags.threshold.barrier;
        Object.assign(b, changes, { geometry: { ...b.geometry, ...changes.geometry } });
      }
    }
  };
  installFoundryMock({ modules: { threshold: { active: true, api } } });
  globalThis.ClipperLib = loadClipper();
  const settings = { openingProfiles: { door: "door" }, doubleDoorsHung: false };
  game.settings = { get: (_, k) => settings[k], set: async (_, k, v) => { settings[k] = v; } };
  game.users = { activeGM: { isSelf: true } };
  return { api, updates, settings };
}
const geometry = scene => [...scene.walls.values()].filter(w => w.flags["weaver-of-walls"].wall.opening)
  .sort((a, b) => Math.min(a.c[0], a.c[2]) - Math.min(b.c[0], b.c[2])).map(w => w.flags.threshold.barrier.geometry);
const opposite = ([l, r]) => { assert.notEqual(l.hinge, r.hinge); assert.equal(l.swing, -r.swing); };

test("a double door drawn in a room opens as a pair, and still does after the room moves", async () => {
  fakeThreshold();
  const scene = new MockScene();
  const room = await addRoom(scene, { kind: "rect", points: rectPoints(0, 0, 400, 200), levels: [] });
  await addOpening(scene, room.id, { kind: "door", width: 2, double: true, at: [200, 0] });
  opposite(geometry(scene));
  const sides = () => {
    const walls = [...scene.walls.values()].filter(w => w.flags["weaver-of-walls"].wall.opening);
    return walls.map(w => opened(w.c, w.flags.threshold.barrier.geometry)[1]);
  };
  const before = sides();
  assert.equal(before[0], before[1]);
  // Moved by exactly one leaf: the right leaf's wall now stands where the left one stood.
  await moveRoom(scene, room.id, 100, 0);
  opposite(geometry(scene));
  assert.deepEqual(sides(), before, "still opens to the same side");
});

test("double doors of older worlds are repaired once", async () => {
  const { api, updates, settings } = fakeThreshold();
  const leaf = (id, c) => ({ id, c, door: 1, flags: { "weaver-of-walls": { wall: { key: "", rooms: ["A"], opening: "o" } } } });
  const scene = new MockScene({ walls: [leaf("l", [100, 0, 200, 0]), leaf("r", [200, 0, 300, 0])] });
  await api.apply("door", [...scene.walls.values()]);
  // The left leaf stands ajar: its wall is turned away, its closed place is remembered.
  scene.walls.get("l").c = [100, 0, 171, 71];
  game.scenes = [scene];
  await repairDoubleDoors();
  opposite(geometry(scene));
  assert.deepEqual(geometry(scene)[0].closedC, [100, 0, 200, 0]);
  assert.equal(settings.doubleDoorsHung, true);
  const n = updates.length;
  await repairDoubleDoors();
  assert.equal(updates.length, n);
});

test("without Threshold there is nothing to hang", async () => {
  installFoundryMock();
  assert.equal(await hangDoubleDoors(new MockScene()), 0);
});
