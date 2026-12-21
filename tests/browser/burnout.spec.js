import { test, expect } from "@playwright/test"
import sharp from "sharp"
import { collectErrors, goTo, goToAmount, jumpTo, names } from "./go-to.js"

const CONTACT = 7

// the files of the real car, with the hash of the build in their names
const MODEL_FILE = /\/(car|cover)\.[\w-]+\.bin$/
// whether a page has the real car, see the end of this file
const modes = new WeakMap()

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

	// The back wheels on the screen in pixels. The car of the formula has them at 19% of its length, .6 from its middle
	// line, the real car at its own axle, see WHEELS in model.js. The shadow is on the ground of the car that is there.
	window.getWheels = () => {
		const isReal = document.querySelector(".shape").dataset.car === "real"
		const [axle, width] = isReal ? [-1.237663, .744086] : [(.19 - .5) * 3.9, .6]
		return [-width, width].map(side => getWheel(axle, side))
	}
	const getWheel = (axle, side) => {
		const { uCenter, uRotation, uProjection, uFloor } = window.shadow
		const { uScale } = window.shape
		const local = [axle * uScale, uFloor, side * uScale]
		const place = [...uCenter.map((value, row) => value + local.reduce((sum, part, column) => sum + uRotation[column * 3 + row] * part, 0)), 1]
		const [x, y, , w] = [0, 1, 2, 3].map(row => place.reduce((sum, part, column) => sum + uProjection[column * 4 + row] * part, 0))
		const { clientWidth, clientHeight } = document.querySelector(".shape")
		return { x: (1 + x / w) / 2 * clientWidth, y: (1 - y / w) / 2 * clientHeight }
	}
	// the start and the end of both marks on the screen in pixels: the points most to the left and to the right
	window.getMarks = () => [...document.querySelectorAll(".tyre-marks path")].map(path => {
		const { left, top } = path.ownerSVGElement.getBoundingClientRect()
		const points = path.getAttribute("d").match(/[\d.-]+ [\d.-]+/g).map(pair => {
			const { x, y } = new DOMPoint(...pair.split(" ").map(Number)).matrixTransform(path.getCTM())
			return { x: x + left, y: y + top }
		}).sort((a, b) => a.x - b.x)
		return { start: points[0], end: points.at(-1) }
	})
	// how far the ends of the marks are from the wheels in pixels
	window.getGap = () => {
		const wheels = window.getWheels()
		return Math.max(...window.getMarks().map(({ end }, index) => Math.hypot(end.x - wheels[index].x, end.y - wheels[index].y)))
	}
	// keeps the wheels and the marks of every frame, right after it is drawn, until stopFrames() is called
	window.recordFrames = () => {
		const frames = []
		const channel = new MessageChannel()
		const next = () => requestAnimationFrame(() => channel.port2.postMessage(null))
		channel.port1.onmessage = () => {
			const marks = document.querySelector(".tyre-marks")
			const isVisible = marks.querySelector("path").getAttribute("d") && marks.style.opacity !== "0"
			const amount = Number(document.querySelector(".shape").dataset.burnout)
			if (amount < .84) frames.push({
				amount, top: document.querySelector(".pinned").getBoundingClientRect().top,
				y: window.getWheels()[1].y, gap: isVisible ? window.getGap() : null
			})
			next()
		}
		window.stopFrames = () => {
			channel.port1.close()
			return frames
		}
		next()
	}
})

