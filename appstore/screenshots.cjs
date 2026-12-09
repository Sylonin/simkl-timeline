// Captures the appstore screenshots in each platform's emulator.
//
// The emulator can't run a sync: its plugin host has no timeline pin API, so the plugin reports
// "Check the Pebble app". This script therefore runs the real plugin on demo data in the test
// world (test/world.cjs), runs PKJS on the result to get the messages it would send the watch, and
// sends those messages to the watch app with `pebble send-app-message`. The plugin's pins go to
// the emulator's timeline with `pebble insert-pin`.
//
// Run from the project root after `pebble build`:
//   node appstore/screenshots.cjs [platform ...]
// It restarts each platform's emulator with empty storage, and writes
// appstore/screenshots/<platform>_<n>-<screen>.png.
const { spawnSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const vm = require('node:vm');
const { createWorld, DAY } = require('../test/world.cjs');

const ROOT = path.join(__dirname, '..');
const PBW = path.join(ROOT, 'build/simkl-timeline.pbw');
const OUT = path.join(__dirname, 'screenshots');
const UUID = require('../package.json').pebble.uuid;
const PLATFORMS = ['aplite', 'basalt', 'chalk', 'diorite', 'emery', 'flint', 'gabbro'];

// Real airings from Simkl's calendar files for the week of 9 December 2026 (US Eastern time),
// given as days after the capture day so the screenshots always show the same week.
const CAPTURE_AT = '18:00';
const SHOWS = [
  { id: 2832359, slug: 'scrubs', title: 'Scrubs', network: 'ABC (US)', day: 0, at: '20:00', season: 2, episode: 10, name: 'My Wonderful Life', runtime: null, finale: 2 },
  { id: 1644988, slug: 'abbott-elementary', title: 'Abbott Elementary', network: 'ABC (US)', day: 0, at: '20:30', season: 6, episode: 8, name: 'Parents', runtime: null, finale: 1 },
  { id: 1583148, slug: 'ghosts-us', title: 'Ghosts (US)', network: 'CBS', day: 1, at: '20:00', season: 6, episode: 3, name: 'Died Hard: A Ghosts Christmas (1)', runtime: 21 },
  { id: 2087827, slug: 'elsbeth', title: 'Elsbeth', network: 'CBS', day: 1, at: '21:00', season: 4, episode: 8, name: 'Birder Most Fowl', runtime: null, finale: 1 },
  { id: 1833779, slug: 'percy-jackson-and-the-olympians', title: 'Percy Jackson and the Olympians', network: 'Disney+', day: 2, at: '03:00', season: 3, episode: 8, name: 'The Gods Vote How to Kill Us', runtime: null, finale: 2 },
  { id: 1800885, slug: 'tulsa-king', title: 'Tulsa King', network: 'Paramount+', day: 2, at: '03:00', season: 4, episode: 9, name: 'Nerved Up', runtime: null },
  { id: 1218, slug: 'the-simpsons', title: 'The Simpsons', network: 'FOX', day: 4, at: '20:00', season: 38, episode: 11, name: 'Bog', runtime: 23 },
  { id: 2693509, slug: 'dexter-resurrection', title: 'Dexter: Resurrection', network: 'Paramount+ with Showtime', day: 4, at: '20:00', season: 2, episode: 7, name: 'Game On', runtime: null },
  { id: 1575290, slug: 'yellowjackets', title: 'Yellowjackets', network: 'Paramount+ with Showtime', day: 4, at: '21:00', season: 4, episode: 4, name: 'Burnout', runtime: null },
];
const ANIME = [
  { id: 2830472, slug: 'kusuriya-no-hitorigoto', title: 'The Apothecary Diaries', network: null, day: 2, at: '09:00', episode: 11, name: 'Episode 11', runtime: 25 },
  { id: 41422, slug: 'meitantei-conan', title: 'Case Closed', network: 'YTV (JP)', day: 3, at: '04:00', episode: 1223, name: 'A Challenge from Edogawa Conan: Murder on Misohito Island (Inciting Incident)', runtime: 25 },
];
const MOVIES = [
  { id: 2242503, slug: 'dune-part-three', title: 'Dune: Part Three', day: 6, genres: ['Science Fiction', 'Adventure'] },
  { id: 1959961, slug: 'avengers-doomsday', title: 'Avengers: Doomsday', day: 7, genres: ['Action', 'Science Fiction'] },
];

const sleep = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);

