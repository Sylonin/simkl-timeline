# Simkl Timeline

A Pebble watch app that puts upcoming episodes and movie releases from the user's Simkl lists on the Pebble timeline. `README.md` describes what users see. `docs/design.md` describes how the parts work together, the message protocol, storage and pin ids. When a change alters something `docs/design.md` describes, update it in the same commit.

The app needs the Core Devices Pebble app 2.1.0 or later. Rebble and older Pebble apps can't run it.

## Layout

| Path | Runs in | Job |
| --- | --- | --- |
| `src/c/` | watch | List, detail and sign-in windows, the daily Wakeup sync, the app glance. `comm.c` handles AppMessage, `model.c` holds state and persistent storage, `ui.c` holds fonts and date formatting. |
| `src/pkjs/index.js` | PebbleKit JS on the phone | Bridge between the watch (AppMessage) and the plugin (`Pebble.invokeAction`). Draws the sign-in QR code with `qrcode-generator`. |
| `src/plugin/index.js` | plugin engine on the phone | All Simkl logic: sign-in, list sync, schedules, timeline pins, Mark watched. |
| `src/config.html` | bundled settings page | One file with inline script. Talks to the plugin through `Pebble.sendMessage('plugin', …)`. |
| `test/` | Node | Plugin tests. `world.cjs` is the fake phone and the fake Simkl; `appstore/screenshots.cjs` uses it too. |
| `package.json` | | Manifest: uuid, platforms, permissions, plugin actions, message keys, resources. |
| `resources/images/` | | Launcher icons (see Icons). |
| `appstore/` | Node, emulator | Appstore listing: text, store icons, banner, screenshots and the script that captures them (see Appstore). |
| `devenv.nix`, `devenv.yaml`, `.envrc` | | Dev shell: Node.js, pebble-tool, the emulator's libraries, linters, git hooks. |
| `.clang-tidy`, `biome.json` | | Linter settings for the C and the JS, HTML and CSS (see Linters). |

## Commands

`devenv.nix` provides Node.js, pebble-tool 5.3.0 in a Python 3.12 venv, and the shared libraries that the emulator (qemu-pebble) loads through nix-ld. `.envrc` loads it with direnv, so run commands directly in this directory. pebble-tool keeps the SDK (4.44) in `~/.local/share/pebble-sdk`; on a new machine run `pebble sdk install latest` once.

The shell has no host C compiler and unsets `CC` and `AR`, because waf would use them instead of the SDK's ARM compiler (`gcc: error: unrecognized command-line option '-mthumb'`). Don't add a C compiler to `devenv.nix`.

`git commit` runs these hooks through prek: ripsecrets (a secret scanner), treefmt (nixfmt), Biome on staged JS, JSON and HTML files, and clang-tidy when a file in `src/c` changes. Run them on every file with `prek run --all-files`.

```sh
pebble build                                  # all seven platforms; runs npm install first
npm test                                      # plugin tests: node --test test/*.test.cjs
lint                                          # clang-tidy on src/c, then Biome; lint-c alone takes file names
pebble install --emulator emery               # Pebble Time 2
pebble screenshot --emulator emery --no-open --scale 3 /tmp/shot.png
pebble emu-button --emulator emery click select   # back, up, select, down; --duration, --repeat
pebble emu-app-config --emulator emery --uuid 4b7b70e6-67aa-4071-a811-2c4f6cfa316f   # the bundled settings page
pebble kill && pebble wipe                    # stop a stuck emulator and clear its storage
node appstore/screenshots.cjs emery           # store screenshots; no platform means all seven
```

Setup problems seen on this machine:

- Without a display, add `--vnc` to every command that takes `--emulator`.
- The first install after the emulator starts often fails with `Connection refused`. Retry every 10 seconds until it prints `App install succeeded`.
- `pebble logs --emulator emery` prints nothing through a pipe. Run it under a pty: `script -q -f -c "pebble logs --emulator emery" /tmp/logs.txt`.
- After changing `messageKeys`, run `pebble clean` before building. waf doesn't regenerate `message_keys.auto.h`.

### Linters

