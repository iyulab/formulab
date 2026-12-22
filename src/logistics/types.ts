import type { Diagnostic } from '../diagnostics.js';
import type { HistogramBin } from '../utility/types.js';

/**
 * Logistics Domain Types
 */

/**
 * CBM (Cubic Meter) Calculation Types
 */
export type CbmLengthUnit = 'mm' | 'cm' | 'm';

export interface CbmInput {
  length: number;
  width: number;
  height: number;
  quantity: number;
  unit: CbmLengthUnit;
}

export interface CbmResult {
  cbmPerUnit: number;  // m³
  totalCbm: number;    // m³
}

/**
 * Container Fit Calculation Types
 */
export interface ContainerDimensions {
  length: number;  // mm
  width: number;   // mm
  height: number;  // mm
}

export interface CargoDimensions {
  length: number;  // mm
  width: number;   // mm
  height: number;  // mm
  /** kg, one unit (≥ 0). Absent: 0 — the weight limits cannot bind. */
  weight?: number;
}

export interface ContainerFitInput {
  container: ContainerDimensions;
  /** One unit; its `weight` counts only against the weight limits below. */
  cargo: CargoDimensions;
  /**
   * How a unit may be turned: `full` — onto any face (6 orientations); `layered` — upright, turned on the
   * floor only (cargo marked «this way up», a loaded pallet); `fixed` — as given.
   */
  rotation: RotationConstraint;
  /** What the container may carry (kg, ≥ 0) — its payload. Absent: no weight limit. */
  maxPayload?: number;
  /** What one column of units may weigh (kg, ≥ 0) — the load the bottom unit bears plus its own. Absent: no limit. */
  maxStackWeight?: number;
  /** How many units a column may hold (a whole number ≥ 1) — 1 for cargo that must not be stacked. Absent: no limit. */
  maxLayers?: number;
}

export interface BoxOrientation {
  length: number;
  width: number;
  height: number;
}

/**
 * Box Grid Layout Types — where the boxes of one layer sit.
 */
export interface BoxGridLayoutInput {
  /** The floor the layer stands on (a pallet deck or a container floor), one length unit throughout. */
  area: { length: number; width: number };
  /** One box's footprint in the orientation to draw. */
  box: { length: number; width: number };
}

export interface BoxGridPlacement {
  x: number;      // along the area's length, from the grid's corner
  y: number;      // along the area's width, from the grid's corner
  length: number;
  width: number;
}

export interface BoxGridLayoutResult {
  columns: number;               // boxes along the length
  rows: number;                  // boxes along the width
  boxes: BoxGridPlacement[];     // columns × rows placements, length direction first; empty when omitted
  unusedLength: number;          // strip left along the far end of the length
  unusedWidth: number;           // strip left along the far side of the width
  placementsOmitted: boolean;    // true when columns × rows exceeds 5,000 and boxes is left empty
}

/** What stopped the load: the container's space, the layer count, the column weight, or the container's payload. */
export type LoadLimit = 'space' | 'max_layers' | 'stack_weight' | 'payload';

export interface ContainerFitResult {
  unitsPerLayer: number;
  /** Layers in a column — the space allows, unless `maxLayers` or `maxStackWeight` allows fewer. */
  layers: number;
  /** Units loaded — `unitsPerLayer × layers`, unless `maxPayload` allows fewer. */
  totalUnits: number;
  /** Layers that hold a unit — `layers`, or fewer when `maxPayload` stops mid-way; the last one is partly filled when `totalUnits` is not a whole number of layers. */
  loadedLayers: number;
  bestOrientation: BoxOrientation;
  /** kg — `totalUnits × cargo.weight`. */
  totalWeight: number;
  limitedBy: LoadLimit;
  /** % of the container's volume the loaded units take. */
  volumeUtilization: number;
  /** % of the container's floor one full layer covers. */
  floorUtilization: number;
}

/** Standard dry freight containers `getContainerSpec()` knows. */
export type ContainerType = '20ft' | '40ft' | '40hc';

