import { THRESHOLD_ID } from "./constants.js";

/**
 * Optional link to the Threshold module. Weaver of Walls only uses Threshold's public
 * API and never changes Threshold itself; without it, openings are plain Foundry doors.
 */

/** Is Threshold installed and enabled in this world? */
export function thresholdActive() {
  return Boolean(globalThis.game?.modules?.get(THRESHOLD_ID)?.active);
}

/** Threshold's public API, or null when it is off or not ready yet. */
export function thresholdAPI() {
  if (!thresholdActive()) return null;
  return game.modules.get(THRESHOLD_ID).api ?? null;
}

/**
 * Run `callback(api)` once Threshold is ready: right away if its API is already there
 * (whichever module's "ready" ran first), else on its "threshold.ready" hook.
 * Does nothing when Threshold is not active.
 */
export function whenThresholdReady(callback) {
  const api = thresholdAPI();
  if (api) {
    callback(api);
    return;
  }
  if (thresholdActive()) Hooks.once(`${THRESHOLD_ID}.ready`, callback);
}
