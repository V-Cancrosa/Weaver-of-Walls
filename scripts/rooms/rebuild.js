import { MODULE_ID, SYNC_OPTION } from "../core/constants.js";
import { planWalls } from "./wall-plan.js";

/** Does this Foundry have scene levels (V14+)? */
export const hasLevels = () => (globalThis.game?.release?.generation ?? 0) >= 14;

/**
 * Bring the scene's Weaver walls in line with its rooms: one batch each of deletes, updates
 * and creates, all marked with the sync option.
 * @param {object} [opts]
 * @param {{roomId: string, dx: number, dy: number}} [opts.moved]  a room that was just moved
 * @returns {Promise<{created: object[], plan: object}>}
 */
export async function rebuild(scene, { moved } = {}) {
  const rooms = scene.getFlag(MODULE_ID, "rooms") ?? [];
  const walls = Array.from(scene.walls, w => ({ ...w.toObject(), id: w.id }));
  const plan = planWalls({ rooms, walls, withLevels: hasLevels(), moved });
  const options = { [SYNC_OPTION]: true };
  if (plan.delete.length) await scene.deleteEmbeddedDocuments("Wall", plan.delete, options);
  if (plan.update.length) await scene.updateEmbeddedDocuments("Wall", plan.update, options);
  const created = plan.create.length ? await scene.createEmbeddedDocuments("Wall", plan.create, options) : [];
  return { created, plan };
}
