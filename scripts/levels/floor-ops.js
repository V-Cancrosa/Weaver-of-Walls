import { LOG_PREFIX, MODULE_ID } from "../core/constants.js";
import { DEFAULT_FLOOR_METERS, lookDownChanges, newLevelElevation, toSceneUnits } from "./floors.js";

/**
 * Floors on the scene (V14 levels): the storey height and the "new floor" operation of the
 * floor tool. The height is kept in metres: per scene, else the world's default.
 */

export function worldFloorHeight() {
  try {
    return Number(game.settings.get(MODULE_ID, "floorHeight")) || DEFAULT_FLOOR_METERS;
  } catch {
    return DEFAULT_FLOOR_METERS;
  }
}

/** The scene's storey height in metres (or in scene units when they are neither m nor ft). */
export const floorHeight = scene => Number(scene?.getFlag?.(MODULE_ID, "floorHeight")) || worldFloorHeight();

export const setFloorHeight = (scene, value) => scene.setFlag(MODULE_ID, "floorHeight", Number(value));

/** The level being viewed, or the scene's first one. */
export function viewedLevel(scene) {
  const levels = Array.from(scene.levels ?? []);
  return levels.find(l => l.id === globalThis.canvas?.level?.id) ?? levels[0] ?? null;
}

/**
 * Make a level over (or under) the viewed one, with the scene's storey height, and look at it.
 * @param {Scene} scene
 * @param {object} opts
 * @param {string} opts.name
 * @param {"up"|"down"} [opts.dir]
 * @param {string} [opts.background]  image path for the new level's background
 * @returns {Promise<Level|null>}
 */
export async function createFloor(scene, { name, dir = "up", background = "" }) {
  const current = viewedLevel(scene);
  const height = toSceneUnits(floorHeight(scene), scene.grid?.units);
  const elevation = newLevelElevation(current?.elevation ?? { bottom: 0, top: Infinity }, height, dir);
  const data = { name, elevation };
  if (background) data.background = { src: background };
  try {
    const [level] = await scene.createEmbeddedDocuments("Level", [data]);
    if (level && scene === globalThis.canvas?.scene) await scene.view({ level: level.id, activeLayer: "weaver" });
    return level ?? null;
  } catch (err) {
    console.error(`${LOG_PREFIX} The new level could not be made.`, err);
    ui.notifications.error(game.i18n.localize("WOW.Floor.Failed"));
    return null;
  }
}

/** A name for the next floor: "Floor 2" above, "Cellar" below. */
export function nextFloorName(scene, dir = "up") {
  const n = Array.from(scene.levels ?? []).length;
  return dir === "down" ? game.i18n.localize("WOW.Floor.CellarName") : game.i18n.format("WOW.Floor.DefaultName", { n });
}

/** Let the upper storeys of tall rooms see down through their void (Level visibility). */
export async function applyLookDown(scene, rooms) {
  const levels = Array.from(scene.levels ?? [], l => ({ id: l.id, visibility: { levels: Array.from(l.visibility?.levels ?? []) } }));
  const changes = lookDownChanges(rooms, levels);
  if (changes.length) await scene.updateEmbeddedDocuments("Level", changes);
  return changes;
}
