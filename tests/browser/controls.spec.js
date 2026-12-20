import { test, expect } from "@playwright/test"
import { REST } from "../../src/shape/scroll.js"
import { getGlobeOnScreen } from "./globe-place.js"
import { makeWav } from "./wav.js"

const nextFrames = page => page.evaluate(async () => {
	for (let count = 0; count < 3; count++) await new Promise(requestAnimationFrame)
})

// waits until the shape has stopped moving, then returns its progress
const settle = async page => {
	await nextFrames(page)
	await page.waitForFunction(() => {
		const progress = Number(document.querySelector(".shape").dataset.progress)
		const same = Math.abs(progress - window.lastProgress) < 1e-4
		window.lastProgress = progress
		return same
	}, null, { polling: "raf" })
	return page.evaluate(() => Number(document.querySelector(".shape").dataset.progress))
}

const openPage = async page => {
	await page.goto("/")
	await page.locator("html[data-shape]").waitFor()
	await page.evaluate(() => document.fonts.ready)
}

const getBox = (page, selector) => page.locator(selector).evaluate(item => {
	const { left, top, right, bottom } = item.getBoundingClientRect()
	return { left, top, right, bottom }
})

const overlaps = (one, other) => one.left < other.right && one.right > other.left && one.top < other.bottom && one.bottom > other.top

// the part of a box that lies in a circle's square isn't enough: the nearest point of the box to the middle
const getGap = ({ left, top, right, bottom }, { x, y, radius }) =>
	Math.hypot(Math.max(left - x, 0, x - right), Math.max(top - y, 0, y - bottom)) - radius

test.describe("My world", () => {
	test("never touches the globe", async ({ page }) => {
		test.setTimeout(120000)
		await openPage(page)
		const circle = getGlobeOnScreen(page)
		const height = page.viewportSize().height
		const end = await page.evaluate(() => document.querySelector("#work").offsetTop)
		for (let top = 0; top <= end; top += height * .05) {
			await page.evaluate(top => scrollTo({ top, behavior: "instant" }), top)
			const progress = await settle(page)
			// a fade takes a moment
			await page.waitForFunction(() => ["0", "1"].includes(getComputedStyle(document.querySelector(".my-world")).opacity))
			const isShown = await page.locator(".my-world").evaluate(item => item.checkVisibility({ opacityProperty: true, visibilityProperty: true }))
			if (!isShown) continue
			// the globe stands still at the intro while the button is there
			expect(progress).toBeLessThanOrEqual(REST)
			expect(getGap(await getBox(page, ".my-world"), circle), `at ${top}px`).toBeGreaterThan(2)
		}
	})

	test("sits at the bottom right of the globe", async ({ page }) => {
		await openPage(page)
		const { x, y, radius } = getGlobeOnScreen(page)
		const box = await getBox(page, ".my-world")
		expect((box.left + box.right) / 2).toBeGreaterThan(x)
		expect((box.top + box.bottom) / 2).toBeGreaterThan(y)
		expect(getGap(box, { x, y, radius })).toBeLessThanOrEqual(48)
		expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0)
		if (page.viewportSize().width < 800) {
			const padding = await page.evaluate(() => parseFloat(getComputedStyle(document.querySelector("#intro")).paddingRight))
			expect(Math.abs(page.viewportSize().width - padding - box.right)).toBeLessThan(2)
		}
	})

	test("leaves with the globe and comes back at the top", async ({ page }) => {
		await openPage(page)
		const button = page.locator(".my-world")
		await expect(button).toBeVisible()
		await page.evaluate(() => scrollTo({ top: innerHeight * 1.2, behavior: "instant" }))
		await settle(page)
		await expect(button).toBeHidden()
		await button.evaluate(item => item.focus())
		expect(await page.evaluate(() => document.activeElement.classList.contains("my-world"))).toBe(false)
		await page.evaluate(() => scrollTo({ top: 0, behavior: "instant" }))
		await settle(page)
		await expect(button).toBeVisible()
	})
})

