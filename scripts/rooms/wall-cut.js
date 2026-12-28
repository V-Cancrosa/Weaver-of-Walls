import { LOG_PREFIX, MODULE_ID, SYNC_OPTION } from "../core/constants.js";
import { getOpeningProfiles } from "../core/settings.js";
import { thresholdAPI } from "../core/threshold-bridge.js";
import { placeOnWall } from "../canvas/aim.js";
import { hangPair } from "./leaves.js";
import { enqueue } from "./queue.js";
import { pushWallUndo } from "./undo.js";
import { pauseWatch } from "./watch-pause.js";

/**
 * Openings in the GM's own walls (walls Weaver did not make): a one-time cut. The wall is split
 * into wall | opening | wall; the pieces keep everything the wall had, the opening gets the
 * kind's settings. Afterwards they are ordinary Foundry walls again — Weaver does not track them.
 */

/** Native settings of each opening kind; a door keeps the wall's own senses. */
const KIND_SETTINGS = {
  door: () => ({ door: 1, ds: 0 }),
  window: () => ({ move: 20, sight: 0, light: 0, sound: 10, door: 0, ds: 0 }),
  bars: () => ({ move: 20, sight: 0, light: 0, sound: 0, door: 0, ds: 0 })
};

/** Can an opening be cut into this wall? Not Weaver's, not a door, not a Threshold helper. */
export const isCuttable = wall =>
  !wall.flags?.[MODULE_ID]?.wall && !(Number(wall.door) > 0) && !wall.flags?.threshold?.helperOf;

const levelsOf = wall => JSON.stringify([...(wall.levels ?? [])].sort());
const ends = wall => [wall.c.slice(0, 2), wall.c.slice(2, 4)];

/**
 * The straight run the wall belongs to: it and every cuttable wall on the same line and level
 * that touches it, end to end. Hand-drawn walls are often split at every click.
 * @returns {{a: number[], b: number[], members: {wall: object, t0: number, t1: number, flip: boolean}[]}}
 *   a, b: the run's ends; t0 < t1: each wall's stretch along a→b; flip: the wall runs b→a
 */
export function collinearRun(walls, base, { tol = 0.5 } = {}) {
  const [A, B] = ends(base);
  const L = Math.hypot(B[0] - A[0], B[1] - A[1]);
  const ux = (B[0] - A[0]) / L;
  const uy = (B[1] - A[1]) / L;
  const off = p => Math.abs((p[0] - A[0]) * uy - (p[1] - A[1]) * ux);
  const at = p => (p[0] - A[0]) * ux + (p[1] - A[1]) * uy;
  const lk = levelsOf(base);
  const line = [];
  for (const wall of walls) {
    if (wall !== base && (!isCuttable(wall) || levelsOf(wall) !== lk)) continue;
    const [p, q] = ends(wall);
    if (off(p) > tol || off(q) > tol) continue;
    const [s, e] = [at(p), at(q)];
    line.push({ wall, t0: Math.min(s, e), t1: Math.max(s, e), flip: s > e });
  }
  // Grow from the base wall over neighbours that touch or overlap it.
  line.sort((x, y) => x.t0 - y.t0);
  let lo = 0;
  let hi = L;
  let grown = true;
  const members = new Set(line.filter(m => m.wall === base));
  while (grown) {
    grown = false;
    for (const m of line) {
      if (members.has(m) || m.t1 < lo - 1 || m.t0 > hi + 1) continue;
      members.add(m);
      lo = Math.min(lo, m.t0);
      hi = Math.max(hi, m.t1);
      grown = true;
    }
  }
  const point = t => [A[0] + ux * t, A[1] + uy * t];
  const list = [...members].map(m => ({ ...m, t0: m.t0 - lo, t1: m.t1 - lo }));
  return { a: point(lo), b: point(hi), members: list.sort((x, y) => x.t0 - y.t0) };
}

const round = p => p.map(Math.round);
const lerp = (a, b, t, L) => round([a[0] + ((b[0] - a[0]) * t) / L, a[1] + ((b[1] - a[1]) * t) / L]);

/** A wall's data, ready to be created again elsewhere: no id, no Weaver or Threshold state. */
function copyOf(wall, { keepThreshold = true } = {}) {
  const data = typeof wall.toObject === "function" ? wall.toObject() : structuredClone(wall);
  delete data._id;
  delete data.id;
  delete data._stats;
  const flags = { ...(data.flags ?? {}) };
  delete flags[MODULE_ID];
  if (!keepThreshold) delete flags.threshold;
  data.flags = flags;
  return data;
}

