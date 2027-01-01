/// <reference types="vitest/globals" />
/// <reference types="@testing-library/jest-dom/vitest" />
import { beforeEach, describe, expect, test } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MeasuredCard } from '@/components/calculator/MeasuredCard';
import { useBuildStore } from '@/store/buildStore';

beforeEach(() => {
  localStorage.clear();
  useBuildStore.getState().resetAll();
});

describe('MeasuredCard CSV import', () => {
  test('imports a smart-plug CSV, previews stats and applies them to the build', async () => {
    const user = userEvent.setup();
    render(<MeasuredCard />);

    const input = screen.getByLabelText('Import smart-plug CSV');
    const file = new File(['watts\n80\n120\n160\n'], 'plug.csv', { type: 'text/csv' });
    await user.upload(input, file);

    await waitFor(() => expect(screen.getByText(/3 samples/i)).toBeInTheDocument());
    expect(screen.getByText(/idle 80 W/i)).toBeInTheDocument();
    expect(screen.getByText(/average 120 W/i)).toBeInTheDocument();
    expect(screen.getByText(/full load 160 W/i)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /Apply readings/i }));
    const measured = useBuildStore.getState().builds[0].measured;
    expect(measured).toEqual({ idle_w: 80, load_w: 160, avg_w: 120 });
  });

  test('Average hint explains converting a meter kWh reading to watts', () => {
    render(<MeasuredCard />);
    const hint = screen.getByLabelText('Average').getAttribute('title') ?? '';
    expect(hint).toContain("Subtract the meter's starting kWh from its ending kWh");
    expect(hint).toContain('multiply by 1,000');
    expect(hint).toContain('3.36 kWh over 168 hours is 20 W');
    expect(hint).toContain('Include the hours the PC was off');
  });

  test('shows an error for a CSV without numeric readings', async () => {
    const user = userEvent.setup();
    render(<MeasuredCard />);
    const file = new File(['hello\nworld\n'], 'bad.csv', { type: 'text/csv' });
    await user.upload(screen.getByLabelText('Import smart-plug CSV'), file);
    await waitFor(() =>
      expect(screen.getByRole('alert')).toHaveTextContent(/No watt readings found/i),
    );
  });
});
