import { containsPolygon, difference } from "../geometry/shapes.js";

/**
 * Which room gets the space where rooms overlap.
 * A room wholly inside another wins over it (a closet carves the hall); otherwise the older
 * room (lower `order`) wins and the newer one wraps around it. Editing a room makes it newest.
 */

/** Rooms interact only with rooms on exactly the same levels. "" = all levels (V13). */
export function levelKey(room) {
  return [...(room.levels ?? [])].sort().join("|");
}

/** Rooms in the order they claim space: deepest-contained first, then oldest first. */
export function priorityOrder(rooms, clipper = globalThis.ClipperLib) {
  const depth = new Map(rooms.map(r => [r.id, 0]));
  for (const r of rooms) {
    for (const other of rooms) {
      if (other === r || levelKey(other) !== levelKey(r)) continue;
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
    const key = levelKey(r);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(r);
  }
  for (const group of groups.values()) {
    const taken = [];
    for (const r of priorityOrder(group, clipper)) {
      shapes.set(r.id, difference(r.source.points, taken, clipper));
      taken.push(r.source.points);
    }
  }
  return shapes;
}
