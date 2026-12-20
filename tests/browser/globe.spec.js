import { test, expect } from "@playwright/test"
import sharp from "sharp"
import { getStop } from "../../src/shape/stops.js"
import { START_LONGITUDE, UTRECHT } from "../../src/shape/globe.js"
import { collectErrors, goTo } from "./go-to.js"

const FOCAL = 1 / Math.tan(35 * Math.PI / 360)
// half the height of what the camera sees at the distance of the shape, as in the renderer
const HALF_HEIGHT = 6 / FOCAL
const DEGREES = Math.PI / 180
const STDEV = 8

const getLongitude = page => page.locator(".shape").evaluate(canvas => Number(canvas.dataset.longitude))

// where the globe is at a stop: its middle and size in the units of the forms, and the size of the screen
const getGlobePlace = (page, index = 0) => {
	const { width, height } = page.viewportSize()
	const stop = getStop(index, width < 800)
	const halfWidth = HALF_HEIGHT * width / height
	return {
		stop, width, height, halfWidth,
		scale: Math.min(stop.size, stop.fit * halfWidth),
		center: [stop.at[0] * halfWidth, stop.at[1] * HALF_HEIGHT]
	}
}

// where Utrecht is on the screen at the intro, in pixels, with the globe standing still and the mouse away
const getUtrechtOnScreen = async page => {
	const { stop, width, height, halfWidth, scale, center: [centerX, centerY] } = getGlobePlace(page)
	const latitude = UTRECHT.latitude * DEGREES
	const longitude = (UTRECHT.longitude - START_LONGITUDE) * DEGREES
	const [x, upright, nearer] = [Math.cos(latitude) * Math.sin(longitude), Math.sin(latitude), Math.cos(latitude) * Math.cos(longitude)]
	// the globe leans, with its north towards the camera
	const [y, z] = [upright * Math.cos(stop.turn[0]) - nearer * Math.sin(stop.turn[0]), upright * Math.sin(stop.turn[0]) + nearer * Math.cos(stop.turn[0])]
	// the camera looks from 6 units away at the middle of the shape
	const depth = 6 - z * scale
	return {
		x: (1 + (centerX + x * scale) * FOCAL / (halfWidth / HALF_HEIGHT) / depth) / 2 * width,
		y: (1 - (centerY + y * scale) * FOCAL / depth) / 2 * height
	}
}

// the circle of the globe on the screen at a stop, in pixels, as the page sees it: a ball in perspective is a bit wider
const getGlobeOnScreen = (page, index = 0) => {
	const { stop, width, height, scale } = getGlobePlace(page, index)
	const radius = scale * 6 / Math.sqrt(36 - scale ** 2)
	return {
		x: (1 + stop.at[0]) / 2 * width,
		y: (1 - stop.at[1]) / 2 * height,
		radius: radius / HALF_HEIGHT * height / 2
	}
}

const waitForCyber = (page, value, timeout = 1000) => expect(page.locator(".shape")).toHaveAttribute("data-cyber", String(value), { timeout })

const openPage = async page => {
	await page.goto("/")
	await page.locator("html[data-shape]").waitFor()
	await expect(page.locator(".shape")).toHaveAttribute("data-cyber")
}

// the middle of the pixels near the accent color of the page, inside a square of the screen, or null
const findAccent = async (page, place, accent) => {
	const clip = { x: Math.round(place.x - 40), y: Math.round(place.y - 40), width: 80, height: 80 }
	const { data, info } = await sharp(await page.screenshot({ clip })).removeAlpha().raw().toBuffer({ resolveWithObject: true })
	let [count, sumX, sumY] = [0, 0, 0]
	for (let index = 0; index < data.length; index += info.channels) {
		// the sphere is gray: the accent is the only thing that is clearly green
		if (accent.some((value, channel) => Math.abs(data[index + channel] - value) > 24) || data[index + 1] - data[index] < 30) continue
		const pixel = index / info.channels
		count++
		sumX += clip.x + pixel % info.width + .5
		sumY += clip.y + Math.floor(pixel / info.width) + .5
	}
	return count < 4 ? null : { x: sumX / count, y: sumY / count }
}

test("turns by itself, eastwards, in 60 seconds", async ({ page }) => {
	await page.goto("/")
	await page.locator("html[data-shape]").waitFor()
	const measure = () => page.evaluate(() => [Number(document.querySelector(".shape").dataset.longitude), performance.now()])
	const [before, start] = await measure()
	await page.waitForTimeout(1500)
	const [after, end] = await measure()
	const speed = (after - before) / ((end - start) / 1000)
	// the place in front goes to the west: 6 degrees per second
	expect(Math.abs(speed + 6)).toBeLessThan(2)
})

