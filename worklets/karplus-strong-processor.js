/* global AudioWorkletProcessor, registerProcessor, sampleRate */
class KarplusStrongProcessor extends AudioWorkletProcessor {
  constructor() {
    super();
    const capacity = Math.ceil(sampleRate / 40);
    this.voices = Array.from({ length: 24 }, () => ({
      buffer: new Float32Array(capacity),
      active: false,
      index: 0,
      length: 0,
      age: 0,
      peak: 0,
      left: 0,
      right: 0,
    }));
    this.age = 0;
    this.port.onmessage = ({ data }) => {
      if (data.type === "pluck") this.pluck(data);
    };
  }

  pluck({ freq, velocity, pluckPos, pan }) {
    let oldest = this.voices[0];
    let voice = oldest;
    for (const candidate of this.voices) {
      if (!candidate.active) {
        voice = candidate;
        break;
      }
      if (candidate.age < oldest.age) oldest = candidate;
      voice = oldest;
    }
    voice.active = true;
    voice.age = this.age++;
    voice.index = 0;
    voice.peak = 0;
    voice.length = Math.min(
      voice.buffer.length,
      Math.max(2, Math.round(sampleRate / freq)),
    );
    voice.left = Math.sqrt((1 - pan) * 0.5);
    voice.right = Math.sqrt((1 + pan) * 0.5);
    const brightness = 0.12 + velocity * 0.78;
    let low = 0;
    let mean = 0;
    // Reduce the excitation's DC component before the note enters the delay loop.
    for (let i = 0; i < voice.length; i++) {
      low += (Math.random() * 2 - 1 - low) * brightness;
      const envelope =
        0.65 +
        0.35 *
          Math.abs(Math.sin((Math.PI * i) / voice.length + Math.PI * pluckPos));
      const value = low * velocity * envelope;
      voice.buffer[i] = value;
      mean += value;
    }
    mean /= voice.length;
    for (let i = 0; i < voice.length; i++) voice.buffer[i] -= mean;
  }

  process(_inputs, outputs) {
    const output = outputs[0];
    const left = output[0];
    const right = output[1];
    for (let i = 0; i < left.length; i++) {
      let l = 0;
      let r = 0;
      for (let index = 0; index < this.voices.length; index++) {
        const voice = this.voices[index];
        if (!voice.active) continue;
        const next = voice.index + 1 === voice.length ? 0 : voice.index + 1;
        const value =
          0.995 * 0.5 * (voice.buffer[voice.index] + voice.buffer[next]);
        voice.buffer[voice.index] = value;
        voice.index = next;
        voice.peak = Math.max(voice.peak, Math.abs(value));
        if (next === 0) {
          voice.active = voice.peak >= 0.0001;
          voice.peak = 0;
        }
        l += value * voice.left;
        r += value * voice.right;
      }
      left[i] = l * 0.18;
      right[i] = r * 0.18;
    }
    return true;
  }
}

registerProcessor("karplus-strong-processor", KarplusStrongProcessor);
