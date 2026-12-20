// How long the shape rests around a stop, as a part of the way to the next one
const REST = .2
const TOLERANCE = 1e-6

const clamp = (value, min, max) => Math.min(max, Math.max(min, value))

// 0 = first stop, 1 = second stop, 1.5 = halfway to the third
export function findProgress(middle, centers) {
	let index = 0
	while (index < centers.length - 2 && middle > centers[index + 1]) index++
	return index + clamp((middle - centers[index]) / (centers[index + 1] - centers[index]), 0, 1)
}

// the shape rests around every stop and changes in between
export function findSegment(progress, count) {
	const from = Math.min(Math.floor(progress), count - 2)
	const part = clamp((progress - from - REST) / (1 - 2 * REST), 0, 1)
	return { from, to: from + 1, mix: part * part * (3 - 2 * part) }
}

export function isLanded(progress, first, last) {
	return progress >= first - REST - TOLERANCE && progress <= last + REST + TOLERANCE
}

export function approach(value, target, delta, speed) {
	return value + (target - value) * (1 - Math.exp(-delta * speed))
}
