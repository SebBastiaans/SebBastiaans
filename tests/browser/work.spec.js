import { test, expect } from "@playwright/test"
import sharp from "sharp"
import { projects } from "../../src/data/projects.js"
import { branches, BRANCH_END } from "../../src/shape/branches.js"
import { toScreen } from "../../src/shape/camera.js"
import { collectErrors, expectPlainList, getTextBoxes, goTo, goToProgress, goToProgressWithoutMotion, names } from "./go-to.js"

const WORK = 2

const getButton = (page, index) => page.locator(".branch").nth(index)
const getDetails = (page, index) => page.locator(".project-details").nth(index)
const getMedia = (page, index) => getDetails(page, index).locator(".project-media")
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
	await expectLanded(page, index)
}

// the image of the page is in charge
const expectLanded = async (page, index) => {
	await expect(page.locator("html")).toHaveAttribute("data-landed")
	await expect(page.locator(".shape")).toBeHidden()
	await expect(getMedia(page, index)).toHaveCSS("opacity", "1")
}

const expectClosed = async page => {
	await expect(page.locator("html")).not.toHaveAttribute("data-project")
	await expect(page.locator(".branch[aria-expanded='false']")).toHaveCount(4)
	for (let index = 0; index < 4; index++) {
		await expect(getDetails(page, index)).toBeHidden()
		await expect(getButton(page, index)).toBeVisible()
	}
	await expect(page.locator(".shape")).toBeVisible()
	await expect(page.locator(".shape")).toHaveAttribute("data-open", "0")
	await expect(page.locator("html")).not.toHaveAttribute("data-landed")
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
	const reach = BRANCH_END * uScale * part
	return branches.map(branch => toScreen([x + branch.x * reach, y + branch.y * reach, 0], { width, height }))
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
			// not waiting for the end of the animation
			await expect(getButton(page, index)).toBeFocused()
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
		// open first: a click that comes too early makes Playwright scroll, and that closes the project
		await expectOpen(page, index)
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
		await expectClosed(page)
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
	await expectOpen(page, 3)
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

test("works when an image fails, in the color of the shape", async ({ page }) => {
	await page.emulateMedia({ colorScheme: "light" })
	const errors = []
	page.on("pageerror", error => errors.push(error.message))
	await page.route(/team-squad-page/, route => route.abort())
	await openWork(page)
	await getButton(page, 1).click()
	await expectOpen(page, 1)
	// the place of the image stays as big as it was
	const { x, y, width, height } = await getMedia(page, 1).boundingBox()
	expect(Math.abs(width / height - 2880 / 1982)).toBeLessThan(.02)
	// the color of the panel in stops.js, #dcdeda
	const place = { x: x + width * .8, y: y + height * .8 }
	expect(await readColor(page, place)).toEqual([0xdc, 0xde, 0xda])
	await expect(getDetails(page, 1).getByRole("link", { name: "Visit site" })).toBeVisible()
	expect(errors).toEqual([])
})

// Stops the clock of the page: after hold() a frame is only drawn by step(), which is done when it is on the screen.
const controlFrames = page => page.addInitScript(() => {
	const request = window.requestAnimationFrame.bind(window)
	let waiting = []
	let now = null
	const cancel = window.cancelAnimationFrame.bind(window)
	let lastId = -1
	// negative ids: never the one of a real frame
	window.requestAnimationFrame = callback => {
		if (now === null) return request(callback)
		waiting.push({ id: --lastId, callback })
		return lastId
	}
	window.cancelAnimationFrame = id => {
		waiting = waiting.filter(item => item.id !== id)
		cancel(id)
	}
	window.hold = () => new Promise(resolve => request(time => {
		now = time
		// the last frame that was already asked for
		request(resolve)
	}))
	window.release = () => {
		now = null
		waiting.splice(0).forEach(({ callback }) => request(callback))
	}
	window.step = milliseconds => new Promise(resolve => request(() => {
		now += milliseconds
		const callbacks = waiting
		waiting = []
		for (const { callback } of callbacks) callback(now)
		request(() => request(resolve))
	}))
})
const hold = page => page.evaluate(() => window.hold())
const step = (page, milliseconds = 1000 / 60) => page.evaluate(time => window.step(time), milliseconds)
const isLanded = page => page.evaluate(() => "landed" in document.documentElement.dataset)

// the box of the drawn panel and the one of the image in the page, in pixels: left, top, width, height
const getPanelAndImage = (page, index) => getMedia(page, index).evaluate(media => {
	const { uOffset: [x, y], uScale, uPanelHeight, uMix } = window.uniforms
	const canvas = document.querySelector(".shape")
	// the camera of renderer.js: 6 away, with a view of 35 degrees. The panel is 2.4 wide.
	const pixels = canvas.clientHeight / 2 / (6 * Math.tan(17.5 * Math.PI / 180))
	const [width, height] = [2.4 * uScale * pixels, uPanelHeight * uScale * pixels]
	const box = media.getBoundingClientRect()
	return {
		mix: uMix,
		panel: [canvas.clientWidth / 2 + x * pixels - width / 2, canvas.clientHeight / 2 - y * pixels - height / 2, width, height],
		image: [box.left, box.top, box.width, box.height]
	}
})

const expectOnImage = async (page, index) => {
	const { mix, panel, image } = await getPanelAndImage(page, index)
	expect(mix).toBe(1)
	panel.forEach((value, side) => expect(Math.abs(value - image[side]), JSON.stringify({ panel, image })).toBeLessThanOrEqual(1))
}

// the image of the project as it is on the screen, without the pixels at its sides
const readMedia = async (page, index) => {
	const { x, y, width, height } = await getMedia(page, index).boundingBox()
	const clip = { x: Math.ceil(x) + 1, y: Math.ceil(y) + 1, width: Math.floor(width) - 3, height: Math.floor(height) - 3 }
	return sharp(await page.screenshot({ clip })).removeAlpha().raw().toBuffer()
}

// the part of the values that differs visibly
const compare = (before, after) => {
	expect(after.length).toBe(before.length)
	return before.reduce((count, value, index) => count + (Math.abs(value - after[index]) > 25 ? 1 : 0), 0) / before.length
}

// a frame of the video that doesn't change anymore, halfway
const freezeVideo = video => video.evaluate(async item => {
	item.play = async () => {}
	item.pause()
	const seeked = new Promise(resolve => item.addEventListener("seeked", resolve, { once: true }))
	item.currentTime = item.duration / 2
	await seeked
})

for (const [index, { title }] of projects.entries()) {
	test(`lands exactly on the image of ${title}, and leaves from it`, async ({ page }) => {
		// the image, also in a project with a video
		await page.route("**/*.mp4", route => route.abort())
		await recordUniforms(page)
		await controlFrames(page)
		await openWork(page)
		const image = getMedia(page, index).locator("img")
		await expect.poll(() => image.evaluate(item => item.complete && item.naturalWidth)).toBeGreaterThan(0)
		await hold(page)
		await getButton(page, index).evaluate(button => button.click())
		let before
		for (let count = 0; !await isLanded(page); count++) {
			expect(count).toBeLessThan(60)
			before = { ...await getPanelAndImage(page, index), amount: await page.locator(".shape").getAttribute("data-open") }
			// only the last frames can be the one before the landing
			if (before.amount > .97) before.pixels = await readMedia(page, index)
			await step(page)
		}
		// the last frame that was on the screen
		before.panel.forEach((value, side) => expect(Math.abs(value - before.image[side]), JSON.stringify(before.panel)).toBeLessThanOrEqual(1))
		const landed = await readMedia(page, index)
		expect(compare(before.pixels, landed)).toBeLessThanOrEqual(.03)

		await page.keyboard.press("Escape")
		await step(page)
		expect(await isLanded(page)).toBe(false)
		await expect(page.locator(".shape")).toBeVisible()
		await expectOnImage(page, index)
		expect(compare(landed, await readMedia(page, index))).toBeLessThanOrEqual(.03)
	})

	test(`the branch of ${title} goes first`, async ({ page }) => {
		await recordUniforms(page)
		await controlFrames(page)
		await openWork(page)
		expect(await page.evaluate(() => window.uniforms.uFirst)).toEqual([0, 0, 0])
		await hold(page)
		await getButton(page, index).evaluate(button => button.click())
		await step(page)
		await step(page)
		const [x, y] = await page.evaluate(() => window.uniforms.uFirst)
		expect(x).toBeCloseTo(branches[index].x)
		expect(y).toBeCloseTo(branches[index].y)
	})
}

// in real time: the browser may need a moment to show an image that was invisible until the landing
for (const [index, { title }] of projects.entries()) {
	test(`shows no empty place at the first landing on ${title}`, async ({ page }) => {
		await page.emulateMedia({ colorScheme: "light" })
		await page.route("**/*.mp4", route => route.abort())
		await openWork(page)
		const image = getMedia(page, index).locator("img")
		await expect.poll(() => image.evaluate(item => item.complete && item.naturalWidth)).toBeGreaterThan(0)
		const session = await page.context().newCDPSession(page)
		const frames = []
		session.on("Page.screencastFrame", ({ data, metadata, sessionId }) => {
			frames.push({ data, time: metadata.timestamp })
			// the page can be closed already
			session.send("Page.screencastFrameAck", { sessionId }).catch(() => {})
		})
		await session.send("Page.startScreencast", { format: "png", everyNthFrame: 1 })
		const landing = await page.evaluate(async index => {
			const { dataset } = document.documentElement
			const nextFrame = () => new Promise(requestAnimationFrame)
			document.querySelectorAll(".branch")[index].click()
			while (!("landed" in dataset)) await nextFrame()
			const time = (performance.timeOrigin + performance.now()) / 1000
			for (let count = 0; count < 20; count++) await nextFrame()
			return time
		}, index)
		await session.send("Page.stopScreencast")
		// in seconds: from a few frames before the landing
		const around = frames.filter(({ time }) => time > landing - .06)
		expect(around.some(({ time }) => time >= landing - .01)).toBe(true)
		const box = await getMedia(page, index).boundingBox()
		for (const { data, time } of around) {
			const picture = sharp(Buffer.from(data, "base64"))
			const ratio = (await picture.metadata()).width / page.viewportSize().width
			const [left, top, width, height] = [box.x + 3, box.y + 3, box.width - 6, box.height - 6].map(value => Math.round(value * ratio))
			const pixels = await picture.extract({ left, top, width, height }).removeAlpha().raw().toBuffer()
			let empty = 0
			// the color of .project-media, #dcdeda
			for (let pixel = 0; pixel < pixels.length; pixel += 3) {
				if (pixels[pixel] === 0xdc && pixels[pixel + 1] === 0xde && pixels[pixel + 2] === 0xda) empty++
			}
			expect(empty / (width * height), `${Math.round((time - landing) * 1000)} ms after the landing`).toBeLessThan(.5)
		}
	})
}

test("plays the video when a project closes and opens again before the next frame", async ({ page }) => {
	await openWork(page)
	const video = getMedia(page, 2).locator("video")
	await getButton(page, 2).click()
	await expect.poll(() => isPlaying(video)).toBe(true)
	await page.evaluate(() => {
		document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }))
		document.querySelectorAll(".branch")[2].click()
	})
	await expectOpen(page, 2)
	await expect.poll(() => isPlaying(video)).toBe(true)
})

