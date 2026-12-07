import { LOG_PREFIX, MODULE_ID } from "../core/constants.js";
import { rectPoints } from "../geometry/shapes.js";
import { snapPoint } from "../geometry/snapping.js";
import { computeShapes, levelKey } from "../rooms/layout.js";
import { hasLevels } from "../rooms/rebuild.js";
import { addRoom, deleteRoom, getRooms, moveRoom, reshapeRoom } from "../rooms/room-store.js";
import { undo } from "../rooms/undo.js";
import { dragRectCorner, previewModel, roomAt } from "./preview.js";

/**
 * The Weaver canvas layer: drawing rooms (rectangle, polygon) and selecting, moving and
 * reshaping them. Built on first use so Foundry's canvas classes are surely loaded.
 */

const COLOR = { room: 0x5fcfc2, wall: 0xe8eeec, shared: 0xffc857, handle: 0xffffff, selected: 0x5fcfc2 };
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
    #ctx = null;
    #onMove = null;
    #onKey = null;
    #frame = null;

    /** Redraw the gesture at most once per animation frame (pointer moves come faster). */
    #scheduleDraw() {
      if (this.#frame) return;
      const raf = globalThis.requestAnimationFrame ?? (fn => setTimeout(fn, 16));
      this.#frame = raf(() => {
        this.#frame = null;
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
        if (event.key !== "Enter" || this.gesture?.tool !== "polygon") return;
        if (event.target?.closest?.("input, textarea, [contenteditable]")) return;
        event.preventDefault();
        this.#finishPolygon();
      };
      document.addEventListener("keydown", this.#onKey);
      this.refresh();
    }

    _deactivate() {
      if (this.#onMove) canvas.stage.off("pointermove", this.#onMove);
      if (this.#onKey) document.removeEventListener("keydown", this.#onKey);
      this.gesture = null;
      this.selected = null;
      this.roomsGfx?.clear();
      this.previewGfx?.clear();
      if (this.label) this.label.text = "";
    }

    /* ---------------- drawing ---------------- */

    /** Redraw the room outlines of the viewed level and the current gesture. */
    refresh() {
      if (!this.roomsGfx) return;
      const g = this.roomsGfx.clear();
      const key = levelKey({ levels: currentLevels() });
      const rooms = getRooms(canvas.scene).filter(r => levelKey(r) === key);
      const shapes = computeShapes(rooms);
      const scale = 1 / (canvas.stage.scale.x || 1);
      for (const room of rooms) {
        const isSel = room.id === this.selected;
        for (const piece of shapes.get(room.id) ?? []) {
          g.lineStyle(isSel ? 3 * scale : 1.5 * scale, COLOR.room, isSel ? 1 : 0.6);
          g.beginFill(COLOR.room, isSel ? 0.18 : 0.06);
          for (const ring of [piece.outer, ...piece.holes]) g.drawPolygon(ring.flat());
          g.endFill();
        }
        if (isSel) {
          g.lineStyle(1.5 * scale, 0x000000, 0.8).beginFill(COLOR.handle, 1);
          for (const [x, y] of room.source.points) g.drawCircle(x, y, 6 * scale);
          g.endFill();
        }
      }
      this.#drawGesture();
    }

    #drawGesture() {
      const g = this.previewGfx.clear();
      this.label.text = "";
      const outline = this.#gestureOutline();
      if (!outline || outline.length < 3) {
        if (this.gesture?.tool === "polygon" && this.gesture.points.length) {
          const pts = [...this.gesture.points, this.gesture.cursor].filter(Boolean);
          g.lineStyle(2 / (canvas.stage.scale.x || 1), COLOR.room, 1).moveTo(...pts[0]);
          for (const p of pts.slice(1)) g.lineTo(...p);
        }
        return;
      }
      const scale = 1 / (canvas.stage.scale.x || 1);
      const rooms = getRooms(canvas.scene).filter(r => !this.gesture.roomId || r.id !== this.gesture.roomId);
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
      return g.room.source.points.map((p, i) => (i === g.index ? to : p));
    }

    /* ---------------- events ---------------- */

    _onDragLeftStart(event) {
      if (!isGM() || this.gesture?.tool === "polygon") return;
      const tool = activeTool();
      const raw = dragOrigin(event);
      if (tool === "rect") {
        this.#ctx = snapContext();
        const p = this.#snap(raw, event);
        this.gesture = { tool: "rect", start: p, end: p };
      } else if (tool === "edit") {
        const rooms = getRooms(canvas.scene);
        const sel = rooms.find(r => r.id === this.selected);
        const tol = handleTolerance();
        let index = -1;
        let best = Infinity;
        for (const [i, [x, y]] of (sel?.source.points ?? []).entries()) {
          const d = Math.hypot(x - raw[0], y - raw[1]);
          if (d <= tol && d < best) [index, best] = [i, d];
        }
        if (sel && index >= 0) {
          this.#ctx = snapContext(sel.id);
          // A rectangle's corner keeps it a rectangle; with Alt only that corner moves.
          const free = Boolean(event.altKey ?? event.nativeEvent?.altKey);
          this.gesture = { tool: "vertex", room: sel, roomId: sel.id, index, free, current: eventPoint(event), event };
          return;
        }
        const id = roomAt(rooms, raw, levelKey({ levels: currentLevels() }));
        if (!id) return;
        this.selected = id;
        this.#ctx = snapContext(id);
        this.gesture = { tool: "move", room: rooms.find(r => r.id === id), roomId: id, origin: raw, current: eventPoint(event), event };
      }
      this.refresh();
    }

    _onDragLeftMove(event) {
      const g = this.gesture;
      if (!g || g.tool === "polygon") return;
      const raw = eventPoint(event);
      if (g.tool === "rect") g.end = this.#snap(raw, event);
      else if (g.tool === "move" || g.tool === "vertex") {
        g.current = raw;
        g.event = event;
      }
      this.#scheduleDraw();
    }

    async _onDragLeftDrop(event) {
      const g = this.gesture;
      // A click that turned into a drag while placing polygon corners must not end the polygon.
      if (!g || g.tool === "polygon") return;
      this._onDragLeftMove(event);
      try {
        if (g.tool === "rect") {
          const outline = this.#gestureOutline();
          if (outline) await addRoom(canvas.scene, { kind: "rect", points: outline, levels: currentLevels() });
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
      if (this.gesture?.tool !== "polygon") this.gesture = null;
      this.#ctx = null;
      this.refresh();
    }

    _onClickLeft(event) {
      if (!isGM()) return;
      const tool = activeTool();
      const raw = eventPoint(event);
      if (tool === "polygon") {
        this.#ctx ??= snapContext();
        const p = this.#snap(raw, event);
        const g = (this.gesture ??= { tool: "polygon", points: [], cursor: null });
        const first = g.points[0];
        if (first && g.points.length >= 3 && Math.hypot(p[0] - first[0], p[1] - first[1]) <= canvas.grid.size / 4) {
          this.#finishPolygon();
          return;
        }
        g.points.push(p);
      } else if (tool === "edit") {
        this.selected = roomAt(getRooms(canvas.scene), raw, levelKey({ levels: currentLevels() }));
      }
      this.refresh();
    }

    _onClickLeft2(event) {
      if (activeTool() !== "edit" || !this.selected) return;
      Hooks.callAll(`${MODULE_ID}.roomDoubleClick`, canvas.scene, this.selected);
    }

    _onClickRight(event) {
      if (this.gesture?.tool !== "polygon") return;
      if (this.gesture.points.length >= 3) this.#finishPolygon();
      else this.#cancel();
    }

    #pointerMove(event) {
      if (this.gesture?.tool !== "polygon") return;
      this.gesture.cursor = this.#snap(eventPoint(event), event);
      this.#scheduleDraw();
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

    #cancel() {
      this.gesture = null;
      this.#ctx = null;
      this.refresh();
    }

    _onDismissKey(event) {
      if (this.gesture) this.#cancel();
      else if (this.selected) {
        this.selected = null;
        this.refresh();
      } else return false;
      return true;
    }

    _onDeleteKey(event) {
      if (!isGM() || !this.selected) return false;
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
