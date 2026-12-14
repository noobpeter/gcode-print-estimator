/**
 * Zero-dependency local .gcode metadata parser.
 * Reads only header/footer chunks so 100 MB+ sliced files parse in milliseconds
 * inside the browser or Node.js without uploading files to any server.
 */

const CHUNK_BYTES = 65536;
const DEFAULT_PLA_DENSITY = 1.24; // g/cm^3
const DEFAULT_DIAMETER_MM = 1.75;

/**
 * Convert grams per meter for a circular filament cross-section.
 */
export function gramsPerMeter(densityGcm3 = DEFAULT_PLA_DENSITY, diameterMm = DEFAULT_DIAMETER_MM) {
  return densityGcm3 * Math.PI * Math.pow(diameterMm / 2, 2);
}

/**
 * Parse human duration strings emitted by Bambu Studio, OrcaSlicer, PrusaSlicer, etc.
 * Examples: "4h 30m 12s", "1d 2h 15m", "45m 10s".
 */
export function parseDurationString(str) {
  if (!str || typeof str !== "string") return null;
  let totalSec = 0;
  let matched = false;
  const d = str.match(/(\d+)\s*d/i);
  const h = str.match(/(\d+)\s*h/i);
  const m = str.match(/(\d+)\s*m(?!s)/i);
  const s = str.match(/(\d+)\s*s/i);
  if (d) { totalSec += parseInt(d[1], 10) * 86400; matched = true; }
  if (h) { totalSec += parseInt(h[1], 10) * 3600; matched = true; }
  if (m) { totalSec += parseInt(m[1], 10) * 60; matched = true; }
  if (s) { totalSec += parseInt(s[1], 10); matched = true; }
  return matched ? totalSec / 3600 : null;
}

/**
 * Parse comment metadata from raw .gcode text (or concatenated head + tail chunks).
 */
