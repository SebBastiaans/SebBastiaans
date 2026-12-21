import { test, expect } from "@playwright/test"
import sharp from "sharp"
import { collectErrors, expectPlainList, goTo, goToProgress, names } from "./go-to.js"

// keeps the first progress the shape is drawn with, before anything else happens
const recordFirstProgress = page => page.addInitScript(() => {
	new MutationObserver((records, observer) => {
		const canvas = records.find(({ attributeName }) => attributeName === "data-progress")?.target
		if (!canvas) return
		window.firstProgress = Number(canvas.dataset.progress)
		observer.disconnect()
	}).observe(document, { subtree: true, attributes: true, attributeFilter: ["data-progress"] })
})

const expectPageWithoutShape = async page => {
	await expect(page.locator(".shape")).toBeHidden()
	await expect(page.locator("html")).not.toHaveAttribute("data-shape")
	await expectPlainList(page)
}

test("visits every stop", async ({ page }) => {
	const errors = collectErrors(page)
	await page.goto("/")
	await expect(page.locator("html")).toHaveAttribute("data-shape", "running")
	await expect(page.locator(".shape")).toBeVisible()
	for (const name of names) await goTo(page, name)
	expect(errors).toEqual([])
})

test("starts at the right form when opened halfway", async ({ page }) => {
	await recordFirstProgress(page)
	await page.goto("/#music")
	await page.waitForFunction(() => window.firstProgress !== undefined)
	expect(await page.evaluate(() => window.firstProgress)).toBeGreaterThanOrEqual(3.5)
	expect(await page.locator("#music").evaluate(item => Math.abs(item.getBoundingClientRect().top))).toBeLessThan(2)
})

for (const url of ["/", "/#music"]) {
	test(`starts at the right form when reloaded halfway on ${url}`, async ({ page }) => {
		await recordFirstProgress(page)
		await page.goto(url)
		await page.locator("html[data-shape]").waitFor()
		await goTo(page, "cars")
		const before = await page.evaluate(() => scrollY)
		await page.reload()
		await page.waitForFunction(() => document.querySelector(".shape").dataset.resting === "true")
		expect(await page.evaluate(() => window.firstProgress)).toBeGreaterThan(5.5)
		expect(Math.abs(await page.evaluate(() => scrollY) - before)).toBeLessThan(2)
	})
}

// Opens the page without the shape, until load has fired. The returned function starts the shape and waits for it.
// isPlain: the page has no layout of the shape before the shape starts (as when the head script finds no WebGL2 and the
// shape starts anyway later), so the shape makes the page long and keepPlace has to keep the place of the visitor.
const openWithLateShape = async (page, url, isPlain = false) => {
	await page.route("**/_astro/*.js", route => route.abort(), { times: 1 })
	await page.goto(url)
	await expect(page.locator("html")).not.toHaveAttribute("data-shape")
	if (isPlain) await page.evaluate(() => {
		delete document.documentElement.dataset.shapeEarly
		// the layout is shorter now: the visitor is where the url says, as when the page was plain from the start
		document.getElementById(location.hash.slice(1))?.scrollIntoView({ behavior: "instant" })
	})
	return async () => {
		// ?late: the browser remembers that the first request failed
		await page.evaluate(() => import(`${document.querySelector("script[src*='_astro']").src}?late`))
		await page.waitForFunction(() => document.querySelector(".shape").dataset.resting)
	}
}

const getTop = locator => locator.evaluate(item => item.getBoundingClientRect().top)

for (const isPlain of [false, true]) {
	const layout = isPlain ? "from the plain layout" : "from the early layout"
	for (const url of ["/", "/#music"]) {
		test(`keeps what the visitor is reading in place when the shape starts later on ${url}, ${layout}`, async ({ page }) => {
			const startShape = await openWithLateShape(page, url, isPlain)
			expect(await page.evaluate(() => getComputedStyle(document.querySelector("#about")).minHeight === "0px")).toBe(isPlain)
			const heading = page.locator("#clothing h3")
			// the way is too long for one turn of the wheel in the early layout
			const distance = await getTop(heading) - 300
			await page.evaluate(distance => scrollBy({ top: distance, behavior: "instant" }), distance)
			await expect.poll(async () => Math.abs(await getTop(heading) - 300)).toBeLessThan(2)
			await startShape()
			expect(Math.abs(await getTop(heading) - 300)).toBeLessThan(2)
			await expect(page).toHaveURL(url)
		})
	}

	test(`stays at the target of the url when the shape starts later, ${layout}`, async ({ page }) => {
		const startShape = await openWithLateShape(page, "/#music", isPlain)
		await expect.poll(() => page.evaluate(() => scrollY)).toBeGreaterThan(0)
		await startShape()
		expect(Math.abs(await getTop(page.locator("#music")))).toBeLessThan(2)
	})
}

