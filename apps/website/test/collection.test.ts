import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

// studio.tsx is a React entry (CSS/JSX imports) and cannot be imported
// by node --test, so this guards the collection round-trip contract at
// source level; the backend carry-collection tests cover the same
// schema functionally, and `npm run build:website` typechecks Studio.
const studio = readFileSync(
  new URL("../src/studio.tsx", import.meta.url), "utf8");
const gvDocs = readFileSync(
  new URL("../public/gv.html", import.meta.url), "utf8");

test("normalizeCarryQuest preserves collection (not stripped)", () => {
  assert.match(studio, /function normalizeCollection\(/);
  assert.match(studio, /normalizeCollection\(o\.collection\)/);
  assert.match(studio, /collection \? \{ collection \} : \{\}/);
});

test("normalizeCollection bounds match the backend caps", () => {
  // active 1-32, pending 1-64, chance 0-1, slots <=64, points <=32,
  // entries <=256, tier/glow/shape 0-3, scale 0.5-3.
  assert.match(studio, /clampInt\(o\.activeLimit, 1, 32, 6\)/);
  assert.match(studio, /clampInt\(o\.pendingLimit, 1, 64, 10\)/);
  assert.match(studio, /num\(o\.upgradeChance, 0\.25\)/);
  assert.match(studio, /\.slice\(0, 64\)\.flatMap/);
  assert.match(studio, /\.slice\(0, 32\)/);
  assert.match(studio, /\.slice\(0, 256\)/);
  assert.match(studio, /clampInt\(q\.tier, 0, 3, 0\)/);
  assert.match(studio, /clampInt\(q\.glow, 0, 3, 0\)/);
  assert.match(studio, /Math\.min\(3, Math\.max\(0\.5, num\(q\.scale, 1\)\)\)/);
  for (const part of ["ears", "tail", "wings", "horns", "snout", "crest"]) {
    assert.ok(studio.includes(`part("${part}")`), `shape.${part}`);
  }
});

test("Studio validator accepts collection within bounds", () => {
  assert.match(studio, /CarryQuest collection entries must be 1-256/);
  assert.match(studio, /CarryQuest collection activeLimit must be an integer 1-32/);
  assert.match(studio, /CarryQuest collection pendingLimit must be an integer 1-64/);
});

test(".gv docs describe the collection catalog rules", () => {
  assert.match(gvDocs, /scene\.systems\.carryQuest\.collection/);
  assert.match(gvDocs, /activeLimit/);
  assert.match(gvDocs, /pendingLimit/);
});
