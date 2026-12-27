import { test } from "node:test";
import assert from "node:assert/strict";
import { addRoom, createPlan, roomCells, toggleDoor, wallEdges } from "../scripts/ui/draft.js";

const at = (x, y) => ({ x, y });

test("a room gets walls all around", () => {
  const plan = createPlan();
  assert.ok(addRoom(plan, at(1, 1), at(3, 2)));
  assert.equal(plan.cells.size, 6);
  assert.equal(wallEdges(plan).length, 10);
});

test("a new room goes around the one that is there; the shared wall exists once", () => {
  const plan = createPlan();
  const first = addRoom(plan, at(0, 0), at(2, 2));
  addRoom(plan, at(2, 2), at(4, 4));
  assert.equal(plan.cells.get("2,2"), first);
  assert.equal([...plan.cells.values()].filter(id => id !== first).length, 8);
  const keys = wallEdges(plan).map(e => e.key);
  assert.equal(new Set(keys).size, keys.length);
});

test("a room inside another carves a cavity; the same room again leaves nothing", () => {
  const plan = createPlan();
  addRoom(plan, at(0, 0), at(4, 4));
  const inner = addRoom(plan, at(1, 1), at(2, 2));
  assert.equal(plan.cells.get("1,1"), inner);
  assert.equal(addRoom(plan, at(1, 1), at(2, 2)), null);
});

test("doors need a wall, toggle, and go away with it", () => {
  const plan = createPlan();
  addRoom(plan, at(0, 0), at(4, 4));
  assert.equal(toggleDoor(plan, "h:2,2"), false);
  assert.equal(toggleDoor(plan, "h:2,0"), true);
  assert.ok(plan.doors.has("h:2,0"));
  toggleDoor(plan, "h:2,0");
  assert.equal(plan.doors.size, 0);
});

test("drawing past the sheet's edge is cut to the sheet", () => {
  assert.equal(roomCells(createPlan(4), at(3, 3), at(9, 9)).length, 1);
});
