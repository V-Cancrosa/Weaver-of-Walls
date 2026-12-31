import { test } from "node:test";
import assert from "node:assert/strict";
import { installFoundryMock, loadClipper, MockCollection, MockScene } from "./foundry-mock.js";
import { connectorChains, connectorFromDrag, landing, railingPath, transitPlan, TRANSIT_SECONDS } from "../scripts/levels/connectors.js";
import { planWalls } from "../scripts/rooms/wall-plan.js";

const clipper = loadClipper();
const stairs = (extra = {}) => ({ id: "s1", kind: "stairs", rect: [100, 100, 200, 400], dir: "n", from: "g", to: "f", seconds: 3, ...extra });

test("a drag gives the rectangle and, along its longer axis, where the stairs lead up", () => {
  assert.deepEqual(connectorFromDrag([200, 400], [100, 100]), { rect: [100, 100, 200, 400], dir: "n" });
  assert.equal(connectorFromDrag([100, 100], [200, 400]).dir, "s");
  assert.equal(connectorFromDrag([100, 100], [500, 150]).dir, "e");
  assert.equal(connectorFromDrag([500, 100], [100, 150]).dir, "w");
  assert.equal(connectorFromDrag([0, 0], [10, 300], { min: 50 }), null, "too thin");
});

test("the railing round a stairwell has three sides, open where the stairs come out", () => {
  const path = railingPath([100, 100, 200, 400], "n");
  assert.deepEqual(path, [[100, 100], [100, 400], [200, 400], [200, 100]]);
  // The open side is the north edge: no segment from (100,100) to (200,100).
  const segs = path.slice(1).map((p, i) => [...path[i], ...p].join());
  assert.ok(!segs.includes("100,100,200,100") && !segs.includes("200,100,100,100"));
  assert.equal(railingPath([0, 0, 100, 100], "e")[0].join(), "100,0");
});

test("stairs land at the far end, ladders on the spot", () => {
  assert.deepEqual(landing(stairs(), true, 100), [150, 150], "up: the north end");
  assert.deepEqual(landing(stairs(), false, 100), [150, 350], "down: the south end");
  assert.equal(landing(stairs({ kind: "ladder" }), true, 100), null);
  const up = transitPlan(stairs(), "from", { x: 140, y: 340, width: 1, height: 1 }, 100);
  assert.deepEqual(up, { level: "f", x: 100, y: 100, seconds: 3, up: true, arriveAt: "to" });
  const down = transitPlan(stairs({ kind: "ladder", seconds: undefined }), "to", { x: 140, y: 340 }, 100);
  assert.deepEqual(down, { level: "g", x: 140, y: 340, seconds: TRANSIT_SECONDS.ladder, up: false, arriveAt: "from" });
});

test("stairs put a railing on the floor above; ladders put nothing", () => {
  const chains = connectorChains([stairs(), stairs({ id: "l1", kind: "ladder" })]);
  assert.equal(chains.length, 1);
  assert.deepEqual(chains[0].levels, ["f"]);
  const walls = planWalls({ rooms: chains, walls: [], clipper, withLevels: true, gridSize: 100 }).create;
  assert.equal(walls.length, 3);
  for (const w of walls) {
    assert.deepEqual([w.move, w.sight, w.light, w.sound], [20, 0, 0, 0]);
    assert.deepEqual(w.levels, ["f"]);
  }
});

test("connectors keep their regions: one per end, made, kept and dropped with the list", async () => {
  installFoundryMock();
  const { syncRegions } = await import("../scripts/levels/connector-store.js");
  const scene = new MockScene({ flags: { "weaver-of-walls": { connectors: [stairs()] } } });
  assert.deepEqual(await syncRegions(scene), { created: 2, deleted: 0 });
  const regions = [...scene.regions];
  assert.deepEqual(regions.map(r => [...r.levels]).sort(), [["f"], ["g"]]);
  assert.equal(regions[0].behaviors[0].type, "weaver-of-walls.transit");
  assert.deepEqual(await syncRegions(scene), { created: 0, deleted: 0 }, "nothing to do");
  scene.flags["weaver-of-walls"].connectors[0].rect = [100, 100, 300, 400];
  assert.deepEqual(await syncRegions(scene), { created: 2, deleted: 2 }, "a changed rectangle: new regions");
  scene.flags["weaver-of-walls"].connectors = [];
  assert.deepEqual(await syncRegions(scene), { created: 0, deleted: 2 });
});

