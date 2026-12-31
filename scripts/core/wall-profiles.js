import { LOG_PREFIX, MODULE_ID } from "./constants.js";

/**
 * Weaver's wall profiles for Threshold: walls and fences with textures, in a fantasy and an
 * industrial set. They go in through Threshold's public hook `threshold.registerProfiles`
 * (Threshold itself is never changed) and then show up in every profile list, Weaver's palette
 * included. Textures are 5:1 strips Threshold repeats once per grid square along the wall.
 */

const DIR = `modules/${MODULE_ID}/assets/textures/walls`;
/** Strips that have a painted image (walls/<name>.webp); the rest use Weaver's vector strip. */
export const PAINTED_WALLS = new Set([]);
const strip = name => `${DIR}/${name}.${PAINTED_WALLS.has(name) ? "webp" : "svg"}`;

const SOLID = { movement: "blocked", vision: "blocked", light: "blocked", sound: "attenuated", cover: "full", ballistic: "blocked" };
const SEE_THROUGH = { movement: "blocked", vision: "transparent", light: "transmitted", sound: "transmitted", cover: "partial", ballistic: "conditional" };

const wall = (texture, material, extra = {}) => ({ type: "wall", material: { id: material }, channels: { ...SOLID }, appearance: { texture: strip(texture), thickness: 0.2 }, ...extra });
const fence = (texture, material) => ({ type: "barricade", material: { id: material }, channels: { ...SEE_THROUGH }, appearance: { texture: strip(texture), thickness: 0.12 } });
const breakable = { interaction: { destructible: true } };

/** Profile id → Threshold profile data. Ids start with "weaver-" so they sort together. */
export const WALL_PROFILES = Object.freeze({
  // Fantasy
  "weaver-stone-wall": wall("wall-stone", "stone"),
  "weaver-brick-wall": wall("wall-brick", "stone"),
  "weaver-log-wall": wall("wall-wood", "wood", breakable),
  "weaver-timber-wall": wall("wall-plaster", "wood", breakable),
  "weaver-wood-fence": fence("fence-wood", "wood"),
  "weaver-wood-railing": fence("railing-wood", "wood"),
  // Industrial / post-apocalyptic
  "weaver-concrete-wall": wall("wall-concrete", "stone"),
  "weaver-bunker-wall": wall("wall-bunker", "stone"),
  "weaver-sheet-metal-wall": wall("wall-metal", "steel", breakable),
  "weaver-scrap-wall": wall("wall-scrap", "iron", breakable),
  "weaver-steel-railing": fence("railing-metal", "steel"),
  "weaver-chain-link-fence": fence("fence-chainlink", "steel")
});

/** Put Weaver's profiles into Threshold's registry (the hook's argument, or its API's). */
export function registerWallProfiles(registry) {
  if (typeof registry?.register !== "function") return 0;
  let n = 0;
  for (const [id, data] of Object.entries(WALL_PROFILES)) {
    try {
      registry.register(id, structuredClone(data));
      n++;
    } catch (err) {
      console.warn(`${LOG_PREFIX} Threshold did not take the profile "${id}".`, err);
    }
  }
  return n;
}
