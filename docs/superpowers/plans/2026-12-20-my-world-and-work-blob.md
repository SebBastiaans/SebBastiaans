# My World, Work Blob and Burnout Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Turn the sphere into a globe called "My world", show four projects as the branches of a blob that open in place, and let the car leave with a burnout.

**Architecture:** The engine in `src/shape/` stays as it is: one grid of points, one progress value from the scroll, one renderer. New behaviour lives in small pure modules (`globe.js`, `branches.js`, `opening.js`, `burnout.js`) that plain Node can test. `index.js` connects them to the page. Opening a project is a second value, next to the scroll.

**Tech Stack:** Astro 7, plain CSS and JavaScript, WebGL2, `node --test`, Playwright. No new runtime dependencies.

**Spec:** [`docs/superpowers/specs/2026-12-20-my-world-and-work-blob-design.md`](../specs/2026-12-20-my-world-and-work-blob-design.md). It adds to the [living shape design](../specs/2026-12-20-living-shape-portfolio-design.md).

**This plan replaces Task 8** of [`2026-12-20-living-shape-portfolio.md`](2026-12-20-living-shape-portfolio.md): its work is in Task 6 here.

## Global Constraints

- Branch `V2` only. Never merge into or push to `main`: that publishes the site. Never push at all.
- Static output. No UI framework, Three.js or GSAP.
- All code, names, comments and page text in English. Follow `fdnd-code-conventies.md`: tabs, double quotes in HTML attributes, kebab-case in HTML and CSS, camelCase in JavaScript, names written in full.
- Colors (light / dark): page `#f0f0ec` / `#151716`, text `#262a29` / `#e9e9e3`, secondary text `#5d6461` / `#a2a8a4`, accent `#3a645c` / `#4f8278`. Text contrast at least 4.5:1.
- 60 fps on a laptop. JavaScript at most 20 KB compressed. The land map at most 15 KB.
- Under 800px the shape is at the top and the text at the bottom.
- The page is complete without JavaScript and without WebGL2: four projects below each other, no "My world" button and no buttons that do nothing. After a lost WebGL context it is that same page, and the shape returns when the context does.
- With `prefers-reduced-motion: reduce` nothing moves by itself: the globe stands still with Europe in front, no fade, glitch or scan movement, projects open at once with the image and not the video, no smoke or swinging.
- The shape never lies behind text while it rests at a stop, and not while it passes text between About, Work and Tech stack.
- The stops are `intro, about, work, stack, music, clothing, cars, contact` from Task 3 on.

## Review Focus

1. **Scrolling away, or using a link in the header, while a project is open or halfway open:** it closes, the shape goes on to the right form, no image stays invisible and no video keeps playing. → Task 4
2. **Pressing a project again and again, or Escape during the opening:** it always ends fully open or fully closed, with the focus in the right place. → Task 4
3. **Turning a phone or resizing with a project open, or with the car halfway:** the image, the marks and the wheels still fit. → Tasks 4 and 5
4. **Touch: tapping a link or button that lies over the globe:** it only does its own job and doesn't switch the globe. → Task 2
5. **Jumping from the top straight to Contact, and from Contact back to Cars:** no car, smoke or half a tyre mark stays behind, and the car is back in its place. → Task 5

## Files

| File | Responsibility |
| --- | --- |
| `scripts/make-land-map.mjs` (new) | Makes the map once, from Natural Earth |
| `src/assets/land.png` (new) | Black and white map, white is land |
| `src/shape/globe.js` (new) | Turn over time, place on the map, inside the circle. Pure |
| `src/shape/branches.js` (new) | Directions and length of the four branches, for shader, page and tests. Pure |
| `src/shape/opening.js` (new) | How far which project is open. Pure |
| `src/shape/projects.js` (new) | The Work section in the page: buttons, Escape, focus, videos |
| `src/shape/burnout.js` (new) | Place, swing, lean, smoke and wheels of the car per moment. Pure |
| `src/shape/shaders/forms/branches.glsl`, `src/shape/shaders/smoke.*.glsl` (new) | The blob; the smoke |
| `src/shape/{index,renderer,stops,scroll,picture,forms}.js`, shaders | Changed per task |
| `src/components/{Intro,About,Work,Project,Interest}.astro`, `src/data/projects.js` | The page |
| `tests/unit/*`, `tests/browser/{globe,work,burnout,shape,page}.spec.js` | Tests |

