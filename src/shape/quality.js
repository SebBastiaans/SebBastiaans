// the quality steps, as a part of the pixels the screen asks for
const STEPS = [1, .75, .5]
// frames to measure before judging
export const MEASURED_FRAMES = 60
// a median above this is too slow, in milliseconds
const SLOW = 22
// a step down has to make the frames at least this much faster, or it is undone
const WORTH = .9

// where a visit starts
export const startQuality = { quality: 1, baseline: null, isFixed: false }

function getMedian(numbers) {
	const sorted = [...numbers].sort((a, b) => a - b)
	return (sorted[Math.floor((sorted.length - 1) / 2)] + sorted[Math.ceil((sorted.length - 1) / 2)]) / 2
}

// The state for the next frames, from the state now and the 60 frame times measured since the last judgement.
// One step lower when the median is slow. When the frames of a step down aren't at least 10% faster, the screen is
// limited by something else (a screen of 30 Hz, low power mode): the step is undone and the quality stays for the visit.
// That is the only time the quality goes up.
// baseline: the median before the last step down, or null when the last judgement didn't step down.
export function nextQuality(state, frameTimes) {
	if (state.isFixed || frameTimes.length < MEASURED_FRAMES) return state
	const { quality, baseline } = state
	const index = STEPS.indexOf(quality)
	const median = getMedian(frameTimes)
	if (baseline !== null && median > baseline * WORTH) return { quality: STEPS[index - 1], baseline: null, isFixed: true }
	if (median <= SLOW || index === STEPS.length - 1) return { quality, baseline: null, isFixed: false }
	return { quality: STEPS[index + 1], baseline: median, isFixed: false }
}