test("adding stairs makes the regions and the railing; undo takes them back", async () => {
  installFoundryMock();
  globalThis.game.settings = { get: () => ({}) };
  globalThis.canvas.grid = { size: 100 };
  globalThis.game.release = { generation: 14 };
  const { addConnector } = await import("../scripts/levels/connector-store.js");
  const { undo } = await import("../scripts/rooms/undo.js");
  const scene = new MockScene({ flags: { "weaver-of-walls": { rooms: [] } } });
  scene.grid = { size: 100 };
  scene.levels = new MockCollection([["g", { id: "g" }], ["f", { id: "f" }]]);
  const made = await addConnector(scene, { kind: "stairs", rect: [100, 100, 200, 400], dir: "n", from: "g", to: "f" });
  assert.equal(made.seconds, 3);
  assert.equal(scene.regions.size, 2);
  assert.equal(scene.walls.size, 3, "the railing");
  assert.ok(await undo(scene));
  assert.equal(scene.getFlag("weaver-of-walls", "connectors").length, 0);
  assert.equal(scene.regions.size, 0);
  assert.equal(scene.walls.size, 0);
});

test("a token on its way: players cannot move it, the GM and Weaver can, a stale lock lets go", async () => {
  installFoundryMock();
  const { isLocked, TRANSIT_OPTION } = await import("../scripts/levels/transit.js");
  const token = { flags: { "weaver-of-walls": { transit: { to: "f", until: 1000 } } } };
  assert.equal(isLocked(token, { x: 5 }, {}, { now: 500 }), true);
  assert.equal(isLocked(token, { name: "x" }, {}, { now: 500 }), false, "not a move");
  assert.equal(isLocked(token, { x: 5 }, {}, { isGM: true, now: 500 }), false);
  assert.equal(isLocked(token, { x: 5 }, { [TRANSIT_OPTION]: true }, { now: 500 }), false);
  assert.equal(isLocked(token, { x: 5 }, {}, { now: 20000 }), false, "stale");
  assert.equal(isLocked({ flags: {} }, { x: 5 }), false);
});

function transitWorld() {
  installFoundryMock();
  const scene = new MockScene({ flags: { "weaver-of-walls": { connectors: [stairs()] } } });
  scene.grid = { size: 100 };
  scene.levels = new MockCollection([["g", { id: "g", elevation: { bottom: 0 } }], ["f", { id: "f", elevation: { bottom: 10 } }]]);
  const region = end => ({ id: `r-${end}`, uuid: `Region.r-${end}`, flags: { "weaver-of-walls": { connector: { id: "s1", end } } } });
  scene.regions = new MockCollection([["r-from", region("from")], ["r-to", region("to")]]);
  const updates = [];
  const token = {
    uuid: "Token.t1", name: "Ania", x: 140, y: 340, width: 1, height: 1, parent: scene, flags: {},
    async update(changes, options) { updates.push([changes, options]); return this; },
    testUserPermission: u => u.id === "p1"
  };
  const docs = { "Token.t1": token, "Region.r-from": scene.regions.get("r-from"), "Region.r-to": scene.regions.get("r-to") };
  globalThis.fromUuid = async uuid => docs[uuid];
  const sent = [];
  globalThis.game.socket = { emit: (...a) => sent.push(a), on: () => {} };
  const gm = { id: "u1", isGM: true, isSelf: true };
  globalThis.game.users = Object.assign([gm, { id: "p1", isGM: false }], { activeGM: gm });
  return { scene, token, updates, sent };
}

test("the GM holds the token, tells its owner, then puts it on the far end of the stairs upstairs", async () => {
  const { scene, updates, sent } = transitWorld();
  const { runTransit, TRANSIT_OPTION } = await import("../scripts/levels/transit.js");
  const waited = [];
  const plan = await runTransit({ tokenUuid: "Token.t1", regionUuid: "Region.r-from" }, { wait: async ms => waited.push(ms) });
  assert.equal(plan.level, "f");
  assert.deepEqual(waited, [3000]);
  assert.equal(updates[0][0]["flags.weaver-of-walls.transit"].to, "f", "held first");
  const [moved, options] = updates[1];
  assert.deepEqual([moved.x, moved.y, moved.level, moved.elevation], [100, 100, "f", 10]);
  assert.equal(moved["flags.weaver-of-walls.arrived"], "r-to", "won't walk straight back down");
  assert.equal(moved["flags.weaver-of-walls.transit"], null);
  assert.ok(options[TRANSIT_OPTION]);
  const progress = sent.find(([, m]) => m.type === "progress")[1];
  assert.deepEqual(progress.users, ["p1"], "only the owner gets the bar");
  assert.ok(sent.some(([, m]) => m.type === "done" && m.level === "f"));
  void scene;
});

