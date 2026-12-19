import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  addNode, addUiElement, createProject, insertAsset, updateUiElement,
} from "../src/studio-project.ts";
import {
  bannerKind, compileProjectScene, compileStudioPackage,
  parseStudioPackage,
} from "../src/studio-package.ts";

const workspace = readFileSync(
  new URL("../src/studio-workspace.tsx", import.meta.url), "utf8");
const studio = readFileSync(
  new URL("../src/studio.tsx", import.meta.url), "utf8");
const gvDocs = readFileSync(
  new URL("../public/gv.html", import.meta.url), "utf8");

// 1x1-ish PNG magic + payload (banner checks are magic-byte based).
const pngBanner = new Uint8Array(
  [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3, 4, 5]);

function sampleProject() {
  let p = createProject();
  const map = p.root.children.find((c) => c.name === "Map")!;
  p = addNode(p, map.id, "Ball", "Glow Orb",
    { position: { x: 3, y: 2, z: -4 }, color: "#35c8ff" }).project;
  p = addNode(p, map.id, "TriggerZone", "Coin Zone",
    { position: { x: 0, y: 2, z: -6 }, radius: 2.5,
      action: "collect" }).project;
  p = insertAsset(p, map.id, "gv-lamp").project;
  const ui = addUiElement(p, "button");
  p = updateUiElement(ui.project, ui.id,
    { text: "Shop", anchor: "bottom-right" });
  return p;
}

test("sample Studio project packages to a parseable .gv "
    + "(name/version/banner from the file alone)", async () => {
  const built = await compileStudioPackage(sampleProject(), {
    title: "Orb Adventure", version: "1.2.3",
    gameId: "game-123", developerId: "dev-9",
    category: "adventure", maxPlayers: 12,
    banner: { bytes: pngBanner },
  });
  assert.equal(built.filename, "orb-adventure-1.2.3.gv");
  assert.match(built.sha256, /^[0-9a-f]{64}$/);
  const paths = built.files.map((f) => f.path);
  for (const expected of ["scene.json", "gameverse.json",
      "studio-project.json", "scripts/index.json",
      "scripts/server/main.txt", "scripts/local/hudcontroller.txt",
      "scripts/module/config.txt", "thumbnail.png"])
    assert.ok(paths.includes(expected), expected);
  assert.deepEqual([...paths].sort(), paths); // deterministic order
  assert.ok(built.manifest.assets.includes("thumbnail.png"));

  // Read it back with no side information: title, version and the
  // banner all come out of the package bytes themselves.
  const parsed = await parseStudioPackage(built.bytes);
  assert.equal(parsed.manifest.title, "Orb Adventure");
  assert.equal(parsed.manifest.version, "1.2.3");
  assert.equal(parsed.manifest.gameId, "game-123");
  assert.equal(parsed.manifest.maxPlayers, 12);
  assert.equal(parsed.manifest.entryScene, "scene.json");
  assert.equal(parsed.banner?.path, "thumbnail.png");
  assert.equal(parsed.banner?.contentType, "image/png");
  assert.deepEqual(parsed.banner?.bytes, pngBanner);

  // Scene is a valid v4 shape for backend validateScene's core rules.
  const scene = parsed.scene as any;
  assert.equal(scene.format, "3d");
  assert.equal(scene.version, 4);
  assert.deepEqual(scene.spawn, { x: 0, y: 2, z: 0 });
  assert.ok(scene.platforms.length >= 1);
  assert.ok(scene.platforms.some((pl: any) => pl.w === 40 && pl.d === 40));
  assert.equal(scene.checkpoints.length, 1);
  assert.ok(scene.objects.some((o: any) =>
    o.type === "sphere" && o.color === "#35c8ff"));
  assert.ok(scene.triggers.some((t: any) =>
    t.action === "collect" && t.r === 2.5));
  // Value + Signal became runtime variables; UI became HUD elements;
  // lobby size is developer-chosen and carried in the runtime.
  assert.equal(scene.runtime.variables.RoundScore, 0);
  assert.equal(scene.runtime.variables.signal_RoundStarted, 0);
  const hud = scene.runtime.hud.elements;
  assert.ok(hud.some((e: any) => e.kind === "chip"));
  assert.ok(hud.some((e: any) =>
    e.kind === "button" && e.label === "Shop"
    && e.anchor === "bottom-right" && e.id.startsWith("gvws-ui-")));
  assert.equal(scene.runtime.multiplayer.maxPlayers, 12);
  // Scripts ride along verbatim as declarations.
  const main = new TextDecoder().decode(
    parsed.files.get("scripts/server/main.txt"));
  assert.match(main, /Server script/);
  const project = JSON.parse(new TextDecoder().decode(
    parsed.files.get("studio-project.json")));
  assert.equal(project.format, "gameverse-studio-project");
  // Honest warnings: scripts are not executed, lamp has no primitive.
  assert.ok(built.warnings.some((w) => /not executed/.test(w)));
  assert.ok(built.warnings.some((w) => /PointLight/.test(w)));
});

