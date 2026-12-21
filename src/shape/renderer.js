import { CLOUDS } from "./burnout.js"
import { createRotation, DISTANCE, FOCAL } from "./camera.js"
import { forms, formsSource } from "./forms.js"
import { COVER_COLUMNS, COVER_ROWS, GROUND, WHEELS } from "./model.js"
import { mix } from "./numbers.js"
import shapeVertex from "./shaders/shape.vertex.glsl?raw"
import shapeFragment from "./shaders/shape.fragment.glsl?raw"
import shadowVertex from "./shaders/shadow.vertex.glsl?raw"
import shadowFragment from "./shaders/shadow.fragment.glsl?raw"
import smokeVertex from "./shaders/smoke.vertex.glsl?raw"
import smokeFragment from "./shaders/smoke.fragment.glsl?raw"
import carVertex from "./shaders/car.vertex.glsl?raw"
import carFragment from "./shaders/car.fragment.glsl?raw"
import studio from "./shaders/studio.glsl?raw"

const NEAR = .1
const FAR = 30

// the green of the page, from 0 to 1
const ACCENT = { light: [0x3a, 0x64, 0x5c].map(value => value / 255), dark: [0x4f, 0x82, 0x78].map(value => value / 255) }

// The edge between the shape and the real car goes from the nose to the back: half the length of the car, and the width of
// the edge, in the units of the forms. Before and after it, the edge is far from the car and sharp.
const HALF_LENGTH = 1.95
const EDGE = .3
const FAR_AWAY = 1e3

// the middles of the wheels, for the shader
const wheelCenters = WHEELS.flatMap(({ center }) => center)

// the smoke, lighter than the car and darker than the text on a dark page
const SMOKE = { light: [0xb2, 0xb6, 0xb3].map(value => value / 255), dark: [0xc6, 0xc8, 0xc2].map(value => value / 255) }

