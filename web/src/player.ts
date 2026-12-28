import { VOICE_SAMPLE_RATE } from '../../shared/types.ts';

// A tiny gap before a reply starts, so the first pieces of audio play smoothly.
const START_DELAY_S = 0.05;

export interface Player {
  play: (pcm: ArrayBuffer) => void;
  stop: () => void;
  // Runs the callback once everything received so far has been heard.
  onceFinished: (callback: () => void) => void;
  // How loud Aria is right now, from 0 to 1.
  level: () => number;
  close: () => void;
}

// Plays Aria's voice. Audio arrives faster than it is spoken, so each piece
// is scheduled to start exactly when the previous one ends.
export function createPlayer(): Player {
  const context = new AudioContext({ sampleRate: VOICE_SAMPLE_RATE });
  const meter = context.createAnalyser();
  meter.fftSize = 512;
  meter.connect(context.destination);
  const heard = new Float32Array(meter.fftSize);
  const playing = new Set<AudioBufferSourceNode>();
  let nextStart = 0;
  let finished: (() => void) | null = null;

  const checkFinished = () => {
    if (playing.size > 0 || !finished) return;
    const callback = finished;
    finished = null;
    callback();
  };

  return {
    play(pcm) {
      const samples = new Int16Array(pcm);
      const buffer = context.createBuffer(1, samples.length, VOICE_SAMPLE_RATE);
      const channel = buffer.getChannelData(0);
      samples.forEach((sample, index) => (channel[index] = sample / 32768));

      const source = context.createBufferSource();
      source.buffer = buffer;
      source.connect(meter);
      source.onended = () => {
        playing.delete(source);
        checkFinished();
      };
      playing.add(source);
      nextStart = Math.max(nextStart, context.currentTime + START_DELAY_S);
      source.start(nextStart);
      nextStart += buffer.duration;
    },
    stop() {
      finished = null;
      nextStart = 0;
      for (const source of playing) {
        source.onended = null;
        source.stop();
      }
      playing.clear();
    },
    onceFinished(callback) {
      finished = callback;
      checkFinished();
    },
    level() {
      meter.getFloatTimeDomainData(heard);
      const average = Math.sqrt(heard.reduce((sum, sample) => sum + sample * sample, 0) / heard.length);
      return Math.min(1, average * 5); // Speech averages about 0.1 to 0.2.
    },
    close() {
      void context.close();
    },
  };
}
