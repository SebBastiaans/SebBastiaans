import { test, expect } from "@playwright/test"
import sharp from "sharp"
import { collectErrors, goTo, goToAmount, goToProgress, jumpTo } from "./go-to.js"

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

// Keeps what is drawn in every frame, right after it is drawn: the shape, the real car, the shadow and the smoke, each
// with its uniforms, and the state of the canvas. hideShadow: the shadow and the smoke aren't drawn, so the pixels on the
// screen are only the cars.
const watchFrames = (page, { hideShadow = false } = {}) => page.addInitScript(hideShadow => {
	const { prototype } = WebGL2RenderingContext
	const names = new WeakMap()
	let uniforms = {}
	let draws = []
	window.frames = []
	const wrap = (method, before) => {
		const original = prototype[method]
		prototype[method] = function (...parameters) {
			if (before(...parameters) === false) return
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
	for (const method of ["uniform1i", "uniform1f", "uniform2fv", "uniform3fv"]) {
		wrap(method, (location, value) => uniforms[names.get(location)] = typeof value === "number" ? value : [...value])
	}
	const getKind = () => "uSpin" in uniforms ? "car" : "uCut" in uniforms ? "shape" : "uFloor" in uniforms ? "shadow" : "smoke"
	for (const method of ["drawElements", "drawElementsInstanced"]) wrap(method, () => {
		const kind = getKind()
		draws.push({ kind, ...uniforms })
		return !(hideShadow && (kind === "shadow" || kind === "smoke"))
	})
	// after all callbacks of a frame, so after the drawing
	const channel = new MessageChannel()
	const next = () => requestAnimationFrame(() => channel.port2.postMessage(null))
	channel.port1.onmessage = () => {
		const { model, burnout, car } = document.querySelector(".shape")?.dataset ?? {}
		if (draws.length) window.frames.push({ model: Number(model), burnout: Number(burnout), car, draws })
		draws = []
		next()
	}
	next()
}, hideShadow)

const takeFrames = page => page.evaluate(() => window.frames.splice(0))

// the box around everything on the screen that isn't the page, in pixels
async function findBox(page) {
	const { data, info } = await sharp(await page.screenshot()).raw().toBuffer({ resolveWithObject: true })
	const [red, green, blue] = [data[0], data[1], data[2]]
	const box = { left: Infinity, right: -Infinity, top: Infinity, bottom: -Infinity }
	for (let y = 0; y < info.height; y++) for (let x = 0; x < info.width; x++) {
		const index = (y * info.width + x) * info.channels
		if (Math.max(Math.abs(data[index] - red), Math.abs(data[index + 1] - green), Math.abs(data[index + 2] - blue)) < 12) continue
		Object.assign(box, { left: Math.min(box.left, x), right: Math.max(box.right, x), top: Math.min(box.top, y), bottom: Math.max(box.bottom, y) })
	}
	return box
}

// Opens the page and waits until the real car is there, without seeing it: it loads at Music.
async function openWithModel(page) {
	await openPage(page)
	await goTo(page, "music")
	await expect(page.locator(".shape")).toHaveAttribute("data-car", "real")
}

// The forms a draw of the shape shows: one form when the change between them is done. The progress comes smoothly to
// its place, so the change can stay a thousandth from its end.
const getForms = ({ uFrom, uTo, uMix }) => uMix > .999 ? [uTo] : uMix < .001 ? [uFrom] : [uFrom, uTo]

// the numbers of the forms, in the order of forms.js
const CLOTH = 6
const COVER = 8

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
	await watchFrames(page, { hideShadow: true })
	let release
	const isReleased = new Promise(resolve => release = resolve)
	await page.route(MODEL_FILE, async route => {
		await isReleased
		await route.continue()
	})
	await openPage(page)
	await goTo(page, "cars")
	expect(await getModel(page)).toBe(0)
	await hideAllButShape(page)
	const before = await findBox(page)
	await takeFrames(page)
	release()
	await waitForModel(page, 1)
	const after = await findBox(page)
	// Both cars are 3.9 long, with the nose in the same place: the nose stays where it was. The real car is wider
	// (.863 against .78 to the side), which shows at the back in this view, and stands on its own tyres, .16 lower:
	// its box grows a little to the left and down, and never moves away.
	const width = before.right - before.left
	const height = before.bottom - before.top
	expect(Math.abs(after.right - before.right) / width).toBeLessThan(.02)
	expect(before.left - after.left).toBeGreaterThanOrEqual(0)
	expect((before.left - after.left) / width).toBeLessThan(.08)
	for (const side of ["top", "bottom"]) expect(Math.abs(after[side] - before[side]) / height).toBeLessThan(.25)
	// every frame both are in the same place and of the same size, and it takes a while, not one frame
	const places = (await takeFrames(page)).flatMap(({ model, draws }) => draws
		.filter(({ kind }) => kind === "car" || kind === "shape").map(({ uOffset, uScale }) => ({ model, offset: uOffset, scale: uScale })))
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
		const boxes = await page.locator("#cars :is(h3, p)").evaluateAll(items => items.flatMap(item => {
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

test("the cover lies over the car without holes that show the page inside its outline", async ({ page }) => {
	await watchFrames(page, { hideShadow: true })
	await openWithModel(page)
	await goTo(page, "clothing")
	// the cover is complete, and the real car hasn't started to come
	await goToProgress(page, 5.8)
	await expect(page.locator(".shape")).toHaveAttribute("data-model", "0")
	await takeFrames(page)
	await page.evaluate(() => new Promise(requestAnimationFrame))
	const [{ draws }] = await takeFrames(page)
	expect(draws.filter(({ kind }) => kind === "shape" || kind === "car").map(draw => [draw.kind, ...getForms(draw)])).toEqual([["shape", COVER]])
	await hideAllButShape(page)
	// a page in a color the light cloth never has: its highlights are almost as light as the page itself
	await page.addStyleTag({ content: "html, body { background: rgb(255 0 255) !important }" })
	await page.evaluate(() => new Promise(requestAnimationFrame))
	const { data, info } = await sharp(await page.screenshot()).raw().toBuffer({ resolveWithObject: true })
	expect([data[0], data[1], data[2]]).toEqual([255, 0, 255])
	const isPage = (x, y) => {
		const index = (y * info.width + x) * info.channels
		return Math.max(...[0, 1, 2].map(channel => Math.abs(data[index + channel] - data[channel]))) < 12
	}
	// A hole is the page seen through the cover: page that can't be reached from the edge of the screen without crossing
	// the cover. The page in the wheel arches is open to the ground, so it isn't a hole.
	const isOutside = new Uint8Array(info.width * info.height)
	const queue = []
	const visit = (x, y) => {
		if (x < 0 || y < 0 || x >= info.width || y >= info.height || isOutside[y * info.width + x] || !isPage(x, y)) return
		isOutside[y * info.width + x] = 1
		queue.push([x, y])
	}
	for (let x = 0; x < info.width; x++) {
		visit(x, 0)
		visit(x, info.height - 1)
	}
	for (let y = 0; y < info.height; y++) {
		visit(0, y)
		visit(info.width - 1, y)
	}
	while (queue.length) {
		const [x, y] = queue.pop()
		for (const [stepX, stepY] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) visit(x + stepX, y + stepY)
	}
	let cover = 0
	let holes = 0
	for (let y = 0; y < info.height; y++) for (let x = 0; x < info.width; x++) {
		if (!isPage(x, y)) cover++
		else if (!isOutside[y * info.width + x]) holes++
	}
	expect(cover).toBeGreaterThan(info.width * info.height * .03)
	expect(holes).toBe(0)
})

test("no frame shows both cars or none, from Clothing to Contact and back", async ({ page }) => {
	await watchFrames(page)
	await openWithModel(page)
	await goTo(page, "clothing")
	await takeFrames(page)
	for (const name of ["cars", "contact", "cars", "clothing"]) {
		await jumpTo(page, name)
		await page.waitForTimeout(1200)
	}
	const frames = await takeFrames(page)
	// while the car is still on the screen
	const checked = frames.filter(({ burnout }) => burnout < .4)
	expect(checked.length).toBeGreaterThan(30)
	expect(checked.some(({ model }) => model > 0 && model < 1)).toBe(true)
	for (const { model, draws } of checked) {
		const shape = draws.find(({ kind }) => kind === "shape")
		const car = draws.find(({ kind }) => kind === "car")
		expect(shape || car, `at ${model}`).toBeTruthy()
		if (model === 0) expect(car).toBeUndefined()
		if (model === 1) expect(shape).toBeUndefined()
		// both: they share one edge, somewhere along the car, so each draws what the other leaves
		if (shape && car) {
			expect(shape.uCut).toEqual(car.uCut)
			expect(Math.abs(car.uCut[0])).toBeLessThan(1.95 + .3)
		}
	}
})

test("the wheels turn during the burnout and stand still at rest", async ({ page }) => {
	await watchFrames(page)
	await openWithModel(page)
	await goTo(page, "cars")
	await waitForModel(page, 1)
	const getSpins = async () => (await takeFrames(page)).flatMap(({ draws }) => draws.filter(({ kind }) => kind === "car").map(({ uSpin }) => uSpin))
	await takeFrames(page)
	await page.waitForTimeout(500)
	const atRest = await getSpins()
	expect(atRest.length).toBeGreaterThan(5)
	expect(new Set(atRest.map(spin => spin.join()))).toHaveProperty("size", 1)
	// the visitor stops halfway: the back wheels keep spinning, the front ones stand still
	await goToAmount(page, .25)
	await takeFrames(page)
	await page.waitForTimeout(500)
	const stopped = await getSpins()
	expect(stopped.at(-1)[0] - stopped[0][0]).toBeGreaterThan(5)
	expect(stopped.at(-1)[1]).toBe(stopped[0][1])
	expect(stopped[0][1]).toBe(0)
	// the car drives away on all four
	await goToAmount(page, .6)
	expect((await getSpins()).at(-1)[1]).toBeGreaterThan(1)
	await expect(page.locator(".shape")).toHaveAttribute("data-car", "real")
})

test("scrolling back ends in the cloth again", async ({ page }) => {
	await watchFrames(page)
	await openWithModel(page)
	for (const name of ["cars", "contact", "clothing"]) await goTo(page, name)
	await takeFrames(page)
	await page.evaluate(() => new Promise(requestAnimationFrame))
	const draws = (await takeFrames(page)).at(-1).draws
	expect(draws.filter(({ kind }) => kind === "shape" || kind === "car").map(draw => [draw.kind, ...getForms(draw)])).toEqual([["shape", CLOTH]])
	await expect(page.locator(".shape")).toHaveAttribute("data-model", "0")
	expect((await readScreen(page)).share).toBe(0)
	// on the way to Cars the cloth becomes the cover
	await goToProgress(page, 5.5)
	await page.evaluate(() => new Promise(requestAnimationFrame))
	expect((await takeFrames(page)).at(-1).draws.find(({ kind }) => kind === "shape")).toMatchObject({ uFrom: CLOTH, uTo: COVER })
})

test("keeps the car of the formula when the program of the real car doesn't compile, and says so in the console", async ({ page }) => {
	const errors = collectErrors(page)
	// uSpin is only in the program of the real car
	await page.addInitScript(() => {
		const { shaderSource } = WebGL2RenderingContext.prototype
		WebGL2RenderingContext.prototype.shaderSource = function (shader, source) {
			shaderSource.call(this, shader, source.includes("uSpin") ? `${source} broken` : source)
		}
	})
	await openPage(page)
	await goTo(page, "cars")
	await expect.poll(() => errors.length).toBe(1)
	expect(errors[0]).toContain("ERROR")
	await page.waitForTimeout(800)
	await expect(page.locator("html")).toHaveAttribute("data-shape", "running")
	await expect(page.locator(".shape")).toHaveAttribute("data-model", "0")
	await expect(page.locator(".shape")).toHaveAttribute("data-car", "formula")
	// the car of the formula is drawn, and does the burnout
	await hideAllButShape(page)
	const { data } = await readScreen(page)
	expect(data.reduce((darkest, value) => Math.min(darkest, value), 255)).toBeLessThan(80)
	await goToAmount(page, .3)
	await expect(page.locator(".shape")).toHaveAttribute("data-car", "formula")
	expect(errors).toHaveLength(1)
})
