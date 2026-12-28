import { DEFAULT_WALL, MODULE_ID, WALL_FIELDS } from "../core/constants.js";
import { buildSegments, segmentKey, translateKey } from "../geometry/segments.js";
import { baseLevel, computeShapes, isChain, isVoidOn, levelsOf, onLevel } from "./layout.js";

/**
 * Work out which walls should stand for the given rooms, compared with the walls Weaver already
 * manages: one batch each of creates, updates and deletes. Walls without Weaver's flag (plain
 * walls, Threshold helper walls) are never touched; detached walls are left as the GM made them.
 */

const FLAG = `flags.${MODULE_ID}.wall`;
const managed = wall => wall.flags?.[MODULE_ID]?.wall;
const sameList = (a = [], b = []) => a.length === b.length && a.every((v, i) => v === b[i]);

/** A railing: stops movement, lets sight, light and sound through. */
const RAILING = Object.freeze({ move: 20, sight: 0, light: 0, sound: 0, threshold: null });

/** Does the segment ab lie on the closed outline (its middle within half a pixel of an edge)? */
function onOutline(points, a, b) {
  const [mx, my] = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
  for (let i = 0; i < points.length; i++) {
    const [px, py] = points[i];
    const [qx, qy] = points[(i + 1) % points.length];
    const L2 = (qx - px) ** 2 + (qy - py) ** 2;
    const t = L2 ? Math.max(0, Math.min(1, ((mx - px) * (qx - px) + (my - py) * (qy - py)) / L2)) : 0;
    if (Math.hypot(mx - (px + t * (qx - px)), my - (py + t * (qy - py))) <= 0.5) return true;
  }
  return false;
}

/**
 * The Threshold profile a wall gets: its room's own choice; with none chosen (null), the world's
 * default for full walls ("wall") or for walls you see through, fences and railings ("fence");
 * "none" means no profile.
 */
export function wallProfile(settings, profiles = {}) {
  const own = settings.threshold;
  if (own === "none") return null;
  if (own) return own;
  const full = settings.move > 0 && settings.sight > 0;
  const fence = settings.move > 0 && !settings.sight;
  return (full ? profiles?.wall : fence ? profiles?.fence : null) ?? null;
}

/** The segments of one level, keyed per level, with the level's openings cut in. */
function levelSegments(rooms, level, byId, clipper, opts) {
  const group = rooms.filter(r => onLevel(r, level));
  const shapes = computeShapes(group, clipper, level);
  const areas = new Map(group.filter(r => !isChain(r)).map(r => [r.id, shapes.get(r.id) ?? []]));
  const paths = new Map(group.filter(isChain).map(r => [r.id, [r.source.points]]));
  const flat = new Map();
  for (const seg of buildSegments(areas, paths)) {
    const key = segmentKey(seg.a, seg.b, level);
    const owners = seg.owners.map(id => byId.get(id));
    if (owners.some(r => r.suppressed?.includes(key))) continue;
    const eldest = owners.reduce((x, y) => (y.order < x.order ? y : x));
    let settings = { ...DEFAULT_WALL, ...eldest.wall, door: 0 };
    // Between a void (the upper storey of a tall room) and a floor inside it (a gallery): a railing.
    const voids = owners.filter(r => isVoidOn(r, level));
    const floors = owners.filter(r => !isVoidOn(r, level));
    const inside = voids.length && !voids.some(v => onOutline(v.source.points, seg.a, seg.b));
    if (inside && floors.length && floors.some(f => f.railing !== false)) settings = { ...DEFAULT_WALL, ...RAILING, door: 0 };
    settings.threshold = wallProfile(settings, opts.openingProfiles);
    flat.set(key, { key, c: [...seg.a, ...seg.b], rooms: seg.owners, levels: level ? [level] : [], settings });
  }
  // Each opening sits on one level: where it was put, else its room's lowest storey.
  const opLevel = (r, op) => ((r.levels ?? []).includes(op.level) ? op.level : baseLevel(r));
  const withOpenings = group.map(r => ({ ...r, openings: (r.openings ?? []).filter(op => opLevel(r, op) === level) }));
  const lost = placeOpenings(flat, withOpenings, opts);
  return { segments: [...flat.values()], lost };
}

/**
 * The walls the rooms want: worked out level by level, then the same segment with the same
 * settings on several levels becomes one wall on all of them.
 */
