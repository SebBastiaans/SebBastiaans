// The camera of the renderer in plain numbers, so the page and the tests can find the place of a point on the screen.

// the camera looks straight at the shape from this distance, with a view of 35 degrees
export const DISTANCE = 6
export const FOCAL = 1 / Math.tan(35 * Math.PI / 360)

// half the height of what the camera sees, in the units of the forms
export const HALF_HEIGHT = DISTANCE / FOCAL

// Leaning to the camera (x), after turning around the vertical line (y), after the nose going up (z). In radians.
// A matrix of 3 by 3, one column after the other.
export function createRotation(x, y, z = 0) {
	const cosX = Math.cos(x), sinX = Math.sin(x), cosY = Math.cos(y), sinY = Math.sin(y), cosZ = Math.cos(z), sinZ = Math.sin(z)
	const first = [cosY, sinX * sinY, -cosX * sinY]
	const second = [0, cosX, sinX]
	return [
		...first.map((value, row) => value * cosZ + second[row] * sinZ),
		...second.map((value, row) => value * cosZ - first[row] * sinZ),
		sinY, -sinX * cosY, cosX * cosY
	]
}

export function rotate(matrix, [x, y, z]) {
	return [0, 1, 2].map(row => matrix[row] * x + matrix[row + 3] * y + matrix[row + 6] * z)
}

// From a place to pixels on a screen of this size. The place 0, 0, 0 is in the middle of the screen, and a positive z is
// nearer to the camera.
export function toScreen([x, y, z], { width, height }) {
	const pixels = height / 2 / HALF_HEIGHT * DISTANCE / (DISTANCE - z)
	return { x: width / 2 + x * pixels, y: height / 2 - y * pixels }
}
