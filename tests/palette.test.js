import { test } from "node:test";
import assert from "node:assert/strict";
import { installFoundryMock } from "./foundry-mock.js";
import { readPick, renderPaletteHTML, DEFAULT_PALETTE } from "../scripts/ui/palette.js";
import { readOpeningPanelForm, renderOpeningPanelHTML } from "../scripts/ui/opening-panel.js";

const t = k => k;

test("opening palette: kinds, widths, two leaves only for a wide door, profile for the kind", () => {
  installFoundryMock();
  const html = renderPaletteHTML({ tool: "opening", state: { ...DEFAULT_PALETTE }, profiles: ["oak-door"], profileMap: { door: "oak-door" }, t });
  for (const k of ["door", "window", "bars", "passage"]) assert.ok(html.includes(`data-value="${k}"`));
  assert.ok(html.includes('data-value="full"'));
  assert.ok(!html.includes('name="double"'), "one cell: no second leaf");
  assert.ok(html.includes('<option value="oak-door" selected>'));
  const wide = renderPaletteHTML({ tool: "opening", state: { ...DEFAULT_PALETTE, width: 2 }, profiles: null, profileMap: {}, t });
  assert.ok(wide.includes('name="double"'));
  assert.ok(!wide.includes('name="profile"'), "no Threshold: no profile");
  const passage = renderPaletteHTML({ tool: "opening", state: { ...DEFAULT_PALETTE, kind: "passage" }, profiles: ["x"], profileMap: {}, t });
  assert.ok(!passage.includes('name="profile"'), "a passage has no wall to profile");
});

test("chain palette offers the variants", () => {
  const html = renderPaletteHTML({ tool: "chain", state: { ...DEFAULT_PALETTE, preset: "fence" }, profiles: null, profileMap: {}, t });
  assert.ok(html.includes('data-value="fence"'));
  assert.ok(/class="wow-pick active" data-pick="preset" data-value="fence"/.test(html));
});

test("palette picks are typed", () => {
  assert.deepEqual(readPick("width", "3"), { width: 3 });
  assert.deepEqual(readPick("width", "full"), { width: "full" });
  assert.deepEqual(readPick("kind", "bars"), { kind: "bars" });
});

test("opening panel reads back kind, width, leaves and profile", () => {
  const html = renderOpeningPanelHTML({ opening: { kind: "window", width: "full", double: false, threshold: "none" }, profiles: ["a"], t });
  assert.ok(html.includes('<option value="window" selected>'));
  assert.ok(html.includes('<option value="full" selected>'));
  assert.ok(html.includes('<option value="none" selected>'));
  assert.deepEqual(readOpeningPanelForm({ kind: "door", width: "2", double: true, threshold: "" }), { kind: "door", width: 2, double: true, threshold: null });
  assert.deepEqual(readOpeningPanelForm({ kind: "bogus", width: "full" }), { kind: "door", width: "full", double: false });
});