test.describe("the scroll line", () => {
	// how much of the line is left, from 1 at the top to 0 at the bottom
	const getVisible = page => page.locator(".scroll-line").evaluate(line => {
		const match = /inset\(\s*([\d.]+)(%|px)/.exec(getComputedStyle(line).clipPath)
		const top = Number(match[1])
		return match[2] === "%" ? 1 - top / 100 : 1 - top / line.getBoundingClientRect().height
	})

	const scrollToShare = async (page, share) => {
		await page.evaluate(share => scrollTo({ top: (document.documentElement.scrollHeight - innerHeight) * share, behavior: "instant" }), share)
		await nextFrames(page)
	}

	const modes = [
		["with scroll-driven animations", async () => {}],
		["with a script only", page => page.addInitScript(() => {
			const supports = CSS.supports.bind(CSS)
			CSS.supports = (...rule) => String(rule[0]).includes("animation-timeline") ? false : supports(...rule)
		})],
		["with reduced motion", page => page.emulateMedia({ reducedMotion: "reduce" })]
	]

	for (const [name, prepare] of modes) {
		test(`shows how far the visitor is, ${name}`, async ({ page }) => {
			await prepare(page)
			await openPage(page)
			const line = page.locator(".scroll-line")
			await expect(line).toBeVisible()
			await expect(line).toHaveAttribute("aria-hidden", "true")
			const { width, height } = await line.evaluate(item => ({ width: item.getBoundingClientRect().width, height: item.getBoundingClientRect().height }))
			expect(width).toBe(2)
			const bottom = (await getBox(page, ".scroll-line")).bottom
			expect(await getVisible(page)).toBeCloseTo(1, 2)
			await scrollToShare(page, .5)
			expect(Math.abs(await getVisible(page) - .5)).toBeLessThan(.03)
			await scrollToShare(page, 1)
			expect(await getVisible(page)).toBeCloseTo(0, 2)
			// cut off at the top: the box stays in place
			expect((await getBox(page, ".scroll-line")).bottom).toBe(bottom)
			expect((await getBox(page, ".scroll-line")).bottom - (await getBox(page, ".scroll-line")).top).toBe(height)
			// and grows again
			await scrollToShare(page, 0)
			expect(await getVisible(page)).toBeCloseTo(1, 2)
		})
	}

	test("is as high as the screen asks", async ({ page }) => {
		await openPage(page)
		const box = await getBox(page, ".scroll-line")
		const expected = page.viewportSize().width < 800 ? 48 : 80
		expect(box.bottom - box.top).toBe(expected)
	})

	test("is not shown on paper or without JavaScript", async ({ browser, baseURL }) => {
		const context = await browser.newContext({ javaScriptEnabled: false })
		const page = await context.newPage()
		await page.goto(baseURL)
		// where the browser can link it to the scroll in CSS it needs no script, and elsewhere nothing shows it
		const supported = await page.evaluate(() => CSS.supports("animation-timeline: scroll()"))
		await expect(page.locator(".scroll-line")).toBeVisible({ visible: supported })
		await page.emulateMedia({ media: "print" })
		await expect(page.locator(".scroll-line")).toBeHidden()
		await context.close()
	})

	test("covers no text", async ({ page }) => {
		await openPage(page)
		const sizes = [[page.viewportSize().width, page.viewportSize().height]]
		if (page.viewportSize().width >= 800) sizes.push([820, 1180])
		else sizes.push([1440, 900])
		for (const [width, height] of sizes) {
			await page.setViewportSize({ width, height })
			await nextFrames(page)
			await expectNoTextUnderLine(page)
		}
		// text at 200%
		await page.addStyleTag({ content: "html { font-size: 200%; }" })
		await nextFrames(page)
		await expectNoTextUnderLine(page)
	})
})

// the boxes of all visible text in the page, except inside the elements of the selector
const getTexts = (page, except) => page.evaluate(except => {
	const boxes = []
	const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT)
	while (walker.nextNode()) {
		const node = walker.currentNode
		const parent = node.parentElement
		if (!node.textContent.trim() || !parent.checkVisibility({ opacityProperty: true, visibilityProperty: true })) continue
		if (parent.closest("script, style, canvas") || (except && parent.closest(except))) continue
		const range = document.createRange()
		range.selectNodeContents(node)
		for (const { left, top, right, bottom } of range.getClientRects()) if (right > left && bottom > top) boxes.push({ left, top, right, bottom, text: node.textContent.trim().slice(0, 30) })
	}
	return boxes
}, except)

// every visible text in the page, at every scroll position of a step of 40% of the screen
const expectNoTextUnderLine = async page => {
	const line = await getBox(page, ".scroll-line")
	const height = await page.evaluate(() => innerHeight)
	const length = await page.evaluate(() => document.documentElement.scrollHeight)
	for (let top = 0; top < length; top += height * .4) {
		await page.evaluate(top => scrollTo({ top, behavior: "instant" }), top)
		await nextFrames(page)
		for (const text of await getTexts(page)) expect(overlaps(text, line), `"${text.text}" at ${top}px`).toBe(false)
	}
}