test("stays at the top when the page opens normally", async ({ page }) => {
	await page.goto("/")
	await expect(page.locator("html")).toHaveAttribute("data-shape", "running")
	expect(await page.evaluate(() => scrollY)).toBe(0)
})

test("stands still with reduced motion", async ({ page }) => {
	await page.emulateMedia({ reducedMotion: "reduce" })
	await page.goto("/")
	await goTo(page, "music")
	const first = await page.screenshot()
	const second = await page.screenshot()
	expect(second.equals(first)).toBe(true)
})

test("redraws by itself when the theme changes, also with reduced motion", async ({ page }) => {
	await page.emulateMedia({ colorScheme: "light", reducedMotion: "reduce" })
	await page.goto("/")
	await goTo(page, "clothing")
	// a piece of the middle of the cloth, so the color of the page itself can't change it
	const { width, height } = page.viewportSize()
	const [x, y] = width < 800 ? [width * .5, height * .38] : [width * .3, height * .5]
	const readShape = async () => (await page.screenshot({ clip: { x: x - 5, y: y - 5, width: 10, height: 10 } })).toString("base64")
	const light = await readShape()
	await page.emulateMedia({ colorScheme: "dark" })
	await expect.poll(readShape).not.toBe(light)
	// the button is in Contact: a real click would scroll there
	await page.getByRole("button", { name: "Light mode" }).evaluate(button => button.click())
	await expect.poll(readShape).toBe(light)
})

test("stays out of the text between About and Work", async ({ page }) => {
	await page.goto("/")
	await page.addStyleTag({ content: "header, main { visibility: hidden }" })
	for (const progress of [1, 1.15, 1.3, 1.4, 1.5, 1.6, 1.7]) {
		await goToProgress(page, progress)
		const boxes = await page.locator("#about h2, #about li, .work-intro > *").evaluateAll(items => items.map(item => {
			const { left, top, right, bottom } = item.getBoundingClientRect()
			return { x: left, y: Math.max(top, 0), width: right - left, height: Math.min(bottom, innerHeight) - Math.max(top, 0) }
		}).filter(({ height }) => height >= 1))
		for (const clip of boxes) {
			const { channels } = await sharp(await page.screenshot({ clip })).stats()
			expect(Math.max(...channels.map(({ stdev }) => stdev)), `shape behind text at ${progress}`).toBe(0)
		}
	}
})

test("works without WebGL2", async ({ page }) => {
	const errors = collectErrors(page)
	await page.addInitScript(() => HTMLCanvasElement.prototype.getContext = () => null)
	await page.goto("/")
	await expectPageWithoutShape(page)
	// no empty half of the screen where the shape would be
	for (const section of await page.locator(".right").all()) {
		const [left, right] = await section.evaluate(item => [getComputedStyle(item).paddingLeft, getComputedStyle(item).paddingRight])
		expect(left).toBe(right)
	}
	expect(errors).toEqual([])
})

// a uniform that is only in the shader that has to fail
for (const [name, uniform] of [["shape", "uSweep"], ["shadow", "uStrength"], ["smoke", "uClouds"]]) {
	test(`works when the ${name} shader doesn't compile, and says so in the console`, async ({ page }) => {
		const errors = collectErrors(page)
		await page.addInitScript(uniform => {
			const { shaderSource, createProgram, deleteProgram } = WebGL2RenderingContext.prototype
			window.programs = new Set()
			Object.assign(WebGL2RenderingContext.prototype, {
				shaderSource(shader, source) {
					shaderSource.call(this, shader, source.includes(uniform) ? `${source} broken` : source)
				},
				createProgram() {
					const program = createProgram.call(this)
					window.programs.add(program)
					return program
				},
				deleteProgram(program) {
					deleteProgram.call(this, program)
					window.programs.delete(program)
				}
			})
		}, uniform)
		await page.goto("/")
		await expect.poll(() => errors.length).toBe(1)
		expect(errors[0]).toContain("ERROR")
		await expectPageWithoutShape(page)
		expect(await page.evaluate(() => window.programs.size)).toBe(0)
	})
}

