// Turns the game state into text and back. No storage here, so it can be tested with Node.
(function (root) {
  "use strict";

  const Track = root.Track || require("./track.js");
  const VERSION = 1;

  function pack({ grid, props = new Map(), trains, running, camera, soundOn, musicOn }) {
    return JSON.stringify({ version: VERSION, grid: [...grid], props: [...props], trains, running, camera, soundOn, musicOn });
  }

  // True if the train only runs along joined pieces of track.
  function onTrack(grid, train) {
    const { trail, head } = train;
    return Array.isArray(trail) && trail.length > 0 && Number.isFinite(head) && trail.every((segment) => {
      const piece = grid.get(Track.key(segment.x, segment.y));
      return piece !== undefined && Track.joins(piece, segment.from, segment.to);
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
        const known = ["straight", "station", "corner", "cross", "switch"].includes(piece.type) && [0, 1, 2, 3].includes(piece.rot);
        return known && x >= 0 && x < cols && y >= 0 && y < rows;
      }));
      const props = new Map((Array.isArray(data.props) ? data.props : []).filter(([cell, prop]) => {
        const [x, y] = cell.split(",").map(Number);
        return ["tree", "house", "building", "tunnel", "station"].includes(prop.type)
          && Number.isInteger(x) && Number.isInteger(y) && x >= 0 && x < cols && y >= 0 && y < rows;
      }));
      for (const [cell, prop] of props) {
        if (prop.type !== "station") continue;
        const [x, y] = cell.split(",").map(Number);
        const piece = grid.get(cell);
        if (piece && piece.type !== "straight" && piece.type !== "station") continue;
        const rot = piece ? piece.rot : Track.bestRotation(grid, x, y, "station");
        grid.set(cell, { type: "station", rot });
        props.delete(cell);
      }
      const trains = data.trains.filter((train) => styles.includes(train.style) && onTrack(grid, train));
      const { x, y, zoom } = data.camera;
      return {
        grid,
        props,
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

  // The list of saves the player made, each { name, time, game } with `game` from `pack`.
  function unpackSlots(text) {
    try {
      return JSON.parse(text).filter((slot) =>
        typeof slot.name === "string" && Number.isFinite(slot.time) && typeof slot.game === "string");
    } catch {
      return [];
    }
  }

  // Adds a save, numbered after the highest one so that names are never shared.
  function addSlot(slots, game, time) {
    const last = Math.max(0, ...slots.map((slot) => Number(slot.name.replace("Save ", "")) || 0));
    return [...slots, { name: `Save ${last + 1}`, time, game }];
  }

  const api = { pack, unpack, unpackSlots, addSlot };
  if (typeof module !== "undefined") module.exports = api;
  else root.Save = api;
})(this);