function localDay(day) {
  const d = new Date();
  d.setDate(d.getDate() + day);
  return d;
}

function localTime(day, hhmm) {
  const d = localDay(day);
  const [h, m] = hhmm.split(':').map(Number);
  d.setHours(h, m, 0, 0);
  return d.getTime();
}

function isoDate(day) {
  const d = localDay(day);
  return [d.getFullYear(), String(d.getMonth() + 1).padStart(2, '0'), String(d.getDate()).padStart(2, '0')].join('-');
}

function addAiring(w, kind, list, x) {
  w.setItem(list, x.id, x.title, 'watching', { slug: x.slug });
  const episode = { episode: x.episode, title: x.name, runtime: x.runtime, url: '' };
  if (x.season !== undefined) episode.season = x.season;
  const cdn = w.sim.cdn[kind];
  cdn.calendar.push({ simkl_id: x.id, date: new Date(localTime(x.day, x.at)).toISOString(), finale_type: x.finale || null, episode });
  cdn.metadata[x.id] = { title: x.title, network: x.network, ids: { simkl_id: x.id, slug: x.slug } };
}

// The plugin's sync on the demo data, with the default settings.
async function demoWorld(now) {
  const w = createWorld();
  w.clock.now = now;
  w.signIn();
  w.setSettings({});
  for (const x of SHOWS) addAiring(w, 'tv', 'shows', x);
  for (const x of ANIME) addAiring(w, 'anime', 'anime', x);
  for (const m of MOVIES) {
    w.setItem('movies', m.id, m.title, 'plantowatch', { slug: m.slug });
    w.setMovie(m.id, { title: m.title, runtime: null, genres: m.genres, dates: { US: [[3, isoDate(m.day)]] } });
    w.sim.movies[m.id].ids.slug = m.slug;
  }
  const result = await w.syncAll('manual');
  if (result.text !== 'done') throw new Error('demo sync failed: ' + JSON.stringify(result));
  return w;
}

// What PKJS sends the watch app when it opens, read from the localStorage the plugin wrote.
async function pkjsMessages(local) {
  const sent = [];
  const listeners = {};
  const context = {
    Pebble: {
      addEventListener: (name, fn) => { listeners[name] = fn; },
      sendAppMessage: (msg, ack) => { sent.push(msg); setImmediate(ack); },
      invokeAction: async () => ({ ok: true, text: 'done' }),
    },
    localStorage: { getItem: (k) => (local.has(k) ? local.get(k) : null), setItem: (k, v) => local.set(k, String(v)) },
    require,
    console,
    setTimeout,
    clearTimeout,
  };
  vm.runInNewContext(fs.readFileSync(path.join(ROOT, 'src/pkjs/index.js'), 'utf8'), context);
  listeners.appmessage({ payload: { Cmd: 1, Reason: 0 } });
  await new Promise((resolve) => setTimeout(resolve, 500));
  // The status after the sync, then the list. READY would make the watch say hello again.
  const status = sent.filter((m) => m.Cmd === 10).pop();
  return [status].concat(sent.filter((m) => m.Cmd >= 11 && m.Cmd <= 13));
}

function pebble(args, check = true) {
  const r = spawnSync('pebble', args, { cwd: ROOT, encoding: 'utf8' });
  if (check && r.status !== 0) throw new Error('pebble ' + args.join(' ') + ' failed:\n' + r.stdout + r.stderr);
  return r;
}

function emu(platform, command, ...args) {
  return pebble([command, '--emulator', platform, '--vnc'].concat(args));
}

// `pebble kill` and `pebble wipe` act on every platform, so they would also stop or clear an
// emulator another project is using. These two act on one platform, the way pebble-tool does.
function stopEmulator(platform) {
  let info = {};
  try {
    info = JSON.parse(fs.readFileSync(path.join(os.tmpdir(), 'pb-emulator.json'), 'utf8'))[platform] || {};
  } catch (_e) {
    return;
  }
  const pids = [];
  for (const version of Object.values(info)) {
    for (const proc of [version.qemu, version.pypkjs, version.websockify]) if (proc) pids.push(proc.pid);
  }
  const alive = (pid) => {
    try {
      process.kill(pid, 0);
      return true;
    } catch (_e) {
      return false;
    }
  };
  for (const pid of pids.filter(alive)) process.kill(pid);
  for (let i = 0; i < 50 && pids.some(alive); i++) sleep(100);
}

