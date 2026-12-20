import { branches } from "./branches.js"
import { getAmount, getBackWheels, getClouds, getMarkMoments, getReach, getStance, TYRE_WIDTH } from "./burnout.js"
import { createRotation, DISTANCE, HALF_HEIGHT, rotate, toScreen } from "./camera.js"
import { forms } from "./forms.js"
import { isInsideCircle, START_LONGITUDE, turnGlobe } from "./globe.js"
import landUrl from "../assets/land.png?url"
import { clamp } from "./numbers.js"
import { nextOpening, startOpening } from "./opening.js"
import { mixPassing, mixPoses } from "./path.js"
import { createPicture, snapToPixels } from "./picture.js"
import { createProjects } from "./projects.js"
import { MEASURED_FRAMES, nextQuality, startQuality } from "./quality.js"
import { createRenderer } from "./renderer.js"
import { approach, findPart, findProgress, findSegment, REST } from "./scroll.js"
import { getStop, mixStops, panel, stops } from "./stops.js"

const formIndexes = Object.fromEntries(forms.map(({ name }, index) => [name, index]))
const work = stops.findIndex(({ name }) => name === "work")
const cars = stops.findIndex(({ name }) => name === "cars")

// the cyberpunk look comes and goes in this many seconds, and the glitch at its start takes this long
const CYBER_SECONDS = .4
const GLITCH_SECONDS = .25

// the map of the land, loaded once. It resolves to null when it can't be loaded: the globe is a plain sphere then.
let land

function loadLand() {
	land ??= new Promise(resolve => {
		const image = new Image()
		image.onload = () => resolve(image)
		image.onerror = () => resolve(null)
		image.src = landUrl
	})
	return land
}

// only the first start may go to the target of the url, a restart never moves the page
let isFirstStart = true

// frames longer than this, in milliseconds, are no measure of the speed: the visitor was away or the page was busy
const LONGEST_FRAME = 100

// Connects the page to the renderer. Returns a function that stops the shape and cleans everything up.
// When the browser takes the graphics context away, the shape stops and leaves the page complete. When the context
// comes back, it starts again at the same progress and the same quality.
// getBands: loudness of the bass, mids and highs from 0 to 1, or null when no music plays.
export function startShape(canvas, options = {}) {
	// one for the whole visit: a restart keeps what the speed of the screen has taught
	const speed = { state: startQuality }
	// the longitude in front of the globe: a restart continues where the globe was
	const globe = { longitude: START_LONGITUDE }
	// the cyberpunk look: pressed is the button, value from 0 to 1 is how far the look is, glitch goes from 1 to 0 at the start
	const cyber = { isPressed: false, value: 0, glitch: 0 }
	let running = start(canvas, options, speed, globe, cyber)
	let savedProgress = null
	let savedPlace
	const listeners = new AbortController()
	const { signal } = listeners
	canvas.addEventListener("webglcontextlost", event => {
		// without this the context never comes back
		event.preventDefault()
		savedProgress = running?.getProgress() ?? savedProgress
		savedPlace = running?.stop() ?? savedPlace
		running = null
	}, { signal })
	canvas.addEventListener("webglcontextrestored", () => {
		if (running) return
		// when the visitor has scrolled meanwhile, the shape starts at the place the page is at now
		const hasScrolled = !savedPlace || hasScrolledSince(savedPlace)
		running = start(canvas, options, speed, globe, cyber, hasScrolled ? null : savedProgress, savedPlace)
	}, { signal })
	return () => {
		listeners.abort()
		running?.stop()
		running = null
	}
}

