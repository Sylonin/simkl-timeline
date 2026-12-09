# Simkl Timeline

A Pebble app that puts upcoming airings from your [Simkl](https://simkl.com) lists on the Pebble timeline:

- new episodes of the TV shows and anime on your Watching and Plan to Watch lists (On Hold is optional);
- release days of the movies on your Plan to Watch list, in cinemas, digitally, or both, for your country.

Each pin has a **Mark watched** button that records the episode or movie in your Simkl history. The watch app lists what is coming up, and its app glance shows the next airing in the launcher.

## Requirements

- The Pebble app from Core Devices, version 2.1.0 or later. Simkl Timeline does its work in a plugin, which needs that version.
- A Simkl account.
- Any Pebble: aplite, basalt, chalk, diorite, emery, flint and gabbro builds are included.

## Getting started

1. Install [Simkl Timeline from the Pebble appstore](https://apps.repebble.com/f8f9f42df2954a38a1cb7a56) in the Pebble app, or open `simkl-timeline.pbw` with the Pebble app. Allow the permissions it asks for: Internet access to `api.simkl.com` and `data.simkl.in`, and Timeline.
2. Open Simkl Timeline on the watch and choose **Sign in to Simkl**. Scan the QR code with your phone, or go to `simkl.com/pin` and enter the code, then press **Allow**. You can also sign in from the app's settings page in the Pebble app.
3. The first sync runs straight away. After that, the watch syncs once a day by itself (at 06:00 unless you change it), and again whenever you open the app.

The watch's timeline shows the next few days. Pins further ahead reach it as their day comes closer, while the app's own list shows everything in the window you chose.

## Settings

Open the app's settings in the Pebble app.

| Setting | Choices | Default |
| --- | --- | --- |
| What to show | TV shows, Anime, Movies | all three |
| Lists | Watching, Plan to Watch, On Hold (movies always use Plan to Watch) | Watching, Plan to Watch |
| Movie releases | In cinemas, Digital, Both | In cinemas |
| Country | Automatic (the region of your phone's language; the US if the Pebble app doesn't give one) or a country | Automatic |
| Time for release-day pins | any time of day | 09:00 |
| Days ahead | 7, 14, 30 | 14 |
| Reminder | Off, at the start, 5, 15, 30 or 60 minutes before | Off |
| Daily sync | one or two times of day | 06:00 |

## Development

You need the Pebble SDK 4.44 or later, and Node.js with npm: `pebble build` runs `npm install` for the QR code library in `package.json`.

With Nix, `devenv shell` (or direnv with the bundled `.envrc`) provides Node.js, pebble-tool and the linters. Run `pebble sdk install latest` once to get the SDK. `lint` runs clang-tidy on the C code and Biome on the JS, HTML and CSS.

```sh
pebble build                       # all platforms
pebble install --emulator emery    # Pebble Time 2
npm test                           # plugin tests (node --test test/*.test.cjs)
```

See `docs/design.md` for how the parts fit together.

### Appstore listing

`appstore/` holds the Pebble appstore listing:

- `description.txt`: the listing text;
- `icon-small.png` (80×80) and `icon-large.png` (144×144), rendered from `icon.svg`;
- `screenshots/`: five screens per platform, four on aplite, which has no app glance;
- `banners/<platform>.png` (720×320): one banner per platform, each showing that platform's list screen, rendered by `banners.cjs`.

`node appstore/screenshots.cjs [platform ...]` recaptures the screenshots in the emulators after `pebble build`, in about a minute per platform. It restarts each platform's emulator with empty storage. Render the banners afterwards, because they show the list screenshots: `node appstore/banners.cjs [platform ...]`.

Publish the first release with your Pebble developer account (Google, GitHub or Apple sign-in):

```sh
pebble login
pebble publish --non-interactive --category daily \
  --description "$(cat appstore/description.txt)" \
  --icon-small appstore/icon-small.png --icon-large appstore/icon-large.png \
  --screenshots appstore/screenshots/*.png --release-notes "First release."
```

`pebble publish` builds the app, creates the listing and publishes the release at once; the appstore has no review queue. Upload each platform's banner in the [Developer Dashboard](https://developer.repebble.com/dashboard), which can also edit a listing after it exists. The store shows each watch the banner and screenshots of its own platform. For a later release, raise the version, then run `pebble publish --non-interactive --no-gif-all-platforms --release-notes "…"`. Add `--screenshots appstore/screenshots/*.png --replace-screenshots` when the screenshots changed.

Data from [Simkl](https://simkl.com). Simkl Timeline is not made by Simkl.

## License

Simkl Timeline is free software under the GNU General Public License, version 3. See `LICENSE`.
