import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { readJSON } from "./foundry-mock.js";

const moduleJson = readJSON("../module.json");
const root = new URL("../", import.meta.url);

/** Every key path of a nested translation object, e.g. "WOW.Guide.Title". */
const keys = (obj, prefix = "") =>
  Object.entries(obj).flatMap(([k, v]) => (v && typeof v === "object" ? keys(v, `${prefix}${k}.`) : [`${prefix}${k}`])).sort();

test("manifest: id, files it lists exist", () => {
  assert.equal(moduleJson.id, "weaver-of-walls");
  for (const path of [...moduleJson.esmodules, ...moduleJson.styles, ...moduleJson.languages.map(l => l.path)]) {
    assert.ok(existsSync(new URL(path, root)), `missing ${path}`);
  }
  assert.ok(Number(moduleJson.compatibility.minimum) <= 13, "minimum stays at V13 where possible");
});

test("Polish and English translations have the same keys", () => {
  assert.deepEqual(keys(readJSON("../lang/pl.json")), keys(readJSON("../lang/en.json")));
});
