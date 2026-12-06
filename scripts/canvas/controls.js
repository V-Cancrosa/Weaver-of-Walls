import { undo } from "../rooms/undo.js";

/** The Weaver group in the scene controls (V13+ object form). GM only. */
export function addControls(controls) {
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
      if (active) canvas.weaver?.activate();
    },
    tools: {
      rect: tool("rect", 1, "fa-solid fa-vector-square"),
      polygon: tool("polygon", 2, "fa-solid fa-draw-polygon"),
      edit: tool("edit", 3, "fa-solid fa-arrow-pointer"),
      undo: tool("undo", 4, "fa-solid fa-rotate-left", {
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
