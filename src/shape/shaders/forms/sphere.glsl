// a true ball: the globe draws on it
vec3 sphere(vec2 p) {
	float a = (p.x - .5) * 2. * PI, b = p.y * PI;
	return vec3(sin(b) * sin(a), cos(b), sin(b) * cos(a));
}
