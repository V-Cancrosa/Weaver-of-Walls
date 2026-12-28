import { MODULE_ID, WALL_FIELDS } from "../core/constants.js";
import { thresholdAPI } from "../core/threshold-bridge.js";
import { getRooms, updateRoom } from "../rooms/room-store.js";
import { restoreRoomWalls } from "../rooms/wall-watch.js";
import { isChain } from "../rooms/layout.js";
import { applyLookDown } from "../levels/floor-ops.js";

/** The room panel: name, wall settings, Threshold profile, and taking back hand-edited walls. */

const esc = value => String(value ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

/** Choices per field: [value, label key]. Values are Foundry's CONST.WALL_*_TYPES. */
const CHOICES = {
  move: [[20, "Normal"], [0, "None"]],
  sight: [[20, "Normal"], [10, "Limited"], [30, "Proximity"], [40, "Distance"], [0, "None"]],
  light: [[20, "Normal"], [10, "Limited"], [30, "Proximity"], [40, "Distance"], [0, "None"]],
  sound: [[20, "Normal"], [10, "Limited"], [30, "Proximity"], [40, "Distance"], [0, "None"]]
};

/**
 * @param {object} args
 * @param {{max: number}|null} [args.storeys]  V14 rooms: how many storeys the room can span (null: not shown)
 */
export function renderRoomPanelHTML({ room, profiles, counts, t, storeys = null }) {
  const select = field => `
    <div class="form-group">
      <label>${esc(t(`WOW.RoomPanel.${field}`))}</label>
      <select name="${field}">${CHOICES[field]
        .map(([v, label]) => `<option value="${v}"${room.wall?.[field] === v ? " selected" : ""}>${esc(t(`WOW.RoomPanel.Sense.${label}`))}</option>`)
        .join("")}</select>
    </div>`;
  const profile = profiles
    ? `<div class="form-group">
        <label>${esc(t("WOW.RoomPanel.Profile"))}</label>
        <select name="threshold"><option value="">${esc(t("WOW.RoomPanel.DefaultProfile"))}</option><option value="none"${room.wall?.threshold === "none" ? " selected" : ""}>${esc(t("WOW.RoomPanel.NoProfile"))}</option>${profiles
          .map(p => `<option value="${esc(p)}"${room.wall?.threshold === p ? " selected" : ""}>${esc(p)}</option>`)
          .join("")}</select>
        <p class="hint">${esc(t("WOW.RoomPanel.ProfileHint"))}</p>
      </div>`
    : "";
  const taken = counts.detached + counts.suppressed;
  const restore = taken
    ? `<div class="wow-room-restore"><p>${esc(t("WOW.RoomPanel.Taken"))}: ${taken}</p>
        <button type="button" data-wow-restore><i class="fa-solid fa-rotate"></i> ${esc(t("WOW.RoomPanel.Restore"))}</button></div>`
    : "";
  return `
    <div class="form-group">
      <label>${esc(t("WOW.RoomPanel.Name"))}</label>
      <input type="text" name="name" value="${esc(room.name)}">
    </div>
    <fieldset><legend>${esc(t("WOW.RoomPanel.Walls"))}</legend>${WALL_FIELDS.map(select).join("")}${profile}</fieldset>
    ${storeys ? `<fieldset><legend>${esc(t("WOW.RoomPanel.Levels"))}</legend>
      <div class="form-group"><label>${esc(t("WOW.RoomPanel.Storeys"))}</label>
        <input type="number" name="storeys" min="1" max="${storeys.max}" step="1" value="${room.levels?.length || 1}"></div>
      <p class="hint">${esc(t("WOW.RoomPanel.StoreysHint"))}</p>
      <div class="form-group"><label><input type="checkbox" name="railing"${room.railing === false ? "" : " checked"}> ${esc(t("WOW.RoomPanel.Railing"))}</label></div>
      <p class="hint">${esc(t("WOW.RoomPanel.RailingHint"))}</p></fieldset>` : ""}
    ${restore}
    <footer class="form-footer"><button type="submit"><i class="fa-solid fa-check"></i> ${esc(t("WOW.RoomPanel.Save"))}</button></footer>`;
}

/** Plain form values to a room update. */
export function readRoomPanelForm(data) {
  const wall = Object.fromEntries(WALL_FIELDS.map(f => [f, Number(data[f])]));
  // Without Threshold the field isn't shown: keep the room's profile as it is.
  if ("threshold" in data) wall.threshold = data.threshold ? String(data.threshold) : null;
  const out = { name: String(data.name ?? "").trim(), wall };
  // The storeys fields are shown on V14 only; a form without them leaves both as they are.
  if ("storeys" in data) {
    out.storeys = Math.max(1, Math.round(Number(data.storeys) || 1));
    out.railing = Boolean(data.railing);
  }
  return out;
}

function wallCounts(scene, roomId) {
  const room = getRooms(scene).find(r => r.id === roomId);
  const detached = Array.from(scene.walls).filter(w => {
    const f = w.flags?.[MODULE_ID]?.wall;
    return f?.detached && f.rooms.includes(roomId);
  }).length;
  return { detached, suppressed: room?.suppressed.length ?? 0 };
}

let PanelClass = null;

function getPanelClass() {
  if (PanelClass) return PanelClass;
  const { ApplicationV2 } = foundry.applications.api;
  PanelClass = class WeaverRoomPanel extends ApplicationV2 {
    static DEFAULT_OPTIONS = {
      tag: "form",
      classes: ["wow-room-panel"],
      window: { title: "WOW.RoomPanel.Title", icon: "fa-solid fa-vector-square" },
      position: { width: 380 },
      form: { closeOnSubmit: true, handler: WeaverRoomPanel.#onSubmit }
    };

    get title() {
      return `${game.i18n.localize("WOW.RoomPanel.Title")}: ${this.#room()?.name ?? ""}`;
    }

    #room() {
      return getRooms(this.options.scene).find(r => r.id === this.options.roomId);
    }

    async _renderHTML() {
      const room = this.#room();
      if (!room) return "";
      const api = thresholdAPI();
      const profiles = api?.profiles?.list ? [...api.profiles.list()] : null;
      const scene = this.options.scene;
      const levels = Array.from(scene.levels ?? []);
      const storeys = levels.length && room.levels?.length && !isChain(room) ? { max: levels.length } : null;
      return renderRoomPanelHTML({ room, profiles, counts: wallCounts(scene, room.id), t: k => game.i18n.localize(k), storeys });
    }

    _replaceHTML(result, content) {
      content.innerHTML = result;
      content.querySelector("[data-wow-restore]")?.addEventListener("click", async () => {
        await restoreRoomWalls(this.options.scene, this.options.roomId);
        canvas.weaver?.refresh();
        this.render();
      });
    }

    static async #onSubmit(event, form, formData) {
      const { name, wall, storeys, railing } = readRoomPanelForm(formData.object);
      const scene = this.options.scene;
      await updateRoom(scene, this.options.roomId, { name: name || undefined, wall, storeys, railing });
      if (storeys > 1) await applyLookDown(scene, getRooms(scene));
      canvas.weaver?.refresh();
    }
  };
  return PanelClass;
}

export function openRoomPanel(scene, roomId) {
  const Panel = getPanelClass();
  return new Panel({ id: `wow-room-${scene.id}-${roomId}`, scene, roomId }).render({ force: true });
}
