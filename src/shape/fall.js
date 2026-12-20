import { clamp } from "./numbers.js"
import { REST } from "./scroll.js"

// The steps of the water on its way from Work to Tech stack, in plain numbers. amount: from 0 at Work to 1 at Tech stack.
// 0 to .3: the branches go in a little and the blob becomes water, in its own shape. .3 to .5: it falls, faster and
// faster, and a little longer.
// .5 to .75: it hits the ground and spreads, fast and then slower. A rim runs outwards, rings follow it.
// .75 to 1: the rings die out and it gets wider and thinner, until it is the line.

// the parts of the way in which the blob becomes water, and the water becomes the line, see index.js
export const TO_WATER = [0, .3]
export const TO_LINE = [.9, 1]

// where the line of Tech stack is on the screen when the water hits it, as a part of the height from the top
const HIT = .8

const smooth = part => part * part * (3 - 2 * part)
// from 0 to 1 between start and end, and 0 or 1 outside of it
const between = (amount, start, end) => clamp((amount - start) / (end - start), 0, 1)
// up from start to top, and down again until end
const bump = (amount, start, top, end) => smooth(between(amount, start, top)) * (1 - smooth(between(amount, top, end)))

// All from 0 to 1. height: 1 is the place of the blob, 0 the ground. stretch: how much longer the falling blob is.
// spread: how wide the puddle is, 1 is the width of the line. rim and rings: how high they are. thin: 1 is as thin as the line.
export function getFall(amount) {
	return {
		height: 1 - between(amount, .3, .5) ** 2,
		stretch: smooth(between(amount, .1, .5)) * (1 - smooth(between(amount, .5, .56))),
		spread: 1 - (1 - between(amount, .5, 1)) ** 4,
		rim: bump(amount, .5, .58, .8),
		rings: bump(amount, .54, .68, .98),
		thin: smooth(between(amount, .5, .9))
	}
}

// The part of the way at which the water hits the line, from 0 to 1: when the line is at HIT of the screen. The way starts
// after the rest at Work and ends at Tech stack, where the line is in the middle of the screen.
// distance: from Work to Tech stack in pixels. visibleHeight: the part of the screen that the visitor sees.
export function findHitPart(distance, visibleHeight) {
	const progress = 1 - (HIT - .5) * visibleHeight / distance
	// a short way leaves time to become water first
	return clamp((progress - REST) / (1 - REST), .3, .9)
}

// from the part of the way to the amount of the fall, with the hit at .5
export function findFallAmount(part, hitPart) {
	return part < hitPart ? part / hitPart * .5 : .5 + (part - hitPart) / (1 - hitPart) * .5
}
