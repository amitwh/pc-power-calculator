/// <reference types="vitest/globals" />
/// <reference types="@testing-library/jest-dom/vitest" />
import { describe, expect, test, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { CompareRadarCard } from '@/components/compare/CompareRadarCard';
import type { BuildConfig } from '@/types/build';

vi.mock('@/components/charts/PerformanceRadar', () => ({
  PerformanceRadar: () => <div data-testid="performance-radar" />,
}));

function makeBuild(id: string, name: string, cpu: string): BuildConfig {
  return {
    id,
    name,
    components: { cpu },
    tdpOverrides: {},
    schedule: [{ workload_id: 'office', hours_per_day: 8 }],
    location: { country_iso2: 'IN' },
  };
}

const amd = makeBuild('a', 'AMD gaming rig', 'cpu-amd-ryzen-7-7800x3d');
const intel = makeBuild('b', 'Intel workstation', 'cpu-intel-i9-14900k');

describe('CompareRadarCard', () => {
  test('renders the heading, both system names and their scores and basis', () => {
    render(<CompareRadarCard builds={[amd, intel]} />);

    expect(screen.getByRole('heading', { name: /Performance radar/i })).toBeInTheDocument();
    expect(screen.getByRole('columnheader', { name: /A · AMD gaming rig/ })).toBeInTheDocument();
    expect(screen.getByRole('columnheader', { name: /B · Intel workstation/ })).toBeInTheDocument();
    expect(screen.getByText(/8 cores · 16 threads/)).toBeInTheDocument();
    expect(screen.getByText(/24 cores · 32 threads/)).toBeInTheDocument();
    expect(screen.getAllByText('50/100').length).toBeGreaterThan(0);
    expect(screen.getAllByText('100/100').length).toBeGreaterThan(0);
  });

  test('returns null with fewer than two builds', () => {
    const { container } = render(<CompareRadarCard builds={[amd]} />);
    expect(container).toBeEmptyDOMElement();
  });

  test('returns null when neither build has selected parts', () => {
    const emptyA: BuildConfig = { ...amd, components: {} };
    const emptyB: BuildConfig = { ...intel, components: {} };
    const { container } = render(<CompareRadarCard builds={[emptyA, emptyB]} />);
    expect(container).toBeEmptyDOMElement();
  });
});
