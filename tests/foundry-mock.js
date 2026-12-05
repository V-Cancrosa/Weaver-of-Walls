// Minimal stand-ins for the Foundry globals Weaver of Walls touches, enough for unit tests.
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";

/** A tiny Hooks with on/once/callAll, enough to test hook-driven code. */
function makeHooks() {
  const handlers = new Map();
  const add = (name, fn, once) => {
    if (!handlers.has(name)) handlers.set(name, []);
    handlers.get(name).push({ fn, once });
  };
  return {
    on: (name, fn) => add(name, fn, false),
    once: (name, fn) => add(name, fn, true),
    callAll(name, ...args) {
      const list = handlers.get(name) ?? [];
      handlers.set(name, list.filter(h => !h.once));
      for (const h of list) h.fn(...args);
      return true;
    }
  };
}

/**
 * Install the globals. `modules` maps a module id to { active, api }.
 */
export function installFoundryMock({ isGM = true, modules = {} } = {}) {
  globalThis.game = {
    user: { isGM },
    modules: new Map(Object.entries(modules))
  };
  globalThis.Hooks = makeHooks();
  globalThis.canvas = { scene: { grid: { distance: 5 } } };
}

export function readJSON(path) {
  return JSON.parse(readFileSync(new URL(path, import.meta.url), "utf8"));
}

/** The same ClipperLib Foundry ships, for geometry tests. */
export function loadClipper() {
  return createRequire(import.meta.url)("./vendor/clipper.cjs");
}