---

### Task 1: The globe

**Files:**
- Create: `scripts/make-land-map.mjs`, `src/assets/land.png`, `src/shape/globe.js`, `tests/unit/globe.test.js`, `tests/browser/globe.spec.js`
- Modify: `src/shape/{index,renderer,stops}.js`, `src/shape/shaders/shape.fragment.glsl`, `src/shape/shaders/forms/sphere.glsl`, `src/components/About.astro`, `tests/browser/go-to.js`
- Delete: `src/assets/pics/IMG_7841-face.png` (About photo)

**Interfaces:**
- Produces in `globe.js`: `TURN_SECONDS = 60`, `START_LONGITUDE = 10`, `UTRECHT = { latitude: 52.09, longitude: 5.12 }`, `turnGlobe(longitude, delta, speed = 1) -> longitude` (the longitude in front, from -180 to 180), `toMapPlace({ latitude, longitude }) -> { u, v }` (both 0 to 1).
- Produces in stops: a key `globe` from 0 to 1 (1 at `intro` and `about`, otherwise 0), mixed by `mixStops`. Produces `canvas.dataset.longitude`, the longitude in front, for tests.
- Produces uniforms `uGlobe`, `uLongitude`, `uLand`, `uHasLand`.

- [ ] **Step 1: Write the failing unit tests**

```js
test("the globe turns once in 60 seconds, eastwards", () => {
	// eastwards: the place in front moves to the west
	assert.equal(turnGlobe(10, 15), -80)
	assert.ok(Math.abs(turnGlobe(10, 60) - 10) < 1e-9)
})
test("the longitude stays from -180 to 180", () => assert.equal(turnGlobe(-170, 15), 100))
test("Utrecht is at its place on the map", () => {
	const { u, v } = toMapPlace(UTRECHT)
	assert.ok(Math.abs(u - .5142) < .001)
	assert.ok(Math.abs(v - .2106) < .001)
})
```

Extend the stops tests: `globe` is 1 at `intro` and `about`, and .5 halfway to a stop without it.

- [ ] **Step 2: Run `npm test`.** Expected: FAIL, `globe.js` doesn't exist.

- [ ] **Step 3: Make the map.** `scripts/make-land-map.mjs` downloads `ne_110m_land.geojson` from the Natural Earth repository (`nvkelso/natural-earth-vector`, public domain), draws it as an SVG in equirectangular projection and saves `src/assets/land.png` with `sharp`: 720 × 360, two colors, at most 15 KB. The comment at the top says where the data comes from and how to run it. The site build doesn't run it. Commit the PNG. Look at the result: north is up and Europe is in the middle.

- [ ] **Step 4: Implement `globe.js` and draw the globe.**
  - The map moves, not the sphere: in the fragment shader `longitude = (u - .5) * 360 + uLongitude`, `latitude = (.5 - v) * 180`. The seam stays at the back.
  - Land is fine dots, evenly spread: rows of equal latitude, with a number of dots per row that follows `cos(latitude)`. Sample the map at the middle of a dot, so a dot is whole or absent. Smooth the edges with `fwidth`, and let the dots fade into an even tone where they get too small. Oceans stay empty. The dots are darker than the stone in light mode and stand out just as calmly in dark mode.
  - One dot for Utrecht in the accent color, about twice as big as a land dot.
  - All of it times `uGlobe`, so it fades when the shape changes form. Until the map has loaded, or when it fails, it is the plain sphere (`uHasLand`).
  - `sphere.glsl` becomes a true ball: the waves over the surface and the bulge under the mouse go away. Remove uniforms that nothing uses any more.
  - The longitude starts at `START_LONGITUDE` and only moves in `updateMotion` when motion is allowed. It survives a restart of the shape.

