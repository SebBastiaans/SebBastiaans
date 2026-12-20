import { test, expect } from "@playwright/test"
import { goTo, collectErrors } from "./go-to.js"

// A mono 16 bit WAV with a low sine, as long as asked
const makeWav = seconds => {
	const rate = 22050
	const samples = Math.round(rate * seconds)
	const wav = Buffer.alloc(44 + samples * 2)
	wav.write("RIFF", 0)
	wav.writeUInt32LE(36 + samples * 2, 4)
	wav.write("WAVEfmt ", 8)
	wav.writeUInt32LE(16, 16)
	wav.writeUInt16LE(1, 20)
	wav.writeUInt16LE(1, 22)
	wav.writeUInt32LE(rate, 24)
	wav.writeUInt32LE(rate * 2, 28)
	wav.writeUInt16LE(2, 32)
	wav.writeUInt16LE(16, 34)
	wav.write("data", 36)
	wav.writeUInt32LE(samples * 2, 40)
	for (let index = 0; index < samples; index++) wav.writeInt16LE(Math.round(Math.sin(index / rate * 2 * Math.PI * 60) * 12000), 44 + index * 2)
	return wav
}

// the song answers with a generated sound, so the tests don't need the internet. respond: what to do with the request.
const openPage = async (page, respond = route => route.fulfill({
	body: makeWav(20), contentType: "audio/wav", headers: { "access-control-allow-origin": "*" }
})) => {
	await page.goto("/")
	const audio = page.locator("audio")
	// a build without internet has no song
	test.skip(await audio.count() === 0, "this build has no song")
	await page.route(await audio.getAttribute("src"), respond)
	return { audio, button: page.locator(".play") }
}

test("shows the button only when JavaScript runs", async ({ browser, baseURL }) => {
	const context = await browser.newContext({ javaScriptEnabled: false })
	const page = await context.newPage()
	await page.goto(baseURL)
	test.skip(await page.locator("audio").count() === 0, "this build has no song")
	await expect(page.locator(".play")).toBeHidden()
	await expect(page.getByRole("link", { name: /Apple Music/ })).toBeVisible()
	await context.close()
})

test("plays and pauses", async ({ page }) => {
	const errors = collectErrors(page)
	const { audio, button } = await openPage(page)
	await expect(button).toHaveText("Play")
	await button.click()
	await expect(button).toHaveText("Pause")
	await expect.poll(() => audio.evaluate(item => item.currentTime)).toBeGreaterThan(.1)
	await button.click()
	await expect(button).toHaveText("Play")
	expect(await audio.evaluate(item => item.paused)).toBe(true)
	expect(errors).toEqual([])
})

test("plays from the beginning after the end", async ({ page }) => {
	const { audio, button } = await openPage(page, route => route.fulfill({
		body: makeWav(.5), contentType: "audio/wav", headers: { "access-control-allow-origin": "*" }
	}))
	await button.click()
	await expect.poll(() => audio.evaluate(item => item.ended)).toBe(true)
	await expect(button).toHaveText("Play")
	await button.click()
	await expect(button).toHaveText("Pause")
	expect(await audio.evaluate(item => item.currentTime)).toBeLessThan(.4)
})

test("stops when leaving", async ({ page }) => {
	const { audio, button } = await openPage(page)
	await goTo(page, "music")
	await button.click()
	await expect(button).toHaveText("Pause")
	await goTo(page, "cars")
	await expect(button).toHaveText("Play")
	expect(await audio.evaluate(item => item.paused)).toBe(true)
})

test("copes with a quick double click", async ({ page }) => {
	const errors = collectErrors(page)
	const { audio, button } = await openPage(page)
	await button.dblclick()
	await expect(button).toHaveText("Play")
	await page.waitForTimeout(300)
	await expect(button).toHaveText("Play")
	expect(await audio.evaluate(item => item.paused)).toBe(true)
	expect(errors).toEqual([])
})

