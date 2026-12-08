import { OPENING_KINDS, OPENING_WIDTHS } from "../core/constants.js";
import { thresholdAPI } from "../core/threshold-bridge.js";
import { deleteOpening, findOpening, getRooms, updateOpening } from "../rooms/room-store.js";

/** One opening's settings: kind, width, leaves, Threshold profile; and removing it. */

const esc = value => String(value ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

export function renderOpeningPanelHTML({ opening, profiles, t }) {
  const options = (values, current, label) =>
    values.map(v => `<option value="${esc(v)}"${String(current) === String(v) ? " selected" : ""}>${esc(label(v))}</option>`).join("");
  const profile = profiles
    ? `<div class="form-group"><label>${esc(t("WOW.Palette.Profile"))}</label>
        <select name="threshold">
          <option value=""${opening.threshold ? "" : " selected"}>${esc(t("WOW.Opening.ProfileDefault"))}</option>
          <option value="none"${opening.threshold === "none" ? " selected" : ""}>${esc(t("WOW.RoomPanel.NoProfile"))}</option>
          ${options(profiles, opening.threshold, p => p)}
        </select></div>`
    : "";
  return `
    <div class="form-group"><label>${esc(t("WOW.Opening.KindLabel"))}</label>
      <select name="kind">${options(OPENING_KINDS, opening.kind, k => t(`WOW.Opening.Kind.${k}`))}</select></div>
    <div class="form-group"><label>${esc(t("WOW.Opening.Width"))}</label>
      <select name="width">${options(OPENING_WIDTHS, opening.width, w => (w === "full" ? t("WOW.Opening.Full") : String(w)))}</select></div>
    <div class="form-group"><label>${esc(t("WOW.Opening.Double"))}</label>
      <input type="checkbox" name="double"${opening.double ? " checked" : ""}></div>
    ${profile}
    <footer class="form-footer">
      <button type="button" data-wow-delete><i class="fa-solid fa-trash"></i> ${esc(t("WOW.Opening.Delete"))}</button>
      <button type="submit"><i class="fa-solid fa-check"></i> ${esc(t("WOW.RoomPanel.Save"))}</button>
    </footer>`;
}

/** Plain form values to opening changes. */
export function readOpeningPanelForm(data) {
  const changes = {
    kind: OPENING_KINDS.includes(data.kind) ? data.kind : "door",
    width: data.width === "full" ? "full" : Number(data.width) || 1,
    double: Boolean(data.double)
  };
  // Without Threshold the field isn't shown: keep the opening's profile as it is.
  if ("threshold" in data) changes.threshold = data.threshold ? String(data.threshold) : null;
  return changes;
}

let PanelClass = null;

function getPanelClass() {
  if (PanelClass) return PanelClass;
  const { ApplicationV2 } = foundry.applications.api;
  PanelClass = class WeaverOpeningPanel extends ApplicationV2 {
    static DEFAULT_OPTIONS = {
      tag: "form",
      classes: ["wow-room-panel"],
      window: { title: "WOW.Opening.Title", icon: "fa-solid fa-door-open" },
      position: { width: 340 },
      form: { closeOnSubmit: true, handler: WeaverOpeningPanel.#onSubmit }
    };

    async _renderHTML() {
      const found = findOpening(getRooms(this.options.scene), this.options.openingId);
      if (!found) return "";
      const api = thresholdAPI();
      const profiles = api?.profiles?.list ? [...api.profiles.list()] : null;
      return renderOpeningPanelHTML({ opening: found.opening, profiles, t: k => game.i18n.localize(k) });
    }

    _replaceHTML(result, content) {
      content.innerHTML = result;
      content.querySelector("[data-wow-delete]")?.addEventListener("click", async () => {
        const found = findOpening(getRooms(this.options.scene), this.options.openingId);
        if (found) await deleteOpening(this.options.scene, found.room.id, found.opening.id);
        canvas.weaver?.refresh();
        this.close();
      });
    }

    static async #onSubmit(event, form, formData) {
      const found = findOpening(getRooms(this.options.scene), this.options.openingId);
      if (!found) return;
      await updateOpening(this.options.scene, found.room.id, found.opening.id, readOpeningPanelForm(formData.object));
      canvas.weaver?.refresh();
    }
  };
  return PanelClass;
}

export function openOpeningPanel(scene, openingId) {
  const Panel = getPanelClass();
  return new Panel({ id: `wow-opening-${scene.id}-${openingId}`, scene, openingId }).render({ force: true });
}
