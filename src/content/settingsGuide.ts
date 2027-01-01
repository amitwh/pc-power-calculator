/**
 * Plain-language reference for every calculator setting: what it is and what
 * it changes in the estimate. Rendered on the Help page as "What the settings
 * do" alongside the shorter inline hints next to the controls themselves.
 */
export interface SettingItem {
  name: string;
  /** What the control is. */
  what: string;
  /** What selecting/changing it does to the calculation (or output). */
  effect: string;
}

export interface SettingGroup {
  id: string;
  title: string;
  items: SettingItem[];
}

export const SETTINGS_GUIDE: ReadonlyArray<SettingGroup> = [
  {
    id: 'parts',
    title: 'Parts & build',
    items: [
      {
        name: 'Add a part / category filter',
        what: 'Search the catalog for a component and add it to the active build. The category filter narrows the list before you search.',
        effect: 'Every selected part contributes its power model to the build. Adding the same part again increases its quantity instead of creating a duplicate; removing it takes its draw out.',
      },
      {
        name: 'Rated watts (per part)',
        what: 'The watt figure shown on each part row (CPU/GPU “rated watts”, etc.). Click it to type a different number.',
        effect: 'Replaces the catalog’s rated draw for that part, per unit, in every calculation and export. Use it when the real part differs (undervolted, a different board partner, or a figure you trust more). The reset arrow restores the catalog value; suggestions also use the overridden draw.',
      },
      {
        name: 'Quantity + / −',
        what: 'How many identical units of that part the build has (for RAM, storage, monitors, cards, fans and peripherals).',
        effect: 'Each unit is counted separately in draw, peak power, PSU sizing and reports. 4 × 3 W RAM sticks draw 12 W, not 3 W.',
      },
      {
        name: 'CPU overclock / GPU overclock (%)',
        what: 'Extra percentage applied on top of the CPU or GPU’s rated draw (0–50%).',
        effect: 'Scales that part’s whole power model by (1 + %/100) — 10% on a 125 W CPU raises full-load draw from 125 W to 137.5 W and also raises its idle baseline proportionally. It does not simulate performance gains, only the extra power.',
      },
      {
        name: 'AMD PBO / Intel PL1 & PL2',
        what: 'Vendor-specific CPU power-limit control under Advanced. AMD PBO appears for Ryzen 3000-series and newer (except Zen+ 3200G/3400G APUs); Intel PL1/PL2 appears for Intel CPUs.',
        effect: 'AMD PBO off caps at rated TDP; PBO on uses PPT, TDC and EDC limits — prefilled with standard values for the CPU’s TDP class (e.g. 65 W → 88 W / 75 A / 150 A) and editable. The tightest of PPT, TDC and EDC caps full-load draw. Intel PL1 caps at rated TDP; PL2 allows turbo headroom up to 2× rated TDP (MTP). Both leave idle draw unchanged and raise peak draw/PSU sizing accordingly.',
      },
      {
        name: 'Case fans',
        what: 'A count of generic case fans beyond any individual fan models you add from the catalog.',
        effect: 'Each counted fan adds a constant 2 W to component draw at all times the PC is on. Individual catalog fans use their own rated draw instead.',
      },
      {
        name: 'Custom device',
        what: 'A name plus a constant wattage for anything not in the catalog — desk lamp, speakers, router, dock.',
        effect: 'Adds a peripheral drawing exactly the watts you enter, whenever the machine is on (it is not scaled by workload use cases). It can be removed like any other peripheral.',
      },
      {
        name: 'System type',
        what: 'A label for what kind of machine this is (Gaming PC, NAS, workstation, …).',
        effect: 'Used in reports and labels and as the build’s category. It does not change the power or cost calculation — the selected parts and schedule do.',
      },
      {
        name: 'Active system (add, rename, delete)',
        what: 'The saved builds list. Each system keeps its own parts, schedule, location and currency.',
        effect: 'Builds are stored only in this browser (localStorage). Switching systems recalculates everything for the new build; deleting removes that build from this browser (at least one system always remains).',
      },
    ],
  },
  {
    id: 'schedule',
    title: 'Schedule & usage',
    items: [
      {
        name: 'Use case row',
        what: 'A named scenario — Gaming, Office, Server (light), etc. — with its own CPU, GPU, RAM and storage utilisation and display assumption.',
        effect: 'Sets how hard each part works during that row’s hours. Each % scales the part between its idle draw (0%) and rated draw (100%); a monitor is added only for non-headless use cases. The same hours in Server (idle) and Server (heavy) produce very different kWh and cost.',
      },
      {
        name: 'Hours per day slider',
        what: 'How many hours per day the machine runs that use case.',
        effect: 'Converts the use case’s wall draw into daily kWh (and monthly/yearly kWh) that is priced at your tariff. All scheduled hours plus idle hours cannot exceed 24 — sliders are capped by the hours left in the day.',
      },
      {
        name: 'On, but idle',
        what: 'Powered-on time when nothing is running.',
        effect: 'Runs CPU, GPU, RAM and storage at 0% utilisation (each part’s idle draw) and assumes monitors are asleep. It is clipped to the hours the schedule leaves free and counts every day.',
      },
      {
        name: 'Add / swap / remove use cases',
        what: 'The dropdowns to add an unscheduled use case, change a row’s use case, or remove a row.',
        effect: 'Adding starts at up to 2 hours/day (limited by free hours). Swapping on a row keeps its hours; choosing a use case that is already scheduled swaps the two rows so no duplicate is created.',
      },
    ],
  },
  {
    id: 'tariff',
    title: 'Tariff & currency',
    items: [
      {
        name: 'Country and state / province',
        what: 'Where the machine plugs in. State is available where the tariff table has sub-national rates.',
        effect: 'Selects the bundled tariff schedule — flat rate or slab rates plus applicable taxes — and its currency. Changing country clears an explicit currency override so the new country’s currency applies.',
      },
      {
        name: 'Rate override',
        what: 'A flat price per kWh typed by you, in the currently selected currency.',
        effect: 'Replaces the bundled tariff completely with one tax-free flat rate. Leave it blank to return to the bundled schedule. The rate is applied directly to kWh for every period.',
      },
      {
        name: 'Detect (from IP)',
        what: 'One-click location lookup using a public IP geolocation service.',
        effect: 'Fills country and state from the detected region once; skipped when Do Not Track or Global Privacy Control is on, and automatically skipped when opening someone else’s shared build so their tariff is not overwritten.',
      },
      {
        name: 'Currency',
        what: 'The currency used to display rates and costs. Auto follows the tariff currency; choosing another currency overrides it.',
        effect: 'Tariff rates and all computed costs are converted at the bundled FX snapshot (date shown in the card) when the override differs from the tariff currency. It does not fetch live rates. A manual rate override is entered in the selected currency and is not converted again.',
      },
      {
        name: 'Estimated rate marker (*)',
        what: 'A superscript * beside the £/€/$ per-kWh figure.',
        effect: 'Means the bundled tariff for that location is flagged as an estimate rather than a verified utility order. It affects trust labelling only, not the arithmetic; the Data page lists sources and dates.',
      },
    ],
  },
  {
    id: 'accuracy',
    title: 'Measurements & power checks',
    items: [
      {
        name: 'Idle / Full load / Average readings',
        what: 'Your own wall (AC) readings from a smart plug or meter, in watts. Each field carries its own visible definition, and Average is the mean across all 24 hours of a day including off hours.',
        effect: 'Shown next to the model’s prediction and the % difference so you can judge accuracy. They are saved with the build and included in exports, but they do not replace the model in the kWh/cost calculation.',
      },
      {
        name: 'Wall meter reading in kWh',
        what: 'Three fields — start kWh, end kWh and elapsed hours — that convert a meter total into the Average field’s watts.',
        effect: 'Average draw (W) = (end kWh − start kWh) × 1,000 ÷ elapsed hours; for example 3.36 kWh over 168 hours is 20 W. “Use as Average” writes the converted value into the Average reading. Include off hours when comparing with the model’s full-day average.',
      },
      {
        name: 'Import smart-plug CSV',
        what: 'A CSV of wall readings — one watt value per row, optionally with a timestamp column.',
        effect: 'Parses the samples and previews idle = lowest sample, full load = highest sample, average = mean of all samples. Nothing changes until you press “Apply readings”.',
      },
      {
        name: 'PSU advisories',
        what: 'Headroom and connector guidance for the selected power supply.',
        effect: 'Compares peak component (DC) draw with the PSU rating: above 100% is flagged as undersized, 80–100% as low headroom, at or below 80% as OK. Connector lines are guidance (1× EPS 8-pin, PCIe/12V-2×6 per GPU class) because the catalog does not store per-model connector inventories. GPUs rated 300 W+ get a transient-spike advisory.',
      },
      {
        name: 'UPS sizing & runtime',
        what: 'Load margin for a selected UPS and an optional battery-capacity input in Wh.',
        effect: 'Checks peak wall draw against the UPS’s rated output watts: over 100% is overloaded, 80–100% is low margin, 80% or less is OK. Runtime = battery Wh × 0.80 usable depth × 0.90 inverter efficiency ÷ load × 60 minutes; the estimate is shown at idle and peak wall draw. The UPS’s own conversion loss (5% when unstated) is already included in the wall totals.',
      },
    ],
  },
  {
    id: 'compare',
    title: 'Compare & suggestions',
    items: [
      {
        name: 'System A / System B',
        what: 'The two saved builds shown side by side on the Compare page.',
        effect: 'Each build is evaluated with its own parts, schedule and tariff. Costs are converted to the active display currency at the bundled FX snapshot when currencies differ; kWh, cost/year, peak draw and recommended PSU size are then compared.',
      },
      {
        name: 'Performance radar',
        what: 'Six-axis 0–100 chart for the active build on the calculator page and overlaid for both systems on the Compare page.',
        effect: 'CPU, GPU, Memory and Storage are scored from each part’s published vendor specs against fixed reference numbers (32 threads, 24 GB VRAM / 450 W board power, 64 GB / 96 GB/s RAM, 7000 / 6000 MB/s and 2 TB storage). Power falls as the 24-hour average wall draw rises. Utility is a weighted average of the four component scores, weighted toward the scheduled use cases (gaming leans on GPU, compiling on CPU/memory, servers on storage). Missing parts read 0, and the table under each chart lists every score and its raw basis.',
      },
      {
        name: 'New build (Compare page)',
        what: 'Opens the same part picker and schedule editor inline and creates a saved build.',
        effect: 'The new build is saved in this browser and appears in both selector dropdowns, so you can compare it against anything without leaving the page.',
      },
      {
        name: 'Suggestions — performance for use case',
        what: 'Chooses the workload used to judge whether a lower-power alternative keeps enough performance.',
        effect: 'Uses measured benchmarks for that workload when both parts have them, otherwise the release-year estimate. Savings = (current W − alternative W) × scheduled hours/day × 365 × your tariff; “Apply” swaps the part in the active build.',
      },
    ],
  },
  {
    id: 'display',
    title: 'Display & exports',
    items: [
      {
        name: 'Theme (light / dark / system)',
        what: 'The sun / moon / monitor button in the header.',
        effect: 'Appearance only. The choice is saved in this browser; it has no effect on any calculation.',
      },
      {
        name: 'Export PDF / HTML / CSV / JSON',
        what: 'Download the current report in a printable or machine-readable format.',
        effect: 'All four are built from the same report object (parts, schedule, tariff, totals, measured readings). PDF/HTML are branded and printable (HTML re-imports the build), CSV contains device/use-case/total tables, and JSON contains the full build config plus report data with the calculation-engine version.',
      },
    ],
  },
];
