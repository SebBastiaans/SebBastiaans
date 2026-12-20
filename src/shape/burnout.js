import { createRotation, DISTANCE, rotate } from "./camera.js"
import { clamp, mix } from "./numbers.js"
import { findPart } from "./scroll.js"
import { stops } from "./stops.js"

// How the car leaves between Cars and Contact, in plain numbers. amount: 0 is the car at its stop, 1 is nothing left.
// Places are on the ground around the stop of the car, in the units of the forms: x to the right, y up, z to the camera.

const { turn: [STOP_LEAN, STOP_TURN], floor: FLOOR } = stops.find(({ name }) => name === "cars")

// The car of car.glsl. Another car only needs other numbers here.
// half its length, the places of its axles from back to front, how far a tyre is from the middle line, how wide it is
const HALF_LENGTH = 1.95
const BACK_AXLE = (.19 - .5) * 2 * HALF_LENGTH
const FRONT_AXLE = (.8 - .5) * 2 * HALF_LENGTH
const WHEEL_SIDE = .6
export const TYRE_WIDTH = .24

// the moments of the burnout: the mouse has no effect anymore, the car is sideways and its wheels spin and leave marks, it
// leaves, its swing has died out, it is off the screen
const LOOSE = .1
const SPINS = .14
const LEAVES = .4
const STRAIGHT = .55
const AWAY = .85

// How far the back swings to each side and how far the car tilts, in radians. The whole car also slides along with the
// swing: with only a turn the wheels would go forward in jerks, and that shows in the marks.
const SWING = .065
const SLIDE = .09
// How far the car creeps forward on its spinning wheels: without that the swing would be a blot on the ground. It goes on
// until the drive is faster.
const CREEP = .7
const CREEPS_UNTIL = .46
const DIP = .035
const LEAN = .05
// the body trembles while the wheels spin: how far, and how fast in radians per second
const TREMBLE = .006
const TREMBLE_SPEED = 70

const MOST_MOMENTS = 48

export const CLOUDS = 40
// how long a cloud lives in seconds, and how much of the burnout it stays behind the car in that time
const CLOUD_SECONDS = 2.6
const CLOUD_LAG = .3

// part: the progress after the stop of Cars, distance: from that stop to Contact, hold: how long the section stays in
// its place, both in pixels. The first and the last pixel don't count: a page rests between two pixels, and the
// smoothed progress never gets there completely. Without a hold the car is gone as soon as the shape goes to Contact.
export function getAmount(part, distance, hold) {
	return hold > 2 ? clamp((part * distance - 1) / (hold - 2), 0, 1) : Number(part > 0)
}

// travel: how far the car is, from 0 in its place to 1 off the screen. turn: where the nose points, 0 is to the right.
// swing: how far the back is aside, as a turn around the front wheels. dip: the back goes down. lean: the nose goes up.
// All turns are in radians. smoke: from 0 to 1.
export function getBurnout(amount) {
	const drive = clamp((amount - LEAVES) / (AWAY - LEAVES), 0, 1)
	// once to both sides before the car leaves, and that goes on while it dies out
	const phase = (amount - SPINS) / (LEAVES - SPINS) * 2 * Math.PI
	const strength = findPart(amount, [SPINS, SPINS + .1]) * (1 - findPart(amount, [LEAVES, STRAIGHT]))
	return {
		travel: drive ** 1.7,
		turn: mix(STOP_TURN, 0, findPart(amount, [0, SPINS])),
		swing: SWING * strength * Math.sin(phase),
		dip: DIP * findPart(amount, [0, .1]) * (1 - findPart(amount, [LEAVES, AWAY])),
		lean: LEAN * findPart(amount, [LEAVES, STRAIGHT]),
		smoke: findPart(amount, [0, LEAVES]) * (1 - findPart(amount, [AWAY, 1]))
	}
}

// a place on the car after a turn around the vertical line
const spin = (x, z, angle) => [x * Math.cos(angle) + z * Math.sin(angle), z * Math.cos(angle) - x * Math.sin(angle)]

// the way from the back axle to the front one, and where the back axle is at the stop
const AXLES = FRONT_AXLE - BACK_AXLE
const [STOP_X, STOP_Z] = spin(BACK_AXLE, 0, STOP_TURN)

// The middle of the car on the ground, and its turn. The car turns around its back axle, so the back wheels spin on the
// spot, and swings around its front axle. reach: how far the car drives, see getReach().
function getGround(amount, reach) {
	const { travel, turn, swing } = getBurnout(amount)
	const creep = CREEP * clamp((amount - SPINS) / (CREEPS_UNTIL - SPINS), 0, 1)
	const [frontX, frontZ] = spin(AXLES, 0, turn)
	const [middleX, middleZ] = spin(-FRONT_AXLE, 0, turn + swing)
	return { x: STOP_X + frontX + middleX + creep + travel * reach, z: STOP_Z + frontZ + middleZ + SLIDE * swing / SWING, turn: turn + swing }
}

