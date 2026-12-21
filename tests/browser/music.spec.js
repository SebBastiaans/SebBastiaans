import { test, expect } from "@playwright/test"
import sharp from "sharp"
import { goTo, collectErrors } from "./go-to.js"
import { makeWav } from "./wav.js"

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
	await expect(page.locator("a[href*='music.apple.com']").first()).toBeVisible()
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
	// the last song: after the others the next one would start, see songs.spec.js
	await page.goto("/")
	test.skip(await page.locator("audio").count() === 0, "this build has no song")
	await page.route(await page.locator(".songs [data-preview]").last().getAttribute("data-preview"), route => route.fulfill({
		body: makeWav(.5), contentType: "audio/wav", headers: { "access-control-allow-origin": "*" }
	}))
	await page.locator(".songs label").last().click()
	const [audio, button] = [page.locator("audio"), page.locator(".play")]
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

// the wave is as neutral as the shape at the other stops: nothing in it is green like the accent
for (const scheme of ["light", "dark"]) {
	test(`the wave at Music is not in the accent color in ${scheme} mode`, async ({ page }) => {
		await page.emulateMedia({ colorScheme: scheme, reducedMotion: "reduce" })
		await page.goto("/")
		await goTo(page, "music")
		await page.addStyleTag({ content: "header, main { visibility: hidden }" })
		const { data, info } = await sharp(await page.screenshot()).removeAlpha().raw().toBuffer({ resolveWithObject: true })
		let [drawn, green] = [0, 0]
		for (let index = 0; index < data.length; index += info.channels) {
			const [red, greenValue, blue] = [data[index], data[index + 1], data[index + 2]]
			// the accent is clearly greener than red (+42 and +51); the neutral colors are within a few steps
			if (greenValue - red >= 20 && greenValue - blue >= 5) green++
			if (Math.abs(red - (scheme === "light" ? 0xf0 : 0x15)) > 8) drawn++
		}
		// something is drawn at all, and none of it is the accent
		expect(drawn).toBeGreaterThan(5000)
		expect(green).toBe(0)
	})
}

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

// The equalizer. The song answers with a sine of this frequency.
const playTone = (page, frequency) => openPage(page, route => route.fulfill({
	body: makeWav(20, frequency), contentType: "audio/wav", headers: { "access-control-allow-origin": "*" }
}))

const getChoice = (page, name) => page.getByRole("radio", { name })
const getEqualizer = page => page.locator(".shape").evaluate(canvas => Number(canvas.dataset.equalizer))
const getBars = page => page.locator(".shape").evaluate(canvas => canvas.dataset.bars.split(" ").map(Number))

test("chooses between the wave and the equalizer with the mouse and the arrow keys", async ({ page }) => {
	const errors = collectErrors(page)
	await openPage(page)
	await goTo(page, "music")
	await expect(page.getByRole("group", { name: "Animation" })).toBeVisible()
	await expect(getChoice(page, "Wave")).toBeChecked()
	await page.getByText("Equalizer", { exact: true }).click()
	await expect(getChoice(page, "Equalizer")).toBeChecked()
	await expect.poll(() => getEqualizer(page)).toBe(1)
	await getChoice(page, "Equalizer").focus()
	await page.keyboard.press("ArrowLeft")
	await expect(getChoice(page, "Wave")).toBeChecked()
	await expect.poll(() => getEqualizer(page)).toBe(0)
	await page.keyboard.press("ArrowRight")
	await expect(getChoice(page, "Equalizer")).toBeChecked()
	await expect.poll(() => getEqualizer(page)).toBe(1)
	// the switch stays in its place when the word on the button changes
	const place = await page.locator(".music-view").boundingBox()
	await page.locator(".play").click()
	await expect(page.locator(".play")).toHaveText("Pause")
	expect(await page.locator(".music-view").boundingBox()).toEqual(place)
	// the circles have the color of their words
	expect(await getChoice(page, "Wave").evaluate(input => getComputedStyle(input).color === getComputedStyle(input.parentElement).color)).toBe(true)
	// both options are high enough to hit with a finger
	for (const name of ["Wave", "Equalizer"]) {
		expect((await page.locator("label", { has: getChoice(page, name) }).boundingBox()).height).toBeGreaterThanOrEqual(44)
	}
	expect(errors).toEqual([])
})

// the milliseconds from the choice until the shape is completely the chosen form
const timeSwitch = (page, name) => page.evaluate(async name => {
	const canvas = document.querySelector(".shape")
	const end = name === "equalizer" ? "1" : "0"
	const start = performance.now()
	document.querySelector(`.music-view [value='${name}']`).click()
	while (canvas.dataset.equalizer !== end) await new Promise(requestAnimationFrame)
	return performance.now() - start
}, name)

