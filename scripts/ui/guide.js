import { LOG_PREFIX, MODULE_ID, MODULE_VERSION } from "../core/constants.js";
import { mountDraft } from "./draft.js";

const BASE = `modules/${MODULE_ID}/docs`;

/**
 * Compare versions like "0.10.0" or "0.1.0-alpha.1". A pre-release sorts before its
 * release. Returns <0, 0 or >0.
 */
export function compareVersions(a, b) {
  const parse = v => {
    const [main, pre = ""] = String(v ?? "").split("-");
    return { nums: main.split(".").map(n => parseInt(n, 10) || 0), pre };
  };
  const x = parse(a);
  const y = parse(b);
  for (let i = 0; i < Math.max(x.nums.length, y.nums.length); i++) {
    const d = (x.nums[i] ?? 0) - (y.nums[i] ?? 0);
    if (d) return d;
  }
  if (x.pre === y.pre) return 0;
  if (!x.pre) return 1;
  if (!y.pre) return -1;
  return x.pre.localeCompare(y.pre, undefined, { numeric: true });
}

/**
 * Which changelog entries to show: the current version first, then the versions the
 * user skipped since they last saw the window (none on a first install).
 */
export function entriesToShow(changelog, current, lastSeen) {
  const sorted = [...changelog].sort((a, b) => compareVersions(b.version, a.version));
  const latest = sorted.find(e => compareVersions(e.version, current) === 0) ?? sorted.find(e => compareVersions(e.version, current) < 0) ?? null;
  const earlier = lastSeen
    ? sorted.filter(e => e !== latest && compareVersions(e.version, lastSeen) > 0 && compareVersions(e.version, current) <= 0)
    : [];
  return { latest, earlier };
}

/** Should the welcome window open by itself? */
export function shouldShowWelcome(current, lastSeen, enabled = true) {
  return Boolean(enabled) && (!lastSeen || compareVersions(current, lastSeen) > 0);
}

/** The lines of a changelog entry for one audience and language (players get only their own). */
export function entryLines(entry, lang, isGM) {
  const text = entry?.[lang] ?? entry?.en ?? {};
  return isGM ? [...(text.gm ?? [])] : [...(text.players ?? [])];
}

/** Is there anything new for this user? Everything for the GM; players only when an entry has lines for them. */
export function hasNews(changelog, current, lastSeen, isGM) {
  if (isGM || !lastSeen) return true;
  const { latest, earlier } = entriesToShow(changelog, current, lastSeen);
  return [latest, ...earlier].some(entry => entryLines(entry, "en", false).length > 0);
}

