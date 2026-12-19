// GameVerse Studio project model — original foundation for the visual
// workspace panels (instance tree, scripts, asset catalog, UI builder,
// play-test checks). Pure data + functions: no React, no DOM, so the
// node test suite exercises it directly.
//
// A StudioProject is a declarative document. It is edited in the
// browser, persisted per game in localStorage, and can be exported /
// imported as JSON. studio-package.ts compiles it (tree/scripts/UI)
// into a .gv package — downloadable, or deployable through the
// audit-protected developer gv-upload endpoint. Scripts are packaged
// as declarations; they are not executed in the browser or by the
// current runtime yet.

export type Vec3 = { x: number; y: number; z: number };
export type PropValue = string | number | boolean | Vec3;
export type PropKind = "string" | "number" | "boolean" | "color" | "vector3";

export interface PropDef {
  key: string; label: string; kind: PropKind; fallback: PropValue;
  min?: number; max?: number; step?: number;
}

export interface GvNode {
  id: string; className: string; name: string;
  properties: Record<string, PropValue>;
  children: GvNode[];
}

export type ScriptKind = "server" | "local" | "module";
export interface GvScript { id: string; name: string; kind: ScriptKind; source: string }

export type UiKind = "label" | "button" | "bar" | "chip";
export type UiAnchor = "top-left" | "top-center" | "top-right"
  | "center" | "bottom-left" | "bottom-center" | "bottom-right";
export interface GvUiElement {
  id: string; kind: UiKind; text: string; anchor: UiAnchor;
  visible: boolean; value: number; max: number;
}

export interface StudioProject {
  format: "gameverse-studio-project"; version: 1;
  root: GvNode; scripts: GvScript[]; ui: GvUiElement[];
}

export interface ClassDef {
  label: string; description: string; container: boolean;
  properties: PropDef[];
}

const vec = (x: number, y: number, z: number): Vec3 => ({ x, y, z });
const spatial: PropDef[] = [
  { key: "position", label: "Position", kind: "vector3", fallback: vec(0, 1, 0), step: 0.5 },
  { key: "size", label: "Size", kind: "vector3", fallback: vec(2, 2, 2), step: 0.5 },
  { key: "rotationY", label: "Rotation Y (deg)", kind: "number", fallback: 0, min: -360, max: 360, step: 5 },
  { key: "color", label: "Color", kind: "color", fallback: "#7657ff" },
  { key: "anchored", label: "Anchored (never falls)", kind: "boolean", fallback: true },
  { key: "collide", label: "Collides / can stand on", kind: "boolean", fallback: true },
  { key: "transparency", label: "Transparency 0-1", kind: "number", fallback: 0, min: 0, max: 1, step: 0.05 },
];
const point: PropDef[] = [
  { key: "position", label: "Position", kind: "vector3", fallback: vec(0, 2, 0), step: 0.5 },
];

/** Node classes a developer can place in the tree. GameVerse-original
 *  vocabulary: containers group things, spatial classes describe
 *  geometry, and leaf classes declare behaviour hooks. */
