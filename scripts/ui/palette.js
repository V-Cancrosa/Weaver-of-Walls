import { CHAIN_PRESETS, MODULE_ID, OPENING_KINDS, OPENING_WIDTHS } from "../core/constants.js";
import { thresholdAPI } from "../core/threshold-bridge.js";
import { getOpeningProfiles } from "../core/settings.js";

/**
 * The small palette next to the scene controls for the opening and chain tools: what kind of
 * opening, how wide, one or two leaves, which Threshold profile each kind gets; which chain
 * variant. The choice is remembered per user.
 */

export const DEFAULT_PALETTE = Object.freeze({ kind: "door", width: 1, double: false, preset: "wall" });
let memory = { ...DEFAULT_PALETTE };

const esc = value => String(value ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

export function getPalette() {
  try {
    return { ...DEFAULT_PALETTE, ...(game.settings.get(MODULE_ID, "palette") ?? {}) };
  } catch {
    return { ...memory };
  }
}

export async function setPalette(changes) {
  memory = { ...getPalette(), ...changes };
  try {
    await game.settings.set(MODULE_ID, "palette", memory);
  } catch {
    /* settings not registered (tests) */
  }
  return memory;
}

const KIND_ICONS = { door: "fa-door-closed", window: "fa-border-all", bars: "fa-bars", passage: "fa-person-walking-arrow-right" };
const PRESET_ICONS = { wall: "fa-square-full", fence: "fa-grip-lines-vertical", low: "fa-grip-lines" };

/** @param {{tool: "opening"|"chain", state: object, profiles: string[]|null, profileMap: object, t: Function}} args */
export function renderPaletteHTML({ tool, state, profiles, profileMap, t }) {
  const button = (name, value, active, icon, label) =>
    `<button type="button" class="wow-pick${active ? " active" : ""}" data-pick="${name}" data-value="${esc(value)}" title="${esc(label)}">` +
    `${icon ? `<i class="fa-solid ${icon}"></i>` : ""}<span>${esc(label)}</span></button>`;
  if (tool === "chain") {
    return `<div class="wow-row">${Object.keys(CHAIN_PRESETS)
      .map(p => button("preset", p, state.preset === p, PRESET_ICONS[p], t(`WOW.Palette.Preset.${p}`)))
      .join("")}</div><p class="hint">${esc(t("WOW.Palette.ChainHint"))}</p>`;
  }
  const kinds = OPENING_KINDS.map(k => button("kind", k, state.kind === k, KIND_ICONS[k], t(`WOW.Opening.Kind.${k}`))).join("");
  const widths = OPENING_WIDTHS.map(w =>
    button("width", w, String(state.width) === String(w), null, w === "full" ? t("WOW.Opening.Full") : String(w))
  ).join("");
  const double =
    state.kind === "door" && state.width !== 1
      ? `<label class="wow-check"><input type="checkbox" name="double"${state.double ? " checked" : ""}> ${esc(t("WOW.Opening.Double"))}</label>`
      : "";
  const profile =
    profiles && state.kind !== "passage"
      ? `<label class="wow-profile">${esc(t("WOW.Palette.Profile"))}
          <select name="profile"><option value="">${esc(t("WOW.RoomPanel.NoProfile"))}</option>${profiles
            .map(p => `<option value="${esc(p)}"${profileMap[state.kind] === p ? " selected" : ""}>${esc(p)}</option>`)
            .join("")}</select></label>`
      : "";
  return `<div class="wow-row">${kinds}</div>
    <div class="wow-row"><span class="wow-label">${esc(t("WOW.Opening.Width"))}</span>${widths}</div>
    ${double}${profile}<p class="hint">${esc(t("WOW.Palette.OpeningHint"))}</p>`;
}

/** A palette button's value in the palette's terms (widths are numbers unless "full"). */
export function readPick(name, value) {
  if (name === "width") return { width: value === "full" ? "full" : Number(value) };
  return { [name]: value };
}

let PaletteClass = null;
let current = null;

function getPaletteClass() {
  if (PaletteClass) return PaletteClass;
  const { ApplicationV2 } = foundry.applications.api;
  PaletteClass = class WeaverPalette extends ApplicationV2 {
    static DEFAULT_OPTIONS = {
      id: "wow-palette",
      classes: ["wow-palette"],
      window: { title: "WOW.Palette.Title", icon: "fa-solid fa-trowel-bricks", minimizable: false },
      position: { width: 300, top: 80, left: 120 }
    };

    async _renderHTML() {
      const api = thresholdAPI();
      const profiles = api?.profiles?.list ? [...api.profiles.list()] : null;
      return renderPaletteHTML({ tool: this.options.tool, state: getPalette(), profiles, profileMap: getOpeningProfiles(), t: k => game.i18n.localize(k) });
    }

    _replaceHTML(result, content) {
      content.innerHTML = result;
      for (const el of content.querySelectorAll("[data-pick]")) {
        el.addEventListener("click", async () => {
          await setPalette(readPick(el.dataset.pick, el.dataset.value));
          this.render();
        });
      }
      content.querySelector("[name=double]")?.addEventListener("change", async ev => {
        await setPalette({ double: ev.target.checked });
      });
      content.querySelector("[name=profile]")?.addEventListener("change", async ev => {
        const map = { ...getOpeningProfiles(), [getPalette().kind]: ev.target.value || null };
        await game.settings.set(MODULE_ID, "openingProfiles", map);
      });
    }
  };
  return PaletteClass;
}

/** Show the palette for the opening or chain tool (one palette at a time). */
export function openPalette(tool) {
  const Palette = getPaletteClass();
  if (current?.options.tool === tool && current.rendered) return current;
  current?.close();
  current = new Palette({ tool });
  current.render({ force: true });
  return current;
}

export function closePalette() {
  current?.close();
  current = null;
}