test("copes with leaving before the song has loaded", async ({ page }) => {
	const errors = collectErrors(page)
	let answer
	const { audio, button } = await openPage(page, route => answer = () => route.fulfill({
		body: makeWav(20), contentType: "audio/wav", headers: { "access-control-allow-origin": "*" }
	}))
	await goTo(page, "music")
	await button.click()
	await expect.poll(() => Boolean(answer)).toBe(true)
	await goTo(page, "cars")
	await answer()
	await expect(button).toHaveText("Play")
	await page.waitForTimeout(300)
	expect(await audio.evaluate(item => item.paused)).toBe(true)
	await expect(button).toHaveText("Play")
	expect(errors).toEqual([])
})

test("recovers when the song fails", async ({ page }) => {
	const errors = []
	page.on("pageerror", error => errors.push(error.message))
	const { button } = await openPage(page, route => route.abort())
	await goTo(page, "music")
	await button.click()
	await expect(button).toHaveText("Play")
	await page.waitForTimeout(300)
	await expect(button).toHaveText("Play")
	// the wave keeps its gentle movement
	const first = await page.screenshot()
	await expect.poll(async () => (await page.screenshot()).equals(first)).toBe(false)
	expect(errors).toEqual([])
})

test("plays when the song loads at the second try", async ({ page }) => {
	let isOnline = false
	const { button } = await openPage(page, route => isOnline ? route.fulfill({
		body: makeWav(20), contentType: "audio/wav", headers: { "access-control-allow-origin": "*" }
	}) : route.abort())
	await button.click()
	await expect(button).toHaveText("Play")
	isOnline = true
	await button.click()
	await expect(button).toHaveText("Pause")
	await expect.poll(() => page.locator("audio").evaluate(item => item.currentTime)).toBeGreaterThan(.1)
})

test("the button works when the shape can't start", async ({ page }) => {
	await page.addInitScript(() => {
		HTMLCanvasElement.prototype.getContext = () => null
	})
	const { button } = await openPage(page)
	await button.click()
	await expect(button).toHaveText("Pause")
	await button.click()
	await expect(button).toHaveText("Play")
})

test("plays with reduced motion while the wave stays still", async ({ page }) => {
	await page.emulateMedia({ reducedMotion: "reduce" })
	const { audio, button } = await openPage(page)
	await goTo(page, "music")
	await button.click()
	await expect(button).toHaveText("Pause")
	await expect.poll(() => audio.evaluate(item => item.currentTime)).toBeGreaterThan(.1)
	const first = await page.screenshot()
	await page.waitForTimeout(300)
	expect((await page.screenshot()).equals(first)).toBe(true)
})

// the song plays through the element alone, also at the next click
for (const [name, script] of [
	["is missing", () => delete window.AudioContext],
	["throws", () => window.AudioContext = function () { throw new Error("no audio") }]
]) {
	test(`plays when Web Audio ${name}`, async ({ page }) => {
		const errors = collectErrors(page)
		await page.addInitScript(script)
		const { audio, button } = await openPage(page)
		await button.click()
		await expect(button).toHaveText("Pause")
		await expect.poll(() => audio.evaluate(item => item.currentTime)).toBeGreaterThan(.1)
		await button.click()
		await expect(button).toHaveText("Play")
		await button.click()
		await expect(button).toHaveText("Pause")
		expect(await audio.evaluate(item => item.paused)).toBe(false)
		expect(errors).toEqual([])
	})
}

test("keeps playing when the browser takes the graphics context and gives it back", async ({ page }) => {
	const errors = collectErrors(page)
	const { audio, button } = await openPage(page)
	await goTo(page, "music")
	await button.click()
	await expect(button).toHaveText("Pause")
	await page.evaluate(() => new Promise(resolve => {
		const canvas = document.querySelector(".shape")
		canvas.addEventListener("webglcontextlost", resolve, { once: true })
		window.contextLoser = canvas.getContext("webgl2").getExtension("WEBGL_lose_context")
		window.contextLoser.loseContext()
	}))
	await expect(page.locator(".shape")).toBeHidden()
	const time = await audio.evaluate(item => item.currentTime)
	await expect.poll(() => audio.evaluate(item => item.currentTime)).toBeGreaterThan(time)
	await page.evaluate(() => window.contextLoser.restoreContext())
	await expect(page.locator("html")).toHaveAttribute("data-shape", "running")
	await expect(button).toHaveText("Pause")
	expect(await audio.evaluate(item => item.paused)).toBe(false)
	expect(errors).toEqual([])
})