// Starts one run of the shape: one loop, one renderer, its own listeners.
// startProgress: the progress to continue from, or null to take the scroll position.
// startPlace: what stop() returned of an earlier run, to put the page back exactly.
function start(canvas, { getBands = () => null }, speed, globe, cyber, startProgress = null, startPlace) {
	const root = document.documentElement
	const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)")
	const darkScheme = matchMedia("(prefers-color-scheme: dark)")
	const narrowScreen = matchMedia("(width < 800px)")
	const canHover = matchMedia("(hover: hover)")
	const stopElements = stops.map(({ name }) => document.querySelector(`[data-stop="${name}"]`))
	// where a tracked form lies
	const formElements = stops.map(({ element }, index) => element ? document.querySelector(element) : stopElements[index])
	const branchButtons = [...document.querySelectorAll(".branch")]
	const media = [...document.querySelectorAll(".project-media")]
	const myWorld = document.querySelector(".my-world")
	// Cars stays in its place on the screen while the car does its burnout
	const pinned = document.querySelector(".pinned")
	const marks = document.querySelector(".tyre-marks")

	// visible first: a hidden canvas has no size
	canvas.hidden = false
	const renderer = tryToCreateRenderer(canvas, narrowScreen.matches)
	if (!renderer) {
		canvas.hidden = true
		return { stop: () => startPlace, getProgress: () => startProgress }
	}

	const passedTexts = stops.map(({ passing }) => passing && [...document.querySelectorAll(passing.text)])
	const showPicture = createPicture(renderer, media)

	let centers
	let halfWidth
	let frame = 0
	let lastFrame = 0
	// null: the next frame takes the scroll position directly, without playing the forms before it
	let progress = startProgress
	let frameTimes = []
	// the previous frame was drawn too, so the time between the two is the time of a frame
	let followsDrawnFrame = false
	let time = 0
	let wind = 0
	let presence = 0
	let hasMouse = false
	let bands = [0, 0, 0]
	const mouse = { x: 0, y: 0, smoothX: 0, smoothY: 0 }
	// where the mouse is on the screen in pixels, or null when it isn't there or is no mouse
	let pointer = null
	// the circle of the globe on the screen, only while the form is still completely the sphere
	let circle = null
	let cyberTarget = 0
	// how much every branch of the blob is pointed at, from 0 to 1
	let pointed = branchButtons.map(() => 0)

	// the projects of the Work section, as soon as the page has room for the shape
	let projects
	// between the blob and the image of a project, see opening.js
	let opening = startOpening
	// the image of the page is in charge of the opened project, and nothing is drawn
	let isLanded = false
	// how many pixels of scrolling Cars stays in its place
	let hold = 0
	// what the marks were drawn for
	let drawnMarks = ""
	// the car has left and the canvas is empty
	let isGone = false

	function measureStops() {
		centers = stopElements.map((element, index) => {
			const box = element.getBoundingClientRect()
			// Cars is longer than the screen, its stop is where the hold starts
			return box.top + scrollY + (index === cars ? innerHeight : box.height) / 2
		})
		hold = stopElements[cars].offsetHeight - pinned.offsetHeight
	}

	// When the layout moves Work, for example when a phone is turned, an open project comes along into the screen. The
	// address bar of a phone also changes the size of the screen, but it moves nothing in the page.
	function followLayout() {
		const before = centers?.[work]
		measureStops()
		if (projects?.getOpen() != null && Math.abs(centers[work] - before) > 1) showStage()
	}

	function showStage() {
		stopElements[work].scrollIntoView({ block: "center", behavior: "instant" })
	}

	// the circle of a sphere on the screen, in pixels. In perspective it is a bit wider than the ball itself.
	function toCircle({ x, y, scale }) {
		const radius = scale * DISTANCE / Math.sqrt(DISTANCE ** 2 - scale ** 2)
		return {
			x: (x / halfWidth + 1) / 2 * canvas.clientWidth,
			y: (1 - y / HALF_HEIGHT) / 2 * canvas.clientHeight,
			radius: radius / HALF_HEIGHT * canvas.clientHeight / 2
		}
	}

	// the button is just below the globe of the intro, which the page has at the top
	function placeButton() {
		const { x, y, radius } = toCircle(getPose(0))
		myWorld.style.setProperty("--globe-x", `${x}px`)
		myWorld.style.setProperty("--globe-bottom", `${y + radius}px`)
	}

	function resize() {
		renderer.resize(Math.min(devicePixelRatio, narrowScreen.matches ? 1.75 : 2) * speed.state.quality)
		halfWidth = HALF_HEIGHT * canvas.clientWidth / canvas.clientHeight
		followLayout()
		placeButton()
		requestDraw()
	}

	// from a box on the screen in pixels to a place and size in the units of the forms
	function toPose({ left, top, width, height }, form) {
		return {
			x: ((left + width / 2) / canvas.clientWidth * 2 - 1) * halfWidth,
			y: (1 - (top + height / 2) / canvas.clientHeight * 2) * HALF_HEIGHT,
			scale: width / canvas.clientWidth * 2 * halfWidth / forms[formIndexes[form]].width,
			// only the panel has a height of its own
			panelHeight: forms[formIndexes.panel].width * height / width
		}
	}

	// where the form of a stop is and how big, in the units of the forms
	function getPose(index) {
		const stop = getStop(index, narrowScreen.matches)
		if (stop.isTracked) return toPose(snapToPixels(formElements[index].getBoundingClientRect()), stop.form)
		return {
			x: stop.at[0] * halfWidth,
			y: stop.at[1] * HALF_HEIGHT,
			scale: Math.min(stop.size, stop.fit * 2 * halfWidth / forms[formIndexes[stop.form]].width)
		}
	}

	function getPath(from, to, whole) {
		// to Contact the car goes its own way, see getCar()
		if (from === cars) return { amount: 0, ...getPose(cars) }
		const start = getPose(from)
		const end = getPose(to)
		const { movesFirst, passing, form } = getStop(from, narrowScreen.matches)
		if (!passing) return mixPoses(movesFirst, start, end, whole)
		const textRight = Math.max(...passedTexts[from].map(text => text.getBoundingClientRect().right))
		const getWidth = name => forms[formIndexes[name]].width
		return mixPassing(
			passing, { ...start, formWidth: getWidth(form) }, { ...end, formWidth: getWidth(stops[to].form) }, whole, textRight,
			{
				width: canvas.clientWidth, height: canvas.clientHeight, visibleHeight: innerHeight,
				halfWidth, halfHeight: HALF_HEIGHT, isNarrow: narrowScreen.matches
			}
		)
	}

	function updateMotion(delta, isStill) {
		const oldX = mouse.smoothX
		if (!isStill) {
			// 2.5 times as fast while the cyberpunk look is on
			globe.longitude = turnGlobe(globe.longitude, delta, 1 + 1.5 * cyber.value)
			time += delta
			mouse.smoothX = approach(mouse.smoothX, mouse.x, delta, 5)
			mouse.smoothY = approach(mouse.smoothY, mouse.y, delta, 5)
			presence = approach(presence, hasMouse ? 1 : 0, delta, 5)
		}
		const speed = delta ? clamp((mouse.smoothX - oldX) / delta * .5, -1, 1) : 0
		wind = approach(wind, speed, delta, 3)

		if (isStill) {
			bands = [.2, .15, 0]
		} else {
			const loudness = getBands() ?? [.14 + .08 * Math.sin(time * .8), .12 + .06 * Math.sin(time * 1.1), 0]
			// up with the beat, down more slowly
			bands = bands.map((value, index) => approach(value, loudness[index], delta, loudness[index] > value ? 28 : 7))
		}
	}

	// The cyberpunk look is on while the mouse is inside the circle of the globe or the button is pressed, and only while
	// the form is still completely the sphere: from the intro up to the rest zone after About.
	function updateCyber(delta, isStill, state) {
		circle = state && progress <= 1 + REST ? toCircle({ x: state.offset[0], y: state.offset[1], scale: state.scale }) : null
		const isOn = circle && (cyber.isPressed || (pointer && isInsideCircle(pointer, circle)))
		const target = isOn ? 1 : 0
		// the glitch starts when the look starts, and never again while it stays on
		if (target > cyberTarget && !isStill) cyber.glitch = 1
		cyberTarget = target
		cyber.glitch = isStill ? 0 : Math.max(0, cyber.glitch - delta / GLITCH_SECONDS)
		const reach = delta / CYBER_SECONDS
		cyber.value = isStill ? target : cyber.value + clamp(target - cyber.value, -reach, reach)
	}

	// The branch of a button with the mouse or the focus on it, only while the blob is in its place. A finger leaves its
	// hover behind after a tap, so that doesn't count.
	function updatePointed(delta, isStill) {
		const isAtWork = Math.abs(progress - work) <= REST
		const selector = canHover.matches ? ":hover, :focus-visible" : ":focus-visible"
		pointed = pointed.map((value, index) => {
			// the button of an opened project is hidden, and its branch stays pointed at
			const target = isAtWork && (projects.getOpen() === index || branchButtons[index].matches(selector)) ? 1 : 0
			return isStill ? target : approach(value, target, delta, 8)
		})
	}

	// Moves the opening one frame on. Returns whether the shape takes over from the image of the page in this frame. It
	// lies still on that image for one frame before the page takes over and one after it takes over itself.
	function updateOpening(delta, isStill) {
		// a button can be pressed while the shape is still on its way to Work
		const isAtWork = opening.amount > 0 || Math.abs(progress - work) <= REST
		const next = nextOpening(opening, isAtWork ? projects.getOpen() : null, delta, isStill)
		const wasLanded = isLanded
		// a project that just closed isn't in its place anymore, also when no time has passed since the last frame
		isLanded = next.amount === 1 && next.index === projects.getOpen() && (isStill || opening.amount === 1)
		const isTakingOver = wasLanded && !isLanded && !isStill
		if (isTakingOver) return true
		if (opening.amount > 0 && next.amount === 0) projects.rewind()
		opening = next
		// also when it was landed already: a project can close and open again between two frames
		if (isLanded) projects.play()
		return false
	}

	// what the shape is between: two stops, or the blob and the image of a project
	function getChange() {
		const { index, amount: part } = opening
		if (index !== null) {
			const image = toPose(snapToPixels(media[index].getBoundingClientRect()), panel.form)
			const { x, y } = branches[index]
			return {
				start: getStop(work, narrowScreen.matches), end: panel, first: [x, y, 0], panelHeight: image.panelHeight,
				...mixPoses(false, getPose(work), image, findPart(part, [0, 1])),
				// the points have a pace of their own, see getArrived() in the vertex shader
				amount: part
			}
		}
		const { from, to, mix: whole } = findSegment(progress, stops.length)
		return {
			start: getStop(from, narrowScreen.matches), end: getStop(to, narrowScreen.matches), first: [0, 0, 0], panelHeight: 0,
			...getPath(from, to, whole)
		}
	}

	// how far the burnout is, from 0 to 1
	function getBurnoutAmount() {
		return getAmount(progress - cars, centers[cars + 1] - centers[cars], hold)
	}

	// What the burnout does with the shape. At 0 that is nothing.
	function getCar(burnout) {
		const pose = getPose(cars)
		const reach = getReach(pose, halfWidth)
		const { x, z, extraTurn, pitch, lift, isAway } = getStance(burnout, reach, time)
		const ground = createRotation(getStop(cars).turn[0], 0)
		const isBusy = findPart(burnout, [0, .1])
		// The smoothed progress is a bit behind a fast visitor. When Cars has left its place meanwhile, the car goes with
		// it, so it stays on its marks.
		const { top } = pinned.getBoundingClientRect()
		const belongsToPage = top < 0 ? findPart(progress, [cars - REST, cars]) : isBusy
		return {
			pose, ground, pitch, lift, isAway, extraTurn,
			move: rotate(ground, [x, 0, z]).map(value => value * pose.scale),
			shift: top * belongsToPage,
			// the marks don't follow the mouse, so the car can't either
			follow: 1 - isBusy,
			clouds: burnout > 0 ? getClouds(burnout, time, reach) : null
		}
	}

	// The marks on the ground, from where the back wheels started to where they are now. They are in the section that
	// stays in its place, so their pixels are the ones of the screen during the hold.
	function drawMarks(burnout) {
		const { clientWidth: width, clientHeight: height } = canvas
		const key = [burnout, width, height].join()
		if (key === drawnMarks) return
		drawnMarks = key
		const { x, y, scale } = getPose(cars)
		const reach = getReach({ x, scale }, halfWidth)
		const [lean] = getStop(cars).turn
		const ground = createRotation(lean, 0)
		// A tyre touches the ground in a round spot, which the camera sees much wider than high. So the path is drawn with a
		// round pen on a narrow drawing, and then stretched.
		const flatness = Math.sin(lean)
		const project = place => {
			const [placeX, placeY, placeZ] = rotate(ground, place).map(value => value * scale)
			return toScreen([x + placeX, y + placeY, placeZ], { width, height })
		}
		const wheels = getMarkMoments(burnout).map(moment => getBackWheels(moment, reach))
		marks.style.opacity = findPart(burnout, [0, .1])
		;[...marks.children].forEach((path, side) => {
			if (!wheels.length) return path.removeAttribute("d")
			const points = wheels.map(places => project(places[side]))
			path.setAttribute("d", `M${points.map(point => `${(point.x * flatness).toFixed(2)} ${point.y.toFixed(1)}`).join("L")}`)
			path.setAttribute("transform", `scale(${1 / flatness} 1)`)
			// as wide as the tyre is at that distance
			const [wheelX, floor, wheelZ] = wheels.at(-1)[side]
			const [far, near] = [-.5, .5].map(part => project([wheelX, floor, wheelZ + part * TYRE_WIDTH]))
			path.style.strokeWidth = `${near.y - far.y}px`
		})
	}

	function createState(burnout) {
		const { start, end, first, panelHeight, amount, x, y, scale } = getChange()
		const theme = root.dataset.theme ?? (darkScheme.matches ? "dark" : "light")
		const look = mixStops(start, end, amount, theme)
		const { move, extraTurn, follow: carFollow, ...car } = getCar(burnout)
		const follow = look.follow * carFollow
		return {
			look,
			from: formIndexes[start.form],
			to: formIndexes[end.form],
			mix: amount,
			first,
			...car,
			offset: [x + move[0], y + move[1], move[2]],
			scale,
			rotation: [
				look.turn[0] - mouse.smoothY * .07 * follow,
				look.turn[1] + extraTurn + mouse.smoothX * .12 * follow
			],
			time,
			longitude: globe.longitude,
			bands,
			mouse: [(mouse.smoothX * halfWidth - x) / scale, (mouse.smoothY * HALF_HEIGHT - y) / scale],
			presence,
			wind,
			sweep: Math.sin(time * .35 + .6) * .9 + mouse.smoothX * .3,
			branches: pointed,
			panelHeight,
			isDark: theme === "dark"
		}
	}

	function draw(now) {
		frame = 0
		const elapsed = now - lastFrame
		const delta = Math.min(elapsed / 1000, .05)
		lastFrame = now
		const isStill = reducedMotion.matches
		const scrolled = getScrolled()
		// the visitor goes on to another section
		if (Math.abs(scrolled - work) > REST) projects.close()
		const target = isStill ? Math.round(scrolled) : scrolled
		// the shape waits at Work until the project is closed, also when the page is already somewhere else
		const goal = opening.amount > 0 ? clamp(target, work - REST, work + REST) : target
		progress = progress === null || isStill ? target : approach(progress, goal, delta, 7)
		const isTakingOver = updateOpening(delta, isStill)
		updateMotion(delta, isStill)
		updatePointed(delta, isStill)
		const isResting = Math.abs(progress - target) < .004
		if (isResting && Math.abs(progress - work) <= REST) projects.loadImages()
		const burnout = getBurnoutAmount()
		const wasGone = isGone
		isGone = burnout === 1
		if (isGone && !wasGone) renderer.clear()
		drawMarks(burnout)
		const state = isLanded || isGone ? null : createState(burnout)
		updateCyber(delta, isStill, state)
		if (state) {
			// before the drawing: a new resolution clears the canvas
			if (followsDrawnFrame && elapsed <= LONGEST_FRAME) measure(elapsed)
			showPicture(opening.index, isTakingOver)
			renderer.draw({ ...state, cyber: cyber.value, glitch: cyber.glitch })
		}
		followsDrawnFrame = Boolean(state) && !isStill
		// after the drawing: the shape and the image of the page change places in the same frame
		root.toggleAttribute("data-landed", isLanded)
		root.toggleAttribute("data-opening", !isLanded && projects.getOpen() !== null)
		// the shape is still busy with another project or on its way to Work
		root.toggleAttribute("data-waiting", projects.getOpen() !== null && opening.index !== projects.getOpen())
		canvas.dataset.open = opening.amount
		canvas.dataset.progress = progress
		canvas.dataset.longitude = globe.longitude
		canvas.dataset.cyber = cyber.value
		canvas.dataset.resting = isResting
		canvas.dataset.burnout = burnout
		// landed or gone, and at rest, there is nothing to do until the next scroll, but the look still has to fade out
		if (!isStill && !(!state && isResting && cyber.value === cyberTarget)) requestDraw()
	}

	// a slow screen gets fewer pixels
	function measure(elapsed) {
		frameTimes.push(elapsed)
		if (frameTimes.length < MEASURED_FRAMES) return
		const next = nextQuality(speed.state, frameTimes)
		frameTimes = []
		const hasChanged = next.quality !== speed.state.quality
		speed.state = next
		if (hasChanged) resize()
	}

	function toggleCyber() {
		cyber.isPressed = !cyber.isPressed
		myWorld.ariaPressed = cyber.isPressed
		requestDraw()
	}

	// where the page is, the shape follows a bit later
	function getScrolled() {
		return findProgress(scrollY + innerHeight / 2, centers)
	}

	function handleProjectChange() {
		// a button can be pressed while Work is still on its way into the screen
		if (projects.getOpen() !== null && Math.abs(getScrolled() - work) > REST) showStage()
		requestDraw()
	}

	function requestDraw() {
		frame ||= requestAnimationFrame(draw)
	}

	const listeners = new AbortController()
	const { signal } = listeners
	const bodySize = new ResizeObserver(() => {
		followLayout()
		requestDraw()
	})

	resize()
	// the first frame doesn't wait for the map
	let isStopped = false
	loadLand().then(map => {
		if (!map || isStopped) return
		renderer.setLand(map)
		requestDraw()
	})
	showShape(root, startPlace, () => projects = createProjects({ signal, onChange: handleProjectChange }))
	measureStops()
	placeButton()
	myWorld.ariaPressed = cyber.isPressed
	myWorld.hidden = false
	addEventListener("resize", resize, { signal })
	addEventListener("scroll", requestDraw, { signal, passive: true })
	addEventListener("pointermove", event => {
		hasMouse = true
		mouse.x = event.clientX / canvas.clientWidth * 2 - 1
		mouse.y = 1 - event.clientY / canvas.clientHeight * 2
		pointer = event.pointerType === "mouse" ? { x: event.clientX, y: event.clientY } : null
		// with reduced motion nothing draws by itself
		requestDraw()
	}, { signal, passive: true })
	root.addEventListener("mouseleave", () => {
		pointer = null
		requestDraw()
	}, { signal })
	// the button, and a tap on the globe itself. A link or button over the globe does only its own job.
	myWorld.addEventListener("click", () => toggleCyber(), { signal })
	// the click itself may not say what was used (Safari), so it is the pointerdown before it
	let lastPointerType = ""
	document.addEventListener("pointerdown", event => lastPointerType = event.pointerType, { signal, capture: true })
	document.addEventListener("click", event => {
		if (lastPointerType === "mouse" || !(event.target instanceof Element) || event.target.closest("a, button")) return
		if (circle && isInsideCircle({ x: event.clientX, y: event.clientY }, circle)) toggleCyber()
	}, { signal })
	// the branch of a button follows the focus
	document.addEventListener("focusin", requestDraw, { signal })
	document.addEventListener("focusout", requestDraw, { signal })
	document.addEventListener("themechange", requestDraw, { signal })
	darkScheme.addEventListener("change", requestDraw, { signal })
	reducedMotion.addEventListener("change", requestDraw, { signal })
	bodySize.observe(document.body)

	function stop() {
		isStopped = true
		cancelAnimationFrame(frame)
		listeners.abort()
		bodySize.disconnect()
		renderer.destroy()
		canvas.hidden = true
		delete canvas.dataset.progress
		delete canvas.dataset.resting
		delete canvas.dataset.longitude
		delete canvas.dataset.cyber
		delete canvas.dataset.open
		delete canvas.dataset.burnout
		for (const path of marks.children) path.removeAttribute("d")
		delete root.dataset.landed
		delete root.dataset.opening
		delete root.dataset.waiting
		myWorld.hidden = true
		return keepPlace(() => {
			delete root.dataset.shape
			projects.reset()
		})
	}

	return { stop, getProgress: () => progress }
}