// counts the draw calls, to see when the shape draws and how often
const countDraws = page => page.addInitScript(() => {
	window.draws = 0
	const { drawElements } = WebGL2RenderingContext.prototype
	WebGL2RenderingContext.prototype.drawElements = function (...parameters) {
		window.draws++
		return drawElements.apply(this, parameters)
	}
})

// the number of draw calls in a number of frames
const drawsInFrames = (page, frames) => page.evaluate(async frames => {
	const before = window.draws
	for (let count = 0; count < frames; count++) await new Promise(requestAnimationFrame)
	return window.draws - before
}, frames)

const loseContext = async page => {
	await page.evaluate(() => new Promise(resolve => {
		const canvas = document.querySelector(".shape")
		canvas.addEventListener("webglcontextlost", () => resolve(), { once: true })
		// kept: a lost context can't be asked for again
		window.contextLoser ??= canvas.getContext("webgl2").getExtension("WEBGL_lose_context")
		window.contextLoser.loseContext()
	}))
	await expectPageWithoutShape(page)
	await expect(page.locator("html")).not.toHaveAttribute("data-project")
}

const restoreContext = async page => {
	await page.evaluate(() => window.contextLoser.restoreContext())
	await expect(page.locator("html")).toHaveAttribute("data-shape", "running")
	await expect(page.locator(".shape")).toBeVisible()
}

for (const [url, name] of [["/", "cars"], ["/#music", "work"], ["/", "stack"]]) {
	test(`recovers from a lost context at ${name} on ${url}`, async ({ page }) => {
		const errors = collectErrors(page)
		await countDraws(page)
		await page.goto(url)
		await page.locator("html[data-shape]").waitFor()
		await goTo(page, name)
		const expected = names.indexOf(name)
		const top = await page.evaluate(() => scrollY)
		for (let round = 0; round < 3; round++) {
			await loseContext(page)
			// nothing draws and nothing moves while it is gone
			const draws = await drawsInFrames(page, 5)
			expect(draws).toBe(0)
			await restoreContext(page)
			await page.waitForFunction(expected => {
				const { resting, progress } = document.querySelector(".shape").dataset
				return resting === "true" && Math.abs(progress - expected) < .006
			}, expected)
			expect(Math.abs(await page.evaluate(() => scrollY) - top)).toBeLessThan(2)
			await expect(page).toHaveURL(new RegExp(url === "/" ? "/$" : url + "$"))
		}
		expect(errors).toEqual([])
	})
}

test("has one loop and one set of listeners after losing and restoring the context repeatedly", async ({ page }) => {
	await countDraws(page)
	await page.goto("/")
	await page.locator("html[data-shape]").waitFor()
	// the globe turns at the intro, so it draws every frame: a shadow and a shape
	const single = await drawsInFrames(page, 30)
	expect(single).toBeLessThanOrEqual(2 * 31)
	for (let round = 0; round < 4; round++) {
		await loseContext(page)
		await restoreContext(page)
	}
	expect(await drawsInFrames(page, 30)).toBeLessThanOrEqual(2 * 31)
	// one scroll event gives one more frame, not one more per old listener
	await page.evaluate(() => scrollTo({ top: 3, behavior: "instant" }))
	expect(await drawsInFrames(page, 2)).toBeLessThanOrEqual(2 * 3)
})

// the run of the shape without the page that starts it by itself, to test its cleanup function
const buildShapeModule = async () => {
	const { build } = await import("vite")
	const [{ output }] = await build({
		configFile: false, logLevel: "silent",
		build: { write: false, minify: false, lib: { entry: "src/shape/index.js", name: "shapeModule", formats: ["iife"] } }
	})
	return output[0].code
}

