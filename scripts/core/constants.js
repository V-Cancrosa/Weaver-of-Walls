export const MODULE_ID = "weaver-of-walls";
export const MODULE_VERSION = "0.2.0";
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
