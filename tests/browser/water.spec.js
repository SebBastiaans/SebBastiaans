import { test, expect } from "@playwright/test"
import sharp from "sharp"
import { findHitPart } from "../../src/shape/fall.js"
import { REST } from "../../src/shape/scroll.js"
import { getTextBoxes, goTo, goToProgress, goToProgressWithoutMotion, jumpTo } from "./go-to.js"

const WORK = 2

// The canvas keeps what it drew, and the clock of the shape stands still: the same moment of the way always gives the
// same picture. Also the music, which moves the wave by itself.
const stopClock = page => page.addInitScript(() => {
	const { getContext } = HTMLCanvasElement.prototype
	HTMLCanvasElement.prototype.getContext = function(type, options) {
		return getContext.call(this, type, { ...options, preserveDrawingBuffer: true })
	}
	const { prototype } = WebGL2RenderingContext
	const still = new Set()
	const { getUniformLocation, uniform1f, uniform3fv } = prototype
	prototype.getUniformLocation = function(program, name) {
		const location = getUniformLocation.call(this, program, name)
		if (["uTime", "uSweep", "uBands"].includes(name)) still.add(location)
		return location
	}
	prototype.uniform1f = function(location, value) {
		uniform1f.call(this, location, still.has(location) ? 0 : value)
	}
	prototype.uniform3fv = function(location, value) {
		uniform3fv.call(this, location, still.has(location) ? [0, 0, 0] : value)
	}
})

const open = async page => {
	await page.goto("/")
	await page.locator("html[data-shape]").waitFor()
	await page.evaluate(() => document.fonts.ready)
}

// The progress at which the water is this far, from 0 to 1. The way starts after the rest at Work, the water hits when the
// line of Tech stack is at the same place on the screen as in the page, see fall.js.
const findProgress = async (page, amount) => {
	const { distance, visibleHeight } = await page.evaluate(() => {
		const center = element => {
			const { top, height } = element.getBoundingClientRect()
			return scrollY + top + height / 2
		}
		return {
			distance: center(document.querySelector("[data-stop='stack']")) - center(document.querySelector("[data-stop='work']")),
			visibleHeight: innerHeight
		}
	})
	const hit = findHitPart(distance, visibleHeight)
	const part = amount < .5 ? amount / .5 * hit : hit + (amount - .5) / .5 * (1 - hit)
	return WORK + REST + part * (1 - REST)
}

// The shape rests a little before or after its goal, depending on the way it came. In the splash that is a lot of the
// fall, so this waits until it doesn't move anymore.
const goToAmount = async (page, amount) => {
	await goToProgress(page, Math.round(await findProgress(page, amount) * 1e4) / 1e4)
	await page.waitForFunction(() => {
		const progress = Number(document.querySelector(".shape").dataset.progress)
		const isStill = Math.abs(progress - window.lastProgress) < 1e-6
		window.lastProgress = progress
		return isStill
	}, null, { polling: 100 })
	expect(Math.abs(await page.locator(".shape").getAttribute("data-fall") - amount)).toBeLessThan(.005)
}

// the box of everything the shape drew, in pixels of the page
const getDrawnBox = page => page.evaluate(() => {
	const canvas = document.querySelector(".shape")
	const copy = document.createElement("canvas")
	const width = copy.width = canvas.clientWidth
	const height = copy.height = canvas.clientHeight
	const context = copy.getContext("2d")
	context.drawImage(canvas, 0, 0, width, height)
	const { data } = context.getImageData(0, 0, width, height)
	let [left, top, right, bottom] = [width, height, -1, -1]
	for (let index = 0; index < width * height; index++) {
		if (data[index * 4 + 3] < 128) continue
		const x = index % width, y = Math.floor(index / width)
		left = Math.min(left, x)
		right = Math.max(right, x + 1)
		top = Math.min(top, y)
		bottom = Math.max(bottom, y + 1)
	}
	return right < 0 ? null : { left, top, right, bottom, width: right - left }
})

// the picture of the shape alone, without the page
const shootShape = async page => {
	await page.addStyleTag({ content: "header, main, .scroll-line { opacity: 0 }" })
	return sharp(await page.screenshot()).raw().toBuffer()
}

const countDifferent = (a, b) => {
	let count = 0
	for (let index = 0; index < a.length; index += 3) {
		if (Math.abs(a[index] - b[index]) + Math.abs(a[index + 1] - b[index + 1]) + Math.abs(a[index + 2] - b[index + 2]) > 30) count++
	}
	return count
}

