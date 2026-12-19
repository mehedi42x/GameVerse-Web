// GameVerse Studio workspace — panels that sit under the scene editor
// in studio.tsx: DataModel instance tree with a properties inspector,
// server/local/module script tabs, the built-in asset catalog, a UI
// builder with live preview, a play-test panel, and the Package /
// Deploy panel that compiles this project into a .gv package.
//
// The project edited here (studio-project.ts) is saved per game in
// localStorage and exportable/importable as JSON. The Package panel
// compiles tree/scripts/UI into a valid .gv (studio-package.ts) that
// can be downloaded or sent straight to the audit-protected developer
// gv-upload endpoint (in_review; audit PASS + admin approval before
// it goes live). Scripts are packaged as declarations, not executed.
import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  ADDABLE_CLASSES, ASSET_CATEGORIES, NODE_CLASSES, addNode, addScript,
  addUiElement, createProject, deleteNode, deleteProperty, deleteScript,
  deleteUiElement, duplicateNode, findNode, flatten, insertAsset,
  parseProject, playTestReport, renameNode, reparentNode, searchAssets,
  serializeProject, setProperty, updateScript, updateUiElement,
  type GvNode, type PlayTestReport, type PropDef, type PropValue,
  type ScriptKind, type StudioProject, type UiAnchor, type UiKind,
  type Vec3,
} from "./studio-project";
import { compileStudioPackage } from "./studio-package";
import { api } from "./api";

export interface StudioWorkspaceProps {
  gameId: string; gameTitle: string;
  developerId: string;
  /** Version + lobby size from the Studio toolbar, used as the
   *  package defaults (both stay editable in the Package panel). */
  version: string; maxPlayers: number;
  /** Current scene-editor scene (wire form), for the optional
   *  "include scene-editor map" merge. */
  getBaseScene: () => unknown;
  onDeployed: () => void;
  preview: boolean; onTogglePreview: () => void;
  sceneCounts: { platforms: number; objects: number;
    checkpoints: number; triggers: number };
}

type Panel = "tree" | "scripts" | "assets" | "ui" | "playtest" | "package";
const PANELS: Array<{ id: Panel; label: string }> = [
  { id: "tree", label: "🌳 DataModel" },
  { id: "scripts", label: "📜 Scripts" },
  { id: "assets", label: "🧰 Asset catalog" },
  { id: "ui", label: "🖼 UI builder" },
  { id: "playtest", label: "▶ Play test" },
  { id: "package", label: "📦 Package / Deploy .gv" },
];
const storageKey = (gameId: string) =>
  `gv_studio_project_${gameId || "draft"}`;

function loadProject(gameId: string): StudioProject {
  try {
    const saved = localStorage.getItem(storageKey(gameId));
    return (saved && parseProject(saved)) || createProject();
  } catch { return createProject(); }
}