test("stands still with reduced motion", async ({ page }) => {
	await page.emulateMedia({ reducedMotion: "reduce" })
	await page.goto("/")
	await page.locator("html[data-shape]").waitFor()
	await expect(page.locator(".shape")).toHaveAttribute("data-longitude", "10")
	await page.waitForTimeout(1200)
	await expect(page.locator(".shape")).toHaveAttribute("data-longitude", "10")
})

for (const [scheme, accent] of [["light", [0x3a, 0x64, 0x5c]], ["dark", [0x4f, 0x82, 0x78]]]) {
	test(`shows Utrecht at its place in ${scheme} mode`, async ({ page }) => {
		await page.emulateMedia({ colorScheme: scheme, reducedMotion: "reduce" })
		await page.goto("/")
		await page.locator("html[data-shape]").waitFor()
		await page.waitForFunction(() => document.querySelector(".shape").dataset.resting === "true")
		await page.addStyleTag({ content: "header, main { visibility: hidden }" })
		const place = await getUtrechtOnScreen(page)
		// the map loads after the first frame
		await expect.poll(() => findAccent(page, place, accent)).not.toBeNull()
		const found = await findAccent(page, place, accent)
		expect(Math.abs(found.x - place.x)).toBeLessThan(6)
		expect(Math.abs(found.y - place.y)).toBeLessThan(6)
	})
}

test("is a plain sphere when the map fails", async ({ page }) => {
	const errors = []
	page.on("pageerror", error => errors.push(error.message))
	// the failed request itself is logged by the browser, which is no error of the page
	page.on("console", message => message.type() === "error" && !message.text().includes("Failed to load resource") && errors.push(message.text()))
	const failed = []
	page.on("requestfailed", request => failed.push(request.url()))
	await page.emulateMedia({ reducedMotion: "reduce" })
	// only the image of the land, which has a hash in its name
	await page.route(/\/_astro\/land\.[^/]*\.png$/, route => route.abort())
	await page.goto("/")
	await page.locator("html[data-shape]").waitFor()
	await page.waitForFunction(() => document.querySelector(".shape").dataset.resting === "true")
	await page.addStyleTag({ content: "header, main { visibility: hidden }" })
	const place = await getUtrechtOnScreen(page)
	// the request was really aborted
	await expect.poll(() => failed.length).toBe(1)
	expect(failed[0]).toMatch(/land\.[^/]*\.png$/)
	// the sphere is drawn, without land and without Utrecht
	const { channels } = await sharp(await page.screenshot({ clip: { x: place.x - 20, y: place.y - 20, width: 40, height: 40 } })).stats()
	// not the color of the page: the sphere is there
	expect(channels.map(({ mean }) => Math.round(mean))).not.toEqual([0xf0, 0xf0, 0xec])
	// dots would make the pixels differ a lot: a plain sphere changes only slowly
	expect(channels[0].stdev).toBeLessThan(STDEV)
	expect(await findAccent(page, place, [0x3a, 0x64, 0x5c])).toBeNull()
	expect(errors).toEqual([])
})

test("keeps its longitude after a lost context", async ({ page }) => {
	const errors = collectErrors(page)
	await page.goto("/")
	await page.locator("html[data-shape]").waitFor()
	// away from where it starts, so a restart at the start would show
	await page.waitForFunction(() => Number(document.querySelector(".shape").dataset.longitude) < 4)
	await page.evaluate(() => new Promise(resolve => {
		const canvas = document.querySelector(".shape")
		canvas.addEventListener("webglcontextlost", () => resolve(), { once: true })
		window.contextLoser = canvas.getContext("webgl2").getExtension("WEBGL_lose_context")
		window.contextLoser.loseContext()
	}))
	await expect(page.locator(".shape")).not.toHaveAttribute("data-longitude")
	await page.evaluate(() => window.contextLoser.restoreContext())
	await expect(page.locator(".shape")).toHaveAttribute("data-longitude")
	expect(await getLongitude(page)).toBeLessThan(4)
	expect(errors).toEqual([])
})

