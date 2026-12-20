# Living Shape Portfolio Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace the SvelteKit portfolio on branch `V2` with a static Astro page on which one WebGL shape changes form and material from section to section.

**Architecture:** Astro renders a complete, readable page. A separate engine in `src/shape/` reads where the `data-stop` elements are, turns the scroll position into one progress value, and draws the shape on a fixed canvas behind the page. At the projects the shape lands on the real image and hands over to the HTML.

**Tech Stack:** Astro 7, plain CSS and JavaScript, WebGL2, Web Audio, `node --test`, Playwright.

**Spec:** [`docs/superpowers/specs/2026-12-20-living-shape-portfolio-design.md`](../specs/2026-12-20-living-shape-portfolio-design.md)

**Source of the engine:** [`prototypes/living-shape/index.html`](../../../prototypes/living-shape/index.html), called "the prototype" below. Move its shaders and values over literally, unless a task says otherwise.

## Global Constraints

- Branch `V2` only. Never merge into or push to `main`: that publishes the site.
- Astro 7.5 or newer, Node 22.23.4 or newer. Static output. No UI framework, Three.js or GSAP.
- All code, names and page text in English. Follow `fdnd-code-conventies.md`: tabs, double quotes in HTML attributes, kebab-case in HTML and CSS, camelCase in JavaScript, names written in full.
- Colors (light / dark): page `#f0f0ec` / `#151716`, text `#262a29` / `#e9e9e3`, secondary text `#5d6461` / `#a2a8a4`, accent `#3a645c` / `#4f8278`. Text contrast at least 4.5:1.
- Only Roboto Flex, in three sizes. Font file at most 150 KB. JavaScript at most 20 KB compressed.
- Under 800px the shape is at the top and the text at the bottom.
- The page is complete without JavaScript and without WebGL2. The canvas is `aria-hidden`.

## Review Focus

1. **Opening or reloading halfway, for example `/#music`:** the shape is right there as a wave, without playing all earlier forms first. → Task 4
2. **Jumping from the top to Contact and back to Work:** no project image stays invisible. → Task 5
3. **Turning a phone or resizing while the shape is on a project:** shape and image stay aligned. → Task 5
4. **A project image that loads slowly or fails:** the shape lands in its own color, and the HTML with its alt text appears as usual. → Task 5
5. **The song doesn't load after clicking play:** the button goes back to "Play" and the wave keeps moving gently. → Task 6

## Files

| File | Responsibility |
| --- | --- |
| `src/pages/index.astro`, `src/layouts/Page.astro` | Order of the sections; head, theme script and canvas |
| `src/components/*.astro` | `Header`, `Intro`, `About`, `Work`, `Project`, `TechStack`, `Music`, `Interest`, `Contact`, `ThemeToggle` |
| `src/data/{projects,techniques,song}.js` | Content, importable by plain Node |
| `src/shape/scroll.js` | Scroll position to progress, pure |
| `src/shape/stops.js` | Look and place per stop, pure |
| `src/shape/forms.js`, `src/shape/shaders/**` | List of forms; GLSL |
| `src/shape/renderer.js` | All WebGL calls |
| `src/shape/sound.js` | Loudness of the song |
| `src/shape/quality.js` | When to lower the resolution, pure |
| `src/shape/index.js` | Connects page, scroll, sound and renderer |
| `tests/unit/*.test.js`, `tests/browser/*.spec.js` | Node tests; Playwright tests |

---

### Task 1: Astro foundation

**Files:**
- Create: `astro.config.mjs`, `src/layouts/Page.astro`, `src/pages/index.astro`, `src/components/ThemeToggle.astro`, `src/styles/global.css`, `src/assets/fonts/roboto-flex.woff2`, `playwright.config.js`, `tests/browser/page.spec.js`
- Move with `git mv`: `src/lib/assets/{pics,videos,icons}` → `src/assets/`, `src/lib/assets/favicon.png` and `static/robots.txt` → `public/`
- Modify: `package.json`, `package-lock.json`, `.gitignore`, `.github/workflows/deploy.yml`
- Delete: `svelte.config.js`, `vite.config.js`, `jsconfig.json`, `src/app.*`, `src/routes/`, the rest of `src/lib/` (read `src/routes/+page.server.js` and `src/lib/tech-stack.js` with `git show HEAD:<path>` in Task 2)

