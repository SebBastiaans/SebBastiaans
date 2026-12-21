# Water, Equalizer and Real Car Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add Seb's eight changes: a blob that falls like water, project previews, the RAPPE principles, buttons without borders, an equalizer, the real car, a better place for "My world" and a scroll line.

**Architecture:** The engine in `src/shape/` stays: one grid of points, one progress from the scroll, one renderer. Water and equalizer are new forms on that grid, with their timing in pure modules. The cover of the car is a form that reads its points from a texture. Only the finished car is a separate mesh with its own small program.

**Tech Stack:** Astro 7, plain CSS and JavaScript, WebGL2, Web Audio, `node --test`, Playwright. No new runtime dependencies.

**Spec:** [`docs/superpowers/specs/2026-12-20-water-equalizer-and-real-car-design.md`](../specs/2026-12-20-water-equalizer-and-real-car-design.md), approved by Seb. It adds to the [my world design](../specs/2026-12-20-my-world-and-work-blob-design.md).

**Starts after** Task 5 of [`2026-12-20-my-world-and-work-blob.md`](2026-12-20-my-world-and-work-blob.md). Task 6 of that plan (documentation and final check) comes after this plan, when Seb says so.

## Global Constraints

- Branch `V2` only. Never merge into or push to `main`: that publishes the site. Never push at all.
- Static output. No UI framework, Three.js or GSAP.
- All code, names, comments and page text in English. Follow `fdnd-code-conventies.md`: tabs, double quotes in HTML attributes, kebab-case in HTML and CSS, camelCase in JavaScript, names written in full.
- Colors (light / dark): page `#f0f0ec` / `#151716`, text `#262a29` / `#e9e9e3`, secondary text `#5d6461` / `#a2a8a4`, accent `#3a645c` / `#4f8278`. Text contrast at least 4.5:1. The page has three text sizes: use those.
- 60 fps on a laptop. JavaScript at most 25 KB compressed. Car and cover together at most 400 KB, and never part of the first load.
- The page is complete without JavaScript and without WebGL2, with no buttons that do nothing. After a lost WebGL context it is that same page, and the shape returns when the context does.
- With `prefers-reduced-motion: reduce` nothing moves by itself.
- The shape never lies behind text while it rests at a stop, and not while it passes text between About, Work, Tech stack and Cars.
- The stops stay `intro, about, work, stack, music, clothing, cars, contact`.
- `/Users/sbe3/Documents/ChatGPT/Blender` is Seb's own folder: read only, never change anything in it.

## Review Focus

1. **The model arrives late, when the visitor is already at Cars or in the burnout:** the current car keeps its moment and changes into the real one without a jump or a double car. → Tasks 5 and 6
2. **Switching between Wave and Equalizer quickly, while the song plays, or just before scrolling on:** the shape always ends in the chosen form and nothing jumps. → Task 4
3. **Moving the mouse quickly over all project names, and clicking during the fade:** only one preview is visible, and it's gone before the project opens. → Task 2
4. **Zooming to 200% or a very low window:** the scroll line, the "My world" button and the four principles cover no text. → Tasks 1 and 2
5. **A long jump over the splash, or stopping halfway:** no puddle or drop stays behind, and the line ends up in its place. → Task 3

## Files

| File | Responsibility |
| --- | --- |
| `src/components/ScrollLine.astro`, `src/components/Principles.astro` (new) | The scroll line; RAPPE |
| `src/data/principles.js` (new) | Texts of RAPPE |
| `src/shape/fall.js` (new) | The steps of the fall and the splash. Pure |
| `src/shape/equalizer.js` (new) | Bands, levels and falling blocks. Pure |
| `src/shape/model.js` (new) | Loads and unpacks the car and the cover |
| `scripts/make-car.mjs` (new) | Makes the two small files from the Blender files |
| `src/assets/car/{car,cover}.bin` (new) | The packed car and cover |
| `src/shape/shaders/forms/{water,equalizer,cover}.glsl`, `src/shape/shaders/car.*.glsl` (new) | New forms; the program for the real car |
| `src/shape/{index,renderer,stops,forms,path,sound,burnout}.js`, components, `global.css` | Changed per task |

