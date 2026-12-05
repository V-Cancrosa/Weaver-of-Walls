import { DEFAULT_WALL, MODULE_ID, WALL_FIELDS } from "../core/constants.js";
import { buildSegments, segmentKey, translateKey } from "../geometry/segments.js";
import { computeShapes, levelKey } from "./layout.js";

/**
 * Work out which walls should stand for the given rooms, compared with the walls Weaver already
 * manages: one batch each of creates, updates and deletes. Walls without Weaver's flag (plain
 * walls, Threshold helper walls) are never touched; detached walls are left as the GM made them.
 */

const FLAG = `flags.${MODULE_ID}.wall`;
const managed = wall => wall.flags?.[MODULE_ID]?.wall;
const sameList = (a = [], b = []) => a.length === b.length && a.every((v, i) => v === b[i]);

function desiredSegments(rooms, clipper) {
  const shapes = computeShapes(rooms, clipper);
  const byId = new Map(rooms.map(r => [r.id, r]));
  const groups = new Map();
  for (const r of rooms) {
    const key = levelKey(r);
    if (!groups.has(key)) groups.set(key, new Map());
    groups.get(key).set(r.id, shapes.get(r.id) ?? []);
  }
  const desired = new Map();
  for (const [lk, groupShapes] of groups) {
    for (const seg of buildSegments(groupShapes)) {
      const key = segmentKey(seg.a, seg.b, lk);
      const owners = seg.owners.map(id => byId.get(id));
      if (owners.some(r => r.suppressed?.includes(key))) continue;
      const eldest = owners.reduce((x, y) => (y.order < x.order ? y : x));
      const settings = { ...DEFAULT_WALL, ...eldest.wall };
      desired.set(key, { key, c: [...seg.a, ...seg.b], rooms: seg.owners, levels: [...eldest.levels].sort(), settings });
    }
  }
  return desired;
}

/** The two ends of a segment key. */
function keyEnds(key) {
  return key.split("@")[0].split(":").map(p => p.split(",").map(Number));
}

/** Length shared by two segments on the same line (0 if not collinear or only touching). */
function collinearOverlap([a, b], [c, d]) {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const cross = p => dx * (p[1] - a[1]) - dy * (p[0] - a[0]);
  if (cross(c) || cross(d)) return 0;
  const len = Math.hypot(dx, dy);
  if (!len) return 0;
  const t = p => ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / len;
  const [lo, hi] = [Math.max(0, Math.min(t(c), t(d))), Math.min(len, Math.max(t(c), t(d)))];
  return Math.max(0, hi - lo);
}

/** The changes that turn `wall` into the desired segment, as a Foundry update (without _id). */
function changesFor(wall, want, { moving = false } = {}) {
  const flag = managed(wall);
  const changes = {};
  if (moving) {
    changes.c = want.c;
    changes[`${FLAG}.key`] = want.key;
  } else {
    const c = wall.c ?? [];
    const levels = want.key.split("@")[1];
    if (segmentKey([c[0], c[1]], [c[2], c[3]], levels) !== want.key) changes.c = want.c;
  }
  if (!sameList(flag.rooms, want.rooms)) changes[`${FLAG}.rooms`] = want.rooms;
  const overrides = flag.overrides ?? [];
  // A wall with a Threshold barrier: Threshold owns its native fields.
  const fields = wall.flags?.threshold?.barrier ? [] : WALL_FIELDS;
  for (const f of fields) {
    if (!overrides.includes(f) && wall[f] !== want.settings[f]) changes[f] = want.settings[f];
  }
  const profile = want.settings.threshold ?? null;
  if (!overrides.includes("threshold") && (flag.profile ?? null) !== profile) changes[`${FLAG}.profile`] = profile;
  return changes;
}

/**
 * @param {object} args
 * @param {object[]} args.rooms
 * @param {object[]} args.walls     plain wall data (wall.toObject()), with `id`
 * @param {object} [args.clipper]
 * @param {boolean} args.withLevels  write the V14 `levels` field
 * @param {{roomId: string, dx: number, dy: number}} [args.moved]
 * @returns {{create: object[], update: object[], delete: string[]}}
 */
export function planWalls({ rooms, walls, clipper = globalThis.ClipperLib, withLevels, moved }) {
  const desired = desiredSegments(rooms, clipper);
  const plan = { create: [], update: [], delete: [], lost: [] };
  const unmatched = [];

  for (const wall of walls) {
    const flag = managed(wall);
    if (!flag) continue;
    if (flag.detached) {
      // A detached wall stands in for its segment only while one of its rooms still owns it.
      const want = desired.get(flag.key);
      if (want?.rooms.some(id => flag.rooms?.includes(id))) desired.delete(flag.key);
      continue;
    }
    const want = desired.get(flag.key);
    if (!want) {
      unmatched.push(wall);
      continue;
    }
    desired.delete(flag.key);
    const changes = changesFor(wall, want);
    if (Object.keys(changes).length) plan.update.push({ _id: wall.id, ...changes });
  }

  const leftover = [];
  for (const wall of unmatched) {
    const flag = managed(wall);
    const key = moved && flag.rooms?.includes(moved.roomId) ? translateKey(flag.key, moved.dx, moved.dy) : null;
    const want = key && desired.get(key);
    if (!want) {
      leftover.push(wall);
      continue;
    }
    desired.delete(key);
    plan.update.push({ _id: wall.id, ...changesFor(wall, want, { moving: true }) });
  }

  // A wall whose segment was split or merged (a neighbour came or went along it) moves to the
  // collinear piece it overlaps most, keeping its id, its hand settings and any Threshold barrier.
  const precious = wall => Boolean(managed(wall).overrides?.length || wall.flags?.threshold?.barrier);
  leftover.sort((x, y) => precious(y) - precious(x));
  for (const wall of leftover) {
    const own = keyEnds(managed(wall).key);
    let best = null;
    for (const want of desired.values()) {
      const overlap = collinearOverlap(own, [want.c.slice(0, 2), want.c.slice(2)]);
      if (overlap > (best?.overlap ?? 0)) best = { want, overlap };
    }
    if (!best) {
      plan.delete.push(wall.id);
      if (precious(wall)) plan.lost.push(wall.id);
      continue;
    }
    desired.delete(best.want.key);
    plan.update.push({ _id: wall.id, ...changesFor(wall, best.want, { moving: true }) });
  }

  for (const want of desired.values()) {
    const data = {
      c: want.c,
      ...Object.fromEntries(WALL_FIELDS.map(f => [f, want.settings[f]])),
      door: 0,
      flags: { [MODULE_ID]: { wall: { key: want.key, rooms: want.rooms } } }
    };
    if (want.settings.threshold) data.flags[MODULE_ID].wall.profile = want.settings.threshold;
    if (withLevels) data.levels = want.levels;
    plan.create.push(data);
  }
  return plan;
}
