import { test, expect } from "@playwright/test"
import { expectPlainList } from "./go-to.js"

// The total layout shift from the start of the load until the shape runs and the fonts are ready, as Lighthouse counts it
const measureShift = async (page, url = "/") => {
	await page.addInitScript(() => {
		window.layoutShift = 0
		new PerformanceObserver(list => {
			for (const entry of list.getEntries()) if (!entry.hadRecentInput) window.layoutShift += entry.value
		}).observe({ type: "layout-shift", buffered: true })
	})
	// the scripts come late, as on a slow connection or phone: the page is drawn before the shape starts
	await page.route("**/*.js", route => new Promise(resolve => setTimeout(() => resolve(route.continue()), 800)))
	await page.goto(url)
	await page.locator("html[data-shape='running']").waitFor()
	await page.evaluate(() => document.fonts.ready)
	// a shift is reported in the frame after it happens
	await page.evaluate(() => new Promise(resolve => setTimeout(() => requestAnimationFrame(() => requestAnimationFrame(resolve)), 500)))
	return page.evaluate(() => window.layoutShift)
}

for (const size of [{ width: 1440, height: 900 }, { width: 390, height: 844 }]) {
	test(`the page does not shift while it loads at ${size.width}×${size.height}`, async ({ page }) => {
		test.skip((page.viewportSize().width === 390) !== (size.width === 390), "is for the other project")
		await page.setViewportSize(size)
		expect(await measureShift(page)).toBeLessThan(.1)
	})
}

test("the page has the layout of the shape before the shape starts, and the shape takes over from it", async ({ page }) => {
	// the module of the shape is held back
	await page.route("**/*.js", route => new Promise(resolve => setTimeout(() => resolve(route.continue()), 1500)))
	await page.goto("/", { waitUntil: "commit" })
	await page.locator("#about").waitFor({ state: "attached" })
	await expect(page.locator("html")).not.toHaveAttribute("data-shape", "running")
	await expect(page.locator("html")).toHaveAttribute("data-shape-early", "")
	expect(await page.evaluate(() => getComputedStyle(document.querySelector("#about")).minHeight)).not.toBe("0px")
	await page.locator("html[data-shape='running']").waitFor()
	await expect(page.locator("html")).not.toHaveAttribute("data-shape-early", "")
})

test.describe("without WebGL2", () => {
	test("the page keeps its plain layout while the script is late, when the browser has no WebGL2", async ({ page }) => {
		await page.addInitScript(() => { delete window.WebGL2RenderingContext })
		await page.route("**/*.js", route => new Promise(resolve => setTimeout(() => resolve(route.continue()), 800)))
		await page.goto("/", { waitUntil: "commit" })
		await page.locator("#about").waitFor({ state: "attached" })
		await expect(page.locator("html")).not.toHaveAttribute("data-shape-early", "")
		expect(await page.evaluate(() => getComputedStyle(document.querySelector("#about")).minHeight)).toBe("0px")
	})

	test("the page falls back to plain when the context can't be made", async ({ page }) => {
		await page.addInitScript(() => {
			const { getContext } = HTMLCanvasElement.prototype
			HTMLCanvasElement.prototype.getContext = function(type, ...rest) {
				return type === "webgl2" ? null : getContext.call(this, type, ...rest)
			}
		})
		await page.goto("/")
		await expect(page.locator("html")).not.toHaveAttribute("data-shape", "running")
		await expect(page.locator("html")).not.toHaveAttribute("data-shape-early", "")
		expect(await page.evaluate(() => getComputedStyle(document.querySelector("#about")).minHeight)).toBe("0px")
		await expectPlainList(page)
	})
})
