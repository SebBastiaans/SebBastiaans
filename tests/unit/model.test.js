import { test } from "node:test"
import assert from "node:assert/strict"
import { readFileSync, statSync } from "node:fs"
import { gunzipSync } from "node:zlib"
import { packCar, packCover } from "../../scripts/make-car.mjs"
import { COVER_COLUMNS, COVER_ROWS, loadCar, unpackCar, unpackCover, WHEELS } from "../../src/shape/model.js"

const carFile = new URL("../../src/assets/car/car.bin", import.meta.url)
const coverFile = new URL("../../src/assets/car/cover.bin", import.meta.url)
const toBuffer = bytes => bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength)
const readPacked = file => toBuffer(gunzipSync(readFileSync(file)))

// the bounds of the whole car in the coordinates of the site, from dimensions.txt of the Blender files
const BOUNDS = { min: [-1.95, -.581557, -.863139], max: [1.95, .60005, .86314] }
const LOWEST_BODY = -.4

// a seeded random number from 0 to 1, so a failure can be repeated
const createRandom = (seed = 1) => () => {
	seed = (seed * 16807) % 2147483647
	return (seed - 1) / 2147483646
}

const getBounds = (positions, count = positions.length / 3) => {
	const min = [Infinity, Infinity, Infinity]
	const max = [-Infinity, -Infinity, -Infinity]
	for (let index = 0; index < count * 3; index++) {
		min[index % 3] = Math.min(min[index % 3], positions[index])
		max[index % 3] = Math.max(max[index % 3], positions[index])
	}
	return { min, max }
}

const getAngle = (a, b) => {
	const dot = a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
	return Math.acos(Math.min(1, dot / Math.hypot(...a) / Math.hypot(...b))) * 180 / Math.PI
}

// a small mesh with random places, directions and colors, every vertex used, in the order the packer gets it
function createMesh(count = 600, triangles = 900) {
	const random = createRandom(7)
	const positions = Float32Array.from({ length: count * 3 }, (_, index) => (random() * 2 - 1) * [1.95, .6, .86][index % 3])
	const normals = new Float32Array(count * 3)
	for (let vertex = 0; vertex < count; vertex++) {
		const direction = [random() * 2 - 1, random() * 2 - 1, random() * 2 - 1]
		const length = Math.hypot(...direction)
		normals.set(direction.map(value => value / length), vertex * 3)
	}
	const colors = Uint8Array.from({ length: count * 3 }, () => Math.floor(random() * 256))
	const materials = Uint8Array.from({ length: count }, () => Math.floor(random() * 5))
	const wheels = Uint8Array.from({ length: count }, () => Math.floor(random() * 5))
	const indexes = Uint16Array.from({ length: triangles * 3 }, (_, index) => index < count ? index : Math.floor(random() * count))
	return { positions, normals, colors, materials, wheels, indexes }
}

test("a packed and unpacked mesh has the same corners, places within .0005 and directions within 2 degrees", () => {
	const mesh = createMesh()
	const unpacked = unpackCar(toBuffer(packCar(mesh)))
	assert.equal(unpacked.indexes.length, mesh.indexes.length)
	let worstPlace = 0
	let worstAngle = 0
	// the packer may put the vertices in another order: compare what every corner of every triangle is
	for (let corner = 0; corner < mesh.indexes.length; corner++) {
		const before = mesh.indexes[corner]
		const after = unpacked.indexes[corner]
		for (let axis = 0; axis < 3; axis++) {
			worstPlace = Math.max(worstPlace, Math.abs(mesh.positions[before * 3 + axis] - unpacked.positions[after * 3 + axis]))
			assert.equal(unpacked.colors[after * 3 + axis], mesh.colors[before * 3 + axis])
		}
		worstAngle = Math.max(worstAngle, getAngle(mesh.normals.subarray(before * 3, before * 3 + 3), unpacked.normals.subarray(after * 3, after * 3 + 3)))
		assert.equal(unpacked.materials[after], mesh.materials[before])
		assert.equal(unpacked.wheels[after], mesh.wheels[before])
	}
	assert.ok(worstPlace <= .0005, `places differ ${worstPlace}`)
	assert.ok(worstAngle <= 2, `directions differ ${worstAngle} degrees`)
})

test("a packed and unpacked cover has the same points within .0005", () => {
	const random = createRandom(3)
	const points = Float32Array.from({ length: COVER_COLUMNS * COVER_ROWS * 3 }, (_, index) => (random() * 2 - 1) * [1.95, .6, .86][index % 3])
	const unpacked = unpackCover(toBuffer(packCover(points)))
	assert.equal(unpacked.length, points.length)
	let worst = 0
	for (let index = 0; index < points.length; index++) worst = Math.max(worst, Math.abs(points[index] - unpacked[index]))
	assert.ok(worst <= .0005, `points differ ${worst}`)
})

test("the car has all 58,789 triangles of the model, five materials, four wheels and its real size", () => {
	const car = unpackCar(readPacked(carFile))
	assert.equal(car.indexes.length / 3, 58789)
	assert.deepEqual([...new Set(car.materials)].sort(), [0, 1, 2, 3, 4])
	assert.deepEqual([...new Set(car.wheels)].sort(), [0, 1, 2, 3, 4])
	const { min, max } = getBounds(car.positions)
	for (let axis = 0; axis < 3; axis++) {
		assert.ok(Math.abs(min[axis] - BOUNDS.min[axis]) <= .002, `min ${axis}: ${min[axis]}`)
		assert.ok(Math.abs(max[axis] - BOUNDS.max[axis]) <= .002, `max ${axis}: ${max[axis]}`)
	}
})

