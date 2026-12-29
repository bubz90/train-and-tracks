// Keep the screen awake while the game is visible, where the browser permits it.
(function () {
  "use strict";

  if (!navigator.wakeLock) {
    console.warn("Screen wake lock is not supported by this browser.");
    return;
  }

  let lock = null;
  let pending = false;
  let retry = false;

  async function acquire() {
    if (document.hidden || (lock && !lock.released)) return;
    if (pending) {
      retry = true;
      return;
    }

    pending = true;
    try {
      const acquired = await navigator.wakeLock.request("screen");
      if (document.hidden) {
        await acquired.release();
      } else {
        lock = acquired;
        acquired.addEventListener("release", () => {
          if (lock === acquired) lock = null;
        });
      }
    } catch (error) {
      console.warn("Could not keep the screen awake:", error);
    } finally {
      pending = false;
      if (retry) {
        retry = false;
        acquire();
      }
    }
  }

  document.addEventListener("visibilitychange", () => {
    if (document.hidden) {
      if (lock) {
        const previous = lock;
        lock = null;
        previous.release().catch((error) => console.warn("Could not release screen wake lock:", error));
      }
    } else {
      acquire();
    }
  });

  acquire();
})();
