#version 300 es
in vec2 uv;
uniform mat4 uProjection;
uniform mat3 uGround;
uniform vec3 uOffset;
uniform float uScale;
uniform vec4 uClouds[40]; // place and size
uniform float uStrengths[40];
out vec2 p;
flat out float vStrength;
flat out float vSeed;
void main() {
	vec4 cloud = uClouds[gl_InstanceID];
	p = uv * 2. - 1.;
	vStrength = uStrengths[gl_InstanceID];
	vSeed = float(gl_InstanceID);
	// always turned to the camera
	gl_Position = uProjection * vec4(uOffset + (uGround * cloud.xyz + vec3(p * cloud.w, 0.)) * uScale, 1.);
}