export default function StudioWorkspace(props: StudioWorkspaceProps) {
  const [panel, setPanel] = useState<Panel>("tree");
  const [project, setProject] = useState<StudioProject>(
    () => loadProject(props.gameId));
  const [selectedId, setSelectedId] = useState(project.root.id);
  const [scriptId, setScriptId] = useState(project.scripts[0]?.id ?? "");
  const [uiId, setUiId] = useState(project.ui[0]?.id ?? "");
  const [notice, setNotice] = useState("");
  const loadedFor = useRef(props.gameId);

  // Switching games swaps the draft; saving only writes the game the
  // current draft was loaded for, never the newly selected one.
  useEffect(() => {
    if (loadedFor.current === props.gameId) return;
    const next = loadProject(props.gameId);
    loadedFor.current = props.gameId;
    setProject(next); setSelectedId(next.root.id);
    setScriptId(next.scripts[0]?.id ?? ""); setUiId(next.ui[0]?.id ?? "");
    setNotice("");
  }, [props.gameId]);
  useEffect(() => {
    try {
      localStorage.setItem(storageKey(loadedFor.current),
        serializeProject(project));
    } catch { /* storage full/blocked: draft stays in memory */ }
  }, [project]);

  const act = (fn: () => StudioProject, done?: string) => {
    try { setProject(fn()); if (done) setNotice(done); }
    catch (e) { setNotice((e as Error).message); }
  };
  const selected = findNode(project.root, selectedId) ?? project.root;

  const exportProject = () => {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([serializeProject(project)],
      { type: "application/json" }));
    a.download = `${props.gameTitle || "game"}.studio-project.json`;
    a.click(); URL.revokeObjectURL(a.href);
  };
  const importProject = (f: File | undefined) => {
    if (!f) return;
    f.text().then((t) => {
      const parsed = parseProject(t);
      if (!parsed) { setNotice("Not a GameVerse Studio project JSON."); return; }
      setProject(parsed); setSelectedId(parsed.root.id);
      setScriptId(parsed.scripts[0]?.id ?? "");
      setUiId(parsed.ui[0]?.id ?? "");
      setNotice("Studio project imported.");
    }).catch(() => setNotice("Could not read that file."));
  };

  return (
    <section className="codepanel gvws" id="studio-workspace">
      <h3>🧩 Studio workspace — DataModel, scripts, assets, UI, play test,
        package</h3>
      <p className="muted">Build the game as a tree of instances, organise
        server / local / module scripts, insert catalog assets and design
        the player UI. This project auto-saves on this device
        {props.gameTitle ? ` for ${props.gameTitle}` : ""} and can be
        exported as JSON. The <b>Package / Deploy .gv</b> tab compiles
        this project into a downloadable <b>.gv</b> file, or deploys it
        straight into audit review.</p>
      <div className="row gvws-tabs" role="tablist" aria-label="Studio workspace panels">
        {PANELS.map((p) => (
          <button key={p.id} role="tab" aria-selected={panel === p.id}
            className={panel === p.id ? "primary" : ""}
            onClick={() => setPanel(p.id)}>{p.label}</button>))}
        <span className="spacer" />
        <button onClick={exportProject}>Export project JSON</button>
        <label className="filebtn">Import project
          <input type="file" accept=".json" hidden
            onChange={(e) => { importProject(e.target.files?.[0]);
              e.target.value = ""; }} /></label>
      </div>
      {notice && <p className="auditstatus" role="status">{notice}</p>}
      {panel === "tree" && (
        <TreePanel project={project} selected={selected} act={act}
          onSelect={setSelectedId} setProject={setProject} />)}
      {panel === "scripts" && (
        <ScriptsPanel project={project} scriptId={scriptId} act={act}
          onSelect={setScriptId} setProject={setProject} />)}
      {panel === "assets" && (
        <AssetsPanel project={project} selected={selected}
          onInserted={(next, id, name) => { setProject(next);
            setSelectedId(id); setPanel("tree");
            setNotice(`Inserted "${name}" into the tree.`); }}
          onError={setNotice} />)}
      {panel === "ui" && (
        <UiPanel project={project} uiId={uiId} act={act}
          onSelect={setUiId} setProject={setProject} />)}
      {panel === "playtest" && (
        <PlayTestPanel project={project} {...props} />)}
      {panel === "package" && (
        <PackagePanel project={project} {...props} />)}
    </section>
  );
}

type Act = (fn: () => StudioProject, done?: string) => void;

