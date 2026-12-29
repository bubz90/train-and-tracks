// Camera maths for the full screen board. No drawing here, so it can be tested with Node.
// A camera is { x, y, zoom, tilt }: the board pixel shown at the centre of the screen.
// A tilt under 1 squashes the board top to bottom, as if seen from the front.
(function (root) {
  "use strict";

  const clamp = (value, min, max) => Math.min(max, Math.max(min, value));

  // The board pixel under the screen point (sx, sy).
  function toWorld(camera, width, height, sx, sy) {
    return {
      x: camera.x + (sx - width / 2) / camera.zoom,
      y: camera.y + (sy - height / 2) / (camera.zoom * (camera.tilt || 1)),
    };
  }

  // Moves the camera by screen pixels, keeping the screen centre on the board.
  function pan(camera, dx, dy, boardWidth, boardHeight) {
    camera.x = clamp(camera.x + dx / camera.zoom, 0, boardWidth);
    camera.y = clamp(camera.y + dy / (camera.zoom * (camera.tilt || 1)), 0, boardHeight);
  }

  const api = { toWorld, pan };
  if (typeof module !== "undefined") module.exports = api;
  else root.View = api;
})(this);
