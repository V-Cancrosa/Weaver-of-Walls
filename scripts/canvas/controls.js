import { undo } from "../rooms/undo.js";
import { closePalette, openPalette } from "../ui/palette.js";
import { hasLevels } from "../rooms/rebuild.js";
import { thresholdAPI } from "../core/threshold-bridge.js";

/** The Weaver group in the scene controls (V13+ object form). GM only. */
export function addControls(controls) {
  // The chain and opening tools show their palette while they are the active tool.
  const withPalette = name => (event, active) => (active ? openPalette(name) : closePalette());
  // The room tools only have something to show with Threshold: the walls' default profiles.
  const withWallPalette = name => (event, active) => (active && thresholdAPI()?.profiles?.list ? openPalette(name) : closePalette());
  const tool = (name, order, icon, extra = {}) => ({ name, order, title: `WOW.Controls.${name[0].toUpperCase()}${name.slice(1)}`, icon, ...extra });
  controls.weaver = {
    name: "weaver",
    order: (controls.walls?.order ?? 5) + 0.5,
    title: "WOW.Controls.Title",
    icon: "fa-solid fa-trowel-bricks",
    layer: "weaver",
    visible: Boolean(game.user.isGM),
    activeTool: "rect",
    // V13+ scene controls do not switch the canvas layer themselves: every core group
    // activates its own layer here. Without this the previous layer keeps the pointer.
    onChange: (event, active) => {
      if (!active) return closePalette();
      canvas.weaver?.activate();
      // Coming back to the group with the opening or chain tool still chosen: show its palette.
      const current = ui.controls?.tool?.name;
      if (["opening", "chain", "floor", "transit"].includes(current)) openPalette(current);
      else if (["rect", "polygon"].includes(current) && thresholdAPI()?.profiles?.list) openPalette(current);
    },
    tools: {
      rect: tool("rect", 1, "fa-solid fa-vector-square", { onChange: withWallPalette("rect") }),
      polygon: tool("polygon", 2, "fa-solid fa-draw-polygon", { onChange: withWallPalette("polygon") }),
      chain: tool("chain", 3, "fa-solid fa-wave-square", { onChange: withPalette("chain") }),
      opening: tool("opening", 4, "fa-solid fa-door-open", { onChange: withPalette("opening") }),
      edit: tool("edit", 5, "fa-solid fa-arrow-pointer"),
      // V14 scene levels only: new floors and taking over the rooms of the floor below.
      floor: tool("floor", 6, "fa-solid fa-layer-group", {
        visible: hasLevels(),
        onChange: (event, active) => {
          if (active) openPalette("floor");
          else closePalette();
          canvas.weaver?.refresh();
        }
      }),
      // V14: stairs, ladders and trapdoors to the level above.
      transit: tool("transit", 7, "fa-solid fa-stairs", {
        visible: hasLevels(),
        onChange: (event, active) => {
          if (active) openPalette("transit");
          else closePalette();
          canvas.weaver?.refresh();
        }
      }),
      undo: tool("undo", 8, "fa-solid fa-rotate-left", {
        button: true,
        onChange: async () => {
          const done = await undo(canvas.scene);
          if (done) canvas.weaver?.refresh();
          else ui.notifications.info(game.i18n.localize("WOW.Controls.NothingToUndo"));
        }
      })
    }
  };
}
