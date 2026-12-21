// completely flat, so it fits exactly on an image of the page
vec3 panel(vec2 p) {
	return vec3((p.x - .5) * 2.4, (.5 - p.y) * uPanelHeight, 0.);
}