/* ------------------------------------------------------------- tree panel */
function TreePanel({ project, selected, act, onSelect, setProject }: {
  project: StudioProject; selected: GvNode; act: Act;
  onSelect: (id: string) => void;
  setProject: (p: StudioProject) => void;
}) {
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set());
  const [newClass, setNewClass] = useState("Block");
  const [customKey, setCustomKey] = useState("");
  const [customValue, setCustomValue] = useState("");
  const flat = flatten(project.root);
  const hidden = new Set<string>();
  for (const { node } of flat)
    if (collapsed.has(node.id))
      for (const f of flatten(node).slice(1)) hidden.add(f.node.id);
  const containers = flat.filter(({ node }) =>
    NODE_CLASSES[node.className]?.container && node.id !== selected.id
    && !flatten(selected).some((f) => f.node.id === node.id));
  const isRoot = selected.id === project.root.id;
  const schemaKeys = new Set(
    (NODE_CLASSES[selected.className]?.properties ?? []).map((d) => d.key));

  const toggle = (id: string) => setCollapsed((prev) => {
    const next = new Set(prev);
    if (next.has(id)) next.delete(id); else next.add(id);
    return next;
  });

  return (
    <div className="gvws-cols">
      <div className="gvws-tree" role="tree" aria-label="Instance tree">
        {flat.filter(({ node }) => !hidden.has(node.id)).map(({ node, depth }) => (
          <div key={node.id} className="gvws-treerow"
            style={{ paddingLeft: 6 + depth * 18 }}>
            {node.children.length > 0
              ? <button className="gvws-toggle" aria-label={
                  collapsed.has(node.id) ? `Expand ${node.name}` : `Collapse ${node.name}`}
                  onClick={() => toggle(node.id)}>
                  {collapsed.has(node.id) ? "▸" : "▾"}</button>
              : <span className="gvws-toggle" />}
            <button role="treeitem" aria-selected={node.id === selected.id}
              className={`gvws-node${node.id === selected.id ? " on" : ""}`}
              onClick={() => onSelect(node.id)}>
              <b>{node.name}</b>
              <small>{node.className}</small>
            </button>
          </div>))}
        <p className="muted">{flat.length} instance(s). Select one to edit
          its properties, add children, duplicate, move or delete it.</p>
      </div>
      <div className="gvws-inspector">
        <h4>{selected.name} <small className="muted">
          {selected.className} — {NODE_CLASSES[selected.className]?.description}
        </small></h4>
        <label>Name<input key={selected.id} defaultValue={selected.name}
          onBlur={(e) => { if (e.target.value !== selected.name) act(() =>
            renameNode(project, selected.id, e.target.value)); }}
          onKeyDown={(e) => { if (e.key === "Enter")
            (e.target as HTMLInputElement).blur(); }} /></label>
        <div className="row">
          <select value={newClass} aria-label="Class to add"
            onChange={(e) => setNewClass(e.target.value)}>
            {ADDABLE_CLASSES.map((c) =>
              <option key={c} value={c}>{NODE_CLASSES[c].label}</option>)}
          </select>
          <button onClick={() => {
            try {
              const r = addNode(project, selected.id, newClass);
              setProject(r.project); onSelect(r.id);
            } catch (e) { act(() => { throw e; }); }
          }}>+ Add child</button>
          <button disabled={isRoot} onClick={() => {
            try {
              const r = duplicateNode(project, selected.id);
              setProject(r.project); onSelect(r.id);
            } catch (e) { act(() => { throw e; }); }
          }}>Duplicate</button>
          <button disabled={isRoot} onClick={() => act(() => {
            const next = deleteNode(project, selected.id);
            onSelect(next.root.id); return next;
          }, `Deleted "${selected.name}" and its children.`)}>Delete</button>
        </div>
        {!isRoot && (
          <label>Move under
            <select value="" aria-label="Move under parent"
              onChange={(e) => { if (e.target.value) act(() =>
                reparentNode(project, selected.id, e.target.value),
                `Moved "${selected.name}".`); }}>
              <option value="">Choose a parent…</option>
              {containers.map(({ node }) =>
                <option key={node.id} value={node.id}>
                  {node.name} ({node.className})</option>)}
            </select></label>)}
        <h4>Properties</h4>
        {(NODE_CLASSES[selected.className]?.properties ?? []).map((def) => (
          <PropField key={def.key} def={def}
            value={selected.properties[def.key] ?? def.fallback}
            onChange={(v) => act(() =>
              setProperty(project, selected.id, def.key, v))} />))}
        {Object.entries(selected.properties)
          .filter(([k]) => !schemaKeys.has(k)).map(([k, v]) => (
          <div className="row gvws-custom" key={k}>
            <span><code>{k}</code> = {typeof v === "object"
              ? `(${v.x}, ${v.y}, ${v.z})` : String(v)}</span>
            <button onClick={() => act(() =>
              deleteProperty(project, selected.id, k))}>Remove</button>
          </div>))}
        <div className="row">
          <input placeholder="custom property (e.g. rewardPoints)"
            value={customKey} aria-label="Custom property name"
            onChange={(e) => setCustomKey(e.target.value)} />
          <input placeholder="value" value={customValue}
            aria-label="Custom property value"
            onChange={(e) => setCustomValue(e.target.value)} />
          <button onClick={() => act(() => {
            const num = Number(customValue);
            const value: PropValue = customValue.trim() !== ""
              && Number.isFinite(num) ? num
              : customValue === "true" ? true
              : customValue === "false" ? false : customValue;
            const next = setProperty(project, selected.id,
              customKey.trim(), value);
            setCustomKey(""); setCustomValue("");
            return next;
          })}>+ Property</button>
        </div>
      </div>
    </div>
  );
}

