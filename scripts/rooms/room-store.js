import { CHAIN_PRESETS, DEFAULT_WALL, MODULE_ID, SYNC_OPTION } from "../core/constants.js";
import { normalize } from "../geometry/shapes.js";
import { translateKey } from "../geometry/segments.js";
import { computeShapes, isChain } from "./layout.js";
import { rebuild } from "./rebuild.js";
import { pushUndo } from "./undo.js";
import { enqueue } from "./queue.js";
import { copyRoom, pruneLevels, storeyLevels } from "../levels/floors.js";

/**
 * Rooms live in the scene's flags as an array (an array update replaces it whole). Every
 * operation remembers the previous list for undo, writes the new one and rebuilds the walls.
 */

export function getRooms(scene) {
  return structuredClone(scene.getFlag(MODULE_ID, "rooms") ?? []);
}

export async function setRooms(scene, rooms) {
  return scene.update({ [`flags.${MODULE_ID}.rooms`]: rooms }, { [SYNC_OPTION]: true });
}

const nextOrder = rooms => Math.max(0, ...rooms.map(r => r.order)) + 1;

/** A clean single outline, or null (with a warning) for one that crosses itself or has holes. */
function cleanOutline(points) {
  const pieces = normalize(points);
  if (pieces.length !== 1 || pieces[0].holes.length) {
    ui.notifications.warn(game.i18n.localize("WOW.Room.Invalid"));
    return null;
  }
  return pieces[0].outer;
}

/** A chain's points without repeats; null (with a warning) when fewer than two remain. */
function cleanChain(points) {
  const out = [];
  for (const p of points.map(([x, y]) => [Math.round(x), Math.round(y)])) {
    const last = out.at(-1);
    if (!last || last[0] !== p[0] || last[1] !== p[1]) out.push(p);
  }
  if (out.length < 2) {
    ui.notifications.warn(game.i18n.localize("WOW.Chain.Invalid"));
    return null;
  }
  return out;
}

/** Run one undoable operation: `mutate` gets a copy of the rooms and returns the new list, or null to cancel. */
function operate(scene, mutate, rebuildOptions) {
  return enqueue(scene, async () => {
    const before = getRooms(scene);
    const after = mutate(structuredClone(before));
    if (!after) return null;
    pushUndo(scene, before);
    await setRooms(scene, after);
    await rebuild(scene, rebuildOptions);
    return after;
  });
}

/** Same outline, whatever vertex it starts from. */
const sameOutline = (a, b) => JSON.stringify(a.map(String).sort()) === JSON.stringify(b.map(String).sort());

/** Draw a new room; it wraps around the rooms already there. */
export async function addRoom(scene, { kind, points, levels = [] }) {
  let added = null;
  await operate(scene, rooms => {
    const outline = cleanOutline(points);
    if (!outline) return null;
    const room = {
      id: foundry.utils.randomID(),
      name: game.i18n.format("WOW.Room.DefaultName", { n: rooms.length + 1 }),
      order: nextOrder(rooms),
      levels: [...levels],
      source: { kind, points: outline },
      wall: { ...DEFAULT_WALL },
      suppressed: [],
      openings: []
    };
    const next = [...rooms, room];
    if (!computeShapes(next).get(room.id)?.length) {
      ui.notifications.warn(game.i18n.localize("WOW.Room.Empty"));
      return null;
    }
    added = room;
    return next;
  });
  return added;
}

/** Draw a wall chain (an open line of walls) in one of the CHAIN_PRESETS variants. */
export async function addChain(scene, { points, levels = [], preset = "wall" }) {
  let added = null;
  await operate(scene, rooms => {
    const line = cleanChain(points);
    if (!line) return null;
    added = {
      id: foundry.utils.randomID(),
      name: game.i18n.format("WOW.Chain.DefaultName", { n: rooms.filter(isChain).length + 1 }),
      order: nextOrder(rooms),
      levels: [...levels],
      source: { kind: "chain", points: line },
      wall: { ...DEFAULT_WALL, ...(CHAIN_PRESETS[preset] ?? CHAIN_PRESETS.wall) },
      suppressed: [],
      openings: []
    };
    return [...rooms, added];
  });
  return added;
}

/** Move a room; it becomes the newest and yields to the others. */
export async function moveRoom(scene, roomId, dx, dy) {
  return operate(scene, rooms => {
    const room = rooms.find(r => r.id === roomId);
    if (!room || (!dx && !dy)) return null;
    room.source.points = room.source.points.map(([x, y]) => [x + dx, y + dy]);
    room.suppressed = room.suppressed.map(k => translateKey(k, dx, dy));
    for (const op of room.openings ?? []) op.at = [op.at[0] + dx, op.at[1] + dy];
    room.order = nextOrder(rooms);
    return rooms;
  }, { moved: { roomId, dx, dy } });
}

