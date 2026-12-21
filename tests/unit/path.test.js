import { test } from "node:test"
import assert from "node:assert/strict"
import { findLift, getFreeSpace, mixPassing, mixPoses } from "../../src/shape/path.js"
import { getStop, stops } from "../../src/shape/stops.js"

const halfHeight = 2
const wide = { width: 1440, height: 900, visibleHeight: 900, halfWidth: 3.2, halfHeight, isNarrow: false }
const narrow = { width: 390, height: 844, visibleHeight: 844, halfWidth: halfHeight * 390 / 844, halfHeight, isNarrow: true }

const assertClose = (actual, expected) => {
	for (const key of ["x", "y", "scale"]) assert.ok(Math.abs(actual[key] - expected[key]) < 1e-9, `${key}: ${actual[key]} and not ${expected[key]}`)
}

// the blob far below the middle of the screen, as it is when the page is still above Work
const low = { x: 0, y: -2.5, scale: .5, formWidth: 3 }
const high = { x: .3, y: .4, scale: .4, formWidth: 2 }

for (const screen of [wide, narrow]) {
	// About passes text, Work falls like water, see fall.test.js
	for (const index of [1]) {
		const { name, passing } = getStop(index, screen.isNarrow)
		const situation = `${name} on a ${screen.isNarrow ? "narrow" : "wide"} screen`

		test(`the shape rests exactly at its stop, also below the screen: ${situation}`, () => {
			assertClose(mixPassing(passing, low, high, 0, 200, screen), low)
			assertClose(mixPassing(passing, high, low, 1, 200, screen), low)
		})

		test(`the shape never jumps on its way: ${situation}`, () => {
			let before = mixPassing(passing, low, high, 0, 200, screen)
			for (let step = 1; step <= 1000; step++) {
				const now = mixPassing(passing, low, high, step / 1000, 200, screen)
				for (const key of ["x", "y", "scale"]) assert.ok(Math.abs(now[key] - before[key]) < .1, `${key} at ${step / 1000}`)
				before = now
			}
		})
	}
}

test("the shape stays in view while the next stop is still below the screen", () => {
	const { passing } = getStop(1, false)
	const { y } = mixPassing(passing, high, { ...low, y: -6 }, .7, 200, wide)
	// 80% of the height of the screen
	assert.ok(Math.abs(y - -.6 * halfHeight) < 1e-9)
})

test("the free space is next to the text, and in the middle of the screen when there is room", () => {
	const toPixels = ({ x, width }, screen) => {
		const pixels = screen.width / 2 / screen.halfWidth
		return { middle: (x + screen.halfWidth) * pixels, width: width * pixels }
	}
	const roomy = toPixels(getFreeSpace(200, 1, wide), wide)
	assert.ok(Math.abs(roomy.middle - 720) < 1e-9)
	const tight = toPixels(getFreeSpace(900, 3, wide), wide)
	assert.ok(Math.abs(tight.width - (1440 - 900 - 48)) < 1e-9)
	assert.ok(Math.abs(tight.middle - tight.width / 2 - 924) < 1e-9)
})

test("the shape keeps a size when the text leaves no room, with very big text", () => {
	for (const textRight of [342, 366, 390, 600]) {
		assert.ok(getFreeSpace(textRight, 1, narrow).width > 0, `text up to ${textRight}`)
		for (let whole = 0; whole <= 1; whole += .05)
			assert.ok(mixPassing(getStop(1, true).passing, low, high, whole, textRight, narrow).scale > 0, `text up to ${textRight} at ${whole}`)
	}
})

test("going straight to the next stop starts and ends exactly there", () => {
	for (const { movesFirst } of stops) {
		assertClose(mixPoses(movesFirst, low, high, 0), low)
		assertClose(mixPoses(movesFirst, low, high, 1), high)
	}
	// first the height, then the rest
	assertClose(mixPoses(true, low, high, .5), { ...low, y: high.y })
})

test("a late start of the height keeps the shape at its height until the part in which it comes", () => {
	const late = [.6, 1]
	assert.equal(mixPoses(late, low, high, .5).y, low.y)
	assert.equal(mixPoses(late, low, high, .6).y, low.y)
	assert.ok(mixPoses(late, low, high, .8).y > low.y)
	assertClose(mixPoses(late, low, high, 1), high)
	// the form changes in the second half, as with true
	assert.equal(mixPoses(late, low, high, .5).amount, mixPoses(true, low, high, .5).amount)
	assert.equal(mixPoses(late, low, high, .8).amount, mixPoses(true, low, high, .8).amount)
})

test("the shape stays above text that rises through it, and comes back when the text has gone", () => {
	const shape = { bottom: 400 }
	// the text is still well below the shape
	assert.equal(findLift(shape, { top: 600, bottom: 700 }, 50, 200), 0)
	// the text comes close: the shape keeps the margin
	assert.equal(findLift(shape, { top: 420, bottom: 520 }, 50, 200), 30)
	// the text is high up: the shape is off the screen, with room for its shadow
	assert.equal(findLift(shape, { top: 10, bottom: 110 }, 50, 200), 440)
	// the text is gone: the shape is back, and halfway while the text is halfway
	assert.equal(findLift(shape, { top: -300, bottom: -200 }, 50, 200), 0)
	assert.ok(findLift(shape, { top: -200, bottom: -100 }, 50, 200) > 0)
	assert.ok(findLift(shape, { top: -200, bottom: -100 }, 50, 200) < 450)
})
