const test = require("node:test");
const assert = require("node:assert");
const Track = require("../src/track.js");
const Save = require("../src/save.js");

const limits = { cols: 10, rows: 10, styles: ["e5"] };

function state() {
  const grid = new Map([0, 1, 2, 3].map((x) => [Track.key(x, 0), { type: "straight", rot: 0 }]));
  const trains = [{ ...Track.createTrain(grid, 0, 0), style: "e5" }];
  return { grid, props: new Map(), trains, running: true, camera: { x: 5, y: 6, zoom: 1.5 }, soundOn: false, musicOn: true };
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

test("props are saved, restored, and invalid or out-of-bounds props are dropped", () => {
  const saved = state();
  saved.props = new Map([
    ["4,1", { type: "tree" }],
    ["5,1", { type: "station" }],
    ["10,1", { type: "house" }],
    ["6,1", { type: "unknown" }],
  ]);
  const loaded = Save.unpack(Save.pack(saved), limits);
  assert.deepStrictEqual([...loaded.props], [
    ["4,1", { type: "tree" }],
  ]);
  assert.deepStrictEqual(loaded.grid.get("5,1"), { type: "station", rot: 0 });
});

test("saves made before props were added still load", () => {
  const saved = state();
  const text = Save.pack(saved).replace(/,"props":\[\]/, "");
  assert.deepStrictEqual(Save.unpack(text, limits).props, new Map());
});

test("a switch and a train round its corner are restored", () => {
  const saved = state();
  saved.grid.set("3,0", { type: "switch", rot: 0, mirrored: false, turn: true });
  saved.grid.set("3,1", { type: "straight", rot: 1 });
  Track.moveTrain(saved.grid, saved.trains[0], 2);
  const loaded = Save.unpack(Save.pack(saved), limits);
  assert.deepStrictEqual(loaded.grid, saved.grid);
  assert.deepStrictEqual(loaded.trains, saved.trains);
});

test("station track saves and old station props migrate into straight rail", () => {
  const saved = state();
  saved.props.set("2,0", { type: "station" });
  saved.props.set("4,1", { type: "station" });
  saved.grid.set("5,1", { type: "station", rot: 1 });
  const loaded = Save.unpack(Save.pack(saved), limits);
  assert.deepStrictEqual(loaded.grid.get("2,0"), { type: "station", rot: 0 });
  assert.deepStrictEqual(loaded.grid.get("4,1"), { type: "station", rot: 0 });
  assert.deepStrictEqual(loaded.grid.get("5,1"), { type: "station", rot: 1 });
  assert.strictEqual(loaded.props.has("2,0"), false);
  assert.strictEqual(loaded.props.has("4,1"), false);
});

test("named saves keep unique names and ignore broken lists", () => {
  for (const text of [null, "nonsense", "{}", "[null]", '[{"name":1}]']) {
    assert.deepStrictEqual(Save.unpackSlots(text), []);
  }
  let slots = Save.addSlot(Save.addSlot([], "a", 1), "b", 2);
  slots = Save.addSlot(slots.slice(1), "c", 3); // Save 1 was deleted
  assert.deepStrictEqual(slots.map((slot) => slot.name), ["Save 2", "Save 3"]);
  assert.deepStrictEqual(Save.unpackSlots(JSON.stringify(slots)), slots);
});
