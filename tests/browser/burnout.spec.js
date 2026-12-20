import { test, expect } from "@playwright/test"
import sharp from "sharp"
import { collectErrors, goTo, goToAmount, jumpTo } from "./go-to.js"

const CONTACT = 7

// Keeps the uniforms of the last shadow and the last shape, and counts everything that is drawn. The shadow lies flat on
// the ground and turns with the car, so its numbers say where the wheels are, apart from the code of the marks.
const watchDrawing = page => page.addInitScript(() => {
	const { prototype } = WebGL2RenderingContext
	const names = new WeakMap()
	let uniforms = {}
	window.draws = 0
	const wrap = (method, before) => {
		const original = prototype[method]
		prototype[method] = function (...parameters) {
			before(...parameters)
			return original.apply(this, parameters)
		}
	}
	const { getUniformLocation } = prototype
	prototype.getUniformLocation = function (program, name) {
		const location = getUniformLocation.call(this, program, name)
		names.set(location, name)
		return location
	}
	wrap("useProgram", () => uniforms = {})
	for (const method of ["uniform1f", "uniform3fv"]) wrap(method, (location, value) => uniforms[names.get(location)] = value)
	for (const method of ["uniformMatrix3fv", "uniformMatrix4fv"]) wrap(method, (location, _, value) => uniforms[names.get(location)] = [...value])
	for (const method of ["drawElements", "drawArrays", "drawElementsInstanced", "drawArraysInstanced"]) wrap(method, () => {
		window.draws++
		if ("uFloor" in uniforms) window.shadow = uniforms
		if ("uSweep" in uniforms) window.shape = uniforms
	})

	// the back wheels on the screen in pixels: at 19% of the length of the car, .6 from its middle line
	window.getWheels = () => [-.6, .6].map(side => {
		const { uCenter, uRotation, uProjection, uFloor } = window.shadow
		const { uScale } = window.shape
		const local = [(.19 - .5) * 3.9 * uScale, uFloor, side * uScale]
		const place = [...uCenter.map((value, row) => value + local.reduce((sum, part, column) => sum + uRotation[column * 3 + row] * part, 0)), 1]
		const [x, y, , w] = [0, 1, 2, 3].map(row => place.reduce((sum, part, column) => sum + uProjection[column * 4 + row] * part, 0))
		const { clientWidth, clientHeight } = document.querySelector(".shape")
		return { x: (1 + x / w) / 2 * clientWidth, y: (1 - y / w) / 2 * clientHeight }
	})
	// the start and the end of both marks on the screen in pixels
	window.getMarks = () => [...document.querySelectorAll(".tyre-marks path")].map(path => {
		const { left, top } = path.ownerSVGElement.getBoundingClientRect()
		const toPlace = point => {
			const { x, y } = point.matrixTransform(path.getCTM())
			return { x: x + left, y: y + top }
		}
		return { start: toPlace(path.getPointAtLength(0)), end: toPlace(path.getPointAtLength(path.getTotalLength())) }
	})
	// how far the ends of the marks are from the wheels in pixels
	window.getGap = () => {
		const wheels = window.getWheels()
		return Math.max(...window.getMarks().map(({ end }, index) => Math.hypot(end.x - wheels[index].x, end.y - wheels[index].y)))
	}
})

const openPage = async page => {
	await watchDrawing(page)
	await page.goto("/")
	await page.locator("html[data-shape]").waitFor()
}

const getPaths = page => page.locator(".tyre-marks path").evaluateAll(paths => paths.map(path => path.getAttribute("d")))
const expectNoMarks = async page => expect(await getPaths(page)).toEqual([null, null])
const waitForAmount = (page, amount) => expect(page.locator(".shape")).toHaveAttribute("data-burnout", String(amount))
const drawsInSecond = page => page.evaluate(async () => {
	const before = window.draws
	await new Promise(resolve => setTimeout(resolve, 1000))
	return window.draws - before
})

const hideText = page => page.addStyleTag({ content: "header, main { visibility: hidden }" })

// is there nothing but the page in this part of the screen?
const isEmpty = async (page, clip) => {
	const { channels } = await sharp(await page.screenshot({ clip })).stats()
	return Math.max(...channels.map(({ stdev }) => stdev)) === 0
}

const getScreen = page => ({ x: 0, y: 0, ...page.viewportSize() })