**Interfaces:**
- Produces: `<Page title description>` with a default slot and `<canvas class="shape" aria-hidden="true" hidden>`; `data-theme="light|dark"` on `<html>`; a `themechange` event on `document` after each toggle; CSS variables `--color-page`, `--color-text`, `--color-soft`, `--color-accent`, `--page-padding`; `npm test` and `npm run test:browser`.

- [ ] **Step 1: Make the font, before the TTF is deleted**

```bash
python3 -m venv /tmp/font-tools && /tmp/font-tools/bin/pip install "fonttools[woff]"
/tmp/font-tools/bin/fonttools varLib.instancer src/lib/assets/fonts/RobotoFlex*.ttf \
  wght=300:600 wdth=100:110 opsz=14:144 GRAD=0 slnt=0 XOPQ=drop XTRA=drop YOPQ=drop \
  YTAS=drop YTDE=drop YTFI=drop YTLC=drop YTUC=drop -o /tmp/roboto-flex.ttf
mkdir -p src/assets/fonts
/tmp/font-tools/bin/pyftsubset /tmp/roboto-flex.ttf --flavor=woff2 \
  --unicodes="U+0020-007E,U+00A0-00FF,U+2013,U+2014,U+2018-201D,U+2026,U+2192,U+2197" \
  --output-file=src/assets/fonts/roboto-flex.woff2
```

Expected: about 67 KB.

- [ ] **Step 2: Replace the packages and scripts**

Remove all Svelte packages, Vite and `simple-icons`. Install `astro` and `sharp`, and `@playwright/test` as a dev dependency. Scripts: `dev`, `build` and `preview` call Astro; `test` is `node --test "tests/unit/**/*.test.js"`; `test:browser` is `astro build && playwright test`. Add `dist`, `.astro`, `test-results` and `playwright-report` to `.gitignore`.

`playwright.config.js`: `testDir: "tests/browser"`, `fullyParallel: true`, a `webServer` that runs `npm run preview` on port 4321, and two Chromium projects: `wide` (1440×900) and `narrow` (390×844, touch).

- [ ] **Step 3: Write the failing browser test** in `tests/browser/page.spec.js`

```js
test("remembers the chosen theme", async ({ page }) => {
	await page.emulateMedia({ colorScheme: "light" })
	await page.goto("/")
	await page.getByRole("button", { name: "Dark mode" }).click()
	await page.reload()
	await expect(page.locator("html")).toHaveAttribute("data-theme", "dark")
	await expect(page.getByRole("button", { name: "Light mode" })).toBeVisible()
})

test.describe("without JavaScript", () => {
	test.use({ javaScriptEnabled: false })
	test("has a heading and no dead buttons", async ({ page }) => {
		await page.goto("/")
		await expect(page.getByRole("heading", { level: 1, name: "Seb Bastiaans" })).toBeVisible()
		await expect(page.getByRole("button")).toHaveCount(0)
	})
})
```

Run: `npm run test:browser`. Expected: FAIL, there is no page yet.

- [ ] **Step 4: Build the layout, theme toggle and base styles**

Keep from the old site (`git show HEAD:src/app.html`, `HEAD:src/lib/components/Footer.svelte`): the inline theme script in the head, the `localStorage` key `theme`, both `try/catch` blocks, the title, the description and the toggle whose two labels are switched by CSS. Set `site: "https://sebbastiaans.com"` in the Astro config. Colors use `light-dark()`. Type sizes are those of `h1`, `h2` and `body` in the prototype.

- [ ] **Step 5: Change the deployment**

In `deploy.yml`: `path: ./dist` and `npm ci` instead of `npm install`. Leave the `main` trigger and `CNAME` alone.

- [ ] **Step 6: Run `npm run test:browser`.** Expected: PASS on both projects.

- [ ] **Step 7: Commit** with message `replace SvelteKit with Astro`.

---

### Task 2: All content, without the shape