const esc = value => String(value ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

/**
 * The window's HTML. The GM gets everything; a player gets the picture, a scrap of lore
 * and the few things that concern them. Changelog lines and the guide are the module's own files and may
 * contain markup; everything else is escaped.
 */
export function renderGuideHTML({ changelog, guideHtml, lang, isGM, version, lastSeen, t }) {
  const { latest, earlier } = entriesToShow(changelog, version, lastSeen);
  const list = entry => {
    const lines = entryLines(entry, lang, isGM);
    return lines.length ? `<ul>${lines.map(l => `<li>${l}</li>`).join("")}</ul>` : `<p class="wow-guide-quiet">${esc(t("WOW.Guide.NothingForPlayers"))}</p>`;
  };
  const revision = entry => `<div class="wow-guide-rev"><p><b>${esc(entry.version)}</b><span class="wow-guide-date">${esc(entry.date ?? "")}</span></p>${list(entry)}</div>`;
  const news = isGM ? latest : null;
  const forPlayers = isGM || !lastSeen ? [] : [latest, ...earlier].flatMap(entry => entryLines(entry, lang, false));
  const latestHtml = news
    ? `<section class="wow-guide-news">
        <h2><i class="fa-solid fa-star"></i> ${esc(t("WOW.Guide.WhatsNew"))} ${esc(latest.version)}</h2>
        ${revision(latest)}
        ${earlier.length ? `<details class="wow-guide-earlier"><summary>${esc(t("WOW.Guide.Earlier"))} (${earlier.length})</summary>
          ${earlier.map(revision).join("")}
        </details>` : ""}
      </section>`
    : "";
  return `
    <header class="wow-draft">
      <canvas class="wow-draft-sheet" role="img" aria-label="${esc(t("WOW.Guide.Draft.Label"))}"></canvas>
      <div class="wow-draft-title">
        <h1>Weaver<br>of Walls</h1>
        <p>${esc(t("WOW.Guide.Tagline"))}</p>
      </div>
      <div class="wow-draft-block">
        <p>${esc(t("WOW.Guide.Draft.Hint"))}</p>
        <p><button type="button" data-wow-clear><i class="fa-solid fa-eraser"></i> ${esc(t("WOW.Guide.Draft.Clear"))}</button>
        <span>v${esc(version)}</span>
        ${isGM ? `<a href="https://github.com/V-Cancrosa/Weaver-of-Walls" target="_blank" rel="noopener"><i class="fa-brands fa-github"></i> GitHub</a>` : ""}</p>
      </div>
      <div class="wow-draft-stamp" aria-hidden="true">${esc(t("WOW.Guide.Draft.Stamp"))}</div>
    </header>
    ${latestHtml}
    ${isGM ? "" : `<section class="wow-guide-lore"><p>${esc(t("WOW.Guide.Lore"))}</p></section>`}
    ${forPlayers.length ? `<section class="wow-guide-fresh"><h2>${esc(t("WOW.Guide.NewForYou"))}</h2><ul>${forPlayers.map(l => `<li>${l}</li>`).join("")}</ul></section>` : ""}
    ${isGM ? `<section class="wow-guide-manual">
      <h2 class="wow-guide-manual-title"><i class="fa-solid fa-book-open"></i> ${esc(t("WOW.Guide.Manual"))}</h2>
      <nav class="wow-guide-toc"></nav>
      <div class="wow-guide-body">${guideHtml}</div>
    </section>` : ""}`;
}

/**
 * Finish the rendered window in the DOM: drop GM-only chapters for players, build the
 * table of contents, and make its links scroll inside the window (a hash link would
 * change Foundry's URL).
 */
export function finishGuideDOM(root, { isGM }) {
  if (!isGM) for (const el of root.querySelectorAll('[data-audience="gm"]')) el.remove();
  const toc = root.querySelector(".wow-guide-toc");
  const headings = [...root.querySelectorAll(".wow-guide-body section > h2")];
  if (toc) {
    toc.hidden = headings.length < 2;
    toc.innerHTML = headings.map(h => `<a data-wow-goto="${h.id}">${esc(h.textContent)}</a>`).join("");
    toc.addEventListener("click", event => {
      const link = event.target.closest("[data-wow-goto]");
      if (!link) return;
      event.preventDefault();
      root.querySelector(`#${CSS.escape(link.dataset.wowGoto)}`)?.scrollIntoView({ behavior: "smooth", block: "start" });
    });
  }
}

async function fetchText(url) {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`${response.status} ${url}`);
  return response.text();
}

/** Load the changelog and the guide in the user's language (falling back to English). */
export async function loadGuideContent(lang) {
  const changelog = JSON.parse(await fetchText(`${BASE}/changelog.json`));
  let guideHtml;
  try {
    guideHtml = await fetchText(`${BASE}/guide.${lang}.html`);
  } catch {
    guideHtml = await fetchText(`${BASE}/guide.en.html`);
  }
  return { changelog, guideHtml };
}

