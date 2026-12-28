import { useEffect, useRef } from 'react';
import type { TranscriptLine } from './useCall.ts';

const SPEAKERS = { aria: 'Aria', customer: 'You', tool: 'Action' };

export function Transcript({ lines }: { lines: TranscriptLine[] }) {
  const box = useRef<HTMLDivElement>(null);

  // Keep the newest words in view.
  useEffect(() => {
    box.current?.scrollTo({ top: box.current.scrollHeight });
  }, [lines]);

  return (
    <section className="live" aria-label="Transcript">
      <h2>Transcript</h2>
      {lines.length === 0 ? (
        <div className="empty">
          <p>Your conversation with Aria will appear here. You could start with:</p>
          <ul>
            <li>“Where is my order?”</li>
            <li>“Mujhe apna order cancel karna hai.”</li>
            <li>“मेरी क्रीम टूटी हुई आई है।”</li>
          </ul>
        </div>
      ) : (
        <div className="scroll" ref={box} tabIndex={0} role="group" aria-label="Conversation">
          <ol className="transcript">
            {lines.map((line) => (
              <li key={line.id} className={line.speaker === 'tool' ? 'action' : line.interim ? 'interim' : undefined}>
                <strong>{SPEAKERS[line.speaker]}</strong>
                <div>
                  <p>{line.text}</p>
                  <small>
                    <time>{line.time}</time>
                    {line.interrupted && ', interrupted'}
                    {line.responseMs != null && `, replied in ${(line.responseMs / 1000).toFixed(1)}s`}
                  </small>
                </div>
              </li>
            ))}
          </ol>
        </div>
      )}
    </section>
  );
}