**Files:**
- Create: `src/data/projects.js`, `src/data/techniques.js`, `src/data/song.js`, and the remaining components
- Modify: `src/pages/index.astro`, `src/styles/global.css`
- Test: `tests/unit/data.test.js`, `tests/browser/page.spec.js`

**Interfaces:**
- Produces:
  - `projects: { title, description, live?, github, image, video?, category }[]`, where `image` and `video` are file names in `src/assets/pics` and `src/assets/videos`
  - `techniques: { name: string, level: 1|2|3 }[]` and `levelLabels`
  - `getSong(fetchJson = fetch): Promise<{ previewUrl, appleMusicUrl } | null>`
  - Stops in this order: `intro`, `about`, `work-first`, `work-last`, `stack`, `music`, `clothing`, `cars`, `contact`. `data-stop` is on the section, except `work-first` and `work-last` (the `.project-media` of the first and last project) and `stack` (an `<hr>` above the list)

- [ ] **Step 1: Write the failing unit tests**

```js
test("every project is complete", () => {
	assert.equal(projects.length, 8)
	for (const project of projects) {
		assert.ok(project.title && project.description)
		assert.match(project.github, /^https:\/\/github\.com\//)
		assert.ok(["school", "personal"].includes(project.category))
		assert.ok(existsSync(`src/assets/pics/${project.image}`))
		if (project.video) assert.ok(existsSync(`src/assets/videos/${project.video}`))
	}
})
test("every technique has a level", () => {
	assert.equal(techniques.length, 25)
	assert.ok(techniques.every(({ level }) => levelLabels[level]))
})
test("the song is null when Apple can't be reached", async () => {
	assert.equal(await getSong(async () => { throw new Error("offline") }), null)
})
test("the song is null when Apple finds nothing", async () => {
	assert.equal(await getSong(async () => ({ ok: true, json: async () => ({ results: [] }) })), null)
})
```

Run: `npm test`. Expected: FAIL, modules not found.

- [ ] **Step 2: Write the three data files**

Copy the 8 active projects and their order from the old `+page.server.js`, not the commented ones. Correct "ulimited" to "unlimited". Copy names and levels from the old `tech-stack.js`. The song id is `1441492959`, with the same Apple lookup url as before.

- [ ] **Step 3: Run `npm test`.** Expected: PASS.

- [ ] **Step 4: Write the failing browser tests**

```js
test("shows all work and interests", async ({ page }) => {
	await page.goto("/")
	await expect(page.locator(".project")).toHaveCount(8)
	for (const name of ["About", "Work", "Tech stack", "Music", "Clothing", "Cars", "Contact"])
		await expect(page.getByRole("heading", { level: 2, name, exact: true })).toBeVisible()
	expect(await page.locator("[data-stop]").evaluateAll(all => all.map(item => item.dataset.stop))).toEqual(
		["intro", "about", "work-first", "work-last", "stack", "music", "clothing", "cars", "contact"])
})
test("never scrolls sideways", async ({ page }) => {
	await page.goto("/")
	expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0)
})
```

Add to the test without JavaScript: all 8 project images are visible, and every project has a GitHub link.

- [ ] **Step 5: Build the sections**

- Header: name, then links Work (`#work`), Interests (`#music`) and Contact (`#contact`). `position: absolute`, so it scrolls away.
- About, one list: "Specializing in responsive, accessible, performant, progressively enhanced websites", "Understanding design, translating it to code", "Mobile first is the standard", "Scrumming, communicating, collaborating", "Using and creating AI rules, skills and tools". The profile photo is decorative (`alt=""`).
- Project: images with `<Picture>` from `astro:assets`, found by file name with `import.meta.glob`, formats AVIF and WebP, widths 640, 1080, 1600 and 2400. Alt text: `Screenshot of {title}`. First image `loading="eager"`, the rest lazy. The title links to `live`, or to `github` when there is none.
- Videos: move the logic of the old `autoplay-video.js` (25% visible) to a script. They are muted, looped and inline, on top of the image. One "Pause videos" / "Play videos" button above the projects, only shown when JavaScript runs. With reduced motion they start paused.
- `Interest.astro` takes `id`, `title` and `text`; Music uses the same layout plus the player. Exact texts are in the spec under "Text for the interests".
- Music: `<audio crossorigin="anonymous" preload="none">`, the play button with `hidden`, and a link to Apple Music. All three are left out when the song is `null`.
- Contact: the four links of the old `Contact.svelte`, as text.
- Layout: take section heights, paddings and the 70vh between sections from the prototype. Those 70vh only apply under `html[data-shape="running"]`; without the shape use 6rem. Between projects use 12vh.

