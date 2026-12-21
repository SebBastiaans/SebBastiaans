import { test, expect } from "@playwright/test"
import { goTo, collectErrors } from "./go-to.js"
import { makeWav } from "./wav.js"

// every song answers with a generated sound, so the tests don't need the internet. makeBody: the sound of a song.
const openPage = async (page, makeBody = () => makeWav(20)) => {
	await page.goto("/")
	const audio = page.locator("audio")
	// a build without internet has no songs
	test.skip(await audio.count() === 0, "this build has no songs")
	const urls = await page.locator(".songs [data-preview]").evaluateAll(items => items.map(item => item.dataset.preview))
	for (const [index, url] of urls.entries()) {
		await page.route(url, route => route.fulfill({
			body: makeBody(index), contentType: "audio/wav", headers: { "access-control-allow-origin": "*" }
		}))
	}
	await goTo(page, "music")
	return { audio, button: page.locator(".play"), urls }
}

const getSong = (page, name) => page.getByRole("radio", { name })

test("shows three Apple Music links under each other, also without JavaScript", async ({ browser, baseURL }) => {
	const context = await browser.newContext({ javaScriptEnabled: false })
	const page = await context.newPage()
	await page.goto(baseURL)
	test.skip(await page.locator("audio").count() === 0, "this build has no songs")
	const links = page.locator("#music a[href*='music.apple.com']")
	await expect(links).toHaveCount(3)
	const boxes = []
	for (const link of await links.all()) {
		await expect(link).toBeVisible()
		boxes.push(await link.boundingBox())
	}
	expect(boxes[1].y).toBeGreaterThan(boxes[0].y + boxes[0].height - 1)
	expect(boxes[2].y).toBeGreaterThan(boxes[1].y + boxes[1].height - 1)
	// the names are there as text, and nothing offers a choice that does nothing
	for (const name of ["What Goes Around...Comes Around", "Am I Dreaming", "Sal Rosa"]) await expect(page.locator("#music").getByText(name)).toBeVisible()
	for (const input of await page.locator(".songs input").all()) await expect(input).toBeHidden()
	await context.close()
})

test("has a radio group of three songs with the first one chosen", async ({ page }) => {
	await openPage(page)
	await expect(page.getByRole("group", { name: "Song" })).toBeVisible()
	await expect(page.getByRole("radio")).toHaveCount(5)
	await expect(getSong(page, /What Goes Around/)).toBeChecked()
	await expect(getSong(page, /Am I Dreaming/)).not.toBeChecked()
	await expect(getSong(page, /Sal Rosa/)).not.toBeChecked()
	await expect(page.locator("#music a[href*='music.apple.com']")).toHaveCount(3)
})

test("choosing a song while playing switches to it and keeps playing", async ({ page }) => {
	const errors = collectErrors(page)
	const { audio, button, urls } = await openPage(page)
	await button.click()
	await expect(button).toHaveText("Pause")
	await page.getByText("Am I Dreaming").click()
	await expect(getSong(page, /Am I Dreaming/)).toBeChecked()
	await expect(audio).toHaveAttribute("src", urls[1])
	await expect(button).toHaveText("Pause")
	await expect.poll(() => audio.evaluate(item => !item.paused && item.currentTime > .1)).toBe(true)
	expect(errors).toEqual([])
})

test("choosing a song while paused selects it, and Play plays it", async ({ page }) => {
	const { audio, button, urls } = await openPage(page)
	await page.getByText("Sal Rosa").click()
	await expect(audio).toHaveAttribute("src", urls[2])
	await expect(button).toHaveText("Play")
	expect(await audio.evaluate(item => item.paused)).toBe(true)
	await button.click()
	await expect(button).toHaveText("Pause")
	await expect.poll(() => audio.evaluate(item => item.currentTime)).toBeGreaterThan(.1)
	expect(await audio.getAttribute("src")).toBe(urls[2])
})

test("chooses a song with the arrow keys", async ({ page }) => {
	const { audio, urls } = await openPage(page)
	await getSong(page, /What Goes Around/).focus()
	await page.keyboard.press("ArrowDown")
	await expect(getSong(page, /Am I Dreaming/)).toBeChecked()
	await expect(audio).toHaveAttribute("src", urls[1])
	await page.keyboard.press("ArrowDown")
	await expect(getSong(page, /Sal Rosa/)).toBeChecked()
	await page.keyboard.press("ArrowUp")
	await expect(getSong(page, /Am I Dreaming/)).toBeChecked()
})

