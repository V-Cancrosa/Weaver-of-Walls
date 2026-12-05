import { rectPoints } from "../geometry/shapes.js";
import { buildSegments } from "../geometry/segments.js";
import { bbox, boxesTouch, computeShapes, levelKey } from "../rooms/layout.js";

/** Pure helpers behind the canvas tools: what a drawn room would become, and hit tests. */

const CANDIDATE = "__candidate__";

/**
 * What a room drawn now would become: its pieces after wrapping, and the walls it would get
 * (shared = a wall it would share with a neighbour).
 * @param {object[]} rooms
 * @param {{points: number[][], levels: string[]}} candidate
 */
export function previewModel(rooms, { points, levels }, clipper = globalThis.ClipperLib) {
  const key = levelKey({ levels });
  // Only rooms touching the candidate's box can change it or share a wall with it.
  const box = bbox(points);
  const group = rooms.filter(r => levelKey(r) === key && boxesTouch(bbox(r.source.points), box));
  const order = Math.max(0, ...group.map(r => r.order)) + 1;
  const all = [...group, { id: CANDIDATE, order, levels, source: { kind: "polygon", points } }];
  const shapes = computeShapes(all, clipper);
  const pieces = shapes.get(CANDIDATE) ?? [];
  const segments = pieces.length
    ? buildSegments(shapes)
        .filter(s => s.owners.includes(CANDIDATE))
        .map(s => ({ a: s.a, b: s.b, shared: s.owners.length > 1 }))
    : [];
  return { pieces, segments };
}

function inRing([x, y], ring) {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i];
    const [xj, yj] = ring[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

/** The id of the room whose actual shape covers the point on the given level group, or null. */
export function roomAt(rooms, point, key, clipper = globalThis.ClipperLib) {
  const group = rooms.filter(r => levelKey(r) === key);
  for (const [id, pieces] of computeShapes(group, clipper)) {
    if (pieces.some(p => inRing(point, p.outer) && !p.holes.some(h => inRing(point, h)))) return id;
  }
  return null;
}

/** A rectangle's corners after dragging corner `index` to `to` (the opposite corner stays). */
export function dragRectCorner(points, index, to) {
  const [ox, oy] = points[(index + 2) % 4];
  return rectPoints(ox, oy, to[0], to[1]);
}
