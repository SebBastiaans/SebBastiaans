export const clamp = (value, min, max) => Math.min(max, Math.max(min, value))
export const mix = (a, b, amount) => a + (b - a) * amount
