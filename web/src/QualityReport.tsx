import type { QualityScore } from '../../shared/types.ts';

interface Props {
  quality: QualityScore | null | undefined;
  waiting: boolean;
}

// How well Aria handled the call, with her own words as evidence for every lost mark.
export function QualityReport({ quality, waiting }: Props) {
  return (
    <section className="quality" aria-label="Call quality">
      <h3>Call quality{quality && `: ${quality.total}/100`}</h3>
      {waiting && <p>Checking the call...</p>}
      {!waiting && !quality && <p>This call was not scored.</p>}
      {quality && (
        <>
          <p>
            Accuracy {quality.accuracy}/50, policy {quality.policy}/50
          </p>
          {quality.mistakes.length === 0 && <p>No mistakes found.</p>}
          <ul>
            {quality.mistakes.map((mistake, index) => (
              <li key={index}>
                <blockquote>{mistake.quote}</blockquote>
                <p>
                  <strong>
                    {mistake.type === 'policy' ? 'Policy' : 'Accuracy'}, {mistake.marksLost} marks lost:
                  </strong>{' '}
                  {mistake.reason}
                </p>
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}
