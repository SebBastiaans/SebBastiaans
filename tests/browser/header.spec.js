import { test, expect } from "@playwright/test"

// the name and the three links of the header: their boxes, and how many lines of text each one has
const readHeader = page => page.evaluate(() => {
	const header = document.querySelector("header")
	const { right, left } = header.getBoundingClientRect()
	const style = getComputedStyle(header)
	const items = [...header.querySelectorAll("a")].map(link => {
		const box = link.getBoundingClientRect()
		const range = document.createRange()
		range.selectNodeContents(link)
		return { name: link.textContent, top: box.top, bottom: box.bottom, left: box.left, right: box.right, lines: range.getClientRects().length }
	})
	return { items, innerRight: right - parseFloat(style.paddingRight), innerLeft: left + parseFloat(style.paddingLeft), height: header.getBoundingClientRect().height }
})

const openAt = async (page, width, height = 900, zoom = 1) => {
	await page.setViewportSize({ width, height })
	await page.goto("/")
	if (zoom !== 1) await page.addStyleTag({ content: `html { font-size: ${zoom * 100}% }` })
	await page.evaluate(() => document.fonts.ready)
	return readHeader(page)
}

const expectOneLine = ({ items }, label) => {
	for (const { name, lines } of items) expect(lines, `${name} on one line at ${label}`).toBe(1)
}

const expectNoOverlap = ({ items }, label) => {
	for (const [index, a] of items.entries()) for (const b of items.slice(index + 1)) {
		const overlaps = a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom
		expect(overlaps, `${a.name} and ${b.name} overlap at ${label}`).toBe(false)
	}
}

const expectRow = ({ items }, label) => {
	const [name, ...links] = items
	for (const link of links) expect(Math.abs(link.top - name.top), `${link.name} level with the name at ${label}`).toBeLessThan(1)
	// the row fits: the name is left of the first link, and the links are in order
	expect(name.right, `name before the links at ${label}`).toBeLessThanOrEqual(links[0].left)
	links.slice(1).forEach((link, index) => expect(link.left).toBeGreaterThan(links[index].right - 1))
}

const expectColumn = ({ items, innerRight }, label) => {
	const [name, ...links] = items
	// level with the name, or under it when the name and the column of links don't fit next to each other
	const isLevel = Math.abs(links[0].top - name.top) < 1
	if (!isLevel) expect(links[0].top, `the column is under the name at ${label}`).toBeGreaterThanOrEqual(name.bottom - 1)
	else expect(name.right, `name before the column at ${label}`).toBeLessThanOrEqual(Math.min(...links.map(link => link.left)))
	links.slice(1).forEach((link, index) => expect(link.top, `${link.name} below at ${label}`).toBeGreaterThan(links[index].top + 1))
	for (const link of links) expect(Math.abs(link.right - innerRight), `${link.name} at the right edge at ${label}`).toBeLessThan(1)
}

test("at 1440 wide the name and the three links are in one row", async ({ page }) => {
	const header = await openAt(page, 1440)
	expectRow(header, "1440")
	expectOneLine(header, "1440")
})

for (const width of [390, 320]) {
	test(`at ${width} wide the links are in a column at the right, level with the name`, async ({ page }) => {
		const header = await openAt(page, width, 844)
		expectColumn(header, String(width))
		// at these sizes the name and the column fit next to each other
		expect(Math.abs(header.items[1].top - header.items[0].top)).toBeLessThan(1)
		expectOneLine(header, String(width))
		expectNoOverlap(header, String(width))
		// the name stays on the left
		expect(Math.abs(header.items[0].left - header.innerLeft)).toBeLessThan(1)
	})
}

// every width, also with 200% text: never a word on two lines, never two boxes over each other, and it is a row or a column
for (const zoom of [1, 2]) {
	test(`no word wraps and nothing overlaps at any width${zoom === 2 ? " with 200% text" : ""}`, async ({ page }) => {
		test.slow()
		await page.setViewportSize({ width: 1440, height: 900 })
		await page.goto("/")
		if (zoom !== 1) await page.addStyleTag({ content: `html { font-size: ${zoom * 100}% }` })
		await page.evaluate(() => document.fonts.ready)
		let columns = 0
		let rows = 0
		// with 200% text the screen is twice as narrow in text sizes: 200 wide at normal text is 400 wide here
		for (let width = 200 * zoom; width <= 1000; width += 8) {
			await page.setViewportSize({ width, height: 900 })
			const header = await readHeader(page)
			const label = `${width}${zoom === 2 ? " at 200%" : ""}`
			expectOneLine(header, label)
			expectNoOverlap(header, label)
			const isRow = Math.abs(header.items[1].top - header.items[0].top) < 1 && Math.abs(header.items[2].top - header.items[0].top) < 1
			if (isRow) { expectRow(header, label); rows++ } else { expectColumn(header, label); columns++ }
		}
		expect(columns).toBeGreaterThan(5)
		expect(rows).toBeGreaterThan(5)
	})
}

// The links of the header have no line at rest, other links have one. The hover and focus of Task 9 stay.
const getSizes = locator => locator.evaluate(item => getComputedStyle(item).backgroundSize)

test("the links of the header have no line at rest, the accent line still comes on hover", async ({ page }) => {
	await page.setViewportSize({ width: 1440, height: 900 })
	await page.goto("/")
	for (const link of await page.locator("header a").all()) {
		// the accent layer and the soft layer: both have no width
		expect(await getSizes(link), await link.textContent()).toMatch(/^0(px)? 1px, 0(px)? 1px$/)
	}
	// a link in the page keeps its line
	const contact = page.locator("#contact a").first()
	await contact.scrollIntoViewIfNeeded()
	expect(await getSizes(contact)).toMatch(/^0(px)? 1px, 100% 1px$/)
	const link = page.locator("header nav a").first()
	await link.hover()
	await page.waitForTimeout(600)
	expect(await getSizes(link)).toMatch(/^100% 1px, 0(px)? 1px$/)
})

test("the links of the header keep the ring of the keyboard", async ({ page }) => {
	await page.goto("/")
	await page.keyboard.press("Tab")
	await page.keyboard.press("Tab")
	const focused = page.locator("header a:focus-visible")
	await expect(focused).toHaveCount(1)
	expect(await focused.evaluate(item => getComputedStyle(item).outlineStyle)).toBe("solid")
})
