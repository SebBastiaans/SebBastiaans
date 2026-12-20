import { test, expect } from "@playwright/test"
import sharp from "sharp"
import { projects } from "../../src/data/projects.js"
import { branches, BRANCH_END } from "../../src/shape/branches.js"
import { collectErrors, expectPlainList, goTo, goToProgress, goToProgressWithoutMotion } from "./go-to.js"

const WORK = 2

const getButton = (page, index) => page.locator(".branch").nth(index)
const getDetails = (page, index) => page.locator(".project-details").nth(index)
const getTitle = (page, index) => getDetails(page, index).locator("h3")
const getClose = (page, index) => getDetails(page, index).getByRole("button", { name: "Close" })
const getHeight = page => page.evaluate(() => document.documentElement.scrollHeight)
const isNarrow = page => page.viewportSize().width < 800
const isPlaying = video => video.evaluate(item => !item.paused && item.currentTime > 0)
const allPaused = page => page.locator(".project video").evaluateAll(items => items.every(item => item.paused))

const openWork = async page => {
	await page.goto("/")
	await page.locator("html[data-shape]").waitFor()
	await goTo(page, "work")
}

const expectOpen = async (page, index) => {
	await expect(page.locator("html")).toHaveAttribute("data-project", projects[index].slug)
	await expect(getButton(page, index)).toHaveAttribute("aria-expanded", "true")
	for (let other = 0; other < 4; other++) await expect(getDetails(page, other)).toBeVisible({ visible: other === index })
	await expect(getTitle(page, index)).toBeFocused()
	await expect(page.locator(".shape")).toBeHidden()
}

const expectClosed = async page => {
	await expect(page.locator("html")).not.toHaveAttribute("data-project")
	await expect(page.locator(".branch[aria-expanded='false']")).toHaveCount(4)
	for (let index = 0; index < 4; index++) {
		await expect(getDetails(page, index)).toBeHidden()
		await expect(getButton(page, index)).toBeVisible()
	}
	await expect(page.locator(".shape")).toBeVisible()
}

// keeps the values that the shape is drawn with
const recordUniforms = page => page.addInitScript(() => {
	window.uniforms = {}
	const { prototype } = WebGL2RenderingContext
	const names = new Map()
	const { getUniformLocation } = prototype
	prototype.getUniformLocation = function(program, name) {
		const location = getUniformLocation.call(this, program, name)
		names.set(location, name)
		return location
	}
	for (const method of ["uniform1f", "uniform3fv", "uniform4fv"]) {
		const original = prototype[method]
		prototype[method] = function(location, value) {
			window.uniforms[names.get(location)] = typeof value === "number" ? value : [...value]
			original.call(this, location, value)
		}
	}
})

// the ends of the branches on the screen in pixels, from the place and size the blob is drawn with.
// part: 1 is the end, less is closer to the middle
const getEnds = async (page, part = 1) => {
	const { uOffset: [x, y], uScale } = await page.evaluate(() => window.uniforms)
	const { width, height } = page.viewportSize()
	// the camera of renderer.js: 6 away, with a view of 35 degrees
	const pixels = height / 2 / (6 * Math.tan(17.5 * Math.PI / 180))
	const reach = BRANCH_END * uScale * part
	return branches.map(branch => ({ x: width / 2 + (x + branch.x * reach) * pixels, y: height / 2 - (y + branch.y * reach) * pixels }))
}

const expectButtonsAtBranches = async page => {
	const ends = await getEnds(page)
	for (const [index, end] of ends.entries()) {
		const { x, y, width, height } = await getButton(page, index).boundingBox()
		const distance = Math.hypot(Math.max(x - end.x, 0, end.x - x - width), Math.max(y - end.y, 0, end.y - y - height))
		expect(distance, projects[index].title).toBeLessThan(24)
		// the name starts at its branch and goes away from it
		const isLeft = branches[index].x < 0
		expect(isLeft ? end.x - x - width : x - end.x).toBeGreaterThan(0)
	}
}

