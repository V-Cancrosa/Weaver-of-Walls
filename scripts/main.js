import { LOG_PREFIX, MODULE_ID, MODULE_VERSION } from "./core/constants.js";
import { whenThresholdReady } from "./core/threshold-bridge.js";
import { maybeShowWelcome, openGuide } from "./ui/guide.js";
import { registerSettings } from "./core/settings.js";

Hooks.once("init", () => {
  registerSettings();
  console.info(`${LOG_PREFIX} Initializing Weaver of Walls ${MODULE_VERSION}.`);
});

Hooks.once("ready", () => {
  game.modules.get(MODULE_ID).api = Object.freeze({
    version: MODULE_VERSION,
    /** Open the welcome / guide window. */
    guide: () => openGuide()
  });
  whenThresholdReady(api => console.info(`${LOG_PREFIX} Threshold ${api.version ?? ""} detected: openings will use its barrier profiles.`));
  maybeShowWelcome();
  console.info(`${LOG_PREFIX} Ready. Public API available at game.modules.get('${MODULE_ID}').api`);
});
