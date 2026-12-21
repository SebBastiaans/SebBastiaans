import { test, expect } from "@playwright/test"
import sharp from "sharp"
import { collectErrors, goTo, jumpTo } from "./go-to.js"

// the two files of the real car, with the hash of the build in their names
const MODEL_FILE = /\/(car|cover)\.[\w-]+\.bin$/

// the requests for the car and the cover
const watchRequests = page => {
	const requests = []
	page.on("request", request => MODEL_FILE.test(new URL(request.url()).pathname) && requests.push(request.url()))
	return requests
}

const openPage = async (page, url = "/") => {
	await page.goto(url)
	await page.locator("html[data-shape]").waitFor()
}

const getModel = async page => Number(await page.locator(".shape").getAttribute("data-model"))
const waitForModel = (page, amount) => expect(page.locator(".shape")).toHaveAttribute("data-model", String(amount))

// A pixel of the burgundy paint: much more red than green and blue. Nothing else on the page has that color.
const isBurgundy = (red, green, blue) => red > 70 && red - green > 45 && red - blue > 30

// The pixels of the screen, and how many of them are burgundy
async function readScreen(page, clip) {
	const { data, info } = await sharp(await page.screenshot({ clip })).raw().toBuffer({ resolveWithObject: true })
	let burgundy = 0
	for (let index = 0; index < data.length; index += info.channels) if (isBurgundy(data[index], data[index + 1], data[index + 2])) burgundy++
	return { data, info, burgundy, share: burgundy / (info.width * info.height) }
}

const hideAllButShape = page => page.addStyleTag({ content: "body * { visibility: hidden !important } .shape { visibility: visible !important }" })

const loseContext = page => page.evaluate(() => new Promise(resolve => {
	const canvas = document.querySelector(".shape")
	canvas.addEventListener("webglcontextlost", () => resolve(), { once: true })
	window.contextLoser ??= canvas.getContext("webgl2").getExtension("WEBGL_lose_context")
	window.contextLoser.loseContext()
}))

// Keeps the place and the size of everything that is drawn as a car in every frame: the shape or the real car, whichever
// is drawn last. Also keeps the amount of the real car of that frame.
const watchCarPlace = page => page.addInitScript(() => {
	const { prototype } = WebGL2RenderingContext
	const names = new WeakMap()
	const { getUniformLocation, uniform1f, uniform3fv, drawElements } = prototype
	let uniforms = {}
	window.places = []
	prototype.getUniformLocation = function (program, name) {
		const location = getUniformLocation.call(this, program, name)
		names.set(location, name)
		return location
	}
	prototype.uniform1f = function (location, value) {
		uniforms[names.get(location)] = value
		return uniform1f.call(this, location, value)
	}
	prototype.uniform3fv = function (location, value) {
		uniforms[names.get(location)] = [...value]
		return uniform3fv.call(this, location, value)
	}
	let last = null
	prototype.drawElements = function (...parameters) {
		if ("uScale" in uniforms && "uOffset" in uniforms) last = { offset: uniforms.uOffset, scale: uniforms.uScale }
		return drawElements.apply(this, parameters)
	}
	const record = () => {
		const canvas = document.querySelector(".shape")
		if (last && canvas?.dataset.model !== undefined) window.places.push({ ...last, model: Number(canvas.dataset.model) })
		last = null
		requestAnimationFrame(record)
	}
	requestAnimationFrame(record)
})

test("asks for the car and the cover once, from the moment the visitor reaches Music", async ({ page }) => {
	const requests = watchRequests(page)
	await openPage(page)
	for (const name of ["intro", "about", "work", "stack"]) {
		await goTo(page, name)
		expect(requests, `at ${name}`).toEqual([])
	}
	await goTo(page, "music")
	await expect.poll(() => requests.length).toBe(2)
	for (const name of ["clothing", "cars", "stack", "cars"]) await goTo(page, name)
	await waitForModel(page, 1)
	expect(requests).toHaveLength(2)
})

test("asks for them at once when the page opens further down", async ({ page }) => {
	const requests = watchRequests(page)
	await openPage(page, "/#cars")
	await expect.poll(() => requests.length).toBe(2)
	await waitForModel(page, 1)
})

test("at Cars the real car is there, in its burgundy", async ({ page }) => {
	const errors = collectErrors(page)
	await openPage(page)
	await goTo(page, "cars")
	await waitForModel(page, 1)
	const { share } = await readScreen(page)
	expect(share).toBeGreaterThan(.02)
	expect(errors).toEqual([])
})

