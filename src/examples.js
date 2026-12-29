// Ready-made boards for the Load menu. No drawing here, so it can be tested with Node.
(function (root) {
  "use strict";

  const Track = root.Track || require("./track.js");

  // A rectangle of track with its corners at (left, top) and (right, bottom).
  function loop(track, left, top, right, bottom) {
    for (let x = left + 1; x < right; x++) {
      track(x, top, "straight", 0);
      track(x, bottom, "straight", 0);
    }
    for (let y = top + 1; y < bottom; y++) {
      track(left, y, "straight", 1);
      track(right, y, "straight", 1);
    }
    track(left, top, "corner", 3);
    track(right, top, "corner", 0);
    track(right, bottom, "corner", 1);
    track(left, bottom, "corner", 2);
  }

  const stations = (track, left, right, y) => {
    for (let x = left; x <= right; x++) track(x, y, "station", 0);
  };

  // Two Y switches on the track along `y` lead round a second station below it.
  function siding(track, left, right, y) {
    track(left, y, "switch", 0);
    track(right, y, "switch", 2, true);
    track(left, y + 1, "corner", 2);
    track(right, y + 1, "corner", 1);
    stations(track, left + 1, right - 1, y + 1);
  }

  // A loop with a station at the top and another on a siding. It is 9 x 8 cells.
  function stationLoop(track, prop, left, top) {
    loop(track, left, top, left + 8, top + 6);
    stations(track, left + 3, left + 5, top);
    siding(track, left + 2, left + 6, top + 6);
    for (const [x, y] of [[2, 2], [3, 2], [2, 3]]) prop(left + x, top + y, "tree");
    for (const [x, y] of [[5, 2], [6, 2]]) prop(left + x, top + y, "house");
    prop(left + 6, top + 4, "building");
  }

  // A figure of eight with a crossing in the middle. It is 7 x 7 cells.
  function figureEight(track, prop, left, top) {
    loop(track, left, top, left + 3, top + 3);
    loop(track, left + 3, top + 3, left + 6, top + 6);
    track(left + 3, top + 3, "cross", 0);
    prop(left + 1, top + 1, "house");
    prop(left + 4, top + 4, "building");
    for (const [x, y] of [[5, 0], [6, 0], [6, 1], [0, 5], [0, 6], [1, 6]]) prop(left + x, top + y, "tree");
  }

  // Each builder gets `track` and `prop` to fill its board, and returns its trains as [style, x, y].
  const EXAMPLES = {
    simple: {
      name: "Simple example",
      width: 8,
      height: 6,
      build(track) {
        loop(track, 0, 0, 7, 5);
        return [];
      },
    },

    complex: {
      name: "Complex example",
      width: 30,
      height: 21,
      build(track, prop) {
        // A ring around everything, with two stations at the top and a siding at the bottom.
        loop(track, 0, 0, 29, 19);
        stations(track, 5, 7, 0);
        stations(track, 22, 24, 0);
        siding(track, 12, 17, 19);

        stationLoop(track, prop, 2, 2);
        figureEight(track, prop, 12, 2);
        stationLoop(track, prop, 19, 2);
        figureEight(track, prop, 2, 11);
        stationLoop(track, prop, 10, 11);
        figureEight(track, prop, 20, 11);

        for (const x of [3, 4, 9, 10, 19, 20, 25, 26]) prop(x, 1, "tree");
        for (const x of [13, 14, 15, 16]) prop(x, 1, "house");
        for (const x of [13, 16]) prop(x, 10, "building");
        for (const y of [8, 9, 10]) prop(14, y, "tree");
        for (const y of [13, 14]) prop(28, y, "tunnel");

        // Trains on the top and right sides of a loop all go the same way round.
        return [
          ["e5", 11, 0], ["n700s", 19, 0], ["e6", 29, 10],
          ["metro", 6, 2], ["steam", 10, 5],
          ["metro-blue", 23, 2], ["metro-orange", 27, 5],
          ["metro-green", 14, 11], ["metro-yellow", 18, 14],
          ["metro-purple", 13, 2], ["n700s", 3, 11], ["e5", 21, 11],
        ];
      },
    },
  };

  // The board for an example, with its top left corner at (left, top).
  function create(id, left = 0, top = 0) {
    const grid = new Map();
    const props = new Map();
    const wanted = EXAMPLES[id].build(
      (x, y, type, rot, mirrored) =>
        grid.set(Track.key(left + x, top + y), mirrored ? { type, rot, mirrored } : { type, rot }),
      (x, y, type) => props.set(Track.key(left + x, top + y), { type }),
    );
    const trains = [];
    for (const [style, x, y] of wanted) {
      trains.push({ ...Track.createTrain(grid, left + x, top + y, trains), style });
    }
    return { grid, props, trains, running: trains.length > 0 };
  }

  const list = Object.entries(EXAMPLES).map(([id, { name, width, height }]) => ({ id, name, width, height }));
  const api = { list, create };
  if (typeof module !== "undefined") module.exports = api;
  else root.Examples = api;
})(this);
