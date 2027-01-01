/// <reference types="vitest/globals" />
/// <reference types="@testing-library/jest-dom/vitest" />
import { beforeEach, describe, expect, test, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { RadarCard } from '@/components/calculator/RadarCard';
import { useBuildStore } from '@/store/buildStore';

vi.mock('@/components/charts/PerformanceRadar', () => ({
  PerformanceRadar: () => <div data-testid="performance-radar" />,
}));

beforeEach(() => {
  localStorage.clear();
  useBuildStore.getState().resetAll();
});

describe('RadarCard', () => {
  test('renders nothing at all when there are no parts', () => {
    const { container } = render(<RadarCard />);
    expect(container).toBeEmptyDOMElement();
  });

  test('shows the heading, score table and raw basis once a part exists', () => {
    useBuildStore.getState().addComponent('cpu', 'cpu-amd-ryzen-7-7800x3d');
    render(<RadarCard />);

    expect(screen.getByRole('heading', { name: /Performance radar/i })).toBeInTheDocument();
    expect(screen.getByText('CPU')).toBeInTheDocument();
    expect(screen.getByText('50/100')).toBeInTheDocument();
    expect(screen.getByText(/16 threads/)).toBeInTheDocument();
    expect(screen.getByText('Memory')).toBeInTheDocument();
    expect(screen.getByText('Storage')).toBeInTheDocument();
  });
});
