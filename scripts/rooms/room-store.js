import { DEFAULT_WALL, MODULE_ID, SYNC_OPTION } from "../core/constants.js";
import { normalize } from "../geometry/shapes.js";
import { translateKey } from "../geometry/segments.js";
import { computeShapes } from "./layout.js";
import { rebuild } from "./rebuild.js";
import { pushUndo } from "./undo.js";
import { enqueue } from "./queue.js";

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
      suppressed: []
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

/** Move a room; it becomes the newest and yields to the others. */
export async function moveRoom(scene, roomId, dx, dy) {
  return operate(scene, rooms => {
    const room = rooms.find(r => r.id === roomId);
    if (!room || (!dx && !dy)) return null;
    room.source.points = room.source.points.map(([x, y]) => [x + dx, y + dy]);
    room.suppressed = room.suppressed.map(k => translateKey(k, dx, dy));
    room.order = nextOrder(rooms);
    return rooms;
  }, { moved: { roomId, dx, dy } });
}

/** Give a room a new outline; it becomes the newest and yields to the others. */
export async function reshapeRoom(scene, roomId, points, { kind } = {}) {
  return operate(scene, rooms => {
    const room = rooms.find(r => r.id === roomId);
    const outline = room && cleanOutline(points);
    if (!outline || sameOutline(outline, room.source.points)) return null;
    room.source.points = outline;
    if (kind) room.source.kind = kind;
    room.order = nextOrder(rooms);
    return rooms;
  });
}

/** Rename a room or change its wall settings (its place in the order stays). */
export async function updateRoom(scene, roomId, { name, wall } = {}) {
  return operate(scene, rooms => {
    const room = rooms.find(r => r.id === roomId);
    if (!room) return null;
    const before = JSON.stringify([room.name, room.wall]);
    if (name !== undefined) room.name = name;
    if (wall) room.wall = { ...room.wall, ...wall };
    return JSON.stringify([room.name, room.wall]) === before ? null : rooms;
  });
}

export async function deleteRoom(scene, roomId) {
  return operate(scene, rooms => {
    const next = rooms.filter(r => r.id !== roomId);
    return next.length === rooms.length ? null : next;
  });
}
