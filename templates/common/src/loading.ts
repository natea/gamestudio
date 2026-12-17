/**
 * A "Loading…" message over the page while the game's files download, so a slow connection doesn't look like a broken game.
 * It counts the files as they arrive and goes away by itself once they are all in.
 */
export function showLoading(total: number) {
  const box = document.createElement("div");
  box.setAttribute("role", "status");
  box.style.cssText =
    "position:fixed;inset:0;display:grid;place-items:center;z-index:10;pointer-events:none;" +
    "font:600 18px system-ui,sans-serif;color:#fff;text-shadow:0 1px 4px #000;letter-spacing:.02em";
  let arrived = 0;
  const show = () => {
    box.textContent = total > 1 ? `Loading game… ${arrived} of ${total}` : "Loading game…";
  };
  show();
  document.body.append(box);
  return {
    /** Wraps one file's loading, so the count goes up when it's in, whether it loaded or not. */
    track<T>(loading: Promise<T>): Promise<T> {
      return loading.finally(() => {
        arrived++;
        show();
      });
    },
    done: () => box.remove(),
  };
}