const tablet = { width: 820, height: 1180 }
for (const size of [null, tablet]) {
	test(`the water touches no text between Work and Tech stack${size ? " on a tablet" : ""}`, async ({ page }) => {
		test.skip(size && page.viewportSize().width < 800, "sets its own size")
		test.slow()
		if (size) await page.setViewportSize(size)
		await open(page)
		// not visibility: that is how the page itself hides text
		await page.addStyleTag({ content: "header, main { opacity: 0 }" })
		let checked = 0
		for (let step = 0; step <= 20; step++) {
			const amount = step / 20
			await goToAmount(page, amount)
			for (const { name, ...clip } of await getTextBoxes(page)) {
				checked++
				// text with a shape behind it has more than one color when the text itself is invisible
				const { channels } = await sharp(await page.screenshot({ clip })).stats()
				expect.soft(Math.max(...channels.map(({ stdev }) => stdev)), `water behind "${name}" at ${amount}`).toBe(0)
			}
		}
		expect(checked).toBeGreaterThan(50)
	})
}

test("the blob hits the line of Tech stack in its own shape, and splashes wide at once", async ({ page }) => {
	await stopClock(page)
	await open(page)
	await goToAmount(page, .5)
	const blob = await getDrawnBox(page)
	const line = await page.locator("[data-stop='stack']").boundingBox()
	expect(Math.abs(blob.bottom - (line.y + line.height / 2))).toBeLessThanOrEqual(6)
	// next to the heading
	const heading = await page.locator("#stack h2").boundingBox()
	expect(blob.left).toBeGreaterThan(heading.x + heading.width)
	await goToAmount(page, .6)
	const puddle = await getDrawnBox(page)
	expect(puddle.width).toBeGreaterThanOrEqual(2 * blob.width)
	// and it ends as the line
	await goTo(page, "stack")
	const end = await getDrawnBox(page)
	expect(Math.abs(end.left - line.x)).toBeLessThanOrEqual(2)
	expect(Math.abs(end.right - line.x - line.width)).toBeLessThanOrEqual(2)
	expect(end.bottom - end.top).toBeLessThanOrEqual(8)
})

test("scrolling back gives the same picture at the same place", async ({ page }) => {
	await stopClock(page)
	await open(page)
	for (const amount of [.2, .45, .6, .75]) {
		await goTo(page, "work")
		await goToAmount(page, amount)
		const down = await shootShape(page)
		await goTo(page, "stack")
		await goToAmount(page, amount)
		const back = await shootShape(page)
		expect(countDifferent(down, back), `at ${amount}`).toBeLessThan(down.length / 3 * .002)
	}
})

for (const { name, stop } of [{ name: "a jump over the splash", stop: "music" }, { name: "stopping halfway a jump", stop: null }]) {
	test(`after ${name} no water stays behind`, async ({ page }) => {
		await stopClock(page)
		await open(page)
		await goTo(page, "music")
		const music = await shootShape(page)
		await goTo(page, "work")
		const work = await shootShape(page)
		await jumpTo(page, "music")
		if (stop) {
			await goTo(page, stop)
			expect(countDifferent(await shootShape(page), music)).toBeLessThan(music.length / 3 * .002)
		} else {
			// on its way, somewhere in the splash
			await page.waitForFunction(() => document.querySelector(".shape").dataset.fall > .55)
		}
		await goTo(page, "work")
		expect(countDifferent(await shootShape(page), work)).toBeLessThan(work.length / 3 * .002)
	})
}

test("with reduced motion there is only the blob or the line", async ({ page }) => {
	await page.emulateMedia({ reducedMotion: "reduce" })
	await open(page)
	for (let progress = 2; progress <= 3; progress += .05) {
		await goToProgressWithoutMotion(page, Math.round(progress * 100) / 100)
		expect(["0", "1"]).toContain(await page.locator(".shape").getAttribute("data-fall"))
	}
})

// the water and the line of Tech stack are as neutral as the blob at Work: nothing in them is green like the accent
for (const scheme of ["light", "dark"]) {
	test(`the line at Tech stack is not in the accent color in ${scheme} mode`, async ({ page }) => {
		await page.emulateMedia({ colorScheme: scheme, reducedMotion: "reduce" })
		await open(page)
		await goTo(page, "stack")
		await page.addStyleTag({ content: "header, main { visibility: hidden }" })
		const { data, info } = await sharp(await page.screenshot()).removeAlpha().raw().toBuffer({ resolveWithObject: true })
		let [drawn, green] = [0, 0]
		for (let index = 0; index < data.length; index += info.channels) {
			const [red, greenValue, blue] = [data[index], data[index + 1], data[index + 2]]
			// the accent is clearly greener than red (+42 and +51); the neutral colors are within a few steps
			if (greenValue - red >= 20 && greenValue - blue >= 5) green++
			if (Math.abs(red - (scheme === "light" ? 0xf0 : 0x15)) > 8) drawn++
		}
		expect(drawn).toBeGreaterThan(30)
		expect(green).toBe(0)
	})
}
