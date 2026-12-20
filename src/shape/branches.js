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