function PropField({ def, value, onChange }: {
  def: PropDef; value: PropValue; onChange: (v: PropValue) => void;
}) {
  if (def.kind === "boolean")
    return <label className="check"><input type="checkbox"
      checked={value === true}
      onChange={(e) => onChange(e.target.checked)} /> {def.label}</label>;
  if (def.kind === "color")
    return <label>{def.label}<input type="color"
      value={typeof value === "string" ? value : "#7657ff"}
      onChange={(e) => onChange(e.target.value)} /></label>;
  if (def.kind === "vector3") {
    const v = value as Vec3;
    return <div className="gvws-vec"><span>{def.label}</span>
      {(["x", "y", "z"] as const).map((axis) => (
        <label key={axis}>{axis.toUpperCase()}<input type="number"
          step={def.step ?? 0.5} value={v[axis]}
          onChange={(e) => onChange({ ...v,
            [axis]: Number(e.target.value) })} /></label>))}
    </div>;
  }
  if (def.kind === "number")
    return <label>{def.label}<input type="number" step={def.step ?? 1}
      min={def.min} max={def.max}
      value={typeof value === "number" ? value : 0}
      onChange={(e) => onChange(Number(e.target.value))} /></label>;
  return <label>{def.label}<input
    value={typeof value === "string" ? value : ""}
    onChange={(e) => onChange(e.target.value)} /></label>;
}

/* ---------------------------------------------------------- scripts panel */
const KIND_LABEL: Record<ScriptKind, string> = {
  server: "Server", local: "Local", module: "Module",
};
const KIND_HELP: Record<ScriptKind, string> = {
  server: "Runs once on the game server — rules, scoring, shared state.",
  local: "Runs on each player's device — HUD and local effects.",
  module: "Shared helpers other scripts require; returns a table/value.",
};