// The way the car stands: its place on the ground and its turns. lift: how far its middle goes up.
export function getStance(amount, reach, time) {
	const { travel, turn, swing, dip, lean, smoke } = getBurnout(amount)
	const tremble = Math.sin(time * TREMBLE_SPEED) * TREMBLE * smoke * (1 - travel)
	return {
		...getGround(amount, reach),
		// what is added to the turn of the stop
		extraTurn: turn + swing - STOP_TURN,
		pitch: dip + lean + tremble,
		// the front wheels stay on the ground when the back dips, the back wheels when the nose goes up
		lift: -FRONT_AXLE * dip - BACK_AXLE * lean,
		isAway: travel === 1
	}
}

// the places of the back wheels on the ground: the far one and the near one
export function getBackWheels(amount, reach = 5) {
	const { x, z, turn } = getGround(amount, reach)
	return [-WHEEL_SIDE, WHEEL_SIDE].map(side => {
		const [wheelX, wheelZ] = spin(BACK_AXLE, side, turn)
		return [x + wheelX, FLOOR, z + wheelZ]
	})
}

// How far the car drives until it is completely off the screen, for its pose at the stop. Things far from the camera
// look closer to the middle, so the far side of the car is the last to leave: 1.3 behind its place. The shadow is wider
// than the car.
export function getReach({ x, scale }, halfWidth) {
	const farHalfWidth = halfWidth * (1 + 1.3 * scale / DISTANCE)
	return (farHalfWidth - x) / scale + HALF_LENGTH * 1.25
}

// The moments that the marks go through, from where the wheels start to spin to this amount. They stay the same while the
// marks grow, so what is on the ground doesn't move. After the wave the marks are straight and need only their end.
export function getMarkMoments(amount) {
	if (amount <= SPINS) return []
	const count = MOST_MOMENTS - 2
	const moments = Array.from({ length: count + 1 }, (_, index) => mix(SPINS, STRAIGHT, index / count))
	return [...moments.filter(moment => moment < amount), amount]
}

// how wide a mark is at that moment, as a part of the tyre: it starts thin, and is widest where the wheels spin
export function getMarkWidth(amount) {
	return Math.sqrt(clamp((amount - SPINS) / .07, 0, 1)) * mix(1.15, .9, findPart(amount, [LEAVES, STRAIGHT]))
}

const random = seed => {
	const value = Math.sin(seed * 12.9898) * 43758.5453
	return value - Math.floor(value)
}

// The clouds of smoke: they start at the back wheels, grow, rise and drift away to the left. Old ones stay behind where
// the car was. place: the middle, size: the radius, strength: from 0 to 1.
export function getClouds(amount, time, reach) {
	const { smoke } = getBurnout(amount)
	return Array.from({ length: CLOUDS }, (_, index) => {
		const age = time / CLOUD_SECONDS + random(index + 1) * .02 + index / CLOUDS
		const life = age % 1
		// every life of a cloud is a bit different
		const seed = index + Math.floor(age) * CLOUDS
		const side = index % 2
		const [x, y, z] = getBackWheels(Math.max(0, amount - life * CLOUD_LAG), reach)[side]
		const size = .2 + (.38 + .16 * random(seed + .3)) * life ** .7
		return {
			place: [
				x - (.7 + .7 * random(seed + .5)) * life,
				y + size * .75 + (.25 + .4 * random(seed + .7)) * life,
				// away from the car, so it doesn't cut through the body
				z + (side ? 1 : -1) * (.3 + .2 * random(seed + .9) * life)
			],
			size,
			strength: smoke * findPart(life, [0, .06]) * (1 - life) ** 1.2
		}
	})
}

// Everything the burnout does with the shape, for its pose at the stop of Cars. At 0 that is nothing.
// halfWidth: half of what the camera sees, in the units of the forms.
export function getCar(amount, pose, halfWidth, time) {
	const reach = getReach(pose, halfWidth)
	const { x, z, ...stance } = getStance(amount, reach, time)
	const ground = createRotation(STOP_LEAN, 0)
	return {
		...stance, pose, reach, ground,
		move: rotate(ground, [x, 0, z]).map(value => value * pose.scale),
		// the marks don't follow the mouse, so before they start the car doesn't either
		follow: 1 - findPart(amount, [0, LOOSE]),
		clouds: amount > 0 ? getClouds(amount, time, reach) : null
	}
}
