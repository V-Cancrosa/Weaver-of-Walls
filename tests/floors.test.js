import { test } from "node:test";
import assert from "node:assert/strict";
import { copyRoom, newLevelElevation, pruneLevels, sourceLevel, suggestedRooms, toSceneUnits, unitSystem } from "../scripts/levels/floors.js";

test("storey height in scene units: feet to the half foot, metres as they are, other units as given", () => {
  assert.equal(unitSystem("ft"), "ft");
  assert.equal(unitSystem("Feet"), "ft");
  assert.equal(unitSystem("m"), "m");
  assert.equal(unitSystem("metry"), "m");
  assert.equal(unitSystem("sq"), null);
  assert.equal(toSceneUnits(3, "ft"), 10);
  assert.equal(toSceneUnits(2.5, "ft"), 8);
  assert.equal(toSceneUnits(3.25, "m"), 3.25);
  assert.equal(toSceneUnits(3, "squares"), 3);
});

test("a new level sits on top of the viewed one, a cellar under it", () => {
  assert.deepEqual(newLevelElevation({ bottom: 0, top: 10 }, 10, "up"), { bottom: 10, top: 20 });
  assert.deepEqual(newLevelElevation({ bottom: 0, top: 10 }, 8, "down"), { bottom: -8, top: 0 });
  assert.deepEqual(newLevelElevation({ bottom: 0, top: Infinity }, 10, "up"), { bottom: 10, top: 20 }, "an open-ended ground floor");
});

test("suggestions come from the nearest level below; a cellar takes the one above", () => {
  const L = (id, bottom, top) => ({ id, elevation: { bottom, top } });
  const levels = [L("ground", 0, 10), L("first", 10, 20), L("attic", 20, 30), L("cellar", -10, 0)];
  assert.equal(sourceLevel(levels, "attic").id, "first");
  assert.equal(sourceLevel(levels, "ground").id, "cellar");
  assert.equal(sourceLevel(levels, "cellar").id, "ground");
  assert.equal(sourceLevel([L("only", 0, 10)], "only"), null);
});

test("suggested rooms are the lower level's rooms the new level does not have yet", () => {
  const sq = [[0, 0], [100, 0], [100, 100], [0, 100]];
  const rooms = [
    { id: "a", levels: ["g"], source: { kind: "rect", points: sq } },
    { id: "b", levels: ["g"], source: { kind: "rect", points: [[200, 0], [300, 0], [300, 100], [200, 100]] } },
    { id: "a2", levels: ["f"], source: { kind: "polygon", points: [sq[2], sq[3], sq[0], sq[1]] } },
    { id: "a3", levels: ["f"], source: { kind: "rect", points: [sq[1], sq[2], sq[3], sq[0]] } }
  ];
  assert.deepEqual(suggestedRooms(rooms, "g", "f").map(r => r.id), ["b"], "a is already there (other start vertex)");
});

test("a copy keeps outline, name and wall settings, but no openings", () => {
  const room = { id: "a", name: "Hala", order: 1, levels: ["g"], source: { kind: "rect", points: [[0, 0]] }, wall: { move: 20 }, suppressed: ["k"], openings: [{ id: "d" }] };
  const copy = copyRoom(room, "f", { id: "x", order: 7 });
  assert.deepEqual(copy, { id: "x", name: "Hala", order: 7, levels: ["f"], source: { kind: "rect", points: [[0, 0]] }, wall: { move: 20 }, suppressed: [], openings: [] });
  assert.equal(room.openings.length, 1, "the original is untouched");
});

test("after a level is deleted its rooms go; rooms on other levels and V13 rooms stay", () => {
  const rooms = [
    { id: "a", levels: ["g"] },
    { id: "b", levels: ["f"] },
    { id: "c", levels: ["g", "f"] },
    { id: "d", levels: [] }
  ];
  const { rooms: kept, removed } = pruneLevels(rooms, ["g"]);
  assert.deepEqual(removed, ["b"]);
  assert.deepEqual(kept.map(r => [r.id, r.levels]), [["a", ["g"]], ["c", ["g"]], ["d", []]]);
});

/* ---------------- on the scene ---------------- */

import { installFoundryMock, loadClipper, MockCollection, MockScene } from "./foundry-mock.js";
import { rectPoints } from "../scripts/geometry/shapes.js";
import { renderFloorHTML } from "../scripts/ui/palette.js";

async function levelScene() {
  installFoundryMock({ isGM: true });
  globalThis.game.release = { generation: 14 };
  globalThis.ClipperLib = loadClipper();
  const scene = new MockScene();
  scene.grid = { size: 100, distance: 5, units: "ft" };
  scene.levels = new MockCollection([["g", { id: "g", name: "Parter", elevation: { bottom: 0, top: 10 } }]]);
  scene.createEmbeddedDocuments = async function (type, data) {
    if (type !== "Level") return MockScene.prototype.createEmbeddedDocuments.call(this, type, data);
    const made = data.map((d, i) => ({ id: `lvl${this.levels.size + i}`, ...d }));
    for (const l of made) this.levels.set(l.id, l);
    return made;
  };
  scene.view = async ({ level }) => (globalThis.canvas.level = scene.levels.get(level));
  globalThis.canvas = { scene, level: scene.levels.get("g"), grid: { size: 100, isGridless: true }, stage: { scale: { x: 1 } } };
  return scene;
}

