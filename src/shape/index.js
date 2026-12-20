import { branches } from "./branches.js"
import { getAmount, getCar } from "./burnout.js"
import { DISTANCE, HALF_HEIGHT } from "./camera.js"
import { findFallAmount, findHitPart, getFall, TO_WATER, TO_LINE } from "./fall.js"
import { forms } from "./forms.js"
import { isInsideCircle, START_LONGITUDE, turnGlobe } from "./globe.js"
import landUrl from "../assets/land.png?url"
import { clamp } from "./numbers.js"
import { nextOpening, startOpening } from "./opening.js"
import { createMarks } from "./marks.js"
import { mixFall, mixPassing, mixPoses } from "./path.js"
import { createPicture, snapToPixels } from "./picture.js"
import { hasScrolledSince, keepPlace, showShape } from "./place.js"
import { createProjects } from "./projects.js"
import { MEASURED_FRAMES, nextQuality, startQuality } from "./quality.js"
import { createRenderer } from "./renderer.js"
import { approach, findPart, findProgress, findSegment, REST } from "./scroll.js"
import { getStop, mixStops, panel, stops } from "./stops.js"

const formIndexes = Object.fromEntries(forms.map(({ name }, index) => [name, index]))
const work = stops.findIndex(({ name }) => name === "work")
const cars = stops.findIndex(({ name }) => name === "cars")
// the stop that falls like water to the next one
const falls = stops.findIndex(({ falling }) => falling)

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

