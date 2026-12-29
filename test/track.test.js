const test = require("node:test");
const assert = require("node:assert");
const Track = require("../src/track.js");

function gridOf(...pieces) {
  return new Map(pieces.map(([x, y, type, rot = 0]) => [Track.key(x, y), { type, rot }]));
}

const row = (n) => gridOf(...Array.from({ length: n }, (_, x) => [x, 0, "straight"]));

// A 3 x 3 ring.
const loop = () =>
  gridOf(
    [0, 0, "corner", 3],
    [1, 0, "straight"],
    [2, 0, "corner", 0],
    [2, 1, "straight", 1],
    [2, 2, "corner", 1],
    [1, 2, "straight"],
    [0, 2, "corner", 2],
    [0, 1, "straight", 1],
  );

function assertCarsOnBoard(train, width, height) {
  for (const car of Track.carPositions(train)) {
    assert.ok(car.x >= 0 && car.x <= width && car.y >= 0 && car.y <= height, JSON.stringify(car));
  }
}

test("pieces connect the expected sides", () => {
  assert.strictEqual(Track.exitSide({ type: "straight", rot: 0 }, 3), 1);
  assert.strictEqual(Track.exitSide({ type: "straight", rot: 0 }, 0), null);
  assert.strictEqual(Track.exitSide({ type: "corner", rot: 1 }, 0), 3);
  assert.strictEqual(Track.exitSide({ type: "cross", rot: 0 }, 0), 2);
  assert.strictEqual(Track.exitSide({ type: "cross", rot: 0 }, 1), 3);
});

test("a dropped piece turns to join its neighbours", () => {
  const grid = gridOf([0, 0, "straight"], [1, 1, "straight", 1]);
  assert.strictEqual(Track.bestRotation(grid, 1, 0, "corner"), 0);
  assert.strictEqual(Track.bestRotation(new Map(), 1, 0, "corner"), 0);
});

test("station track holds trains at its far edge for one second", () => {
  const grid = row(7);
  grid.set(Track.key(3, 0), { type: "station", rot: 0 });
  assert.strictEqual(Track.exitSide(grid.get(Track.key(3, 0)), 3), 1);
  const train = Track.createTrain(grid, 0, 0);
  assert.ok(train);
  for (let i = 0; i < 100 && train.stationStop?.cell !== Track.key(3, 0); i++) {
    Track.moveTrains(grid, [train], 0.11, 0.05);
  }
  assert.strictEqual(train.stationStop?.cell, Track.key(3, 0));
  assert.ok(Math.abs(train.head - train.trail.length) < 1e-9);
  assert.ok(Track.occupies(train, 3, 0));
  const stoppedFront = Track.carPositions(train)[0];
  while (train.stationStop.remaining > 0) {
    Track.moveTrains(grid, [train], 0.11, 0.05);
    assert.deepStrictEqual(Track.carPositions(train)[0], stoppedFront);
  }
  Track.moveTrains(grid, [train], 0.11, 0.05);
  assert.notDeepStrictEqual(Track.carPositions(train)[0], stoppedFront);
});

test("side-by-side station tiles share one stop at the last tile", () => {
  const grid = row(8);
  grid.set(Track.key(3, 0), { type: "station", rot: 0 });
  grid.set(Track.key(4, 0), { type: "station", rot: 0 });
  const train = Track.createTrain(grid, 0, 0);
  assert.ok(train);
  let arrivals = 0;
  for (let i = 0; i < 100 && !train.stationStop; i++) {
    if (Track.moveTrains(grid, [train], 0.11, 0.05).arrived) arrivals++;
  }
  assert.strictEqual(train.stationStop?.cell, Track.key(4, 0));
  assert.ok(Math.abs(train.head - train.trail.length) < 1e-9);
  assert.ok(Track.occupies(train, 4, 0));
  // The arrival is reported on the update after it pulls in, and only once.
  for (let i = 0; i < 10; i++) {
    if (Track.moveTrains(grid, [train], 0.11, 0.05).arrived) arrivals++;
  }
  assert.strictEqual(arrivals, 1);
});