export const NODE_CLASSES: Record<string, ClassDef> = {
  World: { label: "World", container: true, properties: [],
    description: "Root of the game tree. Exactly one per project." },
  Folder: { label: "Folder", container: true, properties: [],
    description: "Plain grouping node with no behaviour of its own." },
  Group: { label: "Group", container: true, properties: point,
    description: "Grouped objects that move/act together." },
  Block: { label: "Block", container: true, properties: spatial,
    description: "Box-shaped solid geometry." },
  Ball: { label: "Ball", container: true, properties: spatial,
    description: "Sphere-shaped geometry." },
  Cylinder: { label: "Cylinder", container: true, properties: spatial,
    description: "Cylinder-shaped geometry." },
  SpawnPoint: { label: "Spawn point", container: false, properties: point,
    description: "Where players enter the world." },
  Checkpoint: { label: "Checkpoint", container: false, properties: point,
    description: "Respawn point once a player reaches it." },
  TriggerZone: { label: "Trigger zone", container: false,
    description: "Invisible sphere that fires when a player enters.",
    properties: [...point,
      { key: "radius", label: "Radius", kind: "number", fallback: 3, min: 0.1, max: 200, step: 0.5 },
      { key: "action", label: "Action name", kind: "string", fallback: "message" }] },
  PointLight: { label: "Point light", container: false,
    description: "Light source placed in the world.",
    properties: [...point,
      { key: "color", label: "Color", kind: "color", fallback: "#ffd166" },
      { key: "brightness", label: "Brightness", kind: "number", fallback: 1, min: 0, max: 10, step: 0.1 },
      { key: "range", label: "Range", kind: "number", fallback: 12, min: 0, max: 200, step: 1 }] },
  SoundEmitter: { label: "Sound emitter", container: false,
    description: "Positional sound declared by asset name.",
    properties: [...point,
      { key: "asset", label: "Sound asset", kind: "string", fallback: "" },
      { key: "volume", label: "Volume 0-1", kind: "number", fallback: 0.8, min: 0, max: 1, step: 0.05 },
      { key: "loop", label: "Loop", kind: "boolean", fallback: false }] },
  Signal: { label: "Signal", container: false, properties: [],
    description: "Named event other scripts can listen for." },
  Value: { label: "Value", container: false,
    description: "A named number other scripts can read/write.",
    properties: [{ key: "value", label: "Value", kind: "number", fallback: 0, step: 1 }] },
};
export const ADDABLE_CLASSES = Object.keys(NODE_CLASSES)
  .filter((c) => c !== "World");

export const MAX_NODES = 2000;
export const MAX_DEPTH = 32;
export const MAX_SCRIPTS = 128;
export const MAX_SCRIPT_CHARS = 65536;
export const MAX_UI = 128;

let counter = 0;
export const newId = (prefix: string): string =>
  `${prefix}-${Date.now().toString(36)}-${(++counter).toString(36)}-` +
  Math.random().toString(36).slice(2, 7);

const clone = <T,>(v: T): T => JSON.parse(JSON.stringify(v)) as T;

export function makeNode(className: string, name?: string,
    properties: Record<string, PropValue> = {}): GvNode {
  const def = NODE_CLASSES[className];
  if (!def) throw new Error(`Unknown node class "${className}".`);
  const props: Record<string, PropValue> = {};
  for (const p of def.properties) props[p.key] = clone(p.fallback);
  Object.assign(props, clone(properties));
  return { id: newId("node"), className,
    name: (name ?? def.label).slice(0, 60), properties: props, children: [] };
}

const SCRIPT_STARTERS: Record<ScriptKind, string> = {
  server: "-- Server script: runs once on the game server.\n" +
    "-- Game rules, scoring and shared state belong here.\n\n" +
    "local function onPlayerJoined(player)\n  print(player.name .. \" joined\")\nend\n",
  local: "-- Local script: runs on each player's device.\n" +
    "-- HUD updates and local effects belong here.\n\n" +
    "local function onStart()\n  print(\"HUD ready\")\nend\n",
  module: "-- Module: shared helpers other scripts can require.\n\n" +
    "local Config = {\n  roundSeconds = 120,\n  pointsPerCoin = 10,\n}\n\nreturn Config\n",
};

export function createProject(): StudioProject {
  const root = makeNode("World", "Game");
  const map = makeNode("Folder", "Map");
  map.children.push(makeNode("SpawnPoint", "Spawn"));
  map.children.push(makeNode("Block", "Ground",
    { position: vec(0, 0, 0), size: vec(40, 1, 40), color: "#2e9e4f" }));
  map.children.push(makeNode("Checkpoint", "Checkpoint 1",
    { position: vec(0, 2, -12) }));
  const logic = makeNode("Folder", "Logic");
  logic.children.push(makeNode("Signal", "RoundStarted"));
  logic.children.push(makeNode("Value", "RoundScore"));
  root.children.push(map, logic, makeNode("Folder", "Interface"));
  return {
    format: "gameverse-studio-project", version: 1, root,
    scripts: [
      { id: newId("script"), name: "Main", kind: "server",
        source: SCRIPT_STARTERS.server },
      { id: newId("script"), name: "HudController", kind: "local",
        source: SCRIPT_STARTERS.local },
      { id: newId("script"), name: "Config", kind: "module",
        source: SCRIPT_STARTERS.module },
    ],
    ui: [
      { id: newId("ui"), kind: "chip", text: "Coins: 0",
        anchor: "top-left", visible: true, value: 0, max: 100 },
      { id: newId("ui"), kind: "bar", text: "Health",
        anchor: "bottom-left", visible: true, value: 100, max: 100 },
    ],
  };
}

