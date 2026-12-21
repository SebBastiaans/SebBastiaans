// How far which project is open, next to the progress of the scroll. index: the project, or null when all are closed.
// amount: 0 is the blob, 1 is the image of the project.

export const OPEN_SECONDS = .8
export const CLOSE_SECONDS = .45

export const startOpening = { index: null, amount: 0 }

// The state for the next frame, delta seconds later. open: the index of the project that should be open, or null.
// Another project waits until this one is closed. isStill: without motion it is there at once.
export function nextOpening({ index, amount }, open, delta, isStill) {
	if (isStill) return open === null ? startOpening : { index: open, amount: 1 }
	if (open !== null && (amount === 0 || index === open)) {
		return { index: open, amount: Math.min(1, amount + delta / OPEN_SECONDS) }
	}
	const left = amount - delta / CLOSE_SECONDS
	return left > 0 ? { index, amount: left } : startOpening
}
