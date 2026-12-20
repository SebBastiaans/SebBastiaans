import { test, expect } from "@playwright/test"
import sharp from "sharp"
import { goTo, goToProgress } from "./go-to.js"

const getMedia = (page, name) => page.locator(`[data-stop="${name}"]`)

const getOpacity = locator => locator.evaluate(item => Number(getComputedStyle(item).opacity))

// the part of the element that is on screen, in whole pixels. skipped: how much of it is above the screen
const getVisibleBox = locator => locator.evaluate(item => {
	const { left, top, right, bottom } = item.getBoundingClientRect()
	const x = Math.ceil(left), y = Math.ceil(Math.max(top, 0))
	return { x, y, width: Math.floor(right) - x, height: Math.floor(Math.min(bottom, innerHeight)) - y, skipped: y - top }
})

// the part of the pixels that differs visibly between two moments, each read at the place of the element at that moment
const compareMoments = async (page, name, moments) => {
	const shots = []
	for (const progress of moments) {
		await goToProgress(page, progress)
		const { skipped, ...clip } = await getVisibleBox(getMedia(page, name))
		const { data, info } = await sharp(await page.screenshot({ clip })).removeAlpha().raw().toBuffer({ resolveWithObject: true })
		shots.push({ data, info, skipped: Math.round(skipped) })
	}
	const [before, after] = shots
	const start = Math.max(before.skipped, after.skipped)
	const end = Math.min(before.skipped + before.info.height, after.skipped + after.info.height)
	const { width, channels } = before.info
	expect(end - start).toBeGreaterThan(100)
	let different = 0
	for (let y = start; y < end; y++) for (let x = 0; x < width; x++) {
		const a = ((y - before.skipped) * width + x) * channels
		const b = ((y - after.skipped) * width + x) * channels
		if ([0, 1, 2].some(channel => Math.abs(before.data[a + channel] - after.data[b + channel]) > 25)) different++
	}
	return different / ((end - start) * width)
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

// the part of the shape that is on screen, from 0 to 1. Landed, the image of the page is the shape.
const getShapeOnScreen = page => page.evaluate(() => {
	if (document.documentElement.dataset.work === "landed") {
		const { top, bottom, height } = document.querySelector("[data-stop='work-first']").getBoundingClientRect()
		return (Math.min(bottom, innerHeight) - Math.max(top, 0)) / height
	}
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

// text with a shape behind it has more than one color when the text itself is invisible
const expectNothingBehind = async (page, selector, moments) => {
	await page.addStyleTag({ content: "header, main { visibility: hidden }" })
	for (const progress of moments) {
		await goToProgress(page, progress)
		const boxes = await page.locator(selector).evaluateAll(items => items.map(item => {
			const { left, top, right, bottom } = item.getBoundingClientRect()
			return { x: left, y: Math.max(top, 0), width: right - left, height: Math.min(bottom, innerHeight) - Math.max(top, 0) }
		}).filter(({ height }) => height >= 1))
		for (const clip of boxes) {
			const { channels } = await sharp(await page.screenshot({ clip })).stats()
			expect.soft(Math.max(...channels.map(({ stdev }) => stdev)), `shape behind text at ${progress}`).toBe(0)
		}
	}
}

const range = (start, end, step = .05) =>
	Array.from({ length: Math.round((end - start) / step) + 1 }, (_, index) => Number((start + index * step).toFixed(2)))

test("hands over to the real image", async ({ page }) => {
	await page.goto("/")
	await expect(page.locator(".shape")).toBeVisible()
	await goTo(page, "work-first")
	await expect(page.locator("html")).toHaveAttribute("data-work", "landed")
	await expect(page.locator(".shape")).toBeHidden()
	expect(await getOpacity(getMedia(page, "work-first"))).toBe(1)
	await goTo(page, "intro")
	await expect(page.locator("html")).not.toHaveAttribute("data-work", "landed")
	await expect(page.locator(".shape")).toBeVisible()
	expect(await getOpacity(getMedia(page, "work-first"))).toBe(0)
})

test("draws and uploads nothing while the images are in charge", async ({ page }) => {
	await page.addInitScript(() => {
		window.calls = { drawElements: 0, texImage2D: 0 }
		for (const name of Object.keys(window.calls)) {
			const original = WebGL2RenderingContext.prototype[name]
			WebGL2RenderingContext.prototype[name] = function(...options) {
				window.calls[name]++
				original.apply(this, options)
			}
		}
	})
	const getCalls = () => page.evaluate(() => ({ ...window.calls }))
	await page.goto("/")
	await goTo(page, "work-first")
	const landed = await getCalls()
	await goTo(page, "work-last")
	const video = getMedia(page, "work-last").locator("video")
	await expect.poll(() => video.evaluate(item => item.currentTime)).toBeGreaterThan(.2)
	// keeps the loop of the shape running, while a video plays
	await page.evaluate(async () => {
		for (let count = 0; count < 30; count++) {
			scrollBy({ top: count % 2 ? -20 : 20, behavior: "instant" })
			await new Promise(requestAnimationFrame)
		}
	})
	expect(await getCalls()).toEqual(landed)
	await goToProgress(page, 3.3)
	const left = await getCalls()
	expect(left.drawElements).toBeGreaterThan(landed.drawElements)
	expect(left.texImage2D).toBeGreaterThan(landed.texImage2D)
})

// Scrolls in steps of 25 pixels per frame, which is 1500 pixels per second. Returns the box of the shape and the box of
// the image at the moment the shape takes over from the image, or the other way around.
const scrollPastHandover = (page, imageName, targetName) => page.evaluate(async ([imageName, targetName]) => {
	const root = document.documentElement
	const canvas = document.querySelector(".shape")
	const image = document.querySelector(`[data-stop="${imageName}"]`)
	const target = document.querySelector(`[data-stop="${targetName}"]`).getBoundingClientRect()
	const goal = scrollY + target.top + target.height / 2 - innerHeight / 2
	const wasLanded = root.dataset.work === "landed"
	const getBoxes = () => {
		const { uOffset: [x, y], uScale, uPanelHeight } = window.uniforms
		// the camera of renderer.js: 6 away, with a view of 35 degrees. The panel is 2.4 wide.
		const pixels = canvas.clientHeight / 2 / (6 * Math.tan(17.5 * Math.PI / 180))
		const [width, height] = [2.4 * uScale * pixels, uPanelHeight * uScale * pixels]
		const box = image.getBoundingClientRect()
		return {
			shape: [canvas.clientWidth / 2 + x * pixels - width / 2, canvas.clientHeight / 2 - y * pixels - height / 2, width, height],
			image: [box.left, box.top, box.width, box.height]
		}
	}
	let boxes
	while (!boxes) {
		const before = getBoxes()
		const distance = goal - scrollY
		scrollBy({ top: Math.sign(distance) * Math.min(Math.abs(distance), 25), behavior: "instant" })
		await new Promise(requestAnimationFrame)
		// the loop of the shape has its turn in the same frame, maybe after this one
		await new Promise(resolve => setTimeout(resolve))
		const isLanded = root.dataset.work === "landed"
		if (wasLanded && !isLanded) boxes = getBoxes()
		// nothing is drawn anymore in the frame of the landing, so this is the last drawing before it
		if (!wasLanded && isLanded) boxes = before
	}
	return boxes
}, [imageName, targetName])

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
	for (const method of ["uniform1f", "uniform3fv"]) {
		const original = prototype[method]
		prototype[method] = function(location, value) {
			window.uniforms[names.get(location)] = typeof value === "number" ? value : [...value]
			original.call(this, location, value)
		}
	}
})

for (const [image, from, to] of [
	["work-first", "work-first", "about"], ["work-first", "about", "work-first"],
	["work-last", "work-last", "stack"], ["work-last", "stack", "work-last"]
]) {
	test(`doesn't jump at the image while scrolling from ${from} to ${to}`, async ({ page }) => {
		await recordUniforms(page)
		await page.goto("/")
		await goTo(page, from)
		const boxes = await scrollPastHandover(page, image, to)
		boxes.shape.forEach((value, index) => expect(Math.abs(value - boxes.image[index]), JSON.stringify(boxes)).toBeLessThan(8))
	})
}

test("never hides an image with reduced motion", async ({ page }) => {
	await page.goto("/")
	await goTo(page, "stack")
	expect(await getOpacity(getMedia(page, "work-last"))).toBe(0)
	// also when it is switched on while the page is open
	await page.emulateMedia({ reducedMotion: "reduce" })
	expect(await getOpacity(getMedia(page, "work-last"))).toBe(1)
	for (const [from, to] of [["about", "work-first"], ["work-last", "stack"]]) {
		await goTo(page, from)
		const hidden = await page.evaluate(async to => {
			const target = document.querySelector(`[data-stop="${to}"]`)
			const hidden = []
			while (target.getBoundingClientRect().top > 0) {
				scrollBy({ top: 60, behavior: "instant" })
				await new Promise(requestAnimationFrame)
				await new Promise(requestAnimationFrame)
				for (const item of document.querySelectorAll(".project-media")) {
					const { top, bottom } = item.getBoundingClientRect()
					if (bottom > 0 && top < innerHeight && getComputedStyle(item).opacity !== "1") hidden.push(scrollY)
				}
			}
			return hidden
		}, to)
		expect(hidden).toEqual([])
	}
})

test("lands exactly on the image", async ({ page }) => {
	await page.goto("/")
	expect(await compareMoments(page, "work-first", [1.79, 1.81])).toBeLessThanOrEqual(.03)
})

test("leaves exactly from the last image", async ({ page }) => {
	await page.goto("/")
	await page.getByRole("button", { name: "Pause videos" }).click()
	expect(await compareMoments(page, "work-last", [3.19, 3.21])).toBeLessThanOrEqual(.03)
})

test("takes over the frame of the video", async ({ page }) => {
	await page.goto("/")
	await goTo(page, "work-last")
	const video = getMedia(page, "work-last").locator("video")
	await expect.poll(() => video.evaluate(item => item.currentTime)).toBeGreaterThan(.5)
	// a frame that doesn't change anymore. A pause alone isn't enough, the page starts the video again
	await video.evaluate(async item => {
		item.play = async () => {}
		item.pause()
		const seeked = new Promise(resolve => item.addEventListener("seeked", resolve, { once: true }))
		item.currentTime = item.duration / 2
		await seeked
	})
	expect(await compareMoments(page, "work-last", [3.19, 3.21])).toBeLessThanOrEqual(.03)
})

test("leaves no image hidden after a jump", async ({ page }) => {
	await page.goto("/")
	for (const name of ["contact", "work-last", "work-first", "contact", "work-first"]) {
		await goTo(page, name)
		const opacities = await page.locator(".project-media").evaluateAll(items => items.filter(item => {
			const { top, bottom } = item.getBoundingClientRect()
			return bottom > 0 && top < innerHeight
		}).map(item => getComputedStyle(item).opacity))
		if (name !== "contact") expect(opacities.length).toBeGreaterThan(0)
		expect(opacities.every(opacity => opacity === "1"), `an image is hidden at ${name}`).toBe(true)
	}
})

test("shows the first image right away when coming from below", async ({ page }) => {
	await page.goto("/")
	await goTo(page, "contact")
	expect(await getOpacity(getMedia(page, "work-first"))).toBe(1)
})

test("shows the first image after the link in the header", async ({ page }) => {
	await page.goto("/")
	await page.getByRole("banner").getByRole("link", { name: "Work" }).click()
	await page.waitForFunction(() => document.querySelector(".shape").dataset.resting === "true" && scrollY > 0)
	await expect(getMedia(page, "work-first")).toBeInViewport()
	await expect(page.locator("html")).toHaveAttribute("data-work", "landed")
	expect(await getOpacity(getMedia(page, "work-first"))).toBe(1)
})

test("stays aligned after resizing", async ({ page }) => {
	await page.goto("/")
	await goTo(page, "work-first")
	await page.setViewportSize({ width: 900, height: 700 })
	expect(await compareMoments(page, "work-first", [1.79, 1.81])).toBeLessThanOrEqual(.03)
})

test("works when an image fails", async ({ page }) => {
	const errors = []
	page.on("pageerror", error => errors.push(error.message))
	await page.route(/team-squad-page/, route => route.abort())
	await page.emulateMedia({ colorScheme: "light" })
	await page.goto("/")
	await goToProgress(page, 1.7)
	// a place on the panel, next to and below the text of Work
	const { width, height } = page.viewportSize()
	const clip = { x: Math.round(width * .6), y: Math.round(height * .9), width: 10, height: 10 }
	const { channels } = await sharp(await page.screenshot({ clip })).stats()
	// the color of the panel in stops.js, #dcdeda
	expect(channels.slice(0, 3).map(({ mean }) => mean)).toEqual([0xdc, 0xde, 0xda])
	await goTo(page, "work-first")
	expect(errors).toEqual([])
	await expect(page.getByAltText("Screenshot of Squad page")).toBeVisible()
	expect(await getOpacity(getMedia(page, "work-first"))).toBe(1)
})

test("shows every image on paper", async ({ page }) => {
	await page.goto("/")
	await goTo(page, "about")
	expect(await getOpacity(getMedia(page, "work-first"))).toBe(0)
	await page.emulateMedia({ media: "print" })
	expect(await getOpacity(getMedia(page, "work-first"))).toBe(1)
	await expect(page.locator(".shape")).toBeHidden()
	await expect(page.locator("#stack hr")).toBeVisible()
})

test("hides no image when nothing is ever drawn", async ({ page }) => {
	await page.addInitScript(() => window.requestAnimationFrame = () => 1)
	await page.goto("/")
	await expect(page.locator("html")).toHaveAttribute("data-shape", "running")
	for (const name of ["work-first", "work-last"]) expect(await getOpacity(getMedia(page, name))).toBe(1)
})

test("stays in view from About to the first project", async ({ page }) => {
	await zoomOut(page)
	await page.goto("/")
	for (const progress of range(1, 2)) {
		await goToProgress(page, progress)
		expect.soft(await getShapeOnScreen(page), `part of the shape on screen at ${progress}`).toBeGreaterThanOrEqual(.6)
	}
})

test("opens into the image of the first project, in full view", async ({ page }) => {
	await zoomOut(page)
	await page.goto("/")
	const shrink = picture => picture.resize(48, 32, { fit: "fill" }).flatten().raw().toBuffer()
	await goToProgress(page, 1.5)
	expect(await getShapeOnScreen(page)).toBeGreaterThan(.95)
	const drawing = await page.locator(".shape").evaluate(canvas => canvas.toDataURL().split(",")[1])
	// without the empty space around the shape
	const shape = await shrink(sharp(await sharp(Buffer.from(drawing, "base64")).trim().toBuffer()))
	await goTo(page, "work-first")
	const { skipped, ...clip } = await getVisibleBox(getMedia(page, "work-first"))
	const image = await shrink(sharp(await page.screenshot({ clip })))
	const difference = shape.reduce((sum, value, index) => sum + Math.abs(value - image[index]), 0) / shape.length
	expect(difference).toBeLessThan(10)
})

test("passes the text of Work without touching it", async ({ page }) => {
	await page.goto("/")
	await expectNothingBehind(page, "#about h2, #about li, .work-intro > *, .project:first-child .project-text > *", range(1, 1.75))
})

test("leaves the last project without touching text", async ({ page }) => {
	await page.goto("/")
	await expectNothingBehind(page, ".project:last-child .project-text > *, #stack h2, #stack h3, #stack li", range(3.25, 4))
})
