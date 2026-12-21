import { test } from "node:test"
import assert from "node:assert/strict"
import { FORMULA_CAR, getBackWheels, getCar, REAL_CAR } from "../../src/shape/burnout.js"
import { HALF_HEIGHT, rotate, toScreen } from "../../src/shape/camera.js"
import { createMarks } from "../../src/shape/marks.js"

// the svg of the page, with only what the marks use of it
const createElement = () => {
	const paths = [0, 1].map(() => ({ setAttribute(name, value) { this[name] = value }, removeAttribute(name) { delete this[name] } }))
	return { paths, style: {}, querySelectorAll: () => paths, querySelector: () => ({ setAttribute() {} }) }
}

const getPoints = ({ d }) => d.match(/[\d.-]+ [\d.-]+/g).map(pair => pair.split(" ").map(Number))

for (const [width, height] of [[1440, 900], [390, 844], [568, 320]]) for (const [name, chassis] of [["formula", FORMULA_CAR], ["real", REAL_CAR]]) {
	test(`a mark ends exactly under the wheel of the ${name} car and never lies over itself at ${width} × ${height}`, () => {
		const element = createElement()
		const marks = createMarks(element)
		const halfWidth = HALF_HEIGHT * width / height
		const pose = { x: 0, y: .24 * HALF_HEIGHT, scale: Math.min(1.2, .74 * 2 * halfWidth / 3.9) }
		for (let amount = .15; amount < .85; amount += .01) {
			const car = getCar(amount, pose, halfWidth, 0, chassis)
			marks.draw(amount, car, { width, height })
			element.paths.forEach((path, side) => {
				const points = getPoints(path)
				const top = points.slice(0, points.length / 2)
				const [endX, endY] = top.at(-1)
				const [x, y, z] = rotate(car.ground, getBackWheels(amount, car.chassis, car.reach)[side]).map(value => value * pose.scale)
				const wheel = toScreen([x + pose.x, y + pose.y, z], { width, height })
				assert.ok(Math.hypot(endX - wheel.x, endY - wheel.y) < .2, `${endX} ${endY} at ${amount}`)
				// the upper edge goes to the right, the lower edge comes back
				for (let index = 1; index < top.length; index++) assert.ok(top[index][0] >= top[index - 1][0], `at ${amount}`)
			})
		}
	})
}

test("there are no marks before the wheels spin, and none after clearing", () => {
	const element = createElement()
	const marks = createMarks(element)
	const pose = { x: 0, y: .4, scale: 1 }
	for (const [amount, isDrawn] of [[.1, false], [.5, true], [.1, false], [.5, true]]) {
		marks.draw(amount, getCar(amount, pose, 3, 0), { width: 1440, height: 900 })
		for (const { d } of element.paths) assert.equal(Boolean(d), isDrawn)
	}
	marks.hold(true)
	assert.equal(element.style.position, "fixed")
	marks.clear()
	assert.equal(element.style.position, "")
	for (const { d } of element.paths) assert.equal(d, undefined)
})