export function parseGcodeText(text, options = {}) {
  if (!text || typeof text !== "string") {
    return { ok: false, msg: "Empty or invalid .gcode text." };
  }

  const density = Number.isFinite(options.density) && options.density > 0 ? options.density : DEFAULT_PLA_DENSITY;
  const diameter = Number.isFinite(options.diameter) && options.diameter > 0 ? options.diameter : DEFAULT_DIAMETER_MM;

  let slicer = "Generic Slicer";
  if (/BambuStudio|Bambu Studio/i.test(text)) slicer = "Bambu Studio";
  else if (/OrcaSlicer/i.test(text)) slicer = "OrcaSlicer";
  else if (/SuperSlicer/i.test(text)) slicer = "SuperSlicer";
  else if (/PrusaSlicer/i.test(text)) slicer = "PrusaSlicer";
  else if (/Cura_SteamEngine|Generated with Cura/i.test(text)) slicer = "UltiMaker Cura";

  let weightG = null;
  let colors = 1;
  let hours = null;
  let metersTotal = null;
  let usedMetersFallback = false;

  // Bambu Studio / OrcaSlicer / PrusaSlicer gram comments (supports multi-color comma lists)
  const wMatch = text.match(/;\s*(?:total\s+)?filament\s+(?:used|weight)\s*\[g\]\s*[:=]\s*([^\r\n]+)/i);
  if (wMatch) {
    const nums = wMatch[1]
      .split(/[,\s]+/)
      .map(parseFloat)
      .filter((v) => Number.isFinite(v) && v > 0);
    if (nums.length) {
      colors = nums.length;
      weightG = nums.reduce((sum, v) => sum + v, 0);
    }
  }

  // Bambu / Orca / Prusa filament length [mm] or [m] (informational)
  const mmMatch = text.match(/;\s*(?:total\s+)?filament\s+used\s*\[mm\]\s*[:=]\s*([^\r\n]+)/i);
  if (mmMatch) {
    const mmNums = mmMatch[1]
      .split(/[,\s]+/)
      .map(parseFloat)
      .filter((v) => Number.isFinite(v) && v > 0);
    if (mmNums.length) {
      metersTotal = mmNums.reduce((sum, v) => sum + v, 0) / 1000;
    }
  }

  // Estimated print time (Bambu / Orca / Prusa)
  const tMatch = text.match(/;\s*estimated printing time(?:\s*\([^)]*\))?\s*[:=]\s*([^\r\n]+)/i)
    || text.match(/;\s*total estimated time\s*[:=]\s*([^\r\n]+)/i)
    || text.match(/;\s*model printing time\s*[:=]\s*([^\r\n]+)/i);
  if (tMatch) {
    hours = parseDurationString(tMatch[1]);
  }

  // UltiMaker Cura TIME in seconds
  if (hours === null) {
    const curaTime = text.match(/;\s*TIME\s*:\s*(\d+)/i);
    if (curaTime) {
      hours = parseInt(curaTime[1], 10) / 3600;
    }
  }

  // UltiMaker Cura meter fallback (supports multi-extruder comma lists like "12.4m, 3.1m")
  if (weightG === null) {
    const curaLine = text.match(/;\s*Filament used\s*:\s*([^\r\n]+)/i);
    if (curaLine) {
      const meterList = [];
      const re = /([\d.]+)\s*m\b/gi;
      let tok;
      while ((tok = re.exec(curaLine[1])) !== null) {
        const mv = parseFloat(tok[1]);
        if (Number.isFinite(mv) && mv > 0) meterList.push(mv);
      }
      if (meterList.length) {
        colors = meterList.length;
        metersTotal = meterList.reduce((sum, v) => sum + v, 0);
        weightG = metersTotal * gramsPerMeter(density, diameter);
        usedMetersFallback = true;
      }
    }
  }

  // Optional filament type hint (e.g. "; filament_type = PLA")
  const matMatch = text.match(/;\s*filament_type\s*[:=]\s*([^\r\n]+)/i);
  const filamentType = matMatch ? matMatch[1].split(/[;,\s]+/)[0].trim() : null;

  if (weightG === null && hours === null) {
    return {
      ok: false,
      msg: "No print time or filament weight comments found. Please supply a sliced .gcode file."
    };
  }

  return {
    ok: true,
    slicer,
    filamentType,
    weightG: weightG !== null ? Math.round(weightG * 10) / 10 : null,
    hours: hours !== null ? Math.round(hours * 100) / 100 : null,
    colors,
    metersTotal: metersTotal !== null ? Math.round(metersTotal * 100) / 100 : null,
    usedMetersFallback
  };
}

/**
 * Browser helper: reads only the first 64 KB and last 64 KB of a File/Blob in memory.
 */
export async function parseGcodeFileBrowser(file, options = {}) {
  if (!file || typeof file.slice !== "function") {
    return { ok: false, msg: "Expected a browser File or Blob." };
  }
  const headText = await file.slice(0, CHUNK_BYTES).text();
  if (file.size <= CHUNK_BYTES) {
    return parseGcodeText(headText, options);
  }
  const tailStart = Math.max(CHUNK_BYTES, file.size - CHUNK_BYTES);
  const tailText = await file.slice(tailStart, file.size).text();
  return parseGcodeText(headText + "\n" + tailText, options);
}

/**
 * Node.js helper: reads only the first 64 KB and last 64 KB from disk without loading the whole file.
 */
export async function parseGcodeFileNode(filePath, options = {}) {
  const fs = await import("node:fs/promises");
  const handle = await fs.open(filePath, "r");
  try {
    const stat = await handle.stat();
    const headLen = Math.min(CHUNK_BYTES, stat.size);
    const headBuf = Buffer.alloc(headLen);
    await handle.read(headBuf, 0, headLen, 0);
    let combined = headBuf.toString("utf8");

    if (stat.size > CHUNK_BYTES) {
      const tailStart = Math.max(CHUNK_BYTES, stat.size - CHUNK_BYTES);
      const tailLen = stat.size - tailStart;
      const tailBuf = Buffer.alloc(tailLen);
      await handle.read(tailBuf, 0, tailLen, tailStart);
      combined += "\n" + tailBuf.toString("utf8");
    }
    return parseGcodeText(combined, options);
  } finally {
    await handle.close();
  }
}
