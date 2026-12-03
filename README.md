# Weaver of Walls

![Weaver of Walls](assets/media/cover.png)

*Rooms, openings and levels for Foundry VTT: put up the walls of your maps fast and clean.*

**Version:** 0.1.0 · **Target:** Foundry Virtual Tabletop V13–V14 (levels need V14) · **Status:** early development

## Installation

In Foundry (or on The Forge): **Add-on Modules → Install Module**, then paste this manifest URL:

```
https://github.com/V-Cancrosa/Weaver-of-Walls/releases/latest/download/module.json
```

Enable **Weaver of Walls** in your world's Manage Modules.

## What it will do

Version 0.1 is the foundation: the welcome window, the guide and the link to Threshold. The tools arrive in this order:

1. **Rooms.** Rectangle and polygon, snapped to the grid. A new room sticks to its neighbours' walls (a shared wall is made once), and where it runs into an existing room it wraps around it, e.g. into an L. Rooms stay objects: move or resize one and its walls are rebuilt. Later: ovals, circles, diamonds, trapezoids.
2. **Openings.** Click a wall to cut a door, window or bars of a set width. Doors travel with their wall when a room changes.
3. **Levels** (Foundry V14 native scene levels, no Levels module). A floor wizard suggesting the outline of the level below, a default storey height, stairs, ladders, lifts and trapdoors as regions, and galleries over tall halls. Going up or down takes a moment: the player sees a notice and the token is in transit for a few seconds.

## Threshold

Weaver of Walls works on its own and cuts plain Foundry doors and windows. With [Threshold](https://github.com/V-Cancrosa/Threshold-Forge-Module) enabled, openings get Threshold barrier profiles (textures, opening ajar, durability). Weaver only uses Threshold's public API and never changes Threshold itself.

## In-game guide

After each update a welcome window opens once per user with what's new and the guide (Polish or English, following Foundry's language). Open it any time from **Module Settings → Weaver of Walls guide**, or with `game.modules.get("weaver-of-walls").api.guide()`.

## Development

```bash
npm test
```

Tests use Node's built-in test runner and a minimal mock of Foundry; nothing needs installing. Pushing to `main` with a new `version` in `module.json` runs the tests and publishes a GitHub release automatically. Every version needs an entry in `docs/changelog.json` (the tests check it). Design decisions and progress are tracked in `docs/milestones.md`.

## Package images

`assets/media/cover.png` and `icon.png` are rendered from `tools/media/cover.html` and `icon.html` with `node tools/media/build-media.cjs` (needs Playwright and Chromium).

## License

All rights reserved pending project licensing decision.
