import { LOG_PREFIX, MODULE_ID, SYNC_OPTION } from "../core/constants.js";
import { enqueue } from "../rooms/queue.js";
import { rebuild } from "../rooms/rebuild.js";
import { pushConnectorUndo } from "../rooms/undo.js";
import { endsOf, isMultiStop, levelOfEnd, stopsOf, tileData, TRANSIT_SECONDS } from "./connectors.js";

/**
 * Connectors (stairs, ladders, trapdoors) live in the scene's flags; each has a Region at both
 * ends that carries Weaver's transit behaviour. The regions follow the list: syncRegions makes
 * the missing ones and removes those whose connector is gone.
 */

export const TRANSIT_TYPE = `${MODULE_ID}.transit`;

export const getConnectors = scene => structuredClone(scene.getFlag(MODULE_ID, "connectors") ?? []);

const setConnectors = (scene, list) => scene.update({ [`flags.${MODULE_ID}.connectors`]: list }, { [SYNC_OPTION]: true });

/** Weaver's regions on the scene: connector id and end ("from"/"to") from their flags. */
const regionFlag = region => region.flags?.[MODULE_ID]?.connector ?? null;

/** The region data for one end of a connector. */
export function regionData(connector, end, name) {
  const [x0, y0, x1, y1] = connector.rect;
  return {
    name,
    color: { stairs: "#c8a165", ladder: "#9b7a4d", trapdoor: "#7a5c3a", lift: "#8d9198" }[connector.kind] ?? "#c8a165",
    shapes: [{ type: "rectangle", x: x0, y: y0, width: x1 - x0, height: y1 - y0, rotation: 0, hole: false }],
    levels: [levelOfEnd(connector, end)],
    behaviors: [{ type: TRANSIT_TYPE, name, system: { connector: connector.id, end } }],
    flags: { [MODULE_ID]: { connector: { id: connector.id, end } } }
  };
}

/** Make the regions the connectors miss, drop Weaver regions whose connector is gone or changed. */
export async function syncRegions(scene, { label = id => id } = {}) {
  const list = getConnectors(scene);
  const byId = new Map(list.map(c => [c.id, c]));
  const regions = Array.from(scene.regions ?? []);
  const stale = [];
  const have = new Set();
  for (const region of regions) {
    const flag = regionFlag(region);
    if (!flag) continue;
    const c = byId.get(flag.id);
    const level = c && levelOfEnd(c, flag.end);
    const shape = region.shapes?.[0];
    const fits = c && shape && [shape.x, shape.y, shape.x + shape.width, shape.y + shape.height].join() === c.rect.join() && Array.from(region.levels ?? []).includes(level);
    if (fits) have.add(`${flag.id}:${flag.end}`);
    else stale.push(region.id);
  }
  const missing = list.flatMap(c =>
    endsOf(c)
      .filter(({ end }) => !have.has(`${c.id}:${end}`))
      .map(({ end }) => regionData(c, end, label(c, end, scene)))
  );
  if (stale.length) await scene.deleteEmbeddedDocuments("Region", stale, { [SYNC_OPTION]: true });
  if (missing.length) await scene.createEmbeddedDocuments("Region", missing, { [SYNC_OPTION]: true });
  return { created: missing.length, deleted: stale.length };
}

/** What makes a tile right for its end: compared to find the ones to replace. */
const tileSig = t => JSON.stringify([t.texture?.src, t.x, t.y, t.width, t.height, t.rotation, [...(t.levels ?? [])]]);

/** Lay the missing tiles under the connectors' ends, drop stale ones (Weaver's tiles only). */
export async function syncTiles(scene) {
  const levelBottom = id => Number(scene.levels?.get?.(id)?.elevation?.bottom) || 0;
  const want = new Map();
  for (const c of getConnectors(scene)) {
    for (const { end, level } of endsOf(c)) {
      const data = tileData(c, end, levelBottom(level));
      if (data) want.set(`${c.id}:${end}`, data);
    }
  }
  const stale = [];
  const have = new Set();
  for (const tile of Array.from(scene.tiles ?? [])) {
    const flag = tile.flags?.[MODULE_ID]?.connector;
    if (!flag) continue;
    const key = `${flag.id}:${flag.end}`;
    const data = want.get(key);
    if (data && !have.has(key) && tileSig(tile) === tileSig(data)) have.add(key);
    else stale.push(tile.id);
  }
  const missing = [...want].filter(([key]) => !have.has(key)).map(([, data]) => data);
  if (stale.length) await scene.deleteEmbeddedDocuments("Tile", stale, { [SYNC_OPTION]: true });
  if (missing.length) await scene.createEmbeddedDocuments("Tile", missing, { [SYNC_OPTION]: true });
  return { created: missing.length, deleted: stale.length };
}