export interface ContainerSpec {
  type: ContainerType;
  /** Inside dimensions, mm. */
  interior: ContainerDimensions;
  /** Typical payload, kg — the gross mass rating less the tare. The container's CSC plate is authoritative. */
  maxPayload: number;
}

/**
 * EOQ (Economic Order Quantity) Types
 */
export interface EoqInput {
  annualDemand: number;   // units/year
  orderCost: number;      // $/order
  holdingCost: number;    // $/unit/year
}

export interface EoqResult {
  eoq: number;               // units
  ordersPerYear: number;
  orderCycleDays: number;    // days
  annualOrderingCost: number;  // $
  annualHoldingCost: number;   // $
  totalAnnualCost: number;     // $
}

export interface EoqCostCurveInput extends EoqInput {
  minQuantity?: number;  // units per order (default 0.25 × EOQ)
  maxQuantity?: number;  // units per order (default 2.5 × EOQ)
  points?: number;       // default 25
}

export interface EoqCostPoint {
  orderQuantity: number;  // units per order
  orderingCost: number;   // $/year
  holdingCost: number;    // $/year
  totalCost: number;      // $/year
}

/**
 * Pallet Stack Calculation Types
 */
export interface PalletDimensions {
  length: number;  // mm
  width: number;   // mm
}

export interface BoxDimensions {
  length: number;  // mm
  width: number;   // mm
  height: number;  // mm
}

export interface PalletStackInput {
  pallet: PalletDimensions;
  box: BoxDimensions;
  maxHeight: number;      // mm
  /** Boxes stay upright on a pallet: `layered` turns them on the floor, `fixed` keeps them as given. */
  rotation: Exclude<RotationConstraint, 'full'>;
  /** One box's weight, kg (≥ 0). Absent: 0 — the weight limit cannot bind. */
  boxWeight?: number;
  /** What the loaded pallet may weigh, kg (≥ 0) — boxes and the pallet itself (`palletWeight`). Absent: no weight limit. */
  maxWeight?: number;
  /** The empty pallet's weight, kg (≥ 0) — EUR about 25. Counts against `maxWeight` and in `totalWeight`. Absent: 0. */
  palletWeight?: number;
  /** Height of the pallet itself under the load, mm (≥ 0) — EUR 144, many block pallets 150. Absent: 0. */
  deckHeight?: number;
}

export interface PalletStackResult {
  boxesPerLayer: number;
  layers: number;
  /** Boxes stacked — `boxesPerLayer × layers`, unless `maxWeight` allows fewer. */
  totalBoxes: number;
  /** Layers that hold a box — `layers`, or fewer when `maxWeight` stops mid-way; the last one is partly filled when `totalBoxes` is not a whole number of layers. */
  loadedLayers: number;
  bestOrientation: BoxOrientation;
  /** mm — height of the loaded stack: its layers, the last one partly filled when the weight limit stops mid-layer. */
  stackHeight: number;
  /** mm — the loaded pallet's outer height, `deckHeight + stackHeight` (what a container or a truck must clear). */
  loadedHeight: number;
  /** kg — the loaded pallet: `totalBoxes × boxWeight + palletWeight`. */
  totalWeight: number;
  limitedBy: 'space' | 'weight';
  /**
   * What keeps the pallet empty, present only when `totalBoxes` is 0: the box is taller than `maxHeight` (`height`, also
   * when its footprint does not fit either), larger than the deck however it may be turned (`footprint`), or too heavy
   * for what `maxWeight` leaves (`weight`).
   */
  emptyBecause?: 'height' | 'footprint' | 'weight';
  /** % of the pallet's footprint × `maxHeight` the boxes take. */
  volumeUtilization: number;
}

/**
 * Safety Stock Calculation Types
 */
export interface SafetyStockInput {
  avgDemand: number;       // units/day
  demandStdDev: number;    // units/day
  avgLeadTime: number;     // days
  leadTimeStdDev: number;  // days
  serviceLevel: number;    // 0-1
}

export interface SafetyStockResult {
  zScore: number;
  safetyStock: number;        // units
  reorderPoint: number;       // units
  demandDuringLeadTime: number; // units
}

