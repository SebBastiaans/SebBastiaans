// how much a point in this direction belongs to a branch: 1 at its end, 0 on the ball in the middle
float branchShare(vec3 direction, int index) {
	return exp(-14. * (1. - dot(direction, vec3(BRANCHES[index], 0.))));
}

// a ball with four branches. The grid lies on it the same way as on the sphere, so the globe can grow into it.
vec3 branches(vec2 p) {
	vec3 direction = sphere(p);
	float radius = BRANCH_CORE;
	for (int index = 0; index < 4; index++) {
		float length = BRANCH_LENGTH * (1. + .08 * uBranches[index]) + .02 * sin(uTime * .5 + float(index) * 1.9);
		radius += length * branchShare(direction, index);
	}
	// the ball breathes a little, the ends stay near their names
	radius += .02 * sin(direction.x * 3. + uTime * .4) * sin(direction.y * 4. - uTime * .3);
	return direction * radius;
}