- [ ] **Step 6: Run `npm test` and `npm run test:browser`.** Expected: PASS.

- [ ] **Step 7: Commit** with message `add all content as static sections`.

---

### Task 3: Scroll position and stops

**Files:**
- Create: `src/shape/scroll.js`, `src/shape/stops.js`
- Test: `tests/unit/scroll.test.js`, `tests/unit/stops.test.js`

**Interfaces:**
- Produces:
  - `findProgress(middle: number, centers: number[]): number`
  - `findSegment(progress: number, count: number): { from: number, to: number, mix: number }`
  - `isLanded(progress: number, first: number, last: number): boolean`
  - `approach(value, target, delta, speed): number`, equal to `value + (target - value) * (1 - Math.exp(-delta * speed))`
  - `stops: Stop[]` and `getStop(index, isNarrow): Stop`
  - `mixStops(a: Stop, b: Stop, mix: number, theme: "light"|"dark"): Look`
  - `Stop = { name, form, at: [x, y], size, fit, turn: [x, y], follow: 0|1, color: { light, dark }, material: [gloss, weave, picture, sheen], shadow, floor, wave?: [depth, movement], isTracked? }`
  - `Look = { color: [r, g, b], material, shadow, floor, turn, follow, wave }`, colors from 0 to 1

- [ ] **Step 1: Write the failing tests**

```js
const centers = [500, 1500, 3500]
test("progress stays within the stops", () => {
	assert.equal(findProgress(0, centers), 0)
	assert.equal(findProgress(1500, centers), 1)
	assert.equal(findProgress(2500, centers), 1.5)
	assert.equal(findProgress(9000, centers), 2)
})
test("the shape rests around a stop and changes in between", () => {
	assert.deepEqual(findSegment(1.2, 3), { from: 1, to: 2, mix: 0 })
	assert.equal(findSegment(1.5, 3).mix, .5)
	assert.equal(findSegment(1.8, 3).mix, 1)
	assert.deepEqual(findSegment(2, 3), { from: 1, to: 2, mix: 1 })
})
test("landed from just before the first to just after the last project", () => {
	assert.deepEqual([1.7, 1.8, 2.5, 3.2, 3.3].map(value => isLanded(value, 2, 3)), [false, true, true, true, false])
})
test("a stop without wave takes the wave of the other one", () => {
	const [stack, music, clothing] = ["stack", "music", "clothing"].map(name => stops.find(stop => stop.name === name))
	assert.deepEqual(mixStops(stack, music, 0, "light").wave, [.02, 0])
	assert.deepEqual(mixStops(music, clothing, .5, "light").wave, [1, 1])
})
```

Also test that the names and order of `stops` equal the nine stops of Task 2.

Run: `npm test`. Expected: FAIL, modules not found.

- [ ] **Step 2: Implement `scroll.js`**

The rest zone is a constant `REST = .2`. `mix` is smoothstep of `(part - .2) / .6`, clamped. Compare in `isLanded` with a tolerance of `1e-6`.

- [ ] **Step 3: Implement `stops.js`**

`intro`, `music`, `clothing`, `cars` and `contact` take their values from `wide`, `narrow`, `materials`, `shadows`, `floor` and `colors` in the prototype. The new ones:

| Stop | Form | Values |
| --- | --- | --- |
| `about` | sphere | wide `at [.62, .3]`, `size .55`; narrow `at [.5, .55]`, `size .4`; the rest like `intro` |
| `work-first`, `work-last` | panel | `isTracked`, `turn [0, 0]`, `follow 0`, `shadow 0`, picture 1, color of `intro` |
| `stack` | wave | `isTracked`, `turn [.5, 0]`, `follow 0`, `shadow 0`, `wave [.02, 0]`, color and material of `music` |

