export const MODULE_ID = "weaver-of-walls";
export const MODULE_VERSION = "0.2.2";
export const LOG_PREFIX = "[WOW]";

/** The optional companion module that turns openings into barrier profiles. */
export const THRESHOLD_ID = "threshold";

/** Update option on every write Weaver makes, so its own hooks can skip it. */
export const SYNC_OPTION = "weaverSync";
/** How many room operations can be undone, per scene. */
export const UNDO_LIMIT = 20;
/** A room's wall settings unless set otherwise (CONST.WALL_*_TYPES.NORMAL = 20). */
export const DEFAULT_WALL = Object.freeze({ move: 20, sight: 20, light: 20, sound: 20, threshold: null });
/** The native wall fields a room's settings control. */
export const WALL_FIELDS = Object.freeze(["move", "sight", "light", "sound"]);

/** Wall-chain variants: native senses (CONST.WALL_SENSE_TYPES: 0 none, 10 limited, 20 normal). */
export const CHAIN_PRESETS = Object.freeze({
  wall: Object.freeze({ move: 20, sight: 20, light: 20, sound: 20 }),
  fence: Object.freeze({ move: 20, sight: 0, light: 0, sound: 0 }),
  low: Object.freeze({ move: 20, sight: 0, light: 0, sound: 10 })
});
/** Opening kinds and the widths offered for them (grid cells, or the whole wall stretch). */
export const OPENING_KINDS = Object.freeze(["door", "window", "bars", "passage"]);
export const OPENING_WIDTHS = Object.freeze([1, 2, 3, 4, "full"]);
