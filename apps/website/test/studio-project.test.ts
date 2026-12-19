import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  addNode, addScript, addUiElement, createProject, deleteNode,
  deleteProperty, deleteScript, deleteUiElement, duplicateNode, findNode,
  flatten, insertAsset, parseProject, playTestReport, renameNode,
  reparentNode, searchAssets, serializeProject, setProperty, updateScript,
  updateUiElement, validateProject,
} from "../src/studio-project.ts";

const studio = readFileSync(
  new URL("../src/studio.tsx", import.meta.url), "utf8");
const workspace = readFileSync(
  new URL("../src/studio-workspace.tsx", import.meta.url), "utf8");
const gvDocs = readFileSync(
  new URL("../public/gv.html", import.meta.url), "utf8");

test("default project: World tree, one script of each kind, UI starter", () => {
  const p = createProject();
  assert.equal(p.root.className, "World");
  assert.deepEqual(p.scripts.map((s) => s.kind).sort(),
    ["local", "module", "server"]);
  assert.ok(p.ui.length >= 2);
  assert.equal(playTestReport(p).ok, true);
  assert.deepEqual(validateProject(p), []);
});

test("tree CRUD: add/rename/duplicate/reparent/delete with guards", () => {
  let p = createProject();
  const map = p.root.children.find((c) => c.name === "Map")!;
  const added = addNode(p, map.id, "Block", "Bridge");
  p = added.project;
  assert.equal(findNode(p.root, added.id)?.name, "Bridge");
  // Original project is untouched (immutable edits).
  assert.equal(findNode(createProject().root, added.id), null);

  p = renameNode(p, added.id, "  Main Bridge ");
  assert.equal(findNode(p.root, added.id)?.name, "Main Bridge");
  assert.throws(() => renameNode(p, added.id, "   "), /1-60/);

  const dup = duplicateNode(p, added.id);
  p = dup.project;
  assert.notEqual(dup.id, added.id);
  assert.equal(findNode(p.root, dup.id)?.name, "Main Bridge copy");

  const logic = p.root.children.find((c) => c.name === "Logic")!;
  p = reparentNode(p, dup.id, logic.id);
  assert.ok(logic && findNode(p.root, logic.id)?.children
    .some((c) => c.id === dup.id));
  // Cycle + root + leaf-container guards.
  assert.throws(() => reparentNode(p, logic.id, dup.id), /cycle/);
  assert.throws(() => reparentNode(p, p.root.id, logic.id), /root/);
  assert.throws(() => deleteNode(p, p.root.id), /root/);
  assert.throws(() => duplicateNode(p, p.root.id), /root/);
  const signal = flatten(p.root)
    .find(({ node }) => node.className === "Signal")!.node;
  assert.throws(() => addNode(p, signal.id, "Block"), /cannot contain/);
  assert.throws(() => addNode(p, map.id, "World"), /exactly one World/);
  assert.throws(() => addNode(p, map.id, "Nope"), /Unknown node class/);

  p = deleteNode(p, added.id);
  assert.equal(findNode(p.root, added.id), null);
});

test("properties: schema coercion/clamping + custom property CRUD", () => {
  let p = createProject();
  const ground = flatten(p.root)
    .find(({ node }) => node.name === "Ground")!.node;
  p = setProperty(p, ground.id, "transparency", 5);
  assert.equal(findNode(p.root, ground.id)?.properties.transparency, 1);
  p = setProperty(p, ground.id, "color", "not-a-color");
  assert.equal(findNode(p.root, ground.id)?.properties.color, "#7657ff");
  p = setProperty(p, ground.id, "position", { x: 1, y: Number.NaN, z: 3 });
  assert.deepEqual(findNode(p.root, ground.id)?.properties.position,
    { x: 1, y: 1, z: 3 });
  p = setProperty(p, ground.id, "rewardPoints", 25);
  assert.equal(findNode(p.root, ground.id)?.properties.rewardPoints, 25);
  assert.throws(() => setProperty(p, ground.id, "bad key!", 1), /Custom/);
  p = deleteProperty(p, ground.id, "rewardPoints");
  assert.equal(findNode(p.root, ground.id)?.properties.rewardPoints, undefined);
  assert.throws(() => deleteProperty(p, ground.id, "color"), /built-in/);
});

test("scripts: server/local/module tabs CRUD, unique names, caps", () => {
  let p = createProject();
  const findScript = (proj: typeof p, id: string) =>
    proj.scripts.find((s) => s.id === id)!;
  const added = addScript(p, "server", "Main");
  p = added.project;
  assert.equal(findScript(p, added.id).name, "Main 2");
  p = updateScript(p, added.id, { kind: "module", source: "return {}" });
  assert.equal(findScript(p, added.id).kind, "module");
  assert.throws(() => updateScript(p, added.id, { name: " " }), /1-60/);
  p = deleteScript(p, added.id);
  assert.equal(p.scripts.some((s) => s.id === added.id), false);
});

