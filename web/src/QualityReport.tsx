import { gradeOf, MARKS, type Mistake, type QualityScore } from '../../shared/types.ts';

const PART_NAMES: Record<Mistake['type'], string> = { accuracy: 'Accuracy', policy: 'Policy', help: 'Help', smooth: 'Smoothness' };
const PART_QUESTIONS: Record<Mistake['type'], string> = {
  accuracy: 'Was everything she said true?',
  policy: 'Did she follow the rules?',
  help: 'Did the customer get what they called for?',
  smooth: 'Was it quick, with no repeats or problems?',
};

// Calls scored before help and smoothness were added have two parts of 50 marks.
function partsOf(quality: QualityScore) {
  const isOld = quality.help === undefined;
  return (Object.keys(MARKS) as Mistake['type'][])
    .filter((type) => quality[type] !== undefined)
    .map((type) => ({ type, marks: quality[type]!, outOf: isOld ? 50 : MARKS[type] }));
}

interface Props {
  quality: QualityScore | null | undefined;
  waiting: boolean;
}

// How well Aria handled the call, with her own words as evidence for every lost mark.
export function QualityReport({ quality, waiting }: Props) {
  return (
    <section className="quality" aria-label="Call quality">
      <h3>Call quality{quality && `: ${quality.total}/100, ${gradeOf(quality.total).toLowerCase()}`}</h3>
      {waiting && <p>Checking the call...</p>}
      {!waiting && !quality && <p>This call was not scored.</p>}
      {quality && (
        <>
          <dl className="parts">
            {partsOf(quality).map(({ type, marks, outOf }) => (
              <div key={type}>
                <dt>
                  <strong>{PART_NAMES[type]}</strong> {PART_QUESTIONS[type]}
                </dt>
                <dd>{marks}/{outOf}</dd>
              </div>
            ))}
          </dl>
          {quality.limit && (
            <p>
              The total is held at {quality.limit.max}. {quality.limit.reason}
            </p>
          )}
          {quality.mistakes.length === 0 && <p>No mistakes found.</p>}
          <ul>
            {quality.mistakes.map((mistake, index) => (
              <li key={index}>
                <blockquote>{mistake.quote}</blockquote>
                <p>
                  <strong>
                    {PART_NAMES[mistake.type]}, {mistake.marksLost} marks lost:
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
