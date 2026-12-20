import { test, expect } from "@playwright/test"

const names = ["intro", "about", "work-first", "work-last", "stack", "music", "clothing", "cars", "contact"]

const goTo = async (page, name) => {
	await page.locator(`[data-stop="${name}"]`).evaluate(item => {
		const box = item.getBoundingClientRect()
		scrollTo({ top: scrollY + box.top + box.height / 2 - innerHeight / 2, behavior: "instant" })
	})
	const index = names.indexOf(name)
	await page.waitForFunction(index => {
		const { resting, progress } = document.querySelector(".shape").dataset
		return resting === "true" && Math.abs(progress - index) < .05
	}, index)
}

const collectErrors = page => {
	const errors = []
	page.on("pageerror", error => errors.push(error.message))
	page.on("console", message => message.type() === "error" && errors.push(message.text()))
	return errors
}

// keeps the first progress the shape is drawn with, before anything else happens
const recordFirstProgress = page => page.addInitScript(() => {
	new MutationObserver((records, observer) => {
		const canvas = records.find(({ attributeName }) => attributeName === "data-progress")?.target
		if (!canvas) return
		window.firstProgress = Number(canvas.dataset.progress)
		observer.disconnect()
	}).observe(document, { subtree: true, attributes: true, attributeFilter: ["data-progress"] })
})

const expectPageWithoutShape = async page => {
	await expect(page.locator(".shape")).toBeHidden()
	await expect(page.locator("html")).not.toHaveAttribute("data-shape")
	await expect(page.locator(".project-media img")).toHaveCount(8)
	for (const image of await page.locator(".project-media img").all()) await expect(image).toBeVisible()
}

test("visits every stop", async ({ page }) => {
	const errors = collectErrors(page)
	await page.goto("/")
	await expect(page.locator("html")).toHaveAttribute("data-shape", "running")
	await expect(page.locator(".shape")).toBeVisible()
	for (const name of names) await goTo(page, name)
	expect(errors).toEqual([])
})

test("starts at the right form when opened halfway", async ({ page }) => {
	await recordFirstProgress(page)
	await page.goto("/#music")
	await page.waitForFunction(() => window.firstProgress !== undefined)
	expect(await page.evaluate(() => window.firstProgress)).toBeGreaterThanOrEqual(4.5)
	expect(await page.locator("#music").evaluate(item => Math.abs(item.getBoundingClientRect().top))).toBeLessThan(2)
})

test("starts at the right form when reloaded halfway", async ({ page }) => {
	await recordFirstProgress(page)
	await page.goto("/")
	await goTo(page, "clothing")
	const before = await page.evaluate(() => scrollY)
	await page.reload()
	await page.waitForFunction(() => document.querySelector(".shape").dataset.resting === "true")
	expect(await page.evaluate(() => window.firstProgress)).toBeGreaterThan(5.5)
	expect(Math.abs(await page.evaluate(() => scrollY) - before)).toBeLessThan(2)
})

test("keeps what the visitor is reading in place when the shape starts later", async ({ page }) => {
	let startShape
	const isReading = new Promise(resolve => startShape = resolve)
	await page.route("**/_astro/*.js", async route => {
		await isReading
		await route.continue()
	})
	await page.goto("/", { waitUntil: "commit" })
	const heading = page.locator("#clothing h2")
	// the text is in the middle of the screen before the shape runs
	await heading.evaluate(item => item.scrollIntoView({ block: "center" }))
	const top = () => heading.evaluate(item => item.getBoundingClientRect().top)
	const before = await top()
	startShape()
	await expect(page.locator("html")).toHaveAttribute("data-shape", "running")
	await page.waitForFunction(() => document.querySelector(".shape").dataset.resting)
	expect(Math.abs(await top() - before)).toBeLessThan(2)
})

test("stays at the top when the page opens normally", async ({ page }) => {
	await page.goto("/")
	await expect(page.locator("html")).toHaveAttribute("data-shape", "running")
	expect(await page.evaluate(() => scrollY)).toBe(0)
})

test("stands still with reduced motion", async ({ page }) => {
	await page.emulateMedia({ reducedMotion: "reduce" })
	await page.goto("/")
	await goTo(page, "music")
	const first = await page.screenshot()
	const second = await page.screenshot()
	expect(second.equals(first)).toBe(true)
})

test("follows the theme, also with reduced motion", async ({ page }) => {
	await page.emulateMedia({ colorScheme: "light", reducedMotion: "reduce" })
	await page.goto("/")
	await goTo(page, "contact")
	// the canvas itself, not the page around it: it is read right after a draw of its own
	const readShape = () => page.evaluate(() => new Promise(resolve => {
		dispatchEvent(new Event("resize"))
		requestAnimationFrame(() => resolve(document.querySelector(".shape").toDataURL()))
	}))
	const light = await readShape()
	await page.emulateMedia({ colorScheme: "dark" })
	const dark = await readShape()
	expect(dark).not.toBe(light)
	await page.getByRole("button", { name: "Light mode" }).click()
	expect(await readShape()).toBe(light)
})

test("works without WebGL2", async ({ page }) => {
	const errors = collectErrors(page)
	await page.addInitScript(() => HTMLCanvasElement.prototype.getContext = () => null)
	await page.goto("/")
	await expectPageWithoutShape(page)
	// no empty half of the screen where the shape would be
	for (const section of await page.locator(".right").all()) {
		const [left, right] = await section.evaluate(item => [getComputedStyle(item).paddingLeft, getComputedStyle(item).paddingRight])
		expect(left).toBe(right)
	}
	expect(errors).toEqual([])
})

test("works when a shader doesn't compile, and says so in the console", async ({ page }) => {
	const errors = collectErrors(page)
	await page.addInitScript(() => {
		const { shaderSource } = WebGL2RenderingContext.prototype
		WebGL2RenderingContext.prototype.shaderSource = function (shader, source) {
			shaderSource.call(this, shader, `${source} broken`)
		}
	})
	await page.goto("/")
	await expect.poll(() => errors.length).toBe(1)
	expect(errors[0]).toContain("ERROR")
	await expectPageWithoutShape(page)
})