test("changes to the equalizer and back within 800 ms", async ({ page }) => {
	await openPage(page)
	await goTo(page, "music")
	for (const name of ["equalizer", "wave"]) {
		const time = await timeSwitch(page, name)
		// not at once either: the wave changes in .6 seconds
		expect(time).toBeGreaterThan(400)
		expect(time).toBeLessThan(800)
	}
})

test("ends in the chosen form after five quick switches", async ({ page }) => {
	const { button } = await openPage(page)
	await goTo(page, "music")
	await button.click()
	await expect(button).toHaveText("Pause")
	for (const name of ["Equalizer", "Wave", "Equalizer", "Wave", "Equalizer"]) {
		await page.getByText(name, { exact: true }).click()
		await page.waitForTimeout(80)
	}
	await expect.poll(() => getEqualizer(page)).toBe(1)
	await page.waitForTimeout(300)
	expect(await getEqualizer(page)).toBe(1)
	await expect(getChoice(page, "Equalizer")).toBeChecked()
})

// bass on the left, high sounds on the right
for (const { frequency, side } of [{ frequency: 60, side: "first" }, { frequency: 8000, side: "last" }]) {
	test(`a tone of ${frequency} Hz lifts the ${side} bars most`, async ({ page }) => {
		const { button } = await playTone(page, frequency)
		await goTo(page, "music")
		await page.getByText("Equalizer", { exact: true }).click()
		await button.click()
		await expect(button).toHaveText("Pause")
		// a pure tone fills only a small part of a wide band, so its bar is not high, but it is the highest
		await expect.poll(async () => {
			const bars = await getBars(page)
			const highest = Math.max(...bars)
			const place = bars.indexOf(highest)
			return highest > .15 && (side === "first" ? place < 3 : place >= bars.length - 3)
		}).toBe(true)
	})
}

test("the bars go up while the song plays and fall when it pauses", async ({ page }) => {
	const { button } = await openPage(page)
	await goTo(page, "music")
	await page.getByText("Equalizer", { exact: true }).click()
	// without music only the lowest blocks glow, and they move a little
	const quiet = await getBars(page)
	expect(Math.max(...quiet)).toBeLessThan(.2)
	await expect.poll(async () => (await getBars(page)).join()).not.toBe(quiet.join())
	await button.click()
	await expect(button).toHaveText("Pause")
	await expect.poll(async () => Math.max(...await getBars(page))).toBeGreaterThan(.6)
	await button.click()
	await expect(button).toHaveText("Play")
	await expect.poll(async () => Math.max(...await getBars(page))).toBeLessThan(.2)
})

test("plays with reduced motion while the equalizer stays still", async ({ page }) => {
	await page.emulateMedia({ reducedMotion: "reduce" })
	const { audio, button } = await openPage(page)
	await goTo(page, "music")
	await page.getByText("Equalizer", { exact: true }).click()
	// at once
	await expect.poll(() => getEqualizer(page), { timeout: 200 }).toBe(1)
	await button.click()
	await expect(button).toHaveText("Pause")
	await expect.poll(() => audio.evaluate(item => item.currentTime)).toBeGreaterThan(.1)
	const first = await page.screenshot()
	await page.waitForTimeout(300)
	expect((await page.screenshot()).equals(first)).toBe(true)
})

test("keeps the choice after a lost graphics context and a trip to Contact", async ({ page }) => {
	const errors = collectErrors(page)
	await openPage(page)
	await goTo(page, "music")
	await page.getByText("Equalizer", { exact: true }).click()
	await expect.poll(() => getEqualizer(page)).toBe(1)
	await page.evaluate(() => new Promise(resolve => {
		const canvas = document.querySelector(".shape")
		canvas.addEventListener("webglcontextlost", resolve, { once: true })
		window.contextLoser = canvas.getContext("webgl2").getExtension("WEBGL_lose_context")
		window.contextLoser.loseContext()
	}))
	// the switch does nothing without the shape
	await expect(page.locator(".music-view")).toBeHidden()
	await page.evaluate(() => window.contextLoser.restoreContext())
	await expect(page.locator("html")).toHaveAttribute("data-shape", "running")
	await expect(getChoice(page, "Equalizer")).toBeChecked()
	expect(await getEqualizer(page)).toBe(1)
	await goTo(page, "contact")
	await goTo(page, "music")
	await expect(getChoice(page, "Equalizer")).toBeChecked()
	expect(await getEqualizer(page)).toBe(1)
	expect(errors).toEqual([])
})