/** Should animation be left out for this user? */
function wantsLessMotion() {
  if (globalThis.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return true;
  try { return Boolean(game.settings.get("core", "photosensitiveMode")); } catch { return false; }
}

let GuideApp = null;

/** The window class, built on first use so Foundry's ApplicationV2 is surely loaded. */
export function getGuideApp() {
  if (GuideApp) return GuideApp;
  const { ApplicationV2 } = foundry.applications.api;
  GuideApp = class WeaverGuide extends ApplicationV2 {
    static DEFAULT_OPTIONS = {
      id: "weaver-of-walls-guide",
      classes: ["wow-guide-window"],
      tag: "div",
      window: { title: "WOW.Guide.Title", icon: "fa-solid fa-trowel-bricks", resizable: true },
      position: { width: 720, height: Math.min(820, Math.round(window.innerHeight * 0.85)) }
    };

    /** A player's window holds little, so it is only as tall as its content. */
    _initializeApplicationOptions(options) {
      const merged = super._initializeApplicationOptions(options);
      if (!game.user?.isGM) merged.position = { ...merged.position, width: 600, height: "auto" };
      return merged;
    }

    async _prepareContext() {
      const lang = game.i18n.lang === "pl" ? "pl" : "en";
      const content = await loadGuideContent(lang);
      return {
        ...content,
        lang,
        isGM: game.user.isGM,
        version: MODULE_VERSION,
        lastSeen: this.options.lastSeen ?? null,
        showOnUpdate: game.settings.get(MODULE_ID, "showWelcome")
      };
    }

    async _renderHTML(context) {
      const t = key => game.i18n.localize(key);
      return renderGuideHTML({ ...context, t }) + `
        <footer class="wow-guide-footer">
          <label><input type="checkbox" data-wow-show-welcome${context.showOnUpdate ? " checked" : ""}> ${t("WOW.Guide.ShowOnUpdate")}</label>
          <button type="button" data-wow-close><i class="fa-solid fa-check"></i> ${t("WOW.Guide.Close")}</button>
        </footer>`;
    }

    #draft = null;

    _replaceHTML(result, content) {
      this.#draft?.destroy();
      // The scrolling happens in an inner element: Foundry's .window-content keeps its
      // own overflow rules, and a scroll container there fights with them.
      content.innerHTML = `<div class="wow-guide">${result}</div>`;
      finishGuideDOM(content.firstElementChild, { isGM: game.user.isGM });
      const root = content.firstElementChild;
      const reduced = wantsLessMotion();
      this.#draft = mountDraft(root.querySelector(".wow-draft-sheet"), { reduced });
      root.querySelector("[data-wow-clear]")?.addEventListener("click", () => this.#draft.clear());
      content.querySelector("[data-wow-close]")?.addEventListener("click", async () => {
        // The plan gets its stamp before the sheet is put away.
        if (!reduced) {
          root.scrollTo?.({ top: 0, behavior: "instant" });
          root.classList.add("wow-stamped");
          await new Promise(done => setTimeout(done, 750));
        }
        this.close();
      }, { once: true });
      content.querySelector("[data-wow-show-welcome]")?.addEventListener("change", event => {
        game.settings.set(MODULE_ID, "showWelcome", event.target.checked);
      });
    }

    _onClose(options) {
      super._onClose?.(options);
      this.#draft?.destroy();
      this.#draft = null;
    }
  };
  return GuideApp;
}

/** Open the guide window. */
export function openGuide(options = {}) {
  const App = getGuideApp();
  return new App(options).render({ force: true });
}

/** On world load: show what's new if this user hasn't seen this version yet. */
export async function maybeShowWelcome() {
  try {
    const lastSeen = game.settings.get(MODULE_ID, "lastSeenVersion") || null;
    const enabled = game.settings.get(MODULE_ID, "showWelcome");
    if (lastSeen !== MODULE_VERSION) await game.settings.set(MODULE_ID, "lastSeenVersion", MODULE_VERSION);
    if (!shouldShowWelcome(MODULE_VERSION, lastSeen, enabled)) return;
    if (!game.user.isGM && lastSeen) {
      // Players are not bothered with updates that change nothing for them.
      const changelog = JSON.parse(await fetchText(`${BASE}/changelog.json`));
      if (!hasNews(changelog, MODULE_VERSION, lastSeen, false)) return;
    }
    await openGuide({ lastSeen });
  } catch (err) {
    console.error(`${LOG_PREFIX} Could not open the welcome window.`, err);
  }
}
