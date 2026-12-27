import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { installFoundryMock, readJSON } from "./foundry-mock.js";

installFoundryMock();
const { compareVersions, entriesToShow, entryLines, hasNews, renderGuideHTML, shouldShowWelcome } = await import("../scripts/ui/guide.js");
const { MODULE_VERSION } = await import("../scripts/core/constants.js");

const changelog = readJSON("../docs/changelog.json");
const moduleJson = readJSON("../module.json");
const guide = lang => readFileSync(new URL(`../docs/guide.${lang}.html`, import.meta.url), "utf8");

// A made-up history to test the news logic independently of the real changelog.
const history = [
  { version: "0.3.0", en: { gm: ["c"], players: ["p3"] } },
  { version: "0.2.1", en: { gm: ["b2"], players: [] } },
  { version: "0.2.0", en: { gm: ["b"], players: [] } },
  { version: "0.1.0", en: { gm: ["a"], players: [] } }
];

test("version comparison", () => {
  assert.ok(compareVersions("0.10.0", "0.9.0") > 0, "numeric, not string, order");
  assert.ok(compareVersions("0.2.0-alpha.1", "0.2.0") < 0, "pre-release before release");
  assert.ok(compareVersions("0.1.0-alpha.2", "0.1.0-alpha.10") < 0);
  assert.equal(compareVersions("1.0", "1.0.0"), 0);
});

test("welcome shows on first run and after an update, not otherwise", () => {
  assert.equal(shouldShowWelcome("0.2.0", null), true);
  assert.equal(shouldShowWelcome("0.2.0", "0.1.0"), true);
  assert.equal(shouldShowWelcome("0.2.0", "0.2.0"), false);
  assert.equal(shouldShowWelcome("0.2.0", "0.1.0", false), false, "turned off by the user");
});

test("news: current version first, then the versions the user skipped", () => {
  const { latest, earlier } = entriesToShow(history, "0.3.0", "0.1.0");
  assert.equal(latest.version, "0.3.0");
  assert.deepEqual(earlier.map(e => e.version), ["0.2.1", "0.2.0"]);
  assert.deepEqual(entriesToShow(history, "0.3.0", null).earlier, [], "first install: no backlog");
});

test("players only get their own lines", () => {
  assert.deepEqual(entryLines(history[0], "en", false), ["p3"]);
  assert.deepEqual(entryLines(history[0], "pl", true), ["c"], "falls back to English");
  assert.deepEqual(entryLines(history[1], "en", false), []);
});

test("the changelog has an entry for the module's version, in both languages", () => {
  assert.equal(moduleJson.version, MODULE_VERSION, "module.json and constants.js agree");
  const entry = changelog.find(e => e.version === MODULE_VERSION);
  assert.ok(entry, `docs/changelog.json needs an entry for ${MODULE_VERSION}`);
  for (const lang of ["pl", "en"]) assert.ok(entry[lang]?.gm?.length, `${lang} GM lines`);
});

test("both guides have the same chapters with the same audience", () => {
  const sections = html => [...html.matchAll(/data-guide-section="([^"]+)" data-audience="([^"]+)"/g)].map(m => `${m[1]}:${m[2]}`);
  assert.deepEqual(sections(guide("pl")), sections(guide("en")));
  assert.ok(sections(guide("en")).includes("players:all"), "a chapter for players");
});

test("rendered window: news, guide and escaped version", () => {
  const html = renderGuideHTML({ changelog: history, guideHtml: "<section>guide</section>", lang: "en", isGM: true, version: "0.3.0", lastSeen: "0.2.1", t: k => k });
  assert.match(html, /WOW.Guide.WhatsNew 0.3.0/);
  assert.match(html, /<section>guide<\/section>/);
  assert.doesNotMatch(html, /wow-guide-earlier/, "nothing skipped between 0.2.1 and 0.3.0");
  const players = renderGuideHTML({ changelog: history, guideHtml: "", lang: "en", isGM: false, version: "0.2.0", lastSeen: null, t: k => k });
  assert.match(players, /WOW.Guide.Lore/);
  assert.doesNotMatch(players, /wow-guide-news|wow-guide-manual|github/, "a player's window stays short");
  assert.doesNotMatch(renderGuideHTML({ changelog: history, guideHtml: "", lang: "en", isGM: true, version: "<b>", lastSeen: null, t: k => k }), /v<b>/);
});

test("an update opens a player's window only when it has something for players", () => {
  const log = history;
  assert.equal(hasNews(log, "0.3.0", "0.2.0", false), true);
  assert.equal(hasNews(log, "0.2.0", "0.1.0", false), false);
  assert.equal(hasNews(log, "0.2.0", "0.1.0", true), true, "the GM hears of everything");
  assert.equal(hasNews(log, "0.2.0", null, false), true, "the first time, everyone gets a look");
});
