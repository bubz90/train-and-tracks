# Train & Tracks

A top view drag-and-drop bullet train game for kids, with a toy railway look
inspired by PLARAIL: blue plastic track and chunky Shinkansen trains.

## Play

Open `index.html` in a modern web browser (Chrome, Edge, Firefox or Safari).
There is nothing to install or build.

1. Drag tracks (straight, station, corner, cross) from the menu onto the grass.
   Tap a track to turn it, or use the eraser to remove it.
   A Y switch has one way in and two ways out (straight or a 90° corner).
   Trains take turns, and the yellow arrow shows where the next one will go.
   Trains coming back from either way out rejoin the way in. Keep tapping to
   get left- and right-turning versions.
2. Drag a train onto at least 3 joined tracks. The Trains tab has High speed
   (N700S, Hayabusa, Komachi, Hokkaido, Kagayaki, Tsubasa, Tsubame, Doctor
   Yellow, Pink Ribbon), Metro (red, orange, yellow, green, blue and
   purple lines) and Others (steam train). Shinkansen are fastest, metro trains are moderate and
   steam trains are slowest, puffing smoke as they go.
3. Add trees, houses, buildings and tunnels to decorate your map.
   Trees, houses and buildings need an empty cell; tunnels can sit on tracks.
4. Watch them go! A train stops for one second at each station, with a chime, turns back at
   the end of the line, waits behind the train in front, and turns back if it
   meets one head-on. It toots its horn whenever it comes close to another train.

Drag empty grass or track, or use the arrow keys, to move around the map, and use
the slider on the right, or its **➕** and **➖** buttons, to zoom. **🎯** below it
brings the middle of the map back to the middle of the screen.
**🧊 2.5D** switches between a tilted view, where trains, trees and buildings have
height and shadows, and the flat top view; your choice is remembered.
To remove a track, use the eraser. Tap a train to have the camera follow it;
**🎥 Stop following**, clicking anywhere else on the map, or moving the map
yourself, lets go. **Music** and
**Sound** switch the audio; it starts after your first click or key press.
The number in the top-right corner shows the frames per second.
While the game is visible, it asks the browser to keep the screen awake.
This depends on browser support and device settings; it may be unavailable
in some browsers or when the device is low on power.

The game is saved in your browser as you play, so it is still there after a
reload. **Clear** starts again. To keep a board for later, press **💾 Save**;
**📂 Load** lists your saves, to open one (replacing the board on screen) or
delete it.

Not sure how to start? The **📂 Load** menu also has a **Simple example** (one
loop with a station and a train) and a **Complex example** (one of every train,
with stations, Y switches, crossings and scenery).

## Install as an app

Installing needs the game to be served over `https` (any static web host) or
from `localhost`; it is not offered when `index.html` is opened as a file.

```sh
npm start   # then open http://localhost:8080
```

- Chrome or Edge: press **Install** in the game, or the icon in the address bar.
- Safari on iPhone or iPad: Share, then **Add to Home Screen**.
- Safari on Mac: File, then **Add to Dock**.

After the first visit it also works offline. When adding a game file, list it in
`FILES` in `sw.js`. The PNG icons are made from `assets/icons/icon.svg`.

## Customize

| What                        | Where                                                  |
| --------------------------- | ------------------------------------------------------ |
| Train colours, new trains   | `TRAINS` in `src/game.js` (and a button in `index.html`) |
| Map size and train speed    | `CELL`, `COLS`, `ROWS`, `SPEED` in `src/game.js`       |
| Music and kacha-kacha       | `MELODY`, `BASS`, `clack` in `src/audio.js`            |
| Zoom range                  | the `#zoom` slider in `index.html`                     |
| Train and track look        | `carShapes`, `trackShapes` in `src/game.js`            |
| Track pieces, train length  | `PIECES`, `CAR_COUNT` in `src/track.js`                |
| Sounds                      | `assets/sounds/`                                       |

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
