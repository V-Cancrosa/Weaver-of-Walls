import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { registerWallProfiles, WALL_PROFILES } from "../scripts/core/wall-profiles.js";
import { CONNECTOR_MATERIALS, CONNECTOR_TEXTURES } from "../scripts/levels/connectors.js";

test("Weaver's wall profiles go into Threshold's registry, a copy each", () => {
  const got = new Map();
  assert.equal(registerWallProfiles({ register: (id, data) => got.set(id, data) }), Object.keys(WALL_PROFILES).length);
  assert.ok(got.has("weaver-stone-wall") && got.has("weaver-steel-railing"));
  got.get("weaver-stone-wall").appearance.thickness = 9;
  assert.equal(WALL_PROFILES["weaver-stone-wall"].appearance.thickness, 0.2, "the shipped data stays as it was");
  assert.equal(registerWallProfiles(null), 0, "no Threshold: nothing");
});

test("walls block sight, fences and railings let it through", () => {
  for (const [id, p] of Object.entries(WALL_PROFILES)) {
    const seeThrough = /fence|railing/.test(id);
    assert.equal(p.channels.vision, seeThrough ? "transparent" : "blocked", id);
    assert.equal(p.channels.movement, "blocked", id);
  }
});

test("every texture Weaver points at is in the repository", () => {
  for (const p of Object.values(WALL_PROFILES)) {
    const file = p.appearance.texture.replace("modules/weaver-of-walls/", "");
    assert.ok(existsSync(file), file);
  }
  for (const [kind, set] of Object.entries(CONNECTOR_TEXTURES)) {
    for (const name of new Set(Object.values(set))) {
      for (const m of CONNECTOR_MATERIALS[kind]) {
        const file = `assets/textures/${name}-${m}.svg`;
        assert.ok(existsSync(file), file);
      }
    }
  }
});
