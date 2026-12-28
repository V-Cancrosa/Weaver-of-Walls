import { test } from "node:test";
import assert from "node:assert/strict";
import { installFoundryMock } from "./foundry-mock.js";
import { addControls } from "../scripts/canvas/controls.js";

test("GM gets a Weaver group with its tools on the weaver layer, after Walls", () => {
  installFoundryMock({ isGM: true });
  const controls = { walls: { name: "walls", order: 5 } };
  addControls(controls);
  const c = controls.weaver;
  assert.equal(c.layer, "weaver");
  assert.equal(c.visible, true);
  assert.deepEqual(Object.keys(c.tools), ["rect", "polygon", "chain", "opening", "edit", "floor", "transit", "undo"]);
  assert.equal(c.tools.undo.button, true);
  assert.ok(c.order > 5);
  assert.equal(c.activeTool, "rect");
});

test("players do not see the group", () => {
  installFoundryMock({ isGM: false });
  const controls = {};
  addControls(controls);
  assert.equal(controls.weaver.visible, false);
});

test("activating the group activates the weaver canvas layer (V13+ does not do it for us)", () => {
  installFoundryMock({ isGM: true });
  let activated = 0;
  globalThis.canvas = { weaver: { activate: () => activated++ } };
  const controls = {};
  addControls(controls);
  assert.equal(typeof controls.weaver.onChange, "function");
  controls.weaver.onChange({}, true);
  assert.equal(activated, 1);
  controls.weaver.onChange({}, false);
  assert.equal(activated, 1);
});
