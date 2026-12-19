// Studio project -> .gv package compiler.
//
// Pure data + WebCrypto (browser and Node): no React, no DOM, so the
// node test suite exercises it directly and the workspace panel only
// adds file picking / download / upload around it.
//
// Container format is the existing GameVerse package format v1 — the
// same deterministic JSON container the backend builds and parses
// (GameVerse-Backend packages/game-package: {format:
// "gameverse-package", formatVersion: 1, manifest, files:
// [{path,size,sha256,contentBase64}]}, files sorted by path, manifest
// keys sorted, no timestamps). The developer gv-upload endpoint
// hash-verifies this container, extracts title/version/banner from
// the manifest + embedded thumbnail, runs validateScene on the entry
// scene, and lands the version in_review behind the auditor +
// admin-approval gate. Nothing here bypasses that gate.
//
// What compiles where:
//   Block nodes        -> scene.platforms (walkable boxes)
//   Ball / Cylinder    -> scene.objects (sphere / cylinder)
//   SpawnPoint (first) -> scene.spawn; Checkpoint -> checkpoints
//   TriggerZone        -> scene.triggers
//   Value / Signal     -> scene.runtime.variables
//   PointLight / SoundEmitter -> scene.runtime.entities (vfx / audio
//                        component declarations; also preserved below)
//   UI elements        -> scene.runtime.hud.elements
//   Scripts            -> scripts/<kind>/<name>.txt package files +
//                        scripts/index.json. They are packaged
//                        declarations, NOT executed: the .txt form is
//                        deliberate, because the package .js slot is
//                        the SDK JavaScript filter and these scripts
//                        are Lua-style drafts with no runtime yet.
//   Whole project      -> studio-project.json (tree/scripts/UI source
//                        of truth, re-importable in Studio)
//   Banner (optional)  -> thumbnail.png|jpg|webp, magic-byte checked,
//                        so name/version/banner all come from the file.
// An optional base scene (the scene-editor map) can be merged under
// the project: its platforms/objects/checkpoints/triggers/runtime are
// kept and the project declarations are appended/merged over it.

import {
  flatten, validateProject,
  type GvNode, type StudioProject, type Vec3,
} from "./studio-project.ts";

export const PACKAGE_FORMAT = "gameverse-package";
export const PACKAGE_FORMAT_VERSION = 1;
export const MAX_PACKAGE_BYTES = 32 * 1024 * 1024; // gv-upload limit
export const MAX_BANNER_BYTES = 5 * 1024 * 1024;
export const MAX_SCENE_BYTES = 2 * 1024 * 1024; // backend scene cap

export interface StudioBannerInput { bytes: Uint8Array }
export interface StudioPackageOptions {
  title: string;
  version: string;
  /** Existing game id to update; omit for a new game (a stable
   *  content-derived id is generated so the manifest is complete). */
  gameId?: string;
  developerId?: string;
  category?: string;
  description?: string;
  maxPlayers?: number;
  banner?: StudioBannerInput | null;
  /** Scene-editor scene (wire form) to merge the project over. */
  baseScene?: unknown;
}

export interface StudioPackageManifest {
  formatVersion: 1;
  gameId: string;
  developerId: string;
  title: string;
  name: string;
  version: string;
  category: string;
  description: string;
  engineCompatibility: string;
  entryScene: string;
  maxPlayers: number;
  gameMode: string;
  permissions: string[];
  assets: string[];
}

export interface CompiledStudioPackage {
  bytes: Uint8Array;
  filename: string;
  sha256: string;
  manifest: StudioPackageManifest;
  scene: Record<string, unknown>;
  files: Array<{ path: string; size: number; sha256: string }>;
  warnings: string[];
}

type Rec = Record<string, unknown>;
const isRecord = (v: unknown): v is Rec =>
  !!v && typeof v === "object" && !Array.isArray(v);
const clone = <T,>(v: T): T => JSON.parse(JSON.stringify(v)) as T;
const clamp = (n: number, lo: number, hi: number) =>
  Math.min(hi, Math.max(lo, n));
const finite = (v: unknown, fallback: number): number =>
  typeof v === "number" && Number.isFinite(v) ? v : fallback;
const vecOf = (v: unknown, fallback: Vec3): Vec3 => {
  const o = isRecord(v) ? v : {};
  return { x: clamp(finite(o.x, fallback.x), -1e6, 1e6),
    y: clamp(finite(o.y, fallback.y), -1e6, 1e6),
    z: clamp(finite(o.z, fallback.z), -1e6, 1e6) };
};
const hexOf = (v: unknown, fallback: string): string =>
  typeof v === "string" && /^#[0-9a-f]{6}$/i.test(v)
    ? v.toLowerCase() : fallback;