`follow` is 1 and `music.wave` is `[1, 1]`. A tracked stop gets its place and size from its element in the page.

- [ ] **Step 4: Run `npm test`.** Expected: PASS.

- [ ] **Step 5: Commit** with message `add scroll progress and shape stops`.

---

### Task 4: The shape on the page

**Files:**
- Create: `src/shape/forms.js`, `src/shape/renderer.js`, `src/shape/index.js`, `src/shape/shaders/forms/{sphere,panel,wave,cloth,car}.glsl`, `src/shape/shaders/{shape.vertex,shape.fragment,shadow.vertex,shadow.fragment}.glsl`
- Modify: `src/layouts/Page.astro`
- Test: `tests/browser/shape.spec.js`

**Interfaces:**
- Consumes: everything from Task 3.
- Produces:
  - `forms: { name, width, source }[]`, widths `sphere 2`, `panel 2.4`, `wave 5.2`, `cloth 1.9`, `car 3.9`
  - `createRenderer(canvas, isNarrow): Renderer | null`, null without WebGL2
  - `Renderer = { resize(ratio), setPicture(source | null), draw(state), destroy() }`
  - `state = { look: Look, from, to, mix, offset: [x, y], scale, rotation: [x, y], time, bands: [b, m, h], mouse: [x, y], presence, wind, sweep, panelHeight, isDark }`, where `from` and `to` are indexes in `forms`
  - `startShape(canvas, { getBands? } = {}): () => void`, returns the cleanup function
  - For tests and CSS: `data-shape="running"` on `<html>`; `data-progress` and `data-resting` on the canvas

- [ ] **Step 1: Write the failing browser tests**, with this helper

```js
const goTo = async (page, name) => {
	await page.locator(`[data-stop="${name}"]`).evaluate(item => {
		const box = item.getBoundingClientRect()
		scrollTo({ top: scrollY + box.top + box.height / 2 - innerHeight / 2, behavior: "instant" })
	})
	const index = names.indexOf(name)
	await page.waitForFunction(index => {
		const { resting, progress } = document.querySelector(".shape").dataset
		return resting === "true" && Math.abs(progress - index) < .05
	}, index)
}
```

Tests:
- `visits every stop`: `goTo` all nine, no `pageerror` and no console errors.
- `starts at the right form when opened halfway`: open `/#music`, record the first `data-progress` with a `MutationObserver` from `addInitScript`; it is at least `4.5`.
- `stands still with reduced motion`: at `music`, two screenshots after each other are equal.
- `works without WebGL2`: override `HTMLCanvasElement.prototype.getContext` to return `null`; the canvas is hidden, `data-shape` is absent and all 8 images are visible.

Run: `npm run test:browser`. Expected: FAIL on the missing `data-shape`.

- [ ] **Step 2: Split the shaders**

Import with `?raw`. `forms.js` builds the GLSL function `shape(int, vec2)` from its list, so a new form only needs a file and a line in the list. Changes compared to the prototype:
- `panel`: completely flat (`z = 0`), height from a new uniform `uPanelHeight` instead of `1.5`.
- `wave`: new uniform `uWave`; multiply `z` by `uWave.x` and `y` by `uWave.y`.
- Remove the unused `uDark`.

- [ ] **Step 3: Implement `renderer.js`**

Move `createProgram`, `createGrid`, the projection, the shadow pass and the shape pass. Grid 240×130 on narrow screens, 320×180 otherwise. Without a picture the panel uses its own color. `destroy` deletes programs, buffers, vertex arrays and textures.

- [ ] **Step 4: Implement `index.js`**

- Measure the centers of all `data-stop` elements with `getBoundingClientRect()` plus `scrollY`, again on resize and through a `ResizeObserver` on `body`. The first frame takes the scroll position directly; after that `approach` with speed 7.
- For tracked stops, measure the element every frame and convert to the world of the prototype (camera distance 6, 35° view), with `canvas.clientHeight` and not `innerHeight`.
- Mouse, wind, idle bands, light sweep and reduced motion (rounded progress, only draw on scroll, resize or theme change) as in the prototype. Multiply the rotation by the mouse with `look.follow`.
- Set `data-shape` after the first successful draw, and then measure again, because the space between sections changes. If the url has a hash, scroll to that element once after this.
- Hide the `<hr>` under `html[data-shape="running"]` with `visibility: hidden`, so the shape draws the line.

