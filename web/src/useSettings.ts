import { useEffect, useState } from 'react';
import { cleanSettings, DEFAULT_SETTINGS, type Settings } from '../../shared/settings.ts';

const STORAGE_KEY = 'aria-settings';

// The control panel's settings, saved in this browser so they survive a refresh.
export function useSettings() {
  const [settings, setSettings] = useState(load);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(settings));
    } catch {
      // Storage can be blocked. The settings still work until the page is refreshed.
    }
  }, [settings]);

  const change = (update: Partial<Settings>) => setSettings((current) => ({ ...current, ...update }));
  const reset = () => setSettings(DEFAULT_SETTINGS);

  return { settings, change, reset };
}

function load(): Settings {
  try {
    return cleanSettings(JSON.parse(localStorage.getItem(STORAGE_KEY) ?? 'null'));
  } catch {
    return DEFAULT_SETTINGS;
  }
}