// the lines of the text of Cars on the screen
const getTextBoxes = page => page.locator("#cars :is(h2, p)").evaluateAll(items => items.flatMap(item => {
	const range = document.createRange()
	range.selectNodeContents(item)
	return [...range.getClientRects()].map(({ left, top, width, height }) => ({ x: left, y: top, width, height }))
}))

const expectCompleteMarks = async page => {
	const marks = await page.evaluate(() => window.getMarks())
	expect(marks).toHaveLength(2)
	for (const { start, end } of marks) {
		expect(start.x).toBeGreaterThan(0)
		expect(start.x).toBeLessThan(page.viewportSize().width / 2)
		expect(end.x).toBeGreaterThanOrEqual(page.viewportSize().width)
	}
}

test("leaves marks under the back wheels, also after resizing", async ({ page }) => {
	await openPage(page)
	for (const amount of [.2, .6]) {
		await goToAmount(page, amount)
		expect(await page.evaluate(() => window.getGap()), `at ${amount}`).toBeLessThan(4)
	}
	const { width, height } = page.viewportSize()
	for (const size of [{ width: height, height: width }, { width, height: height - 60 }]) {
		await page.setViewportSize(size)
		await goToAmount(page, .6)
		expect(await page.evaluate(() => window.getGap()), JSON.stringify(size)).toBeLessThan(4)
	}
})

test("the wheels stay on their marks while the page scrolls fast", async ({ page }) => {
	await openPage(page)
	await goToAmount(page, .5)
	// past the hold at once: the section leaves while the car is still on its way
	const gaps = await page.evaluate(async () => {
		scrollBy({ top: innerHeight * .9, behavior: "instant" })
		const gaps = []
		for (let frame = 0; frame < 200; frame++) {
			await new Promise(resolve => requestAnimationFrame(resolve))
			// from .85 the car is gone
			if (document.querySelector(".shape").dataset.burnout >= .84) break
			gaps.push(window.getGap())
		}
		return gaps
	})
	expect(gaps.length).toBeGreaterThan(2)
	// the first callback can run before the first drawing after the scroll
	expect(Math.max(...gaps.slice(1))).toBeLessThan(4)
})

test("the marks reach the edge of the screen and scroll along with the page", async ({ page }) => {
	await openPage(page)
	await goToAmount(page, 1)
	await expectCompleteMarks(page)
	const measure = () => page.evaluate(() => [window.getMarks()[0].start.y, document.querySelector("#cars h2").getBoundingClientRect().top])
	const before = await measure()
	const paths = await getPaths(page)
	await page.evaluate(() => scrollBy({ top: 200, behavior: "instant" }))
	await page.waitForTimeout(300)
	const after = await measure()
	after.forEach((value, index) => expect(Math.abs(before[index] - value - 200)).toBeLessThan(1))
	expect(await getPaths(page)).toEqual(paths)
})

for (const [width, height] of [[1440, 900], [1920, 1080], [1280, 600], [844, 390], [820, 1180], [390, 844]]) {
	test(`the car, the smoke and the marks touch no text at ${width} × ${height}`, async ({ page }, testInfo) => {
		test.skip(testInfo.project.name !== "wide", "sets its own sizes")
		await page.setViewportSize({ width, height })
		await openPage(page)
		await goTo(page, "cars")
		const boxes = await getTextBoxes(page)
		expect(boxes.length).toBeGreaterThan(2)
		// the marks stay visible
		await page.addStyleTag({ content: "header, main > * { visibility: hidden } .tyre-marks { visibility: visible !important }" })
		for (const amount of [0, .1, .2, .3, .4, .5, .6, .7, .85, .95, 1]) {
			await goToAmount(page, amount)
			for (const clip of boxes) expect(await isEmpty(page, clip), `at ${amount}`).toBe(true)
		}
	})
}

test("holds the section during the burnout and lets it go after that", async ({ page }) => {
	await openPage(page)
	const getTop = () => page.locator("#cars h2").evaluate(item => item.getBoundingClientRect().top)
	await goTo(page, "cars")
	const top = await getTop()
	const { height } = page.viewportSize()
	for (const part of [.2, .5, .79]) {
		await page.evaluate(top => scrollTo({ top, behavior: "instant" }), await page.locator("#cars").evaluate((item, part) => scrollY + item.getBoundingClientRect().top + innerHeight * part, part))
		expect(Math.abs(await getTop() - top)).toBeLessThan(1)
	}
	await page.evaluate(() => scrollBy({ top: innerHeight * .21, behavior: "instant" }))
	expect(Math.abs(top - await getTop() - height * .2)).toBeLessThan(2)
})

