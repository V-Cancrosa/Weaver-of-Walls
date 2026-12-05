import { UNDO_LIMIT } from "../core/constants.js";
import { setRooms } from "./room-store.js";
import { rebuild } from "./rebuild.js";
import { enqueue } from "./queue.js";

/** Per-scene stacks of earlier room lists, kept in this GM client's memory. */
const stacks = new Map();

/** Remember the room list as it was before an operation. */
export function pushUndo(scene, rooms) {
  if (!stacks.has(scene.id)) stacks.set(scene.id, []);
  const stack = stacks.get(scene.id);
  stack.push(structuredClone(rooms));
  if (stack.length > UNDO_LIMIT) stack.shift();
}

export function clearUndo(scene) {
  stacks.delete(scene.id);
}

/** Put the rooms back as they were before the last operation. False when there is nothing to undo. */
export function undo(scene) {
  return enqueue(scene, async () => {
    const rooms = stacks.get(scene.id)?.pop();
    if (!rooms) return false;
    await setRooms(scene, rooms);
    await rebuild(scene);
    return true;
  });
}
