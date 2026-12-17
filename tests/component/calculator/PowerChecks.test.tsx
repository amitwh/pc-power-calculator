/// <reference types="vitest/globals" />
/// <reference types="@testing-library/jest-dom/vitest" />
import { beforeEach, describe, expect, test } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { PowerChecks } from '@/components/calculator/PowerChecks';
import { useBuildStore } from '@/store/buildStore';

beforeEach(() => {
  localStorage.clear();
  useBuildStore.getState().resetAll();
});

describe('PowerChecks', () => {
  test('renders nothing when no PSU or UPS is selected', () => {
    const { container } = render(<PowerChecks />);
    expect(container).toBeEmptyDOMElement();
  });

  test('shows PSU advisories once a PSU is selected', () => {
    useBuildStore.getState().addComponent('psu', 'psu-bequiet-pure-power-11-600w');
    render(<PowerChecks />);
    expect(screen.getByText(/PSU headroom/i)).toBeInTheDocument();
    expect(screen.getByRole('region', { name: /PSU advisories/i })).toBeInTheDocument();
  });

  test('sizes a selected UPS and estimates runtime from battery Wh', async () => {
    const user = userEvent.setup();
    useBuildStore.getState().addComponent('psu', 'psu-bequiet-pure-power-11-600w');
    useBuildStore.getState().addComponent('ups', 'ups-apc-be600m1');
    render(<PowerChecks />);

    expect(screen.getByText(/rated output wattage|rating/i)).toBeInTheDocument();
    const input = screen.getByLabelText(/Battery capacity \(Wh\)/i);
    await user.type(input, '84');
    expect(screen.getByText(/Estimated runtime:/i)).toBeInTheDocument();
  });
});
