import { useEffect, useRef, useState } from 'react';
import type { Settings } from '../../shared/settings.ts';

// Plays a short sample of a voice, one at a time.
export function useVoicePreview() {
  const audio = useRef<HTMLAudioElement | null>(null);
  const [playing, setPlaying] = useState<Settings['voice'] | null>(null);
  const [previewError, setPreviewError] = useState<string | null>(null);

  function stop() {
    audio.current?.pause();
    audio.current = null;
    setPlaying(null);
  }

  async function play(voice: Settings['voice'], speed: number) {
    stop();
    setPreviewError(null);
    const sample = new Audio(`/api/voice-preview?${new URLSearchParams({ voice, speed: String(speed) })}`);
    audio.current = sample;
    setPlaying(voice);
    sample.onended = () => {
      if (audio.current === sample) stop();
    };
    try {
      await sample.play();
    } catch {
      if (audio.current !== sample) return; // Stopped on purpose.
      stop();
      setPreviewError('The preview could not be played. Please try again.');
    }
  }

  useEffect(() => () => audio.current?.pause(), []);

  return { playing, previewError, play, stop };
}
