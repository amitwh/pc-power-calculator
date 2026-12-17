import { Monitor, Moon, Sun } from 'lucide-react';
import { cycleThemePref, useTheme } from '@/hooks/useTheme';

const ICON = { light: Sun, dark: Moon, system: Monitor } as const;
const LABEL = { light: 'light', dark: 'dark', system: 'system' } as const;

/**
 * Cycles the theme preference light → dark → system. The choice persists in
 * localStorage and every mounted instance stays in sync through useTheme's
 * shared listener set.
 */
export function ThemeToggle({ className = '' }: { className?: string }) {
  const { pref, next } = useTheme();
  const Icon = ICON[pref];
  return (
    <button
      type="button"
      onClick={cycleThemePref}
      aria-label={`Theme: ${LABEL[pref]}. Switch to ${LABEL[next]}`}
      title={`Theme: ${LABEL[pref]} (click for ${LABEL[next]})`}
      className={`inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-gray-600 transition-colors hover:bg-brand/10 hover:text-brand-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40 focus-visible:ring-offset-2 focus-visible:ring-offset-white dark:text-gray-300 dark:hover:bg-brand/15 dark:hover:text-brand-light dark:focus-visible:ring-offset-gray-950 ${className}`}
    >
      <Icon aria-hidden className="h-4 w-4" />
    </button>
  );
}
