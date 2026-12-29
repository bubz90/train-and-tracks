const test = require("node:test");
const assert = require("node:assert");
const Track = require("../src/track.js");
const Save = require("../src/save.js");

const limits = { cols: 10, rows: 10, styles: ["e5"] };

function state() {
  const grid = new Map([0, 1, 2, 3].map((x) => [Track.key(x, 0), { type: "straight", rot: 0 }]));
  const trains = [{ ...Track.createTrain(grid, 0, 0), style: "e5" }];
  return { grid, trains, running: true, camera: { x: 5, y: 6, zoom: 1.5 }, soundOn: false, musicOn: true };
}

test("a saved game loads back the same", () => {
  const saved = state();
  Track.moveTrains(saved.grid, saved.trains, 0.4);
  assert.deepStrictEqual(Save.unpack(Save.pack(saved), limits), saved);
});

test("missing or broken saves are ignored", () => {
  for (const text of [null, "", "nonsense", "{}", '{"version":1}']) {
    assert.strictEqual(Save.unpack(text, limits), null);
  }
});

test("things that no longer fit the game are dropped", () => {
  const saved = state();
  saved.grid.set("20,0", { type: "straight", rot: 0 });
  saved.grid.delete("0,0"); // the train was on this piece
  const loaded = Save.unpack(Save.pack(saved), limits);
  assert.deepStrictEqual([...loaded.grid.keys()], ["1,0", "2,0", "3,0"]);
  assert.deepStrictEqual(loaded.trains, []);
  assert.strictEqual(loaded.running, false);
});
