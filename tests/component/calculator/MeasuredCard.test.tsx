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

  test('each reading shows its own visible hint, and the kWh example appears once', () => {
    render(<MeasuredCard />);
    expect(screen.getByText(/Wall draw while the PC is on but idle/)).toBeInTheDocument();
    expect(screen.getByText(/Sustained wall draw during a heavy workload/)).toBeInTheDocument();
    expect(screen.getByText(/Wall draw averaged across all 24 hours/)).toBeInTheDocument();
    expect(screen.getAllByText(/3\.36 kWh/)).toHaveLength(1);
  });

  test('converts meter start/end kWh and hours into Average watts', async () => {
    const user = userEvent.setup();
    render(<MeasuredCard />);
    await user.type(screen.getByLabelText('Start (kWh)'), '100');
    await user.type(screen.getByLabelText('End (kWh)'), '103.36');
    await user.type(screen.getByLabelText('Elapsed hours'), '168');
    expect(screen.getByText('20 W')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /Use as Average/i }));
    expect(useBuildStore.getState().builds[0].measured).toEqual({ avg_w: 20 });
  });

  test('rejects a meter window whose end kWh is not above start kWh', async () => {
    const user = userEvent.setup();
    render(<MeasuredCard />);
    await user.type(screen.getByLabelText('Start (kWh)'), '50');
    await user.type(screen.getByLabelText('End (kWh)'), '40');
    await user.type(screen.getByLabelText('Elapsed hours'), '24');
    expect(screen.getByRole('alert')).toHaveTextContent(/End kWh must be above start kWh/);
    expect(screen.queryByRole('button', { name: /Use as Average/i })).not.toBeInTheDocument();
  });

  test('shows the model wattage beside the comparison percentage', async () => {
    const user = userEvent.setup();
    render(<MeasuredCard />);
    await user.type(screen.getByLabelText('Idle'), '10');
    expect(screen.getByText(/model 4 W · 150% higher/)).toBeInTheDocument();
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
