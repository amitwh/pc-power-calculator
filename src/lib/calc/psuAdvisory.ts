import type { Component } from '@/types/component';

export type AdvisoryStatus = 'ok' | 'info' | 'warn';

export interface PsuAdvisory {
  id: string;
  label: string;
  detail: string;
  status: AdvisoryStatus;
}

export interface PsuAdvisoryInput {
  components: Component[];
  /** Selected PSU rated wattage, or null when no PSU is chosen. */
  psuWattageW: number | null;
  /** Component-side (DC) peak draw — the load the PSU must supply. */
  peakComponentDrawW: number;
  /** Smallest standard PSU size for this draw (headroom already included). */
  recommendedPsuW: number;
}

/**
 * Advisory checks for the power supply: load headroom, transient-spike
 * guidance for high-wattage GPUs, and a connector checklist.
 *
 * The catalog does not carry per-model connector inventories or ATX 3.x
 * certification, so connector items are explicit "check your PSU label / GPU
 * spec sheet" advisories rather than a pass/fail claim.
 */
export function psuAdvisories(input: PsuAdvisoryInput): PsuAdvisory[] {
  const { components, psuWattageW, peakComponentDrawW, recommendedPsuW } = input;
  const items: PsuAdvisory[] = [];

  if (psuWattageW == null || psuWattageW <= 0) {
    items.push({
      id: 'psu-missing',
      label: 'No PSU selected',
      detail: `Pick a PSU of at least ${recommendedPsuW} W to check headroom and connectors.`,
      status: 'info',
    });
  } else {
    const loadPct = (peakComponentDrawW / psuWattageW) * 100;
    if (loadPct > 100) {
      items.push({
        id: 'psu-over',
        label: 'PSU is undersized for peak draw',
        detail: `Peak component draw is ${Math.round(peakComponentDrawW)} W against a ${psuWattageW} W supply (${Math.round(loadPct)}%). Choose at least ${recommendedPsuW} W.`,
        status: 'warn',
      });
    } else if (loadPct > 80) {
      items.push({
        id: 'psu-headroom',
        label: 'Low PSU headroom',
        detail: `Peak draw is ${Math.round(loadPct)}% of the ${psuWattageW} W rating. ${recommendedPsuW} W or more leaves room for spikes and efficiency.`,
        status: 'warn',
      });
    } else {
      items.push({
        id: 'psu-headroom-ok',
        label: 'PSU headroom looks adequate',
        detail: `Peak component draw is ${Math.round(peakComponentDrawW)} W (${Math.round(loadPct)}% of ${psuWattageW} W).`,
        status: 'ok',
      });
    }
  }

  const gpu = components.find((c) => c.category === 'gpu');
  const gpuTdp = gpu?.tdp_w ?? 0;
  if (gpuTdp >= 300) {
    items.push({
      id: 'gpu-transient',
      label: 'High-wattage GPU: check transient handling',
      detail:
        'Cards rated 300 W and above can spike well above their TDP for microseconds. Prefer an ATX 3.0/3.1 supply or one reviewed for transient spikes, and use the correct 12V-2×6 / multiple PCIe cables (no splitters).',
      status: 'info',
    });
  }

  const cpu = components.find((c) => c.category === 'cpu');
  const cpuTdp = cpu?.tdp_w ?? 0;
  const motherboard = components.find((c) => c.category === 'motherboard');
  if (cpu || motherboard) {
    const eps = cpuTdp >= 170 ? '2× EPS 8-pin (8+8 or 8+4) recommended' : '1× EPS 8-pin (4+4)';
    items.push({
      id: 'conn-motherboard',
      label: 'Motherboard power',
      detail: `24-pin ATX main power and ${eps} for the CPU.`,
      status: 'info',
    });
  }

  if (gpu) {
    let detail: string;
    if (gpuTdp >= 300) {
      detail =
        '3× PCIe 8-pin or 1× 12V-2×6 (12VHPWR) depending on the card — check your GPU spec sheet and use dedicated cables.';
    } else if (gpuTdp >= 150) {
      detail = '2× PCIe 8-pin (or 1× 12V-2×6 on newer cards) — check your GPU spec sheet.';
    } else if (gpuTdp >= 75) {
      detail = '1× PCIe 6-pin or 8-pin — check your GPU spec sheet.';
    } else {
      detail = 'Slot-powered (75 W or below) — no auxiliary PCIe cable needed.';
    }
    items.push({
      id: 'conn-gpu',
      label: 'GPU power connectors',
      detail,
      status: 'info',
    });
  }

  const sataDrives = components.filter(
    (c) => c.category === 'storage' && String(c.specs.type ?? '').toLowerCase().includes('sata'),
  ).length;
  if (sataDrives > 0) {
    items.push({
      id: 'conn-sata',
      label: 'Storage power',
      detail: `${sataDrives}× SATA power connector${sataDrives === 1 ? '' : 's'} for the selected SATA drive${sataDrives === 1 ? '' : 's'}.`,
      status: 'info',
    });
  }

  return items;
}
