// A mono 16 bit WAV with a sine, as long as asked. A low one of 60 Hz unless another frequency is asked.
export const makeWav = (seconds, frequency = 60) => {
	const rate = 22050
	const samples = Math.round(rate * seconds)
	const wav = Buffer.alloc(44 + samples * 2)
	wav.write("RIFF", 0)
	wav.writeUInt32LE(36 + samples * 2, 4)
	wav.write("WAVEfmt ", 8)
	wav.writeUInt32LE(16, 16)
	wav.writeUInt16LE(1, 20)
	wav.writeUInt16LE(1, 22)
	wav.writeUInt32LE(rate, 24)
	wav.writeUInt32LE(rate * 2, 28)
	wav.writeUInt16LE(2, 32)
	wav.writeUInt16LE(16, 34)
	wav.write("data", 36)
	wav.writeUInt32LE(samples * 2, 40)
	for (let index = 0; index < samples; index++) wav.writeInt16LE(Math.round(Math.sin(index / rate * 2 * Math.PI * frequency) * 12000), 44 + index * 2)
	return wav
}