test("packaging is deterministic and tampering is detected", async () => {
  const project = sampleProject();
  const opts = { title: "Orb Adventure", version: "1.0.0",
    gameId: "game-123", banner: { bytes: pngBanner } };
  const a = await compileStudioPackage(project, opts);
  const b = await compileStudioPackage(project, opts);
  assert.deepEqual(a.bytes, b.bytes);
  assert.equal(a.sha256, b.sha256);

  const container = JSON.parse(new TextDecoder().decode(a.bytes));
  const entry = container.files.find(
    (f: any) => f.path === "scene.json");
  entry.contentBase64 = btoa('{"format":"3d","evil":true}   ');
  await assert.rejects(
    parseStudioPackage(new TextEncoder().encode(
      JSON.stringify(container))),
    /SHA-256|size/);
  await assert.rejects(
    parseStudioPackage(new TextEncoder().encode("{}")),
    /format|manifest/);
});

test("no banner / no game id still packages (new-game id generated)", async () => {
  const built = await compileStudioPackage(createProject(), {
    title: "Fresh Game", version: "1.0.0",
  });
  assert.match(built.manifest.gameId, /^studio-fresh-game-[0-9a-f]{8}$/);
  const parsed = await parseStudioPackage(built.bytes);
  assert.equal(parsed.banner, null);
  assert.equal(parsed.manifest.title, "Fresh Game");
});

test("invalid title/version/banner are refused before packaging", async () => {
  const p = createProject();
  await assert.rejects(compileStudioPackage(p,
    { title: "No", version: "1.0.0" }), /3-60/);
  await assert.rejects(compileStudioPackage(p,
    { title: "Fine Title", version: "v1" }), /1\.0\.0/);
  await assert.rejects(compileStudioPackage(p,
    { title: "Fine Title", version: "1.0.0",
      banner: { bytes: new Uint8Array([1, 2, 3]) } }), /PNG, JPEG or WebP/);
  assert.equal(bannerKind(pngBanner), "png");
  assert.equal(bannerKind(new Uint8Array([0xff, 0xd8, 0xff, 0])), "jpg");
  assert.equal(bannerKind(new Uint8Array(
    [0x52, 0x49, 0x46, 0x46, 0, 0, 0, 0, 0x57, 0x45, 0x42, 0x50])),
    "webp");
});

test("project merges over a base scene-editor map", () => {
  const base = {
    format: "3d", version: 4, name: "Base",
    spawn: { x: 9, y: 9, z: 9 },
    platforms: [{ x: 0, y: 0, z: 0, w: 10, d: 10, h: 1 }],
    checkpoints: [], objects: [{ id: "base-box", type: "box",
      x: 1, y: 1, z: 1 }], triggers: [], voidY: -30,
    sky: { color: "#000000", fog: 10 },
    rules: { winCondition: "finish", lives: 3, timerSec: 60,
      scoreTarget: 50 },
    finish: { x: 0, y: 1, z: 5, w: 2, d: 2, h: 2 },
  };
  const { scene } = compileProjectScene(sampleProject(),
    { title: "Merged", maxPlayers: 8, baseScene: base });
  const s = scene as any;
  assert.equal(s.platforms.length, 2); // base + project Ground block
  assert.ok(s.objects.some((o: any) => o.id === "base-box"));
  assert.deepEqual(s.spawn, { x: 0, y: 2, z: 0 }); // project spawn wins
  assert.equal(s.finish.z, 5); // base finish kept
  assert.equal(s.rules.winCondition, "finish");
  assert.equal(s.runtime.multiplayer.maxPlayers, 8);
  assert.throws(() => compileProjectScene(sampleProject(),
    { title: "X Game", maxPlayers: 8, baseScene: { nope: true } }),
    /platforms\/spawn/);
});

test("Studio workspace wires Download .gv + audit deploy", () => {
  assert.match(workspace, /compileStudioPackage/);
  assert.match(workspace, /Download \.gv/);
  assert.match(workspace, /developerUploadGv/);
  assert.match(workspace, /in review/);
  assert.match(workspace, /audit PASS \+ admin approval/);
  assert.doesNotMatch(workspace, /does not change what Deploy sends/);
  assert.match(studio, /<StudioWorkspace gameId=\{gameId\}/);
  assert.match(studio, /getBaseScene=/);
  assert.match(studio, /developerId=\{user\.id\}/);
});

test(".gv docs explain Studio project packaging in Bengali", () => {
  assert.match(gvDocs, /Download \.gv/);
  assert.match(gvDocs, /thumbnail\.png/);
  assert.match(gvDocs, /in_review|in review/);
});
