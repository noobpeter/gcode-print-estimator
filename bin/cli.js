#!/usr/bin/env node
import path from "node:path";
import { parseGcodeFileNode, estimatePrintCost, PRINTER_PRESETS } from "../src/index.js";

function printHelp() {
  console.log(`gcode-print-estimator — 100% local .gcode metadata parser & cost estimator

Usage:
  node bin/cli.js <file.gcode> [options]

Options:
  --printer <key>         Printer preset: ${Object.keys(PRINTER_PRESETS).join(", ")} (default: bambu-p1s)
  --spool <price>         Spool price per kg in USD (default: 22)
  --kwh <rate>            Electricity rate per kWh (default: 0.16)
  --labor <rate>          Hourly labor rate, 0 for hobby mode (default: 20)
  --qty <n>               Order quantity (default: 1)
  --parts-per-plate <n>   Parts fitting on one build plate (default: 4)
  --fail-rate <pct>       Failure rate percentage, 0-79 (default: 10)
  --json                  Output structured JSON
  -h, --help              Show this help message

Full web calculators (Etsy fees, client PDF quotes, resin MSLA):
  https://print3dtools.com/3d-printing-cost-calculator`);
}

function parseArgs(argv) {
  const opts = {
    file: null,
    printer: "bambu-p1s",
    spool: 22,
    kwh: 0.16,
    labor: 20,
    qty: 1,
    partsPerPlate: 4,
    failRate: 10,
    json: false,
    help: false
  };

  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "-h" || a === "--help") { opts.help = true; }
    else if (a === "--json") { opts.json = true; }
    else if (a === "--printer") { opts.printer = argv[++i]; }
    else if (a === "--spool") { opts.spool = Number(argv[++i]); }
    else if (a === "--kwh") { opts.kwh = Number(argv[++i]); }
    else if (a === "--labor") { opts.labor = Number(argv[++i]); }
    else if (a === "--qty") { opts.qty = Number(argv[++i]); }
    else if (a === "--parts-per-plate") { opts.partsPerPlate = Number(argv[++i]); }
    else if (a === "--fail-rate") { opts.failRate = Number(argv[++i]); }
    else if (!a.startsWith("-") && !opts.file) { opts.file = a; }
    else {
      throw new Error(`Unknown argument: ${a}`);
    }
  }
  return opts;
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  if (opts.help || !opts.file) {
    printHelp();
    process.exit(opts.help ? 0 : 1);
  }

  const preset = PRINTER_PRESETS[opts.printer];
  if (!preset) {
    console.error(`Unknown printer preset "${opts.printer}". Valid presets: ${Object.keys(PRINTER_PRESETS).join(", ")}`);
    process.exit(1);
  }

  const absPath = path.resolve(opts.file);
  const parsed = await parseGcodeFileNode(absPath);
  if (!parsed.ok) {
    console.error(`Error parsing ${opts.file}: ${parsed.msg}`);
    process.exit(1);
  }

  // Sliced .gcode weight already includes supports/brims/purge towers, so extra waste defaults to 0 g.
  const cost = estimatePrintCost({
    weight: parsed.weightG ?? 0,
    waste: 0,
    spoolPrice: opts.spool,
    hours: parsed.hours ?? 0,
    watts: preset.watts,
    kwh: opts.kwh,
    printerCost: preset.printerCost,
    lifespan: preset.lifespan,
    maint: preset.maint,
    qty: opts.qty,
    partsPerPlate: opts.partsPerPlate,
    laborRate: opts.labor,
    failRate: opts.failRate
  });

  if (opts.json) {
    console.log(JSON.stringify({ file: path.basename(absPath), printer: preset.name, parsed, cost }, null, 2));
    return;
  }

  const fmt = (n) => `$${n.toFixed(2)}`;
  console.log(`\nFile:       ${path.basename(absPath)}`);
  console.log(`Slicer:     ${parsed.slicer}${parsed.colors > 1 ? ` (${parsed.colors} colors)` : ""}${parsed.filamentType ? ` · ${parsed.filamentType}` : ""}`);
  console.log(`Weight:     ${parsed.weightG !== null ? `${parsed.weightG} g` : "not found"}${parsed.usedMetersFallback ? ` (from ${parsed.metersTotal} m)` : ""}`);
  console.log(`Print Time: ${parsed.hours !== null ? `${parsed.hours} hrs` : "not found"}`);
  console.log(`Printer:    ${preset.name} (${fmt(cost.machinePerHour)}/hr machine cost)`);
  console.log("------------------------------------------");
  console.log(`Material:         ${fmt(cost.breakdown.material)}`);
  console.log(`Electricity:      ${fmt(cost.breakdown.electricity)}`);
  console.log(`Depreciation/Wear:${fmt(cost.breakdown.depreciation)}`);
  console.log(`Hands-on Labor:   ${fmt(cost.breakdown.labor)}`);
  console.log(`Failure Rework:   ${fmt(cost.breakdown.failureRework)}`);
  console.log("------------------------------------------");
  console.log(`True Unit Cost:   ${fmt(cost.trueUnitCost)}  (Qty ${cost.qty}, ${cost.plates} plate${cost.plates === 1 ? "" : "s"})`);
  if (cost.qty > 1) {
    console.log(`Batch Total:      ${fmt(cost.batchTotal)}`);
  }
  console.log("\nNeed Etsy/Shopify fee stress testing or a client-safe PDF quote?");
  console.log("-> https://print3dtools.com/3d-printing-pricing-calculator\n");
}

main().catch((err) => {
  console.error(err.message);
  process.exit(1);
});
