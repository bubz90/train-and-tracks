const test = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");

const read = (file) => fs.readFileSync(path.join(__dirname, "..", file), "utf8");

test("every file the game needs is saved for offline play", () => {
  const list = read("sw.js").match(/const FILES = \[([\s\S]*?)\]/)[1];
  const saved = [...list.matchAll(/"([^"]+)"/g)].map((match) => match[1]);
  const used = [
    ...[...read("index.html").matchAll(/(?:src|<link[^>]*href)="([^"]+)"/g)].map((match) => match[1]),
    ...JSON.parse(read("manifest.webmanifest")).icons.map((icon) => icon.src),
    ...fs.readdirSync(path.join(__dirname, "..", "assets/sounds")).map((name) => `assets/sounds/${name}`),
  ];
  for (const file of used) assert.ok(saved.includes(file), `${file} is missing from sw.js`);
  for (const file of saved) assert.ok(fs.existsSync(path.join(__dirname, "..", file)), `${file} does not exist`);
});