/** Display text safe for backend rtStr checks (no HTML/control). */
const cleanText = (v: string, max: number): string =>
  v.replace(/[<>\u0000-\u001f\u007f]/g, "").trim().slice(0, max);
export const slugify = (v: string, fallback = "game"): string => {
  const slug = v.toLowerCase().normalize("NFKD")
    .replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 48)
    .replace(/-+$/g, "");
  return slug || fallback;
};
/** Short stable suffix from an id, so compiled ids stay unique. */
function idSuffix(id: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < id.length; i++) {
    h ^= id.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h.toString(36).slice(0, 6);
}
const nodeObjectId = (node: GvNode): string =>
  `gvws-${slugify(node.name, node.className.toLowerCase()).slice(0, 40)}`
  + `-${idSuffix(node.id)}`;

/* ------------------------------------------------------------- banner */
export type BannerKind = "png" | "jpg" | "webp";
/** Magic-byte banner check (extension/MIME are never trusted),
 *  mirroring the backend validateBannerImage rules. */
export function bannerKind(bytes: Uint8Array): BannerKind | null {
  const starts = (sig: number[], off = 0) =>
    sig.every((b, i) => bytes[off + i] === b);
  if (bytes.length >= 8
      && starts([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))
    return "png";
  if (bytes.length >= 3 && starts([0xff, 0xd8, 0xff])) return "jpg";
  if (bytes.length >= 12 && starts([0x52, 0x49, 0x46, 0x46])
      && starts([0x57, 0x45, 0x42, 0x50], 8)) return "webp";
  return null;
}
export const bannerContentType = (kind: BannerKind): string =>
  kind === "png" ? "image/png" : kind === "jpg" ? "image/jpeg"
    : "image/webp";

/* -------------------------------------------------------- scene compile */
export interface CompiledScene {
  scene: Rec; warnings: string[];
}

export function compileProjectScene(
  project: StudioProject,
  opts: { title: string; maxPlayers: number; baseScene?: unknown },
): CompiledScene {
  const warnings: string[] = [];
  const base = isRecord(opts.baseScene) ? clone(opts.baseScene) : null;
  if (opts.baseScene !== undefined && opts.baseScene !== null && !base)
    throw new Error("Base scene must be a scene object.");
  if (base && (!Array.isArray(base.platforms) || !isRecord(base.spawn)))
    throw new Error("Base scene has no platforms/spawn to merge over.");

  const platforms: Rec[] = base ? clone(base.platforms as Rec[]) : [];
  const objects: Rec[] = base && Array.isArray(base.objects)
    ? clone(base.objects as Rec[]) : [];
  const checkpoints: Rec[] = base && Array.isArray(base.checkpoints)
    ? clone(base.checkpoints as Rec[]) : [];
  const triggers: Rec[] = base && Array.isArray(base.triggers)
    ? clone(base.triggers as Rec[]) : [];
  let spawn: Vec3 | null = base
    ? vecOf(base.spawn, { x: 0, y: 2, z: 0 }) : null;
  let spawnFromProject = false;

  const runtime: Rec = base && isRecord(base.runtime)
    ? clone(base.runtime) : { version: 1 };
  runtime.version = 1;
  const variables: Rec = isRecord(runtime.variables)
    ? runtime.variables : {};
  const entities: Rec[] = Array.isArray(runtime.entities)
    ? runtime.entities as Rec[] : [];
  const hud: Rec = isRecord(runtime.hud) ? runtime.hud : {};
  const hudElements: Rec[] = Array.isArray(hud.elements)
    ? hud.elements as Rec[] : [];

  const usedObjectIds = new Set(objects.map((o) => String(o.id ?? "")));
  const usedEntityIds = new Set(entities.map((e) => String(e.id ?? "")));
  const uniqueId = (id: string, used: Set<string>): string => {
    let out = id; let n = 2;
    while (used.has(out)) out = `${id.slice(0, 58)}-${n++}`;
    used.add(out);
    return out;
  };
  const variableName = (raw: string, fallback: string): string => {
    const clean = raw.replace(/[^A-Za-z0-9_]+/g, "_")
      .replace(/^[^A-Za-z]+/, "").slice(0, 64);
    return clean || fallback;
  };

  for (const { node } of flatten(project.root)) {
    const p = node.properties;
    const pos = vecOf(p.position, { x: 0, y: 1, z: 0 });
    switch (node.className) {
      case "World": case "Folder": case "Group":
        break; // containers: children carry absolute positions
      case "Block": {
        const size = vecOf(p.size, { x: 2, y: 2, z: 2 });
        if (finite(p.rotationY, 0) !== 0)
          warnings.push(`Block "${node.name}" rotation is not carried `
            + "into scene platforms (platforms are axis-aligned).");
        if (p.collide === false)
          warnings.push(`Block "${node.name}" has collide off, but `
            + "scene platforms are always solid.");
        platforms.push({ x: pos.x, y: pos.y, z: pos.z,
          w: clamp(Math.abs(size.x) || 1, 0.01, 100000),
          d: clamp(Math.abs(size.z) || 1, 0.01, 100000),
          h: clamp(Math.abs(size.y) || 1, 0.01, 100000),
          color: hexOf(p.color, "#7657ff") });
        break;
      }
      case "Ball": case "Cylinder": {
        const size = vecOf(p.size, { x: 2, y: 2, z: 2 });
        objects.push({
          id: uniqueId(nodeObjectId(node), usedObjectIds),
          type: node.className === "Ball" ? "sphere" : "cylinder",
          x: pos.x, y: pos.y, z: pos.z,
          sx: clamp(Math.abs(size.x) || 1, 0.01, 10000),
          sy: clamp(Math.abs(size.y) || 1, 0.01, 10000),
          sz: clamp(Math.abs(size.z) || 1, 0.01, 10000),
          rotY: clamp(finite(p.rotationY, 0), -36000, 36000),
          color: hexOf(p.color, "#7657ff"),
          solid: p.collide !== false,
        });
        break;
      }
      case "SpawnPoint":
        if (!spawnFromProject) {
          spawn = pos; spawnFromProject = true;
        } else {
          warnings.push(`Extra SpawnPoint "${node.name}" is preserved `
            + "in studio-project.json; the scene spawn is the first one.");
        }
        break;
      case "Checkpoint":
        checkpoints.push({ x: pos.x, y: pos.y, z: pos.z });
        break;
      case "TriggerZone": {
        const action = typeof p.action === "string" && p.action.trim()
          ? p.action.trim() : "message";
        triggers.push({ x: pos.x, y: pos.y, z: pos.z,
          r: clamp(finite(p.radius, 3) || 3, 0.01, 10000),
          action: slugify(action, "message").slice(0, 64),
          message: cleanText(`${node.name}: ${action}`, 500) });
        break;
      }
      case "Value": {
        const name = variableName(node.name, "value");
        if (name in variables)
          warnings.push(`Value "${node.name}" overwrites runtime `
            + `variable "${name}" from the base scene/project.`);
        variables[name] = finite(p.value, 0);
        break;
      }
      case "Signal": {
        const name = `signal_${variableName(node.name, "signal")}`;
        if (!(name in variables)) variables[name] = 0;
        break;
      }
      case "PointLight":
        entities.push({
          id: uniqueId(nodeObjectId(node), usedEntityIds),
          name: cleanText(node.name, 128) || "Point light",
          tags: ["studio-light"],
          transform: { position: pos },
          components: { vfx: { kind: "point-light",
            color: hexOf(p.color, "#ffd166"),
            brightness: clamp(finite(p.brightness, 1), 0, 10),
            range: clamp(finite(p.range, 12), 0, 200) } },
        });
        warnings.push(`PointLight "${node.name}" is declared as a `
          + "runtime vfx entity and preserved in studio-project.json; "
          + "scene platforms/objects have no light primitive yet.");
        break;
      case "SoundEmitter":
        entities.push({
          id: uniqueId(nodeObjectId(node), usedEntityIds),
          name: cleanText(node.name, 128) || "Sound emitter",
          tags: ["studio-sound"],
          transform: { position: pos },
          components: { audio: {
            asset: cleanText(typeof p.asset === "string" ? p.asset : "", 256),
            volume: clamp(finite(p.volume, 0.8), 0, 1),
            loop: p.loop === true } },
        });
        warnings.push(`SoundEmitter "${node.name}" is declared as a `
          + "runtime audio entity and preserved in "
          + "studio-project.json; no audio file is bundled by Studio yet.");
        break;
      default:
        warnings.push(`Node "${node.name}" (${node.className}) has no `
          + "scene mapping; it is preserved in studio-project.json.");
    }
  }

  // UI builder -> runtime HUD (extra developer elements only; the
  // gvws- prefix can never collide with a protected default button id).
  const usedHudIds = new Set(hudElements.map((e) => String(e.id ?? "")));
  for (const el of project.ui) {
    if (!el.visible) {
      warnings.push(`UI element "${el.text}" is hidden, so it is not `
        + "declared in the packaged HUD.");
      continue;
    }
    const kind = el.kind === "label" ? "text" : el.kind;
    const element: Rec = {
      id: uniqueId(
        `gvws-ui-${slugify(el.text, el.kind).slice(0, 36)}-${idSuffix(el.id)}`,
        usedHudIds),
      kind,
      label: cleanText(el.text, 128) || el.kind,
      anchor: el.anchor,
    };
    if (el.kind === "bar" || el.kind === "chip") {
      element.value = clamp(finite(el.value, 0), -1e9, 1e9);
      element.max = clamp(finite(el.max, 100) || 100, 0, 1e9);
    }
    hudElements.push(element);
  }

  if (platforms.length === 0) {
    platforms.push({ x: 0, y: 0, z: 0, w: 40, d: 40, h: 1,
      color: "#2e9e4f" });
    warnings.push("Project has no Block ground, so a default 40x40 "
      + "ground platform was added (scene needs at least one platform).");
  }
  if (!spawn) {
    spawn = { x: 0, y: 2, z: 0 };
    warnings.push("Project has no SpawnPoint, so spawn defaults to "
      + "(0, 2, 0).");
  }
  // Backend validateScene caps: fail here with a clear message instead
  // of letting the upload bounce.
  const caps: Array<[string, number, number]> = [
    ["platforms", platforms.length, 5000],
    ["objects", objects.length, 2000],
    ["checkpoints", checkpoints.length, 200],
    ["triggers", triggers.length, 200],
    ["runtime HUD elements", hudElements.length, 128],
    ["runtime entities", entities.length, 2000],
    ["runtime variables", Object.keys(variables).length, 256],
  ];
  for (const [label, count, cap] of caps)
    if (count > cap)
      throw new Error(`Compiled scene has ${count} ${label}; `
        + `the limit is ${cap}. Remove some nodes/elements first.`);

  if (Object.keys(variables).length) runtime.variables = variables;
  if (entities.length) runtime.entities = entities;
  if (hudElements.length) runtime.hud = { ...hud, enabled: true,
    elements: hudElements };
  const multiplayer: Rec = isRecord(runtime.multiplayer)
    ? runtime.multiplayer : {};
  runtime.multiplayer = { ...multiplayer, enabled: true,
    maxPlayers: opts.maxPlayers };

  const scene: Rec = {
    ...(base ?? {}),
    format: "3d", version: 4,
    name: cleanText(opts.title, 128) || "Game",
    spawn, platforms, checkpoints, objects, triggers,
    voidY: base ? finite(base.voidY, -20) : -20,
    sky: base && isRecord(base.sky) ? base.sky
      : { color: "#87ceeb", fog: 120 },
    rules: base && isRecord(base.rules) ? base.rules
      : { winCondition: "collect_all", lives: 5, timerSec: 0,
          scoreTarget: 100 },
    runtime,
  };
  if (!base) delete scene.finish;
  return { scene, warnings };
}

/* ------------------------------------------------------------ container */
async function sha256Hex(data: Uint8Array | string): Promise<string> {
  const bytes = typeof data === "string"
    ? new TextEncoder().encode(data) : data;
  const digest = await crypto.subtle.digest(
    "SHA-256", bytes as BufferSource);
  return [...new Uint8Array(digest)]
    .map((b) => b.toString(16).padStart(2, "0")).join("");
}
function bytesToBase64(bytes: Uint8Array): string {
  let s = "";
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk)
    s += String.fromCharCode(...bytes.subarray(i, i + chunk));
  return btoa(s);
}
function base64ToBytes(b64: string): Uint8Array | null {
  try {
    const bin = atob(b64);
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  } catch { return null; }
}
function stableStringify(value: unknown): string {
  if (value === null || typeof value !== "object")
    return JSON.stringify(value) ?? "null";
  if (Array.isArray(value))
    return `[${value.map(stableStringify).join(",")}]`;
  const entries = Object.entries(value as Rec)
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
  return `{${entries.map(([k, v]) =>
    `${JSON.stringify(k)}:${stableStringify(v)}`).join(",")}}`;
}