test("lands at the start of the hold with a link to Cars, from above, halfway and below", async ({ page }) => {
	await openPage(page)
	const follow = () => page.evaluate(() => {
		document.querySelector("#to-cars")?.remove()
		document.body.insertAdjacentHTML("beforeend", "<a id='to-cars' href='#cars'></a>")
		document.querySelector("#to-cars").click()
	})
	for (const go of [() => goTo(page, "music"), () => goToAmount(page, .5), () => goTo(page, "contact")]) {
		await go()
		await follow()
		await waitForAmount(page, 0)
		expect(await page.locator("#cars").evaluate(item => Math.abs(item.getBoundingClientRect().top))).toBeLessThan(1)
		await expectNoMarks(page)
	}
	await page.goto("/?again#cars")
	await waitForAmount(page, 0)
	expect(await page.locator("#cars").evaluate(item => Math.abs(item.getBoundingClientRect().top))).toBeLessThan(2)
})

test("takes the marks away when scrolling back", async ({ page }) => {
	await openPage(page)
	await goTo(page, "cars")
	const [before] = await page.evaluate(() => window.getWheels())
	await goToAmount(page, .7)
	expect((await getPaths(page)).every(Boolean)).toBe(true)
	await goTo(page, "cars")
	await waitForAmount(page, 0)
	await expectNoMarks(page)
	const [after] = await page.evaluate(() => window.getWheels())
	expect(Math.hypot(after.x - before.x, after.y - before.y)).toBeLessThan(1)
})

test("keeps smoking when the visitor stops halfway", async ({ page }) => {
	await openPage(page)
	await goToAmount(page, .4)
	const first = await page.screenshot()
	await page.waitForTimeout(1000)
	expect((await page.screenshot()).equals(first)).toBe(false)
	expect(Math.abs(await page.locator(".shape").getAttribute("data-burnout") - .4)).toBeLessThan(.005)
})

test("has only two states with reduced motion, without a hold", async ({ page }) => {
	await page.emulateMedia({ reducedMotion: "reduce" })
	await openPage(page)
	await jumpTo(page, "cars")
	await waitForAmount(page, 0)
	await expectNoMarks(page)
	expect(await page.locator("#cars").evaluate(item => item.offsetHeight - item.querySelector(".pinned").offsetHeight)).toBe(0)
	const first = await page.screenshot()
	await page.waitForTimeout(1000)
	expect((await page.screenshot()).equals(first)).toBe(true)
	// still at Cars: the car leaves the screen together with its text
	const measure = () => page.evaluate(() => [window.getWheels()[0].y, document.querySelector("#cars h2").getBoundingClientRect().top])
	const before = await measure()
	await page.evaluate(() => scrollBy({ top: 150, behavior: "instant" }))
	await page.waitForTimeout(200)
	const after = await measure()
	after.forEach((value, index) => expect(Math.abs(before[index] - value - 150)).toBeLessThan(1))
	await jumpTo(page, "contact")
	await waitForAmount(page, 1)
	await expectCompleteMarks(page)
	expect(await drawsInSecond(page)).toBe(0)
	await hideText(page)
	expect(await isEmpty(page, getScreen(page))).toBe(true)
})

for (const from of ["cars", "intro"]) {
	test(`draws nothing at Contact, coming from ${from}`, async ({ page }) => {
		await openPage(page)
		await goTo(page, from)
		await goTo(page, "contact")
		await waitForAmount(page, 1)
		await expectCompleteMarks(page)
		expect(await drawsInSecond(page)).toBe(0)
		await hideText(page)
		expect(await isEmpty(page, getScreen(page))).toBe(true)
		// a new size clears the canvas and moves the marks
		const { width, height } = page.viewportSize()
		await page.setViewportSize({ width: width - 40, height })
		await goTo(page, "contact")
		await expectCompleteMarks(page)
		expect(await drawsInSecond(page)).toBe(0)
	})
}

test("has the complete marks after a reload at Contact, and none after one at Cars", async ({ page }) => {
	await openPage(page)
	await goTo(page, "contact")
	await page.reload()
	await waitForAmount(page, 1)
	await expectCompleteMarks(page)
	await goTo(page, "cars")
	await page.reload()
	await waitForAmount(page, 0)
	await expectNoMarks(page)
})

