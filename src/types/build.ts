import type { WorkloadSchedule } from './workload';

/**
 * What the machine is *for*. These are the industry's own terms: a NAS is a
 * storage appliance, a hypervisor host is a home lab, a "web server" is an
 * application host, and an AI workstation is not the same thing as a gaming PC
 * with a big GPU.
 */
export type BuildCategory =
  | 'general'
  | 'gaming'
  | 'content'
  | 'workstation'
  | 'ai'
  | 'homelab'
  | 'nas'
  | 'web'
  | 'database';

export interface BuildComponents {
  cpu?: string;
  gpu?: string;
  ram?: string[];
  storage?: string[];
  motherboard?: string;
  psu?: string;
  cooler?: string;
  monitors?: string[];
  add_in_cards?: string[];
  optical_drives?: string[];
  ups?: string;
  peripherals?: string[];
  /** Individual case fans (in addition to / instead of the case_fans count). */
  fans?: string[];
}

/**
 * Per-build TDP overrides. Keyed by the component id (for peripherals) or by
 * the slot name (for single-instance slots like `cpu`, `gpu`, `motherboard`,
 * `psu`, `cooler`, `ups`). When present, the calc engine uses the override
 * value instead of the component's `tdp_w`.
 */
export type TdpOverrides = Record<string, number>;

/** CPU/GPU overclock, modeled as extra TDP on top of the part's rated power. */
export interface Overclock {
  cpu_pct: number;
  gpu_pct: number;
}

/**
 * Unit count per selected component id (e.g. 2× the same GPU, 4× one RAM
 * stick). Ids absent from the map count as 1. Values are clamped to 1–999.
 */
export type ComponentQuantities = Record<string, number>;

/**
 * Wall readings the owner took themselves. Everything the calculator predicts
 * is a model of a machine; these are the numbers a smart plug actually shows,
 * so they let the page say how far off it is. All at the wall (AC), in watts.
 */
export interface MeasuredReadings {
  /** Wall draw while the machine is on but idle, W. */
  idle_w?: number | null;
  /** Wall draw at full load, W. */
  load_w?: number | null;
  /** Wall draw averaged over a full day (24 h), W. */
  avg_w?: number | null;
}

/**
 * CPU power-limit behaviour beyond the catalog's rated TDP.
 *
 * AMD: PBO off caps the CPU at its rated TDP; PBO on uses the PPT / TDC / EDC
 * package limits (standard values derived from TDP by default, adjustable).
 * Intel: false/absent caps sustained power at the rated Processor Base Power
 * (PL1); true allows the Maximum Turbo Power / PL2 headroom (modelled at 2×
 * rated TDP).
 */
export interface CpuPowerConfig {
  /** AMD only: Precision Boost Overdrive on/off. */
  pbo?: boolean;
  /** AMD PBO overrides; absent = standard PPT/TDC/EDC for the CPU's TDP. */
  amd_ppt_w?: number;
  amd_tdc_a?: number;
  amd_edc_a?: number;
  /** Intel only: true = PL2/MTP turbo headroom; absent = PL1 rated TDP. */
  intel_pl2?: boolean;
}

export interface BuildConfig {
  id: string;
  name: string;
  /** Optional purpose tag — drives the chip emoji + summary tile icon. */
  category?: BuildCategory;
  components: BuildComponents;
  tdpOverrides: TdpOverrides;
  /** Per-component unit multipliers; see {@link ComponentQuantities}. */
  quantities?: ComponentQuantities;
  /** CPU/GPU overclock percentages (0 = stock). Optional for pre-v2 persisted builds. */
  overclock?: Overclock;
  /** AMD PBO / Intel PL1-vs-turbo power limit choice; absent = rated TDP. */
  cpu_power?: CpuPowerConfig;
  /** Case fan count (each modeled as a constant 2 W draw). */
  case_fans?: number;
  /**
   * Hours per day the machine is powered on but not running a scheduled
   * workload. Clipped to the day's remaining hours. Absent → 0.
   */
  idle_hours_per_day?: number;
  schedule: WorkloadSchedule[];
  location: { country_iso2: string; subdivision_code?: string; manual_rate_override?: number };
  currency_override?: string;
  /** Optional real-world wall readings; see {@link MeasuredReadings}. */
  measured?: MeasuredReadings;
}

export type ComponentSlot = keyof BuildComponents | 'ram' | 'storage' | 'monitor' | 'add_in_card' | 'optical_drive' | 'peripheral';
// (ram/storage/monitors etc. accept arrays; the store handles array vs single-slot semantics separately.)
