// Makes the game installable. Only works from https or localhost, not from a file.
(function () {
  "use strict";

  const button = document.getElementById("install");
  let prompt = null;

  if ("serviceWorker" in navigator && location.protocol !== "file:") {
    navigator.serviceWorker.register("sw.js").catch((error) => console.warn("Offline play unavailable:", error));
  }

  // Chrome and Edge offer this; elsewhere the button stays hidden.
  window.addEventListener("beforeinstallprompt", (event) => {
    event.preventDefault();
    prompt = event;
    button.hidden = false;
  });

  button.addEventListener("click", () => {
    button.hidden = true;
    prompt?.prompt();
    prompt = null; // each offer can only be used once
  });

  window.addEventListener("appinstalled", () => { button.hidden = true; });
})();
