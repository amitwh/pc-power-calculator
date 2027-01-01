import ReactApexChart from 'react-apexcharts';
import type { ApexOptions } from 'apexcharts';

export interface RadarSeries {
  name: string;
  values: number[];
}

interface Props {
  axes: string[];
  series: RadarSeries[];
  colors?: string[];
  height?: number;
}

export function PerformanceRadar({
  axes,
  series,
  colors = ['#e5461f', '#0b6f96'],
  height = 320,
}: Props) {
  const options: ApexOptions = {
    chart: {
      background: 'transparent',
      fontFamily: "'Inter Variable', system-ui, sans-serif",
      toolbar: { show: false },
      animations: { enabled: false },
    },
    colors,
    xaxis: {
      categories: axes,
      labels: {
        style: { colors: axes.map(() => '#6b7280'), fontSize: '11px' },
      },
    },
    yaxis: { show: false, min: 0, max: 100, tickAmount: 5 },
    plotOptions: {
      radar: {
        size: 130,
        polygons: {
          strokeColors: '#e3e3e3',
          connectorColors: '#e3e3e3',
          fill: { colors: ['transparent'] },
        },
      },
    },
    stroke: { width: 2 },
    fill: { opacity: 0.2 },
    markers: { size: 3 },
    dataLabels: { enabled: false },
    legend: { show: series.length > 1, position: 'bottom' },
    tooltip: {
      y: {
        formatter: (value: number | null) => `${Math.round(value ?? 0)}/100`,
      },
    },
  };

  return (
    <ReactApexChart
      type="radar"
      width="100%"
      height={height}
      options={options}
      series={series.map((s) => ({ name: s.name, data: s.values }))}
    />
  );
}
