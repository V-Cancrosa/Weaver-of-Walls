/**
 * The drawing at the top of the guide window: a small sheet you can really draft on.
 * It follows the module's own rules in miniature. Drag to draw a room: it goes around the
 * rooms that are there, or carves a cavity when drawn inside one. Click a wall to cut a
 * door. Walls between neighbours exist once.
 *
 * The model (createPlan and friends) is pure; mountDraft() draws it on a 2D canvas.
 */

export const PLAN_SIZE = 12;

export function createPlan(size = PLAN_SIZE) {
  return { size, cells: new Map(), doors: new Set(), nextId: 1 };
}

const cellKey = (x, y) => `${x},${y}`;

/** The cells a room drawn from one cell to another would get. */
export function roomCells(plan, a, b) {
  const clamp = v => Math.min(plan.size - 1, Math.max(0, v));
  const [x0, x1] = [clamp(Math.min(a.x, b.x)), clamp(Math.max(a.x, b.x))];
  const [y0, y1] = [clamp(Math.min(a.y, b.y)), clamp(Math.max(a.y, b.y))];
  const all = [];
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) all.push(cellKey(x, y));
  const owners = new Set(all.map(k => plan.cells.get(k)));
  // Fully inside a single, larger room: a cavity. Otherwise the new room goes around.
  if (owners.size === 1 && !owners.has(undefined)) {
    const [owner] = owners;
    const total = [...plan.cells.values()].filter(id => id === owner).length;
    return total > all.length ? all : [];
  }
  return all.filter(k => !plan.cells.has(k));
}

/** Draw a room; returns its id, or null when nothing is left of it. */
export function addRoom(plan, a, b) {
  const cells = roomCells(plan, a, b);
  if (!cells.length) return null;
  const id = plan.nextId++;
  for (const k of cells) plan.cells.set(k, id);
  const walls = new Set(wallEdges(plan).map(e => e.key));
  for (const door of plan.doors) if (!walls.has(door)) plan.doors.delete(door);
  return id;
}

/**
 * Every wall as grid edges { key, x, y, dir }: dir "h" runs from (x,y) to (x+1,y),
 * "v" from (x,y) to (x,y+1).
 */
export function wallEdges(plan) {
  const edges = [];
  const at = (x, y) => plan.cells.get(cellKey(x, y));
  for (let y = 0; y <= plan.size; y++) for (let x = 0; x <= plan.size; x++) {
    if (at(x, y) !== at(x, y - 1)) edges.push({ key: `h:${x},${y}`, x, y, dir: "h" });
    if (at(x, y) !== at(x - 1, y)) edges.push({ key: `v:${x},${y}`, x, y, dir: "v" });
  }
  return edges;
}

/** Cut a door into a wall, or wall it up again. */
export function toggleDoor(plan, key) {
  if (!wallEdges(plan).some(e => e.key === key)) return false;
  if (!plan.doors.delete(key)) plan.doors.add(key);
  return true;
}

/** What the drafter draws by itself when the window opens. */
const OPENING = [
  { room: [{ x: 3, y: 2 }, { x: 7, y: 5 }] },
  { room: [{ x: 6, y: 4 }, { x: 10, y: 8 }] },
  { room: [{ x: 2, y: 6 }, { x: 5, y: 9 }] },
  { room: [{ x: 4, y: 2 }, { x: 5, y: 3 }] },
  { door: "h:8,9" },
  { door: "v:6,7" },
  { door: "h:4,4" }
];

const INK = "214,244,242";
const TEAL = "95,214,204";
const LAMP = "255,205,112";
const ease = t => 1 - (1 - t) ** 3;
const span = (t, from, length) => Math.min(1, Math.max(0, (t - from) / length));

/**
 * @param {HTMLCanvasElement} canvas
 * @param {object} options
 * @param {boolean} options.reduced  finished drawing at once, no movement
 */