function tryToCreateRenderer(canvas, isNarrow) {
	try {
		return createRenderer(canvas, isNarrow)
	} catch (error) {
		// the page is complete without the shape
		console.error(error)
		return null
	}
}

// Makes room for the shape between the sections.
// onShow: the rest of the change of the layout, before the page is put back in its place
function showShape(root, place, onShow) {
	const target = isFirstStart && document.getElementById(location.hash.slice(1))
	// after a reload the browser goes back to where the visitor was, not to the target
	const isReload = performance.getEntriesByType("navigation")[0]?.type !== "navigate"
	const goesToTarget = target && !isReload && !hasLeft(target)
	isFirstStart = false
	keepPlace(() => {
		root.dataset.shape = "running"
		onShow()
	}, place)
	if (goesToTarget) target.scrollIntoView({ behavior: "instant" })
}

// Did the visitor scroll away from the target of the url?
function hasLeft(target) {
	// at the top: some browsers only go to the target after this script
	if (scrollY === 0 && !document.querySelector(":target")) return false
	const end = document.documentElement.scrollHeight - innerHeight
	return Math.abs(scrollY - Math.min(scrollY + target.getBoundingClientRect().top, end)) >= 2
}

// Runs a change of the layout, while the text the visitor is looking at stays in its place.
// Returns where the page was before and after. Given back as `earlier` when the layout changes back: when the visitor
// hasn't scrolled in the meantime, the page goes back exactly to where it was, also at the top and at the bottom.
function keepPlace(change, earlier) {
	const isUnmoved = earlier && !hasScrolledSince(earlier)
	const before = scrollY
	const { section, text, top } = findPlace()
	change()
	if (isUnmoved) scrollTo({ top: earlier.before, behavior: "instant" })
	else if (text && before !== 0) scrollBy({ top: getDistance(section, text, top), behavior: "instant" })
	return { before: isUnmoved ? earlier.before : before, after: scrollY }
}

// How far to scroll until this text of a section is at `top` on the screen. A part that stays in its place during the
// scrolling doesn't tell that itself, its section does.
function getDistance(section, text, top) {
	const held = section.querySelector(".pinned") ?? section
	const box = section.getBoundingClientRect()
	const heldBox = held.getBoundingClientRect()
	const heldTop = top - (text.getBoundingClientRect().top - heldBox.top)
	// above the screen it is past its hold
	return box.top - heldTop + (heldTop < 0 ? box.height - heldBox.height : 0)
}

// the page settles a pixel or so after a change of the layout, which is no scrolling by the visitor
function hasScrolledSince(place) {
	return Math.abs(scrollY - place.after) > 3
}

function findPlace() {
	const sections = [...document.querySelectorAll("section")]
	const section = sections.findLast(item => item.getBoundingClientRect().top <= innerHeight / 2)
	// the first text and not the section itself, which gets space above its text
	const text = (section?.querySelector(".pinned") ?? section)?.firstElementChild
	return { section, text, top: text?.getBoundingClientRect().top }
}
