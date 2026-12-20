import { expect } from "@playwright/test"

// the stops of the shape, in the order of the page
export const names = ["intro", "about", "work", "stack", "music", "clothing", "cars", "contact"]

const waitForProgress = (page, progress) => page.waitForFunction(progress => {
	const { resting, progress: current } = document.querySelector(".shape").dataset
	return resting === "true" && Math.abs(current - progress) < .006
}, progress)

// the font moves the text when it loads, after the place to scroll to is chosen
const waitForLayout = page => page.evaluate(() => document.fonts.ready)

// The scroll position of every stop, in pixels. Cars is longer than the screen: its stop is where its hold starts.
const getStopTops = page => page.locator("[data-stop]").evaluateAll(items => items.map(item => {
	const { top, height } = item.getBoundingClientRect()
	return scrollY + top + (item.querySelector(".pinned") ? 0 : (height - innerHeight) / 2)
}))

const scrollTo = (page, top) => page.evaluate(top => window.scrollTo({ top, behavior: "instant" }), top)

// scrolls and doesn't wait for the shape
export const jumpTo = async (page, name) => {
	await waitForLayout(page)
	await scrollTo(page, (await getStopTops(page))[names.indexOf(name)])
}

export const goTo = async (page, name) => {
	await jumpTo(page, name)
	await waitForProgress(page, names.indexOf(name))
}

// also between two stops, for example 1.5
const scrollToProgress = async (page, progress) => {
	await waitForLayout(page)
	const tops = await getStopTops(page)
	const from = Math.floor(progress)
	await scrollTo(page, tops[from] + (tops[from + 1] - tops[from]) * (progress - from))
}

// to a moment of the burnout, from 0 to 1
export const goToAmount = async (page, amount) => {
	await waitForLayout(page)
	const hold = await page.locator("#cars").evaluate((section, amount) => {
		const hold = section.offsetHeight - section.querySelector(".pinned").offsetHeight
		window.scrollTo({ top: scrollY + section.getBoundingClientRect().top + hold * amount, behavior: "instant" })
		return hold
	}, amount)
	// the page rests on whole pixels
	const margin = Math.max(.003, 1.5 / hold)
	await page.waitForFunction(([amount, margin]) =>
		Math.abs(document.querySelector(".shape").dataset.burnout - amount) < margin, [amount, margin])
	// after a resize the last frame can be of the old size
	await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))))
}

export const goToProgress = async (page, progress) => {
	await scrollToProgress(page, progress)
	await waitForProgress(page, progress)
}

// With reduced motion the shape is always at a stop, so its progress is never the one of the page. It is drawn once, in
// the frame of the scroll event: the second frame after the scroll is always later.
export const goToProgressWithoutMotion = async (page, progress) => {
	await scrollToProgress(page, progress)
	await page.evaluate(async () => {
		for (let count = 0; count < 2; count++) await new Promise(requestAnimationFrame)
	})
	expect(await page.locator(".shape").evaluate(canvas => Number(canvas.dataset.progress) % 1)).toBe(0)
}

export const collectErrors = page => {
	const errors = []
	page.on("pageerror", error => errors.push(error.message))
	page.on("console", message => message.type() === "error" && errors.push(message.text()))
	return errors
}

// Work without the shape: four projects below each other with image, text and links, and no buttons
export const expectPlainList = async page => {
	await expect(page.locator(".project")).toHaveCount(4)
	// as wide as the page allows, also before an image has loaded
	const widths = await page.locator(".project-media").evaluateAll(items => items.map(item => [item.clientWidth, item.closest("#work").clientWidth]))
	for (const [media, section] of widths) expect(media).toBeGreaterThan(section * .7)
	const tops = []
	for (const project of await page.locator(".project").all()) {
		await expect(project.locator(".project-media img")).toBeVisible()
		await expect(project.getByRole("heading", { level: 3 })).toBeVisible()
		for (const text of await project.locator(".project-text p").all()) await expect(text).toBeVisible()
		await expect(project.getByRole("link", { name: /^GitHub/ })).toBeVisible()
		tops.push((await project.boundingBox()).y)
	}
	for (let index = 1; index < 4; index++) expect(tops[index]).toBeGreaterThan(tops[index - 1] + 100)
	await expect(page.locator("#work button:visible")).toHaveCount(0)
	// a video that has played would cover the image with its last frame
	await expect(page.locator("#work video:visible")).toHaveCount(0)
}

// The boxes of the lines of all text that the visitor can see. Not of the elements: those are often wider.
export const getTextBoxes = page => page.evaluate(() => {
	const boxes = []
	const walker = document.createTreeWalker(document.querySelector("main"), NodeFilter.SHOW_TEXT)
	while (walker.nextNode()) {
		const { currentNode: text } = walker
		if (!text.data.trim() || !text.parentElement.checkVisibility({ visibilityProperty: true })) continue
		const range = document.createRange()
		range.selectNodeContents(text)
		for (const { left, top, right, bottom } of range.getClientRects()) {
			const [x, y] = [Math.max(left, 0), Math.max(top, 0)]
			const [width, height] = [Math.min(right, innerWidth) - x, Math.min(bottom, innerHeight) - y]
			if (width >= 1 && height >= 1) boxes.push({ name: text.data.trim(), x, y, width, height })
		}
	}
	return boxes
})