export type DemandDistribution = 'normal' | 'poisson';

export interface SafetyStockSimulationInput extends SafetyStockInput {
  demandDistribution?: DemandDistribution;  // default 'normal'
  iterations?: number;                      // trials, 100–100,000 (default 10,000)
  seed?: number;                            // default 42 — same input, same result
  bins?: number;                            // histogram bins (default 20)
}

export interface SafetyStockSimulationResult {
  safetyStock: number;                 // units — reorder point minus mean DDLT
  reorderPoint: number;                // units — the serviceLevel quantile of DDLT
  meanDemandDuringLeadTime: number;    // units
  stdDevDemandDuringLeadTime: number;  // units
  achievedServiceLevel: number;        // 0–1, share of trials the reorder point covers
  stockoutProbability: number;         // 0–1
  histogram: HistogramBin[];           // distribution of demand during lead time
}

/**
 * DIM Weight (Dimensional Weight) Types
 */
export type CarrierType = 'domestic_air' | 'international_air' | 'ground';

export interface DimWeightInput {
  length: number;      // cm
  width: number;       // cm
  height: number;      // cm
  actualWeight: number; // kg
  carrier: CarrierType;
}

export interface DimWeightResult {
  dimensionalWeight: number;   // kg
  actualWeight: number;        // kg
  billableWeight: number;      // kg
  dimFactor: number;           // DIM factor used
  isDimWeightHigher: boolean;  // true if dimensional > actual
}

/**
 * Fill Rate Types
 */
export type FillRateMode = 'order' | 'line';

export interface FillRateInput {
  mode: FillRateMode;
  totalOrders: number;           // Total orders or lines
  filledComplete: number;        // Orders/lines filled complete
}

export interface FillRateResult {
  fillRate: number;              // Fill rate percentage (0-100)
  shortfallRate: number;         // 1 - fill rate (percentage)
  filledComplete: number;        // Echo input
  shortfall: number;             // Orders/lines not filled complete
}

export interface ServiceLevelInput {
  demandStdDev: number;          // Standard deviation of demand during lead time
  safetyStock: number;           // Current safety stock level
}

export interface ServiceLevelResult {
  zScore: number | null;         // Z-score for the safety stock; null with a buffer against deterministic demand (unbounded)
  serviceLevel: number;          // Service level percentage (0-100)
  stockoutProbability: number;   // Probability of stockout (percentage)
}

/**
 * Freight Class Types
 */
export interface FreightClassInput {
  weight: number;      // lbs
  length: number;      // inches
  width: number;       // inches
  height: number;      // inches
}

export interface FreightClassResult {
  density: number;            // lbs per cubic foot
  freightClass: number;       // NMFC class from the 13-tier density scale (50-400)
  className: string;          // Descriptive name
  volumeCuFt: number;         // Volume in cubic feet
}

/**
 * Kanban Types
 */
export interface KanbanInput {
  dailyDemand: number;       // D: daily demand (units)
  leadTime: number;          // L: lead time (days)
  safetyFactor: number;      // S: safety factor (decimal, e.g., 0.1 for 10%)
  containerQuantity: number; // C: container/bin quantity (units per container)
}

export interface KanbanResult {
  numberOfKanbans: number;        // Number of kanban cards
  numberOfKanbansRounded: number; // Rounded up to nearest integer
  demandDuringLeadTime: number;   // D × L
  safetyStock: number;            // D × L × S
  totalRequirement: number;       // D × L × (1 + S)
}

/**
 * 3D Pallet Loading Types
 */
export type PalletStandard = 'eur' | 'us' | 'cn' | 'jp' | 'custom';

export type RotationConstraint = 'full' | 'layered' | 'fixed';

export interface BoxType3D {
  id: string;
  length: number;              // mm
  width: number;               // mm
  height: number;              // mm
  weight: number;              // kg
  quantity: number;
  canRotate: RotationConstraint;
  color?: string;              // hex color for visualization
}

