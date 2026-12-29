// Turns the game state into text and back. No storage here, so it can be tested with Node.
(function (root) {
  "use strict";

  const Track = root.Track || require("./track.js");
  const VERSION = 1;

  function pack({ grid, trains, running, camera, soundOn, musicOn }) {
    return JSON.stringify({ version: VERSION, grid: [...grid], trains, running, camera, soundOn, musicOn });
  }

  // True if the train only runs along joined pieces of track.
  function onTrack(grid, train) {
    const { trail, head } = train;
    return Array.isArray(trail) && trail.length > 0 && Number.isFinite(head) && trail.every((segment) => {
      const piece = grid.get(Track.key(segment.x, segment.y));
      return piece !== undefined && Track.exitSide(piece, segment.from) === segment.to;
    });
  }

  // Returns the saved state, or null if `text` is missing or unreadable.
  // Anything that no longer fits the game (map size, train styles) is dropped.
  function unpack(text, { cols, rows, styles }) {
    try {
      const data = JSON.parse(text);
      if (data.version !== VERSION) return null;
      const grid = new Map(data.grid.filter(([cell, piece]) => {
        const [x, y] = cell.split(",").map(Number);
        const known = ["straight", "corner", "cross"].includes(piece.type) && [0, 1, 2, 3].includes(piece.rot);
        return known && x >= 0 && x < cols && y >= 0 && y < rows;
      }));
      const trains = data.trains.filter((train) => styles.includes(train.style) && onTrack(grid, train));
      const { x, y, zoom } = data.camera;
      return {
        grid,
        trains,
        running: data.running === true && trains.length > 0,
        camera: [x, y, zoom].every(Number.isFinite) ? { x, y, zoom } : null,
        soundOn: data.soundOn !== false,
        musicOn: data.musicOn !== false,
      };
    } catch {
      return null;
    }
  }

  const api = { pack, unpack };
  if (typeof module !== "undefined") module.exports = api;
  else root.Save = api;
})(this);