// the space between the globe and the "My world" button, in pixels
const BUTTON_GAP = 12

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
	const lowScreen = matchMedia("(height <= 360px)")
	const canHover = matchMedia("(hover: hover)")
	const stopElements = stops.map(({ name }) => document.querySelector(`[data-stop="${name}"]`))
	// where a tracked form lies
	const formElements = stops.map(({ element }, index) => element ? document.querySelector(element) : stopElements[index])
	const branchButtons = [...document.querySelectorAll(".branch")]
	const media = [...document.querySelectorAll(".project-media")]
	const myWorld = document.querySelector(".my-world")
	const introTexts = [...document.querySelectorAll("#intro :is(h1, p)")]
	// Cars stays in its place on the screen while the car does its burnout
	const pinned = document.querySelector(".pinned")
	const tyreMarks = document.querySelector(".tyre-marks")
	const marks = createMarks(tyreMarks)

	// visible first: a hidden canvas has no size
	canvas.hidden = false
	const renderer = tryToCreateRenderer(canvas, narrowScreen.matches)
	if (!renderer) {
		canvas.hidden = true
		return { stop: () => startPlace, getProgress: () => startProgress }
	}

	const passedTexts = stops.map(({ passing, falling }) => {
		const { text } = passing ?? falling ?? {}
		return text && [...document.querySelectorAll(text)]
	})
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
	// where Cars starts to stay in its place, for how many pixels of scrolling, and the part of that the page has scrolled
	let holdStart = 0
	let hold = 0
	let heldPart = 0
	// the size of the canvas in the page that it was drawn for
	let drawnSize = {}
	// the car has left and the canvas is empty
	let isGone = false

	function measureStops() {
		centers = stopElements.map((element, index) => {
			const box = element.getBoundingClientRect()
			// Cars is longer than the screen, its stop is where the hold starts
			return box.top + scrollY + (index === cars ? innerHeight : box.height) / 2
		})
		measureHold()
	}

	function measureHold() {
		// text that is higher than the screen has to scroll
		stopElements[cars].toggleAttribute("data-tall", pinned.offsetHeight > tyreMarks.getBoundingClientRect().height + 1)
		holdStart = stopElements[cars].getBoundingClientRect().top + scrollY
		hold = stopElements[cars].offsetHeight - pinned.offsetHeight
	}

	// When the layout moves Work, for example when a phone is turned, an open project comes along into the screen. The car
	// keeps its moment of the burnout. The address bar of a phone also changes the size of the screen, but it moves nothing
	// in the page.
	function followLayout() {
		const before = { center: centers?.[work], holdStart, hold }
		measureStops()
		if (projects?.getOpen() != null && Math.abs(centers[work] - before.center) > 1) showStage()
		const hasMoved = Math.abs(holdStart - before.holdStart) > 1 || Math.abs(hold - before.hold) > 1
		if (!hasMoved || !hold || heldPart <= 0 || heldPart >= 1) return
		scrollTo({ top: holdStart + heldPart * hold, behavior: "instant" })
		progress = null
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

	// The button is just outside the globe of the intro, at its bottom right, in pixels of the screen: it doesn't scroll
	// with the page, the globe doesn't either. On a narrow screen, where the globe is almost as wide as the screen, its
	// right side lines up with the page padding.
	function placeButton() {
		const { x, y, radius } = toCircle(getPose(0))
		const { offsetWidth: width, offsetHeight: height } = myWorld
		const padding = parseFloat(getComputedStyle(stopElements[0]).paddingRight)
		let left = narrowScreen.matches ? canvas.clientWidth - padding - width : x + radius * Math.SQRT1_2 + BUTTON_GAP
		// the top left corner is the nearest point of the button to the globe: just far enough from the circle
		const across = Math.max(left - x, 0)
		// and never below the screen: a fixed button there can't be reached
		let top = Math.min(y + Math.sqrt(Math.max((radius + BUTTON_GAP) ** 2 - across ** 2, 0)), innerHeight - height - BUTTON_GAP)
		// In a low or narrow window the name and the text of the intro can lie there: then it goes to the right of them,
		// and when there is no room, above them. Text is never covered, and the globe is the lesser evil.
		for (const text of introTexts) {
			// where it is at the top of the page, where the button is meant to be seen
			const box = text.getBoundingClientRect()
			const [boxTop, boxBottom] = [box.top + scrollY, box.bottom + scrollY]
			const isOver = () => top < boxBottom && top + height > boxTop && left < box.right && left + width > box.left
			if (isOver()) left = Math.min(box.right + BUTTON_GAP, canvas.clientWidth - width - BUTTON_GAP / 2)
			if (isOver()) top = boxTop - height - BUTTON_GAP
		}
		myWorld.style.setProperty("--my-world-left", `${left}px`)
		myWorld.style.setProperty("--my-world-top", `${top}px`)
	}

	function resize() {
		drawnSize = { width: canvas.clientWidth, height: canvas.clientHeight }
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
		const stop = getStop(index, narrowScreen.matches, lowScreen.matches)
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
		const getWidth = name => forms[formIndexes[name]].width
		return mixPassing(
			passing, { ...start, formWidth: getWidth(form) }, { ...end, formWidth: getWidth(stops[to].form) }, whole,
			getTextRight(from), getScreen()
		)
	}

	// the right side of the text that the shape passes on its way from this stop, in pixels
	function getTextRight(from) {
		return Math.max(...passedTexts[from].map(text => text.getBoundingClientRect().right))
	}

	function getScreen() {
		return {
			width: canvas.clientWidth, height: canvas.clientHeight, visibleHeight: innerHeight,
			halfWidth, halfHeight: HALF_HEIGHT, isNarrow: narrowScreen.matches
		}
	}

	// How far the water is on its way, from 0 to 1, see fall.js. It leaves after the rest at Work and is the line just in
	// time for Tech stack, so the splash has the room of the lower part of the screen.
	function getFallAmount() {
		const part = clamp((progress - falls - REST) / (1 - REST), 0, 1)
		return findFallAmount(part, findHitPart(centers[falls + 1] - centers[falls], innerHeight))
	}

	// the shape falls like water from one form into the next one: from the blob into the water, from the water into the line
	function getWater(start, end) {
		const amount = getFallAmount()
		const fall = getFall(amount)
		const isBecomingWater = amount < TO_WATER[1]
		return {
			...mixFall(
				start.falling, amount, { ...getPose(falls), formWidth: forms[formIndexes[start.form]].width }, getPose(falls + 1),
				forms[formIndexes.water], getTextRight(falls), getScreen()
			),
			// wet and in the color of the line when it hits, and turned like the line while it splashes, so the rim and the
			// rings can be seen
			amount: findPart(amount, [0, .5]),
			turned: findPart(amount, [.5, .75]),
			forms: isBecomingWater ? [start.form, "water", findPart(amount, TO_WATER)] : ["water", end.form, findPart(amount, TO_LINE)],
			fall: [fall.stretch, fall.spread, fall.thin],
			splash: [fall.rim, fall.rings]
		}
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
		const start = getStop(from, narrowScreen.matches)
		const end = getStop(to, narrowScreen.matches)
		const change = from === falls ? getWater(start, end) : getPath(from, to, whole)
		return { start, end, first: [0, 0, 0], panelHeight: 0, ...change }
	}

	// How far the burnout is, from 0 to 1. When Cars can't stay in its place, the car does it while the section scrolls away.
	function getBurnoutAmount() {
		const length = hold || (reducedMotion.matches ? 0 : innerHeight / 2)
		return getAmount(progress - cars, centers[cars + 1] - centers[cars], length)
	}

	// The smoothed progress is a bit behind a fast visitor. When Cars has already left its place at the top, the picture goes
	// with it, so the car stays on its marks. In pixels.
	function getShift(top) {
		return Math.min(0, top) * findPart(progress, [cars - REST, cars])
	}

	function createState(car, shift) {
		const {
			start, end, first, panelHeight, amount, turned, x, y, scale, forms: [from, to, mix] = [start.form, end.form, amount],
			fall = [0, 0, 0], splash = [0, 0]
		} = getChange()
		const theme = root.dataset.theme ?? (darkScheme.matches ? "dark" : "light")
		const look = mixStops(start, end, amount, theme, turned)
		const { move, extraTurn } = car
		const follow = look.follow * car.follow
		return {
			look,
			from: formIndexes[from],
			to: formIndexes[to],
			mix,
			first,
			...car,
			shift,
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
			fall,
			splash,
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
		const { top } = pinned.getBoundingClientRect()
		heldPart = hold ? (scrollY - holdStart) / hold : 0
		const car = getCar(burnout, getPose(cars), halfWidth, time)
		marks.draw(burnout, car, drawnSize)
		marks.hold(top >= 0 && burnout > 0 && !isGone)
		const state = isLanded || isGone ? null : createState(car, getShift(top))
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
		// the button leaves with the globe, as soon as the globe leaves the rest zone of the intro
		myWorld.toggleAttribute("data-away", progress > REST)
		canvas.dataset.open = opening.amount
		canvas.dataset.progress = progress
		canvas.dataset.longitude = globe.longitude
		canvas.dataset.cyber = cyber.value
		canvas.dataset.resting = isResting
		canvas.dataset.burnout = burnout
		canvas.dataset.fall = getFallAmount()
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
	const sizes = new ResizeObserver(() => {
		// the box of the canvas can change after the resize of the screen
		if (canvas.clientWidth !== drawnSize.width || canvas.clientHeight !== drawnSize.height) return resize()
		followLayout()
		placeButton()
		requestDraw()
	})

	// shown before the first resize: a hidden button has no width to place
	myWorld.hidden = false
	resize()
	// the first frame doesn't wait for the map
	let isStopped = false
	loadLand().then(map => {
		if (!map || isStopped) return
		renderer.setLand(map)
		requestDraw()
	})
	showShape(root, startPlace, () => {
		projects = createProjects({ signal, onChange: handleProjectChange })
		measureHold()
	})
	measureStops()
	placeButton()
	myWorld.ariaPressed = cyber.isPressed
	// the font changes the width of the button
	document.fonts.ready.then(() => isStopped || placeButton())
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
	sizes.observe(document.body)
	sizes.observe(canvas)

	function stop() {
		isStopped = true
		cancelAnimationFrame(frame)
		listeners.abort()
		sizes.disconnect()
		renderer.destroy()
		canvas.hidden = true
		delete canvas.dataset.progress
		delete canvas.dataset.resting
		delete canvas.dataset.longitude
		delete canvas.dataset.cyber
		delete canvas.dataset.open
		delete canvas.dataset.burnout
		delete canvas.dataset.fall
		delete stopElements[cars].dataset.tall
		marks.clear()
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