test("shows the text of a second project when its own branch has opened", async ({ page }) => {
	await openWork(page)
	await getButton(page, 0).click()
	await expectOpen(page, 0)
	const frames = await page.evaluate(async () => {
		const { dataset } = document.querySelector(".shape")
		const text = document.querySelectorAll(".project-text")[3]
		document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }))
		document.querySelectorAll(".branch")[3].click()
		const frames = []
		do {
			await new Promise(requestAnimationFrame)
			await new Promise(resolve => setTimeout(resolve))
			frames.push({ amount: Number(dataset.open), opacity: Number(getComputedStyle(text).opacity) })
		} while (frames.at(-1).opacity < 1)
		return frames
	})
	// the first project closes until here, then the second one opens
	const lowest = frames.reduce((best, { amount }, index) => amount < frames[best].amount ? index : best, 0)
	expect(lowest).toBeGreaterThan(5)
	const firstVisible = frames.findIndex(({ opacity }) => opacity > 0)
	expect(firstVisible).toBeGreaterThan(lowest)
	expect(frames[firstVisible].amount).toBeGreaterThan(.4)
})

test("nothing invisible can be clicked while a project opens or closes, but it can have the focus", async ({ page }) => {
	await openWork(page)
	// the state of some elements in every frame after an action, until they are completely visible
	const record = (action, selector) => page.evaluate(async ([action, selector]) => {
		if (action === "open") document.querySelectorAll(".branch")[0].click()
		else document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }))
		const items = [...document.querySelectorAll(selector)]
		const canFocus = items.every(item => {
			item.focus({ preventScroll: true })
			return document.activeElement === item
		})
		const getOpacity = item => Number(getComputedStyle(item.closest(".project-text") ?? item).opacity)
		const frames = []
		do {
			await new Promise(requestAnimationFrame)
			frames.push(items.map(item => ({ opacity: getOpacity(item), isClickable: getComputedStyle(item).pointerEvents !== "none" })))
		} while (frames.at(-1).some(({ opacity }) => opacity < 1))
		return { canFocus, frames }
	}, [action, selector])
	for (const [action, selector] of [
		["open", ".project:first-child :is(.project-links a, .project-close)"], ["close", ".branch"]
	]) {
		const { canFocus, frames } = await record(action, selector)
		expect(canFocus).toBe(true)
		// in the frame in which the fade starts it is still 0
		const early = frames.filter(items => items.some(({ opacity, isClickable }) => opacity === 0 && isClickable))
		expect(early.length, action).toBeLessThanOrEqual(1)
		expect(frames.at(-1).every(({ isClickable }) => isClickable)).toBe(true)
	}
})

