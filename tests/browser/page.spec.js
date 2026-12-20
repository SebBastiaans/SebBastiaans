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
	})
})
