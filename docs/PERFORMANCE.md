# Performance (P4-06)

Measured 2026-12-24 on a development PC: production build, portrait 480×800, GPU off. "4x" means the main thread is slowed four times. Redmine: [#172272](https://projects.mono-software.com/issues/172272).

## Result

On the PC every target is met. The live website loads fast too. **The real panel is not measured yet.** The start light stays the main risk on the panel: even in its lighter version it is what keeps the processor busy while the machine runs.

| Measure | Target | Before | After | |
|---|---|---|---|---|
| Home usable, first load (4x) | < 2000 ms | 440 ms | 409 ms | met; the difference is noise |
| Slowest screen change (4x) | < 300 ms | 42 ms | 48 ms | met; the difference is noise |
| Search key, median (4x) | < 100 ms | 16 ms | 13 ms | met; the difference is noise |
| Home redraw on a state change (4x) | – | about 31 ms | about 20 ms | separate measurement, 3 × 40 redraws |
| Frame rate, home running | 30 fps by design (was ≥ 50) | 60 | 30 | met on the PC |
| Processor time, home running, no GPU (100 % = one core) | – | 9–14 % | 4.5–5.5 % | |
| Main-thread work per second, home idle (4x) | < 50 ms | 8.3 ms | 2.0 ms | met |
| Storage writes while running | ≤ 2 per min | 60 | 2 | met, 10-minute run |
| Memory after 10 minutes running | no steady growth | +0.17 MB, flattening | +0.17 MB, flattening | met |
| Start-up script, gzipped | < 120 KB | 133 KB | 110 KB | met |
| Value font on the first load | – | 94 KB | 36 KB | |

Each write is the whole 35 KB snapshot: before, about 3 GB a day on a machine that never stops; now about 0.1 GB.

## What was changed

1. The status bar is redrawn only when what it shows has changed (`StatusBar.js`). It was replaced every second, which also re-ran the text fitting.
2. Values the running machine counts are saved at most every 30 s and when the page is left; user changes still after 300 ms (`persist.js`, `simulator.js`). A power cut can lose up to 30 s of counters.
3. A home redraw no longer rebuilds the 1,023 shapes of the start light (`StartLight.js`, `HomeScreen.js`).
4. Styleguide, components and touch test load when first opened (`screens/index.js`).
5. No source maps in the build; they contain the whole source code. For debugging: `SOURCEMAP=1 npm run build`.
6. Ioskeley Mono holds only the characters the HMI can show, 36 KB instead of 94 KB per weight (`scripts/subset-fonts.mjs`): Latin with all European and Vietnamese accents, punctuation, units, arrows. The old files had no Greek, Cyrillic or Asian letters either; those fall back to the system font as before.
7. Data fields the app never reads are left out of the build (`slimData` in `vite.config.js`); the JSON files stay complete for the data scripts.
8. The start light moves in 30 steps per second and the glow around it stands still (DT-103). This one is a visible change, chosen by the user.

Apart from 8 the look is unchanged: 16 home screenshots (2 themes × 2 orientations × 4 states) are identical before and after fixes 1 to 5, and all 65 screens in English and German before and after 6 and 7.

Not done: preloading the fonts. First load is far below its target; see the live check below.

## Live website (2026-12-24)

https://novexx-labeler.vercel.app, single user, median of 3 loads, CPU not slowed. The table shows the version **before** the fixes (same script file as the baseline build).

| | Office line | Slow 4G (simulated: 1.6 Mbit/s, 150 ms) |
|---|---|---|
| Home usable, first visit | 0.31 s | 1.5 s |
| Home usable, reload | 0.15 s | 0.57 s |
| Parameter values visible (Ioskeley Mono loaded) | 0.31 s | 2.4 s |

After the fixes were deployed the same day (`1f3d79c`): first visit 0.29 s / 1.4 s, reload 0.13 s / 0.58 s, parameter values visible on slow 4G after 2.0 s; the first visit downloads about 246 KB instead of 304 KB.

- Compression (Brotli) is on, and files come from Vercel's cache.
- **Caching can be better:** files in `assets/` are sent with `max-age=0, must-revalidate`, so the browser asks for each one again on every visit. Their names change with their content, so they can be kept for a year. Suggested `vercel.json`, not applied:

  ```json
  { "headers": [{ "source": "/assets/(.*)", "headers": [{ "key": "Cache-Control", "value": "public, max-age=31536000, immutable" }] }] }
  ```
- Source maps: not readable before (403), no longer deployed now (404).
- Preloading the bold Ioskeley Mono font would only help first visits on slow lines; not needed for the panel.

## Open

- **Start light on the panel.** To our knowledge the i.MX93 has no 3D GPU, so its much slower cores have to draw the light. Versions compared on the PC on 2026-12-24: as built about 9 %, 30 steps per second with a still glow about 4 % (**in the app**), steady ring without motion about 0.5 %. If the panel still struggles, take the steady ring.
- **Warning and alarm.** The pulsing ring still draws 60 frames per second, 7–8 % on the PC. Left as designed, because these states are short and must be noticed.
- **Transitions.** The ticket allows 150 ms; the start light fades in and out over 400 ms (`start-light.css`, DT-89). Left as designed.
- **Live website.** Cache header, suggested above, not applied.

## How to repeat

- `npm run test:perf` builds and measures, about 75 s. Run it with nothing else busy. Options are listed in `playwright.perf.config.js`; results go to `test-results/perf/`.
- Compare with an older build: `PERF_DIST=<folder> PERF_LABEL=before npm run test:perf`.
- 10-minute run: `PERF_SOAK=10 npm run test:perf -- --project portrait -g soak`.
- On the panel: `npm run build`, then `npx vite preview --host --port 4173`, and open the PC's address on the board. Look at home while running for a minute, and compare the board's processor load (`top`) between running and paused. If its browser is Chromium, `chrome://gpu` shows whether it draws with a GPU.

The slowed CPU affects scripts and layout only, not drawing, so 60 fps on the PC says nothing about the panel.