- `lint-c` writes `compile_commands.json` with `pebble compile-commands` when the file is missing or out of date, then runs clang-tidy on each C file in parallel. It uses the unwrapped clang-tidy, which takes the ARM target and the SDK's newlib headers from the compiler path in that file.
- The analysis covers emery only. Code that runs only on round or black-and-white watches (`UI_ROUND`, `PBL_IF_COLOR_ELSE`) isn't checked, and a value computed before `if (!UI_ROUND) return` looks like a dead store; compute it inside the round branch. To check another display group, run `pebble compile-commands --platform chalk` (or `diorite`), then `lint-c`, then `pebble compile-commands` to go back to emery.
- `biome.json` turns off the rules that conflict with the `var` and function style: `useArrowFunction`, `useTemplate`, `useOptionalChain` and `noInnerDeclarations`. Name an unused catch binding `_e`. In `src/plugin`, `noRestrictedGlobals` reports the globals the plugin engine lacks, the same list `test/world.cjs` blocks.
- Biome's formatter is off. Only nixfmt formats files.

## Verifying a change

- Plugin: run `npm test`, and add or change a test in `test/` for new behaviour. The emulator doesn't enforce the plugin engine's limits, so the tests are the only check of them.
- Watch app: build, install, take a screenshot and press through the changed screens. Check emery first, then one platform from each display group: basalt (colour), chalk or gabbro (round), diorite (black and white). Check aplite when memory use changes. The build prints each platform's free heap; aplite has about 6.8 KB.
- PKJS and settings page: install on the emulator and open the page with `pebble emu-app-config`. The browser ignores `pebblejs://close#`, so the page stays open after Save.
- The emulator can't show pins inserted by the plugin or a pin's Mark watched button (`pluginAction`). Those need the real Pebble app. Report them as unverified.

## Rules that are easy to break

### Plugin engine

- No timers and no browser globals. On Android, `setTimeout`, `setInterval`, `navigator`, `window`, `document` and similar throw "not available to plugins". iOS doesn't have them. When the plugin has to wait, it saves its progress and answers `wait:<ms>` (actions) or `retryAfterMs` (settings page), and the caller waits.
- Plugin state goes in `localStorage`, which PKJS shares and reads directly. Credentials (tokens, the device code) go in `Pebble.secureStorage`, which PKJS can't read. This needs Pebble app 2.1.0: before it, PKJS on Android wrote its own stale copy of `localStorage` back when it stopped ([mobileapp#497](https://github.com/coredevices/mobileapp/issues/497)).
- No state in variables between requests. The Pebble app starts the script fresh for every request.
- An action gets 20 seconds. `sync` stops starting new steps after `STEP_BUDGET_MS` (12 s) and answers `more`, and PKJS calls it again.
- Treat only a `TypeError` from `fetch` as "offline".
- `insertTimelinePin`, `deleteTimelinePin` and `pluginAction` need Pebble app 1.18. When they are missing, the plugin reports `needs_update` and tells the user to update the Pebble app.
- `test/world.cjs` reproduces these limits: getters that throw for timers and browser globals, `localStorage` and secure storage that persist between calls, and a fresh vm context for every call. Keep it in step with the real engine.

### Simkl API terms

- Don't call the watchlist endpoints (`/sync/*`) without a user action. The scheduled Wakeup sync only reads the public calendar files on `data.simkl.in`.
- Pull lists one request at a time. Movie lookups may run 3 at once.
- Every request carries `app-name` and `app-version`. Every pin links to the item's Simkl page, as Simkl's attribution rule requires.
- Refresh the token only within a day of expiry or after a `401`, and re-read the stored token first.
- A new host needs its own `Internet` entry in `usesPermissions`. The Pebble app blocks undeclared domains.

### Watch and phone contract

- `Cmd` numbers, `State` values and `ItemFlags` bits are defined in three places: `src/c/comm.h` and `src/c/model.h`, `src/pkjs/index.js`, and the Messages table in `docs/design.md`. Change all three together.
- Watch strings have fixed buffers (`TITLE_LEN` and the others in `model.h`). PKJS cuts every string with `truncateUtf8`, on a UTF-8 character boundary. Use it for any new text field.
- The watch holds its messages until PKJS sends `READY`, or for 6 seconds. PKJS sends one AppMessage at a time, because a second one in flight is rejected.
- The app glance template string can't exceed 150 bytes, and app glances don't exist on aplite.

### Watch storage

- Key 1 holds `Meta`. Keys 16 to 31 hold one `Item` each. A persist key holds at most 256 bytes, and `_Static_assert`s in `model.c` check both structs.
- Bump `META_VERSION` in `model.c` when the layout of `Meta` or `Item` changes. Older data is then dropped instead of misread.
- Aplite has about 7 KB of heap. A full list needs about 4.5 KB while it arrives.

### Releases

