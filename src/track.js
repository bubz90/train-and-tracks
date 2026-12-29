// Track and train rules. No drawing here, so it can be tested with Node.
// Distances are measured in grid cells. Sides: 0 = up, 1 = right, 2 = down, 3 = left.
(function (root) {
  "use strict";

  // Connected sides of each piece before it is rotated.
  const PIECES = {
    straight: [[3, 1]],
    station: [[3, 1]],
    corner: [[3, 2]],
    cross: [[3, 1], [0, 2]],
    // One input (the shared first side), then the straight and corner outputs.
    switch: [[3, 1], [3, 2]],
  };
  const EDGES = [[0.5, 0], [1, 0.5], [0.5, 1], [0, 0.5]];

  // Three cars: nose, carriage, nose.
  const CAR_COUNT = 3;
  const CAR_SPACING = 0.84;
  const TRAIN_LENGTH = CAR_COUNT * CAR_SPACING;
  const MEET_WITHIN = 1.5; // cells between cars, enough for neighbouring tracks
  const PARTED_BEYOND = 2.5;

  const opposite = (side) => (side + 2) % 4;
  const key = (x, y) => `${x},${y}`;

  // A mirrored piece swaps up and down before it is rotated.
  function connections(piece) {
    return PIECES[piece.type].map((pair) =>
      pair.map((side) => ((piece.mirrored && side % 2 === 0 ? opposite(side) : side) + piece.rot) % 4));
  }

  const isSwitchInput = (piece, side) => piece.type === "switch" && side === connections(piece)[0][0];

  // True if the piece has a route between the two sides, whichever way a switch is set.
  function joins(piece, from, to) {
    return connections(piece).some(([a, b]) => (a === from && b === to) || (b === from && a === to));
  }

  // The side a train leaves by when it enters from `from`, or null.
  function exitSide(piece, from) {
    const routes = connections(piece);
    // `turn` is true when the next train takes the corner.
    if (isSwitchInput(piece, from)) return routes[piece.turn ? 1 : 0][1];
    for (const [a, b] of routes) {
      if (a === from) return b;
      if (b === from) return a;
    }
    return null;
  }

  // Picks the rotation that joins the most neighbouring tracks, so kids rarely need to rotate.
  function bestPiece(grid, x, y, type) {
    let best = null;
    let bestScore = -1;
    for (const mirrored of type === "switch" ? [false, true] : [false]) {
      for (let rot = 0; rot < 4; rot++) {
        const candidate = mirrored ? { type, rot, mirrored } : { type, rot };
        let score = 0;
        for (const side of new Set(connections(candidate).flat())) {
          const next = neighbor(x, y, side);
          const piece = grid.get(key(next.x, next.y));
          if (piece && exitSide(piece, opposite(side)) !== null) score++;
        }
        if (score > bestScore) {
          best = candidate;
          bestScore = score;
        }
      }
    }
    return best;
  }

  const bestRotation = (grid, x, y, type) => bestPiece(grid, x, y, type).rot;

  // Turns a piece a quarter turn; a switch also changes hand after a full circle.
  function turnPiece(piece) {
    piece.rot = (piece.rot + 1) % 4;
    if (piece.type === "switch" && piece.rot === 0) piece.mirrored = !piece.mirrored;
  }

  function neighbor(x, y, side) {
    return { x: x + [0, 1, 0, -1][side], y: y + [-1, 0, 1, 0][side] };
  }

  function segmentLength(segment) {
    return segment.to === opposite(segment.from) ? 1 : Math.PI / 4;
  }

  function totalLength(trail) {
    return trail.reduce((sum, segment) => sum + segmentLength(segment), 0);
  }

  // The segment that continues past the `to` end of `segment`, or null at a dead end.
  function nextSegment(grid, segment) {
    const { x, y } = neighbor(segment.x, segment.y, segment.to);
    const piece = grid.get(key(x, y));
    if (!piece) return null;
    const from = opposite(segment.to);
    const to = exitSide(piece, from);
    return to === null ? null : { x, y, from, to };
  }

  const flip = (segment) => ({ x: segment.x, y: segment.y, from: segment.to, to: segment.from });

  // Puts a train on the track at (x, y), clear of the `others`.
  // Returns null if there is not enough joined, free track.
  // A train is { trail, head }: the segments under it and the nose distance along them.
  function createTrain(grid, x, y, others = []) {
    const piece = grid.get(key(x, y));
    const free = (cell) => cell !== null && !others.some((other) => occupies(other, cell.x, cell.y));
    if (!piece || !free({ x, y })) return null;
    const [to, from] = connections(piece)[0];
    const trail = [{ x, y, from, to }];

    while (totalLength(trail) < TRAIN_LENGTH) {
      const behind = nextSegment(grid, flip(trail[0]));
      if (free(behind)) {
        trail.unshift(flip(behind));
        continue;
      }
      const ahead = nextSegment(grid, trail[trail.length - 1]);
      if (!free(ahead)) return null;
      trail.push(ahead);
    }
    const train = { trail, head: totalLength(trail) };
    trim(train);
    return train;
  }

  // Drops segments the last car has already left.
  function trim(train) {
    while (train.head - segmentLength(train.trail[0]) >= TRAIN_LENGTH) {
      train.head -= segmentLength(train.trail.shift());
    }
  }

  // The same train facing the other way: the old tail becomes the new nose.
  function reversed(train) {
    return {
      ...train,
      trail: train.trail.map(flip).reverse(),
      head: totalLength(train.trail) - train.head + TRAIN_LENGTH,
    };
  }

  // Moves the train forward. At the end of the line it turns around.
  // It stops before entering a cell for which `blocked(x, y)` is true.
  // Returns true if it turned around.
  function moveTrain(grid, train, distance, blocked = () => false) {
    let turned = false;
    let left = distance;
    while (left > 1e-9) {
      const room = totalLength(train.trail) - train.head;
      if (room > 1e-9) {
        const step = Math.min(left, room);
        train.head += step;
        left -= step;
        continue;
      }
      const next = nextSegment(grid, train.trail[train.trail.length - 1]);
      if (next) {
        if (blocked(next.x, next.y)) break;
        train.trail.push(next);
        // Set the switch for whichever train comes in next.
        const piece = grid.get(key(next.x, next.y));
        if (isSwitchInput(piece, next.from)) piece.turn = !piece.turn;
      } else {
        if (turned) break;
        turned = true;
        Object.assign(train, reversed(train));
        trim(train);
      }
    }
    trim(train);
    return turned;
  }

  const otherTrainAt = (trains, self, cell) =>
    trains.find((other) => other !== self && occupies(other, cell.x, cell.y));

  // The train that `train` is stopped behind, or undefined.
  function blockerOf(grid, trains, train) {
    if (totalLength(train.trail) - train.head > 1e-9) return undefined;
    const next = nextSegment(grid, train.trail[train.trail.length - 1]);
    return next ? otherTrainAt(trains, train, next) : undefined;
  }

  // True if the trains ahead are all waiting for each other, so none will ever move.
  function deadlocked(grid, trains, train) {
    const seen = new Set();
    for (let next = train; next; next = blockerOf(grid, trains, next)) {
      if (seen.has(next)) return true;
      seen.add(next);
    }
    return false;
  }

  function canReverse(grid, trains, train) {
    const back = reversed(train);
    const next = nextSegment(grid, back.trail[back.trail.length - 1]);
    return next !== null && !otherTrainAt(trains, train, next);
  }

  function stationRunEnd(grid, first, start) {
    let last = first;
    let end = start;
    const seen = new Set();
    while (last) {
      const cell = key(last.x, last.y);
      seen.add(cell);
      end += segmentLength(last);
      const next = nextSegment(grid, last);
      if (!next || grid.get(key(next.x, next.y))?.type !== "station" || seen.has(key(next.x, next.y))) break;
      last = next;
    }
    return { cell: key(last.x, last.y), end };
  }

  function stationAtFront(grid, train) {
    const last = train.trail[train.trail.length - 1];
    if (grid.get(key(last.x, last.y))?.type !== "station") return null;
    return stationRunEnd(grid, last, totalLength(train.trail) - segmentLength(last));
  }

  function nextStation(grid, train) {
    const current = stationAtFront(grid, train);
    if (current && train.head < current.end - 1e-9) return current;
    const last = train.trail[train.trail.length - 1];
    const next = nextSegment(grid, last);
    return next && grid.get(key(next.x, next.y))?.type === "station"
      ? stationRunEnd(grid, next, totalLength(train.trail))
      : null;
  }

  // Moves all the trains. A train waits behind another one; trains that would
  // wait forever, such as two meeting head-on, turn back if they have room.
  function moveTrains(grid, trains, distance, dt = typeof distance === "number" ? distance : 0) {
    const result = { moved: false, ended: false, met: false, arrived: false };
    const stopped = new Set();
    for (const train of trains) {
      const atStation = stationAtFront(grid, train);
      const station = atStation && train.head >= atStation.end - 1e-9 ? atStation.cell : null;
      if (train.stationStop && train.stationStop.cell !== station) delete train.stationStop;
      if (station && !train.stationStop) {
        train.stationStop = { cell: station, remaining: 1 };
        result.arrived = true;
      }
      if (train.stationStop && train.stationStop.remaining > 0) {
        train.stationStop.remaining = Math.max(0, train.stationStop.remaining - dt);
        stopped.add(train);
      }
    }
    for (const train of trains) {
      if (stopped.has(train)) continue;
      const { head, trail } = train;
      const last = trail[trail.length - 1];
      const blocked = (x, y) => otherTrainAt(trains, train, { x, y }) !== undefined;
      const target = nextStation(grid, train);
      const trainDistance = typeof distance === "function" ? distance(train) : distance;
      const step = target ? Math.min(trainDistance, Math.max(0, target.end - train.head)) : trainDistance;
      if (step > 1e-9 && moveTrain(grid, train, step, blocked)) result.ended = true;
      if (train.head !== head || train.trail[train.trail.length - 1] !== last) result.moved = true;
    }
    // Decide for every train before turning any, so that both head-on trains turn.
    const stuck = trains.filter((train) => !stopped.has(train) && deadlocked(grid, trains, train) && canReverse(grid, trains, train));
    for (const train of stuck) {
      Object.assign(train, reversed(train));
      trim(train);
      result.met = true;
    }
    return result;
  }

  // Position (in cells) and heading (radians) at `u` (0 to 1) along a segment.
  function segmentPoint(segment, u) {
    const [ax, ay] = EDGES[segment.from];
    const [bx, by] = EDGES[segment.to];
    if (segment.to === opposite(segment.from)) {
      return {
        x: segment.x + ax + (bx - ax) * u,
        y: segment.y + ay + (by - ay) * u,
        angle: Math.atan2(by - ay, bx - ax),
      };
    }
    const cx = ax + bx - 0.5;
    const cy = ay + by - 0.5;
    const start = Math.atan2(ay - cy, ax - cx);
    let sweep = Math.atan2(by - cy, bx - cx) - start;
    sweep = Math.atan2(Math.sin(sweep), Math.cos(sweep));
    const a = start + sweep * u;
    return {
      x: segment.x + cx + 0.5 * Math.cos(a),
      y: segment.y + cy + 0.5 * Math.sin(a),
      angle: a + (Math.sign(sweep) * Math.PI) / 2,
    };
  }

  function pointAt(trail, distance) {
    let left = Math.max(0, distance);
    for (let i = 0; i < trail.length; i++) {
      const length = segmentLength(trail[i]);
      if (left <= length || i === trail.length - 1) {
        return segmentPoint(trail[i], Math.min(1, left / length));
      }
      left -= length;
    }
  }

  // Centre and heading of each car, front car first.
  function carPositions(train) {
    return Array.from({ length: CAR_COUNT }, (_, i) => {
      const middle = train.head - CAR_SPACING * (i + 0.5);
      const front = pointAt(train.trail, middle + 0.25);
      const back = pointAt(train.trail, middle - 0.25);
      return {
        x: (front.x + back.x) / 2,
        y: (front.y + back.y) / 2,
        angle: Math.atan2(front.y - back.y, front.x - back.x),
      };
    });
  }

  // True if any part of the train is on the cell.
  function occupies(train, x, y) {
    let start = 0;
    const tail = train.head - TRAIN_LENGTH;
    return train.trail.some((segment) => {
      const end = start + segmentLength(segment);
      const covered = end > tail + 1e-9 && start < train.head - 1e-9;
      start = end;
      return covered && segment.x === x && segment.y === y;
    });
  }

  // True when two trains have just come close to each other. `meetings` remembers who
  // is still close, and has them move further apart before they can meet again.
  function newMeeting(trains, meetings) {
    const cars = trains.map(carPositions);
    let found = false;
    for (let i = 0; i < trains.length; i++) {
      for (let j = i + 1; j < trains.length; j++) {
        let gap = Infinity;
        for (const a of cars[i]) {
          for (const b of cars[j]) gap = Math.min(gap, Math.hypot(a.x - b.x, a.y - b.y));
        }
        if (!meetings.has(trains[i])) meetings.set(trains[i], new Set());
        const close = meetings.get(trains[i]);
        if (gap <= MEET_WITHIN && !close.has(trains[j])) {
          close.add(trains[j]);
          found = true;
        } else if (gap > PARTED_BEYOND) {
          close.delete(trains[j]);
        }
      }
    }
    return found;
  }

  const api = {
    TRAIN_LENGTH,
    newMeeting,
    key,
    connections,
    exitSide,
    joins,
    bestPiece,
    bestRotation,
    turnPiece,
    segmentPoint,
    createTrain,
    moveTrain,
    moveTrains,
    carPositions,
    occupies,
  };
  if (typeof module !== "undefined") module.exports = api;
  else root.Track = api;
})(this);
