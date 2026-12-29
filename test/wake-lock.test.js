const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const script = fs.readFileSync(path.join(__dirname, "../src/wake-lock.js"), "utf8");
const flush = () => new Promise((resolve) => setImmediate(resolve));

function setup(request, hidden = false) {
  const document = new EventTarget();
  document.hidden = hidden;
  const warnings = [];
  vm.runInNewContext(script, {
    document,
    navigator: request ? { wakeLock: { request } } : {},
    console: { warn: (...args) => warnings.push(args) },
  });
  const visibility = (value) => {
    document.hidden = value;
    document.dispatchEvent(new Event("visibilitychange"));
  };
  return { visibility, warnings };
}

function sentinel() {
  const lock = new EventTarget();
  lock.released = false;
  lock.release = async () => {
    lock.released = true;
    lock.dispatchEvent(new Event("release"));
  };
  return lock;
}

test("keeps the screen awake while visible and reacquires on return", async () => {
  const locks = [];
  const { visibility } = setup(async (type) => {
    assert.equal(type, "screen");
    const lock = sentinel();
    locks.push(lock);
    return lock;
  });
  await flush();
  assert.equal(locks.length, 1);
  visibility(true);
  assert.equal(locks[0].released, true);
  visibility(false);
  await flush();
  assert.equal(locks.length, 2);
  assert.equal(locks[1].released, false);
});

test("releases a lock acquired after the page becomes hidden", async () => {
  let resolveFirst;
  let calls = 0;
  const first = sentinel();
  const { visibility } = setup(() => {
    calls++;
    return calls === 1 ? new Promise((resolve) => { resolveFirst = resolve; }) : Promise.resolve(sentinel());
  });
  visibility(true);
  resolveFirst(first);
  await flush();
  assert.equal(first.released, true);
  assert.equal(calls, 1);
  visibility(false);
  await flush();
  assert.equal(calls, 2);
});

test("retries if the page returns while a request is still pending", async () => {
  let rejectFirst;
  let calls = 0;
  const { visibility } = setup(() => {
    calls++;
    return calls === 1 ? new Promise((resolve, reject) => { rejectFirst = reject; }) : Promise.resolve(sentinel());
  });
  visibility(true);
  visibility(false);
  assert.equal(calls, 1);
  rejectFirst(new Error("hidden"));
  await flush();
  assert.equal(calls, 2);
});

test("reports unsupported or denied locks and retries on returning", async () => {
  assert.equal(setup(null).warnings.length, 1);
  let calls = 0;
  const { visibility, warnings } = setup(() => {
    calls++;
    return calls === 1 ? Promise.reject(new Error("denied")) : Promise.resolve(sentinel());
  });
  await flush();
  assert.equal(warnings.length, 1);
  visibility(true);
  visibility(false);
  await flush();
  assert.equal(calls, 2);
});
