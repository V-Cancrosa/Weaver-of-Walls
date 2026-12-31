import { LOG_PREFIX, MODULE_ID } from "../core/constants.js";
import { rectPoints } from "../geometry/shapes.js";
import { snapPoint } from "../geometry/snapping.js";
import { computeShapes, isChain, isVoidOn, levelKey, onLevel as roomOnLevel } from "../rooms/layout.js";
import { hasLevels } from "../rooms/rebuild.js";
import { copyRoomsToLevel, addChain, addOpening, addRoom, deleteOpening, deleteRoom, findOpening, getRooms, moveRoom, reshapeRoom, updateOpening } from "../rooms/room-store.js";
import { undo } from "../rooms/undo.js";
import { aimRun, cutWall, isCuttable } from "../rooms/wall-cut.js";
import { getPalette, refreshPalette } from "../ui/palette.js";
import { levelAbove, levelsUpward, sourceLevel, storeyLevels, suggestedRooms } from "../levels/floors.js";
import { connectorFromDrag } from "../levels/connectors.js";
import { addConnector, deleteConnector, getConnectors } from "../levels/connector-store.js";
import { dragRectCorner, previewModel, roomAt } from "./preview.js";
import { nearestWall, onPolyline, placeOnWall } from "./aim.js";

/**
 * The Weaver canvas layer: drawing rooms (rectangle, polygon) and wall chains, putting openings
 * into walls, and selecting, moving and reshaping all of them. Built on first use so Foundry's
 * canvas classes are surely loaded.
 */

const COLOR = { room: 0x5fcfc2, wall: 0xe8eeec, shared: 0xffc857, handle: 0xffffff, selected: 0x5fcfc2, bad: 0xff5555 };
const KIND_COLOR = { door: 0xffa040, window: 0x6ec6ff, bars: 0xb0b0b0, passage: 0x9be37a };
let LayerClass = null;

const currentLevels = () => (hasLevels() && canvas.level ? [canvas.level.id] : []);
const activeTool = () => ui.controls?.tool?.name ?? game.activeTool;
const isGM = () => Boolean(game.user?.isGM);

function snapContext(excludeRoomId = null) {
  const lines = [];
  const vertices = [];
  for (const wall of canvas.scene.walls) {
    if (canvas.level && typeof wall.includedInLevel === "function" && !wall.includedInLevel(canvas.level)) continue;
    const rooms = wall.flags?.[MODULE_ID]?.wall?.rooms;
    if (excludeRoomId && rooms?.length === 1 && rooms[0] === excludeRoomId) continue;
    const [x1, y1, x2, y2] = wall.c;
    lines.push([[x1, y1], [x2, y2]]);
    vertices.push([x1, y1], [x2, y2]);
  }
  const gridSnap = canvas.grid.isGridless
    ? null
    : ([x, y]) => {
        const s = canvas.grid.getSnappedPoint({ x, y }, { mode: CONST.GRID_SNAPPING_MODES.VERTEX });
        return [s.x, s.y];
      };
  return { lines, vertices, gridSnap, tolerance: canvas.grid.size / 4 };
}

const eventPoint = event => {
  const p = event.getLocalPosition?.(canvas.stage) ?? canvas.mousePosition;
  return [p.x, p.y];
};

/**
 * Where the button went down. Foundry recognises a drag only after ~10 screen px of travel,
 * so the pointer at drag start is already off the corner (or room) the GM pressed on.
 */
const dragOrigin = event => {
  const o = event.interactionData?.origin;
  return o && Number.isFinite(o.x) ? [o.x, o.y] : eventPoint(event);
};

/** Grab radius for corner handles: a quarter cell, but never under 12 screen px. */
const handleTolerance = () => Math.max(canvas.grid.size / 4, 12 / (canvas.stage.scale.x || 1));

/** Selected handles take precedence over room interiors, including on the outside of an edge.
 * Foundry sends clickLeft on pointer-down, then dragLeftStart after the drag threshold.
 * Both callbacks must use the same hit test or the initial click can deselect the room.
 */
function selectedHandle(rooms, selected, point, key) {
  const room = rooms.find(r => r.id === selected && roomOnLevel(r, key));
  if (!room) return null;
  let index = -1;
  let best = Infinity;
  const tol = handleTolerance();
  for (const [i, [x, y]] of room.source.points.entries()) {
    const d = Math.hypot(x - point[0], y - point[1]);
    if (d <= tol && d < best) [index, best] = [i, d];
  }
  return index < 0 ? null : { room, index };
}