- [ ] **Step 5: Remove the photo from About**, with its styles, its asset and the wait for it in `go-to.js`. The list stays next to the globe.

- [ ] **Step 6: Write the browser tests**, in both projects:
  - "turns by itself": `data-longitude` at the intro goes down over time, by 6 per second within a tolerance of 2.
  - "stands still with reduced motion": it is 10 and stays 10.
  - "shows Utrecht": with reduced motion the screen has accent-colored pixels at the projected place of Utrecht (tolerance 6 px), in light and dark.
  - "is a plain sphere when the map fails": abort the request for `land`, no page errors, the canvas draws.
  - "keeps its longitude after a lost context".

- [ ] **Step 7: Run `npm test && npm run test:browser`.** Expected: PASS. Look at screenshots of intro and About in both themes and both sizes.

- [ ] **Step 8: Commit** with message `turn the sphere into a globe and remove the photo`.

### Task 2: My world, the cyberpunk globe

**Files:**
- Modify: `src/shape/{globe,index,renderer}.js`, `src/shape/shaders/shape.{vertex,fragment}.glsl`, `src/components/Intro.astro`, `src/styles/global.css`
- Test: `tests/unit/globe.test.js`, `tests/browser/globe.spec.js`, `tests/browser/page.spec.js`

**Interfaces:**
- Consumes: `turnGlobe(longitude, delta, speed)`, `uGlobe`.
- Produces: `isInsideCircle({ x, y }, { x, y, radius }) -> boolean`; `<button class="my-world" type="button" aria-pressed="false" hidden>My world</button>` in the intro; uniforms `uCyber`, `uGlitch`; `canvas.dataset.cyber`, from 0 to 1, for tests.

- [ ] **Step 1: Write the failing tests.**
  - Unit: a point on the edge and in the middle is inside the circle, a point in the corner of its square isn't.
  - Browser, wide: the mouse on the globe takes `data-cyber` to 1 within 600 ms, leaving takes it back to 0. The same at About.
  - Browser, narrow with touch: a tap on the globe switches it on, a second one off, and `aria-pressed` follows.
  - Both: the button works with Enter and Space, and the globe stays on when the mouse leaves while it is pressed.
  - Tapping a link or button that lies over the globe does its own job and leaves `data-cyber` at 0 (move a link over it in the test).
  - At Music the mouse in the middle of the screen does nothing.
  - Reduced motion: `data-cyber` is 1 in the next frame, the longitude stays 10.
  - The button is hidden without JavaScript, without WebGL2 and while the context is lost.
  - The button touches neither the globe nor other text, and is at most 48 px away from the edge of the globe, at 1440 × 900, 820 × 1180 and 390 × 844.

- [ ] **Step 2: Run them.** Expected: FAIL.

- [ ] **Step 3: Implement the switch in `index.js`.** On = mouse inside the circle, or pressed. The circle comes from the drawn pose, in pixels. It only counts while the form is still completely the sphere, so from the intro up to the rest zone after About. Only `pointerType` "mouse" hovers; a tap toggles pressed through `click`, unless the target is inside `a, button`. The value goes to 0 or 1 in .4 seconds. The globe turns 2.5 times as fast while it is on.

- [ ] **Step 4: Draw it**, all times `uCyber * uGlobe`: surface almost black, land dots neon cyan `#19f0ff`, a part of the land dots as magenta city lights `#ff2bd6`, thin lines every 15 degrees, a glowing edge inside the outline of the ball, fine scan lines that move slowly. The glitch is one run of .25 seconds when it switches on: `uGlitch` goes from 1 to 0 and shifts about six horizontal slices sideways in the vertex shader. It never repeats while it stays on. The page around it doesn't change.

- [ ] **Step 5: Place the button.** Small text in the look of the page, at least 44 px high to tap, not a heading. It scrolls with the intro.

- [ ] **Step 6: Run `npm test && npm run test:browser`,** look at screenshots in both themes and sizes, and **commit** with message `show a cyberpunk globe on hover and tap`.

