import { gradeOf, type CallDetails } from '../../shared/types.ts';

interface Props {
  details: CallDetails | null;
  onOpen: () => void;
}

// The result of the call that just ended. The full record is one click away.
export function AfterCall({ details, onOpen }: Props) {
  const quality = details?.quality;
  return (
    <section className="after" aria-label="Call result" aria-live="polite">
      <div>
        <h2>Call saved</h2>
        <p>
          {(!details || details.summaryState === 'pending') && 'Writing the summary and checking the quality...'}
          {details?.summaryState === 'failed' && 'The summary could not be written, but the rest of the call was saved.'}
          {details?.summaryState === 'ready' && details.record.call_summary}
        </p>
        <button type="button" className="text-button" onClick={onOpen}>See the full record</button>
      </div>
      {quality && (
        <p className="score">
          <strong>{quality.total}</strong> out of 100, {gradeOf(quality.total).toLowerCase()}
        </p>
      )}
    </section>
  );
}