test.describe("My world in a small window", () => {
	const sizes = [[1440, 400, 1], [820, 500, 1], [390, 500, 1], [390, 844, 2], [1440, 900, 2]]
	for (const [width, height, zoom] of sizes) {
		test(`stays in the screen and covers no text at ${width} × ${height}, text at ${zoom * 100}%`, async ({ page }, testInfo) => {
			test.skip(testInfo.project.name !== "wide", "sets its own sizes")
			await page.setViewportSize({ width, height })
			await page.goto("/")
			await page.addStyleTag({ content: `html { font-size: ${zoom * 100}%; }` })
			await page.locator("html[data-shape]").waitFor()
			await page.evaluate(() => document.fonts.ready)
			await nextFrames(page)
			const button = page.locator(".my-world")
			await expect(button).toBeVisible()
			const box = await getBox(page, ".my-world")
			expect(box.left).toBeGreaterThanOrEqual(0)
			expect(box.top).toBeGreaterThanOrEqual(0)
			expect(box.right).toBeLessThanOrEqual(width)
			expect(box.bottom).toBeLessThanOrEqual(height)
			for (const text of await getTexts(page, ".my-world")) expect(overlaps(text, box), `"${text.text}"`).toBe(false)
		})
	}
})

test.describe("the play and theme buttons", () => {
	const openMusic = async page => {
		await page.goto("/")
		test.skip(await page.locator("audio").count() === 0, "this build has no song")
		await page.route(await page.locator("audio").getAttribute("src"), route => route.fulfill({
			body: makeWav(20), contentType: "audio/wav", headers: { "access-control-allow-origin": "*" }
		}))
		await page.locator(".play").scrollIntoViewIfNeeded()
	}

	const expectCalm = async (page, button) => {
		const style = await button.evaluate(item => {
			const { borderTopWidth, borderRightWidth, borderBottomWidth, borderLeftWidth } = getComputedStyle(item)
			return { borders: [borderTopWidth, borderRightWidth, borderBottomWidth, borderLeftWidth], height: item.getBoundingClientRect().height }
		})
		expect(style.borders).toEqual(["0px", "0px", "0px", "0px"])
		expect(style.height).toBeGreaterThanOrEqual(44)
		// a key first, so the focus counts as the keyboard's
		await page.keyboard.press("Shift")
		await button.focus()
		const ring = await button.evaluate(item => { const { outlineStyle, outlineWidth } = getComputedStyle(item); return { outlineStyle, outlineWidth: parseFloat(outlineWidth) } })
		expect(ring.outlineStyle).not.toBe("none")
		expect(ring.outlineWidth).toBeGreaterThanOrEqual(2)
	}

	test("play has no border, a disc and the right icon in both states", async ({ page }) => {
		await openMusic(page)
		const button = page.locator(".play")
		await expectCalm(page, button)
		await expect(button.locator(".play-disc")).toBeVisible()
		await expect(button.locator(".icon-play")).toBeVisible()
		await expect(button.locator(".icon-pause")).toBeHidden()
		await button.click()
		await expect(button).toHaveAccessibleName("Pause")
		await expect(button.locator(".icon-pause")).toBeVisible()
		await expect(button.locator(".icon-play")).toBeHidden()
	})

	test("theme has no border and a circle that turns over", async ({ page }) => {
		await page.goto("/")
		const button = page.locator(".theme-toggle")
		await button.scrollIntoViewIfNeeded()
		await expectCalm(page, button)
		const circle = button.locator(".theme-circle")
		const getTurn = () => button.locator(".theme-circle").evaluate(item => getComputedStyle(item).rotate)
		await expect(button).toHaveAccessibleName(/Dark mode/)
		const before = await getTurn()
		await button.click()
		await expect(button).toHaveAccessibleName(/Light mode/)
		await expect.poll(getTurn).not.toBe(before)
		await expect(circle).toBeVisible()
	})

	test("the circle turns at once with reduced motion", async ({ page }) => {
		await page.emulateMedia({ reducedMotion: "reduce" })
		await page.goto("/")
		const button = page.locator(".theme-toggle")
		await button.scrollIntoViewIfNeeded()
		const getTurn = () => button.locator(".theme-circle").evaluate(item => getComputedStyle(item).rotate)
		const before = await getTurn()
		await button.click()
		expect(await getTurn()).not.toBe(before)
	})
})
