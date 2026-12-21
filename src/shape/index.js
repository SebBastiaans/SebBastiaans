import { branches } from "./branches.js"
import { FORMULA_CAR, getAmount, getCar, getSpinSpeed, REAL_CAR } from "./burnout.js"
import { DISTANCE, HALF_HEIGHT } from "./camera.js"
import { nextLevels, nextPeaks } from "./equalizer.js"
import { findFallAmount, findHitPart, getFall, TO_WATER, TO_LINE } from "./fall.js"
import { forms } from "./forms.js"
import { isInsideCircle, START_LONGITUDE, turnGlobe } from "./globe.js"
import landUrl from "../assets/land.png?url"
import { clamp } from "./numbers.js"
import { nextOpening, startOpening } from "./opening.js"
import { createMarks } from "./marks.js"
import { loadCar } from "./model.js"
import { findLift, getClearY, mixFall, mixPassing, mixPoses } from "./path.js"
import { createPicture, snapToPixels } from "./picture.js"
import { hasScrolledSince, keepPlace, showShape } from "./place.js"
import { createProjects } from "./projects.js"
import { MEASURED_FRAMES, nextQuality, startQuality } from "./quality.js"
import { createRenderer } from "./renderer.js"
import { approach, findPart, findProgress, findSegment, REST } from "./scroll.js"
import { getStop, mixStops, panel, stops } from "./stops.js"

const formIndexes = Object.fromEntries(forms.map(({ name }, index) => [name, index]))
const work = stops.findIndex(({ name }) => name === "work")
const music = stops.findIndex(({ name }) => name === "music")
const clothing = stops.findIndex(({ name }) => name === "clothing")
const cars = stops.findIndex(({ name }) => name === "cars")
// the stop that falls like water to the next one
const falls = stops.findIndex(({ falling }) => falling)

// the cyberpunk look comes and goes in this many seconds, and the glitch at its start takes this long
const CYBER_SECONDS = .4
const GLITCH_SECONDS = .25

// the wave changes into the equalizer and back in this many seconds
const EQUALIZER_SECONDS = .6

// The levels of the equalizer when nothing moves: still bars at different heights, higher in the bass like most music.
const getStillLevels = count =>
	Array.from({ length: count }, (_, index) => .2 + .5 * (1 - index / count) * (.6 + .4 * Math.abs(Math.sin(index * 1.9))))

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

// The real car takes the place of the cover in this part of the way to Cars, while the shape rests there already, or of
// the car of the formula in this many seconds when it arrives later, see model.js. It is complete a bit before the stop:
// the page rests on whole pixels, so the progress is often a bit less than the stop.
const MODEL_WAY = [cars - REST, cars - .05]
const MODEL_SECONDS = .6

// frames longer than this, in milliseconds, are no measure of the speed: the visitor was away or the page was busy
const LONGEST_FRAME = 100