---

### Task 1: Buttons, "My world" and the scroll line

**Files:**
- Create: `src/components/ScrollLine.astro`, `tests/browser/controls.spec.js`
- Modify: `src/components/{Intro,Music,ThemeToggle}.astro`, `src/layouts/Page.astro`, `src/styles/global.css`, `src/shape/{index,sound}.js`, `tests/browser/{globe,music,page}.spec.js`

**Interfaces:**
- Produces: `.scroll-line`, `aria-hidden="true"`, fixed at the bottom right. The play button keeps the class `play` and the accessible names "Play" and "Pause"; the theme button keeps `theme-toggle` and its texts.

- [ ] **Step 1: Write the failing browser tests**, in both projects:
  - "my world never touches the globe": at scroll positions from 0 to the end of About in steps of 5% of the screen, the visible button doesn't overlap the drawn circle. At the top it is at the bottom right: its middle is right of and below the middle of the globe, at most 48 px from the edge of the circle.
  - "my world leaves with the globe": it isn't visible and can't have the focus once the globe leaves the intro, and it's back at the top.
  - "the scroll line shows how far the visitor is": visible height 100% at the top, 50% (tolerance 3%) halfway, 0 at the bottom; it's cut off at its top side, so its bottom stays in place. The same with scroll-driven animations switched off and with reduced motion.
  - "the scroll line covers no text" at every stop, at 1440 × 900, 820 × 1180 and 390 × 844, and at 200% text size.
  - "play and theme have no border": computed border width 0, at least 44 px high, a visible focus ring, the right icon in both states.

- [ ] **Step 2: Run them.** Expected: FAIL.

- [ ] **Step 3: "My world".** Place the button just outside the circle at the bottom right. Under 800px its right side lines up with the page padding. It is fixed to the place of the globe while the globe is at the intro, and fades out as soon as the globe leaves the rest zone of the intro. Invisible means `visibility: hidden`, so it can't be pressed or focused. Hovering or tapping the globe at About still works. The button never makes the page wider.

- [ ] **Step 4: The scroll line.** 2px wide, 5rem high (3rem under 800px, inside the page margin), in the text color. Use `animation-timeline: scroll(root)` with `clip-path: inset(0 0 0 0)` to `inset(100% 0 0 0)` where `@supports` allows it. Elsewhere a small script sets the same value in a passive scroll listener with one `requestAnimationFrame`. Without both it isn't shown. Not on paper.

- [ ] **Step 5: The buttons.** Play: a solid disc of 3rem in the accent color with a play or pause icon (inline SVG, at least 3:1 against the disc) and the word next to it. The disc grows to 1.06 on hover, not with reduced motion. Theme: a circle of the size of the one at "My world", half filled, with the text next to it; it turns 180 degrees when the theme changes, at once with reduced motion. No borders and no backgrounds around the whole button.

- [ ] **Step 6: Run `npm test && npm run test:browser`,** look at screenshots in both themes and sizes, and **commit** with message `give the buttons a calm look and add a scroll line`.

### Task 2: Previews and principles

**Files:**
- Create: `src/data/principles.js`, `src/components/Principles.astro`, `tests/browser/principles.spec.js`
- Modify: `src/components/{Project,Work,TechStack}.astro`, `src/styles/global.css`, `tests/browser/work.spec.js`, `tests/unit/data.test.js`

**Interfaces:**
- Produces: `principles`, an array of `{ letters, name, text }`; `.project-preview` next to every `button.branch`, `aria-hidden="true"`.

**Copy** (exact), heading "How I build":