- `version` in `package.json` and `APP_VERSION` in `src/plugin/index.js` must match. `pebble build` rewrites the version in `package-lock.json`; commit that file too.
- The Pebble app ignores an insert under a pin id that was deleted, so an item that returns gets `-2`, `-3` and so on appended (`pinIdFor`).

## Icons

- Launcher icons are 25×25 PNGs in `resources/images/`. The `~color` and `~bw` suffixes select a file per platform.
  - `menu_icon~color.png`: greyscale with transparency, for basalt, chalk, emery and gabbro. Colour launchers show apps in greyscale anyway.
  - `menu_icon~bw.png`: pure black and white, no transparency, for aplite, diorite and flint. These launchers invert it on the highlighted row.
- `package.json` lists the icon twice, split by `targetPlatforms`, because only the black-and-white entry has `memoryFormat: 1Bit`. Only one entry may set `menuIcon: true`: the SDK rejects a second one even when the platform lists don't overlap, although the SDK guide's example sets it twice. Both entries are named `IMAGE_MENU_ICON`, so every platform gets the icon.
- Store icons: `appstore/icon.svg` is the source. Render `icon-small.png` (80×80) and `icon-large.png` (144×144) from it with `rsvg-convert -w 80 -h 80 appstore/icon.svg -o appstore/icon-small.png`, and pass them to `pebble publish --icon-small … --icon-large …`.
- The aplite emulator has no launcher, so the aplite icon can only be checked on a watch.

## Appstore

- `appstore/` holds the listing: `description.txt`, the store icons, `banners/<platform>.png` (720×320) and `screenshots/<platform>_<n>-<screen>.png`. README's "Appstore listing" has the publish commands. `pebble publish` makes a release live at once, with no review, so run it only when the user asks.
- The store shows each watch the banner and screenshots of its own platform (the listing API's `hardware` parameter; without it, basalt's). `appstore/banners.cjs` renders each platform's banner around its `<platform>_3-list.png`, with a round frame on chalk and gabbro. `pebble publish` can't upload banners; upload them in the Developer Dashboard, one per platform.
- Store screenshots must be exactly the display size, without a watch frame, at most five per platform: 144×168 on aplite, basalt, diorite and flint, 180×180 on chalk, 200×228 on emery, 260×260 on gabbro. `pebble screenshot` at its default scale gives these sizes.
- Rerun `node appstore/screenshots.cjs` after changing a screen it captures (timeline pin, list, detail, glance), after `pebble build`. Then rerun `node appstore/banners.cjs`, because the banners show the list screenshots. The screenshot script restarts each platform's emulator with empty storage and takes about a minute per platform. It doesn't use `pebble kill` or `pebble wipe`, which would stop or clear the emulators of every platform, including ones another project is using.
- The emulator can't sync: its plugin host has no `insertTimelinePin`, so the plugin answers `needs_update`. The script runs the plugin on demo data in `test/world.cjs`, runs PKJS on the result, and sends the watch the last STATUS and the item messages PKJS sent. It never replays `READY`: the watch would say hello again, and PKJS's real answer would replace the list status with "Check the Pebble app".
- The demo data are real airings from Simkl's public calendar files, kept as days after the capture day, which starts at 18:00.
- `pebble send-app-message` keeps only the last `--int` or `--string` flag. List every pair after one flag.

## Conventions

- C: `#pragma once`; static functions start with `prv_`; public functions start with their module name (`model_`, `comm_`, `ui_`). Handle platform differences with `PBL_IF_ROUND_ELSE`, `PBL_IF_COLOR_ELSE` and `PBL_PLATFORM_*`.
- PKJS and plugin: `var` and function declarations, no arrow functions. Match the existing style.
- `pebble build` bundles `src/pkjs` with the SDK's webpack 1.15, whose parser accepts ES2015 only: no `async`/`await` and no `catch {}` without a binding. The plugin script goes into the .pbw unbundled, so it may use `async`/`await`.
- Tests: CommonJS `*.test.cjs` files using `node:test`.
- Commits: Conventional Commits, with a scope where one fits (`fix(plugin): …`).

## Documentation

- Pebble SDK: https://developer.repebble.com/llms.txt indexes every page. Add `.md` to a page URL to get Markdown.
- Plugins: https://developer.repebble.com/guides/plugins/preview.md. Local pins: https://developer.repebble.com/guides/pebble-timeline/timeline-local-pins.md.
- For plugin engine behaviour the docs don't cover, read the Pebble app source: github.com/coredevices/mobileapp, `libpebble3/src/{commonMain,androidMain}/kotlin/io/rebble/libpebblecommon/{js,plugin}/`.
