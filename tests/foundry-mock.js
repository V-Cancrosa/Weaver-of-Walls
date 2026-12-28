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
    user: { id: "u1", isGM },
    modules: new Map(Object.entries(modules))
  };
  globalThis.Hooks = makeHooks();
  globalThis.canvas = { scene: { grid: { distance: 5 } } };
  globalThis.game.release = { generation: 14 };
  globalThis.game.i18n = { localize: k => k, format: (k, data) => `${k} ${JSON.stringify(data)}` };
  let ids = 0;
  globalThis.foundry = { utils: { randomID: () => `id${++ids}` } };
  const notes = [];
  globalThis.ui = { notifications: { notes, warn: m => notes.push(["warn", m]), info: m => notes.push(["info", m]) } };
}

/** A Foundry Collection: a Map that iterates its values. */
export class MockCollection extends Map {
  [Symbol.iterator]() { return this.values(); }
}

/** Set a value at a dotted path, creating objects on the way. */
function setPath(object, path, value) {
  const parts = path.split(".");
  const last = parts.pop();
  let target = object;
  for (const part of parts) target = target[part] ??= {};
  target[last] = value;
}

let wallIds = 0;
/** A wall document: plain data plus toObject(). */
export class MockWall {
  constructor(data) {
    const { _id, ...rest } = structuredClone(data);
    Object.assign(this, rest);
    this.id ??= _id ?? `wall${++wallIds}`;
    this.flags ??= {};
  }
  get document() { return this; }
  async update(changes, options = {}) {
    this.parent?.calls.push({ op: "wallUpdate", options });
    for (const [k, v] of Object.entries(changes)) setPath(this, k, structuredClone(v));
    return this;
  }
  toObject() {
    const { id, parent, ...rest } = { ...this };
    void parent;
    return { _id: id, ...structuredClone(rest) };
  }
}

/** A scene with flags and an embedded Wall collection; records the options of each write. */
export class MockScene {
  constructor({ id = "scene1", flags = {}, walls = [], latency = 0 } = {}) {
    this.id = id;
    this.latency = latency;
    this.flags = structuredClone(flags);
    this.walls = new MockCollection(walls.map(w => new MockWall(w)).map(w => [w.id, w]));
    for (const w of this.walls.values()) w.parent = this;
    this.regions = new MockCollection();
    this.tiles = new MockCollection();
    this.calls = [];
  }
  getFlag(scope, key) { return this.flags[scope]?.[key]; }
  async setFlag(scope, key, value) { return this.update({ [`flags.${scope}.${key}`]: value }); }
  /** Like a server round trip: writes land a little later. */
  async #wait() {
    if (this.latency) await new Promise(r => setTimeout(r, this.latency));
  }
  async update(changes, options = {}) {
    await this.#wait();
    this.calls.push({ op: "update", options });
    for (const [k, v] of Object.entries(changes)) setPath(this, k, structuredClone(v));
    return this;
  }
  async createEmbeddedDocuments(type, data, options = {}) {
    await this.#wait();
    this.calls.push({ op: "create", type, options });
    if (type === "Region" || type === "Tile") {
      const into = type === "Region" ? this.regions : this.tiles;
      const made = data.map(d => Object.assign(new MockWall(d), { parent: this }));
      for (const r of made) into.set(r.id, r);
      return made;
    }
    const made = data.map(d => new MockWall(d));
    for (const w of made) w.parent = this;
    for (const w of made) this.walls.set(w.id, w);
    return made;
  }
  async updateEmbeddedDocuments(type, updates, options = {}) {
    await this.#wait();
    this.calls.push({ op: "updateWalls", type, options });
    for (const { _id, ...changes } of updates) {
      const w = this.walls.get(_id);
      for (const [k, v] of Object.entries(changes)) setPath(w, k, structuredClone(v));
    }
  }
  async deleteEmbeddedDocuments(type, ids, options = {}) {
    await this.#wait();
    this.calls.push({ op: "delete", type, options });
    if (type === "Region" || type === "Tile") {
      for (const id of ids) (type === "Region" ? this.regions : this.tiles).delete(id);
      return ids;
    }
    const gone = ids.map(id => this.walls.get(id));
    for (const id of ids) {
      if (!this.walls.has(id)) throw new Error(`Wall ${id} does not exist`);
      this.walls.delete(id);
    }
    return gone;
  }
}

export function readJSON(path) {
  return JSON.parse(readFileSync(new URL(path, import.meta.url), "utf8"));
}

/** The same ClipperLib Foundry ships, for geometry tests. */
export function loadClipper() {
  return createRequire(import.meta.url)("./vendor/clipper.cjs");
}
