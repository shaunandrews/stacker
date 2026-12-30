# 07 · Development

## Run it

```bash
cd app
npm install
npx iwsdk dev up            # dev server + a managed browser with the Quest 3 emulator (IWER)
```

The port is set in `app/vite.config.ts` (3129, reserved with Port Keeper). A second checkout (e.g. a git worktree) can run alongside with `STACKER_PORT=<port> npx iwsdk dev up …` on a port from `portman request`. `npx iwsdk dev status` lists the LAN URLs; open one on the Quest (same Wi-Fi) and accept the local certificate warning.

Before testing any change:

```bash
npm run typecheck
```

IWSDK specifics worth knowing (full detail in `app/AGENTS.md`):

- `iwsdk.config.json` is the project authority (XR mode, features, scene), not `vite.config.ts`
- Import Three.js from `@iwsdk/core`, never from `three` (addons like `RoundedBoxGeometry` are the exception)
- Create objects with `world.createTransformEntity(...)`, never `scene.add()`

## The catalog

`https://localhost:3129/catalog.html` on the dev server: every part, color, finish and kit, with audit checks and review marks (full guide: [09 · Catalog & audit](09-catalog.md)). It loads the app's own modules and data, so there's nothing to build. Edits (part names and tabs, kit steps, ✓ / ⚑ marks) save through `catalog-api.ts`, which only answers requests from this machine and writes files in `tools/` and `app/public/`; review the result with `git diff`. The deployed copy is read-only.

## Test in the emulator

The emulator is driven by the IWSDK CLI (`npx iwsdk xr …`, `npx iwsdk ecs …`, `npx iwsdk browser …`). Stacker adds a dev-only handle, `window.stacker`, so tests can read and call into the app.

Start the server with browser automation enabled:

```bash
npx iwsdk dev up --headless --ai-mode agent --allow-browser-automation
```

Then from `app/`:

| Script | What it does |
|---|---|
| `npx iwsdk browser run dev/probe.mjs` | JSON snapshot: placed/loose counts, bounds, scale, tool, tab, kit state, hands, panel item world positions, shelf, kit targets, look settings |
| `dev/held.mjs` | What the right hand is carrying and where it would snap |
| `dev/js.mjs` | Evaluates `artifacts/js.txt` with `s = window.stacker` |
| `dev/eval.mjs` | Calls `window.stacker[method](...args)` from `artifacts/eval.json` |
| `dev/stress.mjs` | Runs Stress and reports draws/triangles |
| `dev/mouse.mjs` | Replays mouse/keyboard steps from `artifacts/mouse.json` in the desktop view (`move`, `down`, `up`, `key`, `keydown`/`keyup`, `wheel`, `wait`). Keys are dispatched as DOM events: the headless window never has keyboard focus |

Python regression tests (`dev/tests/`, using the `iw.py` helpers — `probe()`, `move()`, `look()`, `btn()`, `tip_at()`, `js()`):

```bash
python3 dev/tests/test_build_tools.py       # grab, duplicate, select, group move, recolor, paint, delete, save/load
python3 dev/tests/test_kits.py              # shelf, ghost magnet, ghost restore, restart, shelf move, free parts, completion
python3 dev/tests/test_panels_guidance.py   # presets, Advanced, sliders, guide line, rough drop, manual paging
python3 dev/tests/test_shelf.py             # parts shelf: spin, signs, paging, jars, tiles, delete; wrist menu; Controls list
python3 dev/tests/test_rooms.py             # first grab wins, your pose, other players' bodies
node --experimental-strip-types dev/unit/net.test.mjs  # pose packets, splitting and merging edits (no browser)
python3 dev/tests/test_desktop.py           # splash, desktop drag/place, Alt-duplicate, undo/redo, select, delete, shelf drop, orbit
python3 dev/tests/test_boxes.py             # kit rack: grab a box, float, B returns it, tear the strip, kit starts, rack returns
python3 dev/tests/test_hinges.py            # hinge + brick swing to the stop, window panes/shutters, turntable, pull-off
python3 dev/tests/house_shots.py <prefix> [style]  # before/after render shots of a finished House (not a test)
```

