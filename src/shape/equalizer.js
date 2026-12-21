// The equalizer at Music, like the one of the first version of the site: bass on the left, high sounds on the right.

const LOWEST = 40
const HIGHEST = 12000
// what is left of a level after 1/60 second without a louder sound
const FALL_PER_FRAME = .9
// how long a peak stays up, in seconds, and how fast it falls after that, in heights per second
const PEAK_HOLD = .4
const PEAK_FALL = 1.5

// The frequencies of `count` bands, from deep bass to the highest sounds. Every band is the same number of octaves wide,
// like on a real equalizer: with equal steps in Hz almost all of the music would end up in the first few bands.
export function createBands(count) {
	const at = index => LOWEST * (HIGHEST / LOWEST) ** (index / count)
	return Array.from({ length: count }, (_, index) => ({ from: at(index), to: at(index + 1) }))
}

// A level goes up at once with its loudness and falls back slowly, like the lights of a real equalizer.
// loudness and levels are from 0 to 1, delta is the time since the last frame in seconds.
export function nextLevels(levels, loudness, delta) {
	const kept = FALL_PER_FRAME ** (delta * 60)
	return levels.map((level, index) => Math.max(loudness[index], level * kept))
}

// One block above every bar stays up for a moment at the highest level, and then drops. It is never below its level.
// hold: the seconds it still stays up.
export function nextPeaks(peaks, levels, delta) {
	return peaks.map(({ value, hold }, index) => {
		const level = levels[index]
		if (level >= value) return { value: level, hold: PEAK_HOLD }
		// a frame in which the hold ends falls only for the rest of that frame
		const falling = Math.max(0, delta - hold)
		return { value: Math.max(level, value - falling * PEAK_FALL), hold: Math.max(0, hold - delta) }
	})
}
