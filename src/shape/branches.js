// The four branches of the blob, one for every project and in the same order. The shader draws them and the page puts
// the buttons at their ends, both with these numbers.

// degrees above or below the horizon
const ANGLE = 35
// the radius of the ball in the middle, and how far a branch sticks out of it
const CORE = .62
const LENGTH = .88

const x = Math.cos(ANGLE * Math.PI / 180)
const y = Math.sin(ANGLE * Math.PI / 180)

// directions with length 1, in the plane z = 0: left top, left bottom, right top, right bottom
export const branches = [{ x: -x, y }, { x: -x, y: -y }, { x, y }, { x, y: -y }]

// from the middle of the blob to the end of a branch, in the units of the forms
export const BRANCH_END = CORE + LENGTH

const toNumber = value => value.toFixed(8)

export const branchesSource = `
const float BRANCH_CORE = ${toNumber(CORE)};
const float BRANCH_LENGTH = ${toNumber(LENGTH)};
const vec2 BRANCHES[4] = vec2[4](${branches.map(({ x, y }) => `vec2(${toNumber(x)}, ${toNumber(y)})`).join(", ")});`

// The outline of the blob in the plane of its branches, with the branches at this part of their length, as the shader
// draws it without its breathing: its width, and how far its lowest point is below its middle. In the units of the forms.
export function measureBlob(arms) {
	let right = 0
	let lowest = 0
	for (let step = 0; step < 3600; step++) {
		const angle = step / 3600 * 2 * Math.PI
		const [x, y] = [Math.cos(angle), Math.sin(angle)]
		const shares = branches.reduce((sum, branch) => sum + Math.exp(-14 * (1 - x * branch.x - y * branch.y)), 0)
		const radius = CORE + arms * LENGTH * shares
		right = Math.max(right, radius * x)
		lowest = Math.min(lowest, radius * y)
	}
	return { width: 2 * right, below: -lowest }
}
