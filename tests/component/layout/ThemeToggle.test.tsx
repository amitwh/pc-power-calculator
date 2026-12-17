/// <reference types="vitest/globals" />
/// <reference types="@testing-library/jest-dom/vitest" />
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ThemeToggle } from '@/components/layout/ThemeToggle';
import { __resetThemeForTests } from '@/hooks/useTheme';

function installMatchMedia(initialDark: boolean) {
  let listeners: Array<(event: MediaQueryListEvent) => void> = [];
  const mql = {
    matches: initialDark,
    media: '(prefers-color-scheme: dark)',
    addEventListener: (_type: string, cb: (event: MediaQueryListEvent) => void) => {
      listeners.push(cb);
    },
    removeEventListener: (_type: string, cb: (event: MediaQueryListEvent) => void) => {
      listeners = listeners.filter((l) => l !== cb);
    },
  };
  Object.defineProperty(window, 'matchMedia', {
    writable: true,
    configurable: true,
    value: vi.fn().mockReturnValue(mql),
  });
  return {
    setDark(dark: boolean) {
      mql.matches = dark;
      for (const cb of listeners) cb({ matches: dark, media: mql.media } as MediaQueryListEvent);
    },
  };
}

beforeEach(() => {
  localStorage.clear();
  __resetThemeForTests();
  document.documentElement.removeAttribute('data-theme');
  installMatchMedia(false);
});

afterEach(() => {
  __resetThemeForTests();
});

describe('ThemeToggle', () => {
  test('cycles system → light → dark → system, persists, and sets data-theme', async () => {
    const user = userEvent.setup();
    render(<ThemeToggle />);

    const button = await screen.findByRole('button', { name: /Theme: system/i });
    expect(button).toHaveAttribute('aria-label', 'Theme: system. Switch to light');

    await user.click(button);
    expect(document.documentElement.getAttribute('data-theme')).toBe('light');
    expect(localStorage.getItem('pc-power-theme')).toBe('light');
    expect(button).toHaveAttribute('aria-label', 'Theme: light. Switch to dark');

    await user.click(button);
    expect(document.documentElement.getAttribute('data-theme')).toBe('dark');
    expect(localStorage.getItem('pc-power-theme')).toBe('dark');
    expect(button).toHaveAttribute('aria-label', 'Theme: dark. Switch to system');

    await user.click(button);
    expect(localStorage.getItem('pc-power-theme')).toBe('system');
    // System resolves against the (light) media query.
    expect(document.documentElement.getAttribute('data-theme')).toBe('light');
  });

  test('restores a stored dark preference after mount', async () => {
    localStorage.setItem('pc-power-theme', 'dark');
    render(<ThemeToggle />);
    await waitFor(() =>
      expect(screen.getByRole('button', { name: /Theme: dark/i })).toBeInTheDocument(),
    );
    expect(document.documentElement.getAttribute('data-theme')).toBe('dark');
  });

  test('follows OS colour-scheme changes while in system mode', async () => {
    const media = installMatchMedia(true);
    render(<ThemeToggle />);
    await waitFor(() =>
      expect(screen.getByRole('button', { name: /Theme: system/i })).toBeInTheDocument(),
    );
    expect(document.documentElement.getAttribute('data-theme')).toBe('dark');

    act(() => media.setDark(false));
    expect(document.documentElement.getAttribute('data-theme')).toBe('light');
  });

  test('ignores an invalid stored value and falls back to system', async () => {
    localStorage.setItem('pc-power-theme', 'neon');
    render(<ThemeToggle />);
    const button = await screen.findByRole('button', { name: /Theme: system/i });
    expect(button).toBeInTheDocument();
  });

  test('keeps multiple mounted toggles in sync', async () => {
    const user = userEvent.setup();
    render(
      <>
        <ThemeToggle />
        <ThemeToggle />
      </>,
    );
    const buttons = await screen.findAllByRole('button', { name: /Theme: system/i });
    await user.click(buttons[0]);
    await waitFor(() => {
      const after = screen.getAllByRole('button', { name: /Theme: light/i });
      expect(after).toHaveLength(2);
    });
    expect(document.documentElement.getAttribute('data-theme')).toBe('light');
  });
});
