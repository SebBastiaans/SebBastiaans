// The equalizer: the sheet of the wave standing up, leaned back as far as Music leans it forward, so it faces the camera.
// The grid stays whole: the fragment shader draws the bars and their blocks on it, see equalizerBlock().
vec3 equalizer(vec2 p) {
	float height = (.5 - p.y) * EQUALIZER_HEIGHT;
	return vec3((p.x - .5) * float(uBarCount) * BAR_WIDTH, height * cos(MUSIC_LEAN), -height * sin(MUSIC_LEAN));
}

// The form of Music: the wave, the equalizer, or on its way from one to the other.
vec3 music(vec2 p) {
	float amount = smoothstep(0., 1., uEqualizer);
	return amount == 0. ? wave(p) : mix(wave(p), equalizer(p), amount);
}