test("a new floor goes on top of the viewed level with the storey height in scene units, and is viewed", async () => {
  const scene = await levelScene();
  const { createFloor } = await import("../scripts/levels/floor-ops.js");
  const level = await createFloor(scene, { name: "Poddasze", background: "maps/attic.webp" });
  assert.deepEqual(level.elevation, { bottom: 10, top: 20 }, "3 m = 10 ft");
  assert.deepEqual(level.background, { src: "maps/attic.webp" });
  assert.equal(canvas.level.id, level.id);
  const cellar = await createFloor(scene, { name: "Piwnica", dir: "down" });
  assert.deepEqual(cellar.elevation, { bottom: 0, top: 10 }, "under the viewed (attic) level");
});

test("rooms copied to a level keep their order and become rooms of that level; undo takes them back", async () => {
  const scene = await levelScene();
  const { addRoom, copyRoomsToLevel, getRooms } = await import("../scripts/rooms/room-store.js");
  const { undo } = await import("../scripts/rooms/undo.js");
  await addRoom(scene, { kind: "rect", points: rectPoints(0, 0, 400, 300), levels: ["g"] });
  await addRoom(scene, { kind: "rect", points: rectPoints(400, 0, 600, 300), levels: ["g"] });
  const [a, b] = getRooms(scene);
  const made = await copyRoomsToLevel(scene, [b.id, a.id], "f");
  assert.deepEqual(made.map(r => r.name), [a.name, b.name]);
  assert.ok(made.every(r => r.levels[0] === "f" && r.order > b.order));
  assert.equal([...scene.walls.values()].filter(w => (w.levels ?? []).includes("f")).length, 7, "own walls on the new level, shared one once");
  await undo(scene);
  assert.equal(getRooms(scene).length, 2);
});

test("a deleted level takes its rooms along", async () => {
  const scene = await levelScene();
  const { addRoom, getRooms, pruneDeletedLevels } = await import("../scripts/rooms/room-store.js");
  await addRoom(scene, { kind: "rect", points: rectPoints(0, 0, 400, 300), levels: ["g"] });
  await addRoom(scene, { kind: "rect", points: rectPoints(0, 0, 400, 300), levels: ["gone"] });
  const orphan = getRooms(scene)[1].id;
  assert.deepEqual(await pruneDeletedLevels(scene), [orphan]);
  assert.equal(getRooms(scene).length, 1);
  assert.deepEqual(await pruneDeletedLevels(scene), [], "nothing more to do");
});

test("the floor palette: presets in metres, feet shown beside, suggestion count", () => {
  const t = k => ({ "WOW.Floor.From": "From {level}: {n}" })[k] ?? k;
  const html = renderFloorHTML({ height: 3, units: "ft", system: "ft", from: "Parter", count: 2, name: "Piętro 1" }, t);
  assert.match(html, /data-floor-height="3"><span>3 m/);
  assert.match(html, /class="wow-pick active" data-floor-height="3"/);
  assert.match(html, /m ≈ 10 ft/);
  assert.match(html, /From Parter: 2/);
  assert.doesNotMatch(renderFloorHTML({ height: 3, units: "sq", system: null, from: null, count: 0, name: "x" }, t), /data-floor-height|acceptAll/);
});

test("floor tool: a click on a faint room of the level below takes it over", async () => {
  const scene = await levelScene();
  const { addRoom, getRooms } = await import("../scripts/rooms/room-store.js");
  await addRoom(scene, { kind: "rect", points: rectPoints(0, 0, 400, 300), levels: ["g"] });
  scene.levels.set("f", { id: "f", name: "Piętro", elevation: { bottom: 10, top: 20 } });
  canvas.level = scene.levels.get("f");
  globalThis.foundry.canvas = { layers: { InteractionLayer: class {} } };
  globalThis.ui.controls = { tool: { name: "floor" } };
  const { getWeaverLayerClass } = await import("../scripts/canvas/weaver-layer.js");
  const layer = new (getWeaverLayerClass())();
  assert.equal(layer.floorSuggestion().rooms.length, 1);
  await layer._onClickLeft({ getLocalPosition: () => ({ x: 900, y: 900 }) });
  assert.equal(getRooms(scene).length, 1, "a miss takes nothing");
  await layer._onClickLeft({ getLocalPosition: () => ({ x: 100, y: 100 }) });
  assert.deepEqual(getRooms(scene).map(r => r.levels[0]), ["g", "f"]);
  assert.equal(layer.floorSuggestion().rooms.length, 0);
});
