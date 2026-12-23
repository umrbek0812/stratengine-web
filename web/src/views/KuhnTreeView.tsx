import React, { useEffect, useMemo, useState } from 'react';
import { useParams } from 'react-router-dom';
import {
  Background,
  Controls,
  Handle,
  MarkerType,
  Position,
  ReactFlow,
  type Edge,
  type Node,
  type NodeProps,
} from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import { AlertTriangle, CheckCircle2, Play, Plus, Save, ShieldAlert } from 'lucide-react';
import { getGameModel, saveGameModel } from '../lib/dexieDb';
import { GOLDEN_TEMPLATES } from '../lib/templates';
import { computeRouter } from '../lib/computeRouter';
import { validateUgir, type ExtensiveNode, type UGIRv2 } from '../lib/ugir';
import type { SPEResult } from '../lib/tier0Solvers';
import { EmptyPanel, ErrorPanel, LoadingPanel } from '../components/StatePanels';

function DecisionNodeComponent({ data }: NodeProps) {
  const d = data as { label: string; playerId: string; infoSet?: string; isSpe?: boolean };
  return (
    <div
      className={`min-w-[120px] rounded-lg border-2 px-3 py-2 text-center shadow-xs ${
        d.isSpe ? 'border-emerald-600 bg-emerald-50' : 'border-slate-800 bg-white'
      }`}
    >
      <Handle type="target" position={Position.Top} className="!bg-slate-600" />
      <div className="text-[10px] font-semibold tracking-wider text-slate-500 uppercase">{d.playerId}</div>
      <div className="text-xs font-semibold text-slate-900">{d.label}</div>
      {d.infoSet && (
        <div className="mt-1 inline-block rounded border border-dashed border-blue-400 bg-blue-50 px-1.5 py-0.5 font-mono-math text-[9px] text-blue-800">
          {d.infoSet}
        </div>
      )}
      <Handle type="source" position={Position.Bottom} className="!bg-slate-600" />
    </div>
  );
}

function ChanceNodeComponent({ data }: NodeProps) {
  const d = data as { label: string };
  return (
    <div className="min-w-[110px] rounded-full border-2 border-amber-500 bg-amber-50 px-4 py-2 text-center shadow-xs">
      <Handle type="target" position={Position.Top} className="!bg-amber-600" />
      <div className="text-[10px] font-semibold tracking-wider text-amber-800 uppercase">Nature</div>
      <div className="text-xs font-semibold text-slate-900">{d.label}</div>
      <Handle type="source" position={Position.Bottom} className="!bg-amber-600" />
    </div>
  );
}

function TerminalNodeComponent({ data }: NodeProps) {
  const d = data as { label: string; payoffs: string };
  return (
    <div className="min-w-[110px] rounded-md border border-slate-300 bg-slate-100 px-3 py-2 text-center">
      <Handle type="target" position={Position.Top} className="!bg-slate-500" />
      <div className="text-[10px] font-medium text-slate-500">{d.label}</div>
      <div className="mt-0.5 font-mono-math text-xs font-semibold text-slate-900">{d.payoffs}</div>
    </div>
  );
}

const nodeTypes = {
  decisionNode: DecisionNodeComponent,
  chanceNode: ChanceNodeComponent,
  terminalNode: TerminalNodeComponent,
};

