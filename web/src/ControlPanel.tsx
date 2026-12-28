import { useEffect } from 'react';
import { LANGUAGES, MAX_INSTRUCTIONS, REPLY_LENGTHS, SPEED, TEMPLATES, TONES, VOICES, type Settings, type TemplateId } from '../../shared/settings.ts';
import { useVoicePreview } from './useVoicePreview.ts';

interface Props {
  settings: Settings;
  onCall: boolean;
  onChange: (update: Partial<Settings>) => void;
  onReset: () => void;
}

export function ControlPanel({ settings, onCall, onChange, onReset }: Props) {
  const { playing, previewError, play, stop } = useVoicePreview();

  const toggleTemplate = (id: TemplateId) =>
    onChange({
      templates: settings.templates.includes(id) ? settings.templates.filter((other) => other !== id) : [...settings.templates, id],
    });

  // A preview would be picked up by the microphone and heard as the customer.
  useEffect(() => {
    if (onCall) stop();
  }, [onCall]);

  return (
    <section className="controls" aria-label="Control panel">
      <header>
        <h2>How Aria speaks</h2>
        <button type="button" className="text-button" onClick={onReset}>Reset</button>
        <p>{onCall ? "Changes apply from Aria's next reply." : 'Changes save by themselves, even during a call.'}</p>
      </header>

      <label className="field speed">
        <span>
          Speed <output>{settings.speed.toFixed(2)}x</output>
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
            className="preview"
            disabled={onCall}
            aria-label={playing === id ? `Stop ${name}` : `Preview ${name}`}
            title={onCall ? 'Previews are available when you are not on a call.' : `Hear ${name}`}
            onClick={() => (playing === id ? stop() : play(id, settings.speed))}
          >
            <svg viewBox="0 0 12 12" aria-hidden="true">
              <path d={playing === id ? 'M2 2h8v8H2z' : 'M2.5 1v10L11 6z'} />
            </svg>
          </button>
        )}
      </Choices>
      {previewError && <p role="alert">{previewError}</p>}

      <Choices label="Language" options={LANGUAGES} value={settings.language} onChange={(language) => onChange({ language })} />

      <Choices
        label="Reply length"
        options={REPLY_LENGTHS}
        value={settings.replyLength}
        onChange={(replyLength) => onChange({ replyLength })}
      />

      <fieldset>
        <legend>Instructions</legend>
        <div className="templates">
          {TEMPLATES.map(({ id, name, text }) => (
            <label key={id} title={text}>
              <input type="checkbox" checked={settings.templates.includes(id)} onChange={() => toggleTemplate(id)} />
              <span>{name}</span>
            </label>
          ))}
        </div>
      </fieldset>

      <label className="field">
        <span>Your own instructions</span>
        <textarea
          rows={2}
          maxLength={MAX_INSTRUCTIONS}
          placeholder="Type anything else Aria should do."
          value={settings.instructions}
          onChange={(event) => onChange({ instructions: event.target.value })}
        />
        <small>
          Brand policies always come first. <span>{settings.instructions.length}/{MAX_INSTRUCTIONS}</span>
        </small>
      </label>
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
          <div key={option.id} className="choice">
            <label>
              <input type="radio" name={label} checked={option.id === value} onChange={() => onChange(option.id)} />
              <span>{option.name}</span>
            </label>
            {children?.(option)}
          </div>
        ))}
      </div>
    </fieldset>
  );
}