### Task 3: Four projects on a blob

**Files:**
- Create: `src/shape/branches.js`, `src/shape/projects.js`, `src/shape/shaders/forms/branches.glsl`, `tests/unit/branches.test.js`
- Modify: `src/data/projects.js`, `src/components/{Work,Project}.astro`, `src/styles/global.css`, `src/shape/{index,renderer,stops,scroll,picture,forms}.js`, `src/shape/shaders/shape.*.glsl`, all test files that name `work-first` or `work-last`
- Delete: the images and videos of the four projects that leave, and every other file in `src/assets/pics` and `src/assets/videos` that nothing uses

**Interfaces:**
- Produces in `branches.js`: `branches`, four unit vectors `{ x, y }` in the plane z = 0, in the order of the projects: left top, left bottom, right top, right bottom, none closer than 25 degrees to straight up or down; `BRANCH_END`, the distance from the middle to the end of a branch; `branchesSource`, the same values as GLSL constants.
- Produces in `projects.js`: `createProjects({ signal, onChange }) -> { getOpen(), close(), reset() }`. `getOpen()` is the index of the chosen project or `null`.
- Produces data fields: `slug` (kebab-case) and `shortTitle`.
- Produces markup: `section#work` with `.work-intro`, `.work-stage[data-stop="work"]` with `.blob` and `ol.projects`, and a link "More on GitHub" to `https://github.com/SebBastiaans`. Every `li.project` has `button.branch` (hidden until the shape runs, `aria-expanded`, `aria-controls`) and `.project-details` with `.project-media`, `.project-text` and `button.project-close`.
- Produces hook: `html[data-project="<slug>"]` while a project is chosen. `data-work` goes away.

**Content:** the projects in this order, texts and links as they are now in the data:

| title | shortTitle | slug |
| --- | --- | --- |
| Q42 and Teylers Museum | Q42 and Teylers Museum | `q42-and-teylers-museum` |
| Squad page (NodeJS, `team-squad-page.png`) | Squad page | `squad-page` |
| For the plot | For the plot | `for-the-plot` |
| Automated AI trade tool | Automated AI trade tool | `automated-ai-trade-tool` |

The text under "Work" is "A few projects I'm proud of." Links: "Visit site" (only with `live`) and "GitHub", each with an accessible name that contains the title of the project.

- [ ] **Step 1: Write the failing unit tests:** exactly these four projects in this order with unique slugs and an existing image; the vectors have length 1 (tolerance 1e-9) and the sides of the table above; `branchesSource` contains the values of `branches`; the eight stops in order; `work` is tracked and has no `at`, `size` or `fit`.

- [ ] **Step 2: Run `npm test`.** Expected: FAIL.

- [ ] **Step 3: Build the section.**
  - Without the running shape: the four projects below each other like now, buttons hidden, videos not playing.
  - With `data-shape="running"`: all `.project-details` share one cell of the stage with `visibility: hidden`, so the height of the stage never changes and every image has a box to measure. The chosen one is visible: image left and text right on a wide screen, text below the image under 800px. It fits in the screen at 1440 × 900 and 390 × 844.
  - Wide: the buttons are at the ends of the branches. Their place comes from `branches` as custom properties in the HTML, relative to `.blob`. Names at the left end against their branch, names at the right start there. Under 800px the blob is at the top of the stage and the buttons are in a list below it, at least 44 px high.

- [ ] **Step 4: Implement `projects.js`.** Pressing a button shows the project at once; Close and Escape hide it. The focus goes to the title (`tabindex="-1"`) and back to the button, with `preventScroll`. It also closes when `index.js` finds that the progress has left the rest zone of Work; then the focus only moves when it was inside the project. The video plays from the moment the project is shown until it closes, muted, on a loop and from the start, and not with reduced motion. When that setting changes while it is open, the video follows. The "Pause videos" button and its script go away. `reset()` puts everything back for the page without the shape.

