import { CHAIN_PRESETS, MODULE_ID, OPENING_KINDS, OPENING_WIDTHS } from "../core/constants.js";
import { thresholdAPI } from "../core/threshold-bridge.js";
import { getOpeningProfiles } from "../core/settings.js";
import { FLOOR_PRESETS, storeyLevels, toSceneUnits, unitSystem as unitSystemOf } from "../levels/floors.js";
import { createFloor, floorHeight, nextFloorName, setFloorHeight } from "../levels/floor-ops.js";
import { enqueue } from "../rooms/queue.js";
import { rebuild } from "../rooms/rebuild.js";
import { CONNECTOR_KINDS, CONNECTOR_MATERIALS, MULTI_STOP, TRANSIT_SECONDS } from "../levels/connectors.js";
import { deleteConnector, getConnectors, updateConnector } from "../levels/connector-store.js";

/**
 * The small palette next to the scene controls for the opening and chain tools: what kind of
 * opening, how wide, one or two leaves, which Threshold profile each kind gets; which chain
 * variant. The choice is remembered per user.
 */

export const DEFAULT_PALETTE = Object.freeze({ kind: "door", width: 1, double: false, preset: "wall", transitKind: "stairs", transitSeconds: null, transitTexture: "", transitStops: 2, transitMaterial: {} });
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

/**
 * The floor tool's palette: storey height, the new floor's name and background, floor above or
 * cellar below, and the lower level's rooms to take over.
 * @param {{height: number, units: string, system: "m"|"ft"|null, from: string|null, count: number, name: string}} floor
 */
export function renderFloorHTML(floor, t) {
  const presets = floor.system
    ? FLOOR_PRESETS.map(
        m => `<button type="button" class="wow-pick${m === floor.height ? " active" : ""}" data-floor-height="${m}"><span>${String(m).replace(".", ",")} m</span></button>`
      ).join("")
    : "";
  const unit = floor.system === "ft" ? `m ≈ ${toSceneUnits(floor.height, "ft")} ft` : floor.system === "m" ? "m" : esc(floor.units || t("WOW.Floor.SceneUnits"));
  const suggestion = floor.from
    ? `<p class="hint">${esc(t("WOW.Floor.From").replace("{level}", floor.from).replace("{n}", floor.count))}</p>
       <button type="button" data-action="acceptAll"${floor.count ? "" : " disabled"}><i class="fa-solid fa-clone"></i> ${esc(t("WOW.Floor.AcceptAll"))}</button>`
    : "";
  return `<div class="wow-row"><span class="wow-label">${esc(t("WOW.Floor.Height"))}</span>${presets}</div>
    <div class="wow-row"><input type="number" name="floorHeight" min="0.5" step="0.05" value="${esc(floor.height)}"> <span>${unit}</span></div>
    <label class="wow-field">${esc(t("WOW.Floor.Name"))} <input type="text" name="floorName" placeholder="${esc(floor.name)}" value="${esc(floor.draft?.name ?? "")}"></label>
    <label class="wow-field">${esc(t("WOW.Floor.Background"))}
      <span class="wow-row"><input type="text" name="floorBg" value="${esc(floor.draft?.background ?? "")}"><button type="button" data-action="pickBg" title="${esc(t("WOW.Floor.Background"))}"><i class="fa-solid fa-file-image"></i></button></span></label>
    <div class="wow-row">
      <button type="button" data-action="floorUp"><i class="fa-solid fa-arrow-up"></i> ${esc(t("WOW.Floor.Up"))}</button>
      <button type="button" data-action="floorDown"><i class="fa-solid fa-arrow-down"></i> ${esc(t("WOW.Floor.Down"))}</button>
    </div>
    ${suggestion}<p class="hint">${esc(t("WOW.Palette.FloorHint"))}</p>`;
}

const TRANSIT_ICONS = { stairs: "fa-stairs", ladder: "fa-grip-lines-vertical", trapdoor: "fa-square-caret-down", lift: "fa-elevator", shaft: "fa-arrows-up-down" };
const MATERIAL_ICONS = { wood: "fa-tree", stone: "fa-cubes-stacked", metal: "fa-gears" };

/**
 * The transit tool's palette: the kind and time of the next stairs, ladder or trapdoor, or of the
 * selected one (then it edits that one and can delete it).
 * @param {{kind: string, seconds: number, selected: boolean, hasAbove: boolean}} state
 */
