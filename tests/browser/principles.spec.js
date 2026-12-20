import { test, expect } from "@playwright/test"
import sharp from "sharp"
import { goToProgress } from "./go-to.js"
import { principles } from "../../src/data/principles.js"

const getColumns = page => page.locator(".principle").evaluateAll(items => new Set(items.map(item => Math.round(item.getBoundingClientRect().left))).size)

// the number of columns the principles are in: 4 at 1440, 2 at 820 and 1 at 390
const columnsAt = { 1440: 4, 820: 2, 390: 1 }

test("the four principles are headings below How I build, and the letters are decoration", async ({ page }) => {
	await page.goto("/")
	const heading = page.getByRole("heading", { level: 3, name: "How I build" })
	await expect(heading).toBeVisible()
	const names = page.getByRole("heading", { level: 4 })
	await expect(names).toHaveText(principles.map(({ name }) => name))
	for (const { name, text } of principles) {
		await expect(page.getByRole("heading", { level: 4, name, exact: true })).toBeVisible()
		await expect(page.locator(".principle", { hasText: text })).toBeVisible()
	}
	await expect(page.locator(".principle-letters")).toHaveCount(4)
	expect(await page.locator(".principle-letters").evaluateAll(items => items.map(item => item.ariaHidden))).toEqual(["true", "true", "true", "true"])
	// the letters are not in the name of the heading
	for (const { name, letters } of principles) await expect(page.getByRole("heading", { level: 4, name: letters + name })).toHaveCount(0)
	// below the list of Tech stack, in the same section
	const [list, how] = await Promise.all([page.locator("#stack .group ul").last().boundingBox(), heading.boundingBox()])
	expect(how.y).toBeGreaterThan(list.y + list.height)
	await expect(page.locator("#stack .principle")).toHaveCount(4)
})

for (const [width, columns] of Object.entries(columnsAt)) {
	for (const javaScriptEnabled of [true, false]) {
		test(`the principles are in ${columns} column(s) at ${width} wide${javaScriptEnabled ? "" : " without JavaScript"}`, async ({ browser }) => {
			const context = await browser.newContext({ viewport: { width: Number(width), height: 900 }, javaScriptEnabled })
			const page = await context.newPage()
			await page.goto("/")
			await expect(page.locator(".principle").first()).toBeVisible()
			expect(await getColumns(page)).toBe(columns)
			// nothing is wider than the screen
			expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
			await context.close()
		})
	}
}

// the section is higher with the principles, so the line of Tech stack has more text to pass on its way to Music
for (const size of [{ width: 1440, height: 900 }, { width: 820, height: 1180 }, { width: 390, height: 844 }]) {
	test(`the shape touches no text between Tech stack and Music at ${size.width} wide`, async ({ page }) => {
		// the phone project (with touch) has its own size, the other one the two wider sizes
		test.skip((page.viewportSize().width === 390) !== (size.width === 390), "is for the other project")
		test.slow()
		await page.setViewportSize(size)
		await page.goto("/")
		await page.locator("html[data-shape]").waitFor()
		// not visibility: that is how the page itself hides text
		await page.addStyleTag({ content: "header, main { opacity: 0 }" })
		let checked = 0
		for (let progress = 3; progress <= 4; progress += .1) {
			await goToProgress(page, Math.round(progress * 100) / 100)
			const boxes = await page.evaluate(() => {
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
			for (const { name, ...clip } of boxes) {
				checked++
				// text with a shape behind it has more than one color when the text itself is invisible
				const { channels } = await sharp(await page.screenshot({ clip })).stats()
				expect.soft(Math.max(...channels.map(({ stdev }) => stdev)), `shape behind "${name}" at ${progress.toFixed(2)}`).toBe(0)
			}
		}
		expect(checked).toBeGreaterThan(10)
	})
}