/** Give a room a new outline; it becomes the newest and yields to the others. */
export async function reshapeRoom(scene, roomId, points, { kind } = {}) {
  return operate(scene, rooms => {
    const room = rooms.find(r => r.id === roomId);
    if (!room) return null;
    if (isChain(room)) {
      const line = cleanChain(points);
      if (!line || JSON.stringify(line) === JSON.stringify(room.source.points)) return null;
      room.source.points = line;
      room.order = nextOrder(rooms);
      return rooms;
    }
    const outline = cleanOutline(points);
    if (!outline || sameOutline(outline, room.source.points)) return null;
    room.source.points = outline;
    if (kind) room.source.kind = kind;
    room.order = nextOrder(rooms);
    return rooms;
  });
}

/**
 * Rename a room, change its wall settings, its railing toward a void, or how many storeys it
 * spans (V14: its lowest level and the ones above). Its place in the order stays.
 */
export async function updateRoom(scene, roomId, { name, wall, railing, storeys } = {}) {
  return operate(scene, rooms => {
    const room = rooms.find(r => r.id === roomId);
    if (!room) return null;
    const before = JSON.stringify([room.name, room.wall, room.railing, room.levels]);
    if (name !== undefined) room.name = name;
    if (wall) room.wall = { ...room.wall, ...wall };
    // Railings are the default: only "no railing" is written down.
    if (railing === false) room.railing = false;
    else if (railing) delete room.railing;
    if (storeys && room.levels?.length && storeys !== room.levels.length) {
      const levels = storeyLevels(Array.from(scene.levels ?? []), room.levels[0], storeys);
      if (!levels) ui.notifications.warn(game.i18n.format("WOW.RoomPanel.NoLevelsAbove", { n: storeys }));
      else room.levels = levels;
    }
    return JSON.stringify([room.name, room.wall, room.railing, room.levels]) === before ? null : rooms;
  });
}

export async function deleteRoom(scene, roomId) {
  return operate(scene, rooms => {
    const next = rooms.filter(r => r.id !== roomId);
    return next.length === rooms.length ? null : next;
  });
}

/* ---------------- openings ---------------- */

/**
 * Put an opening into a room's (or chain's) wall.
 * @param {{kind: string, width: number|"full", double?: boolean, at: number[], threshold?: string|null}} opening
 * @returns {Promise<object|null>} the new opening
 */
export async function addOpening(scene, roomId, { kind, width, double = false, at, threshold = null, level = null }) {
  let added = null;
  await operate(scene, rooms => {
    const room = rooms.find(r => r.id === roomId);
    if (!room) return null;
    added = { id: foundry.utils.randomID(), kind, width, double: Boolean(double), at: at.map(Math.round), threshold };
    // On a room spanning several storeys an opening belongs to the storey it was put on.
    if (level) added.level = level;
    (room.openings ??= []).push(added);
    return rooms;
  });
  return added;
}

/** Change an opening (kind, width, leaves, profile, or its place `at`). */
export async function updateOpening(scene, roomId, openingId, changes) {
  return operate(scene, rooms => {
    const op = rooms.find(r => r.id === roomId)?.openings?.find(o => o.id === openingId);
    if (!op) return null;
    const before = JSON.stringify(op);
    Object.assign(op, changes);
    if (changes.at) op.at = changes.at.map(Math.round);
    return JSON.stringify(op) === before ? null : rooms;
  });
}

export async function deleteOpening(scene, roomId, openingId) {
  return operate(scene, rooms => {
    const room = rooms.find(r => r.id === roomId);
    const before = room?.openings?.length ?? 0;
    if (!before) return null;
    room.openings = room.openings.filter(o => o.id !== openingId);
    return room.openings.length === before ? null : rooms;
  });
}

/** The room (or chain) and opening with this id, or null. */
export function findOpening(rooms, openingId) {
  for (const room of rooms) {
    const opening = room.openings?.find(o => o.id === openingId);
    if (opening) return { room, opening };
  }
  return null;
}

/**
 * Copy rooms onto another level (the floor tool's suggestion): same outline, name and wall
 * settings, no openings; each copy wraps around what is already there, in the original order.
 * @returns {Promise<object[]>} the copies
 */
export async function copyRoomsToLevel(scene, roomIds, levelId) {
  let made = [];
  await operate(scene, rooms => {
    const wanted = rooms.filter(r => roomIds.includes(r.id)).sort((a, b) => a.order - b.order);
    if (!wanted.length) return null;
    let order = nextOrder(rooms);
    made = wanted.map(r => copyRoom(r, levelId, { id: foundry.utils.randomID(), order: order++ }));
    return [...rooms, ...made];
  });
  return made;
}

/** After levels were deleted: rooms lose them, rooms left with none go (one undo step). */
export async function pruneDeletedLevels(scene) {
  let removed = [];
  await operate(scene, rooms => {
    const live = Array.from(scene.levels ?? [], l => l.id);
    const result = pruneLevels(rooms, live);
    if (JSON.stringify(result.rooms) === JSON.stringify(rooms)) return null;
    removed = result.removed;
    return result.rooms;
  });
  return removed;
}
