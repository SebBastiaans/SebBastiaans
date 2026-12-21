import { test } from "node:test"
import assert from "node:assert/strict"
import {
	CLOUDS, FORMULA_CAR, getAmount, getBackWheels, getBurnout, getCar, getClouds, getMarkMoments, getMarkWidth, getReach, getSpin,
	getSpinSpeed, getStance, REAL_CAR
} from "../../src/shape/burnout.js"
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
		const [x, y] = getBackWheels(amount, FORMULA_CAR, reach)[side]
		assert.equal(y, cars.floor)
		if (amount <= .4) assert.ok(Math.abs(x) < 1.95)
		// from where the marks start, so a mark never lies over itself
		if (amount > .14 && amount <= .85) assert.ok(x > getBackWheels(Math.max(.14, amount - .002), FORMULA_CAR, reach)[side][0], `${x} at ${amount}`)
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
		const distances = getBackWheels(.3, FORMULA_CAR).map(([x, , z]) => Math.hypot(youngest.place[0] - x, youngest.place[2] - z))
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

// a place on the ground of the burnout, back in the coordinates of the car itself: around its middle, before its turn
const toCar = ([x, y, z], { x: middleX, z: middleZ, turn }) => {
	const [aside, along] = [x - middleX, z - middleZ]
	return [aside * Math.cos(turn) - along * Math.sin(turn), y, along * Math.cos(turn) + aside * Math.sin(turn)]
}

test("the marks of the real car come from its own back tyres, on its own ground", () => {
	for (const amount of steps.filter(amount => amount >= .14 && amount <= .85)) {
		const stance = getStance(amount, 5, 0, REAL_CAR)
		getBackWheels(amount, REAL_CAR, 5).forEach((wheel, side) => {
			const [x, y, z] = toCar(wheel, stance)
			assert.ok(Math.abs(x - -1.2377) < .001, `x ${x} at ${amount}`)
			assert.ok(Math.abs(y - -.5806) < .001, `y ${y} at ${amount}`)
			assert.ok(Math.abs(z - (side ? .7441 : -.7441)) < .001, `z ${z} at ${amount}`)
		})
	}
	// and the car of the formula from its own
	const [x, y, z] = toCar(getBackWheels(.3, FORMULA_CAR, 5)[1], getStance(.3, 5, 0, FORMULA_CAR))
	assert.ok(Math.abs(x - (.19 - .5) * 3.9) < 1e-9 && y === cars.floor && Math.abs(z - .6) < 1e-9)
})

test("the clouds of the real car start at its own back tyres, on its ground", () => {
	const clouds = getClouds(.3, 0, 5, REAL_CAR).filter(({ strength }) => strength > 0)
	for (const { place: [, y], size } of clouds) assert.ok(y - size * .75 >= REAL_CAR.ground - 1e-9)
	const youngest = clouds.toSorted((a, b) => a.size - b.size)[0]
	const distances = getBackWheels(.3, REAL_CAR, 5).map(([x, , z]) => Math.hypot(youngest.place[0] - x, youngest.place[2] - z))
	assert.ok(Math.min(...distances) < .5)
})

test("the back wheels spin from the start and never backwards", () => {
	for (const reach of [4, 5, 9]) {
		assert.equal(getSpin(0, reach).back, 0)
		assert.ok(getSpin(.02, reach).back > 0)
		// many turns before the car leaves
		assert.ok(getSpin(.4, reach).back > 4 * 2 * Math.PI)
		for (const amount of steps.slice(1)) assert.ok(getSpin(amount, reach).back >= getSpin(amount - .002, reach).back, `at ${amount}`)
	}
})

test("the front wheels stand still until .4, from there both follow the distance divided by the radius", () => {
	const reach = 6
	for (const amount of steps.filter(amount => amount <= .4)) assert.equal(getSpin(amount, reach).front, 0)
	assert.ok(getSpin(.45, reach).front > 0)
	// once the car drives straight, the distance is how far its middle went
	const start = getSpin(.55, reach)
	const startX = getStance(.55, reach, 0, REAL_CAR).x
	for (const amount of steps.filter(amount => amount >= .55)) {
		const distance = getStance(amount, reach, 0, REAL_CAR).x - startX
		const { back, front } = getSpin(amount, reach)
		assert.ok(Math.abs(front - start.front - distance / REAL_CAR.radius) < 1e-9, `front at ${amount}`)
		assert.ok(Math.abs(back - start.back - distance / REAL_CAR.radius) < 1e-9, `back at ${amount}`)
		assert.ok(front >= getSpin(amount - .002, reach).front)
	}
	// exactly: from .4 the front wheels roll the whole way
	const drive = amount => getStance(amount, reach, 0, REAL_CAR).x
	assert.ok(Math.abs(getSpin(1, reach).front - (drive(1) - drive(.55)) / REAL_CAR.radius - start.front) < 1e-9)
})

test("while the visitor stops in the burnout the back wheels keep spinning, until the car leaves", () => {
	assert.equal(getSpinSpeed(0), 0)
	for (const amount of [.1, .2, .3, .4]) assert.ok(getSpinSpeed(amount) > 10, `at ${amount}`)
	for (const amount of [.55, .7, 1]) assert.equal(getSpinSpeed(amount), 0)
})

test("the real car dips around its own axles", () => {
	// the front wheels stay on the ground when the back dips
	const { lift, pitch } = getStance(.3, 5, 0, REAL_CAR)
	assert.ok(Math.abs(lift + REAL_CAR.frontAxle * getBurnout(.3).dip) < 1e-9)
	assert.ok(pitch > 0)
})

test("the burnout of the real car gives its own wheels to the marks", () => {
	assert.equal(getCar(.3, { x: 0, y: 0, scale: 1 }, 3, 0, REAL_CAR).chassis, REAL_CAR)
	assert.equal(getCar(.3, { x: 0, y: 0, scale: 1 }, 3, 0).chassis, FORMULA_CAR)
})
