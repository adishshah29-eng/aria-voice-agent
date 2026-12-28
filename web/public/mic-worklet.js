// Runs on the browser's audio thread. Collects microphone samples into
// 80 ms chunks of 16-bit audio, the format Deepgram expects.
const CHUNK_SAMPLES = 1280; // 80 ms at 16,000 samples per second

class MicProcessor extends AudioWorkletProcessor {
  chunk = new Int16Array(CHUNK_SAMPLES);
  filled = 0;

  process(inputs) {
    const samples = inputs[0]?.[0];
    if (!samples) return true;
    for (const sample of samples) {
      const clipped = Math.max(-1, Math.min(1, sample));
      this.chunk[this.filled++] = clipped * 32767;
      if (this.filled === CHUNK_SAMPLES) {
        this.port.postMessage(this.chunk.buffer, [this.chunk.buffer]);
        this.chunk = new Int16Array(CHUNK_SAMPLES);
        this.filled = 0;
      }
    }
    return true;
  }
}

registerProcessor('mic-processor', MicProcessor);