const VERSION_RE = /^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/;

export async function compileStudioPackage(
  project: StudioProject, opts: StudioPackageOptions,
): Promise<CompiledStudioPackage> {
  const title = opts.title.trim();
  if (title.length < 3 || title.length > 60)
    throw new Error("Game title must be 3-60 characters "
      + "(it is written into the .gv manifest).");
  const version = opts.version.trim();
  if (!VERSION_RE.test(version))
    throw new Error(`Version "${opts.version}" must look like 1.0.0.`);
  const maxPlayers = clamp(Math.round(finite(opts.maxPlayers, 20)) || 20,
    1, 50);
  const projectErrors = validateProject(project)
    .filter((i) => i.level === "error");
  if (projectErrors.length)
    throw new Error("Studio project has errors: "
      + projectErrors.map((i) => i.message).join("; "));

  let bannerPath: string | null = null;
  if (opts.banner) {
    const { bytes } = opts.banner;
    if (bytes.length === 0) throw new Error("Banner image is empty.");
    if (bytes.length > MAX_BANNER_BYTES)
      throw new Error("Banner image must be 5MB or smaller.");
    const kind = bannerKind(bytes);
    if (!kind)
      throw new Error("Banner image must be PNG, JPEG or WebP "
        + "(checked by file content, not name).");
    bannerPath = `thumbnail.${kind}`;
  }

  const { scene, warnings } = compileProjectScene(project,
    { title, maxPlayers, baseScene: opts.baseScene });
  const sceneText = JSON.stringify(scene);
  if (new TextEncoder().encode(sceneText).length > MAX_SCENE_BYTES)
    throw new Error("Compiled scene is over the 2MB scene limit.");

  const files = new Map<string, Uint8Array | string>();
  files.set("scene.json", sceneText);
  files.set("studio-project.json", JSON.stringify(project, null, 2));

  const scriptIndex: Array<{ name: string; kind: string; path: string }> = [];
  const usedScriptPaths = new Set<string>();
  for (const script of project.scripts) {
    if (script.source.includes("\0"))
      throw new Error(`Script "${script.name}" contains a null byte.`);
    let path = `scripts/${script.kind}/`
      + `${slugify(script.name, "script")}.txt`;
    let n = 2;
    while (usedScriptPaths.has(path))
      path = `scripts/${script.kind}/`
        + `${slugify(script.name, "script")}-${n++}.txt`;
    usedScriptPaths.add(path);
    files.set(path, script.source);
    scriptIndex.push({ name: script.name, kind: script.kind, path });
    if (!script.source.trim())
      warnings.push(`Script "${script.name}" (${script.kind}) is `
        + "empty; it is packaged as an empty declaration file.");
  }
  files.set("scripts/index.json", JSON.stringify({
    format: "gameverse-studio-scripts", version: 1,
    note: "Packaged declarations; not executed by the current runtime.",
    scripts: scriptIndex,
  }, null, 2));
  if (project.scripts.length)
    warnings.push(`${project.scripts.length} script(s) are packaged `
      + "as declarations under scripts/; they are not executed yet "
      + "(gameplay logic still comes from the scene/runtime "
      + "declarations and Studio C/C++/visual logic).");
  if (bannerPath && opts.banner) files.set(bannerPath, opts.banner.bytes);

  const gameId = opts.gameId?.trim()
    || `studio-${slugify(title)}-`
      + (await sha256Hex(JSON.stringify(project) + title)).slice(0, 8);
  const manifest: StudioPackageManifest = {
    formatVersion: 1,
    gameId,
    developerId: opts.developerId?.trim() || "studio-developer",
    title, name: title, version,
    category: slugify(opts.category ?? "adventure", "adventure"),
    description: (opts.description ?? "").slice(0, 2000),
    engineCompatibility: ">=0.1.0",
    entryScene: "scene.json",
    maxPlayers,
    gameMode: slugify(opts.category ?? "adventure", "adventure"),
    permissions: [],
    assets: [...files.keys(), "gameverse.json"].sort(),
  };
  files.set("gameverse.json", JSON.stringify(manifest, null, 2));

  const entries: Rec[] = [];
  const fileMeta: CompiledStudioPackage["files"] = [];
  for (const path of [...files.keys()].sort()) {
    const value = files.get(path)!;
    const bytes = typeof value === "string"
      ? new TextEncoder().encode(value) : value;
    const sha256 = await sha256Hex(bytes);
    fileMeta.push({ path, size: bytes.length, sha256 });
    entries.push({ path, size: bytes.length, sha256,
      contentBase64: bytesToBase64(bytes) });
  }
  const container = `{"format":${JSON.stringify(PACKAGE_FORMAT)},`
    + `"formatVersion":${PACKAGE_FORMAT_VERSION},`
    + `"manifest":${stableStringify(manifest)},`
    + `"files":${stableStringify(entries)}}`;
  const bytes = new TextEncoder().encode(container);
  if (bytes.length > MAX_PACKAGE_BYTES)
    throw new Error(`Compiled .gv is ${(bytes.length / 1048576).toFixed(1)}`
      + " MB; the upload limit is 32 MB.");
  return {
    bytes,
    filename: `${slugify(title)}-${version}.gv`,
    sha256: await sha256Hex(bytes),
    manifest, scene, files: fileMeta, warnings,
  };
}

