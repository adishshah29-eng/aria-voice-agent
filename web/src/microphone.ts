import { MIC_SAMPLE_RATE } from '../../shared/types.ts';

export interface Microphone {
  stop: () => void;
}

interface MicrophoneEvents {
  onAudio: (pcm: ArrayBuffer) => void;
  onLost: () => void; // Unplugged, or permission was taken away.
  onMuted: (muted: boolean) => void; // Muted by the computer or a headset button.
}

// Asks for the microphone and passes on each chunk of audio.
export async function openMicrophone(events: MicrophoneEvents): Promise<Microphone> {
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
    processor.port.onmessage = (event: MessageEvent<ArrayBuffer>) => events.onAudio(event.data);
    context.createMediaStreamSource(stream).connect(processor);
    for (const track of stream.getAudioTracks()) {
      track.onended = events.onLost; // Not triggered by our own stop().
      track.onmute = () => events.onMuted(true);
      track.onunmute = () => events.onMuted(false);
      if (track.muted) events.onMuted(true);
    }
    return { stop };
  } catch (error) {
    stop();
    throw error;
  }
}

export function microphoneErrorMessage(error: unknown): string {
  const name = error instanceof DOMException ? error.name : '';
  if (name === 'NotAllowedError') {
    // Windows and macOS can block the microphone for the whole browser.
    if (/system/i.test((error as DOMException).message)) {
      return "Your computer is blocking the microphone for this browser. Allow it in your computer's privacy settings, then start the call again.";
    }
    return 'Microphone access is blocked. Click the icon beside the web address, allow the microphone, then start the call again.';
  }
  if (name === 'NotSupportedError') {
    return 'This browser cannot use the microphone here. Open this page in the latest version of Chrome.';
  }
  if (name === 'NotFoundError') return 'No microphone was found. Connect one, then start the call again.';
  if (name === 'NotReadableError') return 'Your microphone is being used by another app. Close it, then start the call again.';
  return 'The microphone could not be started. Please check it and try again.';
}
