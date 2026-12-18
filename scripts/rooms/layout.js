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

/** Rooms interact only with rooms on exactly the same levels. "" = all levels (V13). */
export function levelKey(room) {
  return [...(room.levels ?? [])].sort().join("|");
}

/** Rooms in the order they claim space: deepest-contained first, then oldest first. */
export function priorityOrder(rooms, clipper = globalThis.ClipperLib) {
  const depth = new Map(rooms.map(r => [r.id, 0]));
  const boxes = new Map(rooms.map(r => [r.id, bbox(r.source.points)]));
  for (const r of rooms) {
    for (const other of rooms) {
      if (other === r || levelKey(other) !== levelKey(r)) continue;
      if (!boxContains(boxes.get(other.id), boxes.get(r.id))) continue;
      if (containsPolygon(other.source.points, r.source.points, clipper)) depth.set(r.id, depth.get(r.id) + 1);
    }
  }
  return [...rooms].sort((a, b) => depth.get(b.id) - depth.get(a.id) || a.order - b.order);
}

/** Each room's actual shape: its drawn source minus everything that claimed space before it. */
export function computeShapes(rooms, clipper = globalThis.ClipperLib) {
  const shapes = new Map();
  const groups = new Map();
  for (const r of rooms) {
    if (isChain(r)) continue;
    const key = levelKey(r);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(r);
  }
  for (const group of groups.values()) {
    const taken = [];
    for (const r of priorityOrder(group, clipper)) {
      const box = bbox(r.source.points);
      const near = taken.filter(t => boxesTouch(t.box, box)).map(t => t.points);
      shapes.set(r.id, difference(r.source.points, near, clipper));
      taken.push({ points: r.source.points, box });
    }
  }
  return shapes;
}