- [ ] **Step 5: Run `npm run test:browser`.** Expected: PASS.

- [ ] **Step 6: Compare with the prototype.** Screenshots of all nine stops on both sizes, light and dark. Intro, music, clothing, cars and contact look like the prototype; nothing covers text.

- [ ] **Step 7: Commit** with message `add the living shape`.

---

### Task 5: Landing on the projects

**Files:**
- Modify: `src/shape/index.js`, `src/styles/global.css`
- Test: `tests/browser/work.spec.js`

**Interfaces:**
- Consumes: `isLanded`, `Renderer.setPicture`, `goTo` (move it to `tests/browser/go-to.js`).
- Produces: `data-work="landed"` on `<html>` while the HTML images are in charge.

- [ ] **Step 1: Write the failing tests**

- `hands over to the real image`: at `work-first` the canvas is not visible and the first image has opacity 1. At `intro` the canvas is visible.
- `lands exactly on the image`: scroll to progress 1.79 (just before landing) and compare a screenshot of the image area with the one at 1.81. At most 3% of the pixels differ.
- `leaves no image hidden after a jump`: `goTo` contact, then `work-last`, then `work-first`; every project image in view has opacity 1.
- `stays aligned after resizing`: at `work-first` change the size to 900×700 and repeat the alignment check.
- `works when an image fails`: abort the request of the first image with `page.route`; `goTo` `work-first` finishes, without errors from the page and with the alt text present.

Run: `npm run test:browser`. Expected: FAIL.

- [ ] **Step 2: Implement the handover**

- `panelHeight` is `2.4 * rect.height / rect.width`, and the scale follows from the width of the element.
- Use the picture of `work-first` until halfway between both project stops, after that the one of `work-last`. A video that is playing is used instead of its image. Wait for `load` when the image isn't complete, and keep the own color after `error`.
- While landed: hide the canvas, stop drawing and set `data-work`. Keep listening to scroll.
- Only hide the media of the first and last project, only under `html[data-shape="running"]:not([data-work="landed"])`, with `opacity: 0`. Links, focus and screen readers keep working.

- [ ] **Step 3: Run `npm run test:browser`.** Expected: PASS.

- [ ] **Step 4: Commit** with message `land the shape on the projects`.

---

### Task 6: Music

**Files:**
- Create: `src/shape/sound.js`
- Modify: `src/components/Music.astro`, `src/shape/index.js`, `src/layouts/Page.astro`
- Test: `tests/unit/sound.test.js`, `tests/browser/music.spec.js`

**Interfaces:**
- Produces:
  - `loudness(spectrum: Uint8Array, hertzPerBin: number, from: number, to: number): number`, from 0 to 1
  - `createSound(audio: HTMLAudioElement): { toggle(): Promise<void>, getBands(): [b, m, h] | null, destroy() }`. `getBands` is null when nothing plays
- Consumes: the `getBands` option of `startShape`.

- [ ] **Step 1: Write the failing tests**

```js
test("measures only the asked frequencies", () => {
	const spectrum = new Uint8Array(512)
	spectrum.fill(255, 1, 4)
	assert.equal(loudness(spectrum, 43, 43, 129), 1)
	assert.equal(loudness(spectrum, 43, 3000, 8000), 0)
})
```

Browser tests, with the preview url answered by a small generated WAV through `page.route`, with the header `access-control-allow-origin: *`:
- `plays and pauses`: the button goes from "Play" to "Pause" and back.
- `stops when leaving`: play, `goTo` `cars`; `audio.paused` is true and the button says "Play".
- `recovers when the song fails`: abort the request, click; the button says "Play" again and no `pageerror` occurs.

Skip the browser tests when the build has no song.

- [ ] **Step 2: Implement `sound.js`**

Create the `AudioContext` on the first click. `fftSize` 1024, smoothing `.7`. Bands as in the prototype: 40 to 140 Hz squared, 250 to 900 Hz, 3000 to 8000 Hz times 1.5. An `IntersectionObserver` on the Music section pauses the song when the section is out of view. The label follows the `play`, `pause`, `ended` and `error` events of the audio element.