test("asset catalog: search/filter and insert under container or root", () => {
  const p = createProject();
  assert.ok(searchAssets("lamp", "All").some((a) => a.id === "gv-lamp"));
  assert.ok(searchAssets("", "Gameplay")
    .every((a) => a.category === "Gameplay"));
  assert.equal(searchAssets("zzz-no-match", "All").length, 0);
  const map = p.root.children.find((c) => c.name === "Map")!;
  const inserted = insertAsset(p, map.id, "gv-lamp");
  const node = findNode(inserted.project.root, inserted.id)!;
  assert.equal(node.className, "PointLight");
  assert.equal(node.properties.color, "#ffd166");
  assert.ok(findNode(inserted.project.root, map.id)?.children
    .some((c) => c.id === inserted.id));
  // Leaf selection falls back to the World root.
  const signal = flatten(p.root)
    .find(({ node }) => node.className === "Signal")!.node;
  const fallback = insertAsset(p, signal.id, "gv-rock");
  assert.ok(fallback.project.root.children
    .some((c) => c.id === fallback.id));
  assert.throws(() => insertAsset(p, map.id, "nope"), /Unknown catalog/);
});

test("UI builder model: add/edit/clamp/delete", () => {
  let p = createProject();
  const added = addUiElement(p, "button");
  p = added.project;
  p = updateUiElement(p, added.id,
    { text: "Shop", anchor: "bottom-right", visible: false });
  const el = p.ui.find((e) => e.id === added.id)!;
  assert.deepEqual([el.text, el.anchor, el.visible],
    ["Shop", "bottom-right", false]);
  const bar = p.ui.find((e) => e.kind === "bar")!;
  p = updateUiElement(p, bar.id, { value: 9999, max: 100 });
  assert.equal(p.ui.find((e) => e.id === bar.id)?.value, 100);
  p = deleteUiElement(p, added.id);
  assert.equal(p.ui.some((e) => e.id === added.id), false);
});

test("play-test report: stats and honest warnings/errors", () => {
  let p = createProject();
  for (const s of [...p.scripts]) p = deleteScript(p, s.id);
  const spawn = flatten(p.root)
    .find(({ node }) => node.className === "SpawnPoint")!.node;
  p = deleteNode(p, spawn.id);
  const report = playTestReport(p);
  assert.equal(report.stats.spawns, 0);
  assert.equal(report.stats.serverScripts, 0);
  assert.ok(report.issues.some((i) => /No SpawnPoint/.test(i.message)));
  assert.ok(report.issues.some((i) => /No server script/.test(i.message)));
  const broken = addUiElement(p, "label");
  const bad = updateUiElement(broken.project, broken.id, { text: " " });
  assert.equal(playTestReport(bad).ok, false);
});

test("serialize/parse round-trip + hostile input is repaired", () => {
  const p = createProject();
  const round = parseProject(serializeProject(p))!;
  assert.equal(flatten(round.root).length, flatten(p.root).length);
  assert.deepEqual(round.scripts.map((s) => s.name),
    p.scripts.map((s) => s.name));
  assert.equal(parseProject("not json"), null);
  assert.equal(parseProject('{"format":"other","root":{}}'), null);
  const hostile = parseProject(JSON.stringify({
    format: "gameverse-studio-project", version: 1,
    root: { id: "r", className: "World", name: "G", children: [
      { id: "r", className: "EvilClass", name: "X",
        properties: { "bad key": 1, ok: 2 },
        children: [{ id: "r", className: "World", name: "Nested" }] },
    ] },
    scripts: [{ name: "S", kind: "rootkit", source: "x" }],
    ui: [{ kind: "popup", anchor: "moon", value: 50, max: 10 }],
  }))!;
  const nodes = flatten(hostile.root).map(({ node }) => node);
  assert.equal(new Set(nodes.map((n) => n.id)).size, nodes.length);
  assert.equal(nodes.filter((n) => n.className === "World").length, 1);
  assert.equal(nodes[1].className, "Folder");
  assert.equal(nodes[1].properties.ok, 2);
  assert.equal(nodes[1].properties["bad key"], undefined);
  assert.equal(hostile.scripts[0].kind, "server");
  assert.equal(hostile.ui[0].kind, "label");
  assert.equal(hostile.ui[0].value, 10);
});

test("Studio integrates the workspace incl. .gv packaging", () => {
  assert.match(studio, /import StudioWorkspace from "\.\/studio-workspace"/);
  assert.match(studio, /<StudioWorkspace gameId=\{gameId\}/);
  assert.match(studio, /onTogglePreview=/);
  for (const label of ["DataModel", "Scripts", "Asset catalog",
      "UI builder", "Play test", "Package / Deploy .gv"])
    assert.ok(workspace.includes(label), label);
  assert.match(workspace, /gv_studio_project_/);
  assert.match(workspace, /compileStudioPackage/);
});

test(".gv docs explain the Studio workspace in Bengali", () => {
  assert.match(gvDocs, /id="studio-workspace"/);
  assert.match(gvDocs, /DataModel/);
  assert.match(gvDocs, /server \/ local \/ module/);
  assert.match(gvDocs, /Asset catalog/);
  assert.match(gvDocs, /UI builder/);
  assert.match(gvDocs, /Play test/);
});
