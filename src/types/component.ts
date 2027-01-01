export type ComponentCategory =
  | 'cpu' | 'gpu' | 'ram' | 'storage' | 'motherboard'
  | 'psu' | 'cooler' | 'monitor' | 'add_in_card'
  | 'optical_drive' | 'ups' | 'peripheral' | 'fan';

/** 'none' = pre-80 PLUS generic units (typical for early-2000s supplies). */
export type PsuEfficiencyRating =
  | 'none' | '80-plus' | 'bronze' | 'silver' | 'gold' | 'platinum' | 'titanium';

export interface Component {
  id: string;
  category: ComponentCategory;
  brand: string;
  model: string;
  releaseYear: number;
  tdp_w: number | null;
  specs: Record<string, string | number | boolean>;
  /**
   * Build-time CPU-only multiplier on the active (above-idle) portion of the
   * power curve. Set by `resolveBuildComponents` for AMD PBO / Intel turbo
   * mode; catalog entries never carry it.
   */
  active_power_factor?: number;
  source: string;
  addedAt: string;
}
