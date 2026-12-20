import { expect } from "@playwright/test"

// the stops of the shape, in the order of the page
export const names = ["intro", "about", "work", "stack", "music", "clothing", "cars", "contact"]

const waitForProgress = (page, progress) => page.waitForFunction(progress => {
	const { resting, progress: current } = document.querySelector(".shape").dataset
	return resting === "true" && Math.abs(current - progress) < .006
}, progress)

// the font moves the text when it loads, after the place to scroll to is chosen
const waitForLayout = page => page.evaluate(() => document.fonts.ready)

export const goTo = async (page, name) => {
	await waitForLayout(page)
	await page.locator(`[data-stop="${name}"]`).evaluate(item => {
		const box = item.getBoundingClientRect()
		scrollTo({ top: scrollY + box.top + box.height / 2 - innerHeight / 2, behavior: "instant" })
	})
	await waitForProgress(page, names.indexOf(name))
}

// also between two stops, for example 1.5
const scrollToProgress = async (page, progress) => {
	await waitForLayout(page)
	await page.locator("[data-stop]").evaluateAll((items, progress) => {
		const centers = items.map(item => {
			const box = item.getBoundingClientRect()
			return scrollY + box.top + box.height / 2
		})
		const from = Math.floor(progress)
		const middle = centers[from] + (centers[from + 1] - centers[from]) * (progress - from)
		scrollTo({ top: middle - innerHeight / 2, behavior: "instant" })
	}, progress)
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
		await expect(project.locator("img")).toBeVisible()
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