for (const [name, handle] of [
	["a request that fails", route => route.abort()],
	["a broken file", route => route.fulfill({ status: 200, contentType: "application/octet-stream", body: Buffer.from("not a car") })]
]) test(`keeps the car of the formula after ${name}, without page errors`, async ({ page }) => {
	const pageErrors = []
	page.on("pageerror", error => pageErrors.push(error.message))
	const requests = watchRequests(page)
	await page.route(MODEL_FILE, handle)
	await openPage(page)
	await goTo(page, "cars")
	await expect.poll(() => requests.length).toBe(2)
	// a bit longer than the real car takes to arrive and come in
	await page.waitForTimeout(1500)
	expect(await getModel(page)).toBe(0)
	const { share } = await readScreen(page)
	expect(share).toBe(0)
	// the car of the formula is there
	await hideAllButShape(page)
	const { data } = await readScreen(page)
	expect(data.reduce((darkest, value) => Math.min(darkest, value), 255)).toBeLessThan(80)
	expect(pageErrors).toEqual([])
})

test("comes in without a jump in place or size when it arrives after the visitor reached Cars", async ({ page }) => {
	await watchCarPlace(page)
	let release
	const isReleased = new Promise(resolve => release = resolve)
	await page.route(MODEL_FILE, async route => {
		await isReleased
		await route.continue()
	})
	await openPage(page)
	await goTo(page, "cars")
	expect(await getModel(page)).toBe(0)
	await page.evaluate(() => window.places = [])
	release()
	await waitForModel(page, 1)
	const places = await page.evaluate(() => window.places)
	// it takes a while, not one frame
	expect(places.filter(({ model }) => model > 0 && model < 1).length).toBeGreaterThan(5)
	for (let index = 1; index < places.length; index++) {
		const [before, after] = [places[index - 1], places[index]]
		expect(Math.abs(after.scale - before.scale) / before.scale).toBeLessThan(.02)
		for (const axis of [0, 1, 2]) expect(Math.abs(after.offset[axis] - before.offset[axis]) / before.scale).toBeLessThan(.02)
	}
})

test("comes back after a lost context without asking for it again", async ({ page }) => {
	const errors = collectErrors(page)
	const requests = watchRequests(page)
	await openPage(page)
	await goTo(page, "cars")
	await waitForModel(page, 1)
	for (let round = 0; round < 2; round++) {
		await loseContext(page)
		await expect(page.locator(".shape")).toBeHidden()
		await page.evaluate(() => window.contextLoser.restoreContext())
		await waitForModel(page, 1)
		expect((await readScreen(page)).share).toBeGreaterThan(.02)
	}
	expect(requests).toHaveLength(2)
	expect(errors).toEqual([])
})

test("is there at once with reduced motion", async ({ page }) => {
	await page.emulateMedia({ reducedMotion: "reduce" })
	await page.addInitScript(() => {
		window.models = new Set()
		new MutationObserver(() => {
			const { model } = document.querySelector(".shape").dataset
			if (model !== undefined) window.models.add(model)
		}).observe(document, { subtree: true, attributeFilter: ["data-model"] })
	})
	await openPage(page)
	await jumpTo(page, "cars")
	await waitForModel(page, 1)
	expect((await page.evaluate(() => [...window.models])).sort()).toEqual(["0", "1"])
})

for (const [width, height] of [[1440, 900], [1280, 600], [820, 1180], [390, 844]]) {
	test(`stays within the screen and touches no text at ${width} × ${height}`, async ({ page }, testInfo) => {
		test.skip(testInfo.project.name !== "wide", "sets its own sizes")
		await page.setViewportSize({ width, height })
		await openPage(page)
		await goTo(page, "cars")
		await waitForModel(page, 1)
		const boxes = await page.locator("#cars :is(h2, p)").evaluateAll(items => items.flatMap(item => {
			const range = document.createRange()
			range.selectNodeContents(item)
			return [...range.getClientRects()].map(({ left, top, width, height }) => ({ x: left, y: top, width, height }))
		}))
		expect(boxes.length).toBeGreaterThan(2)
		await hideAllButShape(page)
		const background = await page.evaluate(() => getComputedStyle(document.body).backgroundColor.match(/\d+/g).map(Number))
		// the most that a pixel in this part of the screen differs from the page
		const getDifference = async clip => {
			const { data, info } = await readScreen(page, clip)
			let most = 0
			for (let index = 0; index < data.length; index += info.channels) {
				for (const channel of [0, 1, 2]) most = Math.max(most, Math.abs(data[index + channel] - background[channel]))
			}
			return most
		}
		for (const clip of boxes) expect(await getDifference(clip), `over ${JSON.stringify(clip)}`).toBeLessThan(3)
		// the edges of the screen: the soft end of the shadow may differ a little from the page
		const edges = [{ x: 0, y: 0, width, height: 1 }, { x: 0, y: height - 1, width, height: 1 }, { x: 0, y: 0, width: 1, height }, { x: width - 1, y: 0, width: 1, height }]
		for (const clip of edges) expect(await getDifference(clip), `at ${JSON.stringify(clip)}`).toBeLessThan(20)
	})
}