test("corner path starts and ends on the cell edges", () => {
  const segment = { x: 2, y: 3, from: 3, to: 2 };
  const start = Track.segmentPoint(segment, 0);
  const end = Track.segmentPoint(segment, 1);
  assert.ok(Math.hypot(start.x - 2, start.y - 3.5) < 1e-9);
  assert.ok(Math.hypot(end.x - 2.5, end.y - 4) < 1e-9);
  assert.ok(Math.abs(start.angle) < 1e-9);
  assert.ok(Math.abs(end.angle - Math.PI / 2) < 1e-9);
});

test("a train needs enough joined track", () => {
  assert.strictEqual(Track.createTrain(new Map(), 0, 0), null);
  assert.strictEqual(Track.createTrain(row(2), 0, 0), null);
  for (let x = 0; x < 4; x++) assert.ok(Track.createTrain(row(4), x, 0));
});

test("a train keeps going round a loop without its trail growing", () => {
  const grid = loop();
  const train = Track.createTrain(grid, 1, 0);
  for (let i = 0; i < 2000; i++) {
    assert.strictEqual(Track.moveTrain(grid, train, 0.05), false);
    assertCarsOnBoard(train, 3, 3);
    assert.ok(train.trail.length <= 5);
  }
});

test("a train turns around at the end of the line", () => {
  for (const length of [3, 6]) {
    const grid = row(length);
    const train = Track.createTrain(grid, 0, 0);
    let turns = 0;
    for (let i = 0; i < 1000; i++) {
      if (Track.moveTrain(grid, train, 0.05)) turns++;
      assertCarsOnBoard(train, length, 1);
    }
    assert.ok(turns > 1);
  }
});

const cellsOf = (train, width, height) => {
  const cells = [];
  for (let x = 0; x < width; x++) {
    for (let y = 0; y < height; y++) if (Track.occupies(train, x, y)) cells.push(Track.key(x, y));
  }
  return cells;
};

// Runs the trains, checking they never share a cell. Returns how often they met.
function run(grid, trains, width, height, steps = 2000) {
  let met = 0;
  for (let i = 0; i < steps; i++) {
    if (Track.moveTrains(grid, trains, 0.05).met) met++;
    const cells = trains.flatMap((train) => cellsOf(train, width, height));
    assert.strictEqual(new Set(cells).size, cells.length, `overlap at step ${i}`);
  }
  return met;
}

test("a new train keeps clear of other trains", () => {
  const grid = row(8);
  const first = Track.createTrain(grid, 0, 0);
  assert.strictEqual(Track.createTrain(grid, 1, 0, [first]), null);
  const second = Track.createTrain(grid, 3, 0, [first]);
  assert.deepStrictEqual(cellsOf(second, 8, 1), ["3,0", "4,0", "5,0"]);
  assert.strictEqual(Track.createTrain(row(5), 3, 0, [first]), null);
});

test("a train waits behind a slower one", () => {
  const grid = row(12);
  const front = Track.createTrain(grid, 0, 0); // new trains on a row face left
  const back = Track.createTrain(grid, 6, 0, [front]);
  const blocked = (x, y) => Track.occupies(front, x, y);
  assert.strictEqual(Track.moveTrain(grid, back, 8, blocked), false);
  assert.deepStrictEqual(cellsOf(back, 12, 1), ["3,0", "4,0", "5,0"]);
});

test("trains can move at different speeds in the same update", () => {
  const grid = row(20);
  const fast = { ...Track.createTrain(grid, 3, 0), speed: 4 };
  const slow = { ...Track.createTrain(grid, 15, 0, [fast]), speed: 1 };
  const before = [fast, slow].map((train) => Track.carPositions(train)[0]);
  Track.moveTrains(grid, [fast, slow], (train) => train.speed * 0.05, 0.05);
  const traveled = [fast, slow].map((train, i) => {
    const after = Track.carPositions(train)[0];
    return Math.hypot(after.x - before[i].x, after.y - before[i].y);
  });
  assert.ok(traveled[0] > traveled[1]);
});

