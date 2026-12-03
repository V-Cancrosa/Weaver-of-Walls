import { test } from "node:test";
import assert from "node:assert/strict";
import { installFoundryMock } from "./foundry-mock.js";

const { thresholdActive, thresholdAPI, whenThresholdReady } = await import("../scripts/core/threshold-bridge.js");

test("without Threshold: no API, callback never runs", () => {
  installFoundryMock();
  assert.equal(thresholdActive(), false);
  assert.equal(thresholdAPI(), null);
  let called = false;
  whenThresholdReady(() => (called = true));
  Hooks.callAll("threshold.ready", {});
  assert.equal(called, false);
});

test("Threshold installed but disabled counts as absent", () => {
  installFoundryMock({ modules: { threshold: { active: false, api: { version: "0.12.0" } } } });
  assert.equal(thresholdAPI(), null);
});

test("Threshold ready before us: callback runs at once", () => {
  const api = { version: "0.12.0" };
  installFoundryMock({ modules: { threshold: { active: true, api } } });
  let got = null;
  whenThresholdReady(a => (got = a));
  assert.equal(got, api);
});

test("Threshold ready after us: callback waits for its hook, once", () => {
  installFoundryMock({ modules: { threshold: { active: true } } });
  const api = { version: "0.12.0" };
  const calls = [];
  whenThresholdReady(a => calls.push(a));
  assert.equal(calls.length, 0);
  Hooks.callAll("threshold.ready", api);
  Hooks.callAll("threshold.ready", api);
  assert.deepEqual(calls, [api]);
});
