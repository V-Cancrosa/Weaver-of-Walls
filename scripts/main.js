import { LOG_PREFIX, MODULE_ID, MODULE_VERSION } from "./core/constants.js";
import { whenThresholdReady } from "./core/threshold-bridge.js";
import { maybeShowWelcome, openGuide } from "./ui/guide.js";
import { registerSettings } from "./core/settings.js";
import { getWeaverLayerClass } from "./canvas/weaver-layer.js";
import { addControls } from "./canvas/controls.js";
import { registerWallWatch } from "./rooms/wall-watch.js";
import { openRoomPanel } from "./ui/room-panel.js";

Hooks.once("init", () => {
  registerSettings();
  CONFIG.Canvas.layers.weaver = { layerClass: getWeaverLayerClass(), group: "interface" };
  Hooks.on("getSceneControlButtons", addControls);
  // Room outlines follow changes made elsewhere (another GM, undo, a hand-deleted wall).
  Hooks.on("updateScene", scene => {
    if (scene === canvas.scene && canvas.weaver?.active) canvas.weaver.refresh();
  });
  registerWallWatch();
  Hooks.on(`${MODULE_ID}.roomDoubleClick`, (scene, roomId) => openRoomPanel(scene, roomId));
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