test("opens and closes at once when reduced motion is switched on halfway", async ({ page }) => {
	await controlFrames(page)
	await openWork(page)
	await hold(page)
	await getButton(page, 2).evaluate(button => button.click())
	for (let count = 0; count < 15; count++) await step(page)
	expect(await isLanded(page)).toBe(false)
	await page.emulateMedia({ reducedMotion: "reduce" })
	await step(page)
	await expectOpen(page, 2)
	expect(await getDetails(page, 2).locator(".project-text").evaluate(text => getComputedStyle(text).opacity)).toBe("1")
	await expect(getMedia(page, 2).locator("video")).toBeHidden()
	expect(await allPaused(page)).toBe(true)

	await page.emulateMedia({ reducedMotion: "no-preference" })
	await step(page)
	await page.keyboard.press("Escape")
	for (let count = 0; count < 8; count++) await step(page)
	expect(Number(await page.locator(".shape").getAttribute("data-open"))).toBeGreaterThan(.3)
	await page.emulateMedia({ reducedMotion: "reduce" })
	await step(page)
	await expect(page.locator(".shape")).toHaveAttribute("data-open", "0")
	expect(await getButton(page, 2).evaluate(button => getComputedStyle(button).opacity)).toBe("1")
	await expectClosed(page)
	expect(await allPaused(page)).toBe(true)
})

