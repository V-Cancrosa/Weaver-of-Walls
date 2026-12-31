import { LOG_PREFIX, MODULE_ID } from "../core/constants.js";
import { getConnectors, setCabin, TRANSIT_TYPE } from "./connector-store.js";
import { isMultiStop, stopsOf, transitPlan } from "./connectors.js";

/**
 * A token on stairs, a ladder or a trapdoor: the region's behaviour asks the active GM, the GM
 * holds the token for the connector's time (owners see a bar, the GM can stop it), then puts it
 * on the other level. Players cannot move a token while it is on its way.
 */

const SOCKET = `module.${MODULE_ID}`;
/** Write option of the GM's own transit updates (they pass the movement lock). */
export const TRANSIT_OPTION = "weaverTransit";
/** A transit flag older than this (ms past its end) is stale: the GM left mid-way. */
const STALE_MS = 10000;

const running = new Map();

/* ---------------- the region behaviour ---------------- */

let BehaviorClass = null;

/** Register Weaver's transit behaviour (V14). */
export function registerTransitBehavior() {
  const Base = foundry.data?.regionBehaviors?.RegionBehaviorType;
  if (!Base || !CONFIG.RegionBehavior) return null;
  const { StringField } = foundry.data.fields;
  BehaviorClass ??= class WeaverTransitBehavior extends Base {
    static defineSchema() {
      return { connector: new StringField({ required: true, blank: true, initial: "" }), end: new StringField({ required: true, blank: true, initial: "from" }) };
    }

    static events = {
      [CONST.REGION_EVENTS.TOKEN_MOVE_IN]: onTokenIn,
      [CONST.REGION_EVENTS.TOKEN_MOVE_OUT]: onTokenOut
    };
  };
  CONFIG.RegionBehavior.dataModels[TRANSIT_TYPE] = BehaviorClass;
  if (CONFIG.RegionBehavior.typeIcons) CONFIG.RegionBehavior.typeIcons[TRANSIT_TYPE] = "fa-solid fa-stairs";
  return BehaviorClass;
}

/** A token walked into one end of a connector (runs on the mover's client). A lift asks where to. */
export async function onTokenIn(event, { choose = chooseStop } = {}) {
  if (!event.user?.isSelf) return;
  const token = event.data?.token;
  const region = event.region;
  if (!token || !region || token.flags?.[MODULE_ID]?.arrived === region.id) return;
  // The token stops on the first step; the rest of its path is not walked.
  await token.stopMovement?.();
  const flag = region.flags?.[MODULE_ID]?.connector;
  const connector = flag && getConnectors(region.parent ?? token.parent).find(c => c.id === flag.id);
  let target;
  if (isMultiStop(connector)) {
    target = await choose(connector, flag.end, region.parent ?? token.parent);
    if (!target) return;
  }
  await requestTransit(token, region, target);
}

/**
 * The floors a lift can take the token to, for the mover to pick: the other stops, top first.
 * @returns {{id: string, name: string}[]}
 */
export function liftChoices(connector, here, scene) {
  return stopsOf(connector)
    .filter(id => id !== here)
    .reverse()
    .map(id => ({ id, name: scene?.levels?.get?.(id)?.name ?? id }));
}

/** Ask the mover which floor the lift goes to (null: they stay). */
async function chooseStop(connector, here, scene) {
  const Dialog = foundry.applications?.api?.DialogV2;
  const choices = liftChoices(connector, here, scene);
  if (!Dialog || !choices.length) return choices[0]?.id ?? null;
  try {
    const picked = await Dialog.wait({
      window: { title: game.i18n.localize("WOW.Transit.Kind.lift"), icon: "fa-solid fa-elevator" },
      content: `<p>${game.i18n.localize("WOW.Transit.LiftAsk")}</p>`,
      buttons: [
        ...choices.map((c, i) => ({ action: c.id, label: c.name, default: i === 0 })),
        { action: "stay", label: game.i18n.localize("WOW.Transit.Stay"), icon: "fa-solid fa-xmark" }
      ],
      rejectClose: false
    });
    return picked && picked !== "stay" ? picked : null;
  } catch {
    return null;
  }
}

/** Walking off the end it arrived on: the next step onto it goes back. */
export async function onTokenOut(event) {
  if (!event.user?.isSelf) return;
  const token = event.data?.token;
  if (token?.flags?.[MODULE_ID]?.arrived === event.region?.id) await token.unsetFlag(MODULE_ID, "arrived");
}

/* ---------------- request (any client) → run (active GM) ---------------- */

export async function requestTransit(token, region, target) {
  const gm = game.users.activeGM;
  if (!gm) {
    ui.notifications.warn(game.i18n.localize("WOW.Transit.NoGM"));
    return false;
  }
  const message = { type: "request", tokenUuid: token.uuid, regionUuid: region.uuid };
  if (target) message.target = target;
  if (gm.isSelf) await runTransit(message);
  else game.socket.emit(SOCKET, message);
  return true;
}

const owners = token => game.users.filter(u => !u.isGM && token.testUserPermission?.(u, "OWNER")).map(u => u.id);