function ScriptsPanel({ project, scriptId, act, onSelect, setProject }: {
  project: StudioProject; scriptId: string; act: Act;
  onSelect: (id: string) => void; setProject: (p: StudioProject) => void;
}) {
  const [newKind, setNewKind] = useState<ScriptKind>("server");
  const script = project.scripts.find((s) => s.id === scriptId)
    ?? project.scripts[0];
  const lines = script ? script.source.split("\n").length : 0;
  return (
    <div>
      <div className="row gvws-tabs" role="tablist" aria-label="Scripts">
        {project.scripts.map((s) => (
          <button key={s.id} role="tab" aria-selected={script?.id === s.id}
            className={script?.id === s.id ? "primary" : ""}
            onClick={() => onSelect(s.id)}>
            {s.name} <small>· {KIND_LABEL[s.kind]}</small></button>))}
        <select value={newKind} aria-label="New script kind"
          onChange={(e) => setNewKind(e.target.value as ScriptKind)}>
          {(Object.keys(KIND_LABEL) as ScriptKind[]).map((k) =>
            <option key={k} value={k}>{KIND_LABEL[k]} script</option>)}
        </select>
        <button onClick={() => {
          try {
            const r = addScript(project, newKind);
            setProject(r.project); onSelect(r.id);
          } catch (e) { act(() => { throw e; }); }
        }}>+ New script</button>
      </div>
      {!script && <p className="muted">No scripts yet — add a server,
        local or module script above.</p>}
      {script && <>
        <p className="muted"><b>{KIND_LABEL[script.kind]} script.</b>{" "}
          {KIND_HELP[script.kind]} Packaged into the .gv as a script
          declaration (scripts/{script.kind}/…) on Package / Deploy;
          not executed in the browser or by the current runtime yet.</p>
        <div className="row">
          <label>Name<input key={script.id} defaultValue={script.name}
            onBlur={(e) => { if (e.target.value !== script.name) act(() =>
              updateScript(project, script.id, { name: e.target.value })); }}
            onKeyDown={(e) => { if (e.key === "Enter")
              (e.target as HTMLInputElement).blur(); }} /></label>
          <label>Kind<select value={script.kind}
            onChange={(e) => act(() => updateScript(project, script.id,
              { kind: e.target.value as ScriptKind }))}>
            {(Object.keys(KIND_LABEL) as ScriptKind[]).map((k) =>
              <option key={k} value={k}>{KIND_LABEL[k]}</option>)}
          </select></label>
          <span className="muted">{lines} line(s) · {script.source.length} chars</span>
          <button onClick={() => act(() => {
            const next = deleteScript(project, script.id);
            onSelect(next.scripts[0]?.id ?? ""); return next;
          }, `Deleted script "${script.name}".`)}>Delete script</button>
        </div>
        <div className="gvws-code">
          <pre aria-hidden>{Array.from({ length: lines },
            (_, i) => i + 1).join("\n")}</pre>
          <textarea value={script.source} spellCheck={false}
            aria-label={`${script.name} source`}
            onChange={(e) => act(() => updateScript(project, script.id,
              { source: e.target.value }))} />
        </div>
      </>}
    </div>
  );
}

/* ----------------------------------------------------------- assets panel */
function AssetsPanel({ project, selected, onInserted, onError }: {
  project: StudioProject; selected: GvNode;
  onInserted: (p: StudioProject, id: string, name: string) => void;
  onError: (msg: string) => void;
}) {
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState("All");
  const results = useMemo(() => searchAssets(query, category),
    [query, category]);
  const target = NODE_CLASSES[selected.className]?.container
    ? selected : project.root;
  return (
    <div>
      <div className="row">
        <input placeholder="Search assets…" value={query}
          aria-label="Search assets"
          onChange={(e) => setQuery(e.target.value)} />
        {["All", ...ASSET_CATEGORIES].map((c) => (
          <button key={c} className={category === c ? "primary" : ""}
            onClick={() => setCategory(c)}>{c}</button>))}
      </div>
      <p className="muted">Insert adds a normal tree instance under{" "}
        <b>{target.name}</b> ({target.className}) — select a different
        container in the DataModel tab to change the destination. Every
        inserted asset is yours to rename and re-tune.</p>
      <div className="gvws-assets">
        {results.map((a) => (
          <div className="gvws-asset" key={a.id}>
            <b>{a.name}</b>
            <small className="muted">{a.category} · {a.className}</small>
            <span>{a.description}</span>
            <button onClick={() => {
              try {
                const r = insertAsset(project, selected.id, a.id);
                onInserted(r.project, r.id, a.name);
              } catch (e) { onError((e as Error).message); }
            }}>Insert</button>
          </div>))}
        {results.length === 0 &&
          <p className="muted">No catalog assets match that search.</p>}
      </div>
    </div>
  );
}

/* --------------------------------------------------------------- UI panel */
const ANCHORS: UiAnchor[] = ["top-left", "top-center", "top-right",
  "center", "bottom-left", "bottom-center", "bottom-right"];
const anchorStyle = (anchor: UiAnchor): React.CSSProperties => {
  const s: React.CSSProperties = { position: "absolute" };
  if (anchor.startsWith("top")) s.top = 10;
  if (anchor.startsWith("bottom")) s.bottom = 10;
  if (anchor === "center") { s.top = "50%"; s.left = "50%";
    s.transform = "translate(-50%,-50%)"; }
  if (anchor.endsWith("left")) s.left = 10;
  if (anchor.endsWith("right")) s.right = 10;
  if (anchor.endsWith("center") && anchor !== "center") {
    s.left = "50%"; s.transform = "translateX(-50%)"; }
  return s;
};