test("every wheel turns around its own center: its points lie around it within its radius", () => {
	const car = unpackCar(readPacked(carFile))
	assert.equal(WHEELS.length, 4)
	WHEELS.forEach(({ center, radius }, index) => {
		let farthest = 0
		let [nearest, farthestSide] = [Infinity, -Infinity]
		for (let vertex = 0; vertex < car.wheels.length; vertex++) {
			if (car.wheels[vertex] !== index + 1) continue
			const [x, y, z] = car.positions.subarray(vertex * 3, vertex * 3 + 3)
			farthest = Math.max(farthest, Math.hypot(x - center[0], y - center[1]))
			nearest = Math.min(nearest, z)
			farthestSide = Math.max(farthestSide, z)
		}
		// the tyre bulges a bit past its radius, and its middle is the center
		assert.ok(farthest > radius - .01 && farthest < radius + .01, `wheel ${index + 1}: ${farthest}`)
		assert.ok(nearest < center[2] && farthestSide > center[2], `wheel ${index + 1} across its center`)
	})
	// back far, back near, front far, front near, in the order of the wheels in the file
	assert.deepEqual(WHEELS.map(({ center: [x, , z] }) => [Math.sign(x), Math.sign(z)]), [[-1, -1], [-1, 1], [1, -1], [1, 1]])
})

test("the cover has 58,101 points in the bounds of the car, its lowest edge on the lowest body edge", () => {
	const cover = unpackCover(readPacked(coverFile))
	assert.equal(cover.length / 3, 58101)
	assert.equal(COVER_COLUMNS * COVER_ROWS, 58101)
	const { min, max } = getBounds(cover)
	for (let axis = 0; axis < 3; axis++) {
		assert.ok(min[axis] >= BOUNDS.min[axis] - .002, `min ${axis}: ${min[axis]}`)
		assert.ok(max[axis] <= BOUNDS.max[axis] + .002, `max ${axis}: ${max[axis]}`)
	}
	assert.ok(Math.abs(min[1] - LOWEST_BODY) <= .002, `lowest ${min[1]}`)
	// column 0 is the back, column 320 the front
	assert.ok(cover[0] < 0 && cover[(COVER_COLUMNS - 1) * 3] > 0)
})

test("the car and the cover together are at most 400 KB", () => {
	assert.ok(statSync(carFile).size + statSync(coverFile).size <= 400 * 1000)
})

test("unpacking the car takes less than 50 ms, the longest a frame may be blocked", () => {
	const buffer = readPacked(carFile)
	// the first run also compiles the code
	unpackCar(buffer)
	const start = performance.now()
	unpackCar(buffer)
	assert.ok(performance.now() - start < 50)
})

test("a broken file doesn't unpack", () => {
	assert.throws(() => unpackCar(new ArrayBuffer(10)))
	assert.throws(() => unpackCover(new ArrayBuffer(10)))
	const car = new Uint8Array(readPacked(carFile))
	assert.throws(() => unpackCar(toBuffer(car.subarray(0, car.length - 1))))
	assert.throws(() => unpackCover(readPacked(carFile)))
})

// Runs loadCar() with another fetch, network and DecompressionStream, and puts the real ones back afterwards.
async function loadWith({ fetch, saveData = false, hasDecompression = true }) {
	const real = { fetch: globalThis.fetch, navigator: globalThis.navigator, DecompressionStream: globalThis.DecompressionStream }
	const requests = []
	globalThis.fetch = (url, options) => {
		requests.push(String(url))
		return fetch(url, options)
	}
	Object.defineProperty(globalThis, "navigator", { value: { connection: { saveData } }, configurable: true, writable: true })
	if (!hasDecompression) delete globalThis.DecompressionStream
	try {
		return { result: await loadCar(new AbortController().signal), requests }
	} finally {
		globalThis.fetch = real.fetch
		Object.defineProperty(globalThis, "navigator", { value: real.navigator, configurable: true, writable: true })
		globalThis.DecompressionStream = real.DecompressionStream
	}
}

const serveFiles = async url => new Response(readFileSync(String(url).includes("cover") ? coverFile : carFile))

test("loads and unpacks the car and the cover", async () => {
	const { result, requests } = await loadWith({ fetch: serveFiles })
	assert.equal(requests.length, 2)
	assert.equal(result.car.indexes.length / 3, 58789)
	assert.equal(result.cover.length / 3, 58101)
})

test("loads nothing with the data saver on", async () => {
	const { result, requests } = await loadWith({ fetch: serveFiles, saveData: true })
	assert.equal(result, null)
	assert.equal(requests.length, 0)
})

test("loads nothing without DecompressionStream", async () => {
	const { result, requests } = await loadWith({ fetch: serveFiles, hasDecompression: false })
	assert.equal(result, null)
	assert.equal(requests.length, 0)
})

for (const [name, fetch] of [
	["a request that fails", async () => { throw new TypeError("Failed to fetch") }],
	["a missing file", async () => new Response("Not found", { status: 404 })],
	["a broken file", async () => new Response(new Uint8Array([31, 139, 8, 0, 1, 2, 3, 4, 5]))],
	["a file that isn't compressed", async url => new Response(gunzipSync(readFileSync(String(url).includes("cover") ? coverFile : carFile)))]
]) test(`gives null for ${name}`, async () => {
	const { result } = await loadWith({ fetch })
	assert.equal(result, null)
})
