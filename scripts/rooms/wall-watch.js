import { MODULE_ID, SYNC_OPTION, WALL_FIELDS } from "../core/constants.js";
import { getRooms, setRooms } from "./room-store.js";
import { rebuild } from "./rebuild.js";
import { isWatchPaused } from "./watch-pause.js";
import { enqueue } from "./queue.js";

/**
 * Hand edits to Weaver's walls. Dragging an end detaches the wall (Weaver stops managing it);
 * changing its settings (senses, door type, a Threshold profile) is remembered as an override so
 * a rebuild keeps it (the door state is play, not a setting); deleting it suppresses its segment so it doesn't grow back.
 */

const OVERRIDABLE = [...WALL_FIELDS, "door"];
const flagOf = wall => wall.flags?.[MODULE_ID]?.wall;

/** Which fields of a change Weaver should keep as the GM set them. */
export function overrideFields(changes) {
  const fields = OVERRIDABLE.filter(f => f in changes);
  if (changes.flags?.threshold) fields.push("threshold");
  return fields;
}

/** @returns {"ignore"|"detach"|"override"} */
export function classifyWallChange(wall, changes, options = {}) {
  // Threshold's own writes (profiles, doors, damage, ajar geometry) are not hand edits.
  if (!flagOf(wall) || options[SYNC_OPTION] || options.thresholdSync) return "ignore";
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
  await enqueue(scene, async () => {
    const rooms = getRooms(scene);
    let changed = false;
    if (flag.opening) {
      // A door or window deleted by hand leaves a gap, as a deleted wall does: the opening
      // becomes a passage (still movable, and a different kind can be chosen in its settings).
      for (const room of rooms) {
        const op = room.openings?.find(o => o.id === flag.opening);
        if (op && op.kind !== "passage") [op.kind, changed] = ["passage", true];
      }
      if (changed) await setRooms(scene, rooms);
      return;
    }
    for (const room of rooms) {
      if (!flag.rooms.includes(room.id) || room.suppressed.includes(flag.key)) continue;
      room.suppressed.push(flag.key);
      changed = true;
    }
    if (changed) await setRooms(scene, rooms);
  });
}

/**
 * A wall created with Weaver's flag but not by Weaver is a copy (paste, duplicate): it is an
 * ordinary wall now. Returns the source update that drops the flag, or null.
 */
export function stripCopiedFlag(data, options = {}) {
  if (options[SYNC_OPTION] || !data?.flags?.[MODULE_ID]?.wall) return null;
  return { [`flags.${MODULE_ID}.wall`]: null };
}

function onPreCreateWall(wall, data, options) {
  const strip = stripCopiedFlag(data, options);
  if (strip) wall.updateSource(strip);
}

export function registerWallWatch() {
  Hooks.on("preCreateWall", onPreCreateWall);
  Hooks.on("updateWall", onUpdateWall);
  Hooks.on("deleteWall", onDeleteWall);
}

/** Take back a room's detached and deleted walls: Weaver manages them again and rebuilds them. */
export function restoreRoomWalls(scene, roomId) {
  return enqueue(scene, () => restore(scene, roomId));
}

async function restore(scene, roomId) {
  const rooms = getRooms(scene);
  const room = rooms.find(r => r.id === roomId);
  if (!room) return;
  if (room.suppressed.length) {
    // A deleted shared wall is suppressed in every room that owns it: lift it everywhere.
    const keys = new Set(room.suppressed);
    for (const r of rooms) r.suppressed = r.suppressed.filter(k => !keys.has(k));
    await setRooms(scene, rooms);
  }
  const updates = Array.from(scene.walls)
    .filter(w => flagOf(w)?.rooms.includes(roomId) && (flagOf(w).detached || flagOf(w).overrides?.length))
    .map(w => ({ _id: w.id, [`flags.${MODULE_ID}.wall.detached`]: false, [`flags.${MODULE_ID}.wall.overrides`]: [] }));
  if (updates.length) await scene.updateEmbeddedDocuments("Wall", updates, { [SYNC_OPTION]: true });
  await rebuild(scene);
}