function UiPanel({ project, uiId, act, onSelect, setProject }: {
  project: StudioProject; uiId: string; act: Act;
  onSelect: (id: string) => void; setProject: (p: StudioProject) => void;
}) {
  const el = project.ui.find((e) => e.id === uiId) ?? project.ui[0];
  return (
    <div className="gvws-cols">
      <div>
        <div className="row">
          {(["label", "button", "bar", "chip"] as UiKind[]).map((k) => (
            <button key={k} onClick={() => {
              try {
                const r = addUiElement(project, k);
                setProject(r.project); onSelect(r.id);
              } catch (e) { act(() => { throw e; }); }
            }}>+ {k}</button>))}
        </div>
        {project.ui.map((e) => (
          <button key={e.id}
            className={`gvws-node gvws-uilist${el?.id === e.id ? " on" : ""}`}
            onClick={() => onSelect(e.id)}>
            <b>{e.text || "(no text)"}</b>
            <small>{e.kind} · {e.anchor}{e.visible ? "" : " · hidden"}</small>
          </button>))}
        {el && <div className="gvws-inspector">
          <label>Text<input value={el.text}
            onChange={(e) => act(() =>
              updateUiElement(project, el.id, { text: e.target.value }))} /></label>
          <label>Anchor<select value={el.anchor}
            onChange={(e) => act(() => updateUiElement(project, el.id,
              { anchor: e.target.value as UiAnchor }))}>
            {ANCHORS.map((a) => <option key={a} value={a}>{a}</option>)}
          </select></label>
          {el.kind === "bar" && <div className="grid">
            <label>Value<input type="number" value={el.value}
              onChange={(e) => act(() => updateUiElement(project, el.id,
                { value: Number(e.target.value) }))} /></label>
            <label>Max<input type="number" value={el.max}
              onChange={(e) => act(() => updateUiElement(project, el.id,
                { max: Number(e.target.value) }))} /></label>
          </div>}
          <label className="check"><input type="checkbox" checked={el.visible}
            onChange={(e) => act(() => updateUiElement(project, el.id,
              { visible: e.target.checked }))} /> Visible</label>
          <button onClick={() => act(() => {
            const next = deleteUiElement(project, el.id);
            onSelect(next.ui[0]?.id ?? ""); return next;
          })}>Delete element</button>
        </div>}
      </div>
      <div>
        <h4>Preview (landscape, as in game)</h4>
        <div className="gvws-uipreview" aria-label="UI preview">
          {project.ui.filter((e) => e.visible).map((e) => (
            <div key={e.id} style={anchorStyle(e.anchor)}
              className={`gvws-uiel gvws-uiel-${e.kind}`}>
              {e.kind === "bar"
                ? <><span>{e.text}</span>
                    <span className="gvws-bar"><span style={{
                      width: `${Math.round((e.value / e.max) * 100)}%` }} /></span></>
                : e.text}
            </div>))}
          {project.ui.every((e) => !e.visible) &&
            <span className="muted gvws-uiempty">No visible UI elements.</span>}
        </div>
        <p className="muted">Preview only — default app controls
          (joystick, jump, chat, settings) stay engine-owned and are not
          part of this builder.</p>
      </div>
    </div>
  );
}