- [ ] **Step 5: Draw the blob.** The form `branches`: the ball with radius `core + length * exp(-sharpness * (1 - dot(direction, branch)))` for each branch. Start with core .5, length 1 and sharpness 14, then judge by eye: organic and smooth, four clear branches. It moves very slowly, and the ends at most 3% of `BRANCH_END`. Uniform `uBranches` (vec4, 0 to 1 per branch, eased): the branch of a hovered or focused button becomes up to 15% longer and takes the accent color. The stop `work` is tracked to `.blob`, with `follow: 0`, so a name is always at the end of its branch. While a project is shown the canvas is hidden; Task 4 replaces that with the morph.

- [ ] **Step 6: Let the shape pass the text.** Replace the stops `work-first` and `work-last` by `work`, and remove the code for landing while scrolling. Keep the form `panel`, `snapToPixels` and `picture.js`: Task 4 needs them. From About to Work the globe passes `.work-intro`, and from Work to Tech stack the blob passes "More on GitHub" and the heading of Tech stack and flattens into the `hr`. Generalize `mixPassing` from a panel to any form, or use a simpler way when the new layout allows it.

- [ ] **Step 7: Update the browser tests.** Keep the meaning of every existing test that still applies; delete the ones about landing on scroll and the pause button, and list each deleted test in the report. Add, in both projects unless it says otherwise:
  - Every button is within 24 px of the projected end of its branch (wide).
  - Every project opens and closes with mouse, Enter and Escape, with the right focus and `aria-expanded`.
  - Only the video of the open project plays, and none after closing, after scrolling away or with reduced motion.
  - The height of the page is the same before, during and after opening.
  - The shape touches no text at progress 1 to 3 in steps of .1.
  - Without JavaScript, without WebGL2 and with a lost context: four projects with visible image, text and links, and no visible buttons in Work.
  - On paper: all four projects.

- [ ] **Step 8: Run `npm test && npm run test:browser`,** look at screenshots in both themes and sizes, and **commit** with message `show four projects on the branches of a blob`.

### Task 4: A branch opens into its project

**Files:**
- Create: `src/shape/opening.js`, `tests/unit/opening.test.js`
- Modify: `src/shape/{index,projects,picture,renderer}.js`, `src/shape/shaders/shape.vertex.glsl`, `src/styles/global.css`, `tests/browser/work.spec.js`

**Interfaces:**
- Consumes: `createProjects`, `branches`, the form `panel`, `createPicture(renderer, media)` with `show(index)`, `snapToPixels`.
- Produces: `startOpening = { index: null, amount: 0 }`; `nextOpening(state, open, delta, isStill) -> state`, where `open` is `getOpen()`; `OPEN_SECONDS = .8`, `CLOSE_SECONDS = .45`; uniform `uFirst` (vec3, the branch that goes first, zero for other changes); `canvas.dataset.open`, the amount, for tests; `html[data-landed]` while the real image is in charge.

- [ ] **Step 1: Write the failing unit tests**

```js
test("opens in .8 seconds and closes in .45", () => {
	assert.deepEqual(nextOpening(startOpening, 2, .4, false), { index: 2, amount: .5 })
	assert.deepEqual(nextOpening({ index: 2, amount: .5 }, 2, 1, false), { index: 2, amount: 1 })
	assert.deepEqual(nextOpening({ index: 2, amount: 1 }, null, 1, false), { index: null, amount: 0 })
})
test("keeps its project while closing", () =>
	assert.equal(nextOpening({ index: 2, amount: 1 }, null, .1, false).index, 2))
test("another project waits until the first one is closed", () =>
	assert.equal(nextOpening({ index: 2, amount: 1 }, 0, .1, false).index, 2))
test("opens and closes at once without motion", () => {
	assert.deepEqual(nextOpening(startOpening, 1, .016, true), { index: 1, amount: 1 })
	assert.deepEqual(nextOpening({ index: 1, amount: 1 }, null, .016, true), { index: null, amount: 0 })
})
```

- [ ] **Step 2: Run `npm test`.** Expected: FAIL.