// Draws one state of the shape. Returns null without WebGL2, throws when a shader doesn't compile.
export function createRenderer(canvas, isNarrow) {
	const gl = canvas.getContext("webgl2", { alpha: true, antialias: true })
	if (!gl) return null

	const programs = []
	try {
		for (const [vertex, fragment, attributes] of [
			[shapeVertex.replace("#include forms", formsSource), shapeFragment.replace("#include studio", studio)],
			[shadowVertex, shadowFragment], [smokeVertex, smokeFragment]
		]) programs.push(createProgram(gl, vertex, fragment, attributes))
	} catch (error) {
		for (const { program } of programs) gl.deleteProgram(program)
		throw error
	}
	const [shape, shadow, smoke] = programs
	// the browser can build a program in the background, so the page doesn't wait for the one of the real car
	const parallel = gl.getExtension("KHR_parallel_shader_compile")
	const grid = isNarrow ? createGrid(gl, 240, 130) : createGrid(gl, 320, 180)
	const quad = createGrid(gl, 1, 1)
	const texture = gl.createTexture()
	const landTexture = gl.createTexture()
	const bars = new Float32Array(16)
	const peaks = new Float32Array(16)
	let hasPicture = false
	let hasLand = false
	// the real car and its program, once they are there, and the cover over it
	let car = null
	let carProgram = null
	let coverTexture = null
	let projection

	gl.enable(gl.DEPTH_TEST)
	gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA)

	// ratio: pixels of the canvas per CSS pixel
	function resize(ratio) {
		const { clientWidth, clientHeight } = canvas
		canvas.width = Math.round(clientWidth * ratio)
		canvas.height = Math.round(clientHeight * ratio)
		gl.viewport(0, 0, canvas.width, canvas.height)
		const aspect = clientWidth / clientHeight
		projection = new Float32Array([
			FOCAL / aspect, 0, 0, 0,
			0, FOCAL, 0, 0,
			0, 0, (FAR + NEAR) / (NEAR - FAR), -1,
			0, 0, 2 * FAR * NEAR / (NEAR - FAR), 0
		])
	}

	// source: an image or video to show on the panel, or null for its own color
	function setPicture(source) {
		hasPicture = Boolean(source)
		if (!source) return
		gl.bindTexture(gl.TEXTURE_2D, texture)
		gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source)
		// smaller versions make a small picture look calm. A video changes too often for that, and the browser
		// doesn't do it for a video in the page either, so this way both look the same.
		const isVideo = source instanceof HTMLVideoElement
		if (!isVideo) gl.generateMipmap(gl.TEXTURE_2D)
		gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, isVideo ? gl.LINEAR : gl.LINEAR_MIPMAP_LINEAR)
		gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
		gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
	}

	// map: the image of the land. It lives on its own texture unit, next to the picture.
	function setLand(map) {
		gl.activeTexture(gl.TEXTURE1)
		gl.bindTexture(gl.TEXTURE_2D, landTexture)
		gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, map)
		// the shader reads the map at the middle of a dot, so no smaller versions. The map wraps around the globe.
		gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR)
		gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR)
		gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT)
		gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
		gl.activeTexture(gl.TEXTURE0)
		hasLand = true
	}

	// The real car and its cover, see model.js. Its program is only made now: most visitors never get here. It is ready
	// when hasCar() says so. When it can't be made the car of the formula stays.
	function setCar({ car: { positions, normals, colors, materials, wheels, indexes }, cover }) {
		if (car) return
		carProgram = { linking: linkProgram(gl, carVertex, carFragment.replace("#include studio", studio), ["position", "normal", "color", "part"]) }
		coverTexture = gl.createTexture()
		gl.activeTexture(gl.TEXTURE2)
		gl.bindTexture(gl.TEXTURE_2D, coverTexture)
		gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB32F, COVER_COLUMNS, COVER_ROWS, 0, gl.RGB, gl.FLOAT, cover)
		// read with texelFetch, which needs no filter, but a texture without smaller versions must not ask for them
		gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST)
		gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST)
		gl.activeTexture(gl.TEXTURE0)
		const parts = new Uint8Array(materials.length * 2)
		materials.forEach((material, index) => {
			parts[index * 2] = material
			parts[index * 2 + 1] = wheels[index]
		})
		const vertexArray = gl.createVertexArray()
		gl.bindVertexArray(vertexArray)
		const buffers = [
			[positions, 3, gl.FLOAT, false], [normals, 3, gl.FLOAT, false], [colors, 3, gl.UNSIGNED_BYTE, true], [parts, 2, gl.UNSIGNED_BYTE, false]
		].map(([data, size, type, isNormalized], location) => {
			const buffer = gl.createBuffer()
			gl.bindBuffer(gl.ARRAY_BUFFER, buffer)
			gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW)
			gl.enableVertexAttribArray(location)
			gl.vertexAttribPointer(location, size, type, isNormalized, 0, 0)
			return buffer
		})
		const indexBuffer = gl.createBuffer()
		gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, indexBuffer)
		gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, indexes, gl.STATIC_DRAW)
		gl.bindVertexArray(null)
		car = { vertexArray, buffers: [...buffers, indexBuffer], count: indexes.length }
	}

	// Whether the real car can be drawn: true, false, or null while its program is still being built. When that fails the
	// car of the formula stays, and the console says why. isUrgent: the real car was there already, so it waits for its
	// program instead.
	function hasCar(isUrgent = false) {
		if (!carProgram?.linking) return Boolean(carProgram)
		const isBuilding = parallel && !gl.getProgramParameter(carProgram.linking.program, parallel.COMPLETION_STATUS_KHR)
		if (isBuilding && !isUrgent) return null
		try {
			carProgram = finishProgram(gl, carProgram.linking)
			return true
		} catch (error) {
			console.error(error)
			deleteCar()
			return false
		}
	}

	function deleteCar() {
		deleteMesh(car)
		gl.deleteTexture(coverTexture)
		carProgram = car = coverTexture = null
	}

	function clear() {
		gl.clearColor(0, 0, 0, 0)
		gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT)
	}

	function draw(state) {
		const [x, y, z] = state.offset
		const [lean, turn] = state.rotation
		// moves the finished picture down the screen, without another view of the shape
		projection[9] = 2 * state.shift / canvas.clientHeight
		clear()
		if (!state.isAway) {
			const amount = carProgram?.uniforms ? state.model.amount : 0
			const cut = amount <= 0 ? [FAR_AWAY, 0] : amount >= 1 ? [-FAR_AWAY, 0] : [mix(HALF_LENGTH + EDGE, -HALF_LENGTH - EDGE, amount), EDGE]
			// the shadow stays flat on the ground
			if (state.look.shadow > .01) drawShadow(state, [x, y, z - DISTANCE], createRotation(lean, turn), amount)
			const center = [x, y + state.lift * state.scale, z - DISTANCE]
			const rotation = createRotation(lean, turn, state.pitch)
			if (amount < 1) drawShape(state, center, rotation, cut)
			if (amount > 0) drawCar(state, center, rotation, cut)
		}
		if (state.clouds) drawSmoke(state)
	}

	// model: how much the real car has taken over. Its tyres stand lower than the car of the formula.
	function drawShadow({ look, from, to, mix: amount, scale, isDark }, center, rotation, model) {
		const { program, uniforms } = shadow
		const width = mix(forms[from].width, forms[to].width, amount) * scale
		gl.useProgram(program)
		gl.bindVertexArray(quad.vertexArray)
		gl.enable(gl.BLEND)
		gl.depthMask(false)
		gl.uniformMatrix4fv(uniforms.uProjection, false, projection)
		gl.uniform3fv(uniforms.uCenter, center)
		gl.uniformMatrix3fv(uniforms.uRotation, false, rotation)
		gl.uniform1f(uniforms.uFloor, mix(look.floor, GROUND, model) * scale)
		gl.uniform2f(uniforms.uSize, width * .62, Math.min(width * .4, 1.3 * scale))
		gl.uniform1f(uniforms.uStrength, look.shadow * (isDark ? 1.5 : 1))
		gl.drawElements(gl.TRIANGLES, quad.count, gl.UNSIGNED_INT, 0)
		gl.depthMask(true)
		gl.disable(gl.BLEND)
	}

	function drawShape(state, center, rotation, cut) {
		const { program, uniforms } = shape
		const { look } = state
		gl.useProgram(program)
		gl.bindVertexArray(grid.vertexArray)
		gl.uniformMatrix4fv(uniforms.uProjection, false, projection)
		gl.uniformMatrix3fv(uniforms.uRotation, false, rotation)
		gl.uniform3fv(uniforms.uOffset, center)
		gl.uniform1f(uniforms.uScale, state.scale)
		gl.uniform1f(uniforms.uTime, state.time)
		gl.uniform1f(uniforms.uMix, state.mix)
		gl.uniform1f(uniforms.uWind, state.wind)
		gl.uniform1f(uniforms.uPresence, state.presence)
		gl.uniform3fv(uniforms.uFirst, state.first)
		gl.uniform1i(uniforms.uFrom, state.from)
		gl.uniform1i(uniforms.uTo, state.to)
		gl.uniform1i(uniforms.uIsClosed, Number(Boolean(forms[state.from].isClosed && forms[state.to].isClosed)))
		gl.uniform3fv(uniforms.uBands, state.bands)
		gl.uniform2fv(uniforms.uMouse, state.mouse)
		gl.uniform2fv(uniforms.uWave, look.wave)
		gl.uniform4fv(uniforms.uBranches, state.branches)
		gl.uniform1f(uniforms.uPanelHeight, state.panelHeight)
		gl.uniform3fv(uniforms.uFall, state.fall)
		gl.uniform2fv(uniforms.uSplash, state.splash)
		gl.uniform1f(uniforms.uEqualizer, state.equalizer)
		gl.uniform1i(uniforms.uBarCount, state.bars.length)
		// the shader always has room for 16 bars
		bars.set(state.bars)
		peaks.set(state.peaks)
		gl.uniform1fv(uniforms["uBars[0]"], bars)
		gl.uniform1fv(uniforms["uPeaks[0]"], peaks)
		gl.uniform3fv(uniforms.uColor, look.color)
		gl.uniform4fv(uniforms.uMaterial, look.material)
		gl.uniform1f(uniforms.uSweep, state.sweep)
		gl.uniform1i(uniforms.uHasPicture, Number(hasPicture))
		gl.uniform1f(uniforms.uGlobe, look.globe)
		gl.uniform1f(uniforms.uLongitude, state.longitude)
		gl.uniform1i(uniforms.uLand, 1)
		gl.uniform1i(uniforms.uHasLand, Number(hasLand))
		gl.uniform1i(uniforms.uCover, 2)
		gl.uniform1f(uniforms.uCyber, state.cyber)
		gl.uniform1f(uniforms.uGlitch, state.glitch)
		gl.uniform3fv(uniforms.uAccent, state.isDark ? ACCENT.dark : ACCENT.light)
		gl.uniform2fv(uniforms.uCut, cut)
		gl.drawElements(gl.TRIANGLES, grid.count, gl.UNSIGNED_INT, 0)
	}

	function drawCar(state, center, rotation, cut) {
		const { program, uniforms } = carProgram
		gl.useProgram(program)
		gl.bindVertexArray(car.vertexArray)
		gl.uniformMatrix4fv(uniforms.uProjection, false, projection)
		gl.uniformMatrix3fv(uniforms.uRotation, false, rotation)
		gl.uniform3fv(uniforms.uOffset, center)
		gl.uniform1f(uniforms.uScale, state.scale)
		gl.uniform3fv(uniforms["uWheels[0]"], wheelCenters)
		gl.uniform2fv(uniforms.uSpin, state.model.spin)
		gl.uniform1f(uniforms.uSweep, state.sweep)
		gl.uniform2fv(uniforms.uCut, cut)
		gl.drawElements(gl.TRIANGLES, car.count, gl.UNSIGNED_SHORT, 0)
	}

	function drawSmoke({ clouds, ground, pose: { x, y, scale }, time, isDark }) {
		const { program, uniforms } = smoke
		gl.useProgram(program)
		gl.bindVertexArray(quad.vertexArray)
		gl.enable(gl.BLEND)
		// the body hides the smoke behind it, the clouds don't hide each other
		gl.depthMask(false)
		gl.uniformMatrix4fv(uniforms.uProjection, false, projection)
		gl.uniformMatrix3fv(uniforms.uGround, false, ground)
		gl.uniform3fv(uniforms.uOffset, [x, y, -DISTANCE])
		gl.uniform1f(uniforms.uScale, scale)
		gl.uniform1f(uniforms.uTime, time)
		gl.uniform4fv(uniforms["uClouds[0]"], clouds.flatMap(({ place, size }) => [...place, size]))
		gl.uniform1fv(uniforms["uStrengths[0]"], clouds.map(({ strength }) => strength))
		gl.uniform3fv(uniforms.uColor, isDark ? SMOKE.dark : SMOKE.light)
		gl.drawElementsInstanced(gl.TRIANGLES, quad.count, gl.UNSIGNED_INT, 0, CLOUDS)
		gl.depthMask(true)
		gl.disable(gl.BLEND)
	}

	function destroy() {
		for (const { program } of programs) gl.deleteProgram(program)
		gl.deleteProgram(carProgram?.program ?? carProgram?.linking.program ?? null)
		for (const shader of carProgram?.linking?.shaders ?? []) gl.deleteShader(shader)
		deleteCar()
		for (const mesh of [grid, quad]) deleteMesh(mesh)
		gl.deleteTexture(texture)
		gl.deleteTexture(landTexture)
	}

	function deleteMesh(mesh) {
		if (!mesh) return
		gl.deleteVertexArray(mesh.vertexArray)
		for (const buffer of mesh.buffers) gl.deleteBuffer(buffer)
	}

	return { resize, setPicture, setLand, setCar, hasCar, draw, clear, destroy }
}

