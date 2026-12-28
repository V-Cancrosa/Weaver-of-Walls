import { MODULE_ID, SYNC_OPTION } from "../core/constants.js";
import { planWalls } from "./wall-plan.js";
import { thresholdAPI } from "../core/threshold-bridge.js";
import { hangDoubleDoors } from "./leaves.js";
import { pauseWatch } from "./watch-pause.js";
import { getOpeningProfiles } from "../core/settings.js";
import { connectorChains } from "../levels/connectors.js";

/** Openings that fit nowhere, per scene, so the GM is warned once when one gets lost. */
const lostByScene = new WeakMap();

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
  // Connectors add hidden chains (the railing round a stairwell) that build like any chain.
  const rooms = [...(scene.getFlag(MODULE_ID, "rooms") ?? []), ...connectorChains(scene.getFlag(MODULE_ID, "connectors") ?? [])];
  const walls = Array.from(scene.walls, w => ({ ...w.toObject(), id: w.id }));
  const gridSize = scene.grid?.size ?? globalThis.canvas?.grid?.size ?? 100;
  const plan = planWalls({ rooms, walls, withLevels: hasLevels(), moved, gridSize, openingProfiles: getOpeningProfiles() });
  const options = { [SYNC_OPTION]: true };
  if (plan.delete.length) await scene.deleteEmbeddedDocuments("Wall", plan.delete, options);
  if (plan.update.length) await scene.updateEmbeddedDocuments("Wall", plan.update, options);
  const created = plan.create.length ? await scene.createEmbeddedDocuments("Wall", plan.create, options) : [];
  await applyProfiles(scene, plan, created);
  await hangTouched(scene, plan, created);
  if (plan.lost.length) ui.notifications.warn(game.i18n.format("WOW.Room.OverrideLost", { n: plan.lost.length }));
  const wasLost = lostByScene.get(scene) ?? new Set();
  const fresh = plan.lostOpenings.filter(id => !wasLost.has(id));
  lostByScene.set(scene, new Set(plan.lostOpenings));
  if (fresh.length) ui.notifications.warn(game.i18n.format("WOW.Opening.Lost", { n: fresh.length }));
  return { created, plan };
}

/** Double doors that were just made, moved or given another profile get their leaves hung as a pair. */
async function hangTouched(scene, plan, created) {
  const moved = new Set(plan.update.filter(u => u.c).map(u => u._id));
  const profile = `flags.${MODULE_ID}.wall.profile`;
  const walls = [...created, ...plan.update.filter(u => u.c || profile in u).map(u => scene.walls.get(u._id))];
  const openings = new Set(walls.map(w => w?.flags?.[MODULE_ID]?.wall?.opening).filter(Boolean));
  if (openings.size) await hangDoubleDoors(scene, { openings, moved });
}

/**
 * Give walls their room's Threshold profile: new walls with one, and walls whose profile changed.
 * Taking a profile away is left to Threshold's own wall sheet.
 */
async function applyProfiles(scene, plan, created) {
  const api = thresholdAPI();
  if (!api?.apply) return;
  const byProfile = new Map();
  const add = (profile, wall) => {
    if (!profile || !wall) return;
    if (!byProfile.has(profile)) byProfile.set(profile, []);
    byProfile.get(profile).push(wall);
  };
  for (const wall of created) add(wall.flags?.[MODULE_ID]?.wall?.profile, wall);
  const key = `flags.${MODULE_ID}.wall.profile`;
  for (const u of plan.update) if (key in u) add(u[key], scene.walls.get(u._id));
  for (const [profile, walls] of byProfile) {
    try {
      await pauseWatch(() => api.apply(profile, walls));
    } catch (err) {
      console.error(`[WOW] Threshold could not apply profile "${profile}".`, err);
    }
  }
}
