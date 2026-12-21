// Water: the blob with its branches partly in, that stretches a little while it falls, and then one round puddle on the
// ground that gets wider and thinner until it is the line. The grid lies on it the same way as on the sphere and the blob,
// so the blob can flow into it. Its bottom is at 0, 0, 0: there it touches the ground. uFall and uSplash: the values of
// getFall() in fall.js. WATER_ARMS, WATER_BELOW and WATER_HALF come from forms.js.

// half the width of the line, the same as the wave
const float LINE = 2.6;

vec3 water(vec2 p) {
	vec3 direction = sphere(p);
	float stretch = uFall.x, spread = uFall.y, thin = uFall.z;
	// the blob without its breathing, so its bottom is always at the same place, and longer while it falls
	float reach = BRANCH_CORE;
	for (int index = 0; index < 4; index++) reach += WATER_ARMS * BRANCH_LENGTH * branchShare(direction, index);
	float longer = 1. + .25 * stretch;
	vec3 blob = direction * reach * vec3(1. - .2 * stretch, longer, 1. - .2 * stretch) + vec3(0., WATER_BELOW * longer, 0.);
	// The puddle: the top half of the ball is its surface, the bottom half lies on the ground. outward: 0 in the middle,
	// 1 at the edge. It is less deep than wide: seen from above, a deep puddle would cover the text below the line.
	float outward = length(direction.xz);
	float radius = mix(WATER_HALF, LINE, spread);
	// It gets lower fast while it spreads, so it is low before it reaches the heading.
	float low = (1. - spread) * (1. - spread);
	float surface = .12 * low * sqrt(max(1. - outward * outward, 0.));
	// the rim runs along the edge, the rings follow it and keep rippling softly
	surface += .4 * low * uSplash.x * exp(-pow((outward - .92) / .06, 2.));
	float wave = sin(6.283 * (3. * outward - 1.5 * spread) - uTime * 2.4);
	surface += .02 * uSplash.y * wave * smoothstep(.1, .4, outward) * (1. - smoothstep(.75, .95, outward));
	// the edge itself runs out thin, like the edge of a puddle
	surface *= 1. - smoothstep(.96, 1., outward);
	float depth = mix(radius * .15, .02, thin);
	// the bottom a hair lower, so the surface is always in front of it
	float y = direction.y > 0. ? surface * (1. - thin) : -.004;
	vec3 puddle = vec3(direction.x * radius, y, direction.z * depth);
	return mix(blob, puddle, smoothstep(0., .3, spread));
}