/* --------------------------------------------------------- play-test panel */
function PlayTestPanel({ project, preview, onTogglePreview, sceneCounts }:
    { project: StudioProject } & StudioWorkspaceProps) {
  const [report, setReport] = useState<PlayTestReport | null>(null);
  const run = () => setReport(playTestReport(project));
  return (
    <div>
      <div className="row">
        <button className="primary" onClick={run}>Run project checks</button>
        <button className={preview ? "primary" : ""} onClick={onTogglePreview}>
          {preview ? "■ Stop scene test preview"
            : "▶ Start scene test preview (WASD + Space)"}</button>
      </div>
      <p className="muted">Checks validate this workspace draft (tree,
        scripts, UI). The scene test preview above is the simplified
        editor walk-around — real gameplay, multiplayer and engine
        controls run in the Android app, not in the browser.</p>
      <div className="gvws-stats">
        <span>Scene: {sceneCounts.platforms} platforms ·{" "}
          {sceneCounts.objects} objects · {sceneCounts.checkpoints}{" "}
          checkpoints · {sceneCounts.triggers} triggers</span>
        {report && <span>Draft: {report.stats.nodes} instances ·{" "}
          {report.stats.scripts} scripts ({report.stats.serverScripts}{" "}
          server / {report.stats.localScripts} local /{" "}
          {report.stats.moduleScripts} module) · {report.stats.uiElements}{" "}
          UI elements · {report.stats.spawns} spawn(s) ·{" "}
          {report.stats.checkpoints} checkpoint(s) ·{" "}
          {report.stats.triggers} trigger zone(s)</span>}
      </div>
      {report && (report.issues.length === 0
        ? <p className="ok">✓ All checks passed — no errors or warnings.</p>
        : <ul className="gvws-issues">
            {report.issues.map((issue, i) => (
              <li key={i} className={issue.level === "error" ? "err" : ""}>
                {issue.level === "error" ? "✗" : "⚠"} {issue.message}</li>))}
          </ul>)}
      {report && !report.ok &&
        <p className="err">Fix the errors above before treating this
          draft as ready.</p>}
    </div>
  );
}

/* -------------------------------------------------------- package panel */
/** Compile this Studio project into a .gv package: download it, or
 *  deploy it through the existing audit-protected developer gv-upload
 *  endpoint. Deploy never goes live instantly — the version lands
 *  in_review and needs audit PASS + admin approval. Title, version
 *  and banner are written inside the .gv file itself, so the file
 *  alone carries them (banner as embedded thumbnail.*). */