test("stopped by the GM, the token stays where it started", async () => {
  const { updates } = transitWorld();
  const { cancelTransit, runTransit } = await import("../scripts/levels/transit.js");
  const plan = await runTransit({ tokenUuid: "Token.t1", regionUuid: "Region.r-from" }, { wait: () => cancelTransit("Token.t1") });
  assert.equal(plan, null);
  assert.ok(updates.every(([c]) => !("x" in c)), "never moved");
  assert.equal(updates.at(-1)[0]["flags.weaver-of-walls.transit"], null, "lock released");
});

test("without a GM the player is told and nothing happens; a player's request goes to the GM", async () => {
  transitWorld();
  const { requestTransit } = await import("../scripts/levels/transit.js");
  game.users.activeGM = null;
  assert.equal(await requestTransit({ uuid: "Token.t1" }, { uuid: "Region.r-from" }), false);
  assert.deepEqual(ui.notifications.notes.at(-1), ["warn", "WOW.Transit.NoGM"]);
  const { sent } = transitWorld();
  game.users.activeGM = { id: "gm", isSelf: false };
  assert.equal(await requestTransit({ uuid: "Token.t1" }, { uuid: "Region.r-from" }), true);
  assert.deepEqual(sent[0], ["module.weaver-of-walls", { type: "request", tokenUuid: "Token.t1", regionUuid: "Region.r-from" }]);
});

test("walking into the end it just arrived on does nothing; walking off it clears that", async () => {
  const { token } = transitWorld();
  const { onTokenIn, onTokenOut } = await import("../scripts/levels/transit.js");
  token.flags = { "weaver-of-walls": { arrived: "r-to" } };
  const asked = [];
  game.socket.emit = (...a) => asked.push(a);
  game.users.activeGM = { id: "gm", isSelf: false };
  await onTokenIn({ user: { isSelf: true }, region: { id: "r-to", uuid: "Region.r-to" }, data: { token } });
  assert.equal(asked.length, 0);
  let unset = null;
  token.unsetFlag = async (scope, key) => (unset = key);
  await onTokenOut({ user: { isSelf: true }, region: { id: "r-to" }, data: { token } });
  assert.equal(unset, "arrived");
  await onTokenIn({ user: { isSelf: false }, region: { id: "r-from", uuid: "Region.r-from" }, data: { token: { ...token, flags: {} } } });
  assert.equal(asked.length, 0, "another client's move is not ours to send");
});

test("a deleted level takes its stairs with it", async () => {
  installFoundryMock();
  const { pruneConnectors, syncRegions } = await import("../scripts/levels/connector-store.js");
  const scene = new MockScene({ flags: { "weaver-of-walls": { connectors: [stairs(), stairs({ id: "s2", from: "f", to: "a" })] } } });
  scene.levels = new MockCollection([["g", { id: "g" }], ["f", { id: "f" }]]);
  await syncRegions(scene);
  assert.equal(await pruneConnectors(scene), 1);
  assert.deepEqual(scene.getFlag("weaver-of-walls", "connectors").map(c => c.id), ["s1"]);
  assert.equal(scene.regions.size, 2);
});

