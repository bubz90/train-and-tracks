// Service worker: keeps a copy of the game so the installed app works offline.
"use strict";

const CACHE = "train-and-tracks-v1";
// Add new game files here.
const FILES = [
  "./",
  "index.html",
  "style.css",
  "manifest.webmanifest",
  "vendor/kaplay.js",
  "src/track.js",
  "src/view.js",
  "src/examples.js",
  "src/save.js",
  "src/audio.js",
  "src/game.js",
  "src/install.js",
  "src/wake-lock.js",
  "assets/icons/icon-180.png",
  "assets/icons/icon-192.png",
  "assets/icons/icon-512.png",
  "assets/sounds/horn.wav",
  "assets/sounds/motor.wav",
  "assets/sounds/passby.wav",
  "assets/sounds/place.wav",
  "assets/sounds/CREDITS.md",
];

self.addEventListener("install", (event) => {
  self.skipWaiting();
  event.waitUntil(caches.open(CACHE).then((cache) =>
    cache.addAll(FILES.map((file) => new Request(file, { cache: "reload" })))));
});

self.addEventListener("activate", (event) => {
  event.waitUntil(caches.keys()
    .then((names) => Promise.all(names
      .filter((name) => name.startsWith("train-and-tracks-") && name !== CACHE)
      .map((name) => caches.delete(name))))
    .then(() => self.clients.claim()));
});

// Audio players ask for parts of a file, and some need exactly that part back.
async function part(response, range) {
  const match = /^bytes=(\d+)-(\d*)$/.exec(range || "");
  if (!match) return response;
  const file = await response.blob();
  const start = Number(match[1]);
  const end = match[2] ? Math.min(Number(match[2]), file.size - 1) : file.size - 1;
  return new Response(file.slice(start, end + 1), {
    status: 206,
    headers: {
      "Content-Type": response.headers.get("Content-Type"),
      "Content-Range": `bytes ${start}-${end}/${file.size}`,
      "Content-Length": String(end - start + 1),
    },
  });
}

// Network first, so updates show up straight away; the saved copy is for offline.
async function respond(request) {
  const cache = await caches.open(CACHE);
  try {
    const response = await fetch(request);
    if (response.status === 200) await cache.put(request, response.clone()).catch(() => {});
    return response;
  } catch (error) {
    const saved = await cache.match(request, { ignoreSearch: true });
    if (!saved) throw error;
    return part(saved, request.headers.get("range"));
  }
}

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET" || new URL(request.url).origin !== self.location.origin) return;
  event.respondWith(respond(request));
});
