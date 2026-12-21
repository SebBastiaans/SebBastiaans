import { BRANCH_END, branchesSource, measureBlob } from "./branches.js"
import { stops } from "./stops.js"
import sphere from "./shaders/forms/sphere.glsl?raw"
import branches from "./shaders/forms/branches.glsl?raw"
import water from "./shaders/forms/water.glsl?raw"
import panel from "./shaders/forms/panel.glsl?raw"
import wave from "./shaders/forms/wave.glsl?raw"
import equalizer from "./shaders/forms/equalizer.glsl?raw"
import cloth from "./shaders/forms/cloth.glsl?raw"
import car from "./shaders/forms/car.glsl?raw"
import cover from "./shaders/forms/cover.glsl?raw"

// the water keeps the shape of the blob, with its branches this part of their length, see water.glsl
const WATER_ARMS = .7
const blob = measureBlob(WATER_ARMS)

// the equalizer: the width of a bar and the height of all of them, in the units of the forms. 16 bars are less wide than
// the wave, 10 on a phone fit in the part of the wave that is on the screen.
const BAR_WIDTH = .25
const EQUALIZER_HEIGHT = 1.5

// name: also the name of the function in the shader. width: how wide that function makes the form. height: how high, for
// the forms that have to stay clear of text, see getClearY() in path.js.
// isClosed: the left and right side of the grid meet, like on a ball. Between two of those the shape never opens.
export const forms = [
	{ name: "sphere", width: 2, isClosed: true, source: sphere },
	// uses the function of the sphere, so it comes after it
	{ name: "branches", width: 2 * BRANCH_END, isClosed: true, source: `${branchesSource}\n${branches}` },
	// The blob falls as this water on its way to the line of Tech stack, see fall.js. It uses the branches, so it comes
	// after them. below: from the middle of the blob to its bottom, where the water touches the ground.
	{
		name: "water", width: blob.width, below: blob.below, isClosed: true, source: `
const float WATER_ARMS = ${WATER_ARMS.toFixed(8)};
const float WATER_BELOW = ${blob.below.toFixed(8)};
const float WATER_HALF = ${(blob.width / 2).toFixed(8)};
${water}`
	},
	{ name: "panel", width: 2.4, source: panel },
	{ name: "wave", width: 5.2, source: wave },
	// the wave, or the equalizer when the visitor chooses it. It uses the wave, so it comes after it.
	{
		name: "music", width: 5.2, height: 1.4, source: `
const float BAR_WIDTH = ${BAR_WIDTH.toFixed(8)};
const float EQUALIZER_HEIGHT = ${EQUALIZER_HEIGHT.toFixed(8)};
const float MUSIC_LEAN = ${stops.find(({ name }) => name === "music").turn[0].toFixed(8)};
${equalizer}`
	},
	{ name: "cloth", width: 1.9, height: 2.3, source: cloth },
	{ name: "car", width: 3.9, source: car },
	// the cover over the real car, as long as the car of the formula
	{ name: "cover", width: 3.9, source: cover }
]

// all forms, and one function that picks a form by its index in the list. MUSIC: the index of the form of Music.
export const formsSource = `${forms.map(({ source }) => source).join("\n")}
const int MUSIC = ${forms.findIndex(({ name }) => name === "music")};
vec3 shape(int index, vec2 p) {
${forms.map(({ name }, index) => `	if (index == ${index}) return ${name}(p);`).join("\n")}
	return vec3(0.);
}`
