import { BRANCH_END, branchesSource } from "./branches.js"
import sphere from "./shaders/forms/sphere.glsl?raw"
import branches from "./shaders/forms/branches.glsl?raw"
import panel from "./shaders/forms/panel.glsl?raw"
import wave from "./shaders/forms/wave.glsl?raw"
import cloth from "./shaders/forms/cloth.glsl?raw"
import car from "./shaders/forms/car.glsl?raw"

// name: also the name of the function in the shader. width: how wide that function makes the form.
// isClosed: the left and right side of the grid meet, like on a ball. Between two of those the shape never opens.
export const forms = [
	{ name: "sphere", width: 2, isClosed: true, source: sphere },
	// uses the function of the sphere, so it comes after it
	{ name: "branches", width: 2 * BRANCH_END, isClosed: true, source: `${branchesSource}\n${branches}` },
	{ name: "panel", width: 2.4, source: panel },
	{ name: "wave", width: 5.2, source: wave },
	{ name: "cloth", width: 1.9, source: cloth },
	{ name: "car", width: 3.9, source: car }
]

// all forms, and one function that picks a form by its index in the list
export const formsSource = `${forms.map(({ source }) => source).join("\n")}
vec3 shape(int index, vec2 p) {
${forms.map(({ name }, index) => `	if (index == ${index}) return ${name}(p);`).join("\n")}
	return vec3(0.);
}`
