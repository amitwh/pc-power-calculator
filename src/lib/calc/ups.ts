/**
 * UPS sizing and runtime estimates.
 *
 * Runtime is a first-order battery calculation:
 *   minutes = batteryWh × depthOfDischarge × inverterEfficiency / loadW × 60
 *
 * Real runtime depends on battery age, discharge curve and load power factor,
 * so these are estimates to compare options — not a substitute for the
 * manufacturer's runtime table.
 */

export interface UpsRuntimeOptions {
  /** Inverter efficiency, 0–1. Default 0.90 (line-interactive typical). */
  efficiency?: number;
  /** Usable depth of discharge, 0–1. Default 0.80 (lead-acid) or 0.90 (Li-ion). */
  depthOfDischarge?: number;
}

export function upsRuntimeMinutes(
  loadW: number,
  batteryWh: number,
  options: UpsRuntimeOptions = {},
): number | null {
  if (!Number.isFinite(loadW) || loadW <= 0) return null;
  if (!Number.isFinite(batteryWh) || batteryWh <= 0) return null;
  const efficiency = options.efficiency ?? 0.9;
  const dod = options.depthOfDischarge ?? 0.8;
  if (efficiency <= 0 || dod <= 0) return null;
  return ((batteryWh * dod * efficiency) / loadW) * 60;
}

export type UpsLoadStatus = 'ok' | 'warn' | 'over';

export interface UpsSizing {
  capacityW: number | null;
  capacityVa: number | null;
  /** Peak UPS load as a percentage of rated active power (capacity_w). */
  loadPct: number;
  status: UpsLoadStatus;
}

/**
 * Compare the machine's peak wall draw with a UPS's rated output.
 *
 * Above 100% the unit cannot carry the peak; above 80% there is little room
 * for transient spikes or battery aging, so it is flagged as a warning.
 */
export function upsSizing(
  peakWallW: number,
  specs: Record<string, unknown>,
): UpsSizing | null {
  const capacityW = Number(specs.capacity_w ?? specs.wattage_w ?? NaN);
  if (!Number.isFinite(capacityW) || capacityW <= 0) return null;
  const capacityVaRaw = Number(specs.capacity_va ?? NaN);
  const capacityVa = Number.isFinite(capacityVaRaw) && capacityVaRaw > 0 ? capacityVaRaw : null;
  const load = Number.isFinite(peakWallW) && peakWallW > 0 ? peakWallW : 0;
  const loadPct = (load / capacityW) * 100;
  const status: UpsLoadStatus = loadPct > 100 ? 'over' : loadPct > 80 ? 'warn' : 'ok';
  return { capacityW, capacityVa, loadPct, status };
}
