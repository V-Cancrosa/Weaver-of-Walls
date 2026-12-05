import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { installFoundryMock, loadClipper, MockScene } from "./foundry-mock.js";
import { rectPoints } from "../scripts/geometry/shapes.js";
import { renderRoomPanelHTML, readRoomPanelForm } from "../scripts/ui/room-panel.js";
import { addRoom, updateRoom } from "../scripts/rooms/room-store.js";
import { registerWallWatch } from "../scripts/rooms/wall-watch.js";

const room = { id: "A", name: "<b>Hall</b>", wall: { move: 20, sight: 0, light: 20, sound: 10, threshold: "glass" } };
const t = k => k;

test("panel without Threshold has no profile field; the name is escaped", () => {
  const html = renderRoomPanelHTML({ room, profiles: null, counts: { detached: 0, suppressed: 0 }, t });
  assert.doesNotMatch(html, /name="threshold"/);
  assert.match(html, /&lt;b&gt;Hall&lt;\/b&gt;/);
  assert.match(html, /name="sight"[\s\S]*value="0" selected/);
});

test("panel with Threshold lists its profiles, the room's one selected", () => {
  const html = renderRoomPanelHTML({ room, profiles: ["glass", "wood-door"], counts: { detached: 1, suppressed: 2 }, t });
  assert.match(html, /<option value="glass" selected>/);
  assert.match(html, /<option value="wood-door">/);
  assert.match(html, /data-wow-restore/, "restore button when walls were taken out of Weaver's hands");
});

test("form values become numbers; an empty profile is none", () => {
  assert.deepEqual(readRoomPanelForm({ name: " Hall ", move: "20", sight: "0", light: "20", sound: "10", threshold: "" }), {
    name: "Hall",
    wall: { move: 20, sight: 0, light: 20, sound: 10, threshold: null }
  });
});

describeThreshold();
function describeThreshold() {
  let scene;
  let applied;
  beforeEach(() => {
    applied = [];
    installFoundryMock({ modules: { threshold: { active: true, api: { apply: async (p, walls) => applied.push([p, walls.map(w => w.id)]) } } } });
    globalThis.ClipperLib = loadClipper();
    scene = new MockScene();
    registerWallWatch();
  });
  const rect = (x0, y0, x1, y1) => ({ kind: "rect", points: rectPoints(x0, y0, x1, y1), levels: [] });

  test("a room's Threshold profile goes to its walls once, and again when it changes", async () => {
    const r = await addRoom(scene, rect(0, 0, 200, 200));
    assert.deepEqual(applied, [], "no profile by default");
    await updateRoom(scene, r.id, { wall: { threshold: "glass" } });
    assert.equal(applied.length, 1);
    assert.equal(applied[0][0], "glass");
    assert.equal(applied[0][1].length, 4);
    await updateRoom(scene, r.id, { name: "Hall" });
    assert.equal(applied.length, 1, "nothing to re-apply");
  });

  test("Threshold's own writes while applying are not taken as hand edits", async () => {
    globalThis.game.modules.get("threshold").api.apply = async (p, walls) => {
      for (const w of walls) {
        await w.update({ sight: 0, "flags.threshold.barrier": { p } }, { thresholdSync: true });
        Hooks.callAll("updateWall", w, { sight: 0, flags: { threshold: { barrier: {} } } }, { thresholdSync: true }, "u1");
      }
    };
    const r = await addRoom(scene, rect(0, 0, 200, 200));
    await updateRoom(scene, r.id, { wall: { threshold: "glass" } });
    await new Promise(res => setTimeout(res, 5));
    for (const w of scene.walls.values()) assert.equal(w.flags["weaver-of-walls"].wall.overrides, undefined);
  });
}