/* ------------------------------------------------------------ tree read */
export function findNode(root: GvNode, id: string): GvNode | null {
  if (root.id === id) return root;
  for (const c of root.children) {
    const hit = findNode(c, id);
    if (hit) return hit;
  }
  return null;
}
export function findParent(root: GvNode, id: string): GvNode | null {
  for (const c of root.children) {
    if (c.id === id) return root;
    const hit = findParent(c, id);
    if (hit) return hit;
  }
  return null;
}
export interface FlatNode { node: GvNode; depth: number; parentId: string | null }
export function flatten(root: GvNode): FlatNode[] {
  const out: FlatNode[] = [];
  const walk = (node: GvNode, depth: number, parentId: string | null) => {
    out.push({ node, depth, parentId });
    for (const c of node.children) walk(c, depth + 1, node.id);
  };
  walk(root, 0, null);
  return out;
}
export const countNodes = (root: GvNode): number => flatten(root).length;
const isDescendant = (ancestor: GvNode, id: string): boolean =>
  ancestor.children.some((c) => c.id === id || isDescendant(c, id));

/* ----------------------------------------------------------- tree write */
function edited(p: StudioProject): StudioProject { return clone(p); }

export function addNode(p: StudioProject, parentId: string,
    className: string, name?: string,
    properties: Record<string, PropValue> = {}):
    { project: StudioProject; id: string } {
  if (className === "World") throw new Error("A project has exactly one World root.");
  if (countNodes(p.root) >= MAX_NODES)
    throw new Error(`Node limit reached (${MAX_NODES}).`);
  const next = edited(p);
  const parent = findNode(next.root, parentId);
  if (!parent) throw new Error("Parent node no longer exists.");
  if (!NODE_CLASSES[parent.className]?.container)
    throw new Error(`${parent.className} cannot contain child nodes.`);
  const node = makeNode(className, name, properties);
  parent.children.push(node);
  return { project: next, id: node.id };
}

export function renameNode(p: StudioProject, id: string, name: string):
    StudioProject {
  const clean = name.trim().slice(0, 60);
  if (!clean) throw new Error("Name must be 1-60 characters.");
  const next = edited(p);
  const node = findNode(next.root, id);
  if (!node) throw new Error("Node no longer exists.");
  node.name = clean;
  return next;
}

export function deleteNode(p: StudioProject, id: string): StudioProject {
  if (id === p.root.id) throw new Error("The World root cannot be deleted.");
  const next = edited(p);
  const parent = findParent(next.root, id);
  if (!parent) throw new Error("Node no longer exists.");
  parent.children = parent.children.filter((c) => c.id !== id);
  return next;
}

export function duplicateNode(p: StudioProject, id: string):
    { project: StudioProject; id: string } {
  if (id === p.root.id) throw new Error("The World root cannot be duplicated.");
  const next = edited(p);
  const parent = findParent(next.root, id);
  const node = findNode(next.root, id);
  if (!parent || !node) throw new Error("Node no longer exists.");
  if (countNodes(next.root) + countNodes(node) > MAX_NODES)
    throw new Error(`Duplicating would pass the ${MAX_NODES}-node limit.`);
  const copy = clone(node);
  const reId = (n: GvNode) => { n.id = newId("node"); n.children.forEach(reId); };
  reId(copy);
  copy.name = `${node.name} copy`.slice(0, 60);
  parent.children.splice(parent.children.indexOf(node) + 1, 0, copy);
  return { project: next, id: copy.id };
}

export function reparentNode(p: StudioProject, id: string, newParentId: string):
    StudioProject {
  if (id === p.root.id) throw new Error("The World root cannot be moved.");
  const next = edited(p);
  const node = findNode(next.root, id);
  const parent = findParent(next.root, id);
  const target = findNode(next.root, newParentId);
  if (!node || !parent || !target) throw new Error("Node no longer exists.");
  if (target.id === id || isDescendant(node, target.id))
    throw new Error("Cannot move a node into itself or its own child (cycle).");
  if (!NODE_CLASSES[target.className]?.container)
    throw new Error(`${target.className} cannot contain child nodes.`);
  parent.children = parent.children.filter((c) => c.id !== id);
  target.children.push(node);
  return next;
}