/** The GM's side: hold the token, tell its owners, move it when the time is up. */
export async function runTransit({ tokenUuid, regionUuid, target }, { wait = ms => new Promise(r => setTimeout(r, ms)) } = {}) {
  if (!game.users.activeGM?.isSelf || running.has(tokenUuid)) return null;
  const token = await fromUuid(tokenUuid);
  const region = await fromUuid(regionUuid);
  const flag = region?.flags?.[MODULE_ID]?.connector;
  const scene = token?.parent;
  const connector = flag && scene && getConnectors(scene).find(c => c.id === flag.id);
  if (!connector) return null;
  const plan = transitPlan(connector, flag.end, token, scene.grid?.size ?? 100, target);
  const level = plan && scene.levels?.get(plan.level);
  if (!level) return null;
  const until = Date.now() + plan.seconds * 1000;
  const state = { cancelled: false };
  running.set(tokenUuid, state);
  try {
    await token.update({ [`flags.${MODULE_ID}.transit`]: { to: plan.level, until } }, { [TRANSIT_OPTION]: true });
    const progress = { type: "progress", tokenUuid, sceneId: scene.id, name: token.name, kind: connector.kind, up: plan.up, seconds: plan.seconds, until, users: owners(token) };
    game.socket?.emit(SOCKET, progress);
    showBar(progress, { gm: true });
    await wait(plan.seconds * 1000);
    if (state.cancelled) return null;
    const arrived = Array.from(scene.regions ?? []).find(r => {
      const f = r.flags?.[MODULE_ID]?.connector;
      return f?.id === connector.id && f.end === plan.arriveAt;
    });
    await token.update(
      {
        x: plan.x,
        y: plan.y,
        elevation: Number(level.elevation?.bottom) || 0,
        level: plan.level,
        [`flags.${MODULE_ID}.arrived`]: arrived?.id ?? null,
        [`flags.${MODULE_ID}.transit`]: null
      },
      { [TRANSIT_OPTION]: true, animate: false }
    );
    // The lift's cabin is now where it took the token.
    if (connector.kind === "lift") await setCabin(scene, connector.id, plan.level);
    const done = { type: "done", tokenUuid, sceneId: scene.id, level: plan.level, users: progress.users };
    game.socket?.emit(SOCKET, done);
    onMessage(done);
    return plan;
  } catch (err) {
    console.error(`${LOG_PREFIX} The token could not change level.`, err);
    hideBar(tokenUuid);
    return null;
  } finally {
    running.delete(tokenUuid);
  }
}

/** The GM stops a token on its way: it stays where it started. */
export async function cancelTransit(tokenUuid) {
  const state = running.get(tokenUuid);
  if (state) state.cancelled = true;
  running.delete(tokenUuid);
  const token = await fromUuid(tokenUuid);
  await token?.update({ [`flags.${MODULE_ID}.transit`]: null }, { [TRANSIT_OPTION]: true });
  const message = { type: "cancel", tokenUuid };
  game.socket?.emit(SOCKET, message);
  onMessage(message);
}

/* ---------------- the movement lock ---------------- */

/**
 * Should this token update be refused? A token on its way cannot be moved by players; the GM
 * and Weaver's own writes pass, and a stale lock (the GM left mid-way) lets go.
 */
export function isLocked(token, changes, options = {}, { isGM = false, now = Date.now() } = {}) {
  const transit = token.flags?.[MODULE_ID]?.transit;
  if (!transit || options[TRANSIT_OPTION] || isGM) return false;
  if (now > Number(transit.until) + STALE_MS) return false;
  return ["x", "y", "level", "elevation"].some(k => k in changes);
}

function onPreUpdateToken(token, changes, options) {
  if (!isLocked(token, changes, options, { isGM: game.user.isGM })) return;
  ui.notifications.info(game.i18n.localize("WOW.Transit.OnTheWay"));
  return false;
}

/* ---------------- messages and the bar ---------------- */

function onMessage(message) {
  if (message.type === "request") return runTransit(message);
  const mine = game.user.isGM || message.users?.includes(game.user.id);
  if (message.type === "progress" && mine && !game.user.isGM) showBar(message);
  if (message.type === "cancel") hideBar(message.tokenUuid);
  if (message.type === "done") {
    hideBar(message.tokenUuid);
    // The owner follows the token to its level.
    if (mine && !game.user.isGM && canvas.scene?.id === message.sceneId) canvas.scene.view({ level: message.level });
  }
}

export function transitText({ kind, up, name, seconds }, { gm = false } = {}) {
  const text = game.i18n.localize(`WOW.Transit.Going.${kind}.${up ? "up" : "down"}`);
  return `${gm ? `${name}: ` : ""}${text} ${seconds} s`;
}

function barRoot() {
  let root = document.getElementById("wow-transit");
  if (!root) {
    root = document.createElement("div");
    root.id = "wow-transit";
    document.body.append(root);
  }
  return root;
}

function showBar(message, { gm = false } = {}) {
  if (typeof document === "undefined") return;
  hideBar(message.tokenUuid);
  const item = document.createElement("div");
  item.className = "wow-transit-item";
  item.dataset.token = message.tokenUuid;
  const left = Math.max(0, message.until - Date.now());
  item.innerHTML = `<span></span><div class="wow-transit-track"><div class="wow-transit-fill"></div></div>`;
  item.querySelector("span").textContent = transitText(message, { gm });
  if (gm) {
    const stop = document.createElement("button");
    stop.type = "button";
    stop.textContent = game.i18n.localize("WOW.Transit.Stop");
    stop.addEventListener("click", () => cancelTransit(message.tokenUuid));
    item.append(stop);
  }
  barRoot().append(item);
  const fill = item.querySelector(".wow-transit-fill");
  fill.style.transition = `width ${left}ms linear`;
  requestAnimationFrame(() => (fill.style.width = "100%"));
}

function hideBar(tokenUuid) {
  if (typeof document === "undefined") return;
  document.querySelector(`#wow-transit [data-token="${CSS.escape(tokenUuid)}"]`)?.remove();
}

/** Hooks and socket (ready). */
export function registerTransit() {
  Hooks.on("preUpdateToken", onPreUpdateToken);
  game.socket?.on(SOCKET, onMessage);
}
