import { test, expect } from "@playwright/test"
import { makeWav } from "./wav.js"

const nextFrames = page => page.evaluate(async () => {
	for (let count = 0; count < 3; count++) await new Promise(requestAnimationFrame)
})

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

// the boxes of all visible text in the page
const getTexts = page => page.evaluate(() => {
	const boxes = []
	const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT)
	while (walker.nextNode()) {
		const node = walker.currentNode
		const parent = node.parentElement
		if (!node.textContent.trim() || !parent.checkVisibility({ opacityProperty: true, visibilityProperty: true })) continue
		if (parent.closest("script, style, canvas")) continue
		const range = document.createRange()
		range.selectNodeContents(node)
		for (const { left, top, right, bottom } of range.getClientRects()) if (right > left && bottom > top) boxes.push({ left, top, right, bottom, text: node.textContent.trim().slice(0, 30) })
	}
	return boxes
})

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

	test("play has a thin border around its icon only, in the text color, and no background", async ({ page }) => {
		await openMusic(page)
		const button = page.locator(".play")
		await expectCalm(page, button)
		for (const scheme of ["light", "dark"]) {
			await page.emulateMedia({ colorScheme: scheme })
			const style = await button.evaluate(item => {
				const disc = getComputedStyle(item.querySelector(".play-icon"))
				const label = getComputedStyle(item.querySelector(".play-label"))
				return {
					text: getComputedStyle(document.body).color, discColor: disc.color, label: label.color,
					background: disc.backgroundColor, buttonBackground: getComputedStyle(item).backgroundColor,
					borders: [disc.borderTopWidth, disc.borderRightWidth, disc.borderBottomWidth, disc.borderLeftWidth],
					borderColors: [disc.borderTopColor, disc.borderRightColor, disc.borderBottomColor, disc.borderLeftColor],
					borderStyle: disc.borderTopStyle, labelBorder: label.borderTopWidth, icon: getComputedStyle(item.querySelector(".icon-play")).fill
				}
			})
			expect(style.background, scheme).toBe("rgba(0, 0, 0, 0)")
			expect(style.buttonBackground, scheme).toBe("rgba(0, 0, 0, 0)")
			expect(style.borders, scheme).toEqual(["1px", "1px", "1px", "1px"])
			expect(style.borderStyle, scheme).toBe("solid")
			expect(style.borderColors, scheme).toEqual(Array(4).fill(style.text))
			expect(style.discColor, scheme).toBe(style.text)
			expect(style.icon, scheme).toBe(style.text)
			expect(style.label, scheme).toBe(style.text)
			expect(style.labelBorder, scheme).toBe("0px")
		}
	})

	test("play has the right icon in both states", async ({ page }) => {
		await openMusic(page)
		const button = page.locator(".play")
		await expect(button.locator(".play-icon")).toBeVisible()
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