/** Set a schema or custom property. Schema values are type-checked and
 *  clamped to their declared range; custom keys must be simple names. */
export function setProperty(p: StudioProject, id: string, key: string,
    value: PropValue): StudioProject {
  const next = edited(p);
  const node = findNode(next.root, id);
  if (!node) throw new Error("Node no longer exists.");
  const def = NODE_CLASSES[node.className]?.properties.find((d) => d.key === key);
  if (!def && !/^[A-Za-z][A-Za-z0-9_]{0,39}$/.test(key))
    throw new Error("Custom property names start with a letter (letters/digits/_).");
  node.properties[key] = def ? coerce(def, value) : clone(value);
  return next;
}

export function deleteProperty(p: StudioProject, id: string, key: string):
    StudioProject {
  const next = edited(p);
  const node = findNode(next.root, id);
  if (!node) throw new Error("Node no longer exists.");
  if (NODE_CLASSES[node.className]?.properties.some((d) => d.key === key))
    throw new Error(`"${key}" is a built-in ${node.className} property.`);
  delete node.properties[key];
  return next;
}

function coerce(def: PropDef, value: PropValue): PropValue {
  switch (def.kind) {
    case "boolean": return value === true;
    case "string": return String(value).slice(0, 200);
    case "color":
      return typeof value === "string" && /^#[0-9a-f]{6}$/i.test(value)
        ? value.toLowerCase() : String(def.fallback);
    case "number": {
      const n = typeof value === "number" && Number.isFinite(value)
        ? value : Number(def.fallback);
      return Math.min(def.max ?? n, Math.max(def.min ?? n, n));
    }
    case "vector3": {
      const v = (value && typeof value === "object")
        ? value as Vec3 : def.fallback as Vec3;
      const axis = (n: unknown, d: number) =>
        typeof n === "number" && Number.isFinite(n)
          ? Math.min(10000, Math.max(-10000, n)) : d;
      const f = def.fallback as Vec3;
      return vec(axis(v.x, f.x), axis(v.y, f.y), axis(v.z, f.z));
    }
  }
}

/* --------------------------------------------------------------- scripts */
export function addScript(p: StudioProject, kind: ScriptKind, name?: string):
    { project: StudioProject; id: string } {
  if (p.scripts.length >= MAX_SCRIPTS)
    throw new Error(`Script limit reached (${MAX_SCRIPTS}).`);
  const next = edited(p);
  const base = (name?.trim() || `${kind[0].toUpperCase()}${kind.slice(1)}Script`)
    .slice(0, 60);
  let unique = base; let n = 2;
  while (next.scripts.some((s) => s.name === unique)) unique = `${base} ${n++}`;
  const script: GvScript = { id: newId("script"), name: unique, kind,
    source: SCRIPT_STARTERS[kind] };
  next.scripts.push(script);
  return { project: next, id: script.id };
}
export function updateScript(p: StudioProject, id: string,
    patch: Partial<Pick<GvScript, "name" | "kind" | "source">>): StudioProject {
  const next = edited(p);
  const script = next.scripts.find((s) => s.id === id);
  if (!script) throw new Error("Script no longer exists.");
  if (patch.name !== undefined) {
    const clean = patch.name.trim().slice(0, 60);
    if (!clean) throw new Error("Script name must be 1-60 characters.");
    script.name = clean;
  }
  if (patch.kind !== undefined) script.kind = patch.kind;
  if (patch.source !== undefined)
    script.source = patch.source.slice(0, MAX_SCRIPT_CHARS);
  return next;
}
export function deleteScript(p: StudioProject, id: string): StudioProject {
  const next = edited(p);
  next.scripts = next.scripts.filter((s) => s.id !== id);
  return next;
}