test("trains meeting head-on both turn back", () => {
  const grid = row(12);
  const left = Track.createTrain(grid, 0, 0);
  const right = Track.createTrain(grid, 11, 0, [left]);
  let result;
  for (let i = 0; i < 200 && !result?.met; i++) result = Track.moveTrains(grid, [left, right], 0.05);
  assert.ok(result.met);
  const gap = () => Track.carPositions(right)[0].x - Track.carPositions(left)[0].x;
  const before = gap();
  Track.moveTrains(grid, [left, right], 0.5);
  assert.ok(Math.abs(gap()) > Math.abs(before));
  assert.ok(run(grid, [left, right], 12, 1) > 0);
});

test("several trains share a line and a loop without overlapping", () => {
  const line = row(14);
  const onLine = [];
  for (const x of [0, 5, 10]) onLine.push(Track.createTrain(line, x, 0, onLine));
  run(line, onLine, 14, 1);
  assert.ok(Track.moveTrains(line, onLine, 0.05).moved);

  const grid = loop();
  const first = Track.createTrain(grid, 0, 0);
  const second = Track.createTrain(grid, 2, 2, [first]);
  run(grid, [first, second], 3, 3);
  assert.ok(Track.moveTrains(grid, [first, second], 0.05).moved);
});

test("trains with no room to move stay still", () => {
  const grid = row(6);
  const first = Track.createTrain(grid, 0, 0);
  const trains = [first, Track.createTrain(grid, 3, 0, [first])];
  run(grid, trains, 6, 1, 200);
  assert.deepStrictEqual(Track.moveTrains(grid, trains, 0.05).met, false);
});

test("occupied cells are only those under the train", () => {
  const train = Track.createTrain(row(8), 0, 0);
  const used = () => [...Array(8).keys()].filter((x) => Track.occupies(train, x, 0));
  assert.deepStrictEqual(used(), [0, 1, 2]);
  Track.moveTrain(row(8), train, 3);
  assert.deepStrictEqual(used(), [3, 4, 5]);
});

test("trains meet once each time they come close", () => {
  const at = (y) => ({ head: Track.TRAIN_LENGTH, trail: [0, 1, 2].map((x) => ({ x, y, from: 3, to: 1 })) });
  const meetings = new WeakMap();
  const [one, two] = [at(0), at(5)];
  const move = (y) => {
    for (const segment of two.trail) segment.y = y;
    return Track.newMeeting([one, two], meetings);
  };
  assert.deepStrictEqual([5, 1, 1, 2, 1, 4, 1].map(move), [false, true, false, false, false, false, true]);
});

test("a switch sends trains straight and round the corner in turn", () => {
  const grid = row(7);
  grid.set(Track.key(3, 0), { type: "switch", rot: 0 });
  grid.set(Track.key(3, 1), { type: "straight", rot: 1 });
  const exit = () => {
    const train = Track.createTrain(grid, 0, 0);
    Track.moveTrain(grid, train, 1.5);
    return train.trail.find((segment) => segment.x === 3).to;
  };
  assert.deepStrictEqual([exit(), exit(), exit()], [1, 2, 1]);

  // Coming back from either way out joins the way in and leaves the switch alone.
  const piece = grid.get(Track.key(3, 0));
  const turn = piece.turn;
  assert.strictEqual(Track.exitSide(piece, 1), 3);
  assert.strictEqual(Track.exitSide(piece, 2), 3);
  const back = Track.createTrain(grid, 3, 1);
  Track.moveTrain(grid, back, 6);
  assert.strictEqual(piece.turn, turn);
});

test("tapping a switch reaches both left and right turns", () => {
  const piece = { type: "switch", rot: 0 };
  const seen = new Set();
  for (let i = 0; i < 8; i++) {
    seen.add(JSON.stringify(Track.connections(piece)));
    Track.turnPiece(piece);
  }
  assert.strictEqual(seen.size, 8);

  const grid = gridOf([0, 1, "straight"], [2, 1, "straight"], [1, 0, "straight", 1]);
  const placed = Track.bestPiece(grid, 1, 1, "switch");
  assert.deepStrictEqual([...new Set(Track.connections(placed).flat())].sort(), [0, 1, 3]);
});