test("each end gets Weaver's texture, turned the way the stairs lead; ladders lie along the long side", async () => {
  const { tileData, textureOf } = await import("../scripts/levels/connectors.js");
  const up = tileData(stairs(), "from", 0);
  assert.equal(up.texture.src, "modules/weaver-of-walls/assets/textures/stairs-wood.svg");
  // V14: a tile stands on its origin, the centre of the rectangle (seen in Foundry: top-left was taken as the centre).
  assert.deepEqual([up.x, up.y, up.width, up.height, up.rotation, up.levels], [150, 250, 100, 300, 0, ["g"]]);
  assert.deepEqual([up.texture.anchorX, up.texture.anchorY], [0.5, 0.5]);
  // East-going stairs 300 wide, 100 tall: laid out tall and turned a quarter round the centre (250, 150).
  const east = tileData(stairs({ rect: [100, 100, 400, 200], dir: "e" }), "to", 10);
  assert.deepEqual([east.x, east.y, east.width, east.height, east.rotation, east.elevation, east.levels], [250, 150, 100, 300, 90, 10, ["f"]]);
  assert.equal(tileData(stairs({ dir: "s" }), "from").rotation, 180);
  const ladder = stairs({ kind: "ladder", rect: [0, 0, 300, 100], dir: "n" });
  assert.equal(tileData(ladder, "from").rotation, 90, "along the long side");
  assert.match(textureOf(ladder, "to"), /hatch-wood\.svg$/);
  assert.match(textureOf(stairs({ kind: "trapdoor" }), "to"), /trapdoor-wood\.svg$/);
  assert.equal(textureOf(stairs({ texture: "maps/my-stairs.webp" }), "to"), "maps/my-stairs.webp", "the GM's own on both ends");
});

test("tiles follow the connectors: laid, kept, replaced when changed, dropped with them", async () => {
  installFoundryMock();
  const { syncTiles } = await import("../scripts/levels/connector-store.js");
  const scene = new MockScene({ flags: { "weaver-of-walls": { connectors: [stairs()] } } });
  scene.levels = new MockCollection([["g", { id: "g", elevation: { bottom: 0 } }], ["f", { id: "f", elevation: { bottom: 10 } }]]);
  scene.tiles.set("mine", Object.assign({ id: "mine", flags: {} }));
  assert.deepEqual(await syncTiles(scene), { created: 2, deleted: 0 });
  assert.deepEqual([...scene.tiles].map(t => t.elevation ?? null).sort(), [0, 10, null]);
  assert.deepEqual(await syncTiles(scene), { created: 0, deleted: 0 });
  scene.flags["weaver-of-walls"].connectors[0].texture = "maps/x.webp";
  assert.deepEqual(await syncTiles(scene), { created: 2, deleted: 2 });
  scene.flags["weaver-of-walls"].connectors = [];
  assert.deepEqual(await syncTiles(scene), { created: 0, deleted: 2 });
  assert.ok(scene.tiles.has("mine"), "the GM's own tiles are left alone");
});

test("a room with no profile of its own takes the world's: walls and fences apart, none means none", async () => {
  const { wallProfile } = await import("../scripts/rooms/wall-plan.js");
  const profiles = { wall: "Kamień", fence: "Drewniany płot" };
  assert.equal(wallProfile({ move: 20, sight: 20, threshold: null }, profiles), "Kamień");
  assert.equal(wallProfile({ move: 20, sight: 0, threshold: null }, profiles), "Drewniany płot", "fences and railings");
  assert.equal(wallProfile({ move: 20, sight: 20, threshold: "Cegła" }, profiles), "Cegła");
  assert.equal(wallProfile({ move: 20, sight: 20, threshold: "none" }, profiles), null);
  assert.equal(wallProfile({ move: 0, sight: 20, threshold: null }, profiles), null, "a window-like wall");
  assert.equal(wallProfile({ move: 20, sight: 20, threshold: null }, {}), null, "old scenes: nothing changes");
});

const lift = (extra = {}) => ({ id: "L1", kind: "lift", rect: [500, 100, 600, 200], dir: "s", from: "g", to: "a", stops: ["g", "f", "a"], seconds: 5, ...extra });

test("a lift: its ends are its stops, the time grows with the floors, the token stays on its spot", async () => {
  const { endsOf, liftSeconds } = await import("../scripts/levels/connectors.js");
  assert.deepEqual(endsOf(lift()).map(e => e.end), ["g", "f", "a"]);
  assert.deepEqual(endsOf(stairs()).map(e => [e.end, e.level]), [["from", "g"], ["to", "f"]], "stairs as before");
  assert.equal(liftSeconds(lift(), "g", "f"), 5);
  assert.equal(liftSeconds(lift(), "g", "a"), 6);
  const up = transitPlan(lift(), "g", { x: 520, y: 120 }, 100, "a");
  assert.deepEqual(up, { level: "a", x: 520, y: 120, seconds: 6, up: true, arriveAt: "a", wait: 0 });
  assert.equal(transitPlan(lift(), "f", { x: 0, y: 0 }, 100, "g").up, false);
  assert.equal(transitPlan(lift(), "g", { x: 0, y: 0 }, 100, "g"), null, "not to where it is");
  assert.equal(transitPlan(lift(), "g", { x: 0, y: 0 }, 100, "x"), null, "not off its stops");
});