export function renderTransitHTML(state, t) {
  const kinds = CONNECTOR_KINDS.map(
    k => `<button type="button" class="wow-pick${k === state.kind ? " active" : ""}" data-transit-kind="${k}" title="${esc(t(`WOW.Transit.Kind.${k}`))}"><i class="fa-solid ${TRANSIT_ICONS[k]}"></i><span>${esc(t(`WOW.Transit.Kind.${k}`))}</span></button>`
  ).join("");
  const head = state.selected ? `<p class="wow-label">${esc(t("WOW.Transit.Selected"))}</p>` : "";
  const remove = state.selected ? `<button type="button" data-action="deleteConnector"><i class="fa-solid fa-trash"></i> ${esc(t("WOW.Transit.Delete"))}</button>` : "";
  const materials = (CONNECTOR_MATERIALS[state.kind] ?? [])
    .map(m => `<button type="button" class="wow-pick${m === state.material ? " active" : ""}" data-transit-material="${m}" title="${esc(t(`WOW.Transit.Material.${m}`))}"><i class="fa-solid ${MATERIAL_ICONS[m]}"></i><span>${esc(t(`WOW.Transit.Material.${m}`))}</span></button>`)
    .join("");
  const stops = MULTI_STOP.includes(state.kind)
    ? `<label class="wow-field">${esc(t("WOW.Transit.Stops"))} <input type="number" name="transitStops" min="2" max="${esc(state.maxStops)}" step="1" value="${esc(state.stops)}"></label><p class="hint">${esc(t(state.kind === "shaft" ? "WOW.Transit.ShaftHint" : "WOW.Transit.LiftHint"))}</p>`
    : "";
  const warn = state.hasAbove ? "" : `<p class="hint">${esc(t("WOW.Transit.NoLevelAbove"))}</p>`;
  return `${head}<div class="wow-row">${kinds}</div><div class="wow-row">${materials}</div>
    <label class="wow-field">${esc(t("WOW.Transit.Seconds"))} <input type="number" name="transitSeconds" min="0" max="60" step="0.5" value="${esc(state.seconds)}"></label>
    <label class="wow-field">${esc(t("WOW.Transit.Texture"))}
      <span class="wow-row"><input type="text" name="transitTexture" placeholder="${esc(t("WOW.Transit.TextureDefault"))}" value="${esc(state.texture ?? "")}"><button type="button" data-action="pickTexture" title="${esc(t("WOW.Transit.Texture"))}"><i class="fa-solid fa-file-image"></i></button></span></label>
    ${stops}${remove}${warn}<p class="hint">${esc(t("WOW.Palette.TransitHint"))}</p>`;
}

/**
 * Turning a selected transit into another kind: a lift keeps (or gets) stops from its bottom up,
 * the others go back to the two levels it joins.
 */
function kindChange(c, kind, scene) {
  const changes = { kind, seconds: TRANSIT_SECONDS[kind] };
  if (!c) return changes;
  if (MULTI_STOP.includes(kind)) changes.stops = c.stops?.length ? c.stops : [c.from, c.to];
  else if (c.stops?.length) Object.assign(changes, { stops: null, to: c.stops[1] ?? c.to });
  void scene;
  return changes;
}

/** What the transit palette shows: the selected connector, else the next one. */
function transitState(scene) {
  const id = canvas.weaver?.selectedConnector;
  const sel = id ? getConnectors(scene).find(c => c.id === id) : null;
  const p = getPalette();
  const kind = sel?.kind ?? p.transitKind;
  const levels = Array.from(scene?.levels ?? [], l => ({ id: l.id, elevation: l.elevation }));
  const up = [...levels].sort((a, b) => (Number(a.elevation?.bottom) || 0) - (Number(b.elevation?.bottom) || 0));
  const i = up.findIndex(l => l.id === canvas.level?.id);
  // A lift's stops count from its bottom level (or the viewed one for the next lift) up.
  const base = sel ? up.findIndex(l => l.id === sel.from) : i;
  const maxStops = Math.max(2, base >= 0 ? up.length - base : 2);
  const stops = MULTI_STOP.includes(sel?.kind) ? (sel.stops?.length ?? 2) : Math.min(p.transitStops ?? 2, maxStops);
  const material = sel ? (CONNECTOR_MATERIALS[kind]?.includes(sel.material) ? sel.material : CONNECTOR_MATERIALS[kind]?.[0]) : (CONNECTOR_MATERIALS[kind]?.includes(p.transitMaterial?.[kind]) ? p.transitMaterial[kind] : CONNECTOR_MATERIALS[kind]?.[0]);
  return { kind, material, seconds: sel?.seconds ?? p.transitSeconds ?? TRANSIT_SECONDS[kind], texture: sel ? (sel.texture ?? "") : p.transitTexture, stops, maxStops, selected: Boolean(sel), selectedId: sel?.id ?? null, hasAbove: Boolean(sel) || (i >= 0 && i < up.length - 1) };
}

