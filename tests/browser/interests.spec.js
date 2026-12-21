import { test, expect } from "@playwright/test"
import sharp from "sharp"
import { getTextBoxes, goTo, goToProgress } from "./go-to.js"

const getSize = locator => locator.evaluate(item => getComputedStyle(item).fontSize)

test.describe("the heading outline", () => {
	for (const javaScriptEnabled of [true, false]) {
		test(`Other interests is level 2 with Music, Clothing and Cars below it${javaScriptEnabled ? "" : " without JavaScript"}`, async ({ browser }) => {
			const context = await browser.newContext({ javaScriptEnabled })
			const page = await context.newPage()
			await page.goto("/")
			const headings = await page.locator("main h2, main h3").evaluateAll(items => items.map(item => [item.tagName, item.textContent.trim()]))
			expect(headings.filter(([tag]) => tag === "H2").map(([, name]) => name)).toEqual(["About", "Work", "Tech stack", "Other interests", "Contact"])
			const names = headings.map(([, name]) => name)
			const interests = names.indexOf("Other interests")
			expect(names.slice(interests + 1, interests + 4)).toEqual(["Music", "Clothing", "Cars"])
			for (const name of ["Music", "Clothing", "Cars"])
				await expect(page.getByRole("heading", { level: 3, name, exact: true })).toBeVisible()
			await expect(page.locator("h2#interests")).toHaveText("Other interests")
			await expect(page.getByText("Things I love outside of code.")).toBeVisible()
			await context.close()
		})
	}
})

test("the menu has Other interests, and no Interests", async ({ page }) => {
	await page.goto("/")
	const menu = page.getByRole("navigation", { name: "Main" })
	await expect(menu.getByRole("link", { name: "Interests", exact: true })).toHaveCount(0)
	await menu.getByRole("link", { name: "Other interests", exact: true }).click()
	await expect(page.locator("#interests")).toBeInViewport()
})

test("Music, Clothing and Cars have the middle size, as Masters it well", async ({ page }) => {
	await page.goto("/")
	const middle = await getSize(page.getByRole("heading", { level: 3, name: "Masters it well" }))
	for (const name of ["Music", "Clothing", "Cars"]) expect(await getSize(page.getByRole("heading", { level: 3, name, exact: true }))).toBe(middle)
	expect(await getSize(page.locator("#interests"))).toBe(await getSize(page.locator("#stack h2")))
})

// the height of the page before the group heading, at the sizes of the two projects
const heightBefore = { 1440: 12207, 390: 11962 }

test("the page is not longer than before: no extra screen", async ({ page }) => {
	await page.goto("/")
	await page.locator("html[data-shape]").waitFor()
	await page.evaluate(() => document.fonts.ready)
	const height = await page.evaluate(() => document.documentElement.scrollHeight)
	expect(height).toBeLessThan(heightBefore[page.viewportSize().width] * 1.02)
})

const sizes = [
	{ width: 1440, height: 900 }, { width: 820, height: 1180 }, { width: 390, height: 844 },
	// low windows: the heading is higher on the screen there
	{ width: 1280, height: 720 }, { width: 1280, height: 600 }, { width: 800, height: 600 }
]
// very narrow screens, also 200% zoom of a phone
const narrowSizes = [{ width: 390, height: 844 }, { width: 360, height: 640 }, { width: 320, height: 568 }, { width: 195, height: 422 }]

// text that has a shape behind it has more than one color when the text itself is invisible
const expectNoShape = async (page, label, from, to, names, step = .1) => {
	await page.addStyleTag({ content: "header, main { opacity: 0 }" })
	let checked = 0
	for (let progress = from; progress <= to + 1e-6; progress += step) {
		const at = Math.round(progress * 100) / 100
		await goToProgress(page, at)
		for (const { name, ...clip } of await getTextBoxes(page)) {
			if (names && !names.includes(name)) continue
			checked++
			const { channels } = await sharp(await page.screenshot({ clip })).stats()
			expect.soft(Math.max(...channels.map(({ stdev }) => stdev)), `shape behind "${name}" at ${at.toFixed(2)} (${label})`).toBe(0)
		}
	}
	return checked
}

for (const size of sizes) {
	for (const view of ["wave", "equalizer"]) {
		test(`the shape touches no text of Other interests at Music and on the way to it at ${size.width}×${size.height}, ${view}`, async ({ page }) => {
			test.skip((page.viewportSize().width === 390) !== (size.width === 390), "is for the other project")
			test.slow()
			await page.setViewportSize(size)
			await page.goto("/")
			await page.locator("html[data-shape]").waitFor()
			if (view === "equalizer") await page.evaluate(() => document.querySelector(".music-view [value='equalizer']").click())
			const checked = await expectNoShape(page, "to Music", 3, 4, ["Other interests", "Things I love outside of code.", "Music", "Melodies, bass and nostalgia."])
			expect(checked).toBeGreaterThan(0)
		})
	}
}

