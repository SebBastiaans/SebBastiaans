// Makes src/assets/car/car.bin and cover.bin, the real car and the cover that falls over it, from Seb's Blender files:
// Coupe-scroll/assets/car.glb (the newest model, with the wider white bands) and Phase-2/car-positions.bin (321 × 181
// points of float32, little-endian). Both are in Seb's own Blender folder and stay there: the GLB isn't copied into the
// repository. The format of the two files is described in src/shape/model.js, which unpacks them.
// Run it by hand when the model changes:
// node scripts/make-car.mjs <path to car.glb> <path to car-positions.bin>
// The site build doesn't run it. The two small files are in the repository.
import { readFile, writeFile } from "node:fs/promises"
import { pathToFileURL } from "node:url"
import { gzipSync } from "node:zlib"
import {
	CAR_HEADER, CAR_MAGIC, COVER_COLUMNS, COVER_HEADER, COVER_MAGIC, COVER_ROWS, MATERIALS, PLACE_STEPS, predictBefore, predictOnGrid,
	toZigzag, WHEELS
} from "../src/shape/model.js"

const OUTPUT = new URL("../src/assets/car/", import.meta.url)

// Writes one channel at offset: the differences of the numbers, as zigzag, low bytes first and then the high bytes when
// wide. Returns where the next channel starts.
function writeChannel(bytes, offset, values, isWide, predict) {
	const wrap = isWide ? 65536 : 256
	values.forEach((value, index) => {
		// the shortest way around, so a step down is a small negative number
		let difference = ((value - predict(values, index)) % wrap + wrap) % wrap
		if (difference >= wrap / 2) difference -= wrap
		const zigzag = toZigzag(difference)
		bytes[offset + index] = zigzag & 255
		if (isWide) bytes[offset + values.length + index] = zigzag >> 8
	})
	return offset + values.length * (isWide ? 2 : 1)
}

function createWriter(bytes, offset) {
	return (values, isWide = false, predict = predictBefore) => {
		offset = writeChannel(bytes, offset, values, isWide, predict)
	}
}

// the lowest and the highest value on every axis
function getBox(places) {
	const corner = [Infinity, Infinity, Infinity]
	const far = [-Infinity, -Infinity, -Infinity]
	places.forEach((value, index) => {
		corner[index % 3] = Math.min(corner[index % 3], value)
		far[index % 3] = Math.max(far[index % 3], value)
	})
	return { corner, far }
}

// the box around the places, and the places as steps of 14 bits in it, one list per axis
function toSteps(places) {
	const count = places.length / 3
	const { corner, far } = getBox(places)
	const size = far.map((value, axis) => value - corner[axis] || 1)
	const steps = [0, 1, 2].map(axis => Array.from({ length: count }, (_, index) =>
		Math.round((places[index * 3 + axis] - corner[axis]) / size[axis] * PLACE_STEPS)))
	return { numbers: [...corner, ...size], steps }
}

// a direction on the octahedron, as two bytes
function toOctahedron([x, y, z]) {
	const sum = Math.abs(x) + Math.abs(y) + Math.abs(z)
	let [u, v] = [x / sum, y / sum]
	if (z < 0) [u, v] = [(1 - Math.abs(v)) * Math.sign(u || 1), (1 - Math.abs(u)) * Math.sign(v || 1)]
	return [u, v].map(value => Math.round((value * .5 + .5) * 255))
}

const writeNumbers = (bytes, offset, numbers) => {
	const view = new DataView(bytes.buffer)
	numbers.forEach((value, index) => view.setFloat32(offset + index * 4, value, true))
}

// mesh: what unpackCar() gives back. Returns the bytes of car.bin before gzip. The points are put in the order in which
// the triangles first use them, so the corners mostly differ by a little.
export function packCar({ positions, normals, colors, materials, wheels, indexes }) {
	const order = []
	const newIndexes = new Map()
	const corners = Array.from(indexes, index => {
		if (!newIndexes.has(index)) {
			newIndexes.set(index, order.length)
			order.push(index)
		}
		return newIndexes.get(index)
	})
	const count = order.length
	if (count > 65536) throw new Error("too many points for corners of 16 bits")
	const pick = (list, size) => order.flatMap(index => Array.from(list.subarray(index * size, index * size + size)))
	const { numbers, steps } = toSteps(pick(positions, 3))
	const directions = order.map(index => toOctahedron(normals.subarray(index * 3, index * 3 + 3)))
	const ordered = pick(colors, 3)

	const bytes = new Uint8Array(CAR_HEADER + count * (6 + 2 + 3 + 2) + corners.length * 2)
	bytes.set(CAR_MAGIC)
	const view = new DataView(bytes.buffer)
	view.setUint32(4, count, true)
	view.setUint32(8, corners.length, true)
	writeNumbers(bytes, 12, numbers)
	const write = createWriter(bytes, CAR_HEADER)
	for (const axis of steps) write(axis, true)
	for (const side of [0, 1]) write(directions.map(direction => direction[side]))
	for (const channel of [0, 1, 2]) write(order.map((_, index) => ordered[index * 3 + channel]))
	write(order.map(index => materials[index]))
	write(order.map(index => wheels[index]))
	write(corners, true)
	return bytes
}