function desiredSegments(rooms, clipper, opts) {
  const byId = new Map(rooms.map(r => [r.id, r]));
  const perLevel = [];
  const lost = [];
  for (const level of levelsOf(rooms)) {
    const result = levelSegments(rooms, level, byId, clipper, opts);
    perLevel.push(...result.segments);
    lost.push(...result.lost);
  }
  const merged = new Map();
  for (const want of perLevel) {
    want.rooms = [...want.rooms].sort();
    // Only the same rooms' wall merges: a copy on the floor above is a room of its own.
    const id = `${want.key.split("@")[0]}|${want.rooms.join(",")}|${want.opening ?? ""}|${JSON.stringify(want.settings)}`;
    const m = merged.get(id);
    if (!m) merged.set(id, { ...want, levels: [...want.levels] });
    else m.levels = [...new Set([...m.levels, ...want.levels])];
  }
  const desired = new Map();
  for (const want of merged.values()) {
    want.levels.sort();
    const key = segmentKey(want.c.slice(0, 2), want.c.slice(2, 4), want.levels.join("|"));
    if (want.levels.length > 1 && want.rooms.some(id => byId.get(id)?.suppressed?.includes(key))) continue;
    desired.set(key, { ...want, key });
  }
  return { desired, lost };
}

/* ---------------- openings ---------------- */

/** Native settings of each opening kind (door: the wall's own senses plus a door). */
const KIND_SETTINGS = {
  door: () => ({ door: 1 }),
  window: () => ({ move: 20, sight: 0, light: 0, sound: 10, door: 0 }),
  bars: () => ({ move: 20, sight: 0, light: 0, sound: 0, door: 0 })
};

const segLength = want => Math.hypot(want.c[2] - want.c[0], want.c[3] - want.c[1]);
const pointAt = (want, t) => {
  const L = segLength(want);
  return [Math.round(want.c[0] + ((want.c[2] - want.c[0]) * t) / L), Math.round(want.c[1] + ((want.c[3] - want.c[1]) * t) / L)];
};
/** Distance along the segment of the point's projection (clamped) and the point's distance to it. */
function project(want, [x, y]) {
  const [ax, ay, bx, by] = want.c;
  const L = segLength(want);
  const t = Math.max(0, Math.min(L, ((x - ax) * (bx - ax) + (y - ay) * (by - ay)) / L));
  const [px, py] = [ax + ((bx - ax) * t) / L, ay + ((by - ay) * t) / L];
  return { t, dist: Math.hypot(x - px, y - py) };
}

/** A piece of a desired segment between distances t1 and t2 along it. */
function piece(want, t1, t2, extra = {}) {
  const a = pointAt(want, t1);
  const b = pointAt(want, t2);
  const lk = want.key.split("@")[1];
  return { ...want, ...extra, key: segmentKey(a, b, lk), c: [...a, ...b] };
}

/**
 * Cut every opening into the desired segments of its room: wall | opening | wall. An opening
 * that doesn't fit where it is slides along its wall, then to the nearest wall of its room that
 * is long enough; one that fits nowhere is reported in `lost`.
 */