test("continues where it was after a reload halfway the hold", async ({ page }) => {
	await openPage(page)
	await goToAmount(page, .6)
	const top = await page.evaluate(() => scrollY)
	await page.reload()
	await page.waitForFunction(() => Math.abs(document.querySelector(".shape").dataset.burnout - .6) < .005)
	expect(Math.abs(await page.evaluate(() => scrollY) - top)).toBeLessThan(2)
	expect(await page.evaluate(() => window.getGap())).toBeLessThan(4)
})

test("brings the car back after a jump from Contact to Cars", async ({ page }) => {
	await openPage(page)
	await goTo(page, "cars")
	const before = await page.evaluate(() => window.getWheels())
	await goTo(page, "contact")
	await waitForAmount(page, 1)
	await goTo(page, "cars")
	await waitForAmount(page, 0)
	await expectNoMarks(page)
	const after = await page.evaluate(() => window.getWheels())
	after.forEach(({ x, y }, index) => expect(Math.hypot(x - before[index].x, y - before[index].y)).toBeLessThan(1))
	expect(await drawsInSecond(page)).toBeGreaterThan(10)
})

test("never scrolls sideways", async ({ page }) => {
	await openPage(page)
	for (const amount of [.3, .6, .8, 1]) {
		await goToAmount(page, amount)
		expect(await page.evaluate(() => {
			scrollBy({ left: 50, behavior: "instant" })
			return [scrollX, document.documentElement.scrollWidth - innerWidth]
		})).toEqual([0, 0])
	}
})

test("recovers from a lost context halfway", async ({ page }) => {
	const errors = collectErrors(page)
	await openPage(page)
	await goToAmount(page, .6)
	const top = await page.evaluate(() => scrollY)
	for (let round = 0; round < 2; round++) {
		await page.evaluate(() => new Promise(resolve => {
			const canvas = document.querySelector(".shape")
			canvas.addEventListener("webglcontextlost", () => resolve(), { once: true })
			window.contextLoser ??= canvas.getContext("webgl2").getExtension("WEBGL_lose_context")
			window.contextLoser.loseContext()
		}))
		await expect(page.locator(".shape")).toBeHidden()
		await expect(page.locator(".tyre-marks")).toBeHidden()
		await expectNoMarks(page)
		await expect(page.locator(".shape")).not.toHaveAttribute("data-burnout")
		// the hold is gone and Cars is still what the visitor sees
		await expect(page.locator("#cars h2")).toBeInViewport({ ratio: 1 })
		await page.evaluate(() => window.contextLoser.restoreContext())
		await page.waitForFunction(() => Math.abs(document.querySelector(".shape").dataset.burnout - .6) < .005)
		expect(Math.abs(await page.evaluate(() => scrollY) - top)).toBeLessThan(2)
		expect(await page.evaluate(() => window.getGap())).toBeLessThan(4)
	}
	expect(errors).toEqual([])
})

test("starts at the right moment when the visitor scrolled to Contact while the context was lost", async ({ page }) => {
	await openPage(page)
	await goToAmount(page, .6)
	await page.evaluate(() => new Promise(resolve => {
		const canvas = document.querySelector(".shape")
		canvas.addEventListener("webglcontextlost", () => resolve(), { once: true })
		window.contextLoser = canvas.getContext("webgl2").getExtension("WEBGL_lose_context")
		window.contextLoser.loseContext()
	}))
	await expect(page.locator(".shape")).toBeHidden()
	await page.evaluate(() => scrollTo({ top: document.documentElement.scrollHeight, behavior: "instant" }))
	await page.evaluate(() => window.contextLoser.restoreContext())
	await waitForAmount(page, 1)
	await expect(page.locator("#contact h2")).toBeInViewport()
	expect(Number(await page.locator(".shape").getAttribute("data-progress"))).toBeGreaterThan(CONTACT - .5)
})

test("has no marks without WebGL2", async ({ page }) => {
	await page.addInitScript(() => HTMLCanvasElement.prototype.getContext = () => null)
	await page.goto("/")
	await expect(page.locator("#cars h2")).toBeVisible()
	await expect(page.locator(".tyre-marks")).toHaveCount(1)
	await expect(page.locator(".tyre-marks")).toBeHidden()
})

test.describe("without JavaScript", () => {
	test.use({ javaScriptEnabled: false })
	test("has no marks", async ({ page }) => {
		await page.goto("/")
		await expect(page.locator("#cars h2")).toBeVisible()
		await expect(page.locator(".tyre-marks")).toHaveCount(1)
		await expect(page.locator(".tyre-marks")).toBeHidden()
	})
})