// attributes: the names of the inputs of the vertex shader, in the order of their locations
function createProgram(gl, vertex, fragment, attributes = ["uv"]) {
	return finishProgram(gl, linkProgram(gl, vertex, fragment, attributes))
}

// Starts to build a program, without waiting for it: asking whether it worked waits until it is done.
function linkProgram(gl, vertex, fragment, attributes) {
	const program = gl.createProgram()
	const shaders = [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]].map(([type, source]) => {
		const shader = gl.createShader(type)
		gl.shaderSource(shader, source)
		gl.compileShader(shader)
		gl.attachShader(program, shader)
		return shader
	})
	attributes.forEach((name, location) => gl.bindAttribLocation(program, location, name))
	gl.linkProgram(program)
	return { program, shaders }
}

// Throws with the message of the browser when the program doesn't work, and deletes it then.
function finishProgram(gl, { program, shaders }) {
	const error = shaders.map(shader => !gl.getShaderParameter(shader, gl.COMPILE_STATUS) && gl.getShaderInfoLog(shader)).find(Boolean)
	// the program keeps its shaders until the program itself is deleted
	for (const shader of shaders) gl.deleteShader(shader)
	const message = error || (!gl.getProgramParameter(program, gl.LINK_STATUS) && gl.getProgramInfoLog(program))
	if (message) {
		gl.deleteProgram(program)
		throw new Error(message)
	}
	const uniforms = {}
	for (let index = 0; index < gl.getProgramParameter(program, gl.ACTIVE_UNIFORMS); index++) {
		const { name } = gl.getActiveUniform(program, index)
		uniforms[name] = gl.getUniformLocation(program, name)
	}
	return { program, uniforms }
}

// a flat grid of points from 0 to 1, the vertex shader folds it into a form
function createGrid(gl, columns, rows) {
	const points = []
	const indexes = []
	for (let y = 0; y <= rows; y++) for (let x = 0; x <= columns; x++) points.push(x / columns, y / rows)
	for (let y = 0; y < rows; y++) for (let x = 0; x < columns; x++) {
		const above = y * (columns + 1) + x
		const below = above + columns + 1
		indexes.push(above, below, above + 1, above + 1, below, below + 1)
	}
	const vertexArray = gl.createVertexArray()
	const buffers = [gl.createBuffer(), gl.createBuffer()]
	gl.bindVertexArray(vertexArray)
	gl.bindBuffer(gl.ARRAY_BUFFER, buffers[0])
	gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(points), gl.STATIC_DRAW)
	gl.enableVertexAttribArray(0)
	gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0)
	gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, buffers[1])
	gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint32Array(indexes), gl.STATIC_DRAW)
	return { vertexArray, buffers, count: indexes.length }
}