test("takes over the frame of the video, and starts again after that", async ({ page }) => {
	await recordUniforms(page)
	await controlFrames(page)
	await openWork(page)
	for (const index of [2, 3]) {
		const video = getMedia(page, index).locator("video")
		await getButton(page, index).click()
		await expect.poll(() => isPlaying(video)).toBe(true)
		// a video fills the place of its image, so another ratio would stretch it
		const ratio = await video.evaluate(item => item.videoWidth / item.videoHeight / (item.clientWidth / item.clientHeight))
		expect(Math.abs(ratio - 1)).toBeLessThan(.01)
		await freezeVideo(video)
		await hold(page)
		await step(page)
		const shown = await readMedia(page, index)
		await page.keyboard.press("Escape")
		await step(page)
		expect(await isLanded(page)).toBe(false)
		await expectOnImage(page, index)
		expect(compare(shown, await readMedia(page, index))).toBeLessThanOrEqual(.03)
		// the video waits at that frame while the shape shows it
		expect(await video.evaluate(item => item.currentTime > item.duration / 4)).toBe(true)
		// a visitor who changes their mind gets the same frame back
		await getButton(page, index).evaluate(button => button.click())
		for (let count = 0; !await isLanded(page); count++) {
			expect(count).toBeLessThan(60)
			await step(page)
		}
		expect(compare(shown, await readMedia(page, index))).toBeLessThanOrEqual(.03)
		await page.keyboard.press("Escape")
		for (let count = 0; count < 40; count++) await step(page)
		await expectClosed(page)
		await expect.poll(() => video.evaluate(item => item.currentTime)).toBe(0)
		await page.evaluate(() => window.release())
	}
})