const regionLabel = (c, end, scene) => {
  const kind = game.i18n.localize(`WOW.Transit.Kind.${c.kind}`);
  if (isMultiStop(c)) return `${kind} (${scene?.levels?.get?.(end)?.name ?? end})`;
  return `${kind} ${game.i18n.localize(end === "from" ? "WOW.Transit.Bottom" : "WOW.Transit.Top")}`;
};

/** One undoable change of the connector list; regions and walls follow. */
function operate(scene, mutate) {
  return enqueue(scene, async () => {
    const before = getConnectors(scene);
    const after = mutate(structuredClone(before));
    if (!after) return null;
    pushConnectorUndo(scene, before);
    await setConnectors(scene, after);
    await applyConnectors(scene);
    return after;
  });
}

/** Regions and walls after the connector list changed (also used by undo). */
export async function applyConnectors(scene) {
  try {
    await syncRegions(scene, { label: regionLabel });
  } catch (err) {
    console.error(`${LOG_PREFIX} The regions of the stairs could not be updated.`, err);
  }
  try {
    await syncTiles(scene);
  } catch (err) {
    console.error(`${LOG_PREFIX} The textures of the stairs could not be updated.`, err);
  }
  await rebuild(scene);
}

/**
 * A new connector from the lower level `from` to the level above, `to`.
 * @returns {Promise<object|null>}
 */
export async function addConnector(scene, { kind, rect, dir, from, to, seconds, texture, stops, material }) {
  let added = null;
  await operate(scene, list => {
    added = { id: foundry.utils.randomID(), kind, rect, dir, from, to, seconds: Number(seconds ?? TRANSIT_SECONDS[kind]) };
    if (texture) added.texture = texture;
    if (material) added.material = material;
    if (isMultiStop(added) && stops?.length) Object.assign(added, { stops: [...stops], from: stops[0], to: stops.at(-1) });
    return [...list, added];
  });
  return added;
}

export function updateConnector(scene, id, changes) {
  return operate(scene, list => {
    const c = list.find(x => x.id === id);
    if (!c) return null;
    const before = JSON.stringify(c);
    Object.assign(c, changes);
    // null takes a field away (a texture back to Weaver's, a lift's stops when it becomes stairs).
    for (const [k, v] of Object.entries(changes)) if (v === null) delete c[k];
    return JSON.stringify(c) === before ? null : list;
  });
}

export function deleteConnector(scene, id) {
  return operate(scene, list => {
    const next = list.filter(c => c.id !== id);
    return next.length === list.length ? null : next;
  });
}

/** Drop the connectors whose level is gone (a level was deleted), with their regions and railings. */
export function pruneConnectors(scene) {
  return enqueue(scene, async () => {
    const live = new Set(Array.from(scene.levels ?? [], l => l.id));
    const list = getConnectors(scene);
    const kept = list.filter(c => stopsOf(c).every(l => live.has(l)));
    if (kept.length === list.length) return 0;
    await setConnectors(scene, kept);
    await applyConnectors(scene);
    return list.length - kept.length;
  });
}

/** Scenes from 0.5.0 had no textures under their transits: lay them when the GM opens the scene. */
export function ensureTiles(scene) {
  if (!scene || !getConnectors(scene).length) return null;
  return enqueue(scene, () => syncTiles(scene)).catch(err => console.error(`${LOG_PREFIX} The textures of the stairs could not be laid.`, err));
}

/**
 * Where a lift's cabin stands now: play, not building, so no undo step. Its tiles follow (the
 * cabin on that stop, the empty shaft on the others).
 */
export function setCabin(scene, id, level) {
  return enqueue(scene, async () => {
    const list = getConnectors(scene);
    const c = list.find(x => x.id === id);
    if (!c || c.cabin === level) return false;
    c.cabin = level;
    await setConnectors(scene, list);
    await syncTiles(scene);
    return true;
  });
}
