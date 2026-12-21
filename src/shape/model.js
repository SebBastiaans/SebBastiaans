// The real car from Blender and the cover that falls over it, in two small files that scripts/make-car.mjs makes.
// Both use the axes and the size of car.glsl: x to the nose, y up, z to the viewer, 3.9 long.
//
// A file is gzip, because the host doesn't compress .bin, around a few numbers and then channels. A channel is one
// number per point: the difference with what the points before it predict, as a zigzag (0, -1, 1, -2, …), so small
// differences are small numbers. A wide channel has all low bytes first and then all high bytes, which gzip packs much
// better. On the car the prediction is the point before. The cover is a smooth grid: there a point is predicted from its
// neighbours to the left, above, and above to the left, see predictOnGrid().
// The car: "car" 1, the number of points and of corners, the corner of its box and its size, then the channels of the
// places (3 × 14 bits in their box), the directions (2 × 8 bits, octahedral), the colors (3 × 8 bits, sRGB), the
// material, the wheel, and the corners of the triangles (16 bits).
// The cover: "cvr" 1, the corner of its box and its size, then the channels of its places (3 × 14 bits). The points go
// along a row from the back to the front, row 0 is the far side, like in car-positions.bin.

export const CAR_MAGIC = [99, 97, 114, 1]
export const COVER_MAGIC = [99, 118, 114, 1]
export const PLACE_STEPS = 2 ** 14 - 1
// magic, two counts, a corner and a size
export const CAR_HEADER = 4 + 2 * 4 + 6 * 4
export const COVER_HEADER = 4 + 6 * 4
export const COVER_COLUMNS = 321
export const COVER_ROWS = 181

// in the order of the material numbers in the file
export const MATERIALS = ["paint", "glass", "tyre", "rim", "light"]

// The wheels, in the order of their numbers in the file (0 is the body): back far, back near, front far, front near.
// center: the middle of the tyre, radius: to the outside of the tyre. From dimensions.txt of the Blender files.
const RADIUS = .321445
const AXLE_HEIGHT = -.25912
export const WHEELS = [
	{ center: [-1.237663, AXLE_HEIGHT, -.744086], radius: RADIUS },
	{ center: [-1.237663, AXLE_HEIGHT, .744086], radius: RADIUS },
	{ center: [1.123569, AXLE_HEIGHT, -.664716], radius: RADIUS },
	{ center: [1.123569, AXLE_HEIGHT, .664716], radius: RADIUS }
]

// where the tyres touch the ground
export const GROUND = AXLE_HEIGHT - RADIUS

export const toZigzag = value => value >= 0 ? value * 2 : -value * 2 - 1
const fromZigzag = value => value & 1 ? -(value + 1) / 2 : value / 2

// the value of a point is predicted by the one before it
export const predictBefore = (values, index) => index ? values[index - 1] : 0

// On a grid of the cover a point is predicted as a parallelogram: left plus above minus above left. On the first row and
// in the first column there is only one neighbour.
export function predictOnGrid(values, index) {
	const column = index % COVER_COLUMNS
	if (index < COVER_COLUMNS) return column ? values[index - 1] : 0
	if (!column) return values[index - COVER_COLUMNS]
	return values[index - 1] + values[index - COVER_COLUMNS] - values[index - COVER_COLUMNS - 1]
}

// Reads one channel: count numbers of 8 or 16 bits, from offset. Returns the numbers and where the next channel starts.
function readChannel(bytes, offset, count, isWide, predict) {
	const values = isWide ? new Uint16Array(count) : new Uint8Array(count)
	const wrap = isWide ? 65536 : 256
	for (let index = 0; index < count; index++) {
		const zigzag = isWide ? bytes[offset + index] | bytes[offset + count + index] << 8 : bytes[offset + index]
		values[index] = ((predict(values, index) + fromZigzag(zigzag)) % wrap + wrap) % wrap
	}
	return { values, offset: offset + count * (isWide ? 2 : 1) }
}

// reads channels one after the other, starting at offset
function createReader(bytes, offset) {
	return (count, isWide = false, predict = predictBefore) => {
		const channel = readChannel(bytes, offset, count, isWide, predict)
		offset = channel.offset
		return channel.values
	}
}

function checkMagic(bytes, magic) {
	if (bytes.length < magic.length || magic.some((value, index) => bytes[index] !== value)) throw new Error("not a car file")
}

