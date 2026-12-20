import { test, expect } from "@playwright/test"
import sharp from "sharp"
import { getStop } from "../../src/shape/stops.js"
import { START_LONGITUDE, UTRECHT } from "../../src/shape/globe.js"
import { collectErrors } from "./go-to.js"

const FOCAL = 1 / Math.tan(35 * Math.PI / 360)
// half the height of what the camera sees at the distance of the shape, as in the renderer
const HALF_HEIGHT = 6 / FOCAL
const DEGREES = Math.PI / 180

const getLongitude = page => page.locator(".shape").evaluate(canvas => Number(canvas.dataset.longitude))

// where Utrecht is on the screen at the intro, in pixels, with the globe standing still and the mouse away
const getUtrechtOnScreen = async page => {
	const { width, height } = page.viewportSize()
	const stop = getStop(0, width < 800)
	const halfWidth = HALF_HEIGHT * width / height
	const scale = Math.min(stop.size, stop.fit * halfWidth)
	const [centerX, centerY] = [stop.at[0] * halfWidth, stop.at[1] * HALF_HEIGHT]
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
	await page.emulateMedia({ reducedMotion: "reduce" })
	await page.route("**/land*", route => route.abort())
	await page.goto("/")
	await page.locator("html[data-shape]").waitFor()
	await page.waitForFunction(() => document.querySelector(".shape").dataset.resting === "true")
	await page.addStyleTag({ content: "header, main { visibility: hidden }" })
	const place = await getUtrechtOnScreen(page)
	// the sphere is drawn, without land and without Utrecht
	const { channels } = await sharp(await page.screenshot({ clip: { x: place.x - 20, y: place.y - 20, width: 40, height: 40 } })).stats()
	// not the color of the page: the sphere is there
	expect(channels.map(({ mean }) => Math.round(mean))).not.toEqual([0xf0, 0xf0, 0xec])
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
