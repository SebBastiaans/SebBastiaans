import { test } from "node:test"
import assert from "node:assert/strict"
import { branches, BRANCH_END, branchesSource } from "../../src/shape/branches.js"

test("every branch is a direction with length 1", () => {
	assert.equal(branches.length, 4)
	for (const { x, y } of branches) assert.ok(Math.abs(Math.hypot(x, y) - 1) < 1e-9)
})

test("the branches go left top, left bottom, right top and right bottom", () => {
	assert.deepEqual(branches.map(({ x, y }) => [Math.sign(x), Math.sign(y)]), [[-1, 1], [-1, -1], [1, 1], [1, -1]])
})

test("no branch is closer than 25 degrees to straight up or down, where the grid comes together", () => {
	for (const { y } of branches) assert.ok(Math.abs(y) <= Math.cos(25 * Math.PI / 180))
})

test("the shader gets the same branches", () => {
	const numbers = branchesSource.match(/-?\d+\.\d+/g).map(Number)
	const directions = branches.flatMap(({ x, y }) => [x, y])
	const start = numbers.findIndex((value, index) => directions.every((wanted, offset) => Math.abs(numbers[index + offset] - wanted) < 1e-6))
	assert.notEqual(start, -1)
	// the end of a branch is the core and the length together
	const [core, length] = ["CORE", "LENGTH"].map(name => Number(branchesSource.match(new RegExp(`BRANCH_${name} = ([\\d.]+)`))[1]))
	assert.ok(Math.abs(core + length - BRANCH_END) < 1e-9)
})