export interface Pallet3DInput {
  palletStandard: PalletStandard;
  maxStackHeight: number;      // mm (default 1500)
  maxPayload: number;          // kg (default 1200)
  boxes: BoxType3D[];          // max 5 types
  customLength?: number;       // mm
  customWidth?: number;        // mm
}

export interface PlacedBox3D {
  boxTypeId: string;
  position: { x: number; y: number; z: number };
  dimensions: { l: number; w: number; h: number };
  rotationId: number;          // 0-5 for 6 possible rotations
  color: string;
  weight: number;
}

export interface Pallet3DResult {
  placed: PlacedBox3D[];
  unplaced: { boxTypeId: string; count: number }[];
  utilization: {
    volumePercent: number;
    weightPercent: number;
    floorPercent: number;
  };
  centerOfGravity: {
    x: number;
    y: number;
    z: number;
    isBalanced: boolean;
  };
  metrics: {
    totalWeight: number;       // kg
    totalBoxes: number;
    totalLayers: number;
    maxHeight: number;         // mm
    wastedVolume: number;      // mm³
  };
  palletDimensions: {
    length: number;
    width: number;
    height: number;
  };
  warnings: string[];
  /** `warnings` as data, one for one and in the same order. */
  diagnostics: Diagnostic[];
}

export interface PalletSpec {
  length: number;  // mm
  width: number;   // mm
  name: string;
}

/**
 * Pick Time Types
 */
export type PickMode = 'single' | 'batch';

export interface PickTimeInput {
  mode: PickMode;
  distance: number;           // meters or feet to travel
  speed: number;              // meters/min or feet/min walking speed
  itemsPerOrder: number;      // average items per order
  searchTimePerItem: number;  // seconds to search/locate each item
  pickTimePerItem: number;    // seconds to physically pick each item
  documentationTime: number;  // seconds for documentation per order
  batchSize?: number;         // orders per batch (only for batch mode)
}

export interface PickTimeResult {
  travelTime: number;         // seconds
  searchTime: number;         // seconds
  pickTime: number;           // seconds
  documentationTime: number;  // seconds
  totalTime: number;          // total seconds per order
  totalTimeMinutes: number;   // total minutes per order
  ordersPerHour: number;      // theoretical orders per hour
}

/**
 * Chargeable Weight Types
 */
export type FreightMode = 'air' | 'express' | 'ocean' | 'truck';

export interface ChargeableWeightInput {
  volume: number;        // m³ (CBM)
  actualWeight: number;  // kg
  mode: FreightMode;
}

export interface ChargeableWeightResult {
  volumetricFactor: number;     // kg per m³ for the mode
  volumetricWeight: number;     // kg
  chargeableWeight: number;     // kg — max(actual, volumetric)
  isVolumetricHigher: boolean;  // true when the volume, not the weight, sets the charge
}

/**
 * Shipping Cost Types
 */
export type ShippingMode = 'ocean_fcl' | 'ocean_lcl' | 'air' | 'express' | 'truck';

export interface ShippingInput {
  mode: ShippingMode;
  weight: number;       // kg
  volume: number;       // m³ (CBM)
  distance?: number;    // km (for truck only)
}

export interface ShippingResult {
  /** The mode the estimate is for — the input's key; a consumer names it in its own language. */
  mode: ShippingMode;
  chargeableWeight: number;  // kg (max of actual vs volumetric)
  volumetricWeight: number;  // kg
  estimatedCost: number;     // USD
  costPerKg: number;         // USD/kg
  transitDays: ShippingDays;
  /** How the estimate was priced, as data (what used to be an English `notes` sentence). */
  tariff: ShippingTariff;
}

/** A transit time window in days (`min === max` for a single day). */
export interface ShippingDays { min: number; max: number }

/**
 * The rate model behind an estimate, by basis:
 * - `container` — ocean FCL: a 20 ft container at `baseUsd`, plus `extraUsdPerKg` above `extraFromKg`
 *   (a 40 ft container costs roughly double).
 * - `revenue_tonne` — ocean LCL: `usdPerRevenueTonne` × the greater of tonnes and m³ (W/M), at least `minimumUsd`.
 * - `chargeable_weight` — air / express: `usdPerKg` × the greater of actual and volumetric weight
 *   (`volumetricKgPerM3`), at least `minimumUsd` when given.
 * - `distance_weight` — truck: `usdPerKm` × distance + `usdPerKg` × weight; `drivingDays` at `kmPerDay`.
 */
