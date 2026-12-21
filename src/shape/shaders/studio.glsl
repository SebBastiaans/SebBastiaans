// a photo studio: soft light from above, and strips of light that slide along
vec3 studio(vec3 r) {
	float sky = smoothstep(-.35, .9, r.y);
	float top = smoothstep(.5, .62, r.y) * smoothstep(.98, .84, r.y);
	float d = r.x + r.y * .35 - uSweep;
	float strip = smoothstep(.16, .06, abs(d)) + .5 * smoothstep(.07, .03, abs(d + .38));
	return vec3(.04 + .26 * sky) + vec3(.4) * top + vec3(.9) * strip * smoothstep(-.1, .3, r.y);
}

// From 0 to 1, a different number for every pixel next to each other, the same in every program and every frame. The
// shape and the real car use it for the edge between them, so where one leaves a pixel the other one takes it.
float dither() {
	return fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715))));
}
