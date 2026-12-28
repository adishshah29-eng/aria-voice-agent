import { VOICE_SAMPLE_RATE } from '../../shared/types.ts';

// A tiny gap before a reply starts, so the first pieces of audio play smoothly.
const START_DELAY_S = 0.05;

export interface Player {
  play: (pcm: ArrayBuffer) => void;
  stop: () => void;
  // Runs the callback once everything received so far has been heard.
  onceFinished: (callback: () => void) => void;
  close: () => void;
}

// Plays Aria's voice. Audio arrives faster than it is spoken, so each piece
// is scheduled to start exactly when the previous one ends.
export function createPlayer(): Player {
  const context = new AudioContext({ sampleRate: VOICE_SAMPLE_RATE });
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
      source.connect(context.destination);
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
    close() {
      void context.close();
    },
  };
}
