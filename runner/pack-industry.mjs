#!/usr/bin/env node
/*
 * One industry's records from a sector's export, for the page's Update button.
 *
 *   node pack-industry.mjs <sector export .json.gz> "<industry name>" <out .json.gz>
 *
 * Writes a gzipped results file with only what the page needs to show the updated industry: its run ("run:<slug>"),
 * its calls ("calls:<slug>") and its sector's record ("sector:<slug>"), with "at" = the export's time (so the task
 * can tell a new result from the previous one). Prints {at, industry, bytes}. No dependencies beyond Node.
 */
import { readFileSync, writeFileSync } from "node:fs";
import { gunzipSync, gzipSync } from "node:zlib";

const [src, name, out] = process.argv.slice(2);
if (!src || !name || !out) { console.error('usage: pack-industry.mjs <export.json.gz> "<industry>" <out.json.gz>'); process.exit(2); }
const raw = readFileSync(src), J = JSON.parse(raw[0] === 0x1f && raw[1] === 0x8b ? gunzipSync(raw) : raw);
if (!J?.records || !J.sector) { console.error("not a sector export"); process.exit(1); }
// The page's slugs: lowercase, every run of other characters one hyphen (some older ones turned & into "and").
const slugs = (s) => [...new Set([String(s).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, ""), String(s).toLowerCase().replace(/&/g, "and").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "")])];
const sl = slugs(name).find((x) => J.records["run:" + x]);
if (!sl) { console.error(`no run for "${name}" in ${J.sector}`); process.exit(1); }
const records = {};
for (const k of ["run:" + sl, "calls:" + sl]) if (J.records[k] !== undefined) records[k] = J.records[k];
for (const k of Object.keys(J.records)) if (/^sector:[^:]+$/.test(k)) records[k] = J.records[k];
const body = { format: J.format || "industry-scorer/results", v: J.v, sector: J.sector, industry: name, at: J.exported_at || null, exported_at: J.exported_at || null, finished: J.finished, records };
const gz = gzipSync(Buffer.from(JSON.stringify(body)), { level: 9 });
writeFileSync(out, gz);
console.log(JSON.stringify({ at: body.at, industry: name, bytes: gz.length }));