- [ ] **Step 3: Make it independent of WebGL.** The button also works when `startShape` can't start.

- [ ] **Step 4: Run `npm test` and `npm run test:browser`.** Expected: PASS.

- [ ] **Step 5: Listen once to the real song.** The wave clearly follows the bass, without clipping into the text. If it's too weak or too strong, only change the multipliers in `getBands`.

- [ ] **Step 6: Commit** with message `let the wave move on the music`.

---

### Task 7: Speed and recovery

**Files:**
- Create: `src/shape/quality.js`
- Modify: `src/shape/index.js`
- Test: `tests/unit/quality.test.js`, `tests/browser/shape.spec.js`

**Interfaces:**
- Produces: `nextQuality(quality: 1|.75|.5, frameTimes: number[]): 1|.75|.5`.

- [ ] **Step 1: Write the failing tests**

```js
const frames = milliseconds => Array(60).fill(milliseconds)
test("lowers the quality one step when frames are slow", () => {
	assert.equal(nextQuality(1, frames(30)), .75)
	assert.equal(nextQuality(.5, frames(30)), .5)
})
test("keeps the quality when it's fast or not measured long enough", () => {
	assert.equal(nextQuality(1, frames(17)), 1)
	assert.equal(nextQuality(1, frames(30).slice(0, 59)), 1)
})
test("ignores one slow frame", () => {
	assert.equal(nextQuality(1, [...frames(17).slice(1), 400]), 1)
})
```

Browser test `recovers from a lost context`: call `loseContext()` from `WEBGL_lose_context`; the canvas hides, `data-shape` disappears and all project images are visible. After `restoreContext()` the shape runs again at the same progress.

- [ ] **Step 2: Implement both**

Slow means a median above 22 ms over 60 frames. Skip frames longer than 100 ms, such as after returning to the tab. Quality multiplies the pixel ratio, which is at most 1.75 on narrow screens and 2 otherwise. It never goes up again during a visit. Call `preventDefault()` on `webglcontextlost`.

- [ ] **Step 3: Run `npm test` and `npm run test:browser`.** Expected: PASS.

- [ ] **Step 4: Check the sizes.** Run `npm run build`, then `find dist/_astro -name "*.js" -exec gzip -c {} + | wc -c`. Expected: at most 20480. The font is at most 150 KB.

- [ ] **Step 5: Measure the frames, with nothing else running.** In the production build at 1440×900, the median at every stop and during every transition is at most 17 ms on a 60 Hz screen.

- [ ] **Step 6: Commit** with message `keep the shape fast and let it recover`.

---

### Task 8: Documentation and final check

**Files:**
- Create: `docs/living-shape.md`
- Modify: `docs/README.md`
- Delete: `docs/musical-text.md`, `docs/project-carousel.md`, `docs/tech-stack.md`, `prototypes/`

- [ ] **Step 1: Write the documentation**, in English and in the style of the current `docs/README.md`. The README covers getting started, structure, adding a project or technique, theme, and the situations from "For everyone" in the spec. `living-shape.md` covers how scrolling becomes a form, the handover at the projects, the sound, and adding a form in three steps: shader file plus line in `forms.js`, stop in `stops.js`, `data-stop` in the HTML. The root `README.md` is the GitHub profile: leave it alone.

- [ ] **Step 2: Run everything from a clean install:** `npm ci && npm test && npm run test:browser`. Expected: PASS.

- [ ] **Step 3: Check by hand with Seb.**
  - Chrome, Safari and Firefox on the laptop: all stops, both themes, keyboard only.
  - A real iPhone, through `npm run preview -- --host` on the same network: scrolling feels smooth (at least 50 fps on average), the collapsing address bar doesn't make the shape jump, and the song plays.
  - Report what couldn't be checked, such as Android when there is no device.

- [ ] **Step 4: Delete the prototype and old documents, and commit** with message `document the living shape and remove the prototype`.

- [ ] **Step 5: Stop here.** Ask Seb before merging into `main`, because that publishes the site.
