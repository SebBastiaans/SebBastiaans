#version 300 es
precision highp float;
in vec2 p;
uniform float uStrength;
out vec4 color;
void main() {
	float a = smoothstep(1., 0., length(p));
	color = vec4(0., 0., 0., a * a * uStrength);
}