/** What the GM typed for the next floor, kept while the palette re-draws. */
const floorDraft = { name: "", background: "" };

/** What the floor palette shows for the scene. */
function floorState(scene) {
  const suggestion = canvas.weaver?.floorSuggestion?.() ?? { from: null, rooms: [] };
  const units = scene.grid?.units ?? "";
  return {
    height: floorHeight(scene),
    units,
    system: unitSystemOf(units),
    from: suggestion.from?.name ?? null,
    count: suggestion.rooms.length,
    name: nextFloorName(scene, "up"),
    draft: floorDraft
  };
}

/** @param {{tool: "opening"|"chain", state: object, profiles: string[]|null, profileMap: object, t: Function}} args */
export function renderPaletteHTML({ tool, state, profiles, profileMap, t }) {
  const button = (name, value, active, icon, label) =>
    `<button type="button" class="wow-pick${active ? " active" : ""}" data-pick="${name}" data-value="${esc(value)}" title="${esc(label)}">` +
    `${icon ? `<i class="fa-solid ${icon}"></i>` : ""}<span>${esc(label)}</span></button>`;
  // The world's Threshold profile for full walls and for fences and railings (rooms and chains).
  const wallSelect = key =>
    `<label class="wow-profile">${esc(t(`WOW.Palette.WallProfile.${key}`))}
      <select name="wallProfile" data-key="${key}"><option value="">${esc(t("WOW.RoomPanel.NoProfile"))}</option>${(profiles ?? [])
        .map(p => `<option value="${esc(p)}"${profileMap?.[key] === p ? " selected" : ""}>${esc(p)}</option>`)
        .join("")}</select></label>`;
  const walls = profiles ? wallSelect("wall") + wallSelect("fence") : "";
  if (tool === "rect" || tool === "polygon") return `${walls}<p class="hint">${esc(t("WOW.Palette.WallProfileHint"))}</p>`;
  if (tool === "chain") {
    return `<div class="wow-row">${Object.keys(CHAIN_PRESETS)
      .map(p => button("preset", p, state.preset === p, PRESET_ICONS[p], t(`WOW.Palette.Preset.${p}`)))
      .join("")}</div>${walls}<p class="hint">${esc(t("WOW.Palette.ChainHint"))}</p>`;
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
      if (this.options.tool === "floor") return renderFloorHTML(floorState(canvas.scene), k => game.i18n.localize(k));
      if (this.options.tool === "transit") return renderTransitHTML(transitState(canvas.scene), k => game.i18n.localize(k));
      const api = thresholdAPI();
      const profiles = api?.profiles?.list ? [...api.profiles.list()] : null;
      return renderPaletteHTML({ tool: this.options.tool, state: getPalette(), profiles, profileMap: getOpeningProfiles(), t: k => game.i18n.localize(k) });
    }

    _replaceHTML(result, content) {
      content.innerHTML = result;
      if (this.options.tool === "floor") return this.#wireFloor(content);
      if (this.options.tool === "transit") return this.#wireTransit(content);
      for (const el of content.querySelectorAll("[data-pick]")) {
        el.addEventListener("click", async () => {
          await setPalette(readPick(el.dataset.pick, el.dataset.value));
          this.render();
        });
      }
      content.querySelector("[name=double]")?.addEventListener("change", async ev => {
        await setPalette({ double: ev.target.checked });
      });
      for (const el of content.querySelectorAll("[name=wallProfile]")) {
        el.addEventListener("change", async ev => {
          const map = { ...getOpeningProfiles(), [el.dataset.key]: ev.target.value || null };
          await game.settings.set(MODULE_ID, "openingProfiles", map);
          // Walls of every room that has no profile of its own follow the new default.
          if (canvas.scene) await enqueue(canvas.scene, () => rebuild(canvas.scene));
        });
      }
      content.querySelector("[name=profile]")?.addEventListener("change", async ev => {
        const map = { ...getOpeningProfiles(), [getPalette().kind]: ev.target.value || null };
        await game.settings.set(MODULE_ID, "openingProfiles", map);
      });
    }

    #wireTransit(content) {
      const scene = canvas.scene;
      const state = transitState(scene);
      const after = () => {
        canvas.weaver?.refresh();
        this.render();
      };
      for (const el of content.querySelectorAll("[data-transit-kind]")) {
        el.addEventListener("click", async () => {
          const kind = el.dataset.transitKind;
          if (state.selectedId) await updateConnector(scene, state.selectedId, kindChange(getConnectors(scene).find(c => c.id === state.selectedId), kind, scene));
          else await setPalette({ transitKind: kind, transitSeconds: null });
          after();
        });
      }
      content.querySelector("[name=transitSeconds]")?.addEventListener("change", async ev => {
        const v = Number(ev.target.value);
        if (!(v >= 0)) return;
        if (state.selectedId) await updateConnector(scene, state.selectedId, { seconds: v });
        else await setPalette({ transitSeconds: v });
        after();
      });
      for (const el of content.querySelectorAll("[data-transit-material]")) {
        el.addEventListener("click", async () => {
          const material = el.dataset.transitMaterial;
          if (state.selectedId) await updateConnector(scene, state.selectedId, { material });
          else await setPalette({ transitMaterial: { ...(getPalette().transitMaterial ?? {}), [state.kind]: material } });
          after();
        });
      }
      content.querySelector("[name=transitStops]")?.addEventListener("change", async ev => {
        const n = Math.round(Number(ev.target.value));
        if (!(n >= 2)) return;
        if (state.selectedId) {
          const sel = getConnectors(scene).find(c => c.id === state.selectedId);
          const levels = Array.from(scene.levels ?? [], l => ({ id: l.id, elevation: l.elevation }));
          const stops = sel && storeyLevels(levels, sel.from, n);
          if (!stops) return ui.notifications.warn(game.i18n.format("WOW.RoomPanel.NoLevelsAbove", { n }));
          await updateConnector(scene, state.selectedId, { stops, to: stops.at(-1) });
        } else await setPalette({ transitStops: n });
        after();
      });
      const setTexture = async path => {
        const texture = String(path ?? "").trim() || null;
        if (state.selectedId) await updateConnector(scene, state.selectedId, { texture });
        else await setPalette({ transitTexture: texture ?? "" });
        after();
      };
      content.querySelector("[name=transitTexture]")?.addEventListener("change", ev => setTexture(ev.target.value));
      content.querySelector("[data-action=pickTexture]")?.addEventListener("click", () => {
        const Picker = foundry.applications?.apps?.FilePicker?.implementation ?? globalThis.FilePicker;
        new Picker({ type: "image", current: content.querySelector("[name=transitTexture]").value, callback: setTexture }).render(true);
      });
      content.querySelector("[data-action=deleteConnector]")?.addEventListener("click", async () => {
        if (canvas.weaver) canvas.weaver.selectedConnector = null;
        await deleteConnector(scene, state.selectedId);
        after();
      });
    }

    #wireFloor(content) {
      const scene = canvas.scene;
      const value = name => content.querySelector(`[name=${name}]`)?.value?.trim() ?? "";
      for (const el of content.querySelectorAll("[data-floor-height]")) {
        el.addEventListener("click", async () => {
          await setFloorHeight(scene, Number(el.dataset.floorHeight));
          this.render();
        });
      }
      content.querySelector("[name=floorHeight]")?.addEventListener("change", async ev => {
        const v = Number(ev.target.value);
        if (v > 0) await setFloorHeight(scene, v);
        this.render();
      });
      content.querySelector("[name=floorName]")?.addEventListener("input", ev => (floorDraft.name = ev.target.value));
      content.querySelector("[name=floorBg]")?.addEventListener("input", ev => (floorDraft.background = ev.target.value));
      content.querySelector("[data-action=pickBg]")?.addEventListener("click", () => {
        const Picker = foundry.applications.apps?.FilePicker?.implementation ?? globalThis.FilePicker;
        new Picker({ type: "image", current: value("floorBg"), callback: path => (content.querySelector("[name=floorBg]").value = floorDraft.background = path) }).render(true);
      });
      const make = dir => async () => {
        const level = await createFloor(scene, { name: value("floorName") || nextFloorName(scene, dir), dir, background: value("floorBg") });
        if (level) Object.assign(floorDraft, { name: "", background: "" });
        this.render();
      };
      content.querySelector("[data-action=floorUp]")?.addEventListener("click", make("up"));
      content.querySelector("[data-action=floorDown]")?.addEventListener("click", make("down"));
      content.querySelector("[data-action=acceptAll]")?.addEventListener("click", async () => {
        await canvas.weaver?.acceptSuggestions?.();
        this.render();
      });
    }
  };
  return PaletteClass;
}

/** Re-draw the palette if it shows the given tool (the floor palette follows the viewed level). */
export function refreshPalette(tool) {
  if (current?.rendered && current.options.tool === tool) current.render();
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