| letters | name | text |
| --- | --- | --- |
| R | Responsive | I always build mobile first. From there the layout grows with the space a component gets, and follows the settings of the visitor. |
| A | Accessible | Semantic HTML, everything reachable by keyboard and enough contrast. I work with WCAG 2.2, so everyone can use it. |
| P | Performant | Small files and few requests. I agree on a limit for size and loading time, and measure if I stay below it. |
| PE | Progressively enhanced | The HTML works by itself. CSS and JavaScript make it better, so the core stays when one of them fails. |

- [ ] **Step 1: Write the failing tests.**
  - Unit: the four principles in this order, none empty.
  - Browser: four names as headings of the right level below "How I build"; the letters are hidden from the accessibility tree; four columns at 1440, two at 820, one at 390; also there without JavaScript.
  - Browser, 1440 × 900: hovering each project name shows its own image on the outer side of the name within 300 ms, completely in the screen, over no text and not over the blob; leaving hides it; keyboard focus does the same; moving over all names quickly leaves one visible; while a project opens no preview is visible.
  - Browser, 1199 wide and 390 × 844 with touch: no preview, and no request for a preview image.

- [ ] **Step 2: Run them.** Expected: FAIL.

- [ ] **Step 3: Implement the principles** below the list in Tech stack. Letters in the size of `h2`, thin, in the accent color. Space between the columns and at most a thin line, no boxes. The shape still rests as the line of Tech stack; check the way to Music, because the section is higher now.

- [ ] **Step 4: Implement the previews**, only inside `@media (hover: hover) and (pointer: fine) and (width >= 1200px)` and while the shape runs. Image about 14rem wide, from the existing pictures in a small size, `loading="lazy"` and `display: none` outside that media query, so nothing is downloaded there. Fade in .2 seconds with 8px of movement away from the name, at once with reduced motion. No pointer events. Long names may take two lines at these widths; the names stay at the ends of their branches.

- [ ] **Step 5: Run `npm test && npm run test:browser`,** look at screenshots in both themes at 1200, 1440 and 1920 wide and narrow, and **commit** with message `show project previews and the way I build`.

### Task 3: The blob falls like water

**Files:**
- Create: `src/shape/fall.js`, `src/shape/shaders/forms/water.glsl`, `tests/unit/fall.test.js`, `tests/browser/water.spec.js`
- Modify: `src/shape/{index,path,stops,forms,renderer}.js`, `src/shape/shaders/shape.*.glsl`, `tests/browser/work.spec.js`

**Interfaces:**
- Produces: `getFall(amount) -> { height, stretch, spread, rim, rings, thin }`, all from 0 to 1, `amount` from 0 to 1 over the way from Work to Tech stack: `height` 1 is the place of the blob and 0 the ground; `canvas.dataset.fall` for tests.

**The steps of `amount`:** 0 to .3 the branches go in and the blob becomes a drop. .3 to .5 it falls and speeds up (`height` is an ease in), stretched at most at .5. .5 to .75 it hits the ground: it spreads fast and slows down (ease out), the rim is highest at .58, two or three rings follow. .75 to 1 the rings die out and it becomes the line.

- [ ] **Step 1: Write the failing unit tests:** at 0 `height` is 1 and the rest 0; `height` never goes up and is 0 from .5; `spread` is 0 until .5, never goes down, is 1 at 1 and gets at least half of its growth before .6; `rim` and `rings` are 0 at .5 and at 1 and have one highest moment; at 1 `thin` is 1.

- [ ] **Step 2: Run `npm test`.** Expected: FAIL.

- [ ] **Step 3: Draw it.** Form `water`: one closed sheet that is a ball, a drop and a round puddle seen from a low angle, depending on the values of `getFall`. On the way the shape goes from `branches` to `water` and from `water` to the line, always mixing two forms. The material gets glossy like water and takes the color of the line. The puddle hits at the height of the `hr` on the screen at that moment, next to the heading and over no text. Time adds a soft ripple while the visitor stops during the splash, not with reduced motion. The line at the end is exactly the line of now.