export function KuhnTreeView() {
  const { id } = useParams<{ id: string }>();
  const [ugir, setUgir] = useState<UGIRv2 | null>(null);
  const [loading, setLoading] = useState(true);
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
  const [spe, setSpe] = useState<SPEResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Array<{ field: string; code: string; message: string }>>([]);

  useEffect(() => {
    const load = async () => {
      setLoading(true);
      setError(null);
      try {
        let model = id ? await getGameModel(id) : undefined;
        if (!model && id) {
          const tpl = GOLDEN_TEMPLATES.find((t) => t.ugir.id === id);
          if (tpl) model = await saveGameModel(tpl.ugir, tpl.ugir.id);
        }
        if (model?.ugir_payload.extensive) {
          setUgir(model.ugir_payload);
          setSelectedNodeId(model.ugir_payload.extensive.root_id);
          await runSpe(model.ugir_payload);
        } else {
          setUgir(null);
          setError('Selected model does not contain an extensive Kuhn tree. Open TF-03 Microsoft–Google SPE or create an Extensive model.');
        }
      } catch (e) {
        setError((e as Error).message);
      } finally {
        setLoading(false);
      }
    };
    void load();
  }, [id]);

  const validation = useMemo(() => (ugir ? validateUgir(ugir) : null), [ugir]);

  const runSpe = async (draft: UGIRv2) => {
    setError(null);
    setFieldErrors([]);
    const ev = await computeRouter.solve(
      {
        requestId: `spe-${Date.now()}`,
        ugir: draft,
        solvers: ['SPE', 'EXTENSIVE_TO_NORMAL'],
      },
      undefined,
      { skipCache: true },
    );
    if (ev.type === 'ERROR') {
      setError(ev.message);
      setFieldErrors(ev.fieldErrors || []);
      setSpe(null);
      return;
    }
    if (ev.type === 'VERIFIED_RESULT') {
      setSpe((ev.exactResults.SPE as SPEResult) || null);
    }
  };

  const flowElements = useMemo<{ nodes: Node[]; edges: Edge[] }>(() => {
    if (!ugir?.extensive) return { nodes: [], edges: [] };
    const ext = ugir.extensive;
    const speEdgeSet = new Set((spe?.spePathEdges || []).map((e) => `${e.from}->${e.to}`));
    const speNodeSet = new Set<string>([ext.root_id]);
    for (const e of spe?.spePathEdges || []) speNodeSet.add(e.to);

    const nodes: Node[] = [];
    const edges: Edge[] = [];

    // Group visual dashed borders for multi-node information sets
    const multiInfoSets = ext.info_sets.filter((is) => is.node_ids.length > 1);
    for (const iset of multiInfoSets) {
      const members = ext.nodes.filter((n) => iset.node_ids.includes(n.id));
      if (members.length < 2) continue;
      const xs = members.map((m) => m.position?.x ?? 200);
      const ys = members.map((m) => m.position?.y ?? 200);
      const minX = Math.min(...xs) - 24;
      const minY = Math.min(...ys) - 20;
      const maxX = Math.max(...xs) + 160;
      const maxY = Math.max(...ys) + 90;
      nodes.push({
        id: `group-${iset.id}`,
        type: 'group',
        position: { x: minX, y: minY },
        data: { label: iset.label || iset.id },
        style: {
          width: maxX - minX,
          height: maxY - minY,
          border: '2px dashed #1D4ED8',
          backgroundColor: 'rgba(29, 78, 216, 0.05)',
          borderRadius: '14px',
          pointerEvents: 'none',
        },
        selectable: false,
        draggable: false,
      });
    }

    ext.nodes.forEach((n, idx) => {
      const pos = n.position || { x: 100 + (idx % 4) * 180, y: 60 + Math.floor(idx / 4) * 140 };
      if (n.type === 'DECISION') {
        nodes.push({
          id: n.id,
          type: 'decisionNode',
          position: pos,
          data: {
            label: n.label || n.id,
            playerId: n.player_id || '',
            infoSet: n.info_set_id,
            isSpe: speNodeSet.has(n.id),
          },
        });
      } else if (n.type === 'CHANCE') {
        nodes.push({
          id: n.id,
          type: 'chanceNode',
          position: pos,
          data: { label: n.label || n.id },
        });
      } else {
        const pv = n.payoffs ? ugir.players.map((p) => n.payoffs![p] ?? '?').join(', ') : '';
        nodes.push({
          id: n.id,
          type: 'terminalNode',
          position: pos,
          data: { label: n.label || n.id, payoffs: `(${pv})` },
        });
      }

      for (const e of n.edges || []) {
        const isSpeEdge = speEdgeSet.has(`${n.id}->${e.to}`);
        edges.push({
          id: `${n.id}-${e.action}-${e.to}`,
          source: n.id,
          target: e.to,
          label: e.probability ? `${e.action} (${e.probability})` : e.action,
          markerEnd: { type: MarkerType.ArrowClosed, color: isSpeEdge ? '#059669' : '#64748B' },
          style: {
            stroke: isSpeEdge ? '#059669' : '#64748B',
            strokeWidth: isSpeEdge ? 2.5 : 1.5,
          },
          labelStyle: {
            fill: isSpeEdge ? '#065F46' : '#334155',
            fontWeight: isSpeEdge ? 700 : 500,
          },
        });
      }
    });

    return { nodes, edges };
  }, [ugir, spe]);

  const selectedNode: ExtensiveNode | undefined = ugir?.extensive?.nodes.find((n) => n.id === selectedNodeId);

  const updateTerminalPayoff = (nodeId: string, player: string, val: string) => {
    if (!ugir?.extensive) return;
    const nodes = ugir.extensive.nodes.map((n) =>
      n.id === nodeId ? { ...n, payoffs: { ...(n.payoffs || {}), [player]: val } } : n,
    );
    setUgir({ ...ugir, extensive: { ...ugir.extensive, nodes } });
  };

  const updateEdgeProb = (nodeId: string, action: string, prob: string) => {
    if (!ugir?.extensive) return;
    const nodes = ugir.extensive.nodes.map((n) =>
      n.id === nodeId
        ? {
            ...n,
            edges: (n.edges || []).map((e) => (e.action === action ? { ...e, probability: prob } : e)),
          }
        : n,
    );
    setUgir({ ...ugir, extensive: { ...ugir.extensive, nodes } });
  };

  const handleSave = async () => {
    if (!ugir) return;
    await saveGameModel(ugir, ugir.id);
  };

  const addChildTerminal = (parentId: string) => {
    if (!ugir?.extensive) return;
    const parent = ugir.extensive.nodes.find((n) => n.id === parentId);
    if (!parent || parent.type === 'TERMINAL') return;
    const newId = `t_${Date.now().toString().slice(-4)}`;
    const act = `Act${(parent.edges?.length || 0) + 1}`;
    const newNode: ExtensiveNode = {
      id: newId,
      type: 'TERMINAL',
      label: act,
      position: { x: (parent.position?.x ?? 200) + 120, y: (parent.position?.y ?? 100) + 140 },
      payoffs: Object.fromEntries(ugir.players.map((p) => [p, '0'])),
    };
    const nodes = ugir.extensive.nodes.map((n) =>
      n.id === parentId
        ? {
            ...n,
            edges: [...(n.edges || []), { action: act, to: newId, ...(n.type === 'CHANCE' ? { probability: '0' } : {}) }],
          }
        : n,
    );
    nodes.push(newNode);
    setUgir({ ...ugir, extensive: { ...ugir.extensive, nodes } });
  };

  if (loading) return <LoadingPanel title="Loading Kuhn Tree…" />;
  if (!ugir?.extensive) {
    return (
      <div className="space-y-4">
        {error && <ErrorPanel title="Extensive Form Unavailable" message={error} />}
        <EmptyPanel
          title="No Extensive Tree Loaded"
          description="Open TF-03 Microsoft–Google Browser Game from the Workspace to inspect Kuhn tree backward induction."
        />
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 pb-4">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-slate-900">{ugir.title}</h1>
          <p className="text-xs text-slate-500">
            Interactive Kuhn tree with dashed Information Sets, Nature probabilities, Perfect Recall validation, and SPE overlay.
          </p>
        </div>
        <div className="flex items-center gap-2">
          {validation?.is_perfect_recall === true && (
            <span className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-[11px] font-medium text-emerald-800">
              <CheckCircle2 className="h-3.5 w-3.5" /> Perfect Recall
            </span>
          )}
          {validation?.is_perfect_recall === false && (
            <span className="inline-flex items-center gap-1 rounded-full border border-amber-200 bg-amber-50 px-2.5 py-1 text-[11px] font-medium text-amber-800">
              <AlertTriangle className="h-3.5 w-3.5" /> Imperfect Recall
            </span>
          )}
          <button
            onClick={handleSave}
            className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            <Save className="h-3.5 w-3.5" /> Save
          </button>
          <button
            onClick={() => runSpe(ugir)}
            className="inline-flex items-center gap-1.5 rounded-md bg-slate-900 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-slate-800"
          >
            <Play className="h-3.5 w-3.5" /> Compute SPE
          </button>
        </div>
      </div>

      {error && <ErrorPanel message={error} fieldErrors={fieldErrors} />}

      <div className="grid gap-5 lg:grid-cols-12">
        {/* React Flow Canvas */}
        <div className="h-[520px] overflow-hidden rounded-lg border border-slate-200 bg-white lg:col-span-8">
          <ReactFlow
            nodes={flowElements.nodes}
            edges={flowElements.edges}
            nodeTypes={nodeTypes}
            onNodeClick={(_, node) => {
              if (!node.id.startsWith('group-')) setSelectedNodeId(node.id);
            }}
            fitView
          >
            <Background color="#E2E8F0" gap={20} />
            <Controls />
          </ReactFlow>
        </div>

        {/* Inspector Drawer */}
        <aside className="space-y-4 lg:col-span-4">
          {selectedNode && (
            <div className="rounded-lg border border-slate-200 bg-white p-4">
              <div className="flex items-center justify-between">
                <h2 className="text-xs font-semibold tracking-wider text-slate-500 uppercase">
                  Node Inspector · {selectedNode.id}
                </h2>
                <span className="rounded bg-slate-100 px-2 py-0.5 font-mono-math text-[10px] font-semibold text-slate-700">
                  {selectedNode.type}
                </span>
              </div>

              {selectedNode.type === 'TERMINAL' && selectedNode.payoffs && (
                <div className="mt-3 space-y-2">
                  {ugir.players.map((p) => (
                    <div key={p} className="flex items-center justify-between gap-2">
                      <label className="text-xs font-medium text-slate-700">{p}</label>
                      <input
                        value={selectedNode.payoffs![p] ?? ''}
                        onChange={(e) => updateTerminalPayoff(selectedNode.id, p, e.target.value)}
                        className="w-24 rounded border border-slate-300 px-2 py-1 text-right font-mono-math text-xs"
                      />
                    </div>
                  ))}
                </div>
              )}

              {selectedNode.type === 'CHANCE' && selectedNode.edges && (
                <div className="mt-3 space-y-2">
                  {selectedNode.edges.map((e) => (
                    <div key={e.action} className="flex items-center justify-between gap-2">
                      <span className="text-xs text-slate-700">{e.action} → {e.to}</span>
                      <input
                        value={e.probability || ''}
                        onChange={(ev) => updateEdgeProb(selectedNode.id, e.action, ev.target.value)}
                        className="w-20 rounded border border-amber-300 px-2 py-1 text-right font-mono-math text-xs"
                      />
                    </div>
                  ))}
                </div>
              )}

              {selectedNode.type !== 'TERMINAL' && (
                <button
                  onClick={() => addChildTerminal(selectedNode.id)}
                  className="mt-3 inline-flex w-full items-center justify-center gap-1 rounded border border-slate-300 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                >
                  <Plus className="h-3.5 w-3.5" /> Add Terminal Branch
                </button>
              )}
            </div>
          )}

          {/* SPE vs Normal-Form Comparison */}
          {spe && (
            <div className="rounded-lg border border-slate-200 bg-white p-4">
              <h2 className="text-xs font-semibold tracking-wider text-slate-500 uppercase">
                SPE vs Normal-Form NE
              </h2>
              <div className="mt-3 space-y-2">
                {spe.normalFormPureNE.map((ne, idx) => (
                  <div
                    key={idx}
                    className={`rounded-md border p-2.5 text-xs ${
                      ne.is_spe
                        ? 'border-emerald-300 bg-emerald-50/70'
                        : 'border-red-200 bg-red-50/60'
                    }`}
                  >
                    <div className="flex items-center justify-between font-mono-math font-semibold">
                      <span>{`{${Object.values(ne.strategyLabels || {}).join(', ')}}`}</span>
                      <span className={ne.is_spe ? 'text-emerald-800' : 'text-red-700'}>
                        {ne.is_spe ? 'UNIQUE SPE' : 'INCREDIBLE THREAT'}
                      </span>
                    </div>
                    <div className="mt-1 font-mono-math text-[11px] text-slate-600">
                      Payoffs: ({Object.values(ne.payoffs).join(', ')})
                    </div>
                    {ne.threat_reason && (
                      <div className="mt-1.5 flex items-start gap-1.5 text-[11px] text-red-800">
                        <ShieldAlert className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                        <span>{ne.threat_reason}</span>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}
        </aside>
      </div>
    </div>
  );
}
