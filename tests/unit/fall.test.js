import { test } from "node:test"
import assert from "node:assert/strict"
import { findFallAmount, findHitPart, getFall } from "../../src/shape/fall.js"
import { mixFall } from "../../src/shape/path.js"
import { REST } from "../../src/shape/scroll.js"

const names = ["height", "stretch", "spread", "rim", "rings", "thin"]
const steps = Array.from({ length: 1001 }, (_, index) => index / 1000)
const near = (actual, expected, message) => assert.ok(Math.abs(actual - expected) < 1e-9, `${message}: ${actual} and not ${expected}`)

// how many times a value goes up and then down again
const countTops = values => {
	let tops = 0
	let isRising = false
	for (let index = 1; index < values.length; index++) {
		if (values[index] > values[index - 1]) isRising = true
		if (values[index] < values[index - 1] && isRising) {
			tops++
			isRising = false
		}
	}
	return tops
}

test("at the start the water is the blob in its place, and nothing else", () => {
	const fall = getFall(0)
	assert.equal(fall.height, 1)
	for (const name of names.slice(1)) assert.equal(fall[name], 0, name)
})

test("every value is from 0 to 1", () => {
	for (const amount of steps) for (const name of names) {
		const value = getFall(amount)[name]
		assert.ok(value >= 0 && value <= 1, `${name} at ${amount}: ${value}`)
	}
})

test("the water never goes up, and is on the ground from the middle", () => {
	for (let index = 1; index < steps.length; index++) {
		assert.ok(getFall(steps[index]).height <= getFall(steps[index - 1]).height, `at ${steps[index]}`)
	}
	for (const amount of steps.filter(amount => amount >= .5)) assert.equal(getFall(amount).height, 0, `at ${amount}`)
	// it falls faster and faster
	assert.ok(1 - getFall(.4).height < getFall(.4).height - getFall(.5).height)
})

test("the falling blob is stretched most when it hits the ground", () => {
	const stretches = steps.map(amount => getFall(amount).stretch)
	assert.equal(Math.max(...stretches), getFall(.5).stretch)
	assert.equal(countTops(stretches), 1)
})

test("the water spreads only after it hits, never back, fast at first", () => {
	for (const amount of steps.filter(amount => amount <= .5)) assert.equal(getFall(amount).spread, 0, `at ${amount}`)
	for (let index = 1; index < steps.length; index++) {
		assert.ok(getFall(steps[index]).spread >= getFall(steps[index - 1]).spread, `at ${steps[index]}`)
	}
	assert.equal(getFall(1).spread, 1)
	assert.ok(getFall(.6).spread >= .5, `${getFall(.6).spread} at .6`)
})

test("the rim and the rings come once, and are gone when it hits and when it is the line", () => {
	for (const name of ["rim", "rings"]) {
		assert.equal(getFall(.5)[name], 0, `${name} at .5`)
		assert.equal(getFall(1)[name], 0, `${name} at 1`)
		assert.equal(countTops(steps.map(amount => getFall(amount)[name])), 1, name)
	}
	// the rim is highest just after the hit, the rings follow it
	const top = name => steps.reduce((best, amount) => getFall(amount)[name] > getFall(best)[name] ? amount : best, 0)
	assert.ok(Math.abs(top("rim") - .58) < .005, `rim highest at ${top("rim")}`)
	assert.ok(top("rings") > top("rim"))
})

test("at the end the water is as thin as the line", () => {
	assert.equal(getFall(1).thin, 1)
	assert.equal(getFall(.5).thin, 0)
})

test("the water hits when the line is near the bottom of the screen, and is the line at Tech stack", () => {
	// the line is at the middle of the screen at the end of the way
	const hit = findHitPart(1200, 900)
	assert.ok(hit > 0 && hit < 1)
	near(findFallAmount(hit, hit), .5, "at the hit")
	near(findFallAmount(0, hit), 0, "at Work")
	near(findFallAmount(1, hit), 1, "at Tech stack")
	// the part of the way is the one after the rest at Work, up to Tech stack
	const lineFromTop = part => 450 + 1200 * (1 - REST - part * (1 - REST))
	assert.ok(lineFromTop(hit) > 450 && lineFromTop(hit) < 900, `the line at ${lineFromTop(hit)} px`)
	// a short way never lets the splash start before Work has gone
	assert.ok(findHitPart(200, 900) >= .3)
})

const parts = { aside: [0, .3] }
const water = { width: 2, below: .7 }
const screen = { width: 1440, height: 900, visibleHeight: 900, halfWidth: 3.2, halfHeight: 2, isNarrow: false }
const blob = { x: .2, y: 1, scale: .6, formWidth: 3 }
const line = { x: 0, y: -1.2, scale: .5, formWidth: 5.2 }

test("the water starts as the blob and ends exactly as the line", () => {
	for (const [amount, pose] of [[0, blob], [1, line]]) {
		const now = mixFall(parts, amount, blob, line, water, 200, screen)
		for (const key of ["x", "y", "scale"]) near(now[key], pose[key], `${key} at ${amount}`)
	}
})

test("the water lands with its bottom on the line, and never jumps on its way", () => {
	near(mixFall(parts, .5, blob, line, water, 200, screen).y, line.y, "y at the hit")
	let before = mixFall(parts, 0, blob, line, water, 200, screen)
	for (const amount of steps.slice(1)) {
		const now = mixFall(parts, amount, blob, line, water, 200, screen)
		for (const key of ["x", "y", "scale"]) assert.ok(Math.abs(now[key] - before[key]) < .05, `${key} at ${amount}`)
		before = now
	}
})

test("the water keeps a size when the text leaves no room, with very big text", () => {
	const narrow = { width: 390, height: 844, visibleHeight: 844, halfWidth: 2 * 390 / 844, halfHeight: 2, isNarrow: true }
	for (const textRight of [342, 390, 600]) for (const amount of steps) {
		assert.ok(mixFall({ aside: [0, .05] }, amount, blob, line, water, textRight, narrow).scale > 0, `text up to ${textRight} at ${amount}`)
	}
})
