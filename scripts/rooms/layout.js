import { containsPolygon, difference } from "../geometry/shapes.js";

/**
 * Which room gets the space where rooms overlap.
 * A room wholly inside another wins over it (a closet carves the hall); otherwise the older
 * room (lower `order`) wins and the newer one wraps around it. Editing a room makes it newest.
 */

/** Axis-aligned bounding box [minX, minY, maxX, maxY] of a list of points. */
export function bbox(points) {
  const xs = points.map(p => p[0]);
  const ys = points.map(p => p[1]);
  return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
}

/** Does box a contain box b (edges included)? */
const boxContains = (a, b) => a[0] <= b[0] && a[1] <= b[1] && a[2] >= b[2] && a[3] >= b[3];
/** Do boxes a and b overlap or touch? */
export const boxesTouch = (a, b) => a[0] <= b[2] && b[0] <= a[2] && a[1] <= b[3] && b[1] <= a[3];

/** A chain is an open line of walls: it has no inside, takes no space and is never wrapped. */
export const isChain = room => room.source?.kind === "chain";

/** A room's levels as one key. "" = all levels (V13). */
export function levelKey(room) {
  return [...(room.levels ?? [])].sort().join("|");
}

/**
 * Is the room on this level? A level is a level id, or "" for rooms without levels (V13).
 * A room spanning several storeys is on each of them.
 */
export const onLevel = (room, level) => (level ? (room.levels ?? []).includes(level) : !(room.levels ?? []).length);

/** Every level any of the rooms is on ("" for rooms without levels). */
export function levelsOf(rooms) {
  const out = new Set();
  for (const r of rooms) {
    if (!(r.levels ?? []).length) out.add("");
    for (const l of r.levels ?? []) out.add(l);
  }
  return [...out];
}

/** A room's lowest storey: its first level (rooms keep their levels bottom first). */
export const baseLevel = room => room.levels?.[0] ?? "";

/** On an upper storey of a room spanning several, the room's inside is a void (no floor). */
export const isVoidOn = (room, level) => !isChain(room) && (room.levels?.length ?? 0) > 1 && Boolean(level) && level !== baseLevel(room);

/** Rooms (of one level) in the order they claim space: deepest-contained first, then oldest first. */
export function priorityOrder(rooms, clipper = globalThis.ClipperLib) {
  const depth = new Map(rooms.map(r => [r.id, 0]));
  const boxes = new Map(rooms.map(r => [r.id, bbox(r.source.points)]));
  for (const r of rooms) {
    for (const other of rooms) {
      if (other === r) continue;
      if (!boxContains(boxes.get(other.id), boxes.get(r.id))) continue;
      if (containsPolygon(other.source.points, r.source.points, clipper)) depth.set(r.id, depth.get(r.id) + 1);
    }
  }
  return [...rooms].sort((a, b) => depth.get(b.id) - depth.get(a.id) || a.order - b.order);
}

/** The shapes of the rooms of one level: each drawn source minus what claimed space before it. */
function shapesOnLevel(group, clipper) {
  const shapes = new Map();
  const taken = [];
  for (const r of priorityOrder(group, clipper)) {
    const box = bbox(r.source.points);
    const near = taken.filter(t => boxesTouch(t.box, box)).map(t => t.points);
    shapes.set(r.id, difference(r.source.points, near, clipper));
    taken.push({ points: r.source.points, box });
  }
  return shapes;
}

/**
 * Each room's actual shape: its drawn source minus everything that claimed space before it.
 * With `level`: the shapes on that level. Without: each room's shape on its lowest storey.
 */
export function computeShapes(rooms, clipper = globalThis.ClipperLib, level) {
  const rooms2d = rooms.filter(r => !isChain(r));
  if (level !== undefined) return shapesOnLevel(rooms2d.filter(r => onLevel(r, level)), clipper);
  const shapes = new Map();
  for (const l of levelsOf(rooms2d)) {
    for (const [id, pieces] of shapesOnLevel(rooms2d.filter(r => onLevel(r, l)), clipper)) {
      const room = rooms2d.find(r => r.id === id);
      if (baseLevel(room) === l) shapes.set(id, pieces);
    }
  }
  return shapes;
}
