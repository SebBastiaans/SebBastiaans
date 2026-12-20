// the quality steps, as a part of the pixels the screen asks for
const STEPS = [1, .75, .5]
// frames to measure before judging
export const MEASURED_FRAMES = 60
// a median above this is too slow, in milliseconds
const SLOW = 22

// The quality for the next frames: one step lower when the median of the measured frames is slow, never higher.
export function nextQuality(quality, frameTimes) {
	if (frameTimes.length < MEASURED_FRAMES) return quality
	const sorted = [...frameTimes].sort((a, b) => a - b)
	const median = (sorted[Math.floor((sorted.length - 1) / 2)] + sorted[Math.ceil((sorted.length - 1) / 2)]) / 2
	if (median <= SLOW) return quality
	return STEPS[Math.min(STEPS.indexOf(quality) + 1, STEPS.length - 1)]
}