function PackagePanel({ project, gameId, gameTitle, developerId,
    version: toolbarVersion, maxPlayers, getBaseScene, onDeployed }:
    { project: StudioProject } & StudioWorkspaceProps) {
  const [title, setTitle] = useState(gameTitle || "My Game");
  const [version, setVersion] = useState(toolbarVersion || "1.0.0");
  const [banner, setBanner] = useState<File | null>(null);
  const [bannerPreview, setBannerPreview] = useState("");
  const [includeBase, setIncludeBase] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState("");
  const [warnings, setWarnings] = useState<string[]>([]);

  // Follow the selected game / toolbar version when they change.
  useEffect(() => { setTitle(gameTitle || "My Game"); }, [gameId, gameTitle]);
  useEffect(() => { setVersion(toolbarVersion || "1.0.0"); },
    [toolbarVersion]);
  useEffect(() => () => {
    if (bannerPreview) URL.revokeObjectURL(bannerPreview);
  }, [bannerPreview]);

  const pickBanner = (f: File | null) => {
    setBanner(f);
    setBannerPreview(f ? URL.createObjectURL(f) : "");
    setError("");
  };
  const compile = async () => compileStudioPackage(project, {
    title, version,
    gameId: gameId || undefined,
    developerId,
    maxPlayers,
    banner: banner
      ? { bytes: new Uint8Array(await banner.arrayBuffer()) } : null,
    baseScene: includeBase ? getBaseScene() : undefined,
  });

  const download = async () => {
    if (busy) return;
    setBusy(true); setError(""); setResult("");
    try {
      const built = await compile();
      const url = URL.createObjectURL(new Blob(
        [built.bytes as BlobPart],
        { type: "application/octet-stream" }));
      const a = document.createElement("a");
      a.href = url; a.download = built.filename; a.click();
      URL.revokeObjectURL(url);
      setWarnings(built.warnings);
      setResult(`Downloaded ${built.filename} `
        + `(${(built.bytes.length / 1024).toFixed(1)} KB, `
        + `${built.files.length} files, sha256 ${built.sha256.slice(0, 12)}…). `
        + "Name, version"
        + (banner ? " and banner are" : " is")
        + " inside the file; upload it from the .gv Upload panel above "
        + "or deploy it directly below.");
    } catch (e) { setError((e as Error).message); }
    finally { setBusy(false); }
  };

  const deploy = async () => {
    if (busy) return;
    if (!gameId && !banner) {
      setError("No game is selected, so this deploy creates a new "
        + "game — a banner image is required (it is embedded in the "
        + ".gv as thumbnail). Pick a banner, or select an existing "
        + "game in the Studio toolbar to update it.");
      return;
    }
    setBusy(true); setError(""); setResult("");
    try {
      const built = await compile();
      setWarnings(built.warnings);
      const form = new FormData();
      form.set("package", new File([built.bytes as BlobPart],
        built.filename, { type: "application/octet-stream" }));
      if (gameId) form.set("gameId", gameId);
      form.set("title", title.trim());
      form.set("version", version.trim());
      // No separate banner field: the banner is embedded in the .gv
      // and the server extracts it from the file.
      const r = await api.developerUploadGv(form);
      setResult(`Deployed “${r.game.title}” v${r.version.version} — `
        + `status ${r.status} (in review, not live yet). `
        + `Audit: ${r.audit.status}`
        + (r.audit.jobId ? ` (job ${r.audit.jobId})` : "")
        + ". It goes live only after audit PASS + admin approval."
        + (r.warnings?.length
          ? ` Server warnings: ${r.warnings.join("; ")}` : ""));
      onDeployed();
    } catch (e) { setError((e as Error).message || "Deploy failed."); }
    finally { setBusy(false); }
  };

  return (
    <div>
      <p className="muted">Compile this project — DataModel tree, scripts,
        catalog assets and UI — into one <b>.gv</b> package
        (manifest + scene + scripts
        {banner ? " + banner" : ""}). Blocks become walkable platforms,
        balls/cylinders become objects, spawn/checkpoints/triggers and
        UI carry into the scene, and the full project is kept inside as
        studio-project.json. Scripts are packaged as declarations and
        are <b>not executed yet</b>.</p>
      <div className="grid">
        <label>Game title (written into the .gv manifest)
          <input value={title} maxLength={60}
            onChange={(e) => setTitle(e.target.value)} /></label>
        <label>Version
          <input value={version}
            onChange={(e) => setVersion(e.target.value)} /></label>
        <label>Banner image {gameId
            ? "(optional — embedded in the .gv; current banner kept if empty)"
            : "(required for a new game — PNG, JPEG or WebP, max 5MB)"}
          <input type="file" accept="image/png,image/jpeg,image/webp"
            onChange={(e) => pickBanner(e.target.files?.[0] ?? null)} />
          {banner && <span className="muted">{banner.name} ·{" "}
            {(banner.size / 1048576).toFixed(2)} MB — embedded as
            thumbnail inside the .gv</span>}</label>
      </div>
      {bannerPreview && (
        <img className="gvupload-banner" src={bannerPreview}
          alt="Banner preview" />)}
      <label className="check"><input type="checkbox"
        checked={includeBase}
        onChange={(e) => setIncludeBase(e.target.checked)} />{" "}
        Also include the scene-editor map above as the base scene
        (project tree/UI merge over it; its C/C++/visual logic is not
        included — that still deploys with the toolbar Deploy)</label>
      <p className="muted">{gameId
        ? `Deploy updates “${gameTitle}” as a new in-review version.`
        : "No game selected — deploy creates a new game in review."}{" "}
        Lobby size {maxPlayers} (Studio toolbar) is written into the
        package. Deploy is audit-protected: <b>not live on upload</b> —
        audit PASS + admin approval are required first.</p>
      {error && <p className="err" role="alert">{error}</p>}
      {result && <p className="ok" role="status">{result}</p>}
      {warnings.length > 0 && (
        <ul className="gvws-issues">
          {warnings.map((w, i) => <li key={i}>⚠ {w}</li>)}
        </ul>)}
      <div className="row">
        <button disabled={busy} onClick={download}>
          {busy ? "Working…" : "⬇ Download .gv"}</button>
        <button className="primary" disabled={busy} onClick={deploy}>
          {busy ? "Working…"
            : gameId ? "Deploy .gv for audit (update game)"
            : "Deploy .gv for audit (new game)"}</button>
      </div>
    </div>
  );
}