// the place and width of the shape in every frame until it is done, as a part of the screen
const recordFrames = (page, isDone) => page.evaluate(async isDone => {
	const canvas = document.querySelector(".shape")
	const pixels = canvas.clientHeight / 2 / (6 * Math.tan(17.5 * Math.PI / 180))
	const frames = []
	while (true) {
		const { uOffset: [x, y], uScale, uMix, uFirst } = window.uniforms
		// the blob is 3 wide and the panel 2.4. Without a first branch it is the blob at rest.
		const width = uScale * (uFirst.some(Boolean) ? 3 + (2.4 - 3) * uMix : 3)
		frames.push([x * pixels / innerWidth, y * pixels / innerHeight, width * pixels / innerWidth])
		if (isDone === ("landed" in document.documentElement.dataset) && (isDone || canvas.dataset.open === "0")) return frames
		await new Promise(requestAnimationFrame)
	}
}, isDone)

for (const index of [0, 3]) {
	test(`never jumps while ${projects[index].title} opens and closes`, async ({ page }) => {
		await recordUniforms(page)
		await openWork(page)
		for (const isOpening of [true, false]) {
			const recording = recordFrames(page, isOpening)
			await (isOpening ? getButton(page, index).evaluate(button => button.click()) : page.keyboard.press("Escape"))
			const frames = await recording
			expect(frames.length).toBeGreaterThan(8)
			for (let frame = 1; frame < frames.length; frame++) {
				frames[frame].forEach((value, part) => expect(Math.abs(value - frames[frame - 1][part])).toBeLessThanOrEqual(.12))
			}
			if (isOpening) await expectOnImage(page, index)
		}
	})
}

// the lowest and highest progress the shape has while a project isn't completely closed
const recordProgress = page => page.evaluate(() => {
	const { dataset } = document.querySelector(".shape")
	window.progresses = []
	const record = () => {
		if (Number(dataset.open) > 0) window.progresses.push(Number(dataset.progress))
		requestAnimationFrame(record)
	}
	record()
})

const waitForAmount = (page, amount) =>
	page.waitForFunction(amount => Number(document.querySelector(".shape").dataset.open) >= amount, amount)

for (const [moment, amount] of [["fully open", 1], ["halfway open", .3]]) {
	for (const [way, name, leave] of [
		["when the visitor scrolls away", "stack", page => goTo(page, "stack")],
		["after a link in the header", "contact", page =>
			page.getByRole("banner").getByRole("link", { name: "Contact" }).evaluate(link => link.click())]
	]) {
		test(`closes ${way}, ${moment}`, async ({ page }) => {
			await openWork(page)
			await recordProgress(page)
			await getButton(page, 3).evaluate(button => button.click())
			await waitForAmount(page, amount)
			await leave(page)
			await expectClosed(page)
			expect(await allPaused(page)).toBe(true)
			await page.waitForFunction(goal => {
				const { resting, progress } = document.querySelector(".shape").dataset
				return resting === "true" && Math.abs(progress - goal) < .3
			}, names.indexOf(name))
			const progresses = await page.evaluate(() => window.progresses)
			expect(progresses.length).toBeGreaterThan(5)
			expect(Math.min(...progresses)).toBeGreaterThanOrEqual(WORK - .2001)
			expect(Math.max(...progresses)).toBeLessThanOrEqual(WORK + .2001)
		})
	}
}

for (const endsOpen of [false, true]) {
	test(`ends ${endsOpen ? "open" : "closed"} after quick presses`, async ({ page }) => {
		await openWork(page)
		await page.evaluate(async endsOpen => {
			const press = () => document.querySelectorAll(".branch")[2].click()
			for (let count = 0; count < 5; count++) {
				press()
				await new Promise(resolve => setTimeout(resolve, 45))
				document.activeElement.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }))
				await new Promise(resolve => setTimeout(resolve, 45))
			}
			if (endsOpen) press()
		}, endsOpen)
		if (endsOpen) {
			await expectOpen(page, 2)
			await expect.poll(() => isPlaying(getMedia(page, 2).locator("video"))).toBe(true)
		} else {
			await expect(getButton(page, 2)).toBeFocused()
			await expectClosed(page)
			expect(await allPaused(page)).toBe(true)
		}
	})
}

