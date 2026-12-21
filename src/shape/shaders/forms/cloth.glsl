vec3 cloth(vec2 p) {
	float x = (p.x - .5) * 1.9, y = (.5 - p.y) * 2.3;
	float loose = .25 + .75 * p.y;
	y -= .13 * abs(sin(p.x * 2. * PI)) * (1. - p.y) * (1. - p.y);
	float z = sin(x * 8. + sin(p.y * 3.2) * .7 + uTime * .45) * .14 * loose;
	z += sin(x * 3.1 - p.y * 2.2 + uTime * .6) * .13 * loose;
	z += sin(x * 4. + p.y * 5. - uTime * 3.) * uWind * .16 * p.y;
	vec2 m = vec2(x, y) - uMouse;
	z -= .28 * uPresence * exp(-dot(m, m) * 5.) * loose;
	x *= 1. - .1 * sin(p.y * PI);
	return vec3(x + uWind * .2 * p.y * p.y, y, z);
}
