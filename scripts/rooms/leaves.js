import { LOG_PREFIX, MODULE_ID } from "../core/constants.js";
import { thresholdAPI } from "../core/threshold-bridge.js";
import { pauseWatch } from "./watch-pause.js";

/**
 * A double door is two walls meeting in the middle of its opening. Threshold gives every new
 * barrier the same hinge and swing, so without help both leaves turn the same way: here each
 * leaf gets its hinge at the outer end and the opposite swing, so the pair opens to one side.
 */

const same = (p, q) => Math.abs(p[0] - q[0]) <= 1 && Math.abs(p[1] - q[1]) <= 1;
const barrierOf = wall => wall.flags?.threshold?.barrier ?? null;

/**
 * Hinge and swing for the leaves of one double door, or [] when they are fine already.
 * @param {{c: number[], hinge?: "a"|"b", swing?: 1|-1}[]} leaves  the two leaves, closed
 * @returns {{hinge: "a"|"b", swing: 1|-1}[]}
 */
export function mirrorLeaves(leaves) {
  if (leaves.length !== 2) return [];
  const ends = leaves.map(({ c }) => ({ a: [c[0], c[1]], b: [c[2], c[3]] }));
  // The end shared with the other leaf is the middle; the hinge belongs on the other one.
  const outer = ends.map((own, i) => {
    const other = ends[1 - i];
    const inner = ["a", "b"].filter(k => same(own[k], other.a) || same(own[k], other.b));
    return inner.length === 1 ? { a: "b", b: "a" }[inner[0]] : null;
  });
  if (outer.includes(null)) return [];
  const right = leaves.map((leaf, i) => (leaf.hinge ?? "a") === outer[i]);
  if (right[0] && right[1]) return [];
  // Keep the side a rightly hung leaf opens to. Seen from its other end, the same side is the opposite turn.
  const keep = right[1] ? 1 : 0;
  const swing = (leaves[keep].swing === -1 ? -1 : 1) * (right[keep] ? 1 : -1);
  return outer.map((hinge, i) => ({ hinge, swing: i === keep ? swing : -swing }));
}

/**
 * Hang the double doors of a scene properly.
 * @param {Scene} scene
 * @param {object} [options]
 * @param {Set<string>|null} [options.openings]  only these openings (default: all)
 * @param {Set<string>} [options.moved]          ids of walls that were just moved
 * @returns {Promise<number>} how many doors were changed
 */
export async function hangDoubleDoors(scene, { openings = null, moved = new Set() } = {}) {
  const barriers = thresholdAPI()?.barriers;
  if (!barriers?.update) return 0;
  const pairs = new Map();
  for (const wall of scene.walls) {
    const flag = wall.flags?.[MODULE_ID]?.wall;
    if (!flag?.opening || flag.detached || (openings && !openings.has(flag.opening))) continue;
    if (!pairs.has(flag.opening)) pairs.set(flag.opening, []);
    pairs.get(flag.opening).push(wall);
  }
  let count = 0;
  for (const walls of pairs.values()) if (await hangPair(walls, { moved })) count++;
  return count;
}

/**
 * Hang the two leaves of one double door as a pair (Threshold barriers).
 * @returns {Promise<boolean>} whether anything was changed
 */
export async function hangPair(walls, { moved = new Set() } = {}) {
  const barriers = thresholdAPI()?.barriers;
  if (!barriers?.update || walls.length !== 2 || !walls.every(barrierOf)) return false;
  // A leaf standing ajar has its wall turned away; Threshold remembers where it is closed.
  const closed = walls.map(w => (!moved.has(w.id) && barrierOf(w).geometry?.closedC) || w.c);
  const hang = mirrorLeaves(walls.map((w, i) => ({ c: closed[i], hinge: barrierOf(w).geometry?.hinge, swing: barrierOf(w).geometry?.swing })));
  if (!hang.length) return false;
  try {
    for (const [i, wall] of walls.entries()) {
      const { geometry, state } = barrierOf(wall);
      const changes = { geometry: { ...hang[i], ...(geometry?.closedC ? { closedC: [...closed[i]] } : {}) } };
      if (moved.has(wall.id) && state === "ajar") changes.state = "closed";
      await pauseWatch(() => barriers.update(wall, changes));
    }
    return true;
  } catch (err) {
    console.error(`${LOG_PREFIX} Could not hang the leaves of a double door.`, err);
    return false;
  }
}

/** Once per world: double doors drawn before 0.3.3 had both leaves hung the same way. */
export async function repairDoubleDoors() {
  if (!game.users?.activeGM?.isSelf || game.settings.get(MODULE_ID, "doubleDoorsHung")) return;
  let count = 0;
  for (const scene of game.scenes ?? []) count += await hangDoubleDoors(scene);
  await game.settings.set(MODULE_ID, "doubleDoorsHung", true);
  if (count) console.info(`${LOG_PREFIX} ${count} double door(s) now open as a pair.`);
}
