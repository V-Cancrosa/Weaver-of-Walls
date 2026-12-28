import { MODULE_ID } from "./constants.js";
import { getGuideApp } from "../ui/guide.js";

const hasLevelsNow = () => (globalThis.game?.release?.generation ?? 0) >= 14;

export function registerSettings() {
  game.settings.registerMenu(MODULE_ID, "guide", {
    name: "WOW.Settings.Guide.Name",
    label: "WOW.Settings.Guide.Label",
    hint: "WOW.Settings.Guide.Hint",
    icon: "fa-solid fa-book-open",
    type: getGuideApp(),
    restricted: false
  });
  game.settings.register(MODULE_ID, "showWelcome", {
    name: "WOW.Settings.ShowWelcome.Name",
    hint: "WOW.Settings.ShowWelcome.Hint",
    scope: "user",
    config: true,
    type: Boolean,
    default: true
  });
  // Opening kind → Threshold profile id ({door, window, bars}); chosen in the opening palette.
  game.settings.register(MODULE_ID, "openingProfiles", {
    scope: "world",
    config: false,
    type: Object,
    default: {}
  });
  // The opening/chain palette's last choices, per user.
  game.settings.register(MODULE_ID, "palette", {
    scope: "client",
    config: false,
    type: Object,
    default: {}
  });
  // Storey height in metres for new floors (V14), unless a scene sets its own in the floor palette.
  game.settings.register(MODULE_ID, "floorHeight", {
    name: "WOW.Settings.FloorHeight.Name",
    hint: "WOW.Settings.FloorHeight.Hint",
    scope: "world",
    config: hasLevelsNow(),
    type: Number,
    default: 3
  });
  // Were the double doors of older versions repaired in this world?
  game.settings.register(MODULE_ID, "doubleDoorsHung", { scope: "world", config: false, type: Boolean, default: false });
  game.settings.register(MODULE_ID, "lastSeenVersion", {
    scope: "user",
    config: false,
    type: String,
    default: ""
  });
}

/** The opening kind → Threshold profile map (empty without the setting, e.g. in tests). */
export function getOpeningProfiles() {
  try {
    return { ...(game.settings.get(MODULE_ID, "openingProfiles") ?? {}) };
  } catch {
    return {};
  }
}

/** Words that name each opening kind in a profile id (EN/PL). */
const KIND_WORDS = { door: ["door", "drzwi", "gate", "brama", "furtk"], window: ["window", "okno", "okien"], bars: ["bars", "krat", "grate", "portcullis"] };

/** A first guess of the profile map from profile ids, for the kinds not chosen yet. */
export function guessOpeningProfiles(profileIds, current = {}) {
  const map = { ...current };
  for (const [kind, words] of Object.entries(KIND_WORDS)) {
    if (map[kind]) continue;
    const hit = profileIds.find(id => words.some(w => String(id).toLowerCase().includes(w)));
    if (hit) map[kind] = hit;
  }
  return map;
}
