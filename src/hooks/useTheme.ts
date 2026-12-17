import { useEffect, useState } from 'react';

export type ThemePref = 'light' | 'dark' | 'system';
export type ResolvedTheme = 'light' | 'dark';

const STORAGE_KEY = 'pc-power-theme';
const NEXT: Record<ThemePref, ThemePref> = { system: 'light', light: 'dark', dark: 'system' };

type Listener = () => void;
const listeners = new Set<Listener>();
let currentPref: ThemePref = 'system';
let initialized = false;

function isPref(value: unknown): value is ThemePref {
  return value === 'light' || value === 'dark' || value === 'system';
}

function readStored(): ThemePref {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    return isPref(raw) ? raw : 'system';
  } catch {
    return 'system';
  }
}

function systemPrefersDark(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-color-scheme: dark)').matches
  );
}

export function resolveTheme(pref: ThemePref): ResolvedTheme {
  if (pref === 'light' || pref === 'dark') return pref;
  return systemPrefersDark() ? 'dark' : 'light';
}

function applyTheme(): void {
  if (typeof document === 'undefined') return;
  document.documentElement.setAttribute('data-theme', resolveTheme(currentPref));
}

function notify(): void {
  for (const listener of listeners) listener();
}

function ensureInit(): void {
  if (initialized || typeof window === 'undefined') return;
  initialized = true;
  currentPref = readStored();
  applyTheme();
  if (typeof window.matchMedia === 'function') {
    const media = window.matchMedia('(prefers-color-scheme: dark)');
    const onChange = () => {
      if (currentPref !== 'system') return;
      applyTheme();
      notify();
    };
    if (typeof media.addEventListener === 'function') {
      media.addEventListener('change', onChange);
    } else if (typeof media.addListener === 'function') {
      // Safari < 14.
      media.addListener(onChange);
    }
  }
}

export function setThemePref(pref: ThemePref): void {
  currentPref = pref;
  try {
    window.localStorage.setItem(STORAGE_KEY, pref);
  } catch {
    // Private mode / blocked storage: the theme still applies for this visit.
  }
  applyTheme();
  notify();
}

export function cycleThemePref(): void {
  setThemePref(NEXT[currentPref]);
}

/** Test-only: reset the module-level theme state between test cases. */
export function __resetThemeForTests(): void {
  currentPref = 'system';
  initialized = false;
  listeners.clear();
}

export function useTheme(): { pref: ThemePref; resolved: ResolvedTheme; next: ThemePref } {
  // Start at 'system' on both server and first client render so hydration
  // markup matches; the effect then reads the persisted preference.
  const [pref, setPref] = useState<ThemePref>('system');

  useEffect(() => {
    ensureInit();
    const listener = () => setPref(currentPref);
    listeners.add(listener);
    listener();
    return () => {
      listeners.delete(listener);
    };
  }, []);

  return { pref, resolved: resolveTheme(pref), next: NEXT[pref] };
}