test("stays on the image after resizing, open or halfway open", async ({ page }) => {
	await recordUniforms(page)
	await controlFrames(page)
	await openWork(page)
	await hold(page)
	await getButton(page, 1).evaluate(button => button.click())
	for (let count = 0; count < 20; count++) await step(page)
	expect(await isLanded(page)).toBe(false)
	await page.setViewportSize({ width: 700, height: 900 })
	for (let count = 0; count < 45; count++) await step(page)
	expect(await isLanded(page)).toBe(true)
	await expectOnImage(page, 1)
	await page.setViewportSize({ width: 1000, height: 740 })
	await step(page)
	expect(await isLanded(page)).toBe(true)
	await page.keyboard.press("Escape")
	await step(page)
	await expectOnImage(page, 1)
})

// after a pause the browser can give the first frame the time of the last one
test("closes when no time has passed in the first frame", async ({ page }) => {
	await controlFrames(page)
	await openWork(page)
	await getButton(page, 0).click()
	await expectOpen(page, 0)
	await hold(page)
	// the time of the last drawn frame is the one of this clock from here on
	await page.evaluate(() => dispatchEvent(new Event("scroll")))
	await step(page, 0)
	await page.keyboard.press("Escape")
	await step(page, 0)
	expect(await isLanded(page)).toBe(false)
	await page.evaluate(() => window.release())
	await expectClosed(page)
})

test("another project waits until the first one is closed", async ({ page }) => {
	await openWork(page)
	await getButton(page, 0).click()
	await expectOpen(page, 0)
	await page.keyboard.press("Escape")
	await getButton(page, 3).evaluate(button => button.click())
	await expectOpen(page, 3)
})

test("stops drawing while a project is open and at rest", async ({ page }) => {
	await page.addInitScript(() => {
		window.askedFrames = 0
		const request = window.requestAnimationFrame
		window.requestAnimationFrame = callback => {
			window.askedFrames++
			return request.call(window, callback)
		}
	})
	await openWork(page)
	await getButton(page, 0).click()
	await expectOpen(page, 0)
	// the frames that were asked for before the landing are over
	const count = () => page.evaluate(() => new Promise(resolve => {
		const before = window.askedFrames
		setTimeout(() => resolve(window.askedFrames - before), 250)
	}))
	await expect.poll(count).toBe(0)
	await page.keyboard.press("Escape")
	await expect.poll(count).toBeGreaterThan(5)
})

test("loads the images when the shape rests at Work, not before", async ({ page }) => {
	const requested = new Set()
	page.on("request", request => {
		const name = projects.map(({ image }) => image.replace(".png", "")).find(name => request.url().includes(`/${name}.`))
		if (name && request.resourceType() === "image") requested.add(name)
	})
	await page.goto("/")
	await page.locator("html[data-shape]").waitFor()
	// before the shape runs the page is short, and the browser may already load images that are near the screen
	const before = [...requested]
	expect(before.length).toBeLessThan(4)
	await goToProgress(page, 1.6)
	expect([...requested]).toEqual(before)
	await goTo(page, "work")
	await expect.poll(() => requested.size).toBe(4)
})