// the mean color of a small square of the screen
const readColor = async (page, { x, y }) => {
	const { channels } = await sharp(await page.screenshot({ clip: { x: Math.round(x) - 2, y: Math.round(y) - 2, width: 4, height: 4 } })).stats()
	return channels.slice(0, 3).map(({ mean }) => mean)
}

// The boxes of the lines of all text that the visitor can see. Not of the elements: those are often wider.
const getTextBoxes = page => page.evaluate(() => {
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

// Gives the canvas a camera that sees three times as much. The middle third is then the real screen,
// so the parts of the shape outside the screen can be counted too.
const zoomOut = page => page.addInitScript(() => {
	const { getContext } = HTMLCanvasElement.prototype
	HTMLCanvasElement.prototype.getContext = function(type, options) {
		return getContext.call(this, type, { ...options, preserveDrawingBuffer: true })
	}
	const { uniformMatrix4fv } = WebGL2RenderingContext.prototype
	WebGL2RenderingContext.prototype.uniformMatrix4fv = function(location, transpose, matrix) {
		const wide = matrix.slice()
		wide[0] /= 3
		wide[5] /= 3
		uniformMatrix4fv.call(this, location, transpose, wide)
	}
})

// the part of the shape that is on screen, from 0 to 1
const getShapeOnScreen = page => page.evaluate(() => {
	const canvas = document.createElement("canvas")
	const width = canvas.width = 900
	const height = canvas.height = 900
	const context = canvas.getContext("2d")
	context.drawImage(document.querySelector(".shape"), 0, 0, width, height)
	const { data } = context.getImageData(0, 0, width, height)
	let all = 0
	let onScreen = 0
	for (let index = 0; index < width * height; index++) {
		// the shadow is see-through, the shape isn't
		if (data[index * 4 + 3] < 250) continue
		const x = index % width, y = Math.floor(index / width)
		all++
		if (x >= width / 3 && x < width * 2 / 3 && y >= height / 3 && y < height * 2 / 3) onScreen++
	}
	return all && onScreen / all
})

const range = (start, end, step) =>
	Array.from({ length: Math.round((end - start) / step) + 1 }, (_, index) => Number((start + index * step).toFixed(2)))

test("every button is at the end of its branch, also after resizing", async ({ page }) => {
	test.skip(isNarrow(page), "on a narrow screen the buttons are in a list")
	await recordUniforms(page)
	await openWork(page)
	await expectButtonsAtBranches(page)
	for (const size of [{ width: 820, height: 1180 }, { width: 1100, height: 700 }]) {
		await page.setViewportSize(size)
		await goTo(page, "work")
		// the drawing follows in the next frame
		await expect(() => expectButtonsAtBranches(page)).toPass({ timeout: 2000 })
	}
})

test("the blob is drawn where the branches are", async ({ page }) => {
	await page.emulateMedia({ colorScheme: "light", reducedMotion: "reduce" })
	await recordUniforms(page)
	await openWork(page)
	await page.addStyleTag({ content: "header, main { visibility: hidden }" })
	const isPage = color => color.every((value, channel) => Math.abs(value - [0xf0, 0xf0, 0xec][channel]) < 1)
	for (const place of await getEnds(page, .9)) expect(isPage(await readColor(page, place))).toBe(false)
	for (const place of await getEnds(page, 1.12)) expect(isPage(await readColor(page, place))).toBe(true)
})

test("the buttons are in a list below the blob, big enough for a finger", async ({ page }) => {
	test.skip(!isNarrow(page), "on a wide screen the buttons are around the blob")
	await openWork(page)
	const blob = await page.locator(".blob").boundingBox()
	let bottom = blob.y + blob.height
	expect(blob.y).toBeGreaterThanOrEqual(0)
	for (let index = 0; index < 4; index++) {
		const box = await getButton(page, index).boundingBox()
		expect(box.height).toBeGreaterThanOrEqual(44)
		expect(box.y).toBeGreaterThanOrEqual(bottom)
		bottom = box.y + box.height
	}
	// the blob and the four buttons fit in the screen together
	expect(bottom).toBeLessThanOrEqual(page.viewportSize().height)
})

test("the branch of a button with the mouse or the focus on it turns green", async ({ page }) => {
	await page.emulateMedia({ colorScheme: "light" })
	await recordUniforms(page)
	await openWork(page)
	const [, , place] = await getEnds(page, .8)
	const isGreen = async () => {
		const [red, green] = await readColor(page, place)
		return green - red > 20
	}
	expect(await isGreen()).toBe(false)
	await getButton(page, 2).focus()
	await expect.poll(isGreen).toBe(true)
	const [first, , third] = await page.evaluate(() => window.uniforms.uBranches)
	expect(first).toBe(0)
	expect(third).toBeGreaterThan(0)
	await getButton(page, 2).blur()
	await expect.poll(isGreen).toBe(false)
	if (isNarrow(page)) return
	await getButton(page, 2).hover()
	await expect.poll(isGreen).toBe(true)
})

test("a branch that is pointed at gets longer, but not behind its name", async ({ page }) => {
	test.skip(isNarrow(page), "on a narrow screen the names are below the blob")
	await recordUniforms(page)
	await openWork(page)
	await page.addStyleTag({ content: "header, main { opacity: 0 }" })
	for (let index = 0; index < 4; index++) {
		await getButton(page, index).focus()
		await page.waitForFunction(index => window.uniforms.uBranches[index] > .99, index)
		for (const { name, ...clip } of await getTextBoxes(page)) {
			const { channels } = await sharp(await page.screenshot({ clip: { ...clip, x: clip.x - 4, width: clip.width + 8 } })).stats()
			expect(Math.max(...channels.map(({ stdev }) => stdev)), `branch ${index} behind "${name}"`).toBe(0)
		}
	}
})

for (const [index, { title }] of projects.entries()) {
	test(`${title} opens and closes with the mouse, Enter and Escape`, async ({ page }) => {
		await openWork(page)
		await expectClosed(page)
		const height = await getHeight(page)
		const top = await page.evaluate(() => scrollY)
		const ways = [
			[() => getButton(page, index).click(), () => getClose(page, index).click()],
			[() => page.keyboard.press("Enter"), () => page.keyboard.press("Escape")],
			[() => page.keyboard.press("Enter"), async () => {
				await getClose(page, index).focus()
				await page.keyboard.press("Enter")
			}]
		]
		for (const [open, close] of ways) {
			await open()
			await expectOpen(page, index)
			expect(await getHeight(page)).toBe(height)
			await close()
			await expectClosed(page)
			// the next way starts from here, with Enter
			await expect(getButton(page, index)).toBeFocused()
			expect(await getHeight(page)).toBe(height)
		}
		expect(await page.evaluate(() => scrollY)).toBe(top)
	})

	test(`${title} fits in the screen, with the text next to or below the image`, async ({ page }) => {
		await openWork(page)
		await getButton(page, index).click()
		const { width, height } = page.viewportSize()
		const media = await getDetails(page, index).locator(".project-media").boundingBox()
		const text = await getDetails(page, index).locator(".project-text").boundingBox()
		const close = await getClose(page, index).boundingBox()
		for (const box of [media, text, close]) {
			expect(box.x).toBeGreaterThanOrEqual(0)
			expect(box.y).toBeGreaterThanOrEqual(0)
			expect(box.x + box.width).toBeLessThanOrEqual(width)
			expect(box.y + box.height).toBeLessThanOrEqual(height)
		}
		if (isNarrow(page)) expect(text.y).toBeGreaterThanOrEqual(media.y + media.height)
		else expect(text.x).toBeGreaterThanOrEqual(media.x + media.width)
		expect(close.x).toBeGreaterThanOrEqual(text.x + text.width)
		// on top of the other projects in the same place, so the links can be used
		await getDetails(page, index).getByRole("link").first().click({ trial: true })
	})
}

test("Escape also works when the focus has left the project", async ({ page }) => {
	await openWork(page)
	await getButton(page, 1).click()
	await getTitle(page, 1).blur()
	await page.keyboard.press("Escape")
	await expectClosed(page)
	await expect(getButton(page, 1)).toBeFocused()
})

test("only the video of the open project plays, from the start", async ({ page }) => {
	await openWork(page)
	expect(await allPaused(page)).toBe(true)
	const withVideo = projects.map(({ video }, index) => video ? index : -1).filter(index => index >= 0)
	expect(withVideo.length).toBe(2)
	for (const index of withVideo) {
		const video = getDetails(page, index).locator("video")
		await getButton(page, index).click()
		await expect.poll(() => isPlaying(video)).toBe(true)
		expect(await video.evaluate(item => item.muted && item.loop)).toBe(true)
		expect(await page.locator(".project video").evaluateAll(items => items.filter(item => !item.paused).length)).toBe(1)
		await video.evaluate(item => item.currentTime = item.duration / 2)
		await page.keyboard.press("Escape")
		expect(await allPaused(page)).toBe(true)
		await getButton(page, index).click()
		expect(await video.evaluate(item => item.currentTime < item.duration / 4)).toBe(true)
		await page.keyboard.press("Escape")
	}
	// a project without a video
	await getButton(page, 0).click()
	expect(await allPaused(page)).toBe(true)
})

test("shows the image and not the video with reduced motion, also when that changes", async ({ page }) => {
	await page.emulateMedia({ reducedMotion: "reduce" })
	await openWork(page)
	await getButton(page, 2).click()
	await expectOpen(page, 2)
	const video = getDetails(page, 2).locator("video")
	await expect(video).toBeHidden()
	await expect(getDetails(page, 2).locator("img")).toBeVisible()
	expect(await allPaused(page)).toBe(true)
	await page.emulateMedia({ reducedMotion: "no-preference" })
	await expect.poll(() => isPlaying(video)).toBe(true)
	await expect(video).toBeVisible()
	await page.emulateMedia({ reducedMotion: "reduce" })
	await expect.poll(() => allPaused(page)).toBe(true)
	await expect(video).toBeHidden()
})

test("closes when the visitor scrolls on, and moves the focus only when it was in the project", async ({ page }) => {
	await openWork(page)
	const height = await getHeight(page)
	for (const name of ["stack", "about"]) {
		await goTo(page, "work")
		await getButton(page, 3).click()
		await expect.poll(() => isPlaying(getDetails(page, 3).locator("video"))).toBe(true)
		await goTo(page, name)
		await expectClosed(page)
		await expect(getButton(page, 3)).toBeFocused()
		expect(await allPaused(page)).toBe(true)
		expect(await getHeight(page)).toBe(height)
	}
	await goTo(page, "work")
	await getButton(page, 3).click()
	const link = page.getByRole("link", { name: "More on GitHub" })
	await link.focus()
	await goTo(page, "stack")
	await expectClosed(page)
	await expect(link).toBeFocused()
})

test("stays open while the visitor scrolls a little", async ({ page }) => {
	await openWork(page)
	await getButton(page, 0).click()
	for (const progress of [WORK - .15, WORK + .15]) {
		await goToProgress(page, progress)
		await expectOpen(page, 0)
	}
})

test("stays open and in the screen when the visitor turns the phone, in both directions", async ({ page }) => {
	await openWork(page)
	await getButton(page, 2).click()
	await expectOpen(page, 2)
	const { width, height } = page.viewportSize()
	for (const size of [{ width: height, height: width }, { width, height }]) {
		await page.setViewportSize(size)
		// the resize is handled, and what it closes would be closed
		await page.evaluate(async () => {
			for (let count = 0; count < 3; count++) await new Promise(requestAnimationFrame)
		})
		await expectOpen(page, 2)
		await expect(getDetails(page, 2)).toBeInViewport({ ratio: .95 })
	}
	await page.keyboard.press("Escape")
	await expectClosed(page)
	await expect(getButton(page, 2)).toBeInViewport()
})

test("the second tap of a double tap does nothing, after that everything works", async ({ page }) => {
	test.skip(!isNarrow(page), "a tap is for narrow screens")
	await openWork(page)
	// counted and not followed, so the test doesn't need the internet
	await page.evaluate(() => {
		window.followed = 0
		document.addEventListener("click", event => {
			if (!event.target.closest("a") || event.defaultPrevented) return
			window.followed++
			event.preventDefault()
		})
	})
	const button = await getButton(page, 2).boundingBox()
	// not by its role: a hidden link has none
	const link = getDetails(page, 2).locator("a", { hasText: "Visit site" })
	const place = await link.evaluate(item => {
		const { left, top, width, height } = item.getBoundingClientRect()
		return { x: left + width / 2, y: top + height / 2 }
	})
	// the link lies in the same place as the button
	expect(place.y).toBeGreaterThan(button.y - 20)
	expect(place.y).toBeLessThan(button.y + button.height + 20)
	const x = button.x + button.width / 2
	const y = Math.min(Math.max(place.y, button.y + 2), button.y + button.height - 2)
	await page.touchscreen.tap(x, y)
	await page.touchscreen.tap(x, y)
	await expectOpen(page, 2)
	expect(await page.evaluate(() => window.followed)).toBe(0)
	// right after it, with the keyboard
	await link.focus()
	await page.keyboard.press("Enter")
	expect(await page.evaluate(() => window.followed)).toBe(1)
	// a later tap in the same place. The time is what is tested here, so this one waits for it.
	await page.waitForTimeout(600)
	await page.touchscreen.tap(x, y)
	expect(await page.evaluate(() => window.followed)).toBe(2)
})

test("a button that is pressed before Work is in its place brings the project into the screen", async ({ page }) => {
	await page.goto("/")
	await goToProgress(page, WORK - .3)
	// with the keyboard, because a click scrolls by itself
	await getButton(page, 1).evaluate(button => button.focus({ preventScroll: true }))
	await page.keyboard.press("Enter")
	await page.waitForFunction(() => document.querySelector(".shape").dataset.resting === "true")
	await expectOpen(page, 1)
	await expect(getDetails(page, 1)).toBeInViewport({ ratio: .99 })
})

test("the link in the header goes to the closed blob", async ({ page }) => {
	await page.goto("/")
	await page.getByRole("banner").getByRole("link", { name: "Work" }).click()
	await page.waitForFunction(() => document.querySelector(".shape").dataset.resting === "true" && scrollY > 0)
	for (let index = 0; index < 4; index++) await expect(getButton(page, index)).toBeInViewport()
	await expectClosed(page)
	await expect(page.locator(".blob")).toBeInViewport({ ratio: .99 })
})

test("draws and uploads nothing while a project is open", async ({ page }) => {
	await page.addInitScript(() => {
		window.calls = 0
		for (const name of ["drawElements", "texImage2D"]) {
			const original = WebGL2RenderingContext.prototype[name]
			WebGL2RenderingContext.prototype[name] = function(...options) {
				window.calls++
				original.apply(this, options)
			}
		}
	})
	const getCalls = () => page.evaluate(() => window.calls)
	await openWork(page)
	await getButton(page, 3).click()
	const before = await getCalls()
	// keeps the loop of the shape running, while a video plays
	await page.evaluate(async () => {
		for (let count = 0; count < 30; count++) {
			scrollBy({ top: count % 2 ? -20 : 20, behavior: "instant" })
			await new Promise(requestAnimationFrame)
		}
	})
	expect(await getCalls()).toBe(before)
	await page.keyboard.press("Escape")
	await expect.poll(getCalls).toBeGreaterThan(before)
})

test("works when an image fails", async ({ page }) => {
	const errors = []
	page.on("pageerror", error => errors.push(error.message))
	await page.route(/team-squad-page/, route => route.abort())
	await openWork(page)
	await getButton(page, 1).click()
	await expectOpen(page, 1)
	// the place of the image stays as big as it was
	const { width, height } = await getDetails(page, 1).locator(".project-media").boundingBox()
	expect(Math.abs(width / height - 2880 / 1982)).toBeLessThan(.02)
	await expect(getDetails(page, 1).getByRole("link", { name: "Visit site" })).toBeVisible()
	expect(errors).toEqual([])
})

test("opens a project when nothing is ever drawn", async ({ page }) => {
	await page.addInitScript(() => window.requestAnimationFrame = () => 1)
	await page.goto("/")
	await expect(page.locator("html")).toHaveAttribute("data-shape", "running")
	await getButton(page, 0).click()
	await expectOpen(page, 0)
})

test("shows all four projects on paper, closed or open", async ({ page }) => {
	await openWork(page)
	for (const isOpen of [false, true]) {
		if (isOpen) await getButton(page, 2).click()
		await page.emulateMedia({ media: "print" })
		await expectPlainList(page)
		await expect(page.locator(".shape")).toBeHidden()
		await expect(page.locator("#stack hr")).toBeVisible()
		await page.emulateMedia({ media: "screen" })
	}
})

// what has the focus when the context is lost, and what has it after that and after the restore
for (const [place, getFocused] of [["title", getTitle], ["close button", getClose]]) {
	test(`is the plain list after a lost context with a project open and the focus on the ${place}`, async ({ page }) => {
		const errors = collectErrors(page)
		await openWork(page)
		await getButton(page, 2).click()
		await expect.poll(() => isPlaying(getDetails(page, 2).locator("video"))).toBe(true)
		await getFocused(page, 2).focus()
		await page.evaluate(() => new Promise(resolve => {
			const canvas = document.querySelector(".shape")
			canvas.addEventListener("webglcontextlost", () => resolve(), { once: true })
			window.contextLoser = canvas.getContext("webgl2").getExtension("WEBGL_lose_context")
			window.contextLoser.loseContext()
		}))
		await expect(page.locator("html")).not.toHaveAttribute("data-project")
		await expectPlainList(page)
		await expect(getTitle(page, 2)).toBeFocused()
		expect(await allPaused(page)).toBe(true)
		await page.evaluate(() => window.contextLoser.restoreContext())
		await expect(page.locator("html")).toHaveAttribute("data-shape", "running")
		await expectClosed(page)
		await expect(getButton(page, 2)).toBeFocused()
		await page.keyboard.press("Enter")
		await expectOpen(page, 2)
		expect(errors).toEqual([])
	})
}

test("the focus on a branch goes to its project when the context is lost", async ({ page }) => {
	await openWork(page)
	await getButton(page, 1).focus()
	await page.evaluate(() => document.querySelector(".shape").getContext("webgl2").getExtension("WEBGL_lose_context").loseContext())
	await expect(page.locator("html")).not.toHaveAttribute("data-shape")
	await expect(getTitle(page, 1)).toBeFocused()
})

test("stays in view from About until it is a line", async ({ page }) => {
	await zoomOut(page)
	await page.goto("/")
	// after that it is a line, too thin to count
	for (const progress of range(1, 2.5, .1)) {
		await goToProgress(page, progress)
		expect.soft(await getShapeOnScreen(page), `part of the shape on screen at ${progress}`).toBeGreaterThanOrEqual(.6)
	}
})

const tablet = { width: 820, height: 1180 }
for (const { name: situation, size, isStill } of [
	{ name: "" }, { name: " on a tablet", size: tablet },
	{ name: " with reduced motion", isStill: true }, { name: " on a tablet with reduced motion", size: tablet, isStill: true }
]) {
	test(`touches no text from About to Tech stack${situation}`, async ({ page }) => {
		test.skip(size && isNarrow(page), "sets its own size")
		if (size) await page.setViewportSize(size)
		if (isStill) await page.emulateMedia({ reducedMotion: "reduce" })
		await page.goto("/")
		await page.locator("html[data-shape]").waitFor()
		// not visibility: that is how the page itself hides text
		await page.addStyleTag({ content: "header, main { opacity: 0 }" })
		let checked = 0
		// without motion the shape jumps halfway between two stops, so the steps are smaller
		for (const progress of range(1, 3, isStill ? .05 : .1)) {
			await (isStill ? goToProgressWithoutMotion : goToProgress)(page, progress)
			for (const { name, ...clip } of await getTextBoxes(page)) {
				checked++
				// text with a shape behind it has more than one color when the text itself is invisible
				const { channels } = await sharp(await page.screenshot({ clip })).stats()
				expect.soft(Math.max(...channels.map(({ stdev }) => stdev)), `shape behind "${name}" at ${progress}`).toBe(0)
			}
		}
		expect(checked).toBeGreaterThan(50)
	})
}
