import { test, expect } from "@playwright/test"
import { goTo } from "./go-to.js"

// The colors of global.css, light and dark
const colors = {
	light: { page: "rgb(240, 240, 236)", text: "rgb(38, 42, 41)", soft: "rgb(93, 100, 97)", accent: "rgb(58, 100, 92)" },
	dark: { page: "rgb(21, 23, 22)", text: "rgb(233, 233, 227)", soft: "rgb(162, 168, 164)", accent: "rgb(79, 130, 120)" },
}

const getLuminance = color => {
	const [red, green, blue] = color.match(/[\d.]+/g).slice(0, 3).map(value => {
		const channel = Number(value) / 255
		return channel <= 0.03928 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4
	})
	return 0.2126 * red + 0.7152 * green + 0.0722 * blue
}

const getContrast = (first, second) => {
	const [lighter, darker] = [getLuminance(first), getLuminance(second)].sort((one, other) => other - one)
	return (lighter + 0.05) / (darker + 0.05)
}

const openPage = async page => {
	await page.goto("/")
	await page.locator("html[data-shape]").waitFor()
}

const openProject = async page => {
	await goTo(page, "work")
	await page.locator(".branch").first().click()
	await page.locator("html[data-landed]").waitFor()
	await expect(page.locator(".project-close").first()).toBeVisible()
	// until the fade is done the text has no opacity
	await expect(page.locator(".project-details .project-close").first()).toHaveCSS("opacity", "1")
}

// Every kind of link and button. line: the element has the line of the link, noRest: and no soft line at rest (the header)
const targets = [
	{ name: "the title in the header", line: "header > a", focus: "header > a", noRest: true },
	{ name: "a menu link", line: "header nav a >> nth=0", focus: "header nav a >> nth=0", noRest: true },
	{ name: "a link in Contact", line: "#contact li a >> nth=0", focus: "#contact li a >> nth=0" },
	{ name: "More on GitHub", line: ".work-more", focus: ".work-more" },
	{ name: "the Apple Music link", line: ".songs li a >> nth=1", focus: ".songs li a >> nth=1" },
	{ name: "a project name", line: ".branch >> nth=0 >> .link-line", focus: ".branch >> nth=0", work: true },
	{ name: "a link in an opened project", line: ".project-details a >> nth=0", focus: ".project-details a >> nth=0", open: true },
	{ name: "Close in an opened project", line: ".project-close:visible >> .link-line", focus: ".project-close:visible", open: true },
	{ name: "the play button", focus: ".play" },
	{ name: "the theme toggle", focus: ".theme-toggle" },
	{ name: "the Wave and Equalizer switch", focus: ".music-view input >> nth=1" },
	{ name: "the song choice", focus: ".songs input >> nth=1" },
]

const prepare = async (page, target) => {
	await openPage(page)
	if (target.open) await openProject(page)
	else if (target.work) await goTo(page, "work")
}

const getLocator = (page, selector) => {
	const [first, ...rest] = selector.split(" >> ")
	return rest.reduce((locator, part) => (part.startsWith("nth=") ? locator.nth(Number(part.slice(4))) : locator.locator(part)), page.locator(first))
}

const getLayers = (page, locator) =>
	locator.evaluate(item => {
		const { backgroundImage, backgroundSize } = getComputedStyle(item)
		return { image: backgroundImage, sizes: backgroundSize.split(", ") }
	})

