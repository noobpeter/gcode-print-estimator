/**
 * Transparent 3D print production cost estimator (shared formula with Print3DTools.com).
 * Pure JavaScript, zero dependencies.
 */

export const PRINTER_PRESETS = {
  "bambu-p1s": { name: "Bambu Lab P1S", watts: 120, printerCost: 699, lifespan: 3500, maint: 0.05 },
  "bambu-a1": { name: "Bambu Lab A1", watts: 110, printerCost: 339, lifespan: 3000, maint: 0.04 },
  "prusa-mk4s": { name: "Prusa MK4S", watts: 115, printerCost: 999, lifespan: 4500, maint: 0.04 },
  "ender3-v3": { name: "Creality Ender-3 V3", watts: 140, printerCost: 249, lifespan: 2000, maint: 0.06 },
  "resin-msla": { name: "Desktop Resin MSLA", watts: 65, printerCost: 399, lifespan: 2000, maint: 0.12 }
};

export const MATERIAL_PRESETS = {
  pla: { name: "PLA", density: 1.24, spoolPrice: 22 },
  petg: { name: "PETG", density: 1.27, spoolPrice: 24 },
  abs: { name: "ABS", density: 1.04, spoolPrice: 25 },
  tpu: { name: "TPU 95A", density: 1.21, spoolPrice: 32 },
  nylon: { name: "Nylon PA", density: 1.14, spoolPrice: 45 }
};

export const DEFAULT_CONFIG = {
  weight: 85,
  waste: 8.5,
  spoolPrice: 22,
  hours: 4.5,
  watts: 120,
  kwh: 0.16,
  printerCost: 699,
  lifespan: 3500,
  maint: 0.05,
  qty: 1,
  partsPerPlate: 4,
  setupMin: 10,
  plateChangeMin: 3,
  postMin: 6,
  laborRate: 20,
  hardwareCost: 0,
  failRate: 10,
  failCompletion: 50
};

export function roundCents(value) {
  if (!Number.isFinite(value)) return 0;
  const sign = value < 0 ? -1 : 1;
  const rounded = (sign * Math.round(Math.abs(value) * 100 + 1e-9)) / 100;
  return rounded === 0 ? 0 : rounded;
}

/**
 * Estimate per-unit and batch production cost across all 6 workshop cost drivers.
 */
export function estimatePrintCost(raw = {}) {
  const p = { ...DEFAULT_CONFIG, ...raw };

  if (!Number.isFinite(p.weight) || p.weight < 0) throw new RangeError("weight must be >= 0");
  if (!Number.isFinite(p.waste) || p.waste < 0) throw new RangeError("waste must be >= 0");
  if (!Number.isFinite(p.spoolPrice) || p.spoolPrice < 0) throw new RangeError("spoolPrice must be >= 0");
  if (!Number.isFinite(p.hours) || p.hours < 0) throw new RangeError("hours must be >= 0");
  if (!Number.isFinite(p.lifespan) || p.lifespan < 1) throw new RangeError("lifespan must be >= 1");
  if (!Number.isInteger(p.qty) || p.qty < 1) throw new RangeError("qty must be an integer >= 1");
  if (!Number.isInteger(p.partsPerPlate) || p.partsPerPlate < 1) throw new RangeError("partsPerPlate must be an integer >= 1");
  if (!Number.isFinite(p.failRate) || p.failRate < 0 || p.failRate >= 80) throw new RangeError("failRate must be in [0, 80)");
  if (!Number.isFinite(p.failCompletion) || p.failCompletion < 10 || p.failCompletion > 100) throw new RangeError("failCompletion must be in [10, 100]");

  const plates = Math.ceil(p.qty / p.partsPerPlate);
  const material = ((p.weight + p.waste) / 1000) * p.spoolPrice;
  const electricity = (p.watts / 1000) * p.hours * p.kwh;
  const depreciation = (p.printerCost / p.lifespan + p.maint) * p.hours;

  const setupLabor = (p.setupMin / p.qty / 60) * p.laborRate;
  const plateLabor = ((p.plateChangeMin * plates) / p.qty / 60) * p.laborRate;
  const postLabor = (p.postMin / 60) * p.laborRate;
  const labor = setupLabor + plateLabor + postLabor;

  const hardware = p.hardwareCost;
  const fr = p.failRate / 100;
  const fc = p.failCompletion / 100;
  const expectedRetries = fr > 0 ? fr / (1 - fr) : 0;
  const lossPerFailedUnit = (material + electricity + depreciation) * fc + ((p.plateChangeMin / p.partsPerPlate) / 60) * p.laborRate;
  const failureRework = expectedRetries * lossPerFailedUnit;

  const trueUnitCost = material + electricity + depreciation + labor + hardware + failureRework;
  const batchTotal = trueUnitCost * p.qty;
  const machinePerHour = (p.watts / 1000) * p.kwh + p.printerCost / p.lifespan + p.maint;

  return {
    qty: p.qty,
    plates,
    machinePerHour: roundCents(machinePerHour),
    breakdown: {
      material: roundCents(material),
      electricity: roundCents(electricity),
      depreciation: roundCents(depreciation),
      labor: roundCents(labor),
      hardware: roundCents(hardware),
      failureRework: roundCents(failureRework)
    },
    trueUnitCost: roundCents(trueUnitCost),
    batchTotal: roundCents(batchTotal),
    raw: {
      material,
      electricity,
      depreciation,
      labor,
      hardware,
      failureRework,
      trueUnitCost,
      batchTotal,
      machinePerHour
    }
  };
}