- [ ] **Step 4: Write the browser tests**, in both projects: it touches no text between Work and Tech stack in steps of .05, also at 820 × 1180; the width on the screen at least doubles between .5 and .6; the lowest point at .5 is within 6 px of the height of the `hr`; scrolling back gives the same picture at the same place (with a stopped clock); after a jump from Work to Music and back nothing stays behind; with reduced motion there's only the blob or the line.

- [ ] **Step 5: Run `npm test && npm run test:browser`,** look at a film strip of at least twelve frames in both sizes and judge if it reads as water that falls flat on the ground, and **commit** with message `let the blob fall like water`.

### Task 4: The equalizer

**Files:**
- Create: `src/shape/equalizer.js`, `src/shape/shaders/forms/equalizer.glsl`, `tests/unit/equalizer.test.js`
- Modify: `src/shape/{sound,index,renderer,forms,stops}.js`, `src/shape/shaders/shape.*.glsl`, `src/components/Music.astro`, `src/styles/global.css`, `tests/browser/music.spec.js`

**Interfaces:**
- Consumes: the first version, readable with `git show main:src/lib/components/MusicalText.svelte` and `git show main:docs/musical-text.md`.
- Produces in `equalizer.js`: `createBands(count) -> [{ from, to }]` from 40 to 12000 Hz in equal steps per octave; `nextLevels(levels, loudness, delta) -> levels`; `nextPeaks(peaks, levels, delta) -> peaks` with `{ value, hold }`.
- Produces in `sound.js`: `getLevels(count)`, loudness from 0 to 1 per band, or `null` when nothing plays.
- Produces markup: `fieldset.music-view` (hidden until the shape runs) with a visually hidden `legend` "Animation" and radio buttons "Wave" (checked) and "Equalizer"; uniforms `uBars`, `uPeaks` (16 floats each), `uBarCount`, `uEqualizer` from 0 to 1; `canvas.dataset.equalizer` for tests.

- [ ] **Step 1: Write the failing unit tests:** 16 bands follow each other without gaps from 40 to 12000 with the same ratio (tolerance 1e-9); a level goes up at once and falls to .9 of its value per 1/60 second, whatever `delta` is; a peak stays up .4 seconds, then falls, and is never below its level.

- [ ] **Step 2: Run `npm test`.** Expected: FAIL.

- [ ] **Step 3: Measure.** A second analyser next to the current one, with the settings of the first version: `fftSize` 4096, `minDecibels` -70, `maxDecibels` -25, `smoothingTimeConstant` .5, and 1.5 dB extra per octave. Without Web Audio, and without music, the lowest blocks glow and move softly. The wave keeps its own measuring.

- [ ] **Step 4: Draw it.** Inside the form of Music the wave and the equalizer are mixed by `uEqualizer`, so switching works at any moment and also on the way to another stop. It changes in .6 seconds, at once with reduced motion. The equalizer is the sheet standing up, 16 columns wide (10 under 800px), each with 12 blocks with small gaps. Lit blocks: the accent color for the lower 7, amber `#d9a441` for the next 3, red `#c8503c` for the top 2. Unlit blocks stay faintly visible. One block per column for the peak. It stays within the place of the wave and over no text.

- [ ] **Step 5: The switch**, next to the play button, in the style of Task 1 without borders: the chosen option in the text color with a small filled circle, the other one in the secondary color with an open circle. At least 44 px high.

- [ ] **Step 6: Write the browser tests**, in both projects: choosing with mouse and arrow keys; `data-equalizer` goes to 1 and back within 800 ms; five quick switches end in the chosen form; with a test tone of 60 Hz the first columns are highest and with 8000 Hz the last ones; bars move while the song plays and fall when it pauses; with reduced motion two screenshots are the same; the choice survives a lost context and a trip to Contact; no switch without JavaScript or WebGL2; on to Clothing without a jump larger than 12% of the screen per frame.

- [ ] **Step 7: Run `npm test && npm run test:browser`,** look at screenshots in both themes and sizes, and **commit** with message `add an equalizer to the music`.

### Task 5: The real car

