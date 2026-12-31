/**
 * Pure helpers for connectors between levels (V14): stairs, ladders, trapdoors, lifts. A connector
 * is a rectangle on the lower level leading to the level above; stairs run in a direction (`dir`,
 * the side where they come out on top). A lift has `stops` (levels, bottom first) and its door
 * on the `dir` side; its ends are named by their level.
 */

export const CONNECTOR_KINDS = Object.freeze(["stairs", "ladder", "trapdoor", "lift", "shaft"]);
/** Kinds that stop at several levels (their ends are named by level and the mover picks one). */
export const MULTI_STOP = Object.freeze(["lift", "shaft"]);
export const isMultiStop = c => MULTI_STOP.includes(c?.kind);
/** Materials each kind comes in (the first is the default): fantasy wood and stone, industrial metal. */
export const CONNECTOR_MATERIALS = Object.freeze({
  stairs: Object.freeze(["wood", "stone", "metal"]),
  ladder: Object.freeze(["wood", "metal"]),
  trapdoor: Object.freeze(["wood", "metal"]),
  lift: Object.freeze(["wood", "metal"]),
  shaft: Object.freeze(["wood", "metal"])
});
export const materialOf = c => (CONNECTOR_MATERIALS[c.kind]?.includes(c.material) ? c.material : (CONNECTOR_MATERIALS[c.kind]?.[0] ?? "wood"));
/** Seconds a token takes on each kind (a lift: for one floor; +1 s for each floor more). */
export const TRANSIT_SECONDS = Object.freeze({ stairs: 3, ladder: 4, trapdoor: 1, lift: 5, shaft: 6 });

/** The levels a connector stops at, bottom first. */
export const stopsOf = c => (isMultiStop(c) && c.stops?.length ? [...c.stops] : [c.from, c.to].filter(Boolean));

/** Where a lift's cabin stands (its lowest stop until it has moved). */
export const cabinOf = c => (stopsOf(c).includes(c.cabin) ? c.cabin : stopsOf(c)[0]);

/** The connector's ends: `end` names it in region and tile flags, `level` is where it stands. */
export function endsOf(c) {
  if (isMultiStop(c)) return stopsOf(c).map(level => ({ end: level, level }));
  return [
    { end: "from", level: c.from },
    { end: "to", level: c.to }
  ];
}

/** The level one end of a connector stands on. */
export const levelOfEnd = (c, end) => endsOf(c).find(e => e.end === end)?.level ?? null;

/**
 * Time between two stops. A lift: its seconds for one floor, one more for each floor beyond.
 * A shaft is climbed: its seconds for every floor.
 */
export function liftSeconds(c, from, to) {
  const stops = stopsOf(c);
  const floors = Math.abs(stops.indexOf(to) - stops.indexOf(from));
  if (!floors) return 0;
  const per = Number(c.seconds ?? TRANSIT_SECONDS[c.kind] ?? TRANSIT_SECONDS.lift);
  return c.kind === "shaft" ? per * floors : per + floors - 1;
}

/** The middle of the rectangle's `dir` side: where a lift's door is. */
export function sideMiddle([x0, y0, x1, y1], dir) {
  const [cx, cy] = [(x0 + x1) / 2, (y0 + y1) / 2];
  return { n: [cx, y0], s: [cx, y1], w: [x0, cy], e: [x1, cy] }[dir] ?? [cx, y1];
}
/** A railing: stops movement, lets sight, light and sound through (as toward a void). */
export const RAILING_WALL = Object.freeze({ move: 20, sight: 0, light: 0, sound: 0, threshold: null });
/** Synthetic rooms made from connectors carry this prefix in their id. */
export const CONNECTOR_ROOM = "connector:";

const OPPOSITE = { n: "s", s: "n", e: "w", w: "e" };

/**
 * The connector a drag from `a` to `b` draws: the rectangle, and for stairs the side they lead
 * up to (the drag's direction along its longer axis). Null when it is too small.
 * @returns {{rect: number[], dir: "n"|"s"|"e"|"w"}|null}
 */