function placeOpenings(desired, rooms, { gridSize, openingProfiles }) {
  const lost = [];
  for (const room of [...rooms].sort((a, b) => a.order - b.order)) {
    for (const op of room.openings ?? []) {
      let best = null;
      for (const want of desired.values()) {
        if (want.opening || !want.rooms.includes(room.id)) continue;
        const L = segLength(want);
        const width = op.width === "full" ? L : Number(op.width) * gridSize;
        if (!(width > 0) || width > L + 1e-6) continue;
        const { t, dist } = project(want, op.at);
        if (!best || dist < best.dist) best = { want, t, dist, width, L };
      }
      if (!best) {
        lost.push(op.id);
        continue;
      }
      const { want, L, width } = best;
      const mid = Math.max(width / 2, Math.min(L - width / 2, best.t));
      const [t1, t2] = [mid - width / 2, mid + width / 2];
      desired.delete(want.key);
      const keep = p => desired.set(p.key, p);
      if (t1 >= 1) keep(piece(want, 0, t1));
      if (L - t2 >= 1) keep(piece(want, t2, L));
      if (op.kind === "passage") continue;
      // threshold: undefined/null = the kind's profile from the world map, "none" = no profile.
      const profile = op.threshold === "none" ? null : (op.threshold ?? openingProfiles[op.kind] ?? null);
      const settings = { ...want.settings, ...KIND_SETTINGS[op.kind]?.(), threshold: profile };
      const leaves = op.kind === "door" && op.double ? [[t1, mid], [mid, t2]] : [[t1, t2]];
      for (const [a, b] of leaves) keep(piece(want, a, b, { opening: op.id, settings }));
    }
  }
  return lost;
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
function changesFor(wall, want, { moving = false, withLevels = false } = {}) {
  const flag = managed(wall);
  const changes = {};
  // A room that grew or lost a storey: the same wall now stands on other levels.
  if (withLevels && !sameList(Array.from(wall.levels ?? []).sort(), want.levels)) changes.levels = [...want.levels];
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
  // A wall with a Threshold barrier: Threshold owns its native fields. The door state (ds) is
  // play state and is never touched.
  const fields = wall.flags?.threshold?.barrier ? [] : [...WALL_FIELDS, "door"];
  for (const f of fields) {
    if (!overrides.includes(f) && (wall[f] ?? 0) !== want.settings[f]) changes[f] = want.settings[f];
  }
  const profile = want.settings.threshold ?? null;
  if (!overrides.includes("threshold") && (flag.profile ?? null) !== profile) changes[`${FLAG}.profile`] = profile;
  return changes;
}

/** Does this wall stand for the same kind of thing as that desired segment (plain wall or that opening)? */
const sameRole = (wall, want) => (managed(wall).opening ?? null) === (want?.opening ?? null);

/**
 * @param {object} args
 * @param {object[]} args.rooms               rooms and chains, with their openings
 * @param {object[]} args.walls               plain wall data (wall.toObject()), with `id`
 * @param {object} [args.clipper]
 * @param {boolean} args.withLevels           write the V14 `levels` field
 * @param {{roomId: string, dx: number, dy: number}} [args.moved]
 * @param {number} [args.gridSize]            scene pixels per grid cell (opening widths)
 * @param {object} [args.openingProfiles]     opening kind → Threshold profile id
 * @returns {{create: object[], update: object[], delete: string[], lost: string[], lostOpenings: string[]}}
 */
export function planWalls({ rooms, walls, clipper = globalThis.ClipperLib, withLevels, moved, gridSize = 100, openingProfiles = {} }) {
  const { desired, lost } = desiredSegments(rooms, clipper, { gridSize, openingProfiles });
  const plan = { create: [], update: [], delete: [], lost: [], lostOpenings: lost };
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
    if (!want || !sameRole(wall, want)) {
      unmatched.push(wall);
      continue;
    }
    desired.delete(flag.key);
    const changes = changesFor(wall, want, { withLevels });
    if (Object.keys(changes).length) plan.update.push({ _id: wall.id, ...changes });
  }

  const leftover = [];
  for (const wall of unmatched) {
    const flag = managed(wall);
    const key = moved && flag.rooms?.includes(moved.roomId) ? translateKey(flag.key, moved.dx, moved.dy) : null;
    const want = key && desired.get(key);
    if (!want || !sameRole(wall, want)) {
      leftover.push(wall);
      continue;
    }
    desired.delete(key);
    plan.update.push({ _id: wall.id, ...changesFor(wall, want, { moving: true, withLevels }) });
  }

  // An opening's wall follows its opening wherever it went (slid along the wall, room reshaped);
  // without its opening it is deleted, never reused as plain wall (it may carry a door barrier).
  const plainLeft = [];
  for (const wall of leftover) {
    const id = managed(wall).opening;
    if (!id) {
      plainLeft.push(wall);
      continue;
    }
    const own = keyEnds(managed(wall).key);
    let best = null;
    for (const want of desired.values()) {
      if (want.opening !== id) continue;
      const overlap = collinearOverlap(own, [want.c.slice(0, 2), want.c.slice(2)]);
      if (!best || overlap > best.overlap) best = { want, overlap };
    }
    if (!best) {
      plan.delete.push(wall.id);
      continue;
    }
    desired.delete(best.want.key);
    plan.update.push({ _id: wall.id, ...changesFor(wall, best.want, { moving: true, withLevels }) });
  }

  // A wall whose segment was split or merged (a neighbour came or went along it) moves to the
  // collinear piece it overlaps most, keeping its id, its hand settings and any Threshold barrier.
  const precious = wall => Boolean(managed(wall).overrides?.length || wall.flags?.threshold?.barrier);
  plainLeft.sort((x, y) => precious(y) - precious(x));
  for (const wall of plainLeft) {
    const own = keyEnds(managed(wall).key);
    let best = null;
    for (const want of desired.values()) {
      if (want.opening) continue;
      const overlap = collinearOverlap(own, [want.c.slice(0, 2), want.c.slice(2)]);
      if (overlap > (best?.overlap ?? 0)) best = { want, overlap };
    }
    if (!best) {
      plan.delete.push(wall.id);
      if (precious(wall)) plan.lost.push(wall.id);
      continue;
    }
    desired.delete(best.want.key);
    plan.update.push({ _id: wall.id, ...changesFor(wall, best.want, { moving: true, withLevels }) });
  }

  for (const want of desired.values()) {
    const flag = { key: want.key, rooms: want.rooms };
    if (want.opening) flag.opening = want.opening;
    if (want.settings.threshold) flag.profile = want.settings.threshold;
    const data = {
      c: want.c,
      ...Object.fromEntries(WALL_FIELDS.map(f => [f, want.settings[f]])),
      door: want.settings.door ?? 0,
      flags: { [MODULE_ID]: { wall: flag } }
    };
    if (withLevels) data.levels = want.levels;
    plan.create.push(data);
  }
  return plan;
}
