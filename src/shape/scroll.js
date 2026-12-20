import { clamp } from "./numbers.js"

// How long the shape rests around a stop, as a part of the way to the next one
export const REST = .2
const TOLERANCE = 1e-6

const smooth = part => part * part * (3 - 2 * part)

// 0 = first stop, 1 = second stop, 1.5 = halfway to the third
export function findProgress(middle, centers) {
	let index = 0
	while (index < centers.length - 2 && middle > centers[index + 1]) index++
	// || 1: two stops at the same place would divide by zero
	const distance = centers[index + 1] - centers[index] || 1
	return index + clamp((middle - centers[index]) / distance, 0, 1)
}

// the shape rests around every stop and changes in between
export function findSegment(progress, count) {
	const from = Math.min(Math.floor(progress), count - 2)
	const part = clamp((progress - from - REST) / (1 - 2 * REST), 0, 1)
	return { from, to: from + 1, mix: smooth(part) }
}

// a part of a change, for example from .5 to 1: waits until it starts and is done when it ends
export function findPart(mix, [start, end]) {
	return smooth(clamp((mix - start) / (end - start), 0, 1))
}

// one change in two steps after each other: the second part starts when the first one is done
export function splitMix(mix) {
	return [findPart(mix, [0, .5]), findPart(mix, [.5, 1])]
}

export function isLanded(progress, first, last) {
	return progress >= first - REST - TOLERANCE && progress <= last + REST + TOLERANCE
}

export function approach(value, target, delta, speed) {
	return value + (target - value) * (1 - Math.exp(-delta * speed))
}