test("opens a project when nothing is ever drawn", async ({ page }) => {
	await page.addInitScript(() => window.requestAnimationFrame = () => 1)
	await page.goto("/")
	await expect(page.locator("html")).toHaveAttribute("data-shape", "running")
	await getButton(page, 0).click()
	await expect(getDetails(page, 0)).toBeVisible()
	await expect(getTitle(page, 0)).toBeFocused()
	await expect(getMedia(page, 0)).toHaveCSS("opacity", "1")
	await expect.poll(() => getMedia(page, 0).locator("img").evaluate(image => image.naturalWidth)).toBeGreaterThan(0)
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

test("is the plain list after a lost context with a project halfway open", async ({ page }) => {
	await controlFrames(page)
	await openWork(page)
	await hold(page)
	await getButton(page, 1).evaluate(button => button.click())
	for (let count = 0; count < 20; count++) await step(page)
	expect(await isLanded(page)).toBe(false)
	await page.evaluate(() => {
		window.contextLoser = document.querySelector(".shape").getContext("webgl2").getExtension("WEBGL_lose_context")
		window.contextLoser.loseContext()
	})
	await expect(page.locator("html")).not.toHaveAttribute("data-shape")
	await page.evaluate(() => window.release())
	await expectPlainList(page)
	for (let index = 0; index < 4; index++) await expect(getMedia(page, index)).toHaveCSS("opacity", "1")
	await page.evaluate(() => window.contextLoser.restoreContext())
	await expectClosed(page)
	await page.keyboard.press("Enter")
	await expectOpen(page, 1)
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

const getPreview = (page, index) => page.locator(".project-preview").nth(index)
const getPreviews = page => page.locator(".project-preview")
// the previews that can be seen at this moment, also while they fade
const countShown = page => getPreviews(page).evaluateAll(items => items.filter(item => {
	const { display, visibility, opacity } = getComputedStyle(item)
	return display !== "none" && visibility !== "hidden" && Number(opacity) > 0
}).length)

const overlaps = (a, b) => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height

test.describe("previews", () => {
	test.skip(({ viewport }) => viewport.width !== 1440, "previews are for big screens")

	test("every project name shows its own image on the outside, in the screen and over nothing else", async ({ page }) => {
		await openWork(page)
		await expect(getPreviews(page)).toHaveCount(4)
		await expect(getPreviews(page).first()).toHaveAttribute("aria-hidden", "true")
		await expect(page.locator(".branch ~ .project-preview")).toHaveCount(4)
		const { width, height } = page.viewportSize()
		const blob = await page.locator(".blob").boundingBox()
		for (const [index, { image, title }] of projects.entries()) {
			await expect(getPreview(page, index)).toBeHidden()
			await getButton(page, index).hover()
			await expect(getPreview(page, index)).toHaveCSS("opacity", "1", { timeout: 300 })
			await expect(page.locator(".project-preview img").nth(index)).toHaveJSProperty("complete", true)
			expect(await page.locator(".project-preview img").nth(index).evaluate(item => item.currentSrc)).toContain(image.replace(/\.png$/, ""))
			expect(await countShown(page), title).toBe(1)
			const [box, name] = await Promise.all([getPreview(page, index).boundingBox(), getButton(page, index).boundingBox()])
			if (branches[index].x < 0) expect(box.x + box.width, `${title} on the outside`).toBeLessThanOrEqual(name.x)
			else expect(box.x, `${title} on the outside`).toBeGreaterThanOrEqual(name.x + name.width)
			expect(box.x).toBeGreaterThanOrEqual(0)
			expect(box.y).toBeGreaterThanOrEqual(0)
			expect(box.x + box.width).toBeLessThanOrEqual(width)
			expect(box.y + box.height).toBeLessThanOrEqual(height)
			expect(overlaps(box, blob), `${title} over the blob`).toBe(false)
			// the preview and the name are together at the middle of the name
			expect(Math.abs(box.y + box.height / 2 - (name.y + name.height / 2))).toBeLessThan(2)
			const covered = [
				...await getTextBoxes(page),
				...await page.locator(".scroll-line, header :is(a, button)").evaluateAll(items => items.filter(item => item.checkVisibility({ visibilityProperty: true, opacityProperty: true })).map(item => {
					const { x, y, width, height } = item.getBoundingClientRect()
					return { name: item.className || item.tagName, x, y, width, height }
				}))
			].filter(text => overlaps(box, text))
			expect(covered.map(({ name }) => name), `${title} over text`).toEqual([])
		}
	})

	test("a preview is gone when the mouse leaves, and also comes with the keyboard focus", async ({ page }) => {
		await openWork(page)
		await getButton(page, 1).hover()
		await expect(getPreview(page, 1)).toHaveCSS("opacity", "1")
		await page.mouse.move(5, 5)
		expect(await countShown(page)).toBe(0)
		await getButton(page, 3).focus()
		await page.keyboard.press("Shift+Tab")
		await page.keyboard.press("Tab")
		await expect(getButton(page, 3)).toBeFocused()
		await expect(getPreview(page, 3)).toHaveCSS("opacity", "1", { timeout: 300 })
		expect(await countShown(page)).toBe(1)
		await getButton(page, 3).blur()
		expect(await countShown(page)).toBe(0)
	})

	test("moving quickly over all names leaves one preview", async ({ page }) => {
		await openWork(page)
		const boxes = await Promise.all([0, 1, 2, 3].map(index => getButton(page, index).boundingBox()))
		for (let round = 0; round < 3; round++) {
			for (const { x, y, width, height } of boxes) {
				await page.mouse.move(x + width / 2, y + height / 2, { steps: 2 })
				// leaving is at once: the one before is never visible next to the new one
				expect(await countShown(page)).toBeLessThanOrEqual(1)
			}
		}
		await expect(getPreview(page, 3)).toHaveCSS("opacity", "1")
		expect(await countShown(page)).toBe(1)
	})

	test("clicking while the preview fades in shows no preview in the open project", async ({ page }) => {
		await openWork(page)
		for (const index of [0, 3]) {
			await getButton(page, index).hover()
			await getButton(page, index).click()
			// at once: no wait for the end of a fade
			expect(await countShown(page)).toBe(0)
			await expectOpen(page, index)
			await getClose(page, index).click()
			await expectClosed(page)
			await page.mouse.move(5, 5)
		}
	})

	test("with reduced motion the preview is there at once", async ({ page }) => {
		await page.emulateMedia({ reducedMotion: "reduce" })
		await openWork(page)
		await getButton(page, 0).hover()
		await expect(getPreview(page, 0)).toHaveCSS("transition-duration", "0s")
		await expect(getPreview(page, 0)).toHaveCSS("opacity", "1")
	})
})

test("there are no previews below 1200px and no request for them", async ({ page }) => {
	test.skip(page.viewportSize().width !== 1440, "sets its own sizes")
	const sources = []
	for (const [size, hasTouch] of [[{ width: 1199, height: 900 }, false], [{ width: 390, height: 844 }, true]]) {
		const context = await page.context().browser().newContext({ viewport: size, hasTouch })
		const small = await context.newPage()
		const requests = []
		small.on("request", request => requests.push(request.url()))
		await small.goto("/")
		await small.locator("html[data-shape]").waitFor()
		await goTo(small, "work")
		await getButton(small, 0).hover({ force: true })
		await getButton(small, 0).focus()
		expect(await countShown(small), `${size.width} wide`).toBe(0)
		await expect(getPreview(small, 0)).toBeHidden()
		sources.push(...await small.locator(".project-preview img").evaluateAll(items => items.map(item => item.getAttribute("src"))))
		for (const source of sources) expect(requests.filter(url => url.endsWith(source)), `${source} at ${size.width}`).toEqual([])
		await context.close()
	}
	expect(sources).toHaveLength(8)
})

// The names of the projects stand on one line, the words next to each other, and fit in the screen
for (const size of [{ width: 1440, height: 900 }, { width: 390, height: 844 }, { width: 320, height: 568 }, { width: 1024, height: 700 }, { width: 820, height: 1180 }]) {
	test(`the names of the projects are on one line and in view at ${size.width}×${size.height}`, async ({ page }) => {
		test.skip((page.viewportSize().width === 390) !== (size.width === 390), "is for the other project")
		await page.setViewportSize(size)
		await openWork(page)
		const found = await page.locator(".branch").evaluateAll(items => items.map(item => {
			const { left, right } = item.getBoundingClientRect()
			return { name: item.textContent, left, right, wrap: getComputedStyle(item).whiteSpace }
		}))
		expect(found).toHaveLength(4)
		for (const { name, left, right, wrap } of found) {
			expect(wrap, name).toBe("nowrap")
			expect(left, `${name} starts in view`).toBeGreaterThanOrEqual(0)
			expect(right, `${name} ends in view`).toBeLessThanOrEqual(size.width)
		}
		// the lines of the text inside the button: a button has a minimum height
		const lines = await page.locator(".branch .link-line").evaluateAll(items => items.map(item => {
			const range = document.createRange()
			range.selectNodeContents(item)
			return [item.textContent, range.getClientRects().length]
		}))
		for (const [name, count] of lines) expect(count, `${name} is one line`).toBe(1)
		expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), "no horizontal scroll").toBe(true)
	})
}

test("the names of the projects in the plain list are on one line", async ({ browser, baseURL }) => {
	const context = await browser.newContext({ javaScriptEnabled: false, viewport: { width: 320, height: 568 } })
	const page = await context.newPage()
	await page.goto(baseURL)
	const lines = await page.locator(".project h3").evaluateAll(items => items.map(item => {
		const range = document.createRange()
		range.selectNodeContents(item)
		return [item.textContent, range.getClientRects().length, item.getBoundingClientRect().right]
	}))
	for (const [name, count, right] of lines) {
		expect(count, `${name} is one line`).toBe(1)
		expect(right).toBeLessThanOrEqual(320)
	}
	await context.close()
})
