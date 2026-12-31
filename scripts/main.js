import { LOG_PREFIX, MODULE_ID, MODULE_VERSION } from "./core/constants.js";
import { whenThresholdReady } from "./core/threshold-bridge.js";
import { maybeShowWelcome, openGuide } from "./ui/guide.js";
import { registerSettings } from "./core/settings.js";
import { getWeaverLayerClass } from "./canvas/weaver-layer.js";
import { addControls } from "./canvas/controls.js";
import { registerWallWatch } from "./rooms/wall-watch.js";
import { repairDoubleDoors } from "./rooms/leaves.js";
import { openRoomPanel } from "./ui/room-panel.js";
import { pruneDeletedLevels } from "./rooms/room-store.js";
import { registerTransit, registerTransitBehavior } from "./levels/transit.js";
import { ensureTiles, pruneConnectors } from "./levels/connector-store.js";
import { hasLevels } from "./rooms/rebuild.js";
import { openOpeningPanel } from "./ui/opening-panel.js";
import { getOpeningProfiles, guessOpeningProfiles } from "./core/settings.js";
import { registerWallProfiles } from "./core/wall-profiles.js";

// Threshold asks for extra profiles while it starts; listen from the moment the module loads.
Hooks.on("threshold.registerProfiles", registerWallProfiles);

Hooks.once("init", () => {
  registerSettings();
  CONFIG.Canvas.layers.weaver = { layerClass: getWeaverLayerClass(), group: "interface" };
  Hooks.on("getSceneControlButtons", addControls);
  // Room outlines follow changes made elsewhere (another GM, undo, a hand-deleted wall).
  Hooks.on("updateScene", scene => {
    if (scene === canvas.scene && canvas.weaver?.active) canvas.weaver.refresh();
  });
  registerWallWatch();
  // V14: stairs, ladders and trapdoors are regions with Weaver's transit behaviour.
  if (hasLevels()) registerTransitBehavior();
  // A level deleted in Foundry takes its rooms along (one undo step), on the deleting GM's client.
  Hooks.on("deleteLevel", async (level, options, userId) => {
    if (userId !== game.user.id || !game.user.isGM || !level.parent) return;
    const removed = await pruneDeletedLevels(level.parent);
    if (removed.length) ui.notifications.info(game.i18n.format("WOW.Floor.RoomsRemoved", { n: removed.length }));
    const gone = await pruneConnectors(level.parent);
    if (gone) ui.notifications.info(game.i18n.format("WOW.Transit.Removed", { n: gone }));
  });
  // Another level viewed: the outlines (and the floor palette) follow.
  Hooks.on("canvasReady", () => {
    if (canvas.weaver?.active) canvas.weaver.refresh();
    if (game.user.isGM && game.users?.activeGM?.isSelf && hasLevels()) ensureTiles(canvas.scene);
  });
  Hooks.on(`${MODULE_ID}.roomDoubleClick`, (scene, roomId) => openRoomPanel(scene, roomId));
  Hooks.on(`${MODULE_ID}.openingDoubleClick`, (scene, openingId) => openOpeningPanel(scene, openingId));
  console.info(`${LOG_PREFIX} Initializing Weaver of Walls ${MODULE_VERSION}.`);
});

Hooks.once("ready", () => {
  game.modules.get(MODULE_ID).api = Object.freeze({
    version: MODULE_VERSION,
    /** Open the welcome / guide window. */
    guide: () => openGuide()
  });
  whenThresholdReady(async api => {
    console.info(`${LOG_PREFIX} Threshold ${api.version ?? ""} detected: openings will use its barrier profiles.`);
    // First guess of which profile each opening kind gets, by profile names; the GM changes it in the palette.
    await repairDoubleDoors();
    // Threshold started before Weaver listened: add Weaver's wall profiles through its registry now.
    if (api.profiles?.list && ![...api.profiles.list()].includes("weaver-stone-wall")) registerWallProfiles(api.profiles);
    if (!game.user.isGM || !api.profiles?.list) return;
    const current = getOpeningProfiles();
    const guess = guessOpeningProfiles([...api.profiles.list()], current);
    if (JSON.stringify(guess) !== JSON.stringify(current)) await game.settings.set(MODULE_ID, "openingProfiles", guess);
  });
  if (hasLevels()) registerTransit();
  maybeShowWelcome();
  console.info(`${LOG_PREFIX} Ready. Public API available at game.modules.get('${MODULE_ID}').api`);
});