// points: x, y and z of the 321 × 181 points of the cover. Returns the bytes of cover.bin before gzip.
export function packCover(points) {
	if (points.length !== COVER_COLUMNS * COVER_ROWS * 3) throw new Error("not 321 × 181 points")
	const { numbers, steps } = toSteps(points)
	const bytes = new Uint8Array(COVER_HEADER + points.length * 2)
	bytes.set(COVER_MAGIC)
	writeNumbers(bytes, 4, numbers)
	const write = createWriter(bytes, COVER_HEADER)
	for (const axis of steps) write(axis, true, predictOnGrid)
	return bytes
}

const toSrgb = value => Math.round(255 * (value <= .0031308 ? value * 12.92 : 1.055 * value ** (1 / 2.4) - .055))

// Reads the meshes of a GLB into one mesh: every primitive its material, every node of a wheel its number. A primitive
// without colors is white. The GLB has no transforms, and uses the axes of the site.
function readGlb(file) {
	const view = new DataView(file.buffer, file.byteOffset, file.byteLength)
	const jsonLength = view.getUint32(12, true)
	const { accessors, bufferViews, materials, meshes, nodes } = JSON.parse(new TextDecoder().decode(file.subarray(20, 20 + jsonLength)))
	const binary = file.subarray(20 + jsonLength + 8)
	const types = { 5126: Float32Array, 5125: Uint32Array, 5123: Uint16Array, 5121: Uint8Array }
	const sizes = { SCALAR: 1, VEC3: 3, VEC4: 4 }
	const read = number => {
		const { bufferView, byteOffset = 0, componentType, count, type } = accessors[number]
		const { byteOffset: viewOffset = 0, byteStride } = bufferViews[bufferView]
		if (byteStride && byteStride !== sizes[type] * types[componentType].BYTES_PER_ELEMENT) throw new Error("interleaved data")
		const Type = types[componentType]
		const start = binary.byteOffset + viewOffset + byteOffset
		return new Type(binary.buffer.slice(start, start + count * sizes[type] * Type.BYTES_PER_ELEMENT))
	}
	const mesh = { positions: [], normals: [], colors: [], materials: [], wheels: [], indexes: [] }
	for (const node of nodes) {
		if (node.translation || node.rotation || node.scale || node.matrix) throw new Error(`${node.name} has a transform`)
		const primitives = meshes[node.mesh].primitives.map(({ attributes, indices, material }) => ({
			positions: read(attributes.POSITION), normals: read(attributes.NORMAL),
			colors: attributes.COLOR_0 === undefined ? null : read(attributes.COLOR_0),
			material: MATERIALS.indexOf(materials[material].name), indexes: read(indices)
		}))
		const wheel = findWheel(primitives.map(({ positions }) => positions))
		for (const { positions, normals, colors, material, indexes } of primitives) {
			if (material < 0) throw new Error("a material without a name of the site")
			const first = mesh.positions.length / 3
			const count = positions.length / 3
			mesh.positions = mesh.positions.concat(Array.from(positions))
			mesh.normals = mesh.normals.concat(Array.from(normals))
			mesh.colors = mesh.colors.concat(colors ? Array.from(colors, toSrgb) : Array(count * 3).fill(255))
			mesh.materials = mesh.materials.concat(Array(count).fill(material))
			mesh.wheels = mesh.wheels.concat(Array(count).fill(wheel))
			mesh.indexes = mesh.indexes.concat(Array.from(indexes, index => index + first))
		}
	}
	return {
		positions: Float32Array.from(mesh.positions), normals: Float32Array.from(mesh.normals), colors: Uint8Array.from(mesh.colors),
		materials: Uint8Array.from(mesh.materials), wheels: Uint8Array.from(mesh.wheels), indexes: Uint32Array.from(mesh.indexes)
	}
}

// The number of the wheel whose center is the middle of these places, or 0 for a part of the body.
function findWheel(lists) {
	const { corner, far } = getBox(lists.flatMap(list => Array.from(list)))
	const middle = corner.map((value, axis) => (value + far[axis]) / 2)
	const wheel = WHEELS.findIndex(({ center }) => Math.hypot(...center.map((value, axis) => value - middle[axis])) < .05)
	return wheel + 1
}

async function main([glbPath, positionsPath]) {
	if (!glbPath || !positionsPath) throw new Error("use: node scripts/make-car.mjs <car.glb> <car-positions.bin>")
	const mesh = readGlb(new Uint8Array(await readFile(glbPath)))
	const positions = await readFile(positionsPath)
	const points = new Float32Array(positions.buffer.slice(positions.byteOffset, positions.byteOffset + positions.byteLength))
	for (const [name, bytes] of [["car.bin", packCar(mesh)], ["cover.bin", packCover(points)]]) {
		const packed = gzipSync(bytes, { level: 9 })
		await writeFile(new URL(name, OUTPUT), packed)
		console.log(`${name}: ${packed.length} bytes`)
	}
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) await main(process.argv.slice(2))