/**
 * The walls to delete and to create for an opening between t1 and t2 along the run.
 * @param {ReturnType<typeof collinearRun>} run
 * @param {object} opening
 * @param {number} opening.t1
 * @param {number} opening.t2
 * @param {"door"|"window"|"bars"|"passage"} opening.kind
 * @param {boolean} [opening.double]  a door in two leaves
 * @param {object} opening.base  the wall the opening takes its settings from
 * @returns {{delete: string[], pieces: object[], leaves: object[]}}
 */
export function planCut(run, { t1, t2, kind, double = false, base }) {
  const L = Math.hypot(run.b[0] - run.a[0], run.b[1] - run.a[1]);
  const pt = t => lerp(run.a, run.b, t, L);
  const seg = (t, u, flip) => (flip ? [...pt(u), ...pt(t)] : [...pt(t), ...pt(u)]);
  const plan = { delete: [], pieces: [], leaves: [] };
  let flip = false;
  for (const m of run.members) {
    if (m.t1 <= t1 + 1e-6 || m.t0 >= t2 - 1e-6) continue;
    plan.delete.push(m.wall.id ?? m.wall._id);
    if (m.wall === base) flip = m.flip;
    if (t1 - m.t0 >= 1) plan.pieces.push({ ...copyOf(m.wall), c: seg(m.t0, t1, m.flip) });
    if (m.t1 - t2 >= 1) plan.pieces.push({ ...copyOf(m.wall), c: seg(t2, m.t1, m.flip) });
  }
  if (kind === "passage" || !KIND_SETTINGS[kind]) return plan;
  const mid = (t1 + t2) / 2;
  const spans = kind === "door" && double ? [[t1, mid], [mid, t2]] : [[t1, t2]];
  for (const [s, e] of spans) plan.leaves.push({ ...copyOf(base, { keepThreshold: false }), ...KIND_SETTINGS[kind](), c: seg(s, e, flip) });
  return plan;
}

/**
 * Where an opening aimed at the point would go on the wall's run.
 * @returns {{run, place: {at, a, b}|null, t1?: number, t2?: number}}
 */
export function aimRun(walls, base, point, { width, gridSize, snap = null }) {
  const run = collinearRun(walls, base);
  const self = run.members.find(m => m.wall === base);
  // "Whole wall" is the wall that was clicked, not the whole run.
  const [a, b] = width === "full" ? [lerp(run.a, run.b, self.t0, len(run)), lerp(run.a, run.b, self.t1, len(run))] : [run.a, run.b];
  const place = placeOnWall(a, b, point, { width, gridSize, snap });
  if (!place) return { run, place: null };
  const t = p => Math.hypot(p[0] - run.a[0], p[1] - run.a[1]);
  const [t1, t2] = [t(place.a), t(place.b)].sort((x, y) => x - y);
  return { run, place, t1, t2 };
}
const len = run => Math.hypot(run.b[0] - run.a[0], run.b[1] - run.a[1]);

/**
 * Cut an opening into the GM's wall at the aimed spot: one batch of deletes and creates, the
 * kind's Threshold profile on the new door, and one undo step that puts the old walls back.
 * @returns {Promise<object[]|null>} the created walls, or null when it did not fit
 */
export function cutWall(scene, { wallId, point, kind, width, double = false, gridSize, snap = null }) {
  return enqueue(scene, async () => {
    const walls = Array.from(scene.walls);
    const base = scene.walls.get(wallId);
    if (!base || !isCuttable(base)) return null;
    const aim = aimRun(walls, base, point, { width, gridSize, snap });
    if (!aim.place) return null;
    const plan = planCut(aim.run, { t1: aim.t1, t2: aim.t2, kind, double: kind === "door" && double, base });
    const removed = plan.delete.map(id => scene.walls.get(id).toObject());
    const options = { [SYNC_OPTION]: true };
    await scene.deleteEmbeddedDocuments("Wall", plan.delete, options);
    const created = await scene.createEmbeddedDocuments("Wall", [...plan.pieces, ...plan.leaves], options);
    const leaves = created.slice(plan.pieces.length);
    pushWallUndo(scene, { removed, created: created.map(w => w.id) });
    await dressLeaves(kind, leaves);
    return created;
  });
}

/** The kind's Threshold profile on the new leaves; two leaves are hung as a pair. */
async function dressLeaves(kind, leaves) {
  const api = thresholdAPI();
  const profile = getOpeningProfiles()[kind];
  if (!api?.apply || !profile || !leaves.length) return;
  try {
    await pauseWatch(() => api.apply(profile, leaves));
    if (leaves.length === 2) await hangPair(leaves);
  } catch (err) {
    console.error(`${LOG_PREFIX} Threshold could not dress the cut opening.`, err);
  }
}
