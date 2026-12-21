#version 300 es
precision highp float;
in vec3 vPosition;
in vec3 vNormal;
in vec3 vColor;
in float vAlong;
flat in int vMaterial;
uniform float uSweep;
uniform vec2 uCut; // the car is drawn in front of this place along the car, with an edge of this width
out vec4 color;

// the materials, in the order of model.js
const int PAINT = 0;
const int GLASS = 1;
const int TYRE = 2;
const int RIM = 3;
const int LIGHT = 4;
// the colors of the materials of the model, in sRGB. The other materials take the colors of their points.
const vec3 BURGUNDY = vec3(.5, .07, .14);
const vec3 GLASS_COLOR = vec3(.06, .09, .13);

#include studio

void main() {
	// the same edge as the one that cuts the shape away, so they never overlap and there is never a hole
	if (vAlong < uCut.x + (dither() - .5) * uCut.y) discard;
	vec3 v = normalize(-vPosition);
	vec3 n = normalize(vNormal);
	// both sides of a surface are drawn
	n = dot(n, v) < 0. ? -n : n;
	vec3 base = vMaterial == PAINT ? BURGUNDY * vColor : vMaterial == GLASS ? GLASS_COLOR * vColor : vColor;

	// the light of the shape: from the top left, and a bit from everywhere
	vec3 l = normalize(vec3(-.5, .9, .65));
	float light = pow(clamp((dot(n, l) + .4) / 1.4, 0., 1.), 1.3);
	float ambient = mix(.56, .68, n.y * .5 + .5);
	vec3 lit = base * (ambient + light * .46);
	float facing = max(dot(n, v), 0.);
	float edge = pow(1. - facing, 4.);
	vec3 reflection = studio(reflect(-v, n));
	// the shine of the light on a smooth surface
	float shine = pow(max(dot(reflect(-l, n), v), 0.), 24.);

	vec3 c = lit;
	// glossy: a clear coat over the paint and the glass, more at the edges
	if (vMaterial == PAINT) c = lit * .9 + reflection * (.14 + .55 * edge) + shine * .35;
	if (vMaterial == GLASS) c = lit * .6 + reflection * (.18 + .5 * edge) + shine * .4;
	// matt rubber, only a soft sheen
	if (vMaterial == TYRE) c = lit + reflection * .04;
	// metal reflects in its own color
	if (vMaterial == RIM) c = base * (.5 + reflection * 1.6 + shine);
	// bright: they almost give light of their own
	if (vMaterial == LIGHT) c = base * (.8 + .35 * light) + reflection * .15;
	color = vec4(c, 1.);
}