for (const scheme of ["light", "dark"]) {
	const palette = colors[scheme]

	test.describe(`links, ${scheme}`, () => {
		test.use({ colorScheme: scheme })

		for (const target of targets.filter(item => item.line)) {
			test(`${target.name}: at rest ${target.noRest ? "no line" : "a 1px line in the soft color"}, on hover the accent line is drawn`, async ({ page }) => {
				await prepare(page, target)
				const line = getLocator(page, target.line)
				await line.scrollIntoViewIfNeeded()
				const rest = await getLayers(page, line)
				const restColor = await line.evaluate(item => getComputedStyle(item).color)
				// the accent line is not there yet, the soft one is 1px high and as wide as the text
				expect(rest.image).toContain(palette.soft)
				expect(rest.image).toContain(palette.accent)
				expect(rest.sizes[0]).toMatch(/^0(px)? 1px$/)
				if (target.noRest) expect(rest.sizes[1]).toMatch(/^0(px)? 1px$/)
				else expect(rest.sizes[1]).toBe("100% 1px")
				await line.hover()
				await page.waitForTimeout(600)
				const hovered = await getLayers(page, line)
				expect(hovered.sizes[0]).toBe("100% 1px")
				expect(hovered.sizes[1]).toMatch(/^0(px)? 1px$/)
				// the text neither moves nor changes its color
				expect(await line.evaluate(item => getComputedStyle(item).color)).toBe(restColor)
			})
		}

		for (const target of targets) {
			test(`${target.name}: the ring shows with the keyboard, in the accent color, rounded and in view`, async ({ page }) => {
				await prepare(page, target)
				const element = getLocator(page, target.focus)
				// a key first, so the focus counts as the keyboard's
				await page.keyboard.press("Shift")
				await element.focus()
				const moving = await element.evaluate(item => item.getAnimations().some(animation => animation.transitionProperty === "outline-offset"))
				expect(moving, "the ring moves in").toBe(true)
				await page.waitForTimeout(400)
				const ring = await element.evaluate(item => {
					const style = getComputedStyle(item)
					const box = item.getBoundingClientRect()
					const space = parseFloat(style.outlineOffset) + parseFloat(style.outlineWidth)
					const ringBox = { left: box.left - space, top: box.top - space, right: box.right + space, bottom: box.bottom + space }
					// the ring may not be cut off by something with overflow
					const clippedBy = []
					for (let parent = item.parentElement; parent; parent = parent.parentElement) {
						const { overflowX, overflowY } = getComputedStyle(parent)
						if (overflowX === "visible" && overflowY === "visible") continue
						const area = parent.getBoundingClientRect()
						if (ringBox.left < area.left || ringBox.right > area.right || ringBox.top < area.top || ringBox.bottom > area.bottom) clippedBy.push(parent.tagName + "." + parent.className)
					}
					// and not covered: the points just outside the element, and the middle
					const points = [
						[(box.left + box.right) / 2, (box.top + box.bottom) / 2],
						[box.left - 3, (box.top + box.bottom) / 2], [box.right + 3, (box.top + box.bottom) / 2],
						[(box.left + box.right) / 2, box.top - 3], [(box.left + box.right) / 2, box.bottom + 3],
					]
					const covering = points
						.map(([x, y]) => document.elementFromPoint(x, y))
						.filter(found => found && (found.closest("canvas, .shape") || (found.closest("header") && !item.closest("header"))))
						.map(found => found.tagName)
					return {
						style: style.outlineStyle, color: style.outlineColor, width: parseFloat(style.outlineWidth), offset: parseFloat(style.outlineOffset),
						radius: parseFloat(style.borderTopLeftRadius), page: getComputedStyle(document.body).backgroundColor,
						inView: ringBox.left >= 0 && ringBox.top >= 0 && ringBox.right <= innerWidth && ringBox.bottom <= innerHeight,
						clippedBy, covering,
					}
				})
				expect(ring.style).toBe("solid")
				expect(ring.color).toBe(palette.accent)
				expect(ring.width).toBe(2)
				expect(ring.offset).toBe(3)
				expect(ring.radius).toBeGreaterThanOrEqual(4)
				expect(ring.inView, "the ring is in the viewport").toBe(true)
				expect(ring.clippedBy).toEqual([])
				expect(ring.covering).toEqual([])
				expect(ring.page).toBe(palette.page)
				expect(getContrast(ring.color, ring.page)).toBeGreaterThanOrEqual(3)
			})
		}

		test("the text and the lines have enough contrast", async ({ page }) => {
			await openPage(page)
			const found = await page.evaluate(() => {
				const style = getComputedStyle(document.body)
				return { text: style.color, page: style.backgroundColor, soft: getComputedStyle(document.querySelector("p")).color }
			})
			expect(found).toEqual({ text: palette.text, page: palette.page, soft: palette.soft })
			expect(getContrast(found.text, found.page)).toBeGreaterThanOrEqual(4.5)
			expect(getContrast(found.soft, found.page)).toBeGreaterThanOrEqual(4.5)
			// the line is a part of the link: it has to be seen
			expect(getContrast(palette.accent, palette.page)).toBeGreaterThanOrEqual(3)
		})
	})
}

test.describe("the buttons on hover", () => {
	test("the play icon gets an accent border", async ({ page }) => {
		await openPage(page)
		await page.locator(".play").scrollIntoViewIfNeeded()
		const icon = page.locator(".play-icon")
		const before = await icon.evaluate(item => getComputedStyle(item).borderTopColor)
		await page.locator(".play").hover()
		expect(before).not.toBe(colors.light.accent)
		await expect(icon).toHaveCSS("border-top-color", colors.light.accent)
	})

	test("the circle of the theme toggle and of the switch turns accent", async ({ page }) => {
		await openPage(page)
		for (const [circle, hover] of [[".theme-circle", ".theme-toggle"], [".music-view input >> nth=1", ".music-view label >> nth=1"]]) {
			const element = getLocator(page, circle)
			await element.scrollIntoViewIfNeeded()
			expect(await element.evaluate(item => getComputedStyle(item).borderTopColor), circle).not.toBe(colors.light.accent)
			await getLocator(page, hover).hover()
			await expect(element, circle).toHaveCSS("border-top-color", colors.light.accent)
		}
	})
})

test.describe("without motion", () => {
	test.use({ reducedMotion: "reduce" })

	for (const target of targets) {
		test(`${target.name}: nothing moves, the colors still change`, async ({ page }) => {
			await prepare(page, target)
			const element = getLocator(page, target.focus)
			await page.keyboard.press("Shift")
			await element.focus()
			const moving = await element.evaluate(item => item.getAnimations().filter(animation => ["outline-offset", "outline-color", "background-size"].includes(animation.transitionProperty)).length)
			expect(moving).toBe(0)
			const durations = await getLocator(page, target.line ?? target.focus).evaluate(item => {
				const { transitionProperty, transitionDuration } = getComputedStyle(item)
				const properties = transitionProperty.split(", ")
				return transitionDuration.split(", ").map((duration, index) => [properties[index], parseFloat(duration)]).filter(([property, seconds]) => seconds > 0 && /^(all|background-size|outline)/.test(property))
			})
			expect(durations).toEqual([])
			expect(await element.evaluate(item => getComputedStyle(item).outlineStyle)).toBe("solid")
			expect(await element.evaluate(item => parseFloat(getComputedStyle(item).outlineOffset))).toBe(3)
		})
	}

	test("the accent line is there at once on hover", async ({ page }) => {
		await openPage(page)
		const line = page.locator("#contact li a").first()
		await line.scrollIntoViewIfNeeded()
		await line.hover()
		expect((await getLayers(page, line)).sizes[0]).toBe("100% 1px")
	})
})