test("a lift's shaft is a room on all its stops with a door on the arrow's side of each", async () => {
  const [shaft] = connectorChains([lift()]);
  assert.deepEqual(shaft.levels, ["g", "f", "a"]);
  assert.equal(shaft.source.kind, "rect");
  assert.deepEqual(shaft.openings.map(o => [o.kind, o.level, o.at.join()]), [["door", "g", "550,200"], ["door", "f", "550,200"], ["door", "a", "550,200"]]);
  const walls = planWalls({ rooms: [shaft], walls: [], clipper, withLevels: true, gridSize: 100 }).create;
  const doors = walls.filter(w => w.door);
  assert.equal(doors.length, 3, "one door on each level");
  assert.deepEqual(doors.map(d => d.levels).sort(), [["a"], ["f"], ["g"]]);
  const sides = walls.filter(w => !w.door);
  assert.ok(sides.some(w => w.levels.length === 3), "the shaft's other walls are one wall on all three levels");
});

test("a lift gets a region and a tile on every stop; a deleted stop takes the lift", async () => {
  installFoundryMock();
  const { pruneConnectors, syncRegions, syncTiles } = await import("../scripts/levels/connector-store.js");
  const scene = new MockScene({ flags: { "weaver-of-walls": { connectors: [lift()] } } });
  scene.levels = new MockCollection([["g", { id: "g", name: "Parter" }], ["f", { id: "f", name: "Piętro" }], ["a", { id: "a", name: "Strych" }]]);
  assert.deepEqual(await syncRegions(scene, { label: (c, end, s) => s.levels.get(end).name }), { created: 3, deleted: 0 });
  assert.deepEqual([...scene.regions].map(r => r.name).sort(), ["Parter", "Piętro", "Strych"]);
  assert.deepEqual(await syncTiles(scene), { created: 3, deleted: 0 });
  assert.ok([...scene.tiles].every(t => t.rotation === 180));
  assert.deepEqual([...scene.tiles].map(t => [t.levels[0], t.texture.src.split("/").pop()]).sort(), [["a", "shaft-wood.svg"], ["f", "shaft-wood.svg"], ["g", "lift-wood.svg"]], "the cabin stands on the lowest stop; the others show the empty shaft");
  scene.levels.delete("f");
  assert.equal(await pruneConnectors(scene), 1);
  assert.equal(scene.regions.size, 0);
});

test("stepping into a lift asks where to; staying sends nothing, a floor goes to the GM", async () => {
  const { scene, token, sent } = transitWorld();
  scene.flags["weaver-of-walls"].connectors = [lift()];
  scene.levels.set("a", { id: "a", name: "Strych", elevation: { bottom: 20 } });
  const { liftChoices, onTokenIn } = await import("../scripts/levels/transit.js");
  assert.deepEqual(liftChoices(lift(), "g", scene).map(c => c.id), ["a", "f"], "top first, not where it is");
  game.users.activeGM = { id: "gm", isSelf: false };
  const region = { id: "rg", uuid: "Region.rg", parent: scene, flags: { "weaver-of-walls": { connector: { id: "L1", end: "g" } } } };
  await onTokenIn({ user: { isSelf: true }, region, data: { token } }, { choose: async () => null });
  assert.equal(sent.length, 0);
  let asked = null;
  await onTokenIn({ user: { isSelf: true }, region, data: { token } }, { choose: async (c, here) => ((asked = here), "a") });
  assert.equal(asked, "g");
  assert.deepEqual(sent[0][1], { type: "request", tokenUuid: "Token.t1", regionUuid: "Region.rg", target: "a" });
});

