import { test } from "node:test"
import assert from "node:assert/strict"
import { CLOUDS, getAmount, getBackWheels, getBurnout, getCar, getClouds, getMarkMoments, getMarkWidth, getReach, getStance } from "../../src/shape/burnout.js"
import { createRotation, HALF_HEIGHT, rotate, toScreen } from "../../src/shape/camera.js"
import { stops } from "../../src/shape/stops.js"

const cars = stops.find(({ name }) => name === "cars")
const steps = Array.from({ length: 501 }, (_, index) => index / 500)

test("at the start the car is as it is at its stop", () => {
	const { turn, ...rest } = getBurnout(0)
	assert.equal(turn, cars.turn[1])
	for (const [name, value] of Object.entries(rest)) assert.ok(Math.abs(value) < 1e-9, name)
})

test("the car stays in its place up to .4, never goes back and is gone from .85", () => {
	for (const amount of steps) {
		const { travel } = getBurnout(amount)
		if (amount <= .4) assert.equal(travel, 0)
		if (amount >= .85) assert.equal(travel, 1)
		assert.ok(travel >= getBurnout(Math.max(0, amount - .002)).travel)
	}
	assert.ok(getBurnout(.45).travel < .1, "it starts slowly")
})

test("the car is exactly sideways when it leaves, and its swing dies out in the first third of the drive", () => {
	for (const amount of steps.filter(amount => amount >= .4)) assert.ok(Math.abs(getBurnout(amount).turn) < 1e-9)
	for (const amount of steps.filter(amount => amount >= .55)) assert.ok(Math.abs(getBurnout(amount).swing) < 1e-9)
	const swings = steps.filter(amount => amount < .4).map(amount => getBurnout(amount).swing)
	assert.ok(Math.max(...swings) > .04 && Math.min(...swings) < -.04, "to both sides")
})

test("the back goes down in the burnout, the nose goes up in the drive", () => {
	assert.ok(getBurnout(.2).dip > 0)
	assert.equal(getBurnout(.2).lean, 0)
	assert.ok(getBurnout(.6).lean > 0)
})

test("the smoke is complete at .4 and gone at 1, when nothing is left to draw", () => {
	assert.equal(getBurnout(.4).smoke, 1)
	assert.equal(getBurnout(.85).smoke, 1)
	assert.equal(getBurnout(1).smoke, 0)
	assert.equal(getBurnout(1).travel, 1)
})

test("the back wheels stay under the car up to .4, and only go to the right after that", () => {
	for (const reach of [4, 5, 9]) for (const side of [0, 1]) for (const amount of steps) {
		const [x, y] = getBackWheels(amount, reach)[side]
		assert.equal(y, cars.floor)
		if (amount <= .4) assert.ok(Math.abs(x) < 1.95)
		// from where the marks start, so a mark never lies over itself
		if (amount > .14 && amount <= .85) assert.ok(x > getBackWheels(Math.max(.14, amount - .002), reach)[side][0], `${x} at ${amount}`)
	}
})

test("the car stands exactly at its stop at the start", () => {
	const { isAway, ...stance } = getStance(0, 5, 3)
	assert.equal(isAway, false)
	// the turn of the car itself is the one of the stop
	for (const [name, value] of Object.entries({ ...stance, turn: stance.turn - cars.turn[1] })) assert.ok(Math.abs(value) < 1e-9, name)
})

test("the amount runs from 0 to 1 over the hold and stays there", () => {
	// the hold is the first quarter of the way from Cars to Contact
	for (const [part, amount] of [[-1, 0], [0, 0], [.125, .5], [.25, 1], [1, 1]]) assert.equal(getAmount(part, 2000, 500), amount)
	assert.equal(getAmount(.1, 2000, 0), 1)
})

test("the marks have at most 48 moments, which stay the same while the marks grow", () => {
	assert.deepEqual(getMarkMoments(.14), [])
	for (const amount of steps.filter(amount => amount > .14)) {
		const moments = getMarkMoments(amount)
		assert.ok(moments.length <= 48)
		assert.equal(moments[0], .14)
		assert.equal(moments.at(-1), amount)
		assert.deepEqual(moments.slice(0, -1), getMarkMoments(1).slice(0, moments.length - 1))
	}
})

test("the whole car is right of the screen when it is gone", () => {
	for (const [width, height] of [[390, 844], [844, 390], [1440, 900], [1920, 1080], [3440, 1440]]) {
		const halfWidth = HALF_HEIGHT * width / height
		const pose = { x: .08 * halfWidth, scale: Math.min(1.2, .74 * 2 * halfWidth / 3.9) }
		const ground = createRotation(cars.turn[0], 0)
		const stance = getStance(.85, getReach(pose, halfWidth), 0)
		assert.equal(stance.isAway, true)
		for (const y of [-.4, .5]) for (const z of [-.78, .78]) {
			const [localX, localY, localZ] = rotate(ground, [stance.x - 1.95, y, stance.z + z]).map(value => value * pose.scale)
			assert.ok(toScreen([localX + pose.x, localY, localZ], { width, height }).x > width, `${width} × ${height}`)
		}
	}
})

test("the clouds start small at the back wheels, and never go below the ground", () => {
	const atWheels = time => getClouds(.3, time).filter(({ strength }) => strength > 0)
	for (const time of [0, 1.3, 20]) {
		const clouds = atWheels(time)
		assert.equal(getClouds(.3, time).length, CLOUDS)
		for (const { place: [, y], size } of clouds) assert.ok(y - size * .75 >= cars.floor - 1e-9)
		const youngest = clouds.toSorted((a, b) => a.size - b.size)[0]
		const distances = getBackWheels(.3).map(([x, , z]) => Math.hypot(youngest.place[0] - x, youngest.place[2] - z))
		assert.ok(Math.min(...distances) < .5)
	}
	assert.notDeepEqual(getClouds(.3, 1), getClouds(.3, 1.1))
})

test("a mark starts thin and is widest where the wheels spin", () => {
	assert.equal(getMarkWidth(.14), 0)
	assert.ok(getMarkWidth(.16) < getMarkWidth(.22))
	assert.ok(getMarkWidth(.3) > getMarkWidth(.7))
})

test("the car at its stop follows the mouse, and doesn't anymore when its marks start", () => {
	const pose = { x: .2, y: .4, scale: 1.1 }
	const atStop = getCar(0, pose, 3, 2)
	assert.equal(atStop.follow, 1)
	assert.equal(atStop.clouds, null)
	assert.ok(atStop.move.every(value => Math.abs(value) < 1e-9))
	assert.equal(getCar(.14, pose, 3, 2).follow, 0)
	assert.equal(getCar(.14, pose, 3, 2).clouds.length, CLOUDS)
})
