/** While Weaver itself drives another module's writes (Threshold applying a profile), its wall watch looks away. */
let paused = 0;

export const isWatchPaused = () => paused > 0;

export async function pauseWatch(fn) {
  paused++;
  try {
    return await fn();
  } finally {
    paused--;
  }
}
