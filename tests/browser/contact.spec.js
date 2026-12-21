import { test, expect } from "@playwright/test"

test("Contact follows Cars directly, without an empty distance in between, while the shape runs", async ({ page }) => {
	await page.goto("/")
	await page.locator("html[data-shape='running']").waitFor()
	await page.evaluate(() => document.fonts.ready)
	const gap = await page.evaluate(() => document.querySelector("#contact").getBoundingClientRect().top - document.querySelector("#cars").getBoundingClientRect().bottom)
	expect(gap).toBe(0)
	// the other sections keep their distance
	const gaps = await page.evaluate(() => [...document.querySelectorAll("main > section")].slice(1).map((item, index) =>
		[item.id, Math.round((item.getBoundingClientRect().top - item.previousElementSibling.getBoundingClientRect().bottom) / innerHeight * 100)]))
	expect(Object.fromEntries(gaps)).toMatchObject({ about: 70, work: 52, stack: 70, music: 70, clothing: 70, cars: 70, contact: 0 })
})
