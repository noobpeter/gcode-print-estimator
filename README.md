# gcode-print-estimator

Zero-dependency, 100% local `.gcode` metadata parser and 3D printing cost estimator for the browser and Node.js.

It reads **only the first 64 KB and last 64 KB** of sliced `.gcode` files directly in memory—so even 100 MB+ multi-color files parse in milliseconds with **no server uploads, no account, and no external dependencies**.

> **Just want to calculate a print online without installing anything?**
> Use the free browser calculators powered by this exact parsing and cost model at **[Print3DTools.com](https://print3dtools.com/)**:
> - [3D Printing Cost Calculator](https://print3dtools.com/3d-printing-cost-calculator) — drag-and-drop `.gcode`, 6-driver breakdown & 1–50 multi-plate batch scaling
> - [3D Printing Pricing Calculator](https://print3dtools.com/3d-printing-pricing-calculator) — Etsy / Shopify / Amazon Handmade fees, Offsite Ads stress tests & client-safe PDF quotes
> - [Resin 3D Print Cost Calculator](https://print3dtools.com/resin-3d-print-cost-calculator) — MSLA liquid resin per mL, IPA, gloves, FEP film & mono-LCD wear
> - [Bambu Lab P1S Power Consumption](https://print3dtools.com/bambu-lab-p1s-power-consumption) — sustained watts & `$0.27/hr` hourly machine cost

---

## Why Local-First `.gcode` Parsing?

Many commercial 3D print quoting tools require uploading client `.gcode` or `.3mf` files to a remote server behind an email gate. Slicers already write print duration and filament usage right into comment lines near the top or bottom of the `.gcode` file. Reading those two 64 KB chunks locally keeps proprietary client models completely private.

## Supported Slicers

| Slicer | Weight Extraction | Print Time Extraction | Multi-Color / Multi-Extruder |
|---|---|---|---|
| **Bambu Studio** | `; total filament weight [g]` / `; filament used [g]` | `; estimated printing time` / `; total estimated time` | Yes (sums AMS comma-separated totals) |
| **OrcaSlicer** | `; filament used [g]` | `; estimated printing time` | Yes |
| **PrusaSlicer / SuperSlicer** | `; filament used [g]` | `; estimated printing time` | Yes |
| **UltiMaker Cura** | `;Filament used: Xm` (density-converted to grams) | `;TIME:<seconds>` | Yes (sums multi-extruder meters) |

## Quick Start

### 1. CLI (Node.js 18+, Zero Dependencies)

```bash
node bin/cli.js path/to/part.gcode --printer bambu-p1s --spool 22 --kwh 0.16 --labor 20
```

Batch example (10 parts, 4 parts per build plate, hobby mode with `$0/hr` labor):

```bash
node bin/cli.js path/to/part.gcode --qty 10 --parts-per-plate 4 --labor 0
```

JSON output for scripting:

```bash
node bin/cli.js path/to/part.gcode --json
```

### 2. Browser Usage (Zero Uploads)

```js
import { parseGcodeFileBrowser, estimatePrintCost } from "./src/index.js";

inputEl.addEventListener("change", async () => {
  const parsed = await parseGcodeFileBrowser(inputEl.files[0]);
  if (!parsed.ok) {
    console.error(parsed.msg);
    return;
  }

  // Sliced .gcode weight already includes supports and purge towers, so extra waste = 0
  const cost = estimatePrintCost({
    weight: parsed.weightG ?? 0,
    waste: 0,
    hours: parsed.hours ?? 0
  });

  console.log(parsed.slicer, parsed.weightG, "g", parsed.hours, "hrs ->", cost.trueUnitCost);
});
```

You can also serve the repository root locally and open `demo/index.html` to test drag-and-drop parsing directly in your browser.

### 3. Node.js API

```js
import { parseGcodeFileNode, estimatePrintCost } from "./src/index.js";

const parsed = await parseGcodeFileNode("./bracket.gcode");
const estimate = estimatePrintCost({
  weight: parsed.weightG,
  waste: 0,
  hours: parsed.hours,
  qty: 10,
  partsPerPlate: 4
});

console.log(estimate);
```

## Transparent Cost Model

`estimatePrintCost()` separates six workshop cost drivers so small-part labor and multi-plate scaling stay realistic:

1. **Material**: `((weight + waste) / 1000) * spoolPrice`
2. **Electricity**: `(watts / 1000) * hours * kwh` (uses sustained average wattage, e.g., `120 W` for a Bambu Lab P1S printing PLA—not PSU peak ratings)
3. **Printer Depreciation & Wear**: `(printerCost / lifespan + maint) * hours`
4. **Hands-On Labor**: Order setup amortizes across `qty`; build-plate changeover scales per `Math.ceil(qty / partsPerPlate)` plates; post-processing scales per part
5. **Non-Printed Hardware**: Magnets, heat-set inserts, screws, or packaging add-ons per part
6. **Expected Failure Rework**: `(failRate / (1 - failRate)) * ((material + electricity + depreciation) * failCompletion + perPartPlateChangeLabor)`

With default Bambu Lab P1S workshop parameters (`85 g` PLA `+ 10%` waste at `$22/kg`, `4.5 hrs`, `120 W` @ `$0.16/kWh`, `$699 / 3,500 hrs + $0.05/hr`, `10 min` setup + `3 min` plate changeover + `6 min` post-processing at `$20/hr`, `10%` failure rate at `50%` completion):

- **1-piece workshop cost**: `$9.81` (`$3.45` hobby cost at `$0/hr` labor)
- **10-piece batch (3 plates)**: `$6.11/unit`
- **50-piece batch (13 plates)**: `$5.80/unit`

## Running Tests

```bash
npm test
```

Uses Node's built-in `node:test` runner with zero external packages.

## License

MIT — see [LICENSE](./LICENSE). Built and maintained by [Print3DTools](https://print3dtools.com/).
