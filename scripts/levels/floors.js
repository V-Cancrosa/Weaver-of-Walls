import { onLevel } from "../rooms/layout.js";

/**
 * Pure helpers for floors (V14 scene levels): storey height in scene units, where a new level
 * sits, which level's rooms are suggested on a new one, and copies of rooms between levels.
 */

/** Storey heights to pick from, in metres; the first one that is not custom is the default. */
export const FLOOR_PRESETS = Object.freeze([2.5, 3, 3.25, 4.5]);
export const DEFAULT_FLOOR_METERS = 3;
const FEET_PER_METER = 3.28084;

/** "m" or "ft" for the scene's grid units, null when they are something else (squares, hexes…). */
export function unitSystem(units) {
  const u = String(units ?? "").trim().toLowerCase().replace(/\.$/, "");
  if (/^(m|meters?|metres?|metr(y|ów)?)$/.test(u)) return "m";
  if (/^(ft|feet|foot|stóp|stopy?)$/.test(u)) return "ft";
  return null;
}

/**
 * A storey height in metres as scene elevation units: feet to the half foot, metres to the
 * centimetre. Other units take the number as it is (the GM gives it in scene units).
 */
export function toSceneUnits(meters, units) {
  const system = unitSystem(units);
  if (system === "ft") return Math.round(meters * FEET_PER_METER * 2) / 2;
  return Math.round(meters * 100) / 100;
}

/**
 * Elevation of a new level above (or below) the given one.
 * @param {{bottom: number, top: number}} current
 * @param {number} height  in scene units
 * @param {"up"|"down"} dir
 */
export function newLevelElevation(current, height, dir = "up") {
  const bottom = Number(current?.bottom) || 0;
  const top = Number.isFinite(current?.top) ? current.top : bottom + height;
  if (dir === "down") return { bottom: bottom - height, top: bottom };
  return { bottom: top, top: top + height };
}

const elevationOf = level => level.elevation ?? { bottom: 0, top: Infinity };

/**
 * The level whose rooms are suggested on `currentId`: the nearest one below; for the lowest
 * level (a cellar) the nearest one above. Null when the scene has one level only.
 * @param {{id: string, elevation: {bottom: number, top: number}}[]} levels
 */
export function sourceLevel(levels, currentId) {
  const current = levels.find(l => l.id === currentId);
  if (!current) return null;
  const others = levels.filter(l => l.id !== currentId);
  const bottom = elevationOf(current).bottom;
  const below = others.filter(l => elevationOf(l).bottom < bottom).sort((a, b) => elevationOf(b).bottom - elevationOf(a).bottom);
  if (below.length) return below[0];
  const above = others.filter(l => elevationOf(l).bottom > bottom).sort((a, b) => elevationOf(a).bottom - elevationOf(b).bottom);
  return above[0] ?? null;
}

/** Same outline, whatever vertex it starts from. */
const sameOutline = (a, b) => JSON.stringify(a.map(String).sort()) === JSON.stringify(b.map(String).sort());

/** Rooms and chains of level `fromId` that `toId` does not have yet (not spanning it, no same outline there). */
export function suggestedRooms(rooms, fromId, toId) {
  const there = rooms.filter(r => onLevel(r, toId));
  return rooms.filter(
    r => onLevel(r, fromId) && !onLevel(r, toId) && !there.some(t => t.source.kind === r.source.kind && sameOutline(t.source.points, r.source.points))
  );
}

/** A copy of the room on another level: same outline, name and wall settings; no openings. */
export function copyRoom(room, levelId, { id, order }) {
  const copy = structuredClone(room);
  return { ...copy, id, order, levels: [levelId], openings: [], suppressed: [] };
}

/**
 * Rooms after levels were deleted: each loses the levels that are gone; one left with none is
 * removed. Rooms without levels (V13 scenes) stay.
 * @returns {{rooms: object[], removed: string[]}}
 */
export function pruneLevels(rooms, liveIds) {
  const live = new Set(liveIds);
  const removed = [];
  const kept = [];
  for (const room of rooms) {
    const levels = room.levels ?? [];
    if (!levels.length) {
      kept.push(room);
      continue;
    }
    const left = levels.filter(id => live.has(id));
    if (!left.length) removed.push(room.id);
    else kept.push(left.length === levels.length ? room : { ...room, levels: left });
  }
  return { rooms: kept, removed };
}

/** Levels from the lowest up. */
export const levelsUpward = levels => [...levels].sort((a, b) => elevationOf(a).bottom - elevationOf(b).bottom);

/**
 * The levels of a room `n` storeys tall standing on `baseId`: that level and the ones above it,
 * bottom first. Null when the scene has not enough levels above.
 */
export function storeyLevels(levels, baseId, n) {
  const up = levelsUpward(levels);
  const i = up.findIndex(l => l.id === baseId);
  if (i < 0 || n < 1) return null;
  const ids = up.slice(i, i + n).map(l => l.id);
  return ids.length === n ? ids : null;
}

/**
 * Levels that must see the storeys below them through a tall room's void: each upper storey of
 * a room spanning several gets the room's lower storeys in `visibility.levels` (added, never removed).
 * @param {{id: string, visibility?: {levels?: Iterable<string>}}[]} levels
 * @returns {{_id: string, "visibility.levels": string[]}[]}
 */
export function lookDownChanges(rooms, levels) {
  const want = new Map();
  for (const room of rooms) {
    const ids = room.levels ?? [];
    for (let i = 1; i < ids.length; i++) {
      if (!want.has(ids[i])) want.set(ids[i], new Set());
      for (const lower of ids.slice(0, i)) want.get(ids[i]).add(lower);
    }
  }
  const changes = [];
  for (const level of levels) {
    const has = new Set(level.visibility?.levels ?? []);
    const add = [...(want.get(level.id) ?? [])].filter(id => !has.has(id) && levels.some(l => l.id === id));
    if (add.length) changes.push({ _id: level.id, "visibility.levels": [...has, ...add] });
  }
  return changes;
}

/** The level right above this one, or null. */
export function levelAbove(levels, id) {
  const up = levelsUpward(levels);
  const i = up.findIndex(l => l.id === id);
  return i >= 0 ? (up[i + 1] ?? null) : null;
}
