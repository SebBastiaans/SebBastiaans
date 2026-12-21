#version 300 es
in vec2 uv;
uniform mat4 uProjection;
uniform vec3 uCenter;
uniform mat3 uRotation;
uniform float uFloor;
uniform vec2 uSize;
out vec2 p;
void main() {
	p = uv * 2. - 1.;
	gl_Position = uProjection * vec4(uCenter + uRotation * vec3(p.x * uSize.x, uFloor, p.y * uSize.y), 1.);
}