export function connectorFromDrag(a, b, { min = 1 } = {}) {
  const [x0, x1] = [Math.min(a[0], b[0]), Math.max(a[0], b[0])].map(Math.round);
  const [y0, y1] = [Math.min(a[1], b[1]), Math.max(a[1], b[1])].map(Math.round);
  if (x1 - x0 < min || y1 - y0 < min) return null;
  const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
  const dir = Math.abs(dx) >= Math.abs(dy) ? (dx >= 0 ? "e" : "w") : dy >= 0 ? "s" : "n";
  return { rect: [x0, y0, x1, y1], dir };
}

/** The railing around a stairwell on the floor above: three sides, open on the `dir` side. */
export function railingPath([x0, y0, x1, y1], dir) {
  const corners = { nw: [x0, y0], ne: [x1, y0], se: [x1, y1], sw: [x0, y1] };
  const path = {
    n: ["nw", "sw", "se", "ne"],
    s: ["sw", "nw", "ne", "se"],
    e: ["ne", "nw", "sw", "se"],
    w: ["nw", "ne", "se", "sw"]
  }[dir];
  return path.map(k => [...corners[k]]);
}

/**
 * Where a token's centre lands. Stairs: in the middle of the far end (half a cell in from the
 * `dir` side going up, from the opposite side going down). Ladders and trapdoors: null (same spot).
 * @param {object} connector
 * @param {boolean} up  going to the upper level
 */
export function landing({ kind, rect: [x0, y0, x1, y1], dir }, up, gridSize) {
  if (kind !== "stairs") return null;
  const side = up ? dir : OPPOSITE[dir];
  const half = gridSize / 2;
  const [cx, cy] = [(x0 + x1) / 2, (y0 + y1) / 2];
  if (side === "n") return [cx, Math.min(y0 + half, cy)];
  if (side === "s") return [cx, Math.max(y1 - half, cy)];
  if (side === "w") return [Math.min(x0 + half, cx), cy];
  return [Math.max(x1 - half, cx), cy];
}

/**
 * The hidden rooms connectors add: the railing around stairs on the floor above (a chain), and a
 * lift's shaft (a room on all its stops, with a door on each). They go through the engine like
 * rooms drawn there, so they share and merge like walls do.
 */
export function connectorChains(connectors) {
  const out = [];
  connectors.forEach((c, i) => {
    const base = { id: `${CONNECTOR_ROOM}${c.id}`, name: c.id, order: 1e6 + i, suppressed: [] };
    if (c.kind === "stairs" && c.to) {
      out.push({ ...base, levels: [c.to], source: { kind: "chain", points: railingPath(c.rect, c.dir) }, wall: { ...RAILING_WALL }, openings: [] });
    } else if (isMultiStop(c)) {
      const [x0, y0, x1, y1] = c.rect;
      const stops = stopsOf(c);
      const at = sideMiddle(c.rect, c.dir);
      out.push({
        ...base,
        levels: stops,
        source: { kind: "rect", points: [[x0, y0], [x1, y0], [x1, y1], [x0, y1]] },
        wall: { move: 20, sight: 20, light: 20, sound: 20, threshold: null },
        // A lift has a door on every stop; an empty shaft is open there (a gap to climb in).
        openings: stops.map(level => ({ id: `${c.id}-${level}`, kind: c.kind === "lift" ? "door" : "passage", width: 1, double: false, at, threshold: null, level }))
      });
    }
  });
  return out;
}

/**
 * What happens to a token that walked into one end of the connector.
 * @param {object} connector
 * @param {string} end  the end it walked into ("from"/"to"; for a lift, its level)
 * @param {{x: number, y: number, width: number, height: number}} token  (size in cells)
 * @param {number} gridSize
 * @param {string} [target]  a lift's chosen stop
 * @returns {{level: string, x: number, y: number, seconds: number, up: boolean, arriveAt: string}|null}
 */