/* ------------------------------------------------------------------- UI */
export function addUiElement(p: StudioProject, kind: UiKind):
    { project: StudioProject; id: string } {
  if (p.ui.length >= MAX_UI) throw new Error(`UI element limit reached (${MAX_UI}).`);
  const next = edited(p);
  const el: GvUiElement = {
    id: newId("ui"), kind, visible: true, value: 50, max: 100,
    text: kind === "button" ? "Tap me" : kind === "bar" ? "Energy"
      : kind === "chip" ? "Points: 0" : "Hello player",
    anchor: kind === "bar" ? "bottom-left" : "top-left",
  };
  next.ui.push(el);
  return { project: next, id: el.id };
}
export function updateUiElement(p: StudioProject, id: string,
    patch: Partial<Omit<GvUiElement, "id">>): StudioProject {
  const next = edited(p);
  const el = next.ui.find((e) => e.id === id);
  if (!el) throw new Error("UI element no longer exists.");
  Object.assign(el, patch);
  el.text = el.text.slice(0, 120);
  el.max = Math.max(1, Math.min(1e9, el.max || 1));
  el.value = Math.max(0, Math.min(el.max, el.value || 0));
  return next;
}
export function deleteUiElement(p: StudioProject, id: string): StudioProject {
  const next = edited(p);
  next.ui = next.ui.filter((e) => e.id !== id);
  return next;
}

/* ---------------------------------------------------------- asset catalog */
export interface CatalogAsset {
  id: string; name: string; category: string; className: string;
  description: string; properties: Record<string, PropValue>;
}
/** Built-in starter catalog shipped with Studio. Inserting an asset
 *  creates a normal tree node the developer then owns and edits. */
export const ASSET_CATALOG: CatalogAsset[] = [
  { id: "gv-tree", name: "Low-poly tree", category: "Nature", className: "Group",
    description: "Trunk + canopy grouping, ready to scatter.",
    properties: { position: vec(0, 0, 0) } },
  { id: "gv-rock", name: "Grey rock", category: "Nature", className: "Ball",
    description: "Rounded boulder for paths and hills.",
    properties: { color: "#8b93ad", size: vec(2.4, 1.6, 2) } },
  { id: "gv-bridge", name: "Wooden bridge plank", category: "Building",
    className: "Block", description: "Long walkable plank.",
    properties: { color: "#9a6b3f", size: vec(2, 0.4, 10) } },
  { id: "gv-tower", name: "Stone tower block", category: "Building",
    className: "Cylinder", description: "Tall round tower segment.",
    properties: { color: "#6b7280", size: vec(4, 8, 4) } },
  { id: "gv-lamp", name: "Warm lamp", category: "Effects",
    className: "PointLight", description: "Soft warm point light.",
    properties: { color: "#ffd166", brightness: 1.4, range: 16 } },
  { id: "gv-glow-crystal", name: "Glow crystal", category: "Effects",
    className: "Ball", description: "Bright collectible-looking crystal.",
    properties: { color: "#35c8ff", size: vec(1, 1.6, 1), collide: false } },
  { id: "gv-coin-zone", name: "Coin pickup zone", category: "Gameplay",
    className: "TriggerZone", description: "Fires a collect action on entry.",
    properties: { radius: 2, action: "collect" } },
  { id: "gv-goal-zone", name: "Goal zone", category: "Gameplay",
    className: "TriggerZone", description: "Fires a win action on entry.",
    properties: { radius: 4, action: "win" } },
  { id: "gv-spawn-pad", name: "Spawn pad", category: "Gameplay",
    className: "SpawnPoint", description: "Extra player entry point.",
    properties: {} },
  { id: "gv-checkpoint", name: "Checkpoint flag point", category: "Gameplay",
    className: "Checkpoint", description: "Mid-course respawn point.",
    properties: {} },
  { id: "gv-ambience", name: "Ambience emitter", category: "Audio",
    className: "SoundEmitter", description: "Looping positional ambience.",
    properties: { asset: "ambience.ogg", volume: 0.5, loop: true } },
  { id: "gv-round-signal", name: "Round signal", category: "Logic",
    className: "Signal", description: "Event fired when a round changes.",
    properties: {} },
  { id: "gv-score-value", name: "Score value", category: "Logic",
    className: "Value", description: "Shared score counter starting at 0.",
    properties: { value: 0 } },
];
export const ASSET_CATEGORIES = [...new Set(ASSET_CATALOG.map((a) => a.category))];

