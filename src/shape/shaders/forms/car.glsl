vec3 car(vec2 p) {
	float s = clamp(p.x, 0., 1.), b = clamp(p.y, 0., 1.) * PI;
	float taper = max(sin(s * PI), 0.);
	float body = (.43 + .1 * (1. - s)) * pow(taper, .38);
	float cabin = .36 * smoothstep(.04, .46, s) * (1. - smoothstep(.5, .76, s));
	float across = cos(b), up = max(sin(b), 0.);
	float width = .78 * pow(taper, .26);
	float y = body * pow(up, .55) + cabin * pow(up, 2.6);
	// two arches in the lower edge: just enough to read it as a car
	float front = (s - .8) / .092, back = (s - .19) / .092;
	float arch = .27 * (pow(max(0., 1. - front * front), .6) + pow(max(0., 1. - back * back), .6));
	y = max(y, arch + .02 * up);
	return vec3((p.x - .5) * 3.9, y - .4, -width * sign(across) * pow(abs(across), .6));
}
