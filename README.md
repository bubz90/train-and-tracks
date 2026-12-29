# Train & Tracks

A top view drag-and-drop bullet train game for kids, with a toy railway look
inspired by PLARAIL: blue plastic track and chunky Shinkansen trains.

## Play

Open `index.html` in a modern web browser (Chrome, Edge, Firefox or Safari).
There is nothing to install or build.

1. Drag tracks (straight, corner, cross) from the menu onto the grass.
   Tap a track to turn it, drag it to move it, or use the eraser.
2. Drag a train (N700S, Hayabusa or Komachi) onto at least 3 joined tracks.
3. Watch it go! It turns back at the end of the line.

Not sure how to start? Press **Example** to get a ready-made loop.

## Customize

| What                        | Where                                                  |
| --------------------------- | ------------------------------------------------------ |
| Train colours, new trains   | `TRAINS` in `src/game.js` (and a button in `index.html`) |
| Grid size and train speed   | `CELL`, `COLS`, `ROWS`, `SPEED` in `src/game.js`       |
| Train and track look        | `carShapes`, `trackShapes` in `src/game.js`            |
| Track pieces, train length  | `PIECES`, `CAR_COUNT` in `src/track.js`                |
| Sounds                      | `assets/sounds/`                                       |

The grid keeps a 3:2 shape on screen; if you change `COLS` or `ROWS`, also update
`aspect-ratio` in `style.css`.

## Test

```sh
npm test
```

## Credits

- Game engine: [KAPLAY](https://kaplayjs.com) (MIT), see `vendor/`.
- Sounds: [OpenSFX](https://github.com/OpenTTD/OpenSFX) (CC BY 3.0), see
  [`assets/sounds/CREDITS.md`](assets/sounds/CREDITS.md).

All artwork is original, drawn in code. PLARAIL is a trademark of TOMY. This
project is not affiliated with or endorsed by TOMY or any railway company.
