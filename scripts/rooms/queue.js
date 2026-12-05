/**
 * One room change at a time per scene. Each change reads the rooms and walls, then writes; two
 * running side by side (a quick second drag, Ctrl+Z held down) would both plan against the same
 * walls and duplicate or double-delete them.
 */
const tails = new Map();

export function enqueue(scene, task) {
  const previous = tails.get(scene.id) ?? Promise.resolve();
  const run = previous.then(task);
  tails.set(scene.id, run.catch(() => {}));
  return run;
}