- [ ] **Step 3: Implement the morph.**
  - Between 0 and 1 the shape goes from `branches` at `.blob` to `panel` on the image of the project, with an eased amount. In `place()` the delay per point follows the angle to `uFirst`: the chosen branch leaves first and pulls the rest along.
  - At 1 the real image takes over in the same frame: `data-landed` hides the canvas and shows the image. Until then the image has `opacity: 0`; the text fades in with CSS. At rest the loop stops. Closing first draws the shape exactly on the image, then swaps.
  - An image that hasn't loaded or failed leaves the shape in its own color; text and links work. The images of the projects start loading when the shape first rests at Work, not before.
  - The video starts when the project has landed. On closing it pauses and the shape takes over its last frame.
  - The scroll waits for the project: while the amount is above 0, the progress of the shape doesn't go past the rest zone of Work. So it first closes and then follows the page, also after a jump.
  - The focus moves when the button is pressed, not at the end of the animation.

- [ ] **Step 4: Write the browser tests**, in both projects:
  - "lands exactly on the image": for every project the drawn panel just before landing is within 1 px of the image.
  - "never jumps": during opening and closing the width and place of the shape change at most 12% of the screen per frame, and at the landing at most 1 px.
  - "closes when the visitor scrolls away", "closes after a link in the header", both fully open and halfway open: in the end `data-open` is 0, no project is chosen, no video plays, the progress is that of the new section.
  - "ends in the right state after quick presses": five times button and Escape within 500 ms.
  - "stays on the image after resizing".
  - "works when the image fails", "opens at once with reduced motion, without video".
  - "recovers from a lost context with a project open": the page is the plain list, after the restore the blob is closed and everything works.
  - "stops drawing while a project is open and at rest".

- [ ] **Step 5: Run `npm test && npm run test:browser`,** look at a series of frames of one opening and one closing in both sizes, and **commit** with message `open a branch into the image of its project`.

### Task 5: The burnout

**Files:**
- Create: `src/shape/burnout.js`, `src/shape/shaders/smoke.vertex.glsl`, `src/shape/shaders/smoke.fragment.glsl`, `tests/unit/burnout.test.js`, `tests/browser/burnout.spec.js`
- Modify: `src/shape/{index,renderer,stops}.js`, `src/components/Interest.astro` or `src/pages/index.astro` (the marks), `src/styles/global.css`

**Interfaces:**
- Produces in `burnout.js`: `getBurnout(amount) -> { travel, turn, dip, lean, swing, smoke }`, all numbers; `getBackWheels(amount) -> [[x, y, z], [x, y, z]]`, the places on the ground, in the units of the form. `amount` is 0 to 1.
- Produces markup: `<svg class="tyre-marks" aria-hidden="true">` with two paths, in the empty space between Cars and Contact, hidden until the shape runs.
- Produces `canvas.dataset.burnout`, the amount, for tests.

**The steps of `amount`:** 0 to .4 burnout: `travel` 0, the back dips and swings, the turn of the car goes from its place at the stop to exactly sideways, `smoke` to 1. From .4 to .85 off: `travel` speeds up from 0 (ease in) until the car is completely right of the screen at .85, it leans back, the swing dies out in the first third. From .85 to 1 gone: `smoke` to 0.

- [ ] **Step 1: Write the failing unit tests:** at 0 everything is 0 and the turn is that of the stop; `travel` is 0 up to .4 and never goes down; it is 1 from .85; `smoke` is 1 at .4 and 0 at 1; the back wheels stay within the length of the car up to .4 and their x never goes down after it; at 1 nothing is left to draw (`smoke` 0 and `travel` 1).

- [ ] **Step 2: Run `npm test`.** Expected: FAIL.

- [ ] **Step 3: Fix the car to the page.** The marks lie on a line in the empty space below the Cars section, below its text. The car rests at its place on the screen like now, until that line reaches the ground under its wheels. From there it moves along with the page, so it never slides over its own marks. `amount` runs linearly from that moment until the line is at 15% of the height of the screen, calculated from the measured page, and follows the smoothed progress. Give Contact so much space above it (start with `120vh`) that this is at least 60vh of scrolling. The stop `contact` gets the form `car` and no place of its own.

