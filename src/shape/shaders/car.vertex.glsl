#version 300 es
precision highp float;

// The real car from Blender, see model.js. It stands in the same place and turn as the shape, in the same units.
in vec3 position;
in vec3 normal;
in vec3 color;
in vec2 part; // the material and the wheel, 0 for the body
uniform mat4 uProjection;
uniform mat3 uRotation;
uniform vec3 uOffset;
uniform float uScale;
uniform vec3 uWheels[4]; // the middle of every wheel: back far, back near, front far, front near
uniform vec2 uSpin; // how far the back and the front wheels have turned forward, in radians
out vec3 vPosition;
out vec3 vNormal;
out vec3 vColor;
out float vAlong; // the place of this point along the car, from the back to the nose
flat out int vMaterial;

void main() {
	vec3 point = position;
	vec3 direction = normal;
	int wheel = int(part.y + .5);
	if (wheel > 0) {
		// forward is to the nose: the top of the wheel goes that way, so it turns clockwise seen from the near side
		float angle = -(wheel < 3 ? uSpin.x : uSpin.y);
		mat2 turn = mat2(cos(angle), sin(angle), -sin(angle), cos(angle));
		vec2 center = uWheels[wheel - 1].xy;
		point.xy = center + turn * (point.xy - center);
		direction.xy = turn * direction.xy;
	}
	vAlong = position.x;
	vMaterial = int(part.x + .5);
	vColor = color;
	vNormal = uRotation * direction;
	vPosition = uRotation * point * uScale + uOffset;
	gl_Position = uProjection * vec4(vPosition, 1.);
}