export function mountDraft(canvas, { reduced = false } = {}) {
  const ctx = canvas.getContext("2d");
  let plan = createPlan();
  const born = new Map();
  const cut = new Map();
  let view = { w: 0, h: 0, u: 20, ox: 0, oy: 0 };
  let frame = 0, dead = false, script = [], busyUntil = 0, pointer = null, drag = null, pen = null, demo = null;

  const now = () => performance.now();
  const project = (x, y, z = 0) => [view.ox + (x - y) * view.u, view.oy + (x + y) * view.u * 0.5 - z * view.u];
  const unproject = (sx, sy) => {
    const a = (sx - view.ox) / view.u, b = (sy - view.oy) / (view.u * 0.5);
    return { x: (a + b) / 2, y: (b - a) / 2 };
  };
  const toCell = p => ({ x: Math.floor(p.x), y: Math.floor(p.y) });
  const inside = c => c.x >= 0 && c.y >= 0 && c.x < plan.size && c.y < plan.size;

  function measure() {
    const ratio = Math.min(window.devicePixelRatio || 1, 2);
    const w = canvas.clientWidth, h = canvas.clientHeight;
    if (canvas.width !== Math.round(w * ratio) || canvas.height !== Math.round(h * ratio)) {
      canvas.width = Math.round(w * ratio);
      canvas.height = Math.round(h * ratio);
    }
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    const u = Math.min((h - 34) / (plan.size + 0.6), w / (plan.size * 2.1));
    view = { w, h, u, ox: w > 560 ? w - u * plan.size - 22 : w / 2, oy: h - 12 - u * plan.size };
  }

  function path(points, close = true) {
    ctx.beginPath();
    points.forEach((p, i) => (i ? ctx.lineTo(...p) : ctx.moveTo(...p)));
    if (close) ctx.closePath();
  }

  function drawSheet() {
    ctx.clearRect(0, 0, view.w, view.h);
    ctx.lineWidth = 1;
    for (let i = 0; i <= plan.size; i++) {
      ctx.strokeStyle = `rgba(${TEAL},${i % 4 ? 0.13 : 0.3})`;
      path([project(i, 0), project(i, plan.size)], false); ctx.stroke();
      path([project(0, i), project(plan.size, i)], false); ctx.stroke();
    }
    // Registration ticks at the corners of the drafting area.
    ctx.strokeStyle = `rgba(${INK},.6)`;
    for (const [x, y] of [[0, 0], [plan.size, 0], [0, plan.size], [plan.size, plan.size]]) {
      const [sx, sy] = project(x, y);
      path([[sx - 6, sy], [sx + 6, sy]], false); ctx.stroke();
      path([[sx, sy - 6], [sx, sy + 6]], false); ctx.stroke();
    }
  }

  function drawFloors(t) {
    for (const [k, id] of plan.cells) {
      const [x, y] = k.split(",").map(Number);
      const grown = ease(span(t, (born.get(id) ?? 0) + 350, 700));
      path([project(x, y), project(x + 1, y), project(x + 1, y + 1), project(x, y + 1)]);
      ctx.fillStyle = `rgba(${TEAL},${(0.10 + 0.05 * (id % 3)) * grown})`;
      ctx.fill();
    }
  }

  /** Lamplight falling through a door on both floors. */
  function drawLight(edge, amount) {
    const horizontal = edge.dir === "h";
    for (const side of [1, -1]) {
      const reach = side === 1 ? 2.5 : 1.3;
      const at = (along, away) => horizontal ? project(edge.x + along, edge.y + away * side) : project(edge.x + away * side, edge.y + along);
      const from = at(0.5, 0), to = at(0.5, reach);
      const glow = ctx.createLinearGradient(...from, ...to);
      glow.addColorStop(0, `rgba(${LAMP},${0.62 * amount})`);
      glow.addColorStop(1, `rgba(${LAMP},0)`);
      path([at(0.12, 0), at(0.88, 0), at(1.55, reach), at(-0.55, reach)]);
      ctx.fillStyle = glow;
      ctx.fill();
    }
  }

  function slab(edge, from, to, z0, z1, tone, end = true) {
    const half = 0.085, horizontal = edge.dir === "h";
    const p = (along, across, z) => horizontal ? project(edge.x + along, edge.y + across, z) : project(edge.x + across, edge.y + along, z);
    // The two faces turned to the viewer, then the top.
    path([p(from, half, z0), p(to, half, z0), p(to, half, z1), p(from, half, z1)]);
    const [, yTop] = p(from, half, z1), [, yLow] = p(from, half, z0);
    const face = ctx.createLinearGradient(0, yTop, 0, Math.max(yLow, yTop + 1));
    const deep = horizontal ? [18, 84, 92] : [12, 62, 72];
    face.addColorStop(0, `rgba(${deep.map(v => v + 34).join(",")},1)`);
    face.addColorStop(1, `rgba(${deep.join(",")},1)`);
    ctx.fillStyle = face;
    ctx.fill();
    if (end) {
      path([p(to, -half, z0), p(to, half, z0), p(to, half, z1), p(to, -half, z1)]);
      ctx.fillStyle = "rgb(20,92,100)";
      ctx.fill();
    }
    path([p(from, -half, z1), p(to, -half, z1), p(to, half, z1), p(from, half, z1)]);
    ctx.fillStyle = tone;
    ctx.fill();
  }

  function drawWall(edge, t, hovered) {
    const id = Math.max(...neighbours(edge).map(n => n ?? 0));
    const start = born.get(id) ?? 0;
    const drawn = span(t, start + (edge.x + edge.y) * 14, 260);
    const up = ease(span(t, start + 420 + (edge.x + edge.y) * 26, 520));
    if (drawn <= 0) return;
    const [ax, ay, bx, by] = edge.dir === "h" ? [edge.x, edge.y, edge.x + 1, edge.y] : [edge.x, edge.y, edge.x, edge.y + 1];
    if (up <= 0) {
      ctx.strokeStyle = `rgba(${INK},.95)`;
      ctx.lineWidth = 1.6;
      path([project(ax, ay), project(ax + (bx - ax) * drawn, ay + (by - ay) * drawn)], false);
      ctx.stroke();
      return;
    }
    const tall = 1.15 * up;
    const tone = hovered ? "rgb(255,214,132)" : `rgb(${INK})`;
    if (!plan.doors.has(edge.key)) return slab(edge, -0.085, 1.085, 0, tall, tone, !goesOn(edge));
    const open = ease(span(t, cut.get(edge.key) ?? 0, 520));
    const jamb = 0.5 - 0.36 * open;
    const lintel = tall * (1 - 0.16);
    slab(edge, -0.085, jamb, 0, tall, tone);
    if (open > 0) {
      const horizontal = edge.dir === "h";
      const p = (along, z) => horizontal ? project(edge.x + along, edge.y, z) : project(edge.x, edge.y + along, z);
      path([p(jamb, 0), p(1 - jamb, 0), p(1 - jamb, lintel), p(jamb, lintel)]);
      const [, y1] = p(0.5, lintel), [, y0] = p(0.5, 0);
      const glow = ctx.createLinearGradient(0, y1, 0, y0);
      glow.addColorStop(0, `rgba(${LAMP},${0.38 * open})`);
      glow.addColorStop(1, `rgba(${LAMP},${0.85 * open})`);
      ctx.fillStyle = glow;
      ctx.fill();
      ctx.strokeStyle = `rgba(255,236,190,${0.95 * open})`;
      ctx.lineWidth = 1.5;
      path([p(jamb, 0), p(jamb, lintel), p(1 - jamb, lintel), p(1 - jamb, 0)], false);
      ctx.stroke();
    }
    slab(edge, 1 - jamb, 1.085, 0, tall, tone, !goesOn(edge));
    slab(edge, jamb, 1 - jamb, lintel, tall, tone);
  }

  /** Does another wall carry straight on from this one's far end? */
  function goesOn(edge) {
    const next = edge.dir === "h" ? { ...edge, x: edge.x + 1 } : { ...edge, y: edge.y + 1 };
    const [a, b] = neighbours(next);
    return a !== b;
  }

  function neighbours(edge) {
    const other = edge.dir === "h" ? [edge.x, edge.y - 1] : [edge.x - 1, edge.y];
    return [plan.cells.get(cellKey(edge.x, edge.y)), plan.cells.get(cellKey(...other))];
  }

  /** The room being drawn: its cells, its outline in thread and its measurements. */
  function drawSketch(a, b) {
    const cells = roomCells(plan, a, b);
    for (const k of cells) {
      const [x, y] = k.split(",").map(Number);
      path([project(x, y), project(x + 1, y), project(x + 1, y + 1), project(x, y + 1)]);
      ctx.fillStyle = `rgba(${LAMP},.20)`;
      ctx.fill();
    }
    const x0 = Math.min(a.x, b.x), x1 = Math.max(a.x, b.x) + 1, y0 = Math.min(a.y, b.y), y1 = Math.max(a.y, b.y) + 1;
    ctx.strokeStyle = `rgb(${LAMP})`;
    ctx.lineWidth = 1.6;
    ctx.setLineDash([6, 4]);
    path([project(x0, y0), project(x1, y0), project(x1, y1), project(x0, y1)]);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = `rgb(${INK})`;
    ctx.font = '700 13px "Courier Prime", monospace';
    ctx.textAlign = "center";
    const [lx, ly] = project((x0 + x1) / 2, y1 + 0.75), [rx, ry] = project(x1 + 0.75, (y0 + y1) / 2);
    ctx.fillText(String(x1 - x0), lx, ly + 4);
    ctx.fillText(String(y1 - y0), rx, ry + 4);
  }

  /** The drafter's pencil, its tip on the sheet. */
  function drawPencil([x, y]) {
    ctx.save();
    ctx.translate(x, y);
    ctx.fillStyle = "rgba(0,0,0,.28)";
    ctx.beginPath(); ctx.ellipse(17, 1, 20, 3, -0.12, 0, 7); ctx.fill();
    ctx.rotate(-0.95);
    const wood = [["#e8c792", 0, 13, 0, 4.2], ["#d9932f", 13, 62, 4.2, 4.2], ["#c8ced0", 62, 69, 4.4, 4.4], ["#c9695a", 69, 77, 4.2, 3.8]];
    for (const [color, from, to, r0, r1] of wood) {
      path([[from, -r0], [to, -r1], [to, r1], [from, r0]]); ctx.fillStyle = color; ctx.fill();
    }
    path([[13, -4.2], [62, -4.2], [62, -1.4], [13, -1.4]]); ctx.fillStyle = "rgba(255,236,180,.45)"; ctx.fill();
    path([[13, 1.8], [62, 1.8], [62, 4.2], [13, 4.2]]); ctx.fillStyle = "rgba(70,30,0,.32)"; ctx.fill();
    path([[0, 0], [4.5, -1.5], [4.5, 1.5]]); ctx.fillStyle = "#1b2326"; ctx.fill();
    ctx.restore();
  }

  /** The wall under the pointer, if any (looked up at the foot and at half height). */
  function wallAt(sx, sy) {
    let best = null, reach = view.u * 0.62;
    for (const edge of wallEdges(plan)) {
      const mid = edge.dir === "h" ? [edge.x + 0.5, edge.y] : [edge.x, edge.y + 0.5];
      for (const z of [0.2, 0.6, 1.05]) {
        const [x, y] = project(...mid, z);
        const d = Math.hypot(x - sx, y - sy) - z * 0.01;
        if (d < reach) { reach = d; best = edge; }
      }
    }
    return best;
  }

  function draw() {
    frame = 0;
    if (dead) return;
    const t = now();
    runDemo(t);
    measure();
    if (!view.w) return;
    drawSheet();
    drawFloors(t);
    const edges = wallEdges(plan).sort((p, q) => (p.x + p.y + (p.dir === "h" ? 0.5 : 0.49)) - (q.x + q.y + (q.dir === "h" ? 0.5 : 0.49)));
    for (const edge of edges) if (plan.doors.has(edge.key)) drawLight(edge, ease(span(t, (cut.get(edge.key) ?? 0) + 200, 700)));
    const hovered = pointer && !drag && !demo ? wallAt(pointer.x, pointer.y)?.key : null;
    for (const edge of edges) drawWall(edge, t, edge.key === hovered);
    if (drag?.moved) drawSketch(drag.from, drag.to);
    if (demo?.sketch) drawSketch(demo.sketch[0], demo.sketch[1]);
    if (pen) drawPencil(pen);
    if (demo || t < busyUntil) request();
  }
  function request() { if (!frame && !dead) frame = requestAnimationFrame(draw); }

  function place(a, b) {
    const id = addRoom(plan, a, b);
    if (id === null) return;
    born.set(id, reduced ? -1e5 : now());
    busyUntil = now() + 1700;
    request();
  }
  function door(key) {
    if (!toggleDoor(plan, key)) return;
    cut.set(key, reduced ? -1e5 : now());
    busyUntil = Math.max(busyUntil, now() + 1000);
    request();
  }

  /** The opening demonstration, one move at a time. */
  function runDemo(t) {
    if (!demo) return;
    const move = script[0];
    if (!move) { demo = null; pen = null; return; }
    demo.start ??= t;
    const k = t - demo.start;
    if (move.room) {
      const [a, b] = move.room, s = ease(span(k, 120, 620));
      const to = { x: a.x + (b.x + 1 - a.x) * s, y: a.y + (b.y + 1 - a.y) * s };
      pen = project(to.x, to.y);
      demo.sketch = [a, { x: Math.max(a.x, Math.ceil(to.x) - 1), y: Math.max(a.y, Math.ceil(to.y) - 1) }];
      if (k < 820) return;
      demo.sketch = null;
      place(a, b);
    } else {
      const [dir, at] = move.door.split(":"), [x, y] = at.split(",").map(Number);
      const goal = project(x + (dir === "h" ? 0.5 : 0), y + (dir === "v" ? 0.5 : 0), 0.6);
      demo.from ??= pen ?? goal;
      const s = ease(span(k, 0, 380));
      pen = [demo.from[0] + (goal[0] - demo.from[0]) * s, demo.from[1] + (goal[1] - demo.from[1]) * s];
      if (k < 480) return;
      door(move.door);
    }
    script.shift();
    demo = { start: t + (move.room ? 180 : 60) };
  }

  /** Finish whatever the demonstration still had to draw: the user has taken the pencil. */
  function endDemo() {
    if (!demo) return;
    demo = null;
    pen = null;
    for (const move of script) move.room ? place(...move.room) : door(move.door);
    script = [];
  }

  const local = event => {
    const box = canvas.getBoundingClientRect();
    return { x: (event.clientX - box.left) * (canvas.clientWidth / box.width), y: (event.clientY - box.top) * (canvas.clientHeight / box.height) };
  };
  canvas.addEventListener("pointerdown", event => {
    if (event.button !== 0) return;
    endDemo();
    const p = local(event), from = toCell(unproject(p.x, p.y));
    drag = { at: p, from, to: from, moved: false, onSheet: inside(from) };
    canvas.setPointerCapture(event.pointerId);
  });
  canvas.addEventListener("pointermove", event => {
    pointer = local(event);
    if (drag) {
      const c = toCell(unproject(pointer.x, pointer.y));
      const clamp = v => Math.min(plan.size - 1, Math.max(0, v));
      drag.to = { x: clamp(c.x), y: clamp(c.y) };
      if (drag.onSheet && Math.hypot(pointer.x - drag.at.x, pointer.y - drag.at.y) > 7) drag.moved = true;
    }
    canvas.style.cursor = !drag && !demo && wallAt(pointer.x, pointer.y) ? "pointer" : "crosshair";
    request();
  });
  canvas.addEventListener("pointerup", () => {
    if (!drag) return;
    const { at, from, to, moved } = drag;
    drag = null;
    if (moved) place(from, to);
    else { const wall = wallAt(at.x, at.y); if (wall) door(wall.key); }
    request();
  });
  canvas.addEventListener("pointercancel", () => { drag = null; request(); });
  canvas.addEventListener("pointerleave", () => { pointer = null; request(); });

  const resized = new ResizeObserver(request);
  resized.observe(canvas);

  if (reduced) for (const move of OPENING) move.room ? place(...move.room) : door(move.door);
  else {
    script = [...OPENING];
    demo = { start: now() + 350 };
  }
  request();

  return {
    get plan() { return plan; },
    /** A clean sheet. */
    clear() {
      demo = null; pen = null; script = [];
      plan = createPlan();
      born.clear();
      cut.clear();
      request();
    },
    destroy() {
      dead = true;
      cancelAnimationFrame(frame);
      resized.disconnect();
    }
  };
}