- [ ] **Step 4: Draw the marks.** Each frame in which `amount` changes, both paths are built from at most 48 moments of `getBackWheels`, from 0 to the current `amount`, projected to pixels of the page with the same camera as the renderer. So they always start under the back wheels and end under them, or at the edge of the screen. Dark, half transparent, as wide as a tyre, readable in both themes. They never make the page scroll sideways.

- [ ] **Step 5: Draw the smoke:** one draw call with 40 soft round clouds that start at the back wheels, grow, rise and drift away to the left, driven by time, times `smoke`. Light grey, in dark mode a bit darker than the text. It keeps moving when the visitor stops halfway. Its program compiles and is destroyed together with the others; when it doesn't compile, the shape doesn't start and the page is complete.

- [ ] **Step 6: Finish at Contact.** When `amount` is 1 the canvas is cleared once and the loop stops until the next scroll. With reduced motion there are only two states: the car at Cars without marks, and no car with the complete marks at Contact.

- [ ] **Step 7: Write the browser tests**, in both projects:
  - "leaves marks under the back wheels": halfway the burnout and halfway the drive, the end of both paths is within 4 px of the projected wheels, also after resizing.
  - "marks reach the edge of the screen and touch no text" at `amount` 1, and scroll along with the page exactly.
  - "takes the marks away when scrolling back": no path data at Cars and the car is at its place.
  - "keeps smoking when the visitor stops halfway": two screenshots a second apart differ; with reduced motion they are the same.
  - "draws nothing at Contact": no draw calls in a second and an empty canvas, also after a jump from the top to Contact.
  - "brings the car back after a jump from Contact to Cars".
  - "never scrolls sideways" halfway the drive.
  - "recovers from a lost context halfway"; no marks while the context is lost, without WebGL2 or without JavaScript.

- [ ] **Step 8: Run `npm test && npm run test:browser`,** look at a series of frames from Cars to Contact in both themes and sizes, and **commit** with message `let the car leave with a burnout`.

### Task 6: Documentation and final check

**Files:**
- Create: `docs/living-shape.md`
- Modify: `docs/README.md`, `docs/music.md` where it is out of date
- Delete: `docs/musical-text.md`, `docs/project-carousel.md`, `docs/tech-stack.md`, `prototypes/`

- [ ] **Step 1: Handle the small open points:** remove the `.shape[hidden]` rule if it really does nothing; tell visitors with a screen reader that a link opens in a new tab, or open the links in the same tab; check that the intro text doesn't touch the globe at 820 × 1180.

- [ ] **Step 2: Write the documentation**, in English and in the style of the current `docs/README.md`. The README covers getting started, structure, adding a project or technique (including what a fifth project would need), theme, an entry for `music.md`, and the situations from "For everyone" in both specs. `living-shape.md` covers how scrolling becomes a form, the globe and its map, the blob and opening a project, the burnout, the quality steps, and adding a form in three steps: shader file plus line in `forms.js`, stop in `stops.js`, `data-stop` in the HTML. `music.md` gets a note about retuning when Apple changes the preview. The root `README.md` is the GitHub profile: leave it alone.

- [ ] **Step 3: Run everything from a clean install:** `npm ci && npm test && npm run test:browser`. Expected: PASS. Measure and report: JavaScript compressed (at most 20 KB), `land.png` (at most 15 KB), the font (at most 150 KB), and the median frame time at every stop, during an opening and during the burnout, with and without 4 times CPU slowdown at 390 × 844.

- [ ] **Step 4: Commit** with message `document the living shape and remove the prototype`.

- [ ] **Step 5: Check by hand with Seb:** Chrome, Safari and Firefox on the laptop, keyboard only, both themes; a real iPhone through `npm run preview -- --host` (smooth scrolling, the collapsing address bar, the song, tapping the globe); by eye both globes, the blob and the burnout. Report what couldn't be checked.

- [ ] **Step 6: Stop here.** Ask Seb before merging into `main`, because that publishes the site.