/* --------------------------------------------------------------- reader */
export interface ParsedStudioPackage {
  manifest: StudioPackageManifest;
  files: Map<string, Uint8Array>;
  scene: Rec;
  banner: { path: string; bytes: Uint8Array; contentType: string } | null;
}

const BANNER_NAMES = [
  "thumbnail.webp", "thumbnail.png", "thumbnail.jpg", "thumbnail.jpeg",
  "banner.webp", "banner.png", "banner.jpg", "banner.jpeg",
  "cover.webp", "cover.png", "cover.jpg", "cover.jpeg",
];

/** Parse + hash-verify a .gv container the way the backend does, and
 *  read title/version/banner back out of the file alone. Throws with
 *  a plain message on any structural/hash problem. */
export async function parseStudioPackage(
  bytes: Uint8Array,
): Promise<ParsedStudioPackage> {
  let container: Rec;
  try {
    const parsed: unknown = JSON.parse(new TextDecoder().decode(bytes));
    if (!isRecord(parsed)) throw new Error("not an object");
    container = parsed;
  } catch {
    throw new Error("File is not a valid .gv package container.");
  }
  if (container.format !== PACKAGE_FORMAT
      || container.formatVersion !== PACKAGE_FORMAT_VERSION)
    throw new Error("Unsupported .gv package format/version.");
  if (!isRecord(container.manifest))
    throw new Error(".gv package has no manifest.");
  const manifest = container.manifest as unknown as StudioPackageManifest;
  if (!Array.isArray(container.files))
    throw new Error(".gv package file list is missing.");
  const files = new Map<string, Uint8Array>();
  for (const raw of container.files) {
    const entry = isRecord(raw) ? raw : {};
    const path = typeof entry.path === "string" ? entry.path : "";
    if (!path || files.has(path))
      throw new Error(`Duplicate or empty file entry: ${path}`);
    if (typeof entry.contentBase64 !== "string")
      throw new Error(`${path} has no content.`);
    const content = base64ToBytes(entry.contentBase64);
    if (!content) throw new Error(`${path} is not valid base64.`);
    if (entry.size !== content.length)
      throw new Error(`${path} size does not match its content.`);
    if (entry.sha256 !== await sha256Hex(content))
      throw new Error(`${path} failed SHA-256 verification.`);
    files.set(path, content);
  }
  const entryScene = typeof manifest.entryScene === "string"
    ? manifest.entryScene : "scene.json";
  const sceneBytes = files.get(entryScene);
  if (!sceneBytes)
    throw new Error(`Entry scene "${entryScene}" is not in the package.`);
  let scene: Rec;
  try {
    const parsed: unknown = JSON.parse(new TextDecoder().decode(sceneBytes));
    if (!isRecord(parsed)) throw new Error("not an object");
    scene = parsed;
  } catch {
    throw new Error("Entry scene in the .gv file is not valid JSON.");
  }
  let banner: ParsedStudioPackage["banner"] = null;
  const byLower = new Map([...files.keys()]
    .map((p) => [p.toLowerCase(), p]));
  let bannerPath: string | undefined;
  for (const name of BANNER_NAMES) {
    bannerPath = byLower.get(name);
    if (bannerPath) break;
  }
  if (bannerPath) {
    const bannerBytes = files.get(bannerPath)!;
    const kind = bannerKind(bannerBytes);
    if (kind) banner = { path: bannerPath, bytes: bannerBytes,
      contentType: bannerContentType(kind) };
  }
  return { manifest, files, scene, banner };
}