test("the GM takes the token up the lift to the chosen floor, on the same spot", async () => {
  const { scene, updates } = transitWorld();
  scene.flags["weaver-of-walls"].connectors = [lift()];
  scene.levels.set("a", { id: "a", elevation: { bottom: 20 } });
  const region = end => ({ id: `r${end}`, uuid: `Region.r${end}`, flags: { "weaver-of-walls": { connector: { id: "L1", end } } } });
  scene.regions = new MockCollection(["g", "a"].map(e => [`r${e}`, region(e)]));
  const prev = globalThis.fromUuid;
  globalThis.fromUuid = async uuid => (uuid === "Region.rg" ? scene.regions.get("rg") : prev(uuid));
  const { runTransit } = await import("../scripts/levels/transit.js");
  const waited = [];
  const plan = await runTransit({ tokenUuid: "Token.t1", regionUuid: "Region.rg", target: "a" }, { wait: async ms => waited.push(ms) });
  assert.deepEqual(waited, [6000]);
  const moved = updates.at(-1)[0];
  assert.deepEqual([moved.x, moved.y, moved.level, moved.elevation, moved["flags.weaver-of-walls.arrived"]], [140, 340, "a", 20, "ra"]);
  assert.equal(plan.up, true);
  assert.equal(await runTransit({ tokenUuid: "Token.t1", regionUuid: "Region.rg" }, { wait: async () => {} }), null, "no floor chosen: nothing");
});

test("a lift inside a hall: the hall gets a cavity, the shaft's walls are not doubled", async () => {
  const hall = { id: "hall", name: "hall", order: 1, levels: ["g", "f", "a"], source: { kind: "rect", points: [[0, 0], [1000, 0], [1000, 600], [0, 600]] }, wall: { move: 20, sight: 20, light: 20, sound: 20, threshold: null }, suppressed: [], openings: [] };
  const walls = planWalls({ rooms: [hall, ...connectorChains([lift()])], walls: [], clipper, withLevels: true, gridSize: 100 }).create;
  const key = w => [...w.c.slice(0, 2), ...w.c.slice(2)].join() + "@" + w.levels.join();
  assert.equal(new Set(walls.map(key)).size, walls.length, "no wall twice");
  const shaftEdge = walls.filter(w => w.c.every((v, i) => (i % 2 ? v >= 100 && v <= 200 : v >= 500 && v <= 600)));
  assert.ok(shaftEdge.length >= 4, "the shaft's walls are there");
  assert.ok(shaftEdge.filter(w => !w.door).every(w => w.flags["weaver-of-walls"].wall.rooms.length === 2), "shared by hall and shaft");
});

test("materials: each kind has its own, stairs also in stone; a painted image wins over the vector one", async () => {
  const { materialOf, PAINTED, textureOf } = await import("../scripts/levels/connectors.js");
  assert.equal(materialOf(stairs()), "wood");
  assert.equal(materialOf(stairs({ material: "stone" })), "stone");
  assert.equal(materialOf(stairs({ kind: "ladder", material: "stone" })), "wood", "ladders come in wood and metal only");
  assert.match(textureOf(stairs({ material: "metal" }), "from"), /stairs-metal\.svg$/);
  PAINTED.add("stairs-metal");
  try {
    assert.match(textureOf(stairs({ material: "metal" }), "from"), /stairs-metal\.webp$/);
  } finally {
    PAINTED.delete("stairs-metal");
  }
});

test("a lift's cabin: shown where it stands; called from elsewhere it comes first", async () => {
  const { cabinOf, textureOf } = await import("../scripts/levels/connectors.js");
  const l = lift({ cabin: "a", material: "metal" });
  assert.equal(cabinOf(l), "a");
  assert.match(textureOf(l, "a"), /lift-metal\.svg$/);
  assert.match(textureOf(l, "g"), /shaft-metal\.svg$/);
  // Called from the ground floor while the cabin is in the attic (2 floors away: 6 s), then up one floor (5 s).
  const plan = transitPlan(l, "g", { x: 0, y: 0 }, 100, "f");
  assert.deepEqual([plan.wait, plan.seconds], [6, 11]);
  assert.equal(cabinOf(lift({ cabin: "gone" })), "g", "an unknown level: the lowest stop");
});

test("an empty shaft: open on every stop, climbed floor by floor", async () => {
  const shaft = lift({ id: "S1", kind: "shaft", seconds: 6 });
  const [room] = connectorChains([shaft]);
  assert.deepEqual(room.openings.map(o => o.kind), ["passage", "passage", "passage"]);
  const walls = planWalls({ rooms: [room], walls: [], clipper, withLevels: true, gridSize: 100 }).create;
  assert.equal(walls.filter(w => w.door).length, 0, "no doors, a gap");
  assert.equal(transitPlan(shaft, "g", { x: 0, y: 0 }, 100, "a").seconds, 12, "two floors climbed");
  assert.equal(transitPlan(shaft, "a", { x: 0, y: 0 }, 100, "f").up, false);
});