// With the real car the page first goes to Music, where the car starts to load, and waits until it is there.
const openPage = async page => {
	await watchDrawing(page)
	await page.goto("/")
	await page.locator("html[data-shape]").waitFor()
	if (!modes.get(page)) return
	await jumpTo(page, "music")
	await expect(page.locator(".shape")).toHaveAttribute("data-car", "real")
	await jumpTo(page, "intro")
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

// Every burnout twice: with the real car from Blender, and with the car of the formula when the model isn't there.
for (const withModel of [true, false]) test.describe(withModel ? "with the real car" : "with the car of the formula", () => {
	test.beforeEach(async ({ page }) => {
		modes.set(page, withModel)
		// an empty file, which the page can't unpack: unlike a failed request it gives no error in the console
		if (!withModel) await page.route(MODEL_FILE, route => route.fulfill({ status: 200, body: "" }))
	})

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

	for (const speed of [600, 1500, 2500]) {
		test(`the car keeps its place and its marks while the visitor scrolls up at ${speed} pixels per second`, async ({ page }) => {
			await openPage(page)
			await goTo(page, "cars")
			const { width, height } = page.viewportSize()
			await page.mouse.move(width / 2, height / 2)
			// first calmly down: where the car is at every moment while the section is in its place
			await page.evaluate(() => window.recordFrames())
			for (let amount = .01; amount < .995; amount += .01) {
				await page.evaluate(amount => {
					const section = document.querySelector("#cars")
					const hold = section.offsetHeight - document.querySelector(".pinned").offsetHeight
					scrollTo({ top: section.getBoundingClientRect().top + scrollY + amount * hold, behavior: "instant" })
				}, amount)
				await page.waitForTimeout(30)
			}
			await goToAmount(page, 1)
			const calm = await page.evaluate(() => window.stopFrames())
			await page.evaluate(() => window.recordFrames())
			const step = speed * .03
			for (let left = height * 1.3; left > 0; left -= step) {
				await page.mouse.wheel(0, -step)
				await page.waitForTimeout(30)
			}
			await waitForAmount(page, 0)
			const frames = (await page.evaluate(() => window.stopFrames())).filter(({ amount }) => amount > 0)
			expect(frames.length).toBeGreaterThan(5)
			const marked = frames.filter(({ gap }) => gap !== null)
			expect(marked.length).toBeGreaterThan(2)
			expect(Math.max(...marked.map(({ gap }) => gap))).toBeLessThan(4)
			// the same place as then at the same moment, and above the screen it goes with the page
			const distances = frames.map(({ amount, top, y }) => {
				// past the last calm frame, the last one: the car is gone there and stands still
				const found = calm.findIndex(frame => frame.amount >= amount)
				const index = found === -1 ? calm.length - 1 : Math.max(1, found)
				const [before, after] = [calm[index - 1], calm[index]]
				const part = Math.min(1, Math.max(0, (amount - before.amount) / (after.amount - before.amount || 1)))
				return Math.abs(y - Math.min(0, top) - before.y - part * (after.y - before.y))
			})
			expect(Math.max(...distances)).toBeLessThan(4)
		})
	}

	test("the car stays on its marks with the mouse in a corner", async ({ page }) => {
		await openPage(page)
		for (const amount of [.03, .05, .08, .13, .2]) {
			// the mouse still has its effect before the burnout
			await goTo(page, "cars")
			await page.mouse.move(5, 5)
			await goToAmount(page, amount)
			await page.evaluate(() => window.recordFrames())
			await page.waitForTimeout(500)
			const gaps = (await page.evaluate(() => window.stopFrames())).map(({ gap }) => gap).filter(gap => gap !== null)
			expect(Math.max(0, ...gaps), `at ${amount}`).toBeLessThan(4)
		}
		expect((await getPaths(page)).every(Boolean)).toBe(true)
	})

	test("keeps the moment of the burnout when the visitor turns the phone", async ({ page }) => {
		await openPage(page)
		const { width, height } = page.viewportSize()
		for (const amount of [.3, .7]) {
			await goToAmount(page, amount)
			for (const size of [{ width: height, height: width }, { width, height }]) {
				await page.setViewportSize(size)
				await page.waitForFunction(() => document.querySelector(".shape").dataset.resting === "true")
				await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))))
				expect(Math.abs(await page.locator(".shape").getAttribute("data-burnout") - amount), JSON.stringify(size)).toBeLessThan(.02)
				expect(await page.evaluate(() => window.getGap())).toBeLessThan(4)
			}
		}
	})

	test("doesn't hold text that is higher than the screen", async ({ page }, testInfo) => {
		test.skip(testInfo.project.name !== "narrow", "sets its own size")
		await page.setViewportSize({ width: 390, height: 600 })
		await openPage(page)
		await page.addStyleTag({ content: "html { font-size: 200% }" })
		await goTo(page, "cars")
		const measure = () => page.locator("#cars").evaluate(section => {
			const pinned = section.querySelector(".pinned")
			return { height: pinned.offsetHeight, hold: section.offsetHeight - pinned.offsetHeight, top: pinned.getBoundingClientRect().top }
		})
		const before = await measure()
		expect(before.height).toBeGreaterThan(600)
		expect(before.hold).toBe(0)
		// the car leaves with the text, on its marks
		await page.evaluate(() => scrollBy({ top: 150, behavior: "instant" }))
		// half of the height of the screen is the whole burnout
		await page.waitForFunction(() => Math.abs(document.querySelector(".shape").dataset.burnout - .5) < .01)
		expect(before.top - (await measure()).top).toBeCloseTo(150, 0)
		expect(await page.evaluate(() => window.getGap())).toBeLessThan(4)
		await goTo(page, "contact")
		await waitForAmount(page, 1)
		await expectCompleteMarks(page)
		expect(await drawsInSecond(page)).toBe(0)
		// and it holds again when there is room
		await page.addStyleTag({ content: "html { font-size: 100% !important }" })
		await expect.poll(async () => (await measure()).hold).toBeGreaterThan(400)
	})

	test.describe("on a phone", () => {
		test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 })
		for (const name of ["intro", "music", "cars"]) {
			test(`draws the shape in its real proportions after turning there and back at ${name}`, async ({ page }, testInfo) => {
				test.skip(testInfo.project.name !== "narrow", "sets its own size")
				await openPage(page)
				await goTo(page, name)
				if (name === "cars") await goToAmount(page, .6)
				for (const size of [{ width: 844, height: 390 }, { width: 390, height: 844 }]) {
					await page.setViewportSize(size)
					// the canvas gets the size of its box, also when that box changes after the resize
					await expect.poll(() => page.locator(".shape").evaluate(canvas => {
						const [across, down] = [canvas.width / canvas.clientWidth, canvas.height / canvas.clientHeight]
						return [canvas.clientWidth, Math.abs(across - down) < .01]
					})).toEqual([size.width, true])
					expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(size.width)
					const progress = Number(await page.locator(".shape").getAttribute("data-progress"))
					if (name === "cars") expect(progress).toBeGreaterThan(names.indexOf("cars"))
				}
				if (name === "cars") await page.waitForFunction(() => Math.abs(document.querySelector(".shape").dataset.burnout - .6) < .02)
			})
		}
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

	for (const [width, height] of [[1440, 900], [1920, 1080], [1280, 600], [844, 390], [820, 1180], [390, 844], [568, 320]]) {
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
		await expect(page.locator(".shape")).toHaveAttribute("data-model", withModel ? "1" : "0")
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