export type ShippingTariff =
  | { basis: 'container'; containerFt: 20; baseUsd: number; extraFromKg: number; extraUsdPerKg: number }
  | { basis: 'revenue_tonne'; usdPerRevenueTonne: number; minimumUsd: number; revenueTonnes: number }
  | { basis: 'chargeable_weight'; usdPerKg: number; volumetricKgPerM3: number; minimumUsd?: number }
  | { basis: 'distance_weight'; usdPerKm: number; usdPerKg: number; kmPerDay: number; drivingDays: number };

/**
 * TSP (Traveling Salesman Problem) Types
 */
export interface TspNode {
  x: number;
  y: number;
  label?: string;
}

export interface TspInput {
  nodes: TspNode[];
}

export interface TspResult {
  nnTour: number[];
  nnDistance: number;
  optimizedTour: number[];
  optimizedDistance: number;
  improvementPercent: number;
  optimalDistance?: number;
  optimalityGap?: number;
}

/**
 * Inventory Turnover Types
 */
export interface InventoryTurnoverInput {
  cogs: number;               // $ (cost of goods sold)
  averageInventory: number;   // $ (avg inventory value)
  periodDays?: number;        // default 365
  grossMargin?: number;       // $ (for GMROII)
}

export interface InventoryTurnoverResult {
  turnoverRatio: number | null; // null with no average inventory
  daysOfSupply: number | null;  // days; null with no COGS (the stock never runs out)
  weeksOfSupply: number | null; // weeks; null with daysOfSupply
  gmroii: number | null;        // % (Gross Margin Return on Inventory Investment); null when omitted or with no inventory
}

/**
 * Forklift Load Capacity Types
 */
export interface LoadCapacityInput {
  ratedCapacity: number;       // kg
  ratedLoadCenter: number;     // mm (typically 500 or 600)
  actualLoadCenter: number;    // mm
  actualLoad?: number;         // kg
  attachmentWeightLoss?: number; // kg (side-shift, clamp etc.)
}

export interface LoadCapacityResult {
  ratedCapacity: number;        // kg, as given (0 in the zeroed sentinel)
  effectiveCapacity: number;    // kg, never above ratedCapacity
  loadCenterDerating: number;   // %
  loadCenterLoss: number;       // kg = ratedCapacity − effectiveCapacity
  /** True when the load center is shorter than rated and the capacity was held at the nameplate value. */
  capacityCappedAtRated: boolean;
  attachmentWeightLoss: number; // kg, as given (0 when omitted)
  netCapacity: number;          // kg (after attachment loss)
  /** True when the attachment loss exceeded the effective capacity and netCapacity was floored at 0. */
  netCapacityClamped: boolean;
  utilization: number | null;   // % (if actualLoad)
  isOverloaded: boolean | null; // (if actualLoad)
  safetyMargin: number | null;  // kg (if actualLoad)
}

/**
 * ABC Inventory Analysis Types
 */
export interface AbcItem {
  sku: string;
  annualUsage: number;
  unitCost: number;
}

export interface AbcInput {
  items: AbcItem[];
  thresholdA?: number;        // default 80
  thresholdB?: number;        // default 95
}

export interface AbcClassification {
  sku: string;
  annualUsage: number;
  unitCost: number;
  annualValue: number;
  percentage: number;
  cumulative: number;
  rank: number;
  category: 'A' | 'B' | 'C';
}

export interface AbcResult {
  items: AbcClassification[];
  summary: {
    a: { count: number; skuPercentage: number; valuePercentage: number };
    b: { count: number; skuPercentage: number; valuePercentage: number };
    c: { count: number; skuPercentage: number; valuePercentage: number };
  };
  totalItems: number;
  totalValue: number;
}
