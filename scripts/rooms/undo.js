import { UNDO_LIMIT } from "../core/constants.js";
import { setRooms } from "./room-store.js";
import { rebuild } from "./rebuild.js";
import { enqueue } from "./queue.js";
import { MODULE_ID, SYNC_OPTION } from "../core/constants.js";

/** Per-scene stacks of earlier room lists, kept in this GM client's memory. */
const stacks = new Map();

function push(scene, entry) {
  if (!stacks.has(scene.id)) stacks.set(scene.id, []);
  const stack = stacks.get(scene.id);
  stack.push(entry);
  if (stack.length > UNDO_LIMIT) stack.shift();
}

/** Remember the room list as it was before an operation. */
export function pushUndo(scene, rooms) {
  push(scene, { rooms: structuredClone(rooms) });
}

/** Remember the connector list (stairs, ladders) as it was before an operation. */
export function pushConnectorUndo(scene, connectors) {
  push(scene, { connectors: structuredClone(connectors) });
}

/** Remember a cut in the GM's own walls: the walls it removed (their data) and the ids it made. */
export function pushWallUndo(scene, { removed, created }) {
  push(scene, { walls: { removed: structuredClone(removed), created: [...created] } });
}

export function clearUndo(scene) {
  stacks.delete(scene.id);
}

/** Undo the last operation: rooms back as they were, or a wall cut taken back. False when there is nothing to undo. */
export function undo(scene) {
  return enqueue(scene, async () => {
    const entry = stacks.get(scene.id)?.pop();
    if (!entry) return false;
    if (entry.connectors) {
      const { applyConnectors } = await import("../levels/connector-store.js");
      await scene.update({ [`flags.${MODULE_ID}.connectors`]: entry.connectors }, { [SYNC_OPTION]: true });
      await applyConnectors(scene);
      return true;
    }
    if (entry.walls) {
      const options = { [SYNC_OPTION]: true };
      const gone = entry.walls.created.filter(id => scene.walls.get(id));
      if (gone.length) await scene.deleteEmbeddedDocuments("Wall", gone, options);
      const back = entry.walls.removed.filter(w => !scene.walls.get(w._id));
      if (back.length) await scene.createEmbeddedDocuments("Wall", back, { ...options, keepId: true });
      return true;
    }
    await setRooms(scene, entry.rooms);
    await rebuild(scene);
    return true;
  });
}