export function searchAssets(query: string, category: string): CatalogAsset[] {
  const q = query.trim().toLowerCase();
  return ASSET_CATALOG.filter((a) =>
    (category === "All" || a.category === category) &&
    (!q || `${a.name} ${a.category} ${a.description} ${a.className}`
      .toLowerCase().includes(q)));
}

export function insertAsset(p: StudioProject, parentId: string, assetId: string):
    { project: StudioProject; id: string } {
  const asset = ASSET_CATALOG.find((a) => a.id === assetId);
  if (!asset) throw new Error(`Unknown catalog asset "${assetId}".`);
  const parent = findNode(p.root, parentId);
  const targetId = parent && NODE_CLASSES[parent.className]?.container
    ? parentId : p.root.id;
  return addNode(p, targetId, asset.className, asset.name, asset.properties);
}

/* ---------------------------------------------------- validate / playtest */
export interface ProjectIssue { level: "error" | "warning"; message: string }
export interface PlayTestReport {
  ok: boolean; issues: ProjectIssue[];
  stats: { nodes: number; scripts: number; serverScripts: number;
    localScripts: number; moduleScripts: number; uiElements: number;
    spawns: number; checkpoints: number; triggers: number };
}

export function validateProject(p: StudioProject): ProjectIssue[] {
  const issues: ProjectIssue[] = [];
  const flat = flatten(p.root);
  if (p.root.className !== "World")
    issues.push({ level: "error", message: "Root node must be the World." });
  if (flat.length > MAX_NODES)
    issues.push({ level: "error", message: `Too many nodes (${flat.length}/${MAX_NODES}).` });
  const ids = new Set<string>();
  for (const { node, depth } of flat) {
    if (ids.has(node.id))
      issues.push({ level: "error", message: `Duplicate node id on "${node.name}".` });
    ids.add(node.id);
    if (!NODE_CLASSES[node.className])
      issues.push({ level: "error", message: `"${node.name}" has unknown class ${node.className}.` });
    if (depth > MAX_DEPTH)
      issues.push({ level: "error", message: `"${node.name}" is nested deeper than ${MAX_DEPTH}.` });
    if (!node.name.trim())
      issues.push({ level: "error", message: `A ${node.className} node has an empty name.` });
    const seen = new Set<string>();
    for (const c of node.children) {
      if (seen.has(c.name))
        issues.push({ level: "warning",
          message: `Two children of "${node.name}" are both named "${c.name}" — scripts may pick the wrong one.` });
      seen.add(c.name);
    }
  }
  if (!flat.some(({ node }) => node.className === "SpawnPoint"))
    issues.push({ level: "warning",
      message: "No SpawnPoint in the tree — players need somewhere to enter." });
  const scriptNames = new Set<string>();
  for (const s of p.scripts) {
    if (scriptNames.has(s.name))
      issues.push({ level: "warning", message: `Two scripts are named "${s.name}".` });
    scriptNames.add(s.name);
    if (!s.source.trim())
      issues.push({ level: "warning", message: `Script "${s.name}" (${s.kind}) is empty.` });
    if (s.source.length >= MAX_SCRIPT_CHARS)
      issues.push({ level: "warning",
        message: `Script "${s.name}" is at the ${MAX_SCRIPT_CHARS}-character cap.` });
  }
  if (!p.scripts.some((s) => s.kind === "server"))
    issues.push({ level: "warning",
      message: "No server script — shared game rules have nowhere to run." });
  for (const el of p.ui) {
    if ((el.kind === "button" || el.kind === "label") && !el.text.trim())
      issues.push({ level: "error", message: `A ${el.kind} UI element has no text.` });
    if (el.kind === "bar" && el.value > el.max)
      issues.push({ level: "error", message: `Bar "${el.text}" value is above its max.` });
  }
  return issues;
}

export function playTestReport(p: StudioProject): PlayTestReport {
  const flat = flatten(p.root);
  const byClass = (c: string) =>
    flat.filter(({ node }) => node.className === c).length;
  const issues = validateProject(p);
  return {
    ok: !issues.some((i) => i.level === "error"),
    issues,
    stats: {
      nodes: flat.length, scripts: p.scripts.length,
      serverScripts: p.scripts.filter((s) => s.kind === "server").length,
      localScripts: p.scripts.filter((s) => s.kind === "local").length,
      moduleScripts: p.scripts.filter((s) => s.kind === "module").length,
      uiElements: p.ui.length, spawns: byClass("SpawnPoint"),
      checkpoints: byClass("Checkpoint"), triggers: byClass("TriggerZone"),
    },
  };
}

