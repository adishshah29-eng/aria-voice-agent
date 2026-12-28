import { useRef, type KeyboardEvent, type ReactNode } from 'react';

export interface Tab<Id extends string> {
  id: Id;
  name: string;
  content: ReactNode;
}

interface Props<Id extends string> {
  tabs: Tab<Id>[];
  open: Id;
  onOpen: (id: Id) => void;
}

// One panel at a time. Hidden panels stay mounted, so nothing typed or scrolled is lost.
export function Tabs<Id extends string>({ tabs, open, onOpen }: Props<Id>) {
  const buttons = useRef<(HTMLButtonElement | null)[]>([]);

  function moveWithArrows(event: KeyboardEvent, index: number) {
    const step = event.key === 'ArrowRight' ? 1 : event.key === 'ArrowLeft' ? -1 : 0;
    if (!step) return;
    event.preventDefault();
    const next = (index + step + tabs.length) % tabs.length;
    onOpen(tabs[next]!.id);
    buttons.current[next]?.focus();
  }

  return (
    <div className="work">
      <div className="tabs" role="tablist" aria-label="Call desk">
        {tabs.map(({ id, name }, index) => (
          <button
            key={id}
            ref={(button) => { buttons.current[index] = button; }}
            type="button"
            role="tab"
            id={`tab-${id}`}
            aria-controls={`panel-${id}`}
            aria-selected={id === open}
            tabIndex={id === open ? 0 : -1}
            onClick={() => onOpen(id)}
            onKeyDown={(event) => moveWithArrows(event, index)}
          >
            {name}
          </button>
        ))}
      </div>
      {tabs.map(({ id, content }) => (
        <div key={id} className="panel" role="tabpanel" id={`panel-${id}`} aria-labelledby={`tab-${id}`} hidden={id !== open}>
          {content}
        </div>
      ))}
    </div>
  );
}