export function transitPlan(connector, end, token, gridSize, target) {
  if (isMultiStop(connector)) {
    const stops = stopsOf(connector);
    if (!stops.includes(end) || !stops.includes(target) || target === end) return null;
    const up = stops.indexOf(target) > stops.indexOf(end);
    // A lift whose cabin is elsewhere comes to the caller first.
    const wait = connector.kind === "lift" ? liftSeconds(connector, cabinOf(connector), end) : 0;
    return { level: target, x: token.x, y: token.y, seconds: wait + liftSeconds(connector, end, target), up, arriveAt: target, wait };
  }
  const up = end === "from";
  const level = up ? connector.to : connector.from;
  const centre = landing(connector, up, gridSize);
  const [w, h] = [(token.width ?? 1) * gridSize, (token.height ?? 1) * gridSize];
  const [x, y] = centre ? [Math.round(centre[0] - w / 2), Math.round(centre[1] - h / 2)] : [token.x, token.y];
  const seconds = Number(connector.seconds ?? TRANSIT_SECONDS[connector.kind] ?? 3);
  return { level, x, y, seconds, up, arriveAt: up ? "to" : "from" };
}

/** The textures Weaver ships, drawn with the top of the stairs (or ladder) to the north. */
export const TEXTURE_DIR = "modules/weaver-of-walls/assets/textures";
/**
 * Painted images shipped so far (assets/textures/<name>.webp); every other texture is Weaver's
 * simple vector drawing (<name>.svg) until its image comes. See docs/superpowers/texture-prompts.md.
 */
export const PAINTED = new Set([]);
export const textureFile = name => `${TEXTURE_DIR}/${name}.${PAINTED.has(name) ? "webp" : "svg"}`;

/** Which image each end shows, by kind ("cabin": the lift's cabin, else its empty shaft). */
export const CONNECTOR_TEXTURES = Object.freeze({
  stairs: Object.freeze({ from: "stairs", to: "stairs" }),
  ladder: Object.freeze({ from: "ladder", to: "hatch" }),
  trapdoor: Object.freeze({ from: "ladder", to: "trapdoor" }),
  lift: Object.freeze({ cabin: "lift", any: "shaft" }),
  shaft: Object.freeze({ any: "shaft" })
});
const ROTATION = { n: 0, e: 90, s: 180, w: 270 };

/** The image at one end: the GM's own (both ends), else Weaver's for the kind. */
export function textureOf(connector, end) {
  if (connector.texture) return connector.texture;
  const set = CONNECTOR_TEXTURES[connector.kind];
  if (!set) return null;
  const name = connector.kind === "lift" && end === cabinOf(connector) ? set.cabin : (set[end] ?? set.any);
  return name ? textureFile(`${name}-${materialOf(connector)}`) : null;
}

/**
 * The Tile under one end of a connector. Turned toward `dir`: for east and west the tile is laid
 * out tall and rotated a quarter, so that once turned it covers the rectangle exactly.
 * V14 places a tile by its origin, the texture's anchor (the centre), not by its top-left corner
 * as V13 did: x and y are the rectangle's centre.
 * Ladders have no direction; they lie along the rectangle's longer side.
 */
export function tileData(connector, end, elevation = 0) {
  const src = textureOf(connector, end);
  if (!src) return null;
  const [x0, y0, x1, y1] = connector.rect;
  const [w, h] = [x1 - x0, y1 - y0];
  // Stairs and a lift's door turn with `dir` (a lift's texture has its door to the north).
  const dir = ["stairs", "lift", "shaft"].includes(connector.kind) ? connector.dir : w > h ? "e" : "n";
  const rotation = ROTATION[dir] ?? 0;
  const quarter = rotation % 180 !== 0;
  const [tw, th] = quarter ? [h, w] : [w, h];
  const [cx, cy] = [(x0 + x1) / 2, (y0 + y1) / 2];
  return {
    texture: { src, anchorX: 0.5, anchorY: 0.5 },
    x: Math.round(cx),
    y: Math.round(cy),
    width: tw,
    height: th,
    rotation,
    elevation,
    levels: [levelOfEnd(connector, end)],
    flags: { "weaver-of-walls": { connector: { id: connector.id, end } } }
  };
}
