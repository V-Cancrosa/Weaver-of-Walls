import { MODULE_ID } from "./constants.js";
import { getGuideApp } from "../ui/guide.js";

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
  game.settings.register(MODULE_ID, "lastSeenVersion", {
    scope: "user",
    config: false,
    type: String,
    default: ""
  });
}
