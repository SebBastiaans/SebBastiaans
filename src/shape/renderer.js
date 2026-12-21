import { CLOUDS } from "./burnout.js"
import { createRotation, DISTANCE, FOCAL } from "./camera.js"
import { forms, formsSource } from "./forms.js"
import { mix } from "./numbers.js"
import shapeVertex from "./shaders/shape.vertex.glsl?raw"
import shapeFragment from "./shaders/shape.fragment.glsl?raw"
import shadowVertex from "./shaders/shadow.vertex.glsl?raw"
import shadowFragment from "./shaders/shadow.fragment.glsl?raw"
import smokeVertex from "./shaders/smoke.vertex.glsl?raw"
import smokeFragment from "./shaders/smoke.fragment.glsl?raw"

const NEAR = .1
const FAR = 30

// the green of the page, from 0 to 1
const ACCENT = { light: [0x3a, 0x64, 0x5c].map(value => value / 255), dark: [0x4f, 0x82, 0x78].map(value => value / 255) }

// the smoke, lighter than the car and darker than the text on a dark page
const SMOKE = { light: [0xb2, 0xb6, 0xb3].map(value => value / 255), dark: [0xc6, 0xc8, 0xc2].map(value => value / 255) }

// Draws one state of the shape. Returns null without WebGL2, throws when a shader doesn't compile.
export function createRenderer(canvas, isNarrow) {
	const gl = canvas.getContext("webgl2", { alpha: true, antialias: true })
	if (!gl) return null

	const programs = []
	try {
		for (const [vertex, fragment] of [
			[shapeVertex.replace("#include forms", formsSource), shapeFragment], [shadowVertex, shadowFragment], [smokeVertex, smokeFragment]
		]) programs.push(createProgram(gl, vertex, fragment))
	} catch (error) {
		for (const { program } of programs) gl.deleteProgram(program)
		throw error
	}
	const [shape, shadow, smoke] = programs
	const grid = isNarrow ? createGrid(gl, 240, 130) : createGrid(gl, 320, 180)
	const quad = createGrid(gl, 1, 1)
	const texture = gl.createTexture()
	const landTexture = gl.createTexture()
	const bars = new Float32Array(16)
	const peaks = new Float32Array(16)
	let hasPicture = false
	let hasLand = false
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
			// the shadow stays flat on the ground
			if (state.look.shadow > .01) drawShadow(state, [x, y, z - DISTANCE], createRotation(lean, turn))
			drawShape(state, [x, y + state.lift * state.scale, z - DISTANCE], createRotation(lean, turn, state.pitch))
		}
		if (state.clouds) drawSmoke(state)
	}

	function drawShadow({ look, from, to, mix: amount, scale, isDark }, center, rotation) {
		const { program, uniforms } = shadow
		const width = mix(forms[from].width, forms[to].width, amount) * scale
		gl.useProgram(program)
		gl.bindVertexArray(quad.vertexArray)
		gl.enable(gl.BLEND)
		gl.depthMask(false)
		gl.uniformMatrix4fv(uniforms.uProjection, false, projection)
		gl.uniform3fv(uniforms.uCenter, center)
		gl.uniformMatrix3fv(uniforms.uRotation, false, rotation)
		gl.uniform1f(uniforms.uFloor, look.floor * scale)
		gl.uniform2f(uniforms.uSize, width * .62, Math.min(width * .4, 1.3 * scale))
		gl.uniform1f(uniforms.uStrength, look.shadow * (isDark ? 1.5 : 1))
		gl.drawElements(gl.TRIANGLES, quad.count, gl.UNSIGNED_INT, 0)
		gl.depthMask(true)
		gl.disable(gl.BLEND)
	}

	function drawShape(state, center, rotation) {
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
		gl.uniform1f(uniforms.uCyber, state.cyber)
		gl.uniform1f(uniforms.uGlitch, state.glitch)
		gl.uniform3fv(uniforms.uAccent, state.isDark ? ACCENT.dark : ACCENT.light)
		gl.drawElements(gl.TRIANGLES, grid.count, gl.UNSIGNED_INT, 0)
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
		for (const { vertexArray, buffers } of [grid, quad]) {
			gl.deleteVertexArray(vertexArray)
			for (const buffer of buffers) gl.deleteBuffer(buffer)
		}
		gl.deleteTexture(texture)
		gl.deleteTexture(landTexture)
	}

	return { resize, setPicture, setLand, draw, clear, destroy }
}

function createProgram(gl, vertex, fragment) {
	const program = gl.createProgram()
	const fail = message => {
		gl.deleteProgram(program)
		throw new Error(message)
	}
	for (const [type, source] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]]) {
		const shader = gl.createShader(type)
		gl.shaderSource(shader, source)
		gl.compileShader(shader)
		const error = !gl.getShaderParameter(shader, gl.COMPILE_STATUS) && gl.getShaderInfoLog(shader)
		gl.attachShader(program, shader)
		// the program keeps its shaders until the program itself is deleted
		gl.deleteShader(shader)
		if (error !== false) fail(error)
	}
	gl.bindAttribLocation(program, 0, "uv")
	gl.linkProgram(program)
	if (!gl.getProgramParameter(program, gl.LINK_STATUS)) fail(gl.getProgramInfoLog(program))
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
