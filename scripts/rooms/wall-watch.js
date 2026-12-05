import { MODULE_ID, SYNC_OPTION, WALL_FIELDS } from "../core/constants.js";
import { getRooms, setRooms } from "./room-store.js";
import { rebuild } from "./rebuild.js";
import { isWatchPaused } from "./watch-pause.js";

/**
 * Hand edits to Weaver's walls. Dragging an end detaches the wall (Weaver stops managing it);
 * changing its settings (senses, door, its state, a Threshold profile) is remembered as an
 * override so a rebuild keeps it; deleting it suppresses its segment so it doesn't grow back.
 */

const OVERRIDABLE = [...WALL_FIELDS, "door", "ds"];
const flagOf = wall => wall.flags?.[MODULE_ID]?.wall;

/** Which fields of a change Weaver should keep as the GM set them. */
export function overrideFields(changes) {
  const fields = OVERRIDABLE.filter(f => f in changes);
  if (changes.flags?.threshold) fields.push("threshold");
  return fields;
}

/** @returns {"ignore"|"detach"|"override"} */
export function classifyWallChange(wall, changes, options = {}) {
  if (!flagOf(wall) || options[SYNC_OPTION]) return "ignore";
  if ("c" in changes) return "detach";
  return overrideFields(changes).length ? "override" : "ignore";
}

async function onUpdateWall(wall, changes, options, userId) {
  if (userId !== game.user.id || !game.user.isGM || isWatchPaused()) return;
  const kind = classifyWallChange(wall, changes, options);
  if (kind === "detach") {
    await wall.update({ [`flags.${MODULE_ID}.wall.detached`]: true }, { [SYNC_OPTION]: true });
  } else if (kind === "override") {
    const overrides = [...new Set([...(flagOf(wall).overrides ?? []), ...overrideFields(changes)])];
    await wall.update({ [`flags.${MODULE_ID}.wall.overrides`]: overrides }, { [SYNC_OPTION]: true });
  }
}

async function onDeleteWall(wall, options, userId) {
  if (userId !== game.user.id || !game.user.isGM || isWatchPaused()) return;
  const flag = flagOf(wall);
  if (!flag || flag.detached || options[SYNC_OPTION]) return;
  const scene = wall.parent;
  const rooms = getRooms(scene);
  let changed = false;
  for (const room of rooms) {
    if (!flag.rooms.includes(room.id) || room.suppressed.includes(flag.key)) continue;
    room.suppressed.push(flag.key);
    changed = true;
  }
  if (changed) await setRooms(scene, rooms);
}

export function registerWallWatch() {
  Hooks.on("updateWall", onUpdateWall);
  Hooks.on("deleteWall", onDeleteWall);
}

/** Take back a room's detached and deleted walls: Weaver manages them again and rebuilds them. */
export async function restoreRoomWalls(scene, roomId) {
  const rooms = getRooms(scene);
  const room = rooms.find(r => r.id === roomId);
  if (!room) return;
  if (room.suppressed.length) {
    room.suppressed = [];
    await setRooms(scene, rooms);
  }
  const updates = Array.from(scene.walls)
    .filter(w => flagOf(w)?.rooms.includes(roomId) && (flagOf(w).detached || flagOf(w).overrides?.length))
    .map(w => ({ _id: w.id, [`flags.${MODULE_ID}.wall.detached`]: false, [`flags.${MODULE_ID}.wall.overrides`]: [] }));
  if (updates.length) await scene.updateEmbeddedDocuments("Wall", updates, { [SYNC_OPTION]: true });
  await rebuild(scene);
}