test("has no switch without JavaScript", async ({ browser, baseURL }) => {
	const context = await browser.newContext({ javaScriptEnabled: false })
	const page = await context.newPage()
	await page.goto(baseURL)
	test.skip(await page.locator("audio").count() === 0, "this build has no song")
	await expect(page.locator(".music-view")).toBeHidden()
	await context.close()
})

test("has no switch without WebGL2, while the button still plays", async ({ page }) => {
	await page.addInitScript(() => {
		HTMLCanvasElement.prototype.getContext = () => null
	})
	const { button } = await openPage(page)
	await expect(button).toBeVisible()
	await expect(page.locator(".music-view")).toBeHidden()
})

// The canvas keeps what it drew, and every frame comes when the test asks for it, 1/60 second after the last one.
const controlFrames = page => page.addInitScript(() => {
	const { getContext } = HTMLCanvasElement.prototype
	HTMLCanvasElement.prototype.getContext = function(type, options) {
		return getContext.call(this, type, { ...options, preserveDrawingBuffer: true })
	}
	const request = window.requestAnimationFrame.bind(window)
	let waiting = []
	let now = null
	// a frame that was asked for before the hold gets the time of the test too
	window.requestAnimationFrame = callback => {
		if (now === null) return request(time => callback(now ?? time))
		waiting.push(callback)
		return -1
	}
	window.cancelAnimationFrame = () => {}
	// a second hold goes on with the clock of the test, which may be ahead of the real one. The extra frame lets a frame
	// that was asked for before the hold happen.
	window.hold = () => new Promise(resolve => request(time => {
		now ??= time
		request(resolve)
	}))
	window.step = () => {
		now += 1000 / 60
		const callbacks = waiting
		waiting = []
		for (const callback of callbacks) callback(now)
	}
})

// After `act`, the box of everything the shape draws in every frame, as parts of the screen, until it rests.
const recordBoxes = (page, act) => page.evaluate(async act => {
	const canvas = document.querySelector(".shape")
	const copy = document.createElement("canvas")
	// a quarter of the size is precise enough and fast
	const width = copy.width = Math.round(canvas.clientWidth / 4)
	const height = copy.height = Math.round(canvas.clientHeight / 4)
	const context = copy.getContext("2d", { willReadFrequently: true })
	const readBox = () => {
		context.clearRect(0, 0, width, height)
		context.drawImage(canvas, 0, 0, width, height)
		const { data } = context.getImageData(0, 0, width, height)
		let [left, top, right, bottom] = [width, height, 0, 0]
		for (let index = 0; index < width * height; index++) {
			if (data[index * 4 + 3] < 128) continue
			const x = index % width, y = Math.floor(index / width)
			left = Math.min(left, x)
			right = Math.max(right, x + 1)
			top = Math.min(top, y)
			bottom = Math.max(bottom, y + 1)
		}
		return [left / width, top / height, right / width, bottom / height]
	}
	await window.hold()
	new Function(act)()
	const boxes = []
	for (let frame = 0; frame < 240 && canvas.dataset.resting !== "true" || frame < 60; frame++) {
		window.step()
		boxes.push(readBox())
	}
	return boxes
}, act)

const expectNoJump = boxes => {
	expect(boxes.length).toBeGreaterThan(30)
	for (let frame = 1; frame < boxes.length; frame++) {
		boxes[frame].forEach((value, side) => expect(Math.abs(value - boxes[frame - 1][side]), `frame ${frame}`).toBeLessThanOrEqual(.12))
	}
}

test("switches and flows on to Clothing without a jump", async ({ page }) => {
	await controlFrames(page)
	const { button } = await openPage(page)
	await goTo(page, "music")
	await button.click()
	await expect(button).toHaveText("Pause")
	expectNoJump(await recordBoxes(page, "document.querySelector(\".music-view [value='equalizer']\").click()"))
	expect(await getEqualizer(page)).toBe(1)
	// chosen just before scrolling on: the shape changes and goes on at the same time
	const clothing = await page.locator("[data-stop='clothing']").evaluate(item => {
		const { top, height } = item.getBoundingClientRect()
		return scrollY + top + (height - innerHeight) / 2
	})
	expectNoJump(await recordBoxes(page, `document.querySelector(".music-view [value='wave']").click(); scrollTo(0, ${clothing})`))
	expect(Math.abs(await page.locator(".shape").getAttribute("data-progress") - 5)).toBeLessThan(.01)
	expect(await getEqualizer(page)).toBe(0)
	await expect(getChoice(page, "Wave")).toBeChecked()
})
