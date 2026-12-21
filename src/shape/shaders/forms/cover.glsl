// The cover over the real car, from Seb's Blender files: 321 × 181 points, see model.js. The texture holds them, a column
// from the back to the nose and a row from the far side over the roof to the near side. Read smoothly between the
// points, so the grid of every screen can follow it.
uniform highp sampler2D uCover;

vec3 cover(vec2 p) {
	vec2 cell = clamp(p, 0., 1.) * vec2(320., 180.);
	ivec2 corner = ivec2(min(floor(cell), vec2(319., 179.)));
	vec2 part = cell - vec2(corner);
	vec3 back = mix(texelFetch(uCover, corner, 0).xyz, texelFetch(uCover, corner + ivec2(0, 1), 0).xyz, part.y);
	vec3 front = mix(texelFetch(uCover, corner + ivec2(1, 0), 0).xyz, texelFetch(uCover, corner + ivec2(1, 1), 0).xyz, part.y);
	return mix(back, front, part.x);
}