// Connects the page to the renderer. Returns a function that stops the shape and cleans everything up.
// When the browser takes the graphics context away, the shape stops and leaves the page complete. When the context
// comes back, it starts again at the same progress and the same quality.
// getBands: loudness of the bass, mids and highs from 0 to 1, or null when no music plays.
// getLevels(count): loudness of every band of the equalizer from 0 to 1, or null when no music plays.
export function startShape(canvas, options = {}) {
	// one for the whole visit: a restart keeps what the speed of the screen has taught
	const speed = { state: startQuality }
	// the longitude in front of the globe: a restart continues where the globe was
	const globe = { longitude: START_LONGITUDE }
	// the cyberpunk look: value from 0 to 1 is how far the look is, glitch goes from 1 to 0 at the start
	const cyber = { value: 0, glitch: 0 }
	const listeners = new AbortController()
	const { signal } = listeners
	// The real car: loaded once for the whole visit, so a restart doesn't ask for it again. data: what loadCar() gave, or
	// undefined while it isn't asked for. shown: from 0 to 1, how far it is there since it arrived. isCovered: Cars is
	// the cover over the real car instead of the car of the formula.
	const model = { data: undefined, shown: 0, isCovered: false, load: () => model.data ??= loadCar(signal) }
	let running = start(canvas, options, speed, globe, cyber, model)
	let savedProgress = null
	let savedPlace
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
		running = start(canvas, options, speed, globe, cyber, model, hasScrolled ? null : savedProgress, savedPlace)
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
function start(
	canvas, { getBands = () => null, getLevels = () => null }, speed, globe, cyber, model, startProgress = null, startPlace
) {
	const root = document.documentElement
	const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)")
	const darkScheme = matchMedia("(prefers-color-scheme: dark)")
	const narrowScreen = matchMedia("(width < 800px)")
	const lowScreen = matchMedia("(height <= 420px)")
	const canHover = matchMedia("(hover: hover)")
	const stopElements = stops.map(({ name }) => document.querySelector(`[data-stop="${name}"]`))
	// where a tracked form lies
	const formElements = stops.map(({ element }, index) => element ? document.querySelector(element) : stopElements[index])
	const branchButtons = [...document.querySelectorAll(".branch")]
	const media = [...document.querySelectorAll(".project-media")]
	// Cars stays in its place on the screen while the car does its burnout
	const pinned = document.querySelector(".pinned")
	const tyreMarks = document.querySelector(".tyre-marks")
	const marks = createMarks(tyreMarks)
	// the switch between the wave and the equalizer at Music. There is none when the page has no song.
	const musicView = document.querySelector(".music-view")
	const isEqualizerChosen = () => Boolean(musicView?.querySelector("[value='equalizer']").checked)

	// visible first: a hidden canvas has no size
	canvas.hidden = false
	const renderer = tryToCreateRenderer(canvas, narrowScreen.matches)
	if (!renderer) {
		canvas.hidden = true
		return { stop: () => startPlace, getProgress: () => startProgress }
	}
	// the switch only does something while the shape runs
	if (musicView) musicView.hidden = false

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
	// from 0, the wave, to 1, the equalizer. A restart shows the chosen one at once.
	let equalizer = isEqualizerChosen() ? 1 : 0
	// the level of every bar of the equalizer and the block that stays up above it, see equalizer.js
	let levels = []
	let peaks = []
	const mouse = { x: 0, y: 0, smoothX: 0, smoothY: 0 }
	// where the mouse is on the screen in pixels, or null when it isn't there or is no mouse
	let pointer = null
	let cyberTarget = 0
	// how much every branch of the blob is pointed at, from 0 to 1
	let pointed = branchButtons.map(() => 0)

	// the projects of the Work section, as soon as the page has room for the shape
	let projects
	// between the blob and the image of a project, see opening.js
	let opening = startOpening
	// the image of the page is in charge of the opened project, and nothing is drawn
	let isLanded = false
	// where Cars starts to stay in its place, for how many pixels of scrolling, and the part of that the page has scrolled,
	// null before the first frame
	let holdStart = 0
	let hold = 0
	let heldPart = null
	// the size of the canvas in the page that it was drawn for
	let drawnSize = {}
	// the car has left and the canvas is empty
	let isGone = false
	// the real car is asked for, and it can be drawn
	let isAskingModel = false
	let isBuildingCar = false
	let hasModel = false
	// how far the back wheels have spun by themselves while the burnout stood still, in radians
	let spun = 0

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
	// keeps its moment of the burnout, also at the very start and end of the hold: there the browser doesn't keep the page
	// in its place when the text above changes, for example when the fonts arrive after a reload at Cars. The address bar
	// of a phone also changes the size of the screen, but it moves nothing in the page.
	function followLayout() {
		const before = { center: centers?.[work], holdStart, hold }
		measureStops()
		if (projects?.getOpen() != null && Math.abs(centers[work] - before.center) > 1) showStage()
		const hasMoved = Math.abs(holdStart - before.holdStart) > 1 || Math.abs(hold - before.hold) > 1
		// a pixel or two outside the hold is the page resting on whole pixels at its start or end
		const margin = 2 / before.hold
		if (!hasMoved || !hold || heldPart === null || heldPart < -margin || heldPart > 1 + margin) return
		scrollTo({ top: holdStart + clamp(heldPart, 0, 1) * hold, behavior: "instant" })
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

	function resize() {
		drawnSize = { width: canvas.clientWidth, height: canvas.clientHeight }
		renderer.resize(Math.min(devicePixelRatio, narrowScreen.matches ? 1.75 : 2) * speed.state.quality)
		halfWidth = HALF_HEIGHT * canvas.clientWidth / canvas.clientHeight
		followLayout()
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
		const stop = getStop(index, narrowScreen.matches, lowScreen.matches, isCovered())
		if (stop.isTracked) return toPose(snapToPixels(formElements[index].getBoundingClientRect()), stop.form)
		const { width, height } = forms[formIndexes[stop.form]]
		const scale = Math.min(stop.size, stop.fit * 2 * halfWidth / width)
		return { x: stop.at[0] * halfWidth, y: getClearedY(index, stop, scale * height), scale }
	}

	// the height of a stop, or higher when its text is in the way. The text is where it is when the stop is in the middle of
	// the screen, wherever the page is now.
	function getClearedY(index, { clear, at }, shapeHeight) {
		const y = at[1] * HALF_HEIGHT
		if (!clear) return y
		const [section, text] = [stopElements[index], document.querySelector(clear)].map(element => element.getBoundingClientRect())
		const textTop = innerHeight / 2 + text.top - (section.top + section.height / 2)
		return getClearY(y, shapeHeight, textTop, 24, { height: canvas.clientHeight, halfHeight: HALF_HEIGHT })
	}

	function getPath(from, to, whole) {
		// to Contact the car goes its own way, see getCar()
		if (from === cars) return { amount: 0, ...getPose(cars) }
		const start = getPose(from)
		const end = getPose(to)
		const { movesFirst, passing, form } = getStop(from, narrowScreen.matches)
		if (!passing) return liftOverText(from, mixPoses(movesFirst, start, end, whole), start)
		const getWidth = name => forms[formIndexes[name]].width
		return mixPassing(
			passing, { ...start, formWidth: getWidth(form) }, { ...end, formWidth: getWidth(stops[to].form) }, whole,
			getTextRight(from), getScreen()
		)
	}

	// On a narrow screen the text of Clothing is as wide as the screen and rises through the cloth, so the shape goes up
	// ahead of it and comes back when it is gone. start: the cloth.
	function liftOverText(from, pose, start) {
		if (from !== clothing || !narrowScreen.matches) return pose
		const [heading, text] = ["h3", "p"].map(name => stopElements[from].querySelector(name).getBoundingClientRect())
		const pixels = canvas.clientHeight / 2 / HALF_HEIGHT
		// the shadow below the cloth is part of the room it needs
		const half = start.scale * forms[formIndexes[stops[from].form]].height * pixels / 2
		const middle = (1 - start.y / HALF_HEIGHT) / 2 * canvas.clientHeight
		const lift = findLift({ bottom: middle + half }, { top: heading.top, bottom: text.bottom }, 32 + half / 2, innerHeight * .3)
		return { ...pose, y: pose.y + lift / pixels }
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

	// The choice of the visitor, and the bars: they follow the song, and without one the lowest blocks glow and move softly.
	function updateEqualizer(delta, isStill) {
		const target = isEqualizerChosen() ? 1 : 0
		const reach = delta / EQUALIZER_SECONDS
		equalizer = isStill ? target : equalizer + clamp(target - equalizer, -reach, reach)
		const count = narrowScreen.matches ? 10 : 16
		if (isStill) {
			levels = getStillLevels(count)
			peaks = levels.map(value => ({ value, hold: 0 }))
			return
		}
		// a screen that becomes narrow or wide starts with empty bars
		if (levels.length !== count) {
			levels = Array(count).fill(0)
			peaks = levels.map(value => ({ value, hold: 0 }))
		}
		const loudness = getLevels(count) ?? levels.map((_, index) => .1 + .05 * Math.sin(time * 1.3 + index * .9))
		levels = nextLevels(levels, loudness, delta)
		peaks = nextPeaks(peaks, levels, delta)
	}

	// The cyberpunk look is on while the mouse is inside the circle of the globe, and only while the form is still
	// completely the sphere: from the intro up to the rest zone after About. Touch and keyboard don't get it.
	function updateCyber(delta, isStill, state) {
		// the circle of the globe on the screen, only while the form is still completely the sphere
		const circle = state && progress <= 1 + REST ? toCircle({ x: state.offset[0], y: state.offset[1], scale: state.scale }) : null
		const isOn = circle && pointer && isInsideCircle(pointer, circle)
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
		const start = getStop(from, narrowScreen.matches, false, isCovered())
		const end = getStop(to, narrowScreen.matches, false, isCovered())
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

	// From the moment the visitor reaches Music, never before, also when the page opens further down.
	function showModel() {
		if (isAskingModel || progress < music - REST) return
		isAskingModel = true
		model.load().then(data => {
			if (!data || isStopped) return
			renderer.setCar(data)
			requestDraw()
		})
	}

	const isCovered = () => model.isCovered && hasModel

	// How far the real car has taken the place of the cover or the car of the formula, from 0 to 1. It only starts to come
	// while that car isn't in the burnout: when it arrives during the burnout, the car of the formula finishes it.
	function updateModel(delta, isStill, burnout) {
		// after a restart the real car was already there: then the page waits for its program
		const carState = renderer.hasCar(model.shown > 0)
		isBuildingCar = carState === null
		hasModel = carState === true
		if (!hasModel) return 0
		if (model.shown > 0 || burnout === 0) model.shown = isStill ? 1 : Math.min(1, model.shown + delta / MODEL_SECONDS)
		const amount = Math.min(model.shown, findPart(progress, MODEL_WAY))
		// the cover takes the place of the car of the formula where that can't be seen: while the shape is still the cloth,
		// or completely behind the real car
		if (model.shown === 1 && (progress <= clothing + REST || amount === 1)) model.isCovered = true
		return amount
	}

	function createState(car, shift, modelAmount) {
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
			equalizer,
			bars: levels,
			peaks: peaks.map(({ value }) => value),
			model: { amount: modelAmount, spin: [car.spin.back + spun, car.spin.front] },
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
		updateEqualizer(delta, isStill)
		updatePointed(delta, isStill)
		const isResting = Math.abs(progress - target) < .004
		if (isResting && Math.abs(progress - work) <= REST) projects.loadImages()
		showModel()
		const burnout = getBurnoutAmount()
		const modelAmount = updateModel(delta, isStill, burnout)
		const wasGone = isGone
		isGone = burnout === 1
		if (isGone && !wasGone) renderer.clear()
		const { top } = pinned.getBoundingClientRect()
		heldPart = hold ? (scrollY - holdStart) / hold : null
		const car = getCar(burnout, getPose(cars), halfWidth, time, hasModel && model.shown > 0 ? REAL_CAR : FORMULA_CAR)
		if (!isStill) spun += delta * getSpinSpeed(burnout)
		marks.draw(burnout, car, drawnSize)
		marks.hold(top >= 0 && burnout > 0 && !isGone)
		const state = isLanded || isGone ? null : createState(car, getShift(top), modelAmount)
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
		canvas.dataset.fall = getFallAmount()
		canvas.dataset.equalizer = equalizer
		canvas.dataset.bars = levels.map(level => level.toFixed(3)).join(" ")
		canvas.dataset.model = modelAmount
		canvas.dataset.car = car.chassis === REAL_CAR ? "real" : "formula"
		// landed or gone, and at rest, there is nothing to do until the next scroll, but the look still has to fade out
		if (!isStill && !(!state && isResting && cyber.value === cyberTarget)) requestDraw()
		// asks the program of the real car every frame until it is built, also when nothing moves
		else if (isBuildingCar) requestDraw()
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
	showShape(root, startPlace, () => {
		projects = createProjects({ signal, onChange: handleProjectChange })
		measureHold()
	})
	measureStops()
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
	// the branch of a button follows the focus
	document.addEventListener("focusin", requestDraw, { signal })
	document.addEventListener("focusout", requestDraw, { signal })
	document.addEventListener("themechange", requestDraw, { signal })
	darkScheme.addEventListener("change", requestDraw, { signal })
	reducedMotion.addEventListener("change", requestDraw, { signal })
	musicView?.addEventListener("change", requestDraw, { signal })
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
		delete canvas.dataset.equalizer
		delete canvas.dataset.bars
		delete canvas.dataset.model
		delete canvas.dataset.car
		if (musicView) musicView.hidden = true
		delete stopElements[cars].dataset.tall
		marks.clear()
		delete root.dataset.landed
		delete root.dataset.opening
		delete root.dataset.waiting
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
