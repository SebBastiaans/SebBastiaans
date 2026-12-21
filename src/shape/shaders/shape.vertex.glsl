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
uniform vec3 uFirst;   // the direction of the branch that goes first, zero when there is none
uniform vec3 uBands;   // bass, mid, high
uniform vec2 uMouse;   // mouse, from the middle of the shape
uniform vec2 uWave;    // depth and height of the wave, almost none makes it a line
uniform float uPanelHeight;
uniform vec4 uBranches; // how much every branch of the blob is pointed at, from 0 to 1
uniform float uGlobe; // how much of the globe is drawn
uniform float uGlitch; // from 1 to 0 in the quarter of a second after the cyberpunk look starts
uniform vec3 uFall; // the water: stretch, spread and thin, see fall.js
uniform vec2 uSplash; // the water: rim and rings
uniform float uEqualizer; // Music: from 0, the wave, to 1, the equalizer
uniform int uBarCount; // the number of bars of the equalizer
out vec3 vPosition;
out vec3 vNormal;
out vec2 vUv;
out float vPointed; // how much this point belongs to a branch that is pointed at
out float vArrived; // how far this point is on its way to the second form
out float vShift; // how far the slice of this point is moved, in parts of the radius
out float vEqualizer; // how much this point is the equalizer
out float vAlong; // the place of this point along the car, from the back to the nose
const float PI = 3.14159265;

#include forms

// Not every point leaves at the same moment, so the shape flows instead of fading.
float getArrived(vec2 p) {
	if (uMix <= 0.) return 0.;
	// On a closed form the moment is the same on both sides of the seam, so it doesn't open.
	float order = uIsClosed ? sphere(p).x : sin(p.x * 4. + p.y * 3.);
	float spread = .35;
	// the branch of the opened project leaves first and pulls the rest along, the other side goes last
	if (uFirst != vec3(0.)) {
		order = -dot(sphere(p), uFirst);
		spread = .7;
	}
	float delay = spread * (.5 + .5 * order);
	return smoothstep(0., 1., clamp(uMix * (1. + spread) - delay, 0., 1.));
}

vec3 place(vec2 p) {
	float arrived = getArrived(p);
	return arrived == 0. ? shape(uFrom, p) : mix(shape(uFrom, p), shape(uTo, p), arrived);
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
	vec3 point = place(uv);
	vAlong = point.x;
	vec3 local = uRotation * point * uScale;
	// the glitch: horizontal slices of the globe slide sideways, in three steps, then it is whole again
	vShift = 0.;
	if (uGlitch > 0.) {
		float slice = floor(local.y / uScale * 6.);
		float phase = floor((1. - uGlitch) * 3.);
		vShift = (hash(slice * 7.3 + phase * 31.7) - .5) * 2. * step(.45, hash(slice * 3.1 + phase * 11.9)) * .3 * uGlobe;
	}
	vPosition = local + vec3(vShift * uScale, 0., 0.) + uOffset;
	vUv = uv;
	vArrived = getArrived(uv);
	float music = (uFrom == MUSIC ? 1. - vArrived : 0.) + (uTo == MUSIC ? vArrived : 0.);
	vEqualizer = music * smoothstep(0., 1., uEqualizer);
	vPointed = 0.;
	for (int index = 0; index < 4; index++) vPointed += uBranches[index] * branchShare(sphere(uv), index);
	gl_Position = uProjection * vec4(vPosition, 1.);
}
