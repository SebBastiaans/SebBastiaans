import { test, expect } from "@playwright/test"

test("remembers the chosen theme", async ({ page }) => {
	await page.emulateMedia({ colorScheme: "light" })
	await page.goto("/")
	await page.getByRole("button", { name: "Dark mode" }).click()
	await page.reload()
	await expect(page.locator("html")).toHaveAttribute("data-theme", "dark")
	await expect(page.getByRole("button", { name: "Light mode" })).toBeVisible()
})

test("a dark device without a stored choice offers light mode", async ({ page }) => {
	await page.emulateMedia({ colorScheme: "dark" })
	await page.goto("/")
	await expect(page.getByRole("button", { name: "Light mode" })).toBeVisible()
	await expect(page.getByRole("button", { name: "Dark mode" })).toBeHidden()
})

test("clicking the toggle fires themechange on document", async ({ page }) => {
	await page.emulateMedia({ colorScheme: "light" })
	await page.goto("/")
	const themeChange = page.evaluate(() => new Promise(resolve =>
		document.addEventListener("themechange", event => resolve(event.detail.theme), { once: true })))
	await page.getByRole("button", { name: "Dark mode" }).click()
	expect(await themeChange).toBe("dark")
})

test.describe("without JavaScript", () => {
	test.use({ javaScriptEnabled: false })
	test("has a heading and no dead buttons", async ({ page }) => {
		await page.goto("/")
		await expect(page.getByRole("heading", { level: 1, name: "Seb Bastiaans" })).toBeVisible()
		await expect(page.getByRole("button")).toHaveCount(0)
		await expect(page.locator("button:not([hidden])")).toHaveCount(0)
		await expect(page.locator(".my-world")).toBeHidden()
		await expect(page.locator(".project-media img")).toHaveCount(8)
		for (const image of await page.locator(".project-media img").all()) await expect(image).toBeVisible()
		await expect(page.locator(".project").getByRole("link", { name: /GitHub/ })).toHaveCount(8)
	})
})

test("shows all work and interests", async ({ page }) => {
	await page.goto("/")
	await expect(page.locator(".project")).toHaveCount(8)
	for (const name of ["About", "Work", "Tech stack", "Music", "Clothing", "Cars", "Contact"])
		await expect(page.getByRole("heading", { level: 2, name, exact: true })).toBeVisible()
	expect(await page.locator("[data-stop]").evaluateAll(all => all.map(item => item.dataset.stop))).toEqual(
		["intro", "about", "work-first", "work-last", "stack", "music", "clothing", "cars", "contact"])
})

test("never scrolls sideways", async ({ page }) => {
	await page.goto("/")
	expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0)
})

test("the work stops are the media of the first and last project", async ({ page }) => {
	await page.goto("/")
	await expect(page.locator(".project").first().locator(".project-media")).toHaveAttribute("data-stop", "work-first")
	await expect(page.locator(".project").last().locator(".project-media")).toHaveAttribute("data-stop", "work-last")
})

test("the contact links and the theme toggle are in Contact", async ({ page }) => {
	await page.goto("/")
	const contact = page.locator("#contact")
	for (const name of ["Instagram", "GitHub", "LinkedIn", "WhatsApp"])
		await expect(contact.getByRole("link", { name })).toBeVisible()
	await expect(contact.getByRole("button", { name: /mode$/ })).toBeVisible()
})

test("the pause button stops and starts the videos", async ({ page }) => {
	await page.goto("/")
	const toggle = page.getByRole("button", { name: /videos$/ })
	await expect(toggle).toBeVisible()
	await expect(toggle).toHaveText("Pause videos")
	await toggle.click()
	await expect(toggle).toHaveText("Play videos")
})

test("videos start paused with reduced motion", async ({ page }) => {
	await page.emulateMedia({ reducedMotion: "reduce" })
	await page.goto("/")
	await expect(page.getByRole("button", { name: /videos$/ })).toHaveText("Play videos")
})

test("videos pause when reduced motion is switched on while the page is open", async ({ page }) => {
	await page.goto("/")
	const toggle = page.getByRole("button", { name: /videos$/ })
	const video = page.locator(".project-media video").first()
	await video.scrollIntoViewIfNeeded()
	await expect.poll(() => video.evaluate(item => item.paused)).toBe(false)
	await page.emulateMedia({ reducedMotion: "reduce" })
	await expect(toggle).toHaveText("Play videos")
	await expect.poll(() => page.locator(".project-media video").evaluateAll(all => all.every(item => item.paused))).toBe(true)
})

test("the song has an audio element, a play button that JavaScript shows and an Apple Music link", async ({ page }) => {
	await page.goto("/")
	// the song is looked up at build time: without internet the page builds without it
	test.skip(await page.locator("#music audio").count() === 0, "built without the song")
	await expect(page.locator("#music audio")).toHaveCount(1)
	await expect(page.locator("#music .play")).toBeVisible()
	await expect(page.locator("#music a[href*='music.apple.com']")).toBeVisible()
})
