vec3 wave(vec2 p) {
	float x = (p.x - .5) * 5.2, z = (p.y - .5) * 2.;
	float edge = pow(sin(clamp(p.x, 0., 1.) * PI), 1.4);
	float y = sin(x * 1.5 - uTime * 1.1 + z * .8) * (.1 + uBands.x * .5);
	y += sin(x * 3.7 + uTime * 1.6 - z * 1.7) * (.03 + uBands.y * .24);
	y += sin(x * 8.5 - uTime * 2.3 + z * 2.) * uBands.z * .09;
	return vec3(x, y * edge * uWave.y, z * (.35 + .65 * edge) * uWave.x);
}
