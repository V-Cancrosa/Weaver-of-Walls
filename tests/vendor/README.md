# Test-only vendored code

`clipper.cjs` is `clipper.js` from the npm package `clipper-lib@6.4.2` (Angus Johnson's Clipper, JS port by Timo,
Boost Software License 1.0, header kept). Foundry VTT ships the same library as the global `ClipperLib`; the tests
load this copy so the geometry code runs outside Foundry. It is not part of the released module.
