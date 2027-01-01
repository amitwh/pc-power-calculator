import powerProfiles from '@/data/power_profiles.json';
import type { CpuPowerConfig } from '@/types/build';

/** AMD's stock package-power ratio: PPT = 1.35 × TDP on AM4/AM5. */
export const AMD_PBO_HEADROOM = 1.35;

/**
 * Intel's Maximum Turbo Power (PL2/MTP) is roughly twice Processor Base Power
 * on current K-series parts (e.g. 125 W PBP / 253 W MTP).
 */
export const INTEL_TURBO_HEADROOM = 2;

const CPU_IDLE_FRACTION =
  (powerProfiles.idleRatios as { desktop_cpu?: { idle_fraction_of_tdp?: number } }).desktop_cpu
    ?.idle_fraction_of_tdp ?? 0.15;

export interface AmdPowerLimits {
  /** Package Power Tracking, W (total socket power ceiling). */
  pptW: number;
  /** Thermal Design Current, A (sustained current ceiling). */
  tdcA: number;
  /** Electrical Design Current, A (short-burst current ceiling). */
  edcA: number;
}

interface AmdTier extends AmdPowerLimits {
  tdpW: number;
}

/**
 * Standard AMD stock limits at the socket (AMD CBS / HWiNFO defaults).
 * AM4 and AM5 differ mainly on TDC/EDC; both use PPT = 1.35 × TDP.
 * Tiers cover 35, 45, 65, 95, 105, 110, 120, 125 and 170 W parts plus the
 * Threadripper 280/350 W classes; anything between is interpolated.
 */
const AM4_TIERS: ReadonlyArray<AmdTier> = [
  { tdpW: 35, pptW: 47, tdcA: 45, edcA: 70 },
  { tdpW: 45, pptW: 61, tdcA: 42, edcA: 62 },
  { tdpW: 65, pptW: 88, tdcA: 60, edcA: 90 },
  { tdpW: 95, pptW: 128, tdcA: 90, edcA: 140 },
  { tdpW: 105, pptW: 142, tdcA: 95, edcA: 140 },
];

const AM5_TIERS: ReadonlyArray<AmdTier> = [
  { tdpW: 45, pptW: 61, tdcA: 50, edcA: 100 },
  { tdpW: 65, pptW: 88, tdcA: 75, edcA: 150 },
  { tdpW: 95, pptW: 128, tdcA: 100, edcA: 162 },
  { tdpW: 105, pptW: 142, tdcA: 110, edcA: 170 },
  { tdpW: 110, pptW: 149, tdcA: 115, edcA: 175 },
  { tdpW: 120, pptW: 162, tdcA: 120, edcA: 180 },
  { tdpW: 125, pptW: 169, tdcA: 127, edcA: 190 },
  { tdpW: 170, pptW: 230, tdcA: 160, edcA: 225 },
  { tdpW: 280, pptW: 378, tdcA: 264, edcA: 371 },
  { tdpW: 350, pptW: 473, tdcA: 330, edcA: 463 },
];

function scaleTier(tier: AmdTier, tdpW: number): AmdPowerLimits {
  const scale = tier.tdpW > 0 ? Math.max(0, tdpW) / tier.tdpW : 0;
  return {
    pptW: Math.round(tier.pptW * scale),
    tdcA: Math.round(tier.tdcA * scale),
    edcA: Math.round(tier.edcA * scale),
  };
}

