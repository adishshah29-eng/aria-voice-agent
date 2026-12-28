import { useEffect } from 'react';
import { LANGUAGES, MAX_INSTRUCTIONS, REPLY_LENGTHS, SPEED, TONES, VOICES, type Settings } from '../../shared/settings.ts';
import { useVoicePreview } from './useVoicePreview.ts';

interface Props {
  settings: Settings;
  onCall: boolean;
  onChange: (update: Partial<Settings>) => void;
  onReset: () => void;
}

export function ControlPanel({ settings, onCall, onChange, onReset }: Props) {
  const { playing, previewError, play, stop } = useVoicePreview();

  // A preview would be picked up by the microphone and heard as the customer.
  useEffect(() => {
    if (onCall) stop();
  }, [onCall]);

  return (
    <section className="controls" aria-label="Control panel">
      <h2>How Aria speaks</h2>
      <p>
        {onCall
          ? "Changes apply from Aria's next reply."
          : 'Changes are saved automatically. You can also change them during a call.'}
      </p>

      <label className="field">
        <span>
          Speed: <output>{settings.speed.toFixed(2)}x</output>
        </span>
        <input
          type="range"
          min={SPEED.min}
          max={SPEED.max}
          step={SPEED.step}
          value={settings.speed}
          onChange={(event) => onChange({ speed: Number(event.target.value) })}
        />
      </label>

      <Choices label="Tone" options={TONES} value={settings.tone} onChange={(tone) => onChange({ tone })} />

      <Choices label="Voice" options={VOICES} value={settings.voice} onChange={(voice) => onChange({ voice })}>
        {({ id, name }) => (
          <button
            type="button"
            className="text-button"
            disabled={onCall}
            aria-label={playing === id ? `Stop ${name}` : `Preview ${name}`}
            onClick={() => (playing === id ? stop() : play(id, settings.speed))}
          >
            {playing === id ? 'Stop' : 'Preview'}
          </button>
        )}
      </Choices>
      {onCall && <small>Previews are available when you are not on a call.</small>}
      {previewError && <p role="alert">{previewError}</p>}

      <Choices label="Language" options={LANGUAGES} value={settings.language} onChange={(language) => onChange({ language })} />

      <Choices
        label="Reply length"
        options={REPLY_LENGTHS}
        value={settings.replyLength}
        onChange={(replyLength) => onChange({ replyLength })}
      />

      <label className="field">
        <span>Custom instructions</span>
        <textarea
          rows={3}
          maxLength={MAX_INSTRUCTIONS}
          placeholder="For example: Mention our Diwali offer, 10% off with code GLOW10."
          value={settings.instructions}
          onChange={(event) => onChange({ instructions: event.target.value })}
        />
        <small>
          Brand policies always come first. {settings.instructions.length}/{MAX_INSTRUCTIONS}
        </small>
      </label>

      <button type="button" className="text-button" onClick={onReset}>Reset to default</button>
    </section>
  );
}

interface Option<Id extends string> {
  id: Id;
  name: string;
}

interface ChoicesProps<Id extends string> {
  label: string;
  options: readonly Option<Id>[];
  value: Id;
  onChange: (id: Id) => void;
  children?: (option: Option<Id>) => React.ReactNode; // Anything extra to show beside an option.
}

// One setting where exactly one option can be chosen.
function Choices<Id extends string>({ label, options, value, onChange, children }: ChoicesProps<Id>) {
  return (
    <fieldset>
      <legend>{label}</legend>
      <div className="choices">
        {options.map((option) => (
          <span key={option.id} className="choice">
            <label>
              <input type="radio" name={label} checked={option.id === value} onChange={() => onChange(option.id)} />
              <span>{option.name}</span>
            </label>
            {children?.(option)}
          </span>
        ))}
      </div>
    </fieldset>
  );
}
