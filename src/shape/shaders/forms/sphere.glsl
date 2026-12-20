vec3 sphere(vec2 p) {
	float a = (p.x - .5) * 2. * PI, b = p.y * PI;
	vec3 d = vec3(sin(b) * sin(a), cos(b), sin(b) * cos(a));
	float r = 1. + .025 * sin(uTime * .9);
	r += .035 * sin(d.x * 2.6 + uTime * .7) * sin(d.y * 2.2 - uTime * .5) * sin(d.z * 2. + uTime * .4);
	vec3 m = normalize(vec3(uMouse, .9));
	r += .13 * uPresence * exp(-3.5 * (1. - dot(d, m))) * smoothstep(3., .6, length(uMouse));
	return d * r;
}