function interpolateTiers(tiers: ReadonlyArray<AmdTier>, tdpW: number): AmdPowerLimits {
  const tdp = Math.max(0, tdpW);
  const first = tiers[0];
  const last = tiers[tiers.length - 1];
  if (tdp <= first.tdpW) return scaleTier(first, tdp);
  if (tdp >= last.tdpW) return scaleTier(last, tdp);
  for (let i = 0; i < tiers.length - 1; i++) {
    const a = tiers[i];
    const b = tiers[i + 1];
    if (tdp >= a.tdpW && tdp <= b.tdpW) {
      const t = (tdp - a.tdpW) / (b.tdpW - a.tdpW);
      return {
        pptW: Math.round(a.pptW + (b.pptW - a.pptW) * t),
        tdcA: Math.round(a.tdcA + (b.tdcA - a.tdcA) * t),
        edcA: Math.round(a.edcA + (b.edcA - a.edcA) * t),
      };
    }
  }
  return scaleTier(last, tdp);
}

/**
 * Default PPT / TDC / EDC for a rated TDP, before any user adjustment.
 * Socket-aware where known (AM4 vs AM5); other sockets use the AM5 table.
 */
export function stockAmdLimits(tdpW: number, socket?: string): AmdPowerLimits {
  const socketName = (socket ?? '').trim().toUpperCase();
  return interpolateTiers(socketName === 'AM4' ? AM4_TIERS : AM5_TIERS, tdpW);
}

/**
 * Whether an AMD CPU exposes Precision Boost Overdrive controls.
 *
 * Ryzen 3000 series onward supports PBO, except the Zen+ based 3000G-series
 * APUs (3200G/3400G and their GE variants), which reuse the older core.
 * Older Ryzen 1000/2000 series and non-Ryzen parts are excluded.
 */
export function supportsAmdPbo(model: string | undefined): boolean {
  if (!model || !/\bryzen\b/i.test(model)) return false;
  if (/\b3[24]00GE?\b/i.test(model)) return false;
  const match = model.match(/\b(\d{3,4})(?!\d)/);
  if (!match) return false;
  return Number(match[1]) >= 3000;
}

/**
 * Effective package power ceiling (W) for an AMD CPU from PPT, TDC and EDC.
 *
 * PPT is already watts. TDC and EDC are amps, so they are converted at the
 * CPU's nominal voltage (stock PPT ÷ stock TDC) before taking the tightest of
 * the three limits — raising PPT alone does nothing if TDC stays at stock.
 */
export function amdPowerLimitW(
  tdpW: number,
  config: CpuPowerConfig | undefined,
  socket?: string,
): number {
  const stock = stockAmdLimits(tdpW, socket);
  const ppt = config?.amd_ppt_w ?? stock.pptW;
  const tdc = config?.amd_tdc_a ?? stock.tdcA;
  const edc = config?.amd_edc_a ?? stock.edcA;
  const nominalVoltage = stock.tdcA > 0 ? stock.pptW / stock.tdcA : 1.2;
  return Math.max(0, Math.min(ppt, tdc * nominalVoltage, edc * nominalVoltage));
}

/** Multiplier on the above-idle part of a CPU's power curve for its mode. */
function factorForLimit(tdpW: number, limitW: number): number {
  if (!(tdpW > 0)) return 1;
  const idle = CPU_IDLE_FRACTION * tdpW;
  const span = tdpW - idle;
  if (!(span > 0)) return 1;
  return Math.max(0, (limitW - idle) / span);
}

/**
 * Multiplier on the active portion of a CPU's power curve for the chosen power
 * mode. Idle draw is deliberately left untouched — PBO and PL2 change the
 * boost ceiling, not what the chip draws sitting at the desktop.
 */
export function cpuPowerFactor(
  brand: string | undefined | null,
  config: CpuPowerConfig | undefined,
  tdpW: number | null | undefined,
  socket?: string,
): number {
  if (!config || !(typeof tdpW === 'number' && tdpW > 0)) return 1;
  const normalized = (brand ?? '').trim().toLowerCase();
  if (normalized === 'amd' && config.pbo) {
    return factorForLimit(tdpW, amdPowerLimitW(tdpW, config, socket));
  }
  if (normalized === 'intel' && config.intel_pl2) {
    return factorForLimit(tdpW, tdpW * INTEL_TURBO_HEADROOM);
  }
  return 1;
}