`test_desktop.py` leaves the app outside XR; run it last, or re-enter XR (`npx iwsdk xr enter`) before the XR suites. Library size, guide mode and Advanced persist across reloads — the panels test resets them itself. `hinge_setup.py` / `hinge_helpers.js` build parts through the real snap code (`place(part, color, local)`) for tests.

The page opens on a splash screen (markup in `index.html`, logic in `splash.ts`); tests that enter XR through the CLI skip it automatically, and `test_desktop.py` clicks **Explore on this computer**.

Tips:

- Headless Chrome caps rAF at 60 fps — the fps readout is only meaningful on the headset
- Controller ray origin ≠ the position `animate-to` sets; tests aim with `look-at` and nudge held blocks by measuring (`carry_to` in the kit tests)
- Browser logs accumulate across reloads — check timestamps before chasing an old error
- Screenshots: `npx iwsdk browser screenshot --output-file artifacts/x.png` (`artifacts/` is git-ignored); `dev/contact.mjs` tiles `artifacts/<prefix>-*.png` into a labelled sheet (`artifacts/sheet.json`)
- Each `browser run` gets a fresh Playwright mouse: a drag must start and finish within one `mouse.mjs` call, or the next move reads as a release
- Comparing looks: take both shots in one session — HDRI environments load asynchronously, so shots from a fresh page can differ

## Deploy (Spacefast)

The space is `spc_faf94500d20b4e979a35db4ede374b64` (recorded in `app/.spacefast/space.json`). It's claimed and private; share it from the Spacefast dashboard.

Live at <https://stacker.view.fast/>.

```bash
cd app && npm run typecheck && NODE_ENV=production npm run build && cd ..
tools/stage-site.sh /tmp/stacker-site      # app/dist + the Zero capsule (capsule/)
sf publish /tmp/stacker-site --space spc_faf94500d20b4e979a35db4ede374b64 --wait --json -y -m "<commit>"
```

The Space runs Stacker's static build at `/` plus the Zero capsule in `capsule/` (rooms, docs/11). Rooms only work there: the dev server has no capsule, so Together stays hidden. `sf dev` can run the capsule locally, but it doesn't serve a plain static app the way the hosted Space does, so test rooms on a Space

The `sf` CLI (`npm install -g spacefast`) keeps its login in the macOS Keychain after a one-time `sf login`, so any session can publish; check with `sf whoami --json`. Don't print the publish output raw — it can contain secret preview links. Never commit tokens. Docs: <https://spacefast.com/docs/cli>. The project skill (`.claude/skills/stacker/SKILL.md`) has the full routine.

Notes: unclaimed spaces don't serve `.wasm`/binary files; the claimed space serves `parts.bin` fine.

### Quest check before publishing

The emulator follows the WebXR standard, not the Quest Browser (v37 passed every emulator test and showed nothing on the Quest). Before publishing, run Bond's Quest check on the production build: `NODE_ENV=production npm run build`, serve `app/dist` on localhost, then `node ~/Bond/skills/quest-check/quest-check.mjs http://localhost:<port>/ --enter '#enter-xr' --out <dir>` (a draft in `~/Bond/skills/inbox/quest-check/` until Shaun approves the skill). It adds the Quest's own behaviour (infinite depth far plane, no light estimation), screenshots four spots in a scanned room with passthrough, and fails when the app's layer covers under 1% of the view at any spot (it measures how much the app drew, not whether those pixels are bricks: look at the shots), when the app feeds the GPU Infinity/NaN, or on errors in mixed reality. 8698d58 fails it; b90c8b0 passes. A pass still isn't a headset test: read `/__diag` after the next session.

### Always the newest version

