import { MIC_SAMPLE_RATE } from '../../shared/types.ts';

export interface Microphone {
  stop: () => void;
}

// Asks for the microphone and passes each chunk of audio to `onAudio`.
export async function openMicrophone(onAudio: (pcm: ArrayBuffer) => void): Promise<Microphone> {
  if (!navigator.mediaDevices) throw new DOMException('No microphone support', 'NotSupportedError');
  const stream = await navigator.mediaDevices.getUserMedia({
    // Echo cancellation keeps Aria from hearing her own voice.
    audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true, autoGainControl: true },
  });
  const context = new AudioContext({ sampleRate: MIC_SAMPLE_RATE });
  const stop = () => {
    stream.getTracks().forEach((track) => track.stop());
    if (context.state !== 'closed') void context.close();
  };

  try {
    await context.audioWorklet.addModule('/mic-worklet.js');
    const processor = new AudioWorkletNode(context, 'mic-processor', { numberOfOutputs: 0 });
    processor.port.onmessage = (event: MessageEvent<ArrayBuffer>) => onAudio(event.data);
    context.createMediaStreamSource(stream).connect(processor);
    return { stop };
  } catch (error) {
    stop();
    throw error;
  }
}

export function microphoneErrorMessage(error: unknown): string {
  const name = error instanceof DOMException ? error.name : '';
  if (name === 'NotAllowedError') {
    return 'Microphone access is blocked. Allow the microphone for this site in your browser, then start the call again.';
  }
  if (name === 'NotFoundError') return 'No microphone was found. Connect one, then start the call again.';
  if (name === 'NotReadableError') return 'Your microphone is being used by another app. Close it, then start the call again.';
  return 'The microphone could not be started. Please check it and try again.';
}
