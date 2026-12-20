import { test, expect } from "@playwright/test"

test("remembers the chosen theme", async ({ page }) => {
	await page.emulateMedia({ colorScheme: "light" })
	await page.goto("/")
	await page.getByRole("button", { name: "Dark mode" }).click()
	await page.reload()
	await expect(page.locator("html")).toHaveAttribute("data-theme", "dark")
	await expect(page.getByRole("button", { name: "Light mode" })).toBeVisible()
})

test.describe("without JavaScript", () => {
	test.use({ javaScriptEnabled: false })
	test("has a heading and no dead buttons", async ({ page }) => {
		await page.goto("/")
		await expect(page.getByRole("heading", { level: 1, name: "Seb Bastiaans" })).toBeVisible()
		await expect(page.getByRole("button")).toHaveCount(0)
	})
})
