import { test } from "node:test"
import assert from "node:assert/strict"
import { branches, BRANCH_END, branchesSource, measureBlob } from "../../src/shape/branches.js"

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

test("the outline of the blob: a ball without branches, and as wide as the ends of the branches with them", () => {
	const core = Number(branchesSource.match(/BRANCH_CORE = ([\d.]+)/)[1])
	const ball = measureBlob(0)
	assert.ok(Math.abs(ball.width - 2 * core) < 1e-6)
	assert.ok(Math.abs(ball.below - core) < 1e-6)
	const blob = measureBlob(1)
	assert.ok(blob.width >= 2 * BRANCH_END * branches[2].x - 1e-6 && blob.width < 2 * BRANCH_END)
	assert.ok(blob.below >= BRANCH_END * -branches[3].y - 1e-6 && blob.below < BRANCH_END)
	// branches that are half in give an outline in between
	const half = measureBlob(.5)
	assert.ok(half.width > ball.width && half.width < blob.width && half.below > ball.below && half.below < blob.below)
})
