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
  for (const f of WALL_FIELDS) {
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
  const plan = { create: [], update: [], delete: [] };
  const unmatched = [];

  for (const wall of walls) {
    const flag = managed(wall);
    if (!flag) continue;
    if (flag.detached) {
      desired.delete(flag.key);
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

  for (const wall of unmatched) {
    const flag = managed(wall);
    const key = moved && flag.rooms?.includes(moved.roomId) ? translateKey(flag.key, moved.dx, moved.dy) : null;
    const want = key && desired.get(key);
    if (!want) {
      plan.delete.push(wall.id);
      continue;
    }
    desired.delete(key);
    plan.update.push({ _id: wall.id, ...changesFor(wall, want, { moving: true }) });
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