/* --------------------------------------------------------- serialize/parse */
export const serializeProject = (p: StudioProject): string =>
  JSON.stringify(p, null, 2);

const isRecord = (v: unknown): v is Record<string, unknown> =>
  !!v && typeof v === "object" && !Array.isArray(v);
const str = (v: unknown, fallback: string, max = 60): string =>
  typeof v === "string" && v.trim() ? v.slice(0, max) : fallback;

function sanitizeValue(v: unknown): PropValue | undefined {
  if (typeof v === "string") return v.slice(0, 200);
  if (typeof v === "boolean") return v;
  if (typeof v === "number" && Number.isFinite(v)) return v;
  if (isRecord(v) && [v.x, v.y, v.z].every(
      (n) => typeof n === "number" && Number.isFinite(n)))
    return vec(v.x as number, v.y as number, v.z as number);
  return undefined;
}

/** Parse an exported project, repairing rather than trusting: unknown
 *  classes become Folders (children kept), duplicate ids are re-issued,
 *  and every list is capped. Returns null for non-project JSON. */
export function parseProject(text: string): StudioProject | null {
  let raw: unknown;
  try { raw = JSON.parse(text); } catch { return null; }
  if (!isRecord(raw) || raw.format !== "gameverse-studio-project"
      || !isRecord(raw.root)) return null;
  let budget = MAX_NODES;
  const seenIds = new Set<string>();
  const node = (v: unknown, depth: number): GvNode | null => {
    if (!isRecord(v) || budget <= 0 || depth > MAX_DEPTH) return null;
    budget--;
    const className = typeof v.className === "string" && NODE_CLASSES[v.className]
      ? v.className : "Folder";
    let id = typeof v.id === "string" && v.id ? v.id : newId("node");
    if (seenIds.has(id)) id = newId("node");
    seenIds.add(id);
    const base = makeNode(className === "World" && depth > 0 ? "Folder" : className,
      str(v.name, NODE_CLASSES[className].label));
    base.id = id;
    if (isRecord(v.properties))
      for (const [k, val] of Object.entries(v.properties).slice(0, 64)) {
        const clean = sanitizeValue(val);
        if (clean !== undefined && /^[A-Za-z][A-Za-z0-9_]{0,39}$/.test(k))
          base.properties[k] = clean;
      }
    base.children = (Array.isArray(v.children) ? v.children : [])
      .map((c) => node(c, depth + 1))
      .filter((c): c is GvNode => c !== null);
    return base;
  };
  const root = node(raw.root, 0);
  if (!root) return null;
  root.className = "World";
  const scripts = (Array.isArray(raw.scripts) ? raw.scripts : [])
    .slice(0, MAX_SCRIPTS).filter(isRecord).map((s) => ({
      id: str(s.id, newId("script"), 80),
      name: str(s.name, "Script"),
      kind: (["server", "local", "module"].includes(s.kind as string)
        ? s.kind : "server") as ScriptKind,
      source: typeof s.source === "string"
        ? s.source.slice(0, MAX_SCRIPT_CHARS) : "",
    }));
  const anchors: UiAnchor[] = ["top-left", "top-center", "top-right",
    "center", "bottom-left", "bottom-center", "bottom-right"];
  const ui = (Array.isArray(raw.ui) ? raw.ui : [])
    .slice(0, MAX_UI).filter(isRecord).map((e) => {
      const max = Math.max(1, typeof e.max === "number" ? e.max : 100);
      return {
        id: str(e.id, newId("ui"), 80),
        kind: (["label", "button", "bar", "chip"].includes(e.kind as string)
          ? e.kind : "label") as UiKind,
        text: str(e.text, "UI", 120),
        anchor: anchors.includes(e.anchor as UiAnchor)
          ? e.anchor as UiAnchor : "top-left",
        visible: e.visible !== false,
        value: Math.max(0, Math.min(max,
          typeof e.value === "number" ? e.value : 0)),
        max,
      };
    });
  return { format: "gameverse-studio-project", version: 1, root, scripts, ui };
}