// from steps of 14 bits in the box to places
function toPlaces(channels, corner, size, count) {
	const places = new Float32Array(count * 3)
	for (let index = 0; index < count; index++) {
		for (let axis = 0; axis < 3; axis++) places[index * 3 + axis] = corner[axis] + channels[axis][index] / PLACE_STEPS * size[axis]
	}
	return places
}

// from two bytes on the octahedron to a direction of length 1
function toDirections(u, v, count) {
	const directions = new Float32Array(count * 3)
	for (let index = 0; index < count; index++) {
		let x = u[index] / 255 * 2 - 1
		let y = v[index] / 255 * 2 - 1
		const z = 1 - Math.abs(x) - Math.abs(y)
		if (z < 0) [x, y] = [(1 - Math.abs(y)) * Math.sign(x || 1), (1 - Math.abs(x)) * Math.sign(y || 1)]
		const length = Math.hypot(x, y, z)
		directions[index * 3] = x / length
		directions[index * 3 + 1] = y / length
		directions[index * 3 + 2] = z / length
	}
	return directions
}

// buffer: the unpacked bytes of car.bin. Throws when it isn't a complete car.
export function unpackCar(buffer) {
	const bytes = new Uint8Array(buffer)
	checkMagic(bytes, CAR_MAGIC)
	const view = new DataView(buffer)
	const count = view.getUint32(4, true)
	const cornerCount = view.getUint32(8, true)
	const numbers = Array.from({ length: 6 }, (_, index) => view.getFloat32(12 + index * 4, true))
	// places, directions, colors, material and wheel per point, and the corners
	if (bytes.length !== CAR_HEADER + count * (6 + 2 + 3 + 2) + cornerCount * 2) throw new Error("not a complete car")
	const read = createReader(bytes, CAR_HEADER)
	const places = [read(count, true), read(count, true), read(count, true)]
	const directions = [read(count), read(count)]
	const colorChannels = [read(count), read(count), read(count)]
	const colors = new Uint8Array(count * 3)
	for (let index = 0; index < count * 3; index++) colors[index] = colorChannels[index % 3][Math.floor(index / 3)]
	const materials = read(count)
	const wheels = read(count)
	const indexes = read(cornerCount, true)
	if (indexes.some(index => index >= count)) throw new Error("a corner outside the car")
	return {
		positions: toPlaces(places, numbers.slice(0, 3), numbers.slice(3), count),
		normals: toDirections(...directions, count),
		colors, materials, wheels, indexes
	}
}

// buffer: the unpacked bytes of cover.bin. Returns x, y and z of every point. Throws when it isn't a complete cover.
export function unpackCover(buffer) {
	const bytes = new Uint8Array(buffer)
	checkMagic(bytes, COVER_MAGIC)
	const count = COVER_COLUMNS * COVER_ROWS
	if (bytes.length !== COVER_HEADER + count * 6) throw new Error("not a complete cover")
	const view = new DataView(buffer)
	const numbers = Array.from({ length: 6 }, (_, index) => view.getFloat32(4 + index * 4, true))
	const read = createReader(bytes, COVER_HEADER)
	const channels = [0, 1, 2].map(() => read(count, true, predictOnGrid))
	return toPlaces(channels, numbers.slice(0, 3), numbers.slice(3), count)
}

// downloads a file and takes the gzip off
async function download(url, signal) {
	const response = await fetch(url, { signal })
	if (!response.ok) throw new Error(`${url}: ${response.status}`)
	return new Response(response.body.pipeThrough(new DecompressionStream("gzip"))).arrayBuffer()
}

const nextTask = () => new Promise(resolve => setTimeout(resolve))

// Loads the car and the cover. Resolves to null when the visitor saves data, when the browser can't unpack them, and when
// something fails: then the car of the formula stays. Each is unpacked in its own task, so no frame waits long.
export async function loadCar(signal) {
	if (navigator.connection?.saveData || typeof DecompressionStream === "undefined") return null
	try {
		// made here: without an address of the module, in a build as a classic script, they throw
		const urls = [new URL("../assets/car/car.bin", import.meta.url), new URL("../assets/car/cover.bin", import.meta.url)]
		const [carBuffer, coverBuffer] = await Promise.all(urls.map(url => download(url, signal)))
		const car = unpackCar(carBuffer)
		await nextTask()
		const cover = unpackCover(coverBuffer)
		return { car, cover }
	} catch {
		return null
	}
}