test("draws nothing after the cleanup function has run", async ({ page }) => {
	const code = await buildShapeModule()
	await countDraws(page)
	// without the script of the page, so this test is the only one that starts the shape
	await page.route("**/_astro/*.js", route => route.abort())
	await page.goto("/")
	await page.addScriptTag({ content: code })
	const canvas = page.locator(".shape")
	await page.evaluate(() => window.stopShape = shapeModule.startShape(document.querySelector(".shape")))
	await expect(page.locator("html")).toHaveAttribute("data-shape", "running")
	await page.waitForFunction(() => window.draws > 0)
	// asked before the cleanup: a lost context can't be asked for again
	const loseAndRestore = () => new Promise(resolve => {
		const canvas = document.querySelector(".shape")
		canvas.addEventListener("webglcontextlost", event => {
			// as the shape does, or the context never comes back
			event.preventDefault()
			setTimeout(() => window.contextLoser.restoreContext())
		}, { once: true })
		canvas.addEventListener("webglcontextrestored", resolve, { once: true })
		window.contextLoser.loseContext()
	})
	await page.evaluate(() => window.contextLoser = document.querySelector(".shape").getContext("webgl2").getExtension("WEBGL_lose_context"))
	await page.evaluate(() => window.stopShape())
	await expect(canvas).toBeHidden()
	await expect(page.locator("html")).not.toHaveAttribute("data-shape")
	const draws = await page.evaluate(() => window.draws)
	await page.evaluate(() => scrollTo({ top: 400, behavior: "instant" }))
	await page.setViewportSize({ width: 900, height: 700 })
	await page.mouse.move(200, 200)
	await page.emulateMedia({ colorScheme: "dark" })
	await drawsInFrames(page, 10)
	expect(await page.evaluate(() => window.draws)).toBe(draws)
	// the context of the shape itself, lost and given back, doesn't bring it back either
	await page.evaluate(loseAndRestore)
	await drawsInFrames(page, 5)
	expect(await page.evaluate(() => window.draws)).toBe(draws)
	await expectPageWithoutShape(page)
})

test("draws nothing when the cleanup function runs while the context is lost", async ({ page }) => {
	const code = await buildShapeModule()
	await countDraws(page)
	await page.route("**/_astro/*.js", route => route.abort())
	await page.goto("/")
	await page.addScriptTag({ content: code })
	await page.evaluate(() => window.stopShape = shapeModule.startShape(document.querySelector(".shape")))
	await page.waitForFunction(() => window.draws > 0)
	await page.evaluate(() => new Promise(resolve => {
		const canvas = document.querySelector(".shape")
		canvas.addEventListener("webglcontextlost", resolve, { once: true })
		window.contextLoser = canvas.getContext("webgl2").getExtension("WEBGL_lose_context")
		window.contextLoser.loseContext()
	}))
	await page.evaluate(() => window.stopShape())
	const draws = await page.evaluate(() => window.draws)
	await page.evaluate(() => new Promise(resolve => {
		document.querySelector(".shape").addEventListener("webglcontextrestored", resolve, { once: true })
		window.contextLoser.restoreContext()
	}))
	await drawsInFrames(page, 5)
	expect(await page.evaluate(() => window.draws)).toBe(draws)
	await expectPageWithoutShape(page)
})

// Lets every frame look like it took this many milliseconds to the shape, or at every resolution another number.
// Also keeps the frames, and in which frame the canvas got a new resolution and in which something was drawn.
const fakeFrameTime = (page, milliseconds) => page.addInitScript(table => {
	let now = 0
	window.tick = 0
	window.resizeTicks = []
	window.drawTicks = new Set()
	let isInFrame = false
	const { viewport, drawElements } = WebGL2RenderingContext.prototype
	WebGL2RenderingContext.prototype.viewport = function (...parameters) {
		if (isInFrame) window.resizeTicks.push(window.tick)
		return viewport.apply(this, parameters)
	}
	WebGL2RenderingContext.prototype.drawElements = function (...parameters) {
		window.drawTicks.add(window.tick)
		return drawElements.apply(this, parameters)
	}
	const { requestAnimationFrame } = window
	let lastRealTime
	window.requestAnimationFrame = callback => requestAnimationFrame(realTime => {
		// all callbacks of one frame get the same time, also the ones of the test itself
		if (realTime !== lastRealTime) {
			const canvas = document.querySelector(".shape")
			const resolution = canvas?.width ? Math.round(canvas.width / canvas.clientWidth * 100) / 100 : 1
			now += table[resolution] ?? table[1]
			window.tick++
			lastRealTime = realTime
		}
		isInFrame = true
		try {
			callback(now)
		} finally {
			isInFrame = false
		}
	})
}, typeof milliseconds === "number" ? { 1: milliseconds, .75: milliseconds, .5: milliseconds } : milliseconds)

// every resolution the canvas gets, one after the other
const recordResolutions = page => page.addInitScript(() => {
	window.resolutions = []
	new MutationObserver(records => {
		for (const { target } of records) {
			const resolution = Math.round(target.width / target.clientWidth * 100) / 100
			if (resolution !== window.resolutions.at(-1)) window.resolutions.push(resolution)
		}
	}).observe(document, { subtree: true, attributes: true, attributeFilter: ["width"] })
})

const getResolution = page => page.evaluate(() => document.querySelector(".shape").width / document.querySelector(".shape").clientWidth)
const getResolutions = page => page.evaluate(() => window.resolutions)