**Files:**
- Create: `scripts/make-car.mjs`, `src/assets/car/car.bin`, `src/assets/car/cover.bin`, `src/shape/model.js`, `src/shape/shaders/car.vertex.glsl`, `src/shape/shaders/car.fragment.glsl`, `tests/unit/model.test.js`, `tests/browser/car.spec.js`
- Modify: `src/shape/{index,renderer}.js`

**Interfaces:**
- Consumes: `Coupe-scroll/assets/car.glb` and `Phase-2/car-positions.bin` in `/Users/sbe3/Documents/ChatGPT/Blender`, with the measurements in `Phase-2/{README.md,dimensions.txt}`. Both use x to the nose, y up, z to the viewer, the same axes and size as `car.glsl`.
- Produces in `model.js`: `unpackCar(buffer) -> { positions, normals, colors, materials, wheels, indexes }` (per vertex the material and which wheel, 0 for the body), `unpackCover(buffer) -> Float32Array` (321 × 181 × 3), `loadCar(signal) -> Promise<{ car, cover } | null>`; `WHEELS` with center and radius per wheel.
- Produces in the renderer: `setCar({ car, cover })` and the state `model: { amount, spin: [back, front] }`; `canvas.dataset.model`, the amount, for tests.

- [ ] **Step 1: Write the failing unit tests:** a packed and unpacked small mesh is the same within .0005 per coordinate and 2 degrees per normal; the real `car.bin` has 58,789 triangles, five materials, four wheels and the bounds of `dimensions.txt` (tolerance .002); the real `cover.bin` has 58,101 points within the same bounds; both files together are at most 400 KB; `loadCar` gives `null` with data saver, with a failed request, with a broken file and without `DecompressionStream`.

- [ ] **Step 2: Run `npm test`.** Expected: FAIL.

- [ ] **Step 3: Write `make-car.mjs`.** Plain Node, no dependencies, paths as arguments. Positions in 14 bits, normals in 8, colors in 8, differences per channel, bytes sorted by place, then gzip. The comment says where the files come from and how to run it. The site build doesn't run it. The GLB isn't copied into the repository. The files are unpacked with `DecompressionStream`, because the host doesn't compress `.bin`.

- [ ] **Step 4: Load it** once, from the moment the visitor reaches Music (also when the page opens further down), never before. Keep the unpacked data, so a restored context uploads it again without a new request. Unpacking may not block a frame longer than 50 ms.

- [ ] **Step 5: Draw it** at the place and turn of the car, with its shadow, the light and `studio` reflections of the shape, vertex colors, and per material: glossy burgundy paint, dark glossy glass, matt tyres, metal rims, bright lights. Wheels turn around their own center by `spin`. The model appears from nose to tail: a soft edge over `amount`, and the other car is cut away at the same edge, so there's never a double car. In this task it takes the place of the current car in the last part of the way to Cars, between progress 6.8 and 7, or in .6 seconds when it arrives later. During the burnout the current car stays in charge until Task 6.

- [ ] **Step 6: Write the browser tests**, in both projects: no request for `car` or `cover` before Music; at Cars `data-model` is 1 and the screen has burgundy pixels; a failed request gives the current car without page errors; arriving late changes in without a jump in place or size above 2%; after a lost context it returns without a new request; with reduced motion it's there at once; the model stays within the screen and over no text at 1440 × 900, 1280 × 600, 820 × 1180 and 390 × 844.

- [ ] **Step 7: Measure** frame times at Cars, also with 4 times CPU slowdown at 390 × 844. **Run `npm test && npm run test:browser`,** look at screenshots next to `Coupe-scroll/Preview.png`, and **commit** with message `show the real car`.

### Task 6: The cover and the real burnout

**Files:**
- Create: `src/shape/shaders/forms/cover.glsl`
- Modify: `src/shape/{index,renderer,stops,forms,burnout,marks}.js`, `tests/unit/burnout.test.js`, `tests/browser/{burnout,car}.spec.js`