The host lets browsers reuse `index.html` for an hour while they check (`stale-while-revalidate=3600`), so the Quest can open an old copy (it ran v37 after v39 went live). Every production build now gets an id (commit, `+` if the tree was dirty, UTC build time), baked into the page (`<meta name="stacker-build">`), the code (`import.meta.env.VITE_BUILD`) and `version.json`. A small script at the top of `index.html` fetches `version.json` past every cache and, when the live build differs, reloads onto `?v=<build>`. It checks again when the tab comes back to the start screen, tries at most twice from one copy to one build (so a stubborn cache can't loop), and does nothing in dev. Copies published before this change don't have the script: open them once with `?v=<anything new>`.

## Remote eyes (`/__diag`)

On the headset nobody sees the console, so the app sends plain GET requests to `/__diag?k=<kind>&d=<json>` (`src/diag.ts`). They 404, and the Space's access log keeps the full address. Kinds: `load` (build, user agent), `error`/`warn`/`reject`, `xr-start` (blend mode, granted features), `frame` (draws, meshes, camera, platform position, every 5 s for 40 s), and a small picture of the app's own layer at 1 s, 11 s and 31 s into each session (up to 12 a page load) (`pic-info` plus `pic` pieces, `src/diag-pic.ts`). The picture is copied from the real left eye just after it's drawn (`src: eye`), or re-rendered offscreen if the browser won't allow that (`src: scene`, no depth occlusion). It never contains the camera: passthrough is added by the headset after the app draws. Black is where the room shows through; `cov` is how much of it the app drew.

```bash
cd app && node dev/diag-read.mjs --since 30m      # prints the reports, writes pictures to artifacts/diag/
```

On localhost nothing is sent; the same lines collect in `window.__diag` for emulator checks.

## Rebuilding the data

Downloads (≈160 MB compressed) go in `data-src/` (git-ignored):

```bash
mkdir -p data-src && cd data-src
for f in parts part_categories colors inventory_parts inventories sets themes; do
  curl -sSL -o $f.csv.gz https://cdn.rebrickable.com/media/downloads/$f.csv.gz && gunzip -f $f.csv.gz
done
curl -sSL -o ldraw-complete.zip https://library.ldraw.org/library/updates/complete.zip && unzip -q ldraw-complete.zip
for s in 7796-1 6400-1 7910-1 31028-1 6687-1 6350-1 374-1; do curl -sSL -o $s.mpd https://library.ldraw.org/library/omr/$s.mpd; done
```

Then run the pipeline in [04 · Parts pipeline](04-parts-pipeline.md). Rebrickable allows automated CSV downloads at most once a day; don't scrape its web pages.

### Finding kits

```bash
cd data-src && python3 ../tools/find-kits.py 25 150            # well-covered small sets in the OMR
cd data-src && python3 ../tools/find-kits.py 20 90 'car|kart'   # filter by name
```

The House was found with the default coverage search. The Go-Kart and Robot came from name searches (with coverage relaxed, since free parts don't need to be in `selection.json`). The later four were picked from the whole OMR list (1,470 models at `https://library.ldraw.org/omr/sets?page=N`) joined with Rebrickable's `sets.csv`/`themes.csv`, with box photos for review. New kits add their parts to the library, so coverage no longer matters. The OMR file URL pattern is `https://library.ldraw.org/library/omr/<set_num>.mpd`.

The HDRI environments come from Poly Haven (`https://dl.polyhaven.org/file/ph-assets/HDRIs/hdr/1k/<id>_1k.hdr`, CC0) into `app/public/env/`.

## Licensing

- **Stacker's code:** GPL-3.0-or-later (`LICENSE`).
- **LDraw parts:** CC BY 4.0 (some older parts CCAL 2.0). Attribution is shown on the splash screen, at the bottom of Settings, and in `app/public/CREDITS.txt`.
- **OMR models** (kits): CCAL 2.0, credited per model.
- **Rebrickable data:** used as reference for part selection; not redistributed.
- **LEGO®** is a trademark of the LEGO Group, which doesn't sponsor or endorse this project. The geometry and kits are recognizably LEGO. Fine for a personal prototype; **get a trademark/design review before any public or store release.**