const onLevel = wall => !canvas.level || typeof wall.includedInLevel !== "function" || wall.includedInLevel(canvas.level);
const weaverFlag = wall => wall.flags?.[MODULE_ID]?.wall;
/** Weaver's walls on the viewed level (detached ones are the GM's now). */
const weaverWalls = () => Array.from(canvas.scene.walls).filter(w => weaverFlag(w) && !weaverFlag(w).detached && onLevel(w));

/** The room or chain under the point: chains first (they are thin), then room shapes. */
function pickAt(rooms, point, key) {
  const tol = handleTolerance();
  const chain = rooms.find(r => isChain(r) && roomOnLevel(r, key) && onPolyline(r.source.points, point, tol));
  return chain?.id ?? roomAt(rooms.filter(r => !isChain(r)), point, key);
}

/** The opening under the point: its wall(s), or its centre mark when it has no wall (passage). */
function openingAt(rooms, point, key) {
  const tol = handleTolerance();
  const hit = nearestWall(weaverWalls().filter(w => weaverFlag(w).opening), point, tol);
  if (hit) return weaverFlag(hit.wall).opening;
  for (const room of rooms) {
    if (!roomOnLevel(room, key)) continue;
    for (const op of room.openings ?? []) if (Math.hypot(op.at[0] - point[0], op.at[1] - point[1]) <= tol) return op.id;
  }
  return null;
}

/** Grid snapping for an opening's start, or null on gridless scenes. */
const openingSnap = () =>
  canvas.grid.isGridless
    ? null
    : ([x, y]) => {
        const s = canvas.grid.getSnappedPoint({ x, y }, { mode: CONST.GRID_SNAPPING_MODES.VERTEX });
        return [s.x, s.y];
      };

/**
 * Where an opening aimed at the point would go: on the nearest Weaver wall (of `roomId` only,
 * when given), with the palette's width. {roomId, place} — place is null when it doesn't fit.
 */
function aimOpening(rooms, point, { width, roomId = null, tol = handleTolerance() } = {}) {
  const walls = weaverWalls().filter(w => !weaverFlag(w).opening && (!roomId || weaverFlag(w).rooms.includes(roomId)));
  const hit = nearestWall(walls, point, tol);
  if (!hit) return roomId ? null : aimPlain(point, { width, tol });
  const owners = rooms.filter(r => weaverFlag(hit.wall).rooms.includes(r.id));
  const owner = roomId ?? owners.reduce((x, y) => (!x || y.order < x.order ? y : x), null)?.id;
  if (!owner) return null;
  const [x1, y1, x2, y2] = hit.wall.c;
  const place = placeOnWall([x1, y1], [x2, y2], point, { width, gridSize: canvas.grid.size, snap: openingSnap() });
  return { roomId: owner, place, wall: [[x1, y1], [x2, y2]] };
}

/**
 * The same aim on the GM's own walls (not Weaver's): {plain: wallId, place, wall} — the opening
 * would be cut into the wall and its straight neighbours once; Weaver does not track it after.
 */
function aimPlain(point, { width, tol }) {
  const all = Array.from(canvas.scene.walls).filter(onLevel);
  const hit = nearestWall(all.filter(isCuttable), point, tol);
  if (!hit) return null;
  const { run, place } = aimRun(all, hit.wall, point, { width, gridSize: canvas.grid.size, snap: openingSnap() });
  return { plain: hit.wall.id, place, wall: [run.a, run.b] };
}

