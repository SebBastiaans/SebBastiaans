#version 300 es
precision highp float;

// One grid of points. Every form is a function from a place on the grid (uv) to a place in space,
// so any form can flow into any other one.
in vec2 uv;
uniform mat4 uProjection;
uniform mat3 uRotation;
uniform vec3 uOffset;
uniform float uScale, uTime, uMix, uWind, uPresence;
uniform int uFrom, uTo;
uniform bool uIsClosed; // both forms are closed like a ball
uniform vec3 uBands;   // bass, mid, high
uniform vec2 uMouse;   // mouse, from the middle of the shape
uniform vec2 uWave;    // depth and height of the wave, almost none makes it a line
uniform float uPanelHeight;
uniform vec4 uBranches; // how much every branch of the blob is pointed at, from 0 to 1
uniform float uGlobe; // how much of the globe is drawn
uniform float uGlitch; // from 1 to 0 in the quarter of a second after the cyberpunk look starts
out vec3 vPosition;
out vec3 vNormal;
out vec2 vUv;
out float vPointed; // how much this point belongs to a branch that is pointed at
out float vShift; // how far the slice of this point is moved, in parts of the radius
const float PI = 3.14159265;

#include forms

vec3 place(vec2 p) {
	if (uMix <= 0.) return shape(uFrom, p);
	// not every point leaves at the same moment, so the shape flows instead of fading
	// On a closed form the moment is the same on both sides of the seam, so it doesn't open.
	float order = uIsClosed ? sphere(p).x : sin(p.x * 4. + p.y * 3.);
	float delay = .35 * (.5 + .5 * order);
	float t = smoothstep(0., 1., clamp((uMix * 1.35 - delay), 0., 1.));
	return mix(shape(uFrom, p), shape(uTo, p), t);
}

float hash(float seed) {
	return fract(sin(seed * 12.9898) * 43758.5453);
}

void main() {
	vec2 q = clamp(uv, .004, .996);
	const float e = .003;
	vec3 du = place(q + vec2(e, 0.)) - place(q - vec2(e, 0.));
	vec3 dv = place(q + vec2(0., e)) - place(q - vec2(0., e));
	vec3 n = cross(dv, du);
	vNormal = uRotation * (n / max(length(n), 1e-9));
	vec3 local = uRotation * place(uv) * uScale;
	// the glitch: horizontal slices of the globe slide sideways, in three steps, then it is whole again
	vShift = 0.;
	if (uGlitch > 0.) {
		float slice = floor(local.y / uScale * 6.);
		float phase = floor((1. - uGlitch) * 3.);
		vShift = (hash(slice * 7.3 + phase * 31.7) - .5) * 2. * step(.45, hash(slice * 3.1 + phase * 11.9)) * .3 * uGlobe;
	}
	vPosition = local + vec3(vShift * uScale, 0., 0.) + uOffset;
	vUv = uv;
	vPointed = 0.;
	for (int index = 0; index < 4; index++) vPointed += uBranches[index] * branchShare(sphere(uv), index);
	gl_Position = uProjection * vec4(vPosition, 1.);
}