function wipeEmulator(platform) {
  const legacy = path.join(os.homedir(), '.pebble-sdk');
  const root = fs.existsSync(legacy) ? legacy : path.join(process.env.XDG_DATA_HOME || path.join(os.homedir(), '.local/share'), 'pebble-sdk');
  if (!fs.existsSync(root)) return;
  // One directory per SDK version, holding one per platform: flash, timeline and PKJS storage.
  for (const version of fs.readdirSync(root).filter((name) => /^\d+(\.\d+)+$/.test(name))) {
    fs.rmSync(path.join(root, version, platform), { recursive: true, force: true });
  }
}

// The first install after the emulator starts often fails with "Connection refused".
function install(platform) {
  for (let i = 0; i < 12; i++) {
    const r = pebble(['install', '--emulator', platform, '--vnc', PBW], false);
    if (r.status === 0 && (r.stdout + r.stderr).includes('App install succeeded')) return;
    sleep(10000);
  }
  throw new Error('install on ' + platform + ' kept failing');
}

function sendMessage(platform, msg, keys) {
  const ints = [];
  const strings = [];
  for (const [name, value] of Object.entries(msg)) {
    (typeof value === 'string' ? strings : ints).push(keys[name] + '=' + value);
  }
  const args = [];
  if (ints.length) args.push('--int', ...ints);
  if (strings.length) args.push('--string', ...strings);
  emu(platform, 'send-app-message', ...args);
}

function insertPin(platform, pin) {
  // The emulator can't run a pluginAction; the pin looks the same without it.
  const shown = Object.assign({}, pin);
  delete shown.actions;
  const file = path.join(OUT, '.pin.json');
  fs.writeFileSync(file, JSON.stringify(shown));
  emu(platform, 'insert-pin', '--id', pin.id, '--app-uuid', UUID, file);
  fs.unlinkSync(file);
}

function capture(platform, messages, pins, keys) {
  const press = (button, wait = 1200) => {
    emu(platform, 'emu-button', 'click', button);
    sleep(wait);
  };
  const shot = (name) => emu(platform, 'screenshot', '--no-open', path.join(OUT, platform + '_' + name + '.png'));

  emu(platform, 'emu-set-time', CAPTURE_AT + ':00');
  install(platform);
  // Let PKJS answer the launch first; its "Check the Pebble app" would replace the demo status.
  sleep(8000);
  for (const msg of messages) sendMessage(platform, msg, keys);
  for (const pin of pins) insertPin(platform, pin);
  sleep(1500);

  shot('3-list');
  press('select');
  shot('4-detail');
  // Back to the list, then out of the app to the watchface: install started it, not the launcher.
  press('back');
  press('back');
  if (platform !== 'aplite') {
    // The launcher opens on the app last used, with its glance; aplite has no glances.
    // Newer firmware (flint) scrolls the glance text once, then shows it from the start again.
    press('select', 5000);
    shot('5-glance');
    press('back');
  }
  press('down');
  sleep(1500);
  shot('1-timeline');
  press('select');
  shot('2-pin');
}

async function main() {
  const platforms = process.argv.length > 2 ? process.argv.slice(2) : PLATFORMS;
  const now = localTime(0, CAPTURE_AT);
  const w = await demoWorld(now);
  const messages = await pkjsMessages(w.local);
  // The emulator, like the Pebble app, shows pins up to 3 days ahead.
  const pins = [...w.phone.pins.values()].filter((p) => Date.parse(p.time) >= now && Date.parse(p.time) < now + 3 * DAY);
  const keys = JSON.parse(fs.readFileSync(path.join(ROOT, 'build/appinfo.json'), 'utf8')).appKeys;

  fs.mkdirSync(OUT, { recursive: true });
  for (const platform of platforms) {
    for (const f of fs.readdirSync(OUT)) if (f.startsWith(platform + '_')) fs.unlinkSync(path.join(OUT, f));
    console.log(platform);
    stopEmulator(platform);
    wipeEmulator(platform);
    capture(platform, messages, pins, keys);
    stopEmulator(platform);
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
