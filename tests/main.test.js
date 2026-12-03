import { test } from "node:test";
import assert from "node:assert/strict";
import { installFoundryMock } from "./foundry-mock.js";

test("the module starts: settings on init, API on ready", async () => {
  const self = { active: true };
  installFoundryMock({ modules: { "weaver-of-walls": self } });
  const registered = [];
  const values = new Map();
  game.settings = {
    register: (mod, key, data) => { registered.push(`${mod}.${key}`); values.set(key, data.default); },
    registerMenu: (mod, key) => registered.push(`menu:${mod}.${key}`),
    get: (mod, key) => values.get(key),
    set: async (mod, key, value) => values.set(key, value)
  };
  globalThis.window = { innerHeight: 900 };
  globalThis.foundry = { applications: { api: { ApplicationV2: class {} } } };
  // The welcome window would open on a first run; record it instead of rendering.
  const opened = [];
  globalThis.fetch = async url => { opened.push(url); return { ok: false, status: 404 }; };
  const quiet = console.info;
  console.info = () => {};
  const error = console.error;
  console.error = () => {};
  try {
    await import("../scripts/main.js");
    Hooks.callAll("init");
    assert.ok(registered.includes("weaver-of-walls.showWelcome"));
    assert.ok(registered.includes("menu:weaver-of-walls.guide"));
    Hooks.callAll("ready");
    assert.equal(typeof self.api.guide, "function");
    assert.equal(self.api.version, (await import("../scripts/core/constants.js")).MODULE_VERSION);
    await new Promise(r => setTimeout(r, 10));
    assert.equal(values.get("lastSeenVersion"), self.api.version, "first run remembers the version");
  } finally {
    console.info = quiet;
    console.error = error;
  }
});