test.describe("the cyberpunk globe", () => {
	test("is on while the mouse is on the globe, also at About", async ({ page }) => {
		test.skip(page.viewportSize().width < 800, "a mouse is for wide screens")
		await openPage(page)
		for (const stop of ["intro", "about"]) {
			await goTo(page, stop)
			const { x, y } = getGlobeOnScreen(page, stop === "intro" ? 0 : 1)
			await page.mouse.move(x, y)
			await waitForCyber(page, 1, 600)
			await page.mouse.move(5, 5)
			await waitForCyber(page, 0, 600)
		}
	})

	test("follows the circle of the globe, not the square around it", async ({ page }) => {
		test.skip(page.viewportSize().width < 800, "a mouse is for wide screens")
		await openPage(page)
		const { x, y, radius } = getGlobeOnScreen(page)
		await page.mouse.move(x + radius * .8, y + radius * .8)
		await page.waitForTimeout(700)
		await waitForCyber(page, 0, 100)
		await page.mouse.move(x - radius * .9, y)
		await waitForCyber(page, 1, 600)
	})

	test("is drawn inside the circle that the page checks", async ({ page }) => {
		test.skip(page.viewportSize().width < 800, "a mouse is for wide screens")
		await page.emulateMedia({ colorScheme: "light", reducedMotion: "reduce" })
		await openPage(page)
		const { x, y, radius } = getGlobeOnScreen(page)
		await page.mouse.move(x, y)
		await waitForCyber(page, 1)
		await page.mouse.move(5, 5)
		await page.getByRole("button", { name: "My world" }).click()
		await waitForCyber(page, 1)
		await page.addStyleTag({ content: "header, main { visibility: hidden }" })
		const luminance = async (px, py) => {
			const { channels } = await sharp(await page.screenshot({ clip: { x: Math.round(px), y: Math.round(py), width: 2, height: 2 } })).stats()
			return channels.reduce((sum, { mean }) => sum + mean, 0) / 3
		}
		// outside the edge it is the page, inside it is nearly black
		expect(await luminance(x - radius * 1.04, y)).toBeGreaterThan(230)
		expect(await luminance(x - radius * .9, y - radius * .1)).toBeLessThan(110)
	})

	test("a tap switches it on and off", async ({ page }) => {
		test.skip(page.viewportSize().width >= 800, "a tap is for narrow screens")
		await openPage(page)
		const { x, y } = getGlobeOnScreen(page)
		const button = page.getByRole("button", { name: "My world" })
		await page.touchscreen.tap(x, y)
		await waitForCyber(page, 1, 600)
		await expect(button).toHaveAttribute("aria-pressed", "true")
		await page.touchscreen.tap(x, y)
		await waitForCyber(page, 0, 600)
		await expect(button).toHaveAttribute("aria-pressed", "false")
	})

	test("a tap on a link or button over the globe does only its own job", async ({ page }) => {
		test.skip(page.viewportSize().width >= 800, "a tap is for narrow screens")
		await openPage(page)
		const { x, y } = getGlobeOnScreen(page)
		await page.evaluate(({ x, y }) => {
			document.body.insertAdjacentHTML("beforeend", `<a id="over-link" href="#intro" style="position:fixed;z-index:9;left:${x - 80}px;top:${y - 20}px;width:70px;height:40px">link</a>
				<button id="over-button" style="position:fixed;z-index:9;left:${x + 10}px;top:${y - 20}px;width:70px;height:40px">button</button>`)
			window.pressed = 0
			document.querySelector("#over-button").addEventListener("click", () => window.pressed++)
		}, { x, y })
		// one at a time: two switches would undo each other
		for (const place of [x - 45, x + 45]) {
			await page.touchscreen.tap(place, y)
			await page.waitForTimeout(700)
			await waitForCyber(page, 0, 100)
			await expect(page.getByRole("button", { name: "My world" })).toHaveAttribute("aria-pressed", "false")
		}
		expect(await page.evaluate(() => window.pressed)).toBe(1)
	})

	test("the button works with Enter and Space, and stays on when the mouse leaves", async ({ page }) => {
		await openPage(page)
		const button = page.getByRole("button", { name: "My world" })
		await button.focus()
		await page.keyboard.press("Enter")
		await expect(button).toHaveAttribute("aria-pressed", "true")
		await waitForCyber(page, 1, 600)
		await page.keyboard.press("Space")
		await expect(button).toHaveAttribute("aria-pressed", "false")
		await waitForCyber(page, 0, 600)
		await page.keyboard.press("Space")
		await waitForCyber(page, 1, 600)
		if (page.viewportSize().width >= 800) {
			const { x, y } = getGlobeOnScreen(page)
			await page.mouse.move(x, y)
			await page.mouse.move(5, 5)
			await page.waitForTimeout(700)
			await waitForCyber(page, 1, 100)
		}
	})

	test("turns 2.5 times as fast while it is on", async ({ page }) => {
		await openPage(page)
		await page.getByRole("button", { name: "My world" }).click()
		await waitForCyber(page, 1, 600)
		const measure = () => page.evaluate(() => [Number(document.querySelector(".shape").dataset.longitude), performance.now()])
		const [before, start] = await measure()
		await page.waitForTimeout(1000)
		const [after, end] = await measure()
		// the place in front goes to the west: 15 degrees per second. The longitude jumps from -180 to 180 now and then.
		const turned = ((after - before + 540) % 360) - 180
		expect(Math.abs(turned / ((end - start) / 1000) + 15)).toBeLessThan(3)
	})

	test("does nothing at Music", async ({ page }) => {
		test.skip(page.viewportSize().width < 800, "a mouse is for wide screens")
		await openPage(page)
		await goTo(page, "music")
		// where the globe is at the intro: there it would switch on
		const { x, y } = getGlobeOnScreen(page)
		await page.mouse.move(x, y)
		await page.waitForTimeout(700)
		await waitForCyber(page, 0, 100)
	})

	test("is there in the next frame with reduced motion, and the globe stays", async ({ page }) => {
		await page.emulateMedia({ reducedMotion: "reduce" })
		await openPage(page)
		await page.getByRole("button", { name: "My world" }).click()
		await waitForCyber(page, 1, 300)
		await page.waitForTimeout(500)
		await expect(page.locator(".shape")).toHaveAttribute("data-longitude", "10")
	})

	test("the button follows a lost context", async ({ page }) => {
		await openPage(page)
		const button = page.getByRole("button", { name: "My world" })
		await button.click()
		await expect(button).toHaveAttribute("aria-pressed", "true")
		await page.evaluate(() => new Promise(resolve => {
			const canvas = document.querySelector(".shape")
			canvas.addEventListener("webglcontextlost", () => resolve(), { once: true })
			window.contextLoser = canvas.getContext("webgl2").getExtension("WEBGL_lose_context")
			window.contextLoser.loseContext()
		}))
		await expect(page.locator(".my-world")).toBeHidden()
		await page.evaluate(() => window.contextLoser.restoreContext())
		await expect(button).toBeVisible()
		await expect(button).toHaveAttribute("aria-pressed", "true")
		await waitForCyber(page, 1)
	})

	test("has no button without WebGL2", async ({ page }) => {
		await page.addInitScript(() => HTMLCanvasElement.prototype.getContext = () => null)
		await page.goto("/")
		await expect(page.locator("main")).toBeVisible()
		await page.waitForTimeout(300)
		await expect(page.locator(".my-world")).toBeHidden()
	})

	// a mouse on the globe with reduced motion, without a glitch: only the look
	test("hovering works with reduced motion, without a glitch", async ({ page }) => {
		test.skip(page.viewportSize().width < 800, "a mouse is for wide screens")
		await page.emulateMedia({ colorScheme: "light", reducedMotion: "reduce" })
		await openPage(page)
		const { x, y } = getGlobeOnScreen(page)
		await page.mouse.move(x, y)
		await waitForCyber(page, 1, 300)
		await page.mouse.move(5, 5)
		await waitForCyber(page, 0, 300)
		// a glitch would move slices of the globe outside its circle. The page is light here: above the middle there is
		// nothing but the page outside the circle.
		await page.mouse.move(x, y)
		await waitForCyber(page, 1, 300)
		await page.addStyleTag({ content: "header, main { visibility: hidden }" })
		const { radius } = getGlobeOnScreen(page)
		const clip = { x: Math.round(x - radius * 1.2), y: Math.round(y - radius * 1.2), width: Math.round(radius * 2.4), height: Math.round(radius * 1.2) }
		const { data, info } = await sharp(await page.screenshot({ clip })).removeAlpha().raw().toBuffer({ resolveWithObject: true })
		let outside = 0
		for (let row = 0; row < info.height; row++) for (let column = 0; column < info.width; column++) {
			if (Math.hypot(column - info.width / 2, row - radius * 1.2) < radius * 1.1) continue
			if (data[(row * info.width + column) * info.channels] < 200) outside++
		}
		expect(outside).toBe(0)
	})

	for (const scheme of ["light", "dark"]) {
		test(`has magenta city lights in ${scheme} mode`, async ({ page }) => {
			await page.emulateMedia({ colorScheme: scheme, reducedMotion: "reduce" })
			await openPage(page)
			await page.getByRole("button", { name: "My world" }).click()
			await waitForCyber(page, 1, 300)
			await page.addStyleTag({ content: "header, main { visibility: hidden }" })
			const { x, y, radius } = getGlobeOnScreen(page)
			// inside the globe, away from the glowing edge
			const clip = { x: Math.round(x - radius * .7), y: Math.round(y - radius * .7), width: Math.round(radius * 1.4), height: Math.round(radius * 1.4) }
			const { data, info } = await sharp(await page.screenshot({ clip })).removeAlpha().raw().toBuffer({ resolveWithObject: true })
			let [magenta, cyan] = [0, 0]
			for (let index = 0; index < data.length; index += info.channels) {
				const [red, green, blue] = [data[index], data[index + 1], data[index + 2]]
				if (Math.abs(red - 0xff) < 25 && Math.abs(green - 0x2b) < 25 && Math.abs(blue - 0xd6) < 25) magenta++
				if (Math.abs(red - 0x19) < 40 && Math.abs(green - 0xf0) < 40 && Math.abs(blue - 0xff) < 40) cyan++
			}
			expect(magenta).toBeGreaterThan(3)
			expect(cyan).toBeGreaterThan(100)
		})
	}

	// a click without a pointerType (Safari) is judged by the pointerdown before it
	for (const [pointerType, isOn] of [["mouse", false], ["touch", true]]) {
		test(`a click without pointerType after a ${pointerType} pointerdown ${isOn ? "switches" : "doesn't switch"} the globe`, async ({ page }) => {
			await openPage(page)
			const { x, y } = getGlobeOnScreen(page)
			await page.evaluate(({ x, y, pointerType }) => {
				const options = { bubbles: true, clientX: x, clientY: y }
				document.body.dispatchEvent(new PointerEvent("pointerdown", { ...options, pointerType }))
				document.body.dispatchEvent(new MouseEvent("click", options))
			}, { x, y, pointerType })
			await page.waitForTimeout(700)
			await waitForCyber(page, isOn ? 1 : 0, 100)
		})
	}

	test("the button stays right under the globe after a resize halfway down the page", async ({ page }, testInfo) => {
		test.skip(testInfo.project.name !== "wide", "sets its own sizes")
		await openPage(page)
		await page.evaluate(() => scrollTo({ top: innerHeight * 1.5, behavior: "instant" }))
		await page.setViewportSize({ width: 1100, height: 700 })
		await page.waitForTimeout(300)
		await page.evaluate(() => scrollTo({ top: 0, behavior: "instant" }))
		await page.waitForFunction(() => Number(document.querySelector(".shape").dataset.progress) < .01)
		const button = await page.locator(".my-world").boundingBox()
		const { x, y, radius } = getGlobeOnScreen(page)
		expect(Math.abs(button.x + button.width / 2 - x)).toBeLessThan(2)
		expect(button.y - (y + radius)).toBeGreaterThan(4)
		expect(button.y - (y + radius)).toBeLessThan(24)
	})

	for (const [width, height] of [[1440, 900], [820, 1180], [390, 844]]) {
		test(`the button is next to the globe and touches nothing at ${width} × ${height}`, async ({ page }, testInfo) => {
			test.skip(testInfo.project.name !== "wide", "sets its own sizes")
			await page.setViewportSize({ width, height })
			await openPage(page)
			await page.evaluate(() => document.fonts.ready)
			const button = await page.locator(".my-world").boundingBox()
			expect(button.height).toBeGreaterThanOrEqual(44)
			const { x, y, radius } = getGlobeOnScreen(page)
			const gap = Math.hypot(Math.max(button.x - x, 0, x - button.x - button.width), Math.max(button.y - y, 0, y - button.y - button.height)) - radius
			expect(gap).toBeGreaterThan(4)
			expect(gap).toBeLessThanOrEqual(48)
			const others = await page.locator("#intro :is(h1, p), header a").evaluateAll(items => items.map(item => {
				const range = document.createRange()
				range.selectNodeContents(item)
				return [...range.getClientRects()].map(({ left, top, right, bottom }) => ({ left, top, right, bottom }))
			}).flat())
			for (const box of others) {
				const overlaps = box.left < button.x + button.width && box.right > button.x && box.top < button.y + button.height && box.bottom > button.y
				expect(overlaps).toBe(false)
			}
		})
	}
})