// The way from Clothing to Cars may pass behind the text, like the way from Music to Clothing. At rest the shape covers none.
// Not at 195 wide: there the text lies over the cloth at rest, as it did before this task.
for (const size of [...narrowSizes.slice(0, 3), { width: 820, height: 1180 }]) {
	test(`the shape touches no text of Clothing and Cars at rest at ${size.width}×${size.height}`, async ({ page }) => {
		test.skip((page.viewportSize().width === 390) !== (size.width === 390), "is for the other project")
		await page.setViewportSize(size)
		await page.goto("/")
		await page.locator("html[data-shape]").waitFor()
		const texts = await page.locator("#clothing, #cars").evaluateAll(items => items.flatMap(item => [...item.querySelectorAll("h2, h3, p")].map(text => text.textContent.trim())))
		for (const stop of [5, 6]) expect(await expectNoShape(page, `rest at ${stop}`, stop, stop, texts)).toBeGreaterThan(1)
	})
}

// The box of everything the shape has drawn, in pixels. The page is hidden, so everything that is not the page color is the shape.
const getShapeBox = async page => {
	const { data, info } = await sharp(await page.screenshot()).raw().toBuffer({ resolveWithObject: true })
	const { width, height, channels } = info
	const isShape = index => [0, 1, 2].some(channel => Math.abs(data[index + channel] - data[channel]) > 6)
	let [left, top, right, bottom] = [width, height, -1, -1]
	for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
		if (!isShape((y * width + x) * channels)) continue
		left = Math.min(left, x)
		right = Math.max(right, x)
		top = Math.min(top, y)
		bottom = Math.max(bottom, y)
	}
	return { left, top, right, bottom, width, height }
}

for (const size of [...narrowSizes, { width: 820, height: 1180 }]) {
	test(`the shape stays in view and moves along with the scroll from Clothing to Cars at ${size.width}×${size.height}`, async ({ page }) => {
		test.skip((page.viewportSize().width === 390) !== (size.width === 390), "is for the other project")
		test.slow()
		await page.setViewportSize(size)
		await page.goto("/")
		await page.locator("html[data-shape]").waitFor()
		await page.addStyleTag({ content: "header, main { opacity: 0 }" })
		let last
		let steps = 0
		for (let progress = 5; progress <= 6.001; progress += .02) {
			await goToProgress(page, Math.round(progress * 100) / 100)
			const box = await getShapeBox(page)
			const at = progress.toFixed(2)
			// it stays a normal size: no small swatch in a corner
			expect.soft(box.right - box.left, `width at ${at}`).toBeGreaterThan(box.width * .25)
			// the whole shape is on the screen: nothing of it touches the top or the bottom (the car is wider than the cloth)
			expect.soft(box.right, `a shape at ${at}`).toBeGreaterThan(0)
			expect.soft(box.top, `top at ${at}`).toBeGreaterThan(0)
			expect.soft(box.bottom, `bottom at ${at}`).toBeLessThan(box.height - 1)
			if (last) {
				// a step of the scroll is 2% of a stop, the shape moves at most this part of the screen
				for (const side of ["top", "bottom"])
					expect.soft(Math.abs(box[side] - last[side]) / box.height, `${side} at ${at}`).toBeLessThanOrEqual(.15)
				for (const side of ["left", "right"])
					expect.soft(Math.abs(box[side] - last[side]) / box.width, `${side} at ${at}`).toBeLessThanOrEqual(.3)
			}
			// At 195 wide the text already lies over the cloth at rest (as before this task), so the shape has no room to
			// leave it smoothly: its first step is not measured.
			last = size.width < 250 && progress < 5.01 ? undefined : box
			steps++
		}
		expect(steps).toBeGreaterThan(40)
	})
}

// The shape at rest at Music, in the middle of the screen: wave and equalizer both whole in view. The text of Other interests
// is next to it or above it, so where it has no room (the shape has to keep clear of the heading) the middle is not reached.
const centredSizes = [
	{ width: 1440, height: 900 }, { width: 1280, height: 600 }, { width: 390, height: 844 }, { width: 820, height: 1180 },
	{ width: 800, height: 600 }
]

for (const size of centredSizes) {
	for (const view of ["wave", "equalizer"]) {
		test(`the ${view} at Music is whole in view and in the middle at ${size.width}×${size.height}`, async ({ page }) => {
			test.skip((page.viewportSize().width === 390) !== (size.width === 390), "is for the other project")
			await page.setViewportSize(size)
			await page.goto("/")
			await page.locator("html[data-shape]").waitFor()
			if (view === "equalizer") await page.evaluate(() => document.querySelector(".music-view [value='equalizer']").click())
			await page.addStyleTag({ content: "header, main, .scroll-line { opacity: 0 }" })
			await goToProgress(page, 4)
			// the change to the equalizer is done
			await page.waitForTimeout(1200)
			const box = await getShapeBox(page)
			expect(box.top, "the top is in view").toBeGreaterThan(1)
			expect(box.bottom, "the bottom is in view").toBeLessThan(box.height - 2)
			// in the middle of the screen, or as low as the text allows: the shape stays clear of the heading
			const headingTop = await page.locator("#interests").evaluate(item => item.getBoundingClientRect().top)
			const middle = (box.top + box.bottom) / 2
			const target = Math.min(box.height / 2, headingTop - 24 - (box.bottom - box.top) / 2)
			console.log(`${view} ${size.width}x${size.height}: ${box.top}-${box.bottom}, middle ${middle}, target ${target}, heading ${headingTop}`)
			expect(Math.abs(middle - target) / box.height, "its middle is the middle of the screen, or the middle of the room above the text").toBeLessThanOrEqual(.05)
			expect(box.bottom, "above the heading").toBeLessThanOrEqual(headingTop)
		})
	}
}
