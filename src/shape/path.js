import { getFall, TO_WATER } from "./fall.js"
import { mix } from "./numbers.js"
import { findPart, splitMix } from "./scroll.js"

// The way of the shape from one stop to the next one, in plain numbers.
// A pose is a place and a size in the units of the forms: { x, y, scale }, with 0, 0 in the middle of the screen.
// screen: width and height of the canvas in pixels, visibleHeight: the part of that height that the visitor sees,
// halfWidth and halfHeight: half of what the camera sees in the units of the forms, isNarrow: below 800px.

// in pixels, between the shape and the text it passes
const GUTTER = 24
// on a narrow screen the shape may be this much wider than the space next to the text, the rest is off the screen
const PASSING_OVERFLOW = 1.2
// in pixels, the shape never gets smaller than this, also when very big text leaves no room next to it
const SMALLEST = 40
// while it passes text, the middle of the shape stays above this part of the height of the screen
const LOWEST = .8

// The middle and the width of the free space next to the text that the shape passes.
// textRight: the right side of that text in pixels. shapeWidth: how wide the shape would like to be.
export function getFreeSpace(textRight, shapeWidth, { width: screenWidth, halfWidth, isNarrow }) {
	const toUnits = 2 * halfWidth / screenWidth
	const left = textRight + GUTTER
	const space = (screenWidth - left - GUTTER) * (isNarrow ? PASSING_OVERFLOW : 1)
	const width = Math.max(SMALLEST, Math.min(space, shapeWidth / toUnits))
	// in the middle of the screen when the text leaves room for that
	return { x: Math.max(left + width / 2, screenWidth / 2) * toUnits - halfWidth, width: width * toUnits }
}

// Along the free space next to the text between the two stops.
// parts: `passing` of the stop, see stops.js. start and end: the poses, with the width of their form in formWidth.
export function mixPassing(parts, start, end, whole, textRight, screen) {
	const amount = findPart(whole, parts.change)
	const toFree = findPart(whole, parts.aside)
	const toHome = findPart(whole, parts.home)
	const startWidth = start.scale * start.formWidth
	const free = getFreeSpace(textRight, startWidth, screen)
	const width = mix(mix(startWidth, free.width, toFree), end.scale * end.formWidth, toHome)
	const y = mix(mix(start.y, 0, findPart(whole, parts.middle)), end.y, findPart(whole, parts.down))
	// The next stop is still below the screen for a while. On a phone the canvas goes on behind the address bar, so
	// its height can be more than the one of the screen. At both stops this doesn't count: there the shape is exactly in
	// its place, also when that is outside the screen. With reduced motion the page can be anywhere at that moment.
	const lowest = (1 - 2 * LOWEST * screen.visibleHeight / screen.height) * screen.halfHeight
	const keepsInView = findPart(whole, parts.middle) * (1 - findPart(whole, parts.arrive))
	return {
		amount,
		x: mix(mix(start.x, free.x, toFree), end.x, toHome),
		y: mix(y, Math.max(y, lowest), keepsInView),
		scale: width / mix(start.formWidth, end.formWidth, amount)
	}
}

// How far in pixels the shape has to be above where it is, to stay clear of text that rises through it. The text comes up
// from below, so the shape stays above it until it is off the top of the screen, and comes back down once the text has gone.
// shape: the bottom in pixels where it is. text: its top and bottom. margin: the room between them. descent: the distance of
// the text above the screen in which the shape comes back.
export function findLift(shape, text, margin, descent) {
	// the text is below the shape, or overlaps it: the shape stays above the text, at most off the screen with its shadow
	const above = Math.min(Math.max(0, shape.bottom - (text.top - margin)), shape.bottom + margin)
	// the text has gone: the shape comes back
	return above * (1 - findPart(-text.bottom / descent, [0, 1]))
}

// The height of the middle of a shape that stays clear of the text below it: as high as it was, or higher when the text is
// in the way. textTop: in pixels from the top of the screen. shapeHeight: in the units of the shape on the screen. margin: pixels.
export function getClearY(y, shapeHeight, textTop, margin, { height, halfHeight }) {
	const pixels = height / 2 / halfHeight
	const bottom = (1 - y / halfHeight) / 2 * height + shapeHeight / 2 * pixels
	return y + Math.max(0, bottom - (textTop - margin)) / pixels
}

// Straight to the next stop. movesFirst: see stops.js
export function mixPoses(movesFirst, start, end, whole) {
	// amount: how far the form is. heightAmount: how far the shape is on its way up or down.
	const [heightAmount, amount] = Array.isArray(movesFirst) ? [findPart(whole, movesFirst), findPart(whole, [.5, 1])]
		: movesFirst ? splitMix(whole) : [whole, whole]
	return {
		amount,
		x: mix(start.x, end.x, amount),
		y: mix(start.y, end.y, heightAmount),
		scale: mix(start.scale, end.scale, amount)
	}
}

// From the blob at Work to the line of Tech stack: it falls like water, see fall.js. The place of the water is the bottom
// of the falling blob and the middle of the puddle, where it touches the ground. Its ground is the line of the next stop.
// parts: `falling` of the stop, see stops.js. start: the pose of the blob, with the width of its form in formWidth.
// water: the water form, with its width and the distance from its middle to its bottom in below. textRight: see mixPassing().
export function mixFall(parts, amount, start, end, water, textRight, screen) {
	const { width: waterWidth, below } = water
	const fall = getFall(amount)
	const toWater = findPart(amount, TO_WATER)
	const toFree = findPart(amount, parts.aside)
	const free = getFreeSpace(textRight, start.scale * waterWidth, screen)
	const waterScale = free.width / waterWidth
	// as wide as the free space, also while the form is still the whole blob
	const width = mix(start.scale * start.formWidth, free.width, toFree)
	// the blob waits in the middle of what the visitor sees, next to the text
	const middle = (1 - screen.visibleHeight / screen.height) * screen.halfHeight
	const waits = middle - below * waterScale
	return {
		x: mix(mix(start.x, free.x, toFree), end.x, fall.spread),
		y: mix(mix(start.y, waits, toWater), end.y, 1 - fall.height),
		scale: mix(width / mix(start.formWidth, waterWidth, toWater), end.scale, fall.spread)
	}
}