// a screen that gets faster with fewer pixels
const GAINS = { 1: 60, .75: 45, .5: 30 }

test("lowers the resolution one step for every 60 slow frames, down to half, without an empty frame", async ({ page }) => {
	await fakeFrameTime(page, GAINS)
	await recordResolutions(page)
	await page.goto("/")
	await expect.poll(() => getResolution(page)).toBe(.5)
	await drawsInFrames(page, 150)
	expect(await getResolution(page)).toBe(.5)
	expect(await getResolutions(page)).toEqual([1, .75, .5])
	// the new resolution is drawn in the same frame
	const { resizeTicks, drawTicks } = await page.evaluate(() => ({ resizeTicks: window.resizeTicks, drawTicks: [...window.drawTicks] }))
	expect(resizeTicks.length).toBeGreaterThanOrEqual(2)
	for (const tick of resizeTicks) expect(drawTicks, `frame ${tick}`).toContain(tick)
})

test("undoes a step down that doesn't make the frames faster, for the rest of the visit", async ({ page }) => {
	// a screen of 30 Hz is 30 ms at every resolution
	await fakeFrameTime(page, 30)
	await recordResolutions(page)
	await page.goto("/")
	await expect.poll(() => getResolutions(page)).toEqual([1, .75, 1])
	await drawsInFrames(page, 250)
	expect(await getResolutions(page)).toEqual([1, .75, 1])
	expect(await getResolution(page)).toBe(1)
})

for (const milliseconds of [10, 150]) {
	test(`keeps the resolution when frames take ${milliseconds} ms`, async ({ page }) => {
		await fakeFrameTime(page, milliseconds)
		await page.goto("/")
		await page.locator("html[data-shape]").waitFor()
		await drawsInFrames(page, 150)
		expect(await getResolution(page)).toBe(1)
	})
}

test("keeps the lowered resolution when the context is lost and restored", async ({ page }) => {
	await fakeFrameTime(page, GAINS)
	await recordResolutions(page)
	await page.goto("/")
	await expect.poll(() => getResolution(page)).toBe(.5)
	await loseContext(page)
	await restoreContext(page)
	await drawsInFrames(page, 150)
	expect(await getResolutions(page)).toEqual([1, .75, .5])
	expect(await getResolution(page)).toBe(.5)
})

// just below the top, in the middle, at Contact and at the very bottom
for (const place of ["below the top", "at Contact", "at the bottom"]) {
	test(`puts the page back exactly ${place} after the context was lost and restored`, async ({ page }) => {
		await page.goto("/")
		await page.locator("html[data-shape]").waitFor()
		if (place === "at Contact") await goTo(page, "contact")
		else await page.evaluate(place => {
			scrollTo({ top: place === "at the bottom" ? document.documentElement.scrollHeight : 300, behavior: "instant" })
		}, place)
		await page.waitForFunction(() => document.querySelector(".shape").dataset.resting === "true")
		const top = await page.evaluate(() => scrollY)
		await loseContext(page)
		await restoreContext(page)
		await page.waitForFunction(() => document.querySelector(".shape").dataset.resting === "true")
		expect(Math.abs(await page.evaluate(() => scrollY) - top)).toBeLessThan(1)
		// and a second time
		await loseContext(page)
		await restoreContext(page)
		expect(Math.abs(await page.evaluate(() => scrollY) - top)).toBeLessThan(1)
	})
}

test("starts at the place the page is at when the visitor scrolled while the shape was gone", async ({ page }) => {
	await page.addInitScript(() => {
		window.progresses = []
		new MutationObserver(records => {
			for (const { target } of records) window.progresses.push(Number(target.dataset.progress))
		}).observe(document, { subtree: true, attributes: true, attributeFilter: ["data-progress"] })
	})
	await page.goto("/")
	await page.locator("html[data-shape]").waitFor()
	await page.waitForFunction(() => document.querySelector(".shape").dataset.resting === "true")
	await loseContext(page)
	await page.evaluate(() => {
		const box = document.querySelector("#contact").getBoundingClientRect()
		scrollTo({ top: scrollY + box.top + box.height / 2 - innerHeight / 2, behavior: "instant" })
		window.progresses = []
	})
	await restoreContext(page)
	await page.waitForFunction(() => document.querySelector(".shape").dataset.resting === "true")
	// no form between the intro and Contact is played
	const progresses = await page.evaluate(() => window.progresses)
	expect(Math.min(...progresses)).toBeGreaterThan(6.5)
})