/** Is the point inside the closed outline (even-odd)? */
function insideOutline(points, [x, y]) {
  let inside = false;
  for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
    const [xi, yi] = points[i];
    const [xj, yj] = points[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

/** The floor tool's suggestion: the level whose rooms are offered here, and those rooms. */
function floorSuggestion() {
  const level = canvas.level;
  if (!hasLevels() || !level || !canvas.scene?.levels) return { from: null, rooms: [] };
  const levels = Array.from(canvas.scene.levels, l => ({ id: l.id, name: l.name, elevation: l.elevation }));
  const from = sourceLevel(levels, level.id);
  return { from, rooms: from ? suggestedRooms(getRooms(canvas.scene), from.id, level.id) : [] };
}

/** Connectors with an end on the viewed level. */
const connectorsHere = () => {
  const id = canvas.level?.id;
  return id ? getConnectors(canvas.scene).filter(c => c.from === id || c.to === id) : [];
};

/** The connector whose rectangle holds the point on the viewed level. */
const connectorAt = ([x, y]) => connectorsHere().find(({ rect: [x0, y0, x1, y1] }) => x >= x0 && x <= x1 && y >= y0 && y <= y1) ?? null;

/** An arrow from the middle of the rectangle toward its `dir` side (where stairs come out on top). */
function arrowOf([x0, y0, x1, y1], dir) {
  const [cx, cy] = [(x0 + x1) / 2, (y0 + y1) / 2];
  const tip = { n: [cx, y0], s: [cx, y1], e: [x1, cy], w: [x0, cy] }[dir];
  return [[cx, cy], tip];
}

export function getWeaverLayerClass() {
  if (LayerClass) return LayerClass;
  const { InteractionLayer } = foundry.canvas.layers;

  LayerClass = class WeaverLayer extends InteractionLayer {
    static get layerOptions() {
      return foundry.utils.mergeObject(super.layerOptions, { name: "weaver", zIndex: 600 });
    }

    /** In-progress gesture: {tool:"rect", start, end} | {tool:"polygon", points, cursor} | {tool:"move"|"vertex", ...} */
    gesture = null;
    selected = null;
    /** The selected connector's id (transit tool). */
    selectedConnector = null;
    /** The selected opening's id (opening tool). */
    selectedOpening = null;
    /** What the opening tool points at: {openingId} or {roomId, place, wall}.
     *  Not named `hover`: Foundry core reads `canvas.activeLayer.hover` as a hovered placeable. */
    aimHover = null;
    #ctx = null;
    #onMove = null;
    #onKey = null;
    #frame = null;
    #aimPoint = null;

    /** Redraw the gesture at most once per animation frame (pointer moves come faster). */
    #scheduleDraw() {
      if (this.#frame) return;
      const raf = globalThis.requestAnimationFrame ?? (fn => setTimeout(fn, 16));
      this.#frame = raf(() => {
        this.#frame = null;
        this.#updateHover();
        if (this.previewGfx) this.#drawGesture();
      });
    }

    async _draw(options) {
      await super._draw?.(options);
      this.roomsGfx = this.addChild(new PIXI.Graphics());
      this.previewGfx = this.addChild(new PIXI.Graphics());
      this.label = this.addChild(new PIXI.Text("", CONFIG.canvasTextStyle?.clone?.() ?? {}));
      this.label.anchor?.set?.(0.5, 1);
    }

    _activate() {
      this.#onMove = event => this.#pointerMove(event);
      canvas.stage.on("pointermove", this.#onMove);
      this.#onKey = event => {
        if (event.key !== "Enter" || !this.#clicking()) return;
        if (event.target?.closest?.("input, textarea, [contenteditable]")) return;
        event.preventDefault();
        if (this.gesture.tool === "chain") this.#finishChain();
        else this.#finishPolygon();
      };
      document.addEventListener("keydown", this.#onKey);
      this.refresh();
    }

    _deactivate() {
      if (this.#onMove) canvas.stage.off("pointermove", this.#onMove);
      if (this.#onKey) document.removeEventListener("keydown", this.#onKey);
      this.gesture = null;
      this.selected = null;
      this.selectedOpening = null;
      this.selectedConnector = null;
      this.aimHover = null;
      this.roomsGfx?.clear();
      this.previewGfx?.clear();
      if (this.label) this.label.text = "";
    }

    /* ---------------- drawing ---------------- */

    /** Redraw the room outlines of the viewed level and the current gesture. */
    refresh() {
      if (!this.roomsGfx) return;
      const g = this.roomsGfx.clear();
      if (activeTool() === "floor") this.#drawSuggestion(g);
      this.#drawConnectors(g);
      refreshPalette("floor");
      const key = levelKey({ levels: currentLevels() });
      const rooms = getRooms(canvas.scene).filter(r => roomOnLevel(r, key));
      const shapes = computeShapes(rooms, undefined, key);
      const scale = 1 / (canvas.stage.scale.x || 1);
      for (const room of rooms) {
        const isSel = room.id === this.selected;
        if (isChain(room)) {
          const [first, ...rest] = room.source.points;
          g.lineStyle(isSel ? 4 * scale : 2.5 * scale, COLOR.room, isSel ? 1 : 0.7).moveTo(...first);
          for (const p of rest) g.lineTo(...p);
        }
        for (const piece of shapes.get(room.id) ?? []) {
          g.lineStyle(isSel ? 3 * scale : 1.5 * scale, COLOR.room, isSel ? 1 : 0.6);
          // The upper storey of a tall room is a void: outline only, no floor.
          g.beginFill(COLOR.room, isVoidOn(room, key) ? 0 : isSel ? 0.18 : 0.06);
          for (const ring of [piece.outer, ...piece.holes]) g.drawPolygon(ring.flat());
          g.endFill();
        }
        if (isSel) {
          g.lineStyle(1.5 * scale, 0x000000, 0.8).beginFill(COLOR.handle, 1);
          for (const [x, y] of room.source.points) g.drawCircle(x, y, 6 * scale);
          g.endFill();
        }
      }
      this.#drawOpenings(g, rooms, scale);
      this.#drawGesture();
    }

    /** The floor tool: the rooms of the level below, faint, to be taken over by a click. */
    #drawSuggestion(g) {
      const scale = 1 / (canvas.stage.scale.x || 1);
      for (const room of floorSuggestion().rooms) {
        const pts = room.source.points;
        g.lineStyle(2 * scale, COLOR.handle, 0.45);
        if (isChain(room)) {
          g.moveTo(...pts[0]);
          for (const p of pts.slice(1)) g.lineTo(...p);
          continue;
        }
        g.beginFill(COLOR.handle, 0.07).drawPolygon(pts.flat()).endFill();
      }
    }

    /** Stairs, ladders and trapdoors with an end on the viewed level; stairs show where they lead up. */
    #drawConnectors(g) {
      const scale = 1 / (canvas.stage.scale.x || 1);
      for (const c of connectorsHere()) {
        const sel = c.id === this.selectedConnector;
        const [x0, y0, x1, y1] = c.rect;
        g.lineStyle((sel ? 3 : 1.5) * scale, COLOR.shared, sel ? 1 : 0.8).beginFill(COLOR.shared, sel ? 0.2 : 0.08);
        g.drawRect(x0, y0, x1 - x0, y1 - y0).endFill();
        if (["stairs", "lift", "shaft"].includes(c.kind)) {
          const [from, tip] = arrowOf(c.rect, c.dir);
          g.lineStyle(3 * scale, COLOR.shared, 0.9).moveTo(...from).lineTo(...tip);
        }
      }
    }

    /** What the floor palette offers on the viewed level. */
    floorSuggestion() {
      return floorSuggestion();
    }

    /** A connector drawn from `a` to `b` on the viewed level, leading to the level above. */
    async #placeConnector(a, b) {
      const drawn = connectorFromDrag(a, b, { min: canvas.grid.size / 2 });
      const level = canvas.level;
      if (!drawn || !level) return null;
      const levels = Array.from(canvas.scene.levels, l => ({ id: l.id, elevation: l.elevation }));
      const above = levelAbove(levels, level.id);
      if (!above) {
        ui.notifications.warn(game.i18n.localize("WOW.Transit.NoLevelAbove"));
        return null;
      }
      const { transitKind: kind, transitSeconds: seconds, transitTexture: texture, transitStops, transitMaterial } = getPalette();
      let stops;
      if (["lift", "shaft"].includes(kind)) {
        // From the viewed level up, as many stops as the palette says (at most up to the top).
        const all = levelsUpward(levels);
        const n = Math.min(Math.max(2, transitStops ?? 2), all.length - all.findIndex(l => l.id === level.id));
        stops = storeyLevels(levels, level.id, n);
      }
      const made = await addConnector(canvas.scene, { kind, ...drawn, from: level.id, to: stops?.at(-1) ?? above.id, seconds, texture, stops, material: transitMaterial?.[kind] });
      this.selectedConnector = made?.id ?? null;
      refreshPalette("transit");
      return made;
    }

    /** Take over every suggested room of the level below. */
    async acceptSuggestions() {
      const { rooms } = floorSuggestion();
      if (!rooms.length || !canvas.level) return [];
      const made = await copyRoomsToLevel(canvas.scene, rooms.map(r => r.id), canvas.level.id);
      this.refresh();
      return made;
    }

    /** Openings of the viewed level: their walls in the kind's colour; a passage as a ring. */
    #drawOpenings(g, rooms, scale) {
      const kinds = new Map(rooms.flatMap(r => (r.openings ?? []).map(o => [o.id, o])));
      const walled = new Set();
      for (const wall of weaverWalls()) {
        const id = weaverFlag(wall).opening;
        const op = id && kinds.get(id);
        if (!op) continue;
        walled.add(id);
        const sel = id === this.selectedOpening;
        g.lineStyle((sel ? 9 : 6) * scale, sel ? COLOR.handle : KIND_COLOR[op.kind], 1);
        g.moveTo(wall.c[0], wall.c[1]).lineTo(wall.c[2], wall.c[3]);
      }
      for (const op of kinds.values()) {
        if (walled.has(op.id)) continue;
        const sel = op.id === this.selectedOpening;
        g.lineStyle((sel ? 4 : 3) * scale, sel ? COLOR.handle : KIND_COLOR[op.kind] ?? COLOR.bad, 1).drawCircle(op.at[0], op.at[1], 8 * scale);
      }
    }

    /** The opening tool's aim: where the opening would go (red when it doesn't fit). */
    #drawAim(g, scale) {
      const aim = this.gesture?.tool === "slide" ? this.gesture.aim : this.aimHover;
      if (!aim || aim.openingId) return;
      const kind = this.gesture?.tool === "slide" ? this.gesture.opening.kind : getPalette().kind;
      if (!aim.place) {
        g.lineStyle(6 * scale, COLOR.bad, 0.8).moveTo(...aim.wall[0]).lineTo(...aim.wall[1]);
        return;
      }
      g.lineStyle(8 * scale, KIND_COLOR[kind], 0.95).moveTo(...aim.place.a).lineTo(...aim.place.b);
    }

    #drawGesture() {
      const g = this.previewGfx.clear();
      this.label.text = "";
      const scale = 1 / (canvas.stage.scale.x || 1);
      this.#drawAim(g, scale);
      if (this.gesture?.tool === "transit") {
        const drawn = connectorFromDrag(this.gesture.start, this.gesture.end);
        if (drawn) {
          const [x0, y0, x1, y1] = drawn.rect;
          g.lineStyle(2 * scale, COLOR.shared, 1).beginFill(COLOR.shared, 0.12).drawRect(x0, y0, x1 - x0, y1 - y0).endFill();
          if (["stairs", "lift", "shaft"].includes(getPalette().transitKind)) g.lineStyle(3 * scale, COLOR.shared, 1).moveTo(...arrowOf(drawn.rect, drawn.dir)[0]).lineTo(...arrowOf(drawn.rect, drawn.dir)[1]);
        }
        return;
      }
      if (this.gesture?.tool === "chain" || (["move", "vertex"].includes(this.gesture?.tool) && isChain(this.gesture.room))) {
        const pts = this.gesture.tool === "chain" ? [...this.gesture.points, this.gesture.cursor].filter(Boolean) : this.#gestureOutline();
        if (pts.length) {
          g.lineStyle(5 * scale, COLOR.wall, 0.95).moveTo(...pts[0]);
          for (const p of pts.slice(1)) g.lineTo(...p);
        }
        return;
      }
      const outline = this.#gestureOutline();
      if (!outline || outline.length < 3) {
        if (this.gesture?.tool === "polygon" && this.gesture.points.length) {
          const pts = [...this.gesture.points, this.gesture.cursor].filter(Boolean);
          g.lineStyle(2 / (canvas.stage.scale.x || 1), COLOR.room, 1).moveTo(...pts[0]);
          for (const p of pts.slice(1)) g.lineTo(...p);
        }
        return;
      }
      const rooms = getRooms(canvas.scene).filter(r => !isChain(r) && (!this.gesture.roomId || r.id !== this.gesture.roomId));
      const { pieces, segments } = previewModel(rooms, { points: outline, levels: currentLevels() });
      g.beginFill(COLOR.room, 0.22);
      for (const p of pieces) for (const ring of [p.outer, ...p.holes]) g.drawPolygon(ring.flat());
      g.endFill();
      for (const s of segments) {
        g.lineStyle(5 * scale, s.shared ? COLOR.shared : COLOR.wall, 0.95).moveTo(...s.a).lineTo(...s.b);
      }
      if (!pieces.length) {
        g.lineStyle(2 * scale, 0xff5555, 0.9).drawPolygon(outline.flat());
      }
      if (this.gesture.tool === "rect") this.#label(outline);
    }

    #label(outline) {
      const xs = outline.map(p => p[0]);
      const ys = outline.map(p => p[1]);
      const { size, distance, units } = canvas.scene.grid;
      const fmt = px => `${Math.round((px / size) * distance * 100) / 100}${units ? ` ${units}` : ""}`;
      this.label.text = `${fmt(Math.max(...xs) - Math.min(...xs))} × ${fmt(Math.max(...ys) - Math.min(...ys))}`;
      this.label.position.set((Math.min(...xs) + Math.max(...xs)) / 2, Math.min(...ys) - 8);
      this.label.scale.set(1 / (canvas.stage.scale.x || 1));
    }

    #gestureOutline() {
      const g = this.gesture;
      if (!g) return null;
      if (g.tool === "rect") return g.end[0] !== g.start[0] && g.end[1] !== g.start[1] ? rectPoints(...g.start, ...g.end) : null;
      if (g.tool === "polygon") return g.cursor ? [...g.points, g.cursor] : g.points;
      if (g.tool === "move") {
        const [dx, dy] = this.#moveDelta();
        return g.room.source.points.map(([x, y]) => [x + dx, y + dy]);
      }
      if (g.tool === "vertex") return this.#reshaped();
      return null;
    }

    #snap(point, event) {
      return snapPoint(point, { ...(this.#ctx ?? snapContext()), free: Boolean(event?.shiftKey) }).point;
    }

    #moveDelta() {
      const g = this.gesture;
      const anchor = g.room.source.points[0];
      const raw = [anchor[0] + g.current[0] - g.origin[0], anchor[1] + g.current[1] - g.origin[1]];
      const to = this.#snap(raw, g.event);
      return [to[0] - anchor[0], to[1] - anchor[1]];
    }

    #reshaped() {
      const g = this.gesture;
      const to = this.#snap(g.current, g.event);
      if (g.room.source.kind === "rect" && !g.free) return dragRectCorner(g.room.source.points, g.index, to);
      // Polygons and chains: only the grabbed point moves.
      return g.room.source.points.map((p, i) => (i === g.index ? to : p));
    }

    /* ---------------- events ---------------- */

    /** A gesture built from clicks (polygon corners, chain points) — drags must not end it. */
    #clicking() {
      return ["polygon", "chain"].includes(this.gesture?.tool);
    }

    _onDragLeftStart(event) {
      if (!isGM() || this.#clicking()) return;
      const tool = activeTool();
      const raw = dragOrigin(event);
      const key = levelKey({ levels: currentLevels() });
      if (tool === "rect" || tool === "transit") {
        this.#ctx = snapContext();
        const p = this.#snap(raw, event);
        this.gesture = { tool, start: p, end: p };
      } else if (tool === "opening") {
        const rooms = getRooms(canvas.scene);
        const id = openingAt(rooms, raw, key);
        const found = id && findOpening(rooms, id);
        if (!found) return;
        this.selectedOpening = id;
        this.aimHover = null;
        this.gesture = { tool: "slide", opening: found.opening, roomId: found.room.id, aim: null };
      } else if (tool === "edit") {
        const rooms = getRooms(canvas.scene);
        const hit = selectedHandle(rooms, this.selected, raw, key);
        if (hit) {
          const { room: sel, index } = hit;
          this.#ctx = snapContext(sel.id);
          // A rectangle's corner keeps it a rectangle; with Alt only that corner moves.
          const free = Boolean(event.altKey ?? event.nativeEvent?.altKey);
          this.gesture = { tool: "vertex", room: sel, roomId: sel.id, index, free, current: eventPoint(event), event };
          return;
        }
        const id = pickAt(rooms, raw, key);
        if (!id) return;
        this.selected = id;
        this.#ctx = snapContext(id);
        this.gesture = { tool: "move", room: rooms.find(r => r.id === id), roomId: id, origin: raw, current: eventPoint(event), event };
      }
      this.refresh();
    }

    _onDragLeftMove(event) {
      const g = this.gesture;
      if (!g || this.#clicking()) return;
      const raw = eventPoint(event);
      if (g.tool === "rect" || g.tool === "transit") g.end = this.#snap(raw, event);
      else if (g.tool === "slide") {
        // An opening slides along the walls of its own room, at any distance.
        g.aim = aimOpening(getRooms(canvas.scene), raw, { width: g.opening.width, roomId: g.roomId, tol: Infinity });
      } else if (g.tool === "move" || g.tool === "vertex") {
        g.current = raw;
        g.event = event;
      }
      this.#scheduleDraw();
    }

    async _onDragLeftDrop(event) {
      const g = this.gesture;
      // A click that turned into a drag while placing polygon corners must not end the polygon.
      if (!g || this.#clicking()) return;
      this._onDragLeftMove(event);
      try {
        if (g.tool === "rect") {
          const outline = this.#gestureOutline();
          if (outline) await addRoom(canvas.scene, { kind: "rect", points: outline, levels: currentLevels() });
        } else if (g.tool === "transit") {
          await this.#placeConnector(g.start, g.end);
        } else if (g.tool === "slide") {
          if (g.aim?.place) await updateOpening(canvas.scene, g.roomId, g.opening.id, { at: g.aim.place.at });
        } else if (g.tool === "move") {
          const [dx, dy] = this.#moveDelta();
          if (dx || dy) await moveRoom(canvas.scene, g.roomId, dx, dy);
        } else if (g.tool === "vertex") {
          const kind = g.room.source.kind === "rect" && g.free ? "polygon" : undefined;
          await reshapeRoom(canvas.scene, g.roomId, this.#reshaped(), { kind });
        }
      } catch (err) {
        console.error(`${LOG_PREFIX} Room operation failed.`, err);
      }
      this.gesture = null;
      this.#ctx = null;
      this.refresh();
    }

    _onDragLeftCancel(event) {
      if (!this.#clicking()) this.gesture = null;
      this.#ctx = null;
      this.refresh();
    }

    async _onClickLeft(event) {
      if (!isGM()) return;
      const tool = activeTool();
      const raw = eventPoint(event);
      const key = levelKey({ levels: currentLevels() });
      if (tool === "polygon" || tool === "chain") {
        this.#ctx ??= snapContext();
        const p = this.#snap(raw, event);
        const g = (this.gesture ??= { tool, points: [], cursor: null });
        const first = g.points[0];
        if (tool === "polygon" && first && g.points.length >= 3 && Math.hypot(p[0] - first[0], p[1] - first[1]) <= canvas.grid.size / 4) {
          this.#finishPolygon();
          return;
        }
        g.points.push(p);
      } else if (tool === "opening") {
        const rooms = getRooms(canvas.scene);
        const id = openingAt(rooms, raw, key);
        if (id) this.selectedOpening = id;
        else {
          this.selectedOpening = null;
          const { width, kind, double } = getPalette();
          const aim = aimOpening(rooms, raw, { width });
          if (aim?.plain && aim.place) {
            try {
              await cutWall(canvas.scene, { wallId: aim.plain, point: raw, kind, width, double: width !== 1 && double, gridSize: canvas.grid.size, snap: openingSnap() });
            } catch (err) {
              console.error(`${LOG_PREFIX} The wall could not be cut.`, err);
            }
          } else if (aim?.place) {
            try {
              const op = await addOpening(canvas.scene, aim.roomId, { kind, width, double: kind === "door" && width !== 1 && double, at: aim.place.at, level: currentLevels()[0] ?? null });
              this.selectedOpening = op?.id ?? null;
            } catch (err) {
              console.error(`${LOG_PREFIX} Opening could not be added.`, err);
            }
          } else if (aim) ui.notifications.warn(game.i18n.localize("WOW.Opening.NoFit"));
        }
      } else if (tool === "edit") {
        const rooms = getRooms(canvas.scene);
        // Keep the selected corner armed even when the press is outside the polygon
        // or inside an adjacent room. The subsequent drag will reshape that corner.
        if (!selectedHandle(rooms, this.selected, raw, key)) {
          this.selected = pickAt(rooms, raw, key);
        }
      } else if (tool === "transit") {
        this.selectedConnector = connectorAt(raw)?.id ?? null;
        refreshPalette("transit");
      } else if (tool === "floor" && canvas.level) {
        const tol = handleTolerance();
        const hit = floorSuggestion()
          .rooms.filter(r => (isChain(r) ? onPolyline(r.source.points, raw, tol) : insideOutline(r.source.points, raw)))
          .sort((a, b) => b.order - a.order)[0];
        if (hit) await copyRoomsToLevel(canvas.scene, [hit.id], canvas.level.id);
      }
      this.refresh();
    }

    _onClickLeft2(event) {
      const tool = activeTool();
      if (tool === "chain" && this.gesture?.tool === "chain") return this.#finishChain();
      if (tool === "opening" && this.selectedOpening) {
        return Hooks.callAll(`${MODULE_ID}.openingDoubleClick`, canvas.scene, this.selectedOpening);
      }
      if (tool !== "edit" || !this.selected) return;
      Hooks.callAll(`${MODULE_ID}.roomDoubleClick`, canvas.scene, this.selected);
    }

    _onClickRight(event) {
      if (this.gesture?.tool === "chain") {
        if (this.gesture.points.length >= 2) this.#finishChain();
        else this.#cancel();
        return;
      }
      if (this.gesture?.tool !== "polygon") return;
      if (this.gesture.points.length >= 3) this.#finishPolygon();
      else this.#cancel();
    }

    #pointerMove(event) {
      if (this.#clicking()) {
        this.gesture.cursor = this.#snap(eventPoint(event), event);
        this.#scheduleDraw();
        return;
      }
      if (activeTool() !== "opening" || this.gesture) {
        if (this.aimHover) {
          this.aimHover = null;
          this.#scheduleDraw();
        }
        return;
      }
      // Aimed once per frame (in #scheduleDraw), not on every pointer event.
      this.#aimPoint = eventPoint(event);
      this.#scheduleDraw();
    }

    #updateHover() {
      if (!this.#aimPoint) return;
      const raw = this.#aimPoint;
      this.#aimPoint = null;
      const rooms = getRooms(canvas.scene);
      const openingId = openingAt(rooms, raw, levelKey({ levels: currentLevels() }));
      this.aimHover = openingId ? { openingId } : aimOpening(rooms, raw, { width: getPalette().width });
    }

    async #finishPolygon() {
      const points = this.gesture?.points ?? [];
      this.gesture = null;
      this.#ctx = null;
      if (points.length >= 3) {
        try {
          await addRoom(canvas.scene, { kind: "polygon", points, levels: currentLevels() });
        } catch (err) {
          console.error(`${LOG_PREFIX} Room operation failed.`, err);
        }
      }
      this.refresh();
    }

    async #finishChain() {
      const points = this.gesture?.points ?? [];
      this.gesture = null;
      this.#ctx = null;
      if (points.length >= 2) {
        try {
          await addChain(canvas.scene, { points, levels: currentLevels(), preset: getPalette().preset });
        } catch (err) {
          console.error(`${LOG_PREFIX} Chain could not be added.`, err);
        }
      }
      this.refresh();
    }

    #cancel() {
      this.gesture = null;
      this.#ctx = null;
      this.refresh();
    }

    _onDismissKey(event) {
      if (this.gesture) this.#cancel();
      else if (this.selected || this.selectedOpening) {
        this.selected = null;
        this.selectedOpening = null;
        this.refresh();
      } else return false;
      return true;
    }

    _onDeleteKey(event) {
      if (!isGM()) return false;
      if (activeTool() === "transit" && this.selectedConnector) {
        const id = this.selectedConnector;
        this.selectedConnector = null;
        deleteConnector(canvas.scene, id).then(() => this.refresh());
        return true;
      }
      if (activeTool() === "opening" && this.selectedOpening) {
        const found = findOpening(getRooms(canvas.scene), this.selectedOpening);
        this.selectedOpening = null;
        if (found) deleteOpening(canvas.scene, found.room.id, found.opening.id).then(() => this.refresh());
        return true;
      }
      if (!this.selected) return false;
      const id = this.selected;
      this.selected = null;
      deleteRoom(canvas.scene, id).then(() => this.refresh());
      return true;
    }

    _onUndoKey(event) {
      if (!isGM()) return false;
      undo(canvas.scene).then(done => {
        if (!done) ui.notifications.info(game.i18n.localize("WOW.Controls.NothingToUndo"));
        this.refresh();
      });
      return true;
    }
  };
  return LayerClass;
}