test("starts the next song when one ends, and stops after the last", async ({ page }) => {
	const errors = collectErrors(page)
	const { audio, button, urls } = await openPage(page, () => makeWav(.6))
	await button.click()
	await expect(audio).toHaveAttribute("src", urls[1])
	await expect(getSong(page, /Am I Dreaming/)).toBeChecked()
	await expect(button).toHaveText("Pause")
	await expect(audio).toHaveAttribute("src", urls[2])
	await expect(getSong(page, /Sal Rosa/)).toBeChecked()
	await expect(button).toHaveText("Pause")
	await expect.poll(() => audio.evaluate(item => item.ended)).toBe(true)
	await expect(button).toHaveText("Play")
	await page.waitForTimeout(300)
	await expect(button).toHaveText("Play")
	await expect(audio).toHaveAttribute("src", urls[2])
	expect(errors).toEqual([])
})

test("the Apple Music link of every row points to its own song", async ({ page }) => {
	await openPage(page)
	const links = await page.locator("#music a[href*='music.apple.com']").evaluateAll(items => items.map(item => item.href))
	expect(new Set(links).size).toBe(3)
	await getSong(page, /Sal Rosa/).check({ force: true })
	expect(await page.locator("#music a[href*='music.apple.com']").evaluateAll(items => items.map(item => item.href))).toEqual(links)
})

test("the equalizer follows the second song", async ({ page }) => {
	const { button } = await openPage(page, index => makeWav(20, index === 1 ? 8000 : 60))
	await page.getByText("Equalizer", { exact: true }).click()
	await page.getByText("Am I Dreaming").click()
	await button.click()
	await expect(button).toHaveText("Pause")
	await expect.poll(async () => {
		const bars = await page.locator(".shape").evaluate(canvas => canvas.dataset.bars.split(" ").map(Number))
		const highest = Math.max(...bars)
		return highest > .15 && bars.indexOf(highest) >= bars.length - 3
	}).toBe(true)
})

test("shows the email address as a link and as text at Contact", async ({ page }) => {
	await page.goto("/")
	const link = page.locator("#contact a[href='mailto:sebbastiaans@gmail.com']")
	await expect(link).toBeVisible()
	await expect(link).toHaveText("sebbastiaans@gmail.com")
})

for (const javaScriptEnabled of [true, false]) {
	test(`the Apple Music link is an arrow with the name of its song, a big target${javaScriptEnabled ? "" : ", also without JavaScript"}`, async ({ browser, baseURL }) => {
		const context = await browser.newContext({ javaScriptEnabled })
		const page = await context.newPage()
		await page.goto(baseURL)
		test.skip(await page.locator("audio").count() === 0, "this build has no songs")
		const links = page.locator(".songs li a[href*='music.apple.com']")
		await expect(links).toHaveCount(3)
		for (const [index, link] of (await links.all()).entries()) {
			await expect(link).toBeVisible()
			// the arrow is the only thing to see: no words
			expect((await link.innerText()).trim()).toBe("")
			await expect(link.locator("svg")).toHaveCount(1)
			const name = await link.evaluate(item => item.getAttribute("aria-label") ?? item.textContent.trim())
			expect(name).toMatch(/^Listen to .+ by .+ on Apple Music$/)
			expect(name).toContain(await page.locator(".songs .song-title").nth(index).innerText())
			expect(name).toContain(await page.locator(".songs .song-artist").nth(index).innerText())
			const box = await link.boundingBox()
			expect(box.width).toBeGreaterThanOrEqual(43.9)
			expect(box.height).toBeGreaterThanOrEqual(43.9)
			const { color, size, stroke, line } = await link.evaluate(item => {
				const icon = item.querySelector("svg")
				const { width, height } = icon.getBoundingClientRect()
				return { color: getComputedStyle(item).color, size: [width, height], stroke: getComputedStyle(icon).stroke, line: getComputedStyle(item).backgroundSize }
			})
			expect(Math.abs(size[0] - parseFloat(await link.evaluate(item => getComputedStyle(item).fontSize)))).toBeLessThan(4)
			expect(stroke).toBe(color)
			expect(line).toMatch(/^0(px)? 1px$/)
		}
		await context.close()
	})
}

test("the Apple Music arrow turns accent on hover", async ({ page }) => {
	await openPage(page)
	const link = page.locator(".songs li a").first()
	await link.scrollIntoViewIfNeeded()
	const before = await link.evaluate(item => getComputedStyle(item).color)
	await link.hover()
	await expect(link).toHaveCSS("color", "rgb(58, 100, 92)")
	expect(before).not.toBe("rgb(58, 100, 92)")
})
