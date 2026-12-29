// Drawing (with the KAPLAY game engine), drag and drop, and sounds.
(function () {
  "use strict";

  const CELL = 64;
  const COLS = 12;
  const ROWS = 8;
  const SPEED = 2.2; // cells per second

  // Add a train here (and a button in index.html) to make a new one.
  const TRAINS = {
    n700s: { body: "#f4f6f8", roof: "#f4f6f8", stripe: "#1f4fbf" },
    e5: { body: "#f4f6f8", roof: "#0f8f7e", stripe: "#ef5da8" },
    e6: { body: "#f4f6f8", roof: "#d81f3c", stripe: "#8a8f99" },
  };

  const grid = new Map(); // "x,y" -> { type, rot }
  let train = null; // { trail, head, style }
  let running = false;

  const board = document.getElementById("board");
  const message = document.getElementById("message");
  const goButton = document.getElementById("go");
  const soundButton = document.getElementById("sound");

  const say = (text) => { message.textContent = text; };

  // ---------- Sounds ----------

  let soundOn = true;
  const sounds = {};
  for (const name of ["horn", "motor", "passby", "place"]) {
    sounds[name] = new Audio(`assets/sounds/${name}.wav`);
  }
  sounds.motor.loop = true;
  sounds.motor.volume = 0.35;

  function playSound(name) {
    if (!soundOn) return;
    sounds[name].currentTime = 0;
    // Browsers may refuse to play before the first click; that is harmless.
    sounds[name].play().catch(() => {});
  }

  function setRunning(value) {
    running = value && train !== null;
    goButton.disabled = train === null;
    goButton.textContent = running ? "⏸️ Stop" : "▶️ Go";
    if (running) playSound("motor");
    else sounds.motor.pause();
  }

  // ---------- Shapes ----------

  // A shape is a filled convex polygon, or a line when it has a width.
  // The board (KAPLAY) and the menu pictures are drawn from the same shapes.

  // Track on a 1 x 1 cell, styled like blue plastic toy rail (PLARAIL style):
  // a flat bed with two wheel grooves, grip ridges and joint pegs.
  function trackShapes(piece) {
    const routes = Track.connections(piece).map(([from, to]) => ({ x: 0, y: 0, from, to }));
    const lines = (offset, width, color) => routes.map((segment) => ({
      width,
      color,
      // The short first and last steps keep the ends of curves square to the cell edge.
      points: [0, 0.01, 0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9, 0.99, 1].map((u) => {
        const p = Track.segmentPoint(segment, u);
        return [p.x - Math.sin(p.angle) * offset, p.y + Math.cos(p.angle) * offset];
      }),
    }));
    const ridges = routes.flatMap((segment) => [1, 2, 3, 4, 5].map((i) => {
      const p = Track.segmentPoint(segment, i / 6);
      const dx = -Math.sin(p.angle) * 0.075;
      const dy = Math.cos(p.angle) * 0.075;
      return { width: 0.04, color: "#69b4ff", points: [[p.x - dx, p.y - dy], [p.x + dx, p.y + dy]] };
    }));
    // Half a peg at each end, so two joined pieces show one whole joint.
    const pegs = routes.flatMap((segment) => [0, 1].map((end) => {
      const p = Track.segmentPoint(segment, end);
      const inward = p.angle + (end ? Math.PI : 0);
      return {
        color: "#0d4f9e",
        points: Array.from({ length: 7 }, (_, i) => {
          const a = inward - Math.PI / 2 + (i * Math.PI) / 6;
          return [p.x + 0.08 * Math.cos(a), p.y + 0.08 * Math.sin(a)];
        }),
      };
    }));
    return [
      ...lines(0, 0.54, "#0d4f9e"),
      ...lines(0, 0.48, "#2388e8"),
      ...[-0.15, 0.15].flatMap((offset) => lines(offset, 0.08, "#1565c0")),
      ...ridges,
      ...pegs,
    ];
  }

  // One car in pixels, centred on (0, 0) pointing right. `nose` is "front", "back" or null.
  function carShapes(style, nose) {
    const body = (color, half, tip) => {
      const points = [[-25, -half]];
      if (nose) {
        // Long rounded Shinkansen nose.
        for (let i = 0; i <= 12; i++) {
          const a = -Math.PI / 2 + (Math.PI * i) / 12;
          points.push([tip * Math.cos(a), half * Math.sin(a)]);
        }
      } else {
        points.push([25, -half], [25, half]);
      }
      points.push([-25, half]);
      return { color, points };
    };
    const box = (color, x, y, width, height) => ({
      color,
      points: [[x, y], [x + width, y], [x + width, y + height], [x, y + height]],
    });
    const shapes = [
      // Toy wheels poking out on both sides.
      ...[-18, 6].flatMap((x) => [-15.5, 11.5].map((y) => box("#3b4048", x, y, 10, 4))),
      body("#17324d", 13.5, 29),
      body(style.body, 12, 27),
      box(style.stripe, -25, -10, nose ? 30 : 50, 3),
      box(style.stripe, -25, 7, nose ? 30 : 50, 3),
      body(style.roof, 6.5, 21),
    ];
    if (nose) {
      // Windscreen
      shapes.push({
        color: "#17324d",
        points: Array.from({ length: 12 }, (_, i) => [
          9 + 4.5 * Math.cos((i * Math.PI) / 6),
          4 * Math.sin((i * Math.PI) / 6),
        ]),
      });
      // Coupler to the next car, and the toy's power switch on the lead car.
      shapes.push(box("#6b727c", -29, -3, 4, 6));
      if (nose === "front") shapes.push(box("#17324d", -15, -4, 11, 8), box("#ffd43b", -13, -2.5, 4, 5));
    } else {
      shapes.push(box("#17324d", -16, -3, 9, 6), box("#17324d", 7, -3, 9, 6));
    }
    if (nose === "back") {
      for (const shape of shapes) shape.points = shape.points.map(([x, y]) => [-x, y]);
    }
    return shapes;
  }

  // Draws shapes on a menu picture.
  function paint(ctx, shapes, x, y, scale) {
    for (const shape of shapes) {
      ctx.beginPath();
      for (const [px, py] of shape.points) ctx.lineTo(x + px * scale, y + py * scale);
      if (shape.width) {
        ctx.lineWidth = shape.width * scale;
        ctx.strokeStyle = shape.color;
        ctx.stroke();
      } else {
        ctx.fillStyle = shape.color;
        ctx.fill();
      }
    }
  }

  // ---------- Game actions ----------

  const inside = (cell) => cell && cell.x >= 0 && cell.x < COLS && cell.y >= 0 && cell.y < ROWS;
  const pieceAt = (cell) => grid.get(Track.key(cell.x, cell.y));
  const trainOn = (cell) => train !== null && Track.occupies(train, cell.x, cell.y);

  function refuseBusy() {
    say("The train is on that track!");
    playSound("horn");
  }

  function placeTrack(cell, type) {
    if (trainOn(cell)) return refuseBusy();
    const rot = Track.bestRotation(grid, cell.x, cell.y, type);
    grid.set(Track.key(cell.x, cell.y), { type, rot });
    playSound("place");
    say("Nice! Tap a track to turn it.");
  }

  function placeTrain(cell, style) {
    const next = Track.createTrain(grid, cell.x, cell.y);
    if (!next) {
      say(pieceAt(cell) ? "Join 3 or more tracks first!" : "Put the train on a track!");
      return;
    }
    train = { ...next, style };
    setRunning(true);
    playSound("horn");
    say("All aboard! 🚄");
  }

  function erase(cell) {
    if (trainOn(cell)) {
      train = null;
      setRunning(false);
      say("Train removed.");
    } else if (grid.delete(Track.key(cell.x, cell.y))) {
      playSound("place");
      say("Track removed.");
    }
  }

  function tap(cell) {
    if (trainOn(cell)) {
      playSound("horn");
      say("Toot toot!");
    } else if (pieceAt(cell)) {
      const piece = pieceAt(cell);
      piece.rot = (piece.rot + 1) % 4;
      playSound("place");
    }
  }

  // Moves a track already on the board; dropping it outside removes it.
  function moveTrack(from, to) {
    if (trainOn(from) || (inside(to) && trainOn(to))) return refuseBusy();
    const piece = pieceAt(from);
    if (!inside(to)) return erase(from);
    if (pieceAt(to)) {
      say("There is already a track there.");
      return;
    }
    grid.delete(Track.key(from.x, from.y));
    grid.set(Track.key(to.x, to.y), piece);
    playSound("place");
  }

  function loadExample() {
    grid.clear();
    train = null;
    const put = (x, y, type, rot) => grid.set(Track.key(x, y), { type, rot });
    for (let x = 3; x <= 8; x++) {
      put(x, 1, "straight", 0);
      put(x, 6, "straight", 0);
    }
    for (let y = 2; y <= 5; y++) {
      put(2, y, "straight", 1);
      put(9, y, "straight", 1);
    }
    put(2, 1, "corner", 3);
    put(9, 1, "corner", 0);
    put(9, 6, "corner", 1);
    put(2, 6, "corner", 2);
    setRunning(false);
    say("Now drag a train onto the track!");
  }

  // ---------- Input ----------

  let selected = null; // menu button picked by tapping it
  let drag = null; // { item } from the menu, or { cell } from the board

  function cellAt(event) {
    const rect = board.getBoundingClientRect();
    const border = board.clientLeft;
    const x = Math.floor(((event.clientX - rect.left - border) / board.clientWidth) * COLS);
    const y = Math.floor(((event.clientY - rect.top - border) / board.clientHeight) * ROWS);
    return { x, y };
  }

  function use(item, cell) {
    const { kind, value } = item.dataset;
    if (kind === "track") placeTrack(cell, value);
    else if (kind === "train") placeTrain(cell, value);
    else erase(cell);
  }

  function select(item) {
    if (selected) selected.classList.remove("selected");
    selected = item;
    if (selected) selected.classList.add("selected");
  }

  function startDrag(event, source) {
    drag = { ...source, id: event.pointerId, x: event.clientX, y: event.clientY, moved: false };
  }

  function endDrag() {
    if (drag && drag.ghost) drag.ghost.remove();
    drag = null;
  }

  for (const item of document.querySelectorAll(".item")) {
    item.addEventListener("pointerdown", (event) => {
      if (event.button === 0 && !drag) startDrag(event, { item });
    });
    // Keyboard "clicks" have no pointer (detail 0).
    item.addEventListener("click", (event) => {
      if (event.detail === 0) select(selected === item ? null : item);
    });
  }

  board.addEventListener("pointerdown", (event) => {
    const cell = cellAt(event);
    if (event.button === 0 && !drag && inside(cell)) startDrag(event, { cell });
  });

  window.addEventListener("pointermove", (event) => {
    if (!drag || event.pointerId !== drag.id) return;
    if (Math.hypot(event.clientX - drag.x, event.clientY - drag.y) > 8) drag.moved = true;
    if (!drag.moved) return;
    if (!drag.ghost) {
      const picture = drag.item
        ? drag.item.querySelector("canvas, .icon")
        : pieceAt(drag.cell) && document.querySelector(`[data-value="${pieceAt(drag.cell).type}"] canvas`);
      if (!picture) return;
      drag.ghost = picture.cloneNode(true);
      drag.ghost.id = "ghost";
      if (drag.ghost.getContext) drag.ghost.getContext("2d").drawImage(picture, 0, 0);
      document.body.append(drag.ghost);
    }
    drag.ghost.style.left = `${event.clientX}px`;
    drag.ghost.style.top = `${event.clientY}px`;
  });

  window.addEventListener("pointerup", (event) => {
    if (!drag || event.pointerId !== drag.id) return;
    const { item, cell: from, moved } = drag;
    const to = cellAt(event);
    endDrag();
    if (item) {
      if (!moved) {
        select(selected === item ? null : item);
        if (selected) say("Now tap the board, or drag it there.");
      } else if (inside(to)) {
        select(null);
        use(item, to);
      }
    } else if (moved && (to.x !== from.x || to.y !== from.y)) {
      if (selected && selected.dataset.kind === "erase") erase(from);
      else if (pieceAt(from)) moveTrack(from, to);
    } else if (selected && selected.dataset.value !== pieceAt(from)?.type) {
      use(selected, from);
      // Only one train at a time, so put it down; tracks and the eraser stay picked.
      if (selected.dataset.kind === "train" && train) select(null);
    } else {
      tap(from); // also turns a track when the same kind of piece is picked
    }
  });

  window.addEventListener("pointercancel", endDrag);

  goButton.addEventListener("click", () => setRunning(!running));
  document.getElementById("horn").addEventListener("click", () => playSound("horn"));
  document.getElementById("example").addEventListener("click", loadExample);
  document.getElementById("clear").addEventListener("click", () => {
    grid.clear();
    train = null;
    setRunning(false);
    say("Drag a track from the menu onto the grass!");
  });
  soundButton.addEventListener("click", () => {
    soundOn = !soundOn;
    soundButton.textContent = soundOn ? "🔊 Sound on" : "🔇 Sound off";
    soundButton.setAttribute("aria-pressed", String(soundOn));
    if (!soundOn) Object.values(sounds).forEach((sound) => sound.pause());
    else if (running) playSound("motor");
  });

  // ---------- Menu pictures ----------

  for (const item of document.querySelectorAll(".item")) {
    const canvas = item.querySelector("canvas");
    if (!canvas) continue;
    const ctx = canvas.getContext("2d");
    const { kind, value } = item.dataset;
    if (kind === "track") {
      paint(ctx, trackShapes({ type: value, rot: 0 }), 0, 0, canvas.width);
    } else {
      paint(ctx, carShapes(TRAINS[value], null), 27, canvas.height / 2, 1);
      paint(ctx, carShapes(TRAINS[value], "front"), 81, canvas.height / 2, 1);
    }
  }

  // ---------- Game engine ----------

  const k = kaplay({
    canvas: board,
    width: COLS * CELL,
    height: ROWS * CELL,
    pixelDensity: Math.min(window.devicePixelRatio || 1, 2),
    global: false,
    debug: false,
  });

  function draw(shapes, scale) {
    for (const shape of shapes) {
      const pts = shape.points.map(([x, y]) => k.vec2(x * scale, y * scale));
      const color = k.Color.fromHex(shape.color);
      if (shape.width) k.drawLines({ pts, color, width: shape.width * scale, join: "miter" });
      else k.drawPolygon({ pts, color });
    }
  }

  // Runs `paintAt` with the origin moved to (x, y) and turned by `angle` radians.
  function drawAt(x, y, angle, paintAt) {
    k.pushTransform();
    k.pushTranslate(k.vec2(x * CELL, y * CELL));
    k.pushRotate((angle * 180) / Math.PI);
    paintAt();
    k.popTransform();
  }

  const grass = [k.Color.fromHex("#9bdb76"), k.Color.fromHex("#8fd16a")];

  k.onDraw(() => {
    for (let y = 0; y < ROWS; y++) {
      for (let x = 0; x < COLS; x++) {
        k.drawRect({ pos: k.vec2(x * CELL, y * CELL), width: CELL, height: CELL, color: grass[(x + y) % 2] });
      }
    }
    for (const [cell, piece] of grid) {
      const [x, y] = cell.split(",").map(Number);
      drawAt(x, y, 0, () => draw(trackShapes(piece), CELL));
    }
    if (!train) return;
    const cars = Track.carPositions(train);
    for (let i = cars.length - 1; i >= 0; i--) {
      const nose = i === 0 ? "front" : i === cars.length - 1 ? "back" : null;
      drawAt(cars[i].x, cars[i].y, cars[i].angle, () => draw(carShapes(TRAINS[train.style], nose), 1));
    }
  });

  k.onUpdate(() => {
    // Cap the step so the train does not jump after the tab has been hidden.
    if (running && Track.moveTrain(grid, train, SPEED * Math.min(k.dt(), 0.05))) {
      playSound("passby");
      say("End of the line. Going back!");
    }
  });
})();
