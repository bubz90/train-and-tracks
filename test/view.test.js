const test = require("node:test");
const assert = require("node:assert");
const View = require("../src/view.js");

test("screen points map to the board through pan and zoom", () => {
  const camera = { x: 1000, y: 500, zoom: 2 };
  assert.deepStrictEqual(View.toWorld(camera, 800, 600, 400, 300), { x: 1000, y: 500 });
  assert.deepStrictEqual(View.toWorld(camera, 800, 600, 0, 0), { x: 800, y: 350 });
});

test("a tilted view squashes the board top to bottom", () => {
  const camera = { x: 1000, y: 500, zoom: 2, tilt: 0.5 };
  assert.deepStrictEqual(View.toWorld(camera, 800, 600, 0, 0), { x: 800, y: 200 });
  View.pan(camera, 100, 100, 2000, 800);
  assert.deepStrictEqual([camera.x, camera.y], [1050, 600]);
});

test("panning follows the zoom and stops at the board edges", () => {
  const camera = { x: 100, y: 100, zoom: 2 };
  View.pan(camera, 100, 0, 1000, 800);
  assert.deepStrictEqual([camera.x, camera.y], [150, 100]);
  View.pan(camera, -9999, 9999, 1000, 800);
  assert.deepStrictEqual([camera.x, camera.y], [0, 800]);
});
