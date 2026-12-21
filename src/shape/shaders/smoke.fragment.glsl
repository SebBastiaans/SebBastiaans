#version 300 es
precision highp float;
in vec2 p;
flat in float vStrength;
flat in float vSeed;
uniform vec3 uColor;
uniform float uTime;
out vec4 color;

float hash(vec2 place) {
	return fract(sin(dot(place, vec2(12.9898, 78.233))) * 43758.5453);
}

float noise(vec2 place) {
	vec2 cell = floor(place), part = fract(place);
	part *= part * (3. - 2. * part);
	return mix(
		mix(hash(cell), hash(cell + vec2(1., 0.)), part.x),
		mix(hash(cell + vec2(0., 1.)), hash(cell + vec2(1., 1.)), part.x), part.y
	);
}

void main() {
	// the noise makes the edge uneven, so it is no circle. It is gone before the edge of the square.
	vec2 place = p * 1.7 + vec2(vSeed * 7.3, vSeed * 3.1 - uTime * .35);
	float cloud = noise(place) * .65 + noise(place * 2.3) * .35;
	float round = max(0., 1. - dot(p, p));
	float alpha = round * round * smoothstep(.1, .85, cloud + round * .35) * vStrength * .62;
	// a bit of grain, or the steps between almost equal shades show as rings
	color = vec4(uColor, max(0., alpha + (hash(gl_FragCoord.xy) - .5) / 255. * step(.001, alpha)));
}