**Interfaces:**
- Consumes: `unpackCover`, `WHEELS`, `model: { amount, spin }`, `getBurnout`, `getBackWheels`.
- Produces: `getSpin(amount) -> { back, front }` in radians; `getBackWheels(amount, car)`, where `car` is the formula car or the real one, with their own wheels and ground.

- [ ] **Step 1: Write the failing unit tests:** the back wheels spin from the start and never backwards; the front wheels stand still until .4 and from there both follow the distance: `travel` in units divided by the wheel radius, for the front wheels exactly; the marks of the real car start at x -1.2377 and z ±.7441 on the ground at y -.5806 (tolerance .001).

- [ ] **Step 2: Run `npm test`.** Expected: FAIL.

- [ ] **Step 3: The cover.** The form `cover` reads its points from a texture, smoothly, so it works with the grid of every screen. From Clothing to Cars the cloth becomes the cover and keeps the color and weave of the fabric. From progress 6.8 to 7 the real car appears from nose to tail and the cover is cut away at the same edge. Without the model everything is like it was: cloth, then the formula car.

- [ ] **Step 4: The burnout** with the real car: spinning wheels, dip, lean and swing for the whole car, smoke and marks from the real tyres with their own width. While the visitor stops halfway the back wheels keep spinning with the smoke. When the model arrives during the burnout, the formula car finishes it and the real one is there at the next visit to Cars. With reduced motion the real car stands at Cars and is gone at Contact.

- [ ] **Step 5: Extend the browser tests** of the burnout to run with and without the model, and add: the cover lies over the car without gaps that show the page inside its outline; no frame shows both cars or none; the wheels turn during the burnout and stand still at rest; scrolling back ends in cloth again.

- [ ] **Step 6: Run `npm test && npm run test:browser`,** measure frame times, look at film strips from Clothing to Contact in both themes and sizes, and **commit** with message `pull the cover off the real car and let it burn rubber`.

- [ ] **Step 7: Stop here.** Show Seb the site. Documentation and the final check follow when Seb says so.

### Task 7: Other interests

Runs after Task 6, because Task 6 works in the Cars section. Spec: "Third round from Seb: Other interests".

**Files:**
- Modify: `src/pages/index.astro`, `src/components/{Header,Interest,Music,Cars}.astro`, `src/styles/global.css` (a shared `h3` style; move it out of `TechStack.astro` if that is the only place), tests that select the headings of Music, Clothing or Cars (`tests/browser/page.spec.js` and any other).
- Test: `tests/browser/page.spec.js`, `tests/browser/interests.spec.js` (new)

**Interfaces:**
- Produces: `h2#interests` "Other interests" with the line "Things I love outside of code." above `h3` Music; `h3` Clothing and Cars; menu link "Other interests" to `#interests`. Unchanged: the `data-stop` sections, their ids and the stops.

- [ ] **Step 1: Write the failing tests:** the level 2 headings are About, Work, Tech stack, Other interests and Contact, and Music, Clothing and Cars are level 3 after "Other interests" in document order (also without JavaScript); the menu has a link "Other interests" that scrolls "Other interests" into view and the link "Interests" is gone; the headings Music, Clothing and Cars have the middle size, the same computed size as "Masters it well"; at 1440×900, 820×1180 and 390×844 the shape covers no text of "Other interests" at rest at Music and on the way from Tech stack to Music (the pixel method of `principles.spec.js`); the page is not longer than before within 2% (no extra screen).
- [ ] **Step 2: Run them.** Expected: FAIL.
- [ ] **Step 3: Implement it.** Keep the scroll layout: no new wrapper `section` that changes the `section + section` spacing, the `min-height` of the screens, or which sections `place.js` finds. The burnout hold at Cars and the reload placement stay as Task 6 leaves them.
- [ ] **Step 4: Run `npm test` and the full browser suite once** (totals add up to the `--list` count); screenshots of Music with "Other interests", Clothing and Cars at 1440×900 and 390×844, light and dark.
- [ ] **Step 5: Commit** `group music, clothing and cars as other interests`.
