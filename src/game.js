// Drawing (with the KAPLAY game engine), drag and drop, camera controls and sounds.
(function () {
  "use strict";

  const CELL = 64;
  const COLS = 40;
  const ROWS = 32;
  const PAN_SPEED = 600; // screen pixels per second
  const CLACK_EVERY = 1; // cells the train travels between "kacha" sounds

  // Metro lines are told apart by their stripe colour.
  const metro = (stripe) => ({ body: "#f4f6f8", roof: "#26384a", stripe, kind: "metro", speed: 2.2 });

  // Add a train here (and a button in index.html) to make a new one.
  const TRAINS = {
    n700s: { body: "#f4f6f8", roof: "#f4f6f8", stripe: "#1f4fbf", speed: 3.8 },
    e5: { body: "#f4f6f8", roof: "#0f8f7e", stripe: "#ef5da8", speed: 4 },
    e6: { body: "#f4f6f8", roof: "#d81f3c", stripe: "#8a8f99", speed: 3.5 },
    "doctor-yellow": { body: "#ffd21f", roof: "#ffd21f", stripe: "#1f4fbf", speed: 3.6 }, // the track inspector
    e7: { body: "#f6f1e3", roof: "#2a5caa", stripe: "#c8912f", speed: 3.4 },
    h5: { body: "#f4f6f8", roof: "#0f8f7e", stripe: "#8e5bc0", speed: 4.1 },
    e3: { body: "#d5dae1", roof: "#7a4fa0", stripe: "#f5a400", speed: 3.2 },
    800: { body: "#f4f6f8", roof: "#f4f6f8", stripe: "#c8102e", speed: 3.3 },
    "pink-ribbon": { body: "#fff0f6", roof: "#ffc2dc", stripe: "#f0428d", bow: "#e8246f", speed: 3.7 },
    metro: metro("#e64045"), // the red line
    "metro-orange": metro("#f7931d"),
    "metro-yellow": metro("#f5c400"),
    "metro-green": metro("#1faa59"),
    "metro-blue": metro("#1e88e5"),
    "metro-purple": metro("#8e5bc0"),
    steam: { body: "#c48c45", roof: "#263238", stripe: "#a83d32", kind: "steam", speed: 1.1 },
  };

  const grid = new Map(); // "x,y" -> { type, rot }
  const props = new Map(); // "x,y" -> { type }
  let trains = []; // each is { trail, head, style }
  const meetings = new WeakMap(); // train -> the trains it is close to
  let running = false;
  let puffs = []; // smoke, each is { x, y, age } in cells and seconds
  let puffIn = 0;
  const PUFF_EVERY = 0.3;
  const PUFF_LIFE = 1.8;

  const board = document.getElementById("board");
  const message = document.getElementById("message");
  const goButton = document.getElementById("go");
  const followButton = document.getElementById("follow");
  let followed = null; // the train the camera stays on
  const soundButton = document.getElementById("sound");
  const musicButton = document.getElementById("music");
  const zoomSlider = document.querySelector("#zoom input");

  const camera = { x: (COLS * CELL) / 2, y: (ROWS * CELL) / 2, zoom: Number(zoomSlider.value), tilt: 1 };
  // 2.5D: the board is seen from the front, and things on it have height.
  const TILT = 0.75;
  const VIEW_KEY = "train-and-tracks-view";
  const CAR_HEIGHT = 12; // board pixels
  const viewButton = document.getElementById("view");
  const raised = () => camera.tilt < 1;

  // The browser does the squashing: KAPLAY would squash a turned picture along
  // its own length, leaving gaps in the track. So it draws onto a taller canvas.
  board.parentElement.style.setProperty("--tilt", TILT);

  function setRaised(value) {
    camera.tilt = value ? TILT : 1;
    board.classList.toggle("raised", value);
    viewButton.textContent = value ? "🧊 2.5D on" : "🧊 2.5D off";
    viewButton.setAttribute("aria-pressed", String(value));
  }
  try {
    setRaised(localStorage.getItem(VIEW_KEY) !== "flat");
  } catch {
    setRaised(true);
  }
  viewButton.addEventListener("click", () => {
    setRaised(!raised());
    try {
      localStorage.setItem(VIEW_KEY, raised() ? "raised" : "flat");
    } catch {
      // Not remembered, which is harmless.
    }
  });
  let clackDistance = 0;

  const say = (text) => { message.textContent = text; };

  // ---------- Sounds ----------

  let soundOn = true;
  let musicOn = true;
  const sounds = {};
  for (const name of ["horn", "motor", "passby", "place"]) {
    const url = `assets/sounds/${name}.wav`;
    sounds[name] = new Audio(url);
    // Some built-in browsers cannot play a file from file:// but can read it, so
    // hand the player a copy held in memory.
    sounds[name].addEventListener("error", () => {
      const request = new XMLHttpRequest();
      request.responseType = "blob";
      request.onload = () => { sounds[name].src = URL.createObjectURL(request.response); };
      request.open("GET", url);
      request.send();
    }, { once: true });
  }
  sounds.motor.loop = true;
  sounds.motor.volume = 0.2; // quiet enough to hear the rail clacks
  sounds.horn.volume = 0.35; // it toots often, whenever trains meet

  function playSound(name) {
    if (!soundOn) return;
    sounds[name].currentTime = 0;
    // Browsers may refuse to play before the first click; that is harmless.
    sounds[name].play().catch(() => {});
  }

  function setRunning(value) {
    running = value && trains.length > 0;
    goButton.disabled = trains.length === 0;
    goButton.textContent = running ? "⏸️ Stop" : "▶️ Go";
    if (running) playSound("motor");
    else sounds.motor.pause();
    // Trains are added and removed through here, so the followed one may be gone.
    follow(trains.includes(followed) ? followed : null);
  }

  function follow(train) {
    followed = train;
    followButton.disabled = trains.length === 0;
    followButton.textContent = followed ? "🎥 Stop following" : "🎥 Follow";
    followButton.setAttribute("aria-pressed", String(followed !== null));
  }

  // ---------- Shapes ----------

  // A shape is a filled convex polygon, or a line when it has a width.
  // The board (KAPLAY) and the menu pictures are drawn from the same shapes.

  function stationShapes(piece) {
    const rect = (color, x, y, width, height) => ({
      color,
      points: [[x, y], [x + width, y], [x + width, y + height], [x, y + height]],
    });
    const shapes = [
      rect("#aebdca", 0.08, 0.04, 0.84, 0.23),
      rect("#e8edf0", 0.08, 0.04, 0.84, 0.07),
      rect("#d9e6ee", 0.08, 0.73, 0.84, 0.23),
      rect("#e8edf0", 0.08, 0.89, 0.84, 0.07),
      rect("#546c80", 0.2, 0.1, 0.6, 0.06),
      rect("#546c80", 0.24, 0.16, 0.05, 0.1),
      rect("#546c80", 0.71, 0.16, 0.05, 0.1),
      rect("#ffd34e", 0.7, 0.02, 0.18, 0.1),
      rect("#f5fbff", 0.73, 0.04, 0.12, 0.06),
    ];
    return shapes.map((shape) => ({
      ...shape,
      points: shape.points.map(([x, y]) => {
        let dx = x - 0.5;
        let dy = y - 0.5;
        for (let i = 0; i < piece.rot; i++) [dx, dy] = [-dy, dx];
        return [dx + 0.5, dy + 0.5];
      }),
    }));
  }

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
      ...(piece.type === "station" ? stationShapes(piece) : []),
      ...lines(0, 0.54, "#0d4f9e"),
      ...lines(0, 0.48, "#2388e8"),
      ...[-0.15, 0.15].flatMap((offset) => lines(offset, 0.08, "#1565c0")),
      ...ridges,
      ...pegs,
      ...(piece.type === "switch" ? arrowShapes(routes[piece.turn ? 1 : 0]) : []),
    ];
  }

  // Shows which way the next train will leave a switch.
  function arrowShapes(route) {
    const p = Track.segmentPoint(route, 0.75);
    const cos = Math.cos(p.angle);
    const sin = Math.sin(p.angle);
    const triangle = (color, size) => ({
      color,
      points: [[1, 0], [-0.6, 0.85], [-0.6, -0.85]].map(([along, across]) => [
        p.x + size * (along * cos - across * sin),
        p.y + size * (along * sin + across * cos),
      ]),
    });
    return [triangle("#17324d", 0.19), triangle("#ffd43b", 0.13)];
  }

  function propShapes(type) {
    const polygon = (color, points) => ({ color, points });
    const rect = (color, x, y, width, height) => polygon(color, [
      [x, y], [x + width, y], [x + width, y + height], [x, y + height],
    ]);
    if (type === "tree") {
      return [
        rect("#80512c", 0.44, 0.65, 0.12, 0.27),
        polygon("#176b3b", [[0.5, 0.08], [0.12, 0.62], [0.88, 0.62]]),
        polygon("#258c4b", [[0.5, 0.28], [0.19, 0.76], [0.81, 0.76]]),
        polygon("#35a85b", [[0.5, 0.45], [0.27, 0.85], [0.73, 0.85]]),
      ];
    }
    if (type === "house") {
      return [
        rect("#f4c46a", 0.16, 0.43, 0.68, 0.46),
        polygon("#b84638", [[0.08, 0.46], [0.5, 0.12], [0.92, 0.46]]),
        rect("#8c5837", 0.43, 0.64, 0.16, 0.25),
        rect("#9ee7f3", 0.23, 0.52, 0.15, 0.14),
        rect("#9ee7f3", 0.62, 0.52, 0.15, 0.14),
      ];
    }
    if (type === "building") {
      return [
        rect("#687d91", 0.18, 0.18, 0.64, 0.72),
        rect("#4d647a", 0.12, 0.12, 0.76, 0.12),
        ...[0.29, 0.52, 0.75].flatMap((x) => [0.36, 0.59].map((y) => rect("#c7f1ff", x - 0.06, y, 0.12, 0.13))),
        rect("#34485b", 0.43, 0.72, 0.14, 0.18),
      ];
    }
    if (type === "tunnel") {
      return [
        rect("#6b6256", 0.06, 0.52, 0.88, 0.38),
        polygon("#867b6c", [[0.06, 0.55], [0.1, 0.34], [0.21, 0.18], [0.38, 0.08], [0.62, 0.08], [0.79, 0.18], [0.9, 0.34], [0.94, 0.55]]),
        polygon("#303944", [[0.23, 0.56], [0.26, 0.37], [0.34, 0.24], [0.43, 0.18], [0.57, 0.18], [0.66, 0.24], [0.74, 0.37], [0.77, 0.56]]),
        rect("#746a5e", 0.05, 0.52, 0.9, 0.1),
      ];
    }
    if (type === "station") {
      return [
        rect("#d9e6ee", 0.08, 0.64, 0.84, 0.13),
        rect("#546c80", 0.14, 0.3, 0.72, 0.08),
        rect("#546c80", 0.2, 0.38, 0.06, 0.29),
        rect("#546c80", 0.74, 0.38, 0.06, 0.29),
        rect("#ffd34e", 0.65, 0.1, 0.22, 0.16),
        rect("#f5fbff", 0.68, 0.13, 0.16, 0.1),
      ];
    }
    return [];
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
    const circle = (color, x, y, radius) => ({
      color,
      points: Array.from({ length: 12 }, (_, i) => [
        x + radius * Math.cos((i * Math.PI) / 6),
        y + radius * Math.sin((i * Math.PI) / 6),
      ]),
    });
    const orient = (shapes) => {
      if (nose === "back") {
        for (const shape of shapes) shape.points = shape.points.map(([x, y]) => [-x, y]);
      }
      return shapes;
    };
    // A box with its corners cut off.
    const rounded = (color, x, y, width, height, cut) => ({
      color,
      points: [
        [x + cut, y], [x + width - cut, y], [x + width, y + cut], [x + width, y + height - cut],
        [x + width - cut, y + height], [x + cut, y + height], [x, y + height - cut], [x, y + cut],
      ],
    });
    // Toy wheels poking out on both sides.
    const wheels = (...xs) =>
      xs.flatMap((x) => [-15.5, 11.5].map((y) => box("#3b4048", x, y, 10, 4)));
    const coupler = box("#6b727c", -29, -3, 4, 6);
    if (style.kind === "metro") {
      const shapes = [
        ...wheels(-18, 8),
        rounded("#17324d", -26, -13.5, 52, 27, 5),
        rounded(style.body, -24.5, -12, 49, 24, 4),
        box(style.stripe, -24.5, -10.5, 49, 4.5),
        box(style.stripe, -24.5, 6, 49, 4.5),
        rounded("#c5ced6", -19, -6, 38, 12, 3),
        // Air conditioning units on the roof.
        ...[-15, 5].flatMap((x) => [
          box(style.roof, x, -4.5, 10, 9),
          box("#8fa0ad", x + 2, -2.5, 6, 1.5),
          box("#8fa0ad", x + 2, 1, 6, 1.5),
        ]),
      ];
      if (nose) {
        const lamp = nose === "front" ? "#ffd34e" : "#e64045";
        shapes.push(
          rounded(style.roof, 17, -10, 7, 20, 3),
          box(lamp, 22, -8, 3, 4),
          box(lamp, 22, 4, 3, 4),
          coupler,
        );
      } else {
        // Pantograph on the middle car.
        shapes.push(
          box("#34383d", -3, -0.75, 6, 1.5),
          box("#34383d", -4.5, -5, 2, 10),
          box("#34383d", 2.5, -5, 2, 10),
        );
      }
      return orient(shapes);
    }
    if (style.kind === "steam") {
      if (nose === "front") {
        return [
          ...wheels(-21, -7, 7),
          box("#202a30", -26, -13.5, 49, 27),
          // Buffer beam and buffers.
          box(style.stripe, 22, -13, 4, 26),
          circle("#6b727c", 27, -9, 3),
          circle("#6b727c", 27, 9, 3),
          // Boiler and smokebox.
          rounded("#3b4a52", -9, -9, 32, 18, 4),
          box("#5d707a", -9, -4, 27, 3),
          ...[-7, 8].map((x) => box(style.body, x, -9, 2.5, 18)),
          rounded("#202a30", 14, -9, 9, 18, 4),
          // Chimney, seen from above.
          circle("#8a979e", 16, 0, 6),
          circle("#11181c", 16, 0, 3.5),
          circle(style.body, 1, 0, 5),
          circle("#ffd34e", 24, 0, 3),
          // Cab roof.
          rounded("#263238", -26, -13, 18, 26, 3),
          rounded(style.stripe, -23, -10, 12, 20, 3),
          box(style.body, -23, -1, 12, 2),
          coupler,
        ];
      }
      const shapes = [
        ...wheels(-18, 8),
        rounded("#263238", -26, -13.5, 52, 27, 3),
        rounded(style.stripe, -24, -12, 48, 24, 3),
        rounded(style.roof, -22, -8, 44, 16, 4),
        box(style.body, -20, -1, 40, 2),
        ...[-15, -3, 9].map((x) => box(style.body, x, -3, 6, 6)),
      ];
      if (nose) shapes.push(coupler);
      return orient(shapes);
    }
    const shapes = [
      ...wheels(-18, 6),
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
      shapes.push(coupler);
      if (nose === "front" && !style.bow) shapes.push(box("#17324d", -15, -4, 11, 8), box("#ffd43b", -13, -2.5, 4, 5));
    } else if (!style.bow) {
      shapes.push(box("#17324d", -16, -3, 9, 6), box("#17324d", 7, -3, 9, 6));
    }
    if (style.bow) {
      // A ribbon tied on the roof of every car.
      for (const x of nose ? [-10] : [-12, 10]) {
        for (const side of [-1, 1]) {
          shapes.push({ color: style.bow, points: [[x, 0], [x + side * 8, -6], [x + side * 8, 6]] });
        }
        shapes.push(circle("#ffffff", x, 0, 3.5), circle(style.bow, x, 0, 2.5));
      }
    }
    return orient(shapes);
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
  const propAt = (cell) => props.get(Track.key(cell.x, cell.y));
  const trainAt = (cell) => trains.find((train) => Track.occupies(train, cell.x, cell.y));
  const trainOn = (cell) => trainAt(cell) !== undefined;

  function refuseBusy() {
    say("The train is on that track!");
    playSound("horn");
  }

  function placeTrack(cell, type) {
    if (trainOn(cell)) return refuseBusy();
    if (["tree", "house", "building"].includes(propAt(cell)?.type)) {
      say("Move that prop before placing a track.");
      return;
    }
    grid.set(Track.key(cell.x, cell.y), Track.bestPiece(grid, cell.x, cell.y, type));
    playSound("place");
    say(type === "switch" ? "Trains take turns: straight, then corner!" : "Nice! Tap a track to turn it.");
  }

  function placeProp(cell, type) {
    if (props.has(Track.key(cell.x, cell.y))) {
      say("There is already a prop there.");
      return;
    }
    if (pieceAt(cell) && !["tunnel", "station"].includes(type)) {
      say("Trees, houses and buildings need an empty cell.");
      return;
    }
    props.set(Track.key(cell.x, cell.y), { type });
    playSound("place");
    say(type === "tunnel" || type === "station" ? `Nice! ${type} placed.` : "Nice! Prop placed.");
  }

  function placeTrain(cell, style) {
    if (trainOn(cell)) {
      say("There is already a train there.");
      return false;
    }
    const next = Track.createTrain(grid, cell.x, cell.y, trains);
    if (!next) {
      if (!pieceAt(cell)) say("Put the train on a track!");
      else if (Track.createTrain(grid, cell.x, cell.y)) say("No room next to the other train!");
      else say("Join 3 or more tracks first!");
      return false;
    }
    trains.push({ ...next, style });
    setRunning(true);
    playSound("horn");
    say("All aboard! 🚄");
    return true;
  }

  function erase(cell) {
    const train = trainAt(cell);
    if (train) {
      trains = trains.filter((other) => other !== train);
      setRunning(running);
      say("Train removed.");
    } else if (props.delete(Track.key(cell.x, cell.y))) {
      playSound("place");
      say("Prop removed.");
    } else if (grid.delete(Track.key(cell.x, cell.y))) {
      playSound("place");
      say("Track removed.");
    }
  }

  function tap(cell, train = trainAt(cell)) {
    if (train && trains.includes(train)) {
      follow(train);
      playSound("horn");
      say("Toot toot! Following this train.");
    } else if (pieceAt(cell)) {
      Track.turnPiece(pieceAt(cell));
      playSound("place");
    }
  }

  function moveProp(from, to) {
    const prop = propAt(from);
    if (!inside(to)) return erase(from);
    if (props.has(Track.key(to.x, to.y))) {
      say("There is already a prop there.");
      return;
    }
    if (pieceAt(to) && !["tunnel", "station"].includes(prop.type)) {
      say("Trees, houses and buildings need an empty cell.");
      return;
    }
    props.delete(Track.key(from.x, from.y));
    props.set(Track.key(to.x, to.y), prop);
    playSound("place");
  }

  function loadExample({ id, name, width, height }) {
    // Put it in the middle of the screen, zoomed out if it would not fit between the menus.
    const left = Math.max(0, Math.min(COLS - width, Math.floor(camera.x / CELL - width / 2)));
    const top = Math.max(0, Math.min(ROWS - height, Math.floor(camera.y / CELL - height / 2)));
    const fit = Math.min(
      (board.clientWidth - 320) / (width * CELL),
      (board.parentElement.clientHeight - 200) / (height * CELL * camera.tilt),
    );
    restore({
      ...Examples.create(id, left, top),
      camera: { x: (left + width / 2) * CELL, y: (top + height / 2) * CELL, zoom: Math.min(camera.zoom, Math.max(0.5, fit)) },
    });
    say(trains.length ? `${name}: all aboard!` : "Now drag a train onto the track!");
  }

  // ---------- Input ----------

  let selected = null; // menu button picked by tapping it
  let drag = null; // { item } from the menu, or { cell } from the board

  // The cell under the pointer, at ground level or `height` board pixels above it.
  function cellAt(event, height = 0) {
    const rect = board.getBoundingClientRect();
    const point = View.toWorld(camera, rect.width, rect.height, event.clientX - rect.left, event.clientY - rect.top);
    return { x: Math.floor(point.x / CELL), y: Math.floor((point.y + height) / CELL) };
  }

  function use(item, cell) {
    const { kind, value } = item.dataset;
    if (kind === "track") placeTrack(cell, value);
    else if (kind === "train") return placeTrain(cell, value);
    else if (kind === "prop") placeProp(cell, value);
    else erase(cell);
  }

  function select(item) {
    if (selected) selected.classList.remove("selected");
    selected = item;
    if (selected) selected.classList.add("selected");
  }

  const tabs = [...document.querySelectorAll(".menu-tab")];

  function activateTab(tab, focus = false) {
    for (const candidate of tabs) {
      const active = candidate === tab;
      candidate.setAttribute("aria-selected", String(active));
      candidate.tabIndex = active ? 0 : -1;
      document.getElementById(candidate.getAttribute("aria-controls")).hidden = !active;
    }
    select(null);
    if (focus) tab.focus();
  }

  tabs.forEach((tab, index) => {
    tab.addEventListener("click", () => activateTab(tab));
    tab.addEventListener("keydown", (event) => {
      let next;
      if (event.key === "ArrowRight") next = (index + 1) % tabs.length;
      else if (event.key === "ArrowLeft") next = (index + tabs.length - 1) % tabs.length;
      else if (event.key === "Home") next = 0;
      else if (event.key === "End") next = tabs.length - 1;
      if (next === undefined) return;
      event.preventDefault();
      activateTab(tabs[next], true);
    });
  });

  function startDrag(event, source) {
    const { clientX: x, clientY: y } = event;
    drag = { ...source, id: event.pointerId, x, y, lastX: x, lastY: y, moved: false };
  }

  function endDrag() {
    if (drag && drag.ghost) drag.ghost.remove();
    board.classList.remove("panning");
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
    if (event.button !== 0 || drag) return;
    const cell = cellAt(event);
    // A raised train is drawn above its cell, so look for its roof first.
    const train = (raised() && trainAt(cellAt(event, CAR_HEIGHT))) || trainAt(cell);
    if (!train) follow(null); // a click anywhere else lets go of the followed train
    // Only props can be dragged; dragging anywhere else moves the map.
    // The train is noted now, as a fast one may have moved on by the time the tap ends.
    startDrag(event, { cell, pan: !propAt(cell), train });
  });

  window.addEventListener("pointermove", (event) => {
    if (!drag || event.pointerId !== drag.id) return;
    if (Math.hypot(event.clientX - drag.x, event.clientY - drag.y) > 8) drag.moved = true;
    if (!drag.moved) return;
    if (drag.pan) {
      follow(null);
      View.pan(camera, drag.lastX - event.clientX, drag.lastY - event.clientY, COLS * CELL, ROWS * CELL);
      drag.lastX = event.clientX;
      drag.lastY = event.clientY;
      board.classList.add("panning");
      return;
    }
    if (!drag.ghost) {
      const picture = drag.item
        ? drag.item.querySelector("canvas, .icon")
        : document.querySelector(`[data-kind="prop"][data-value="${propAt(drag.cell)?.type}"] canvas`);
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
    const { item, cell: from, moved, pan, train } = drag;
    // The panels float over the board, so check what is really under the pointer.
    const over = document.elementFromPoint(event.clientX, event.clientY);
    const to = over === board ? cellAt(event) : null;
    endDrag();
    if (item) {
      if (!moved) {
        select(selected === item ? null : item);
        if (selected) say("Now tap the board, or drag it there.");
      } else if (inside(to)) {
        select(null);
        use(item, to);
      }
    } else if (pan && (moved || !inside(from))) {
      // The map has already moved, and there is nothing to tap beyond its edge.
    } else if (moved && (!to || to.x !== from.x || to.y !== from.y)) {
      // Dropping on the menu removes; dropping on another panel does nothing.
      if (!to && !over?.closest("#menu")) return;
      if (selected && selected.dataset.kind === "erase") erase(from);
      else if (propAt(from)) moveProp(from, to);
    } else if (selected && selected.dataset.value !== pieceAt(from)?.type) {
      // Put a train down once placed; tracks and the eraser stay picked.
      if (use(selected, from)) select(null);
    } else {
      tap(from, train); // also turns a track when the same kind of piece is picked
    }
  });

  window.addEventListener("pointercancel", endDrag);

  goButton.addEventListener("click", () => setRunning(!running));
  followButton.addEventListener("click", () => {
    follow(followed ? null : trains[0]);
    if (followed) say("Tap another train to follow it.");
  });
  document.getElementById("horn").addEventListener("click", () => playSound("horn"));
  document.getElementById("clear").addEventListener("click", () => {
    grid.clear();
    props.clear();
    trains = [];
    setRunning(false);
    say("Drag a track or prop from the menu onto the grass!");
  });
  soundButton.addEventListener("click", () => {
    soundOn = !soundOn;
    showAudio();
    if (!soundOn) Object.values(sounds).forEach((sound) => sound.pause());
    else if (running) playSound("motor");
  });
  musicButton.addEventListener("click", () => {
    musicOn = !musicOn;
    showAudio();
  });

  function showAudio() {
    soundButton.textContent = soundOn ? "🔊 Sound on" : "🔇 Sound off";
    soundButton.setAttribute("aria-pressed", String(soundOn));
    musicButton.textContent = musicOn ? "🎵 Music on" : "🎵 Music off";
    musicButton.setAttribute("aria-pressed", String(musicOn));
    Synth.setMusic(soundOn && musicOn);
  }

  function unlockAudio() {
    Synth.unlock();
    // A restored game is already running, but its motor could not start without a click.
    if (running && sounds.motor.paused) playSound("motor");
  }
  for (const type of ["pointerdown", "pointerup", "keydown"]) window.addEventListener(type, unlockAudio);

  // ---------- Camera ----------

  const ARROWS = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
  const held = new Set();

  window.addEventListener("keydown", (event) => {
    // Leave shortcuts such as "back" (Cmd or Alt + arrow) to the browser.
    if (!ARROWS[event.key] || event.altKey || event.ctrlKey || event.metaKey) return;
    event.preventDefault(); // also stops the arrows moving a focused zoom slider
    held.add(event.key);
  });
  window.addEventListener("keyup", (event) => held.delete(event.key));
  window.addEventListener("blur", () => held.clear());
  zoomSlider.addEventListener("input", () => { camera.zoom = Number(zoomSlider.value); });
  for (const button of document.querySelectorAll("#zoom button[data-step]")) {
    button.addEventListener("click", () => {
      // Two slider steps of 0.05 make 10%. The slider stops at its own limits.
      zoomSlider.stepUp(2 * Number(button.dataset.step));
      camera.zoom = Number(zoomSlider.value);
    });
  }
  document.getElementById("center").addEventListener("click", () => {
    follow(null);
    Object.assign(camera, { x: (COLS * CELL) / 2, y: (ROWS * CELL) / 2 });
  });

  // ---------- Saving ----------

  // localStorage works when the game is opened as a file, and the state is small.
  const SAVE_KEY = "train-and-tracks";
  let lastSaved = null;

  const snapshot = () => Save.pack({ grid, props, trains, running, camera, soundOn, musicOn });
  const unpack = (text) => Save.unpack(text, { cols: COLS, rows: ROWS, styles: Object.keys(TRAINS) });

  function save() {
    const text = snapshot();
    // Unchanged games are not rewritten, so an idle second window keeps quiet.
    if (text === lastSaved) return;
    try {
      localStorage.setItem(SAVE_KEY, text);
      lastSaved = text;
    } catch {
      // Storage is blocked or full: the game still works, it just is not kept.
    }
  }

  // Puts a saved board in place of the current one. The sound switches are left alone.
  function restore(saved) {
    grid.clear();
    props.clear();
    puffs = [];
    for (const [cell, piece] of saved.grid) grid.set(cell, piece);
    for (const [cell, prop] of saved.props) props.set(cell, prop);
    trains = saved.trains;
    if (saved.camera) {
      zoomSlider.value = saved.camera.zoom; // the slider keeps it within its range
      Object.assign(camera, saved.camera, { zoom: Number(zoomSlider.value) });
      View.pan(camera, 0, 0, COLS * CELL, ROWS * CELL);
    }
    setRunning(saved.running);
  }

  function load() {
    let text = null;
    try {
      text = localStorage.getItem(SAVE_KEY);
    } catch {
      return;
    }
    const saved = unpack(text);
    if (!saved) return;
    soundOn = saved.soundOn;
    musicOn = saved.musicOn;
    showAudio();
    restore(saved);
    if (grid.size || props.size) say("Welcome back!");
  }

  load();
  lastSaved = snapshot();
  setInterval(() => { if (!document.hidden) save(); }, 1000);
  document.addEventListener("visibilitychange", () => { if (document.hidden) save(); });

  // ---------- Named saves ----------

  // Kept apart from the autosave, so Clear and later play leave them alone.
  const SLOTS_KEY = "train-and-tracks-saves";
  const loadMenu = document.getElementById("load-menu");
  const loadButton = document.getElementById("load");
  const savesList = document.getElementById("saves");

  function readSlots() {
    try {
      return Save.unpackSlots(localStorage.getItem(SLOTS_KEY));
    } catch {
      return [];
    }
  }

  // False if storage is blocked or full.
  function writeSlots(slots) {
    try {
      localStorage.setItem(SLOTS_KEY, JSON.stringify(slots));
      return true;
    } catch {
      return false;
    }
  }

  function showSaves(open) {
    savesList.hidden = !open;
    loadButton.setAttribute("aria-expanded", String(open));
    if (open) listSaves();
  }

  function listSaves() {
    const button = (text, label, onClick) => {
      const element = document.createElement("button");
      element.type = "button";
      element.textContent = text;
      if (label) element.setAttribute("aria-label", label);
      element.addEventListener("click", onClick);
      return element;
    };
    const item = (className, ...children) => {
      const element = document.createElement("li");
      element.className = className;
      element.append(...children);
      return element;
    };
    const examples = Examples.list.map((example) => item("", button(`⭐ ${example.name}`, null, () => {
      showSaves(false);
      loadExample(example);
    })));
    const rows = readSlots().reverse().map((slot) => {
      const when = new Date(slot.time).toLocaleString([], { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
      return item(
        "",
        button(`${slot.name} · ${when}`, null, () => {
          const saved = unpack(slot.game);
          showSaves(false);
          if (!saved) return say("That save cannot be opened.");
          restore(saved);
          say(`Loaded ${slot.name}!`);
        }),
        button("🗑️", `Delete ${slot.name}`, () => {
          writeSlots(readSlots().filter((other) => other.name !== slot.name));
          listSaves();
        }),
      );
    });
    if (!rows.length) rows.push(item("empty", "No saves yet"));
    savesList.replaceChildren(item("heading", "Examples"), ...examples, item("heading", "My saves"), ...rows);
  }

  document.getElementById("save").addEventListener("click", () => {
    const slots = Save.addSlot(readSlots(), snapshot(), Date.now());
    say(writeSlots(slots) ? `Saved as ${slots[slots.length - 1].name}!` : "Could not save: storage is full or blocked.");
    if (!savesList.hidden) listSaves();
  });
  loadButton.addEventListener("click", () => showSaves(savesList.hidden));
  window.addEventListener("pointerdown", (event) => {
    if (!loadMenu.contains(event.target)) showSaves(false);
  });
  window.addEventListener("keydown", (event) => {
    if (event.key === "Escape") showSaves(false);
  });

  // ---------- Menu pictures ----------

  for (const item of document.querySelectorAll(".item")) {
    const canvas = item.querySelector("canvas");
    if (!canvas) continue;
    const ctx = canvas.getContext("2d");
    const { kind, value } = item.dataset;
    if (kind === "track") {
      paint(ctx, trackShapes({ type: value, rot: 0 }), 0, 0, canvas.width);
    } else if (kind === "train") {
      paint(ctx, carShapes(TRAINS[value], null), 27, canvas.height / 2, 1);
      paint(ctx, carShapes(TRAINS[value], "front"), 81, canvas.height / 2, 1);
    } else {
      paint(ctx, propShapes(value), 0, 0, canvas.width);
    }
  }

  // ---------- Game engine ----------

  const k = kaplay({
    canvas: board,
    // No width or height: the canvas fills #stage and follows window resizes.
    background: "#cdeeff",
    pixelDensity: Math.min(window.devicePixelRatio || 1, 2),
    global: false,
    debug: false,
    texFilter: "linear",
    spriteAtlasPadding: 2,
  });

  // ---------- Sprites ----------

  // Drawing every polygon on every frame is far too slow for a full board, so each
  // kind of track, prop and car is painted once and then stamped as a picture.

  // Picture pixels per board pixel, enough to stay sharp when zoomed in.
  const SHARP = 2 * Math.min(window.devicePixelRatio || 1, 2);
  const EDGE = 2; // room around a cell for the smoothed edges of its shapes
  const TILE = CELL + 2 * EDGE;
  const CAR = { width: 64, height: 36 };

  function loadPicture(name, width, height, paintPicture) {
    const canvas = document.createElement("canvas");
    canvas.width = Math.ceil(width * SHARP);
    canvas.height = Math.ceil(height * SHARP);
    const ctx = canvas.getContext("2d");
    ctx.scale(SHARP, SHARP);
    paintPicture(ctx);
    k.loadSprite(name, canvas);
  }

  const trackPicture = ({ type, mirrored, turn }) => `track-${type}-${Boolean(mirrored)}-${Boolean(turn)}`;
  const carPicture = (style, nose) => `car-${style}-${nose}`;

  const pieces = ["straight", "station", "corner", "cross"].map((type) => ({ type }));
  for (const mirrored of [false, true]) {
    for (const turn of [false, true]) pieces.push({ type: "switch", mirrored, turn });
  }
  for (const piece of pieces) {
    loadPicture(trackPicture(piece), TILE, TILE, (ctx) => paint(ctx, trackShapes({ ...piece, rot: 0 }), EDGE, EDGE, CELL));
  }
  for (const type of ["tree", "house", "building", "tunnel", "station"]) {
    loadPicture(`prop-${type}`, TILE, TILE, (ctx) => paint(ctx, propShapes(type), EDGE, EDGE, CELL));
  }
  for (const [name, style] of Object.entries(TRAINS)) {
    for (const nose of ["front", "back", null]) {
      loadPicture(carPicture(name, nose), CAR.width, CAR.height, (ctx) =>
        paint(ctx, carShapes(style, nose), CAR.width / 2, CAR.height / 2, 1));
    }
  }
  // White car outlines, tinted and stacked to give the cars sides in 2.5D.
  // "base" has the wheels and coupler, "wall" is the body above them.
  const sidePicture = (part, style, nose) => `${part}-${TRAINS[style].kind || "bullet"}-${nose}`;
  const sideStyles = new Map(Object.entries(TRAINS).map(([name, style]) => [style.kind || "bullet", name]));
  for (const name of sideStyles.values()) {
    for (const nose of ["front", "back", null]) {
      const shapes = carShapes(TRAINS[name], nose);
      for (const part of ["base", "wall"]) {
        const wanted = part === "base" ? shapes : shapes.filter(({ color }) => !["#3b4048", "#6b727c"].includes(color));
        loadPicture(sidePicture(part, name, nose), CAR.width, CAR.height, (ctx) =>
          paint(ctx, wanted.map((shape) => ({ ...shape, color: "#ffffff" })), CAR.width / 2, CAR.height / 2, 1));
      }
    }
  }

  const shade = (hex, amount) => {
    const color = k.Color.fromHex(hex);
    return k.rgb(color.r * amount, color.g * amount, color.b * amount);
  };
  const chassis = k.Color.fromHex("#2b333c");
  // The layers of a car's side from the ground up, each [height, color].
  const sides = Object.fromEntries(Object.entries(TRAINS).map(([name, style]) => {
    const wall = shade(style.kind === "steam" ? style.roof : style.body, style.kind === "steam" ? 1.2 : 0.72);
    const stripe = shade(style.stripe, 0.85);
    return [name, [[0, chassis], [2, chassis], [4, wall], [6, stripe], [8, wall], [10, wall]]];
  }));

  loadPicture("puff", 40, 40, (ctx) => {
    ctx.fillStyle = "#ffffff";
    ctx.arc(20, 20, 20, 0, 2 * Math.PI);
    ctx.fill();
  });

  // Stamps a picture centred on (x, y), in cells, turned by `angle` radians.
  function stamp(sprite, x, y, angle, width, height, color, opacity = 1) {
    k.drawSprite({
      sprite,
      pos: k.vec2(x * CELL, y * CELL),
      width,
      height,
      angle: (angle * 180) / Math.PI,
      anchor: "center",
      color,
      opacity,
    });
  }

  const black = k.rgb(0, 0, 0);
  const trackEdge = k.rgb(90, 100, 120);
  // How tall each prop stands in 2.5D, compared with its flat picture.
  const PROP_SIZE = { tree: 1.1, house: 1, building: 1.3, tunnel: 1, station: 1 };

  function drawCar({ style, nose }, { x, y, angle }) {
    let height = 0;
    if (raised()) {
      for (const [level, color] of sides[style]) {
        const part = level < 4 ? "base" : "wall";
        stamp(sidePicture(part, style, nose), x, y - level / CELL, angle, CAR.width, CAR.height, color);
      }
      height = CAR_HEIGHT;
    }
    stamp(carPicture(style, nose), x, y - height / CELL, angle, CAR.width, CAR.height);
  }

  // Props face the viewer: stretched so the tilt cancels out, with their feet on the ground.
  function drawProp(type, x, y) {
    if (!raised()) {
      stamp(`prop-${type}`, x + 0.5, y + 0.5, 0, TILE, TILE);
      return;
    }
    const size = PROP_SIZE[type];
    const height = (TILE * size) / camera.tilt;
    // The bottom of each picture's art is about 0.4 of a cell below its middle.
    stamp(`prop-${type}`, x + 0.5, y + 0.85 - (0.4 * size) / camera.tilt, 0, TILE * size, height);
  }

  const grass = [k.Color.fromHex("#9bdb76"), k.Color.fromHex("#8fd16a")];

  // Refreshed twice a second, so the number is steady enough to read.
  const fpsCounter = document.getElementById("fps");
  setInterval(() => {
    fpsCounter.textContent = `${Math.round(k.debug.fps())} FPS`;
  }, 500);

  k.onDraw(() => {
    k.pushTransform();
    k.pushTranslate(k.vec2(k.width() / 2, k.height() / 2));
    k.pushScale(k.vec2(camera.zoom));
    k.pushTranslate(k.vec2(-camera.x, -camera.y));
    drawBoard();
    k.popTransform();
  });

  // Props on grass stand up in 2.5D; those on a track stay flat so trains can pass.
  const stands = (cell) => raised() && !pieceAt(cell);

  function drawBoard() {
    // Only the cells on screen need drawing. The canvas itself is not tilted.
    const flat = { ...camera, tilt: 1 };
    const first = View.toWorld(flat, k.width(), k.height(), 0, 0);
    const last = View.toWorld(flat, k.width(), k.height(), k.width(), k.height());
    // A prop standing just below the screen may still poke into it.
    const spare = raised() ? CELL : 0;
    const cells = [];
    for (let y = Math.max(0, Math.floor(first.y / CELL)); y < Math.min(ROWS, (last.y + spare) / CELL); y++) {
      for (let x = Math.max(0, Math.floor(first.x / CELL)); x < Math.min(COLS, last.x / CELL); x++) {
        cells.push({ x, y });
      }
    }
    // All the grass goes first: swapping between plain colour and pictures for
    // every cell would make the graphics card draw them one at a time.
    for (const { x, y } of cells) {
      k.drawRect({ pos: k.vec2(x * CELL, y * CELL), width: CELL, height: CELL, color: grass[(x + y) % 2] });
    }
    // A car or puff just off screen may still show, so allow a cell around the edges.
    const onScreen = ({ x, y }) => x * CELL > first.x - CELL && x * CELL < last.x + CELL
      && y * CELL > first.y - CELL && y * CELL < last.y + CELL;
    const cars = [];
    for (const train of trains) {
      const positions = Track.carPositions(train);
      positions.forEach((position, i) => {
        if (!onScreen(position)) return;
        const nose = i === 0 ? "front" : i === positions.length - 1 ? "back" : null;
        cars.push({ style: train.style, nose, position });
      });
    }
    // The last car goes first, so the front of a train lies on top.
    cars.reverse();

    // Everything lying on the ground: flat props, track edges, tracks and shadows.
    if (raised()) {
      // Every edge goes first, so none covers the track next to it.
      for (const { x, y } of cells) {
        const piece = pieceAt({ x, y });
        if (piece) stamp(trackPicture(piece), x + 0.5, y + 0.5 + 4 / CELL, (piece.rot * Math.PI) / 2, TILE, TILE, trackEdge);
      }
    }
    const standing = []; // drawn from back to front, each is { depth, draw }
    for (const cell of cells) {
      const { x, y } = cell;
      const prop = propAt(cell);
      if (prop && !stands(cell)) stamp(`prop-${prop.type}`, x + 0.5, y + 0.5, 0, TILE, TILE);
      const piece = pieceAt(cell);
      if (piece) stamp(trackPicture(piece), x + 0.5, y + 0.5, (piece.rot * Math.PI) / 2, TILE, TILE);
      if (prop && stands(cell)) {
        stamp("puff", x + 0.55, y + 0.85, 0, CELL * 0.8, CELL * 0.3, black, 0.18);
        standing.push({ depth: y + 0.85, draw: () => drawProp(prop.type, x, y) });
      }
    }
    for (const car of cars) {
      const { x, y, angle } = car.position;
      if (raised()) {
        const picture = sidePicture("base", car.style, car.nose);
        stamp(picture, x + 0.08, y + 0.1, angle, CAR.width, CAR.height, black, 0.2);
      }
      standing.push({ depth: y + 0.2, draw: () => drawCar(car, car.position) });
    }
    if (raised()) standing.sort((a, b) => a.depth - b.depth);
    for (const { draw } of standing) draw();

    // Drawn last so the smoke floats above every train.
    const lift = raised() ? (CAR_HEIGHT + 4) / CELL : 0;
    for (const puff of puffs) {
      if (!onScreen(puff)) continue;
      const t = puff.age / PUFF_LIFE;
      const size = 2 * (7 + 13 * t);
      // Stretched to stay round when the view is tilted.
      stamp("puff", puff.x, puff.y - lift, 0, size, size / camera.tilt, undefined, 0.95 * (1 - t));
    }
  }

  function updateSmoke(dt) {
    for (const puff of puffs) {
      // A light breeze.
      puff.x -= 0.12 * dt;
      puff.y -= 0.25 * dt;
      puff.age += dt;
    }
    puffs = puffs.filter((puff) => puff.age < PUFF_LIFE);

    if (!running) return;
    puffIn -= dt;
    if (puffIn > 0) return;
    puffIn = PUFF_EVERY;
    for (const train of trains) {
      if (TRAINS[train.style].kind !== "steam") continue;
      const [engine] = Track.carPositions(train);
      const chimney = 16 / CELL; // where carShapes draws it
      puffs.push({
        x: engine.x + Math.cos(engine.angle) * chimney,
        y: engine.y + Math.sin(engine.angle) * chimney,
        age: 0,
      });
    }
  }

  k.onUpdate(() => {
    // Cap the step so nothing jumps after the tab has been hidden.
    const dt = Math.min(k.dt(), 0.05);
    let dx = 0;
    let dy = 0;
    for (const arrow of held) {
      dx += ARROWS[arrow][0];
      dy += ARROWS[arrow][1];
    }
    if (held.size) follow(null);
    View.pan(camera, dx * PAN_SPEED * dt, dy * PAN_SPEED * dt, COLS * CELL, ROWS * CELL);
    if (followed) {
      // Glide to the middle car, which does not jump when the train turns back.
      const car = Track.carPositions(followed)[1];
      const ease = Math.min(1, dt * 8);
      View.pan(camera, (car.x * CELL - camera.x) * ease, (car.y * CELL - camera.y) * ease, COLS * CELL, ROWS * CELL);
    }
    updateSmoke(dt);

    if (!running) return;
    const { moved, ended, met, arrived } = Track.moveTrains(
      grid,
      trains,
      (train) => TRAINS[train.style].speed * dt,
      dt,
    );
    if (ended) {
      playSound("passby");
      say("End of the line. Going back!");
    }
    if (met) say("Toot! Going back!");
    if (arrived && soundOn) Synth.chime();
    // Let a toot finish rather than starting it over for the next pair.
    // if (Track.newMeeting(trains, meetings) && sounds.horn.paused) playSound("horn");
    if (!moved) return;
    clackDistance += Math.max(...trains.map((train) => TRAINS[train.style].speed)) * dt;
    if (clackDistance >= CLACK_EVERY) {
      clackDistance -= CLACK_EVERY;
      if (soundOn) Synth.clack();
    }
  });
})();
