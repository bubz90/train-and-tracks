const test = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");
const Track = require("../src/track.js");
const Examples = require("../src/examples.js");

test("examples fit on the map", () => {
  const game = fs.readFileSync(path.join(__dirname, "../src/game.js"), "utf8");
  const [cols, rows] = ["COLS", "ROWS"].map((name) => Number(game.match(new RegExp(`const ${name} = (\\d+)`))[1]));
  for (const { id, width, height } of Examples.list) {
    assert.ok(width <= cols && height <= rows, `${id} is bigger than the map`);
  }
});

test("example tracks have no loose ends, and their trains keep running", () => {
  for (const { id, width, height } of Examples.list) {
    const { grid, props, trains } = Examples.create(id);
    for (const [cell, piece] of grid) {
      const [x, y] = cell.split(",").map(Number);
      assert.ok(x >= 0 && x < width && y >= 0 && y < height, `${id}: ${cell} is outside`);
      assert.strictEqual(props.has(cell), false, `${id}: a prop is on the track at ${cell}`);
      for (const side of new Set(Track.connections(piece).flat())) {
        const next = grid.get(Track.key(x + [0, 1, 0, -1][side], y + [-1, 0, 1, 0][side]));
        const back = (side + 2) % 4;
        assert.ok(next && Track.connections(next).flat().includes(back), `${id}: loose end at ${cell}`);
      }
    }
    const styles = trains.map((train) => train.style);
    const visited = trains.map(() => new Set());
    for (let i = 0; i < 6000; i++) {
      Track.moveTrains(grid, trains, 0.1);
      // Only the last part counts, so a train that gets stuck for good is noticed.
      if (i >= 4000) {
        trains.forEach((train, index) => {
          const front = train.trail[train.trail.length - 1];
          visited[index].add(Track.key(front.x, front.y));
        });
      }
    }
    assert.deepStrictEqual(trains.map((train) => train.style), styles);
    assert.ok(visited.every((cells) => cells.size > 5), `${id}: a train is stuck`);
    if (id === "simple") assert.strictEqual(trains.length, 1);
    if (id === "complex") {
      const menu = fs.readFileSync(path.join(__dirname, "../index.html"), "utf8");
      const every = [...menu.matchAll(/data-kind="train" data-value="([^"]+)"/g)].map((match) => match[1]);
      assert.deepStrictEqual([...styles].sort(), every.sort());
    }
    for (const train of trains) {
      assert.ok(train.trail.every((segment) => grid.has(Track.key(segment.x, segment.y))));
    }
  }
});
