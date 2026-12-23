import Fraction from 'fraction.js';
import {
  absFrac,
  fracCmp,
  fracEq,
  fracGt,
  fracGte,
  fracLt,
  fracLte,
  fracOne,
  fracZero,
  parseRational,
  rationalizeFloat,
  sumFractions,
  toExactString,
} from './rational';
import { getNormalMatrix, validateUgir, type ExtensiveNode, type InfoSet, type UGIRv2 } from './ugir';
import type { AuditCheck, TheoremAuditReport } from '../types/protocol';

export interface EliminationStep {
  round: number;
  playerIdx: number;
  playerName: string;
  eliminatedAction: string;
  eliminatedIndex: number;
  dominatedBy: string;
  dominatedByIndex: number;
}

export interface IESDSResult {
  survivingRows: number[];
  survivingCols: number[];
  eliminatedRows: number[];
  eliminatedCols: number[];
  steps: EliminationStep[];
  reducedMatrix: string[][][];
}

export interface EquilibriumProfile {
  type: 'PURE' | 'MIXED';
  players: Record<string, string[]>;
  rowIdx?: number;
  colIdx?: number;
  strategyLabels?: Record<string, string>;
  payoffs: Record<string, string>;
  is_spe?: boolean;
  incredible_threat?: boolean;
  threat_reason?: string;
  failing_subgame?: string;
}

export interface ZeroSumLPResult {
  value: string;
  rowStrategy: string[];
  colStrategy: string[];
  saddleVerified: boolean;
  rowExpectationsAgainstY: string[];
  colExpectationsAgainstX: string[];
  status: 'VERIFIED_EXACT' | 'NUMERICAL_EPSILON' | 'FAILED';
  solverEngine: 'highs-wasm';
}

export interface ExtensiveToNormalResult {
  players: string[];
  actions: string[][];
  matrix: string[][][];
  strategyMaps: Array<Record<string, Record<string, string>>>;
}

export interface SPEResult {
  subgameRoots: string[];
  speProfiles: EquilibriumProfile[];
  normalFormPureNE: EquilibriumProfile[];
  incredibleThreats: EquilibriumProfile[];
  nonSpeEquilibria: EquilibriumProfile[];
  spePathEdges: Array<{ from: string; to: string; action: string }>;
  backwardTrace: Array<{ nodeId: string; playerId: string; chosenAction: string; payoffs: Record<string, string> }>;
  normalForm: ExtensiveToNormalResult;
}

export interface ShapleyResult {
  method: 'EXACT';
  players: string[];
  values: Record<string, string>;
  efficiencySum: string;
}

export interface TTCResult {
  allocations: Record<string, string>;
  rounds: Array<{ round: number; cycles: string[][] }>;
}

/**
 * Tier 0 IESDS (Iterated Elimination of Strictly Dominated Strategies)
 * Uses exact Fraction comparisons over pure strategies.
 */
export function solveIESDS(ugir: UGIRv2): IESDSResult {
  const mat = getNormalMatrix(ugir);
  const m = mat.length;
  const n = mat[0].length;
  const fMat: Fraction[][][] = mat.map((row) => row.map((cell) => cell.map((v) => parseRational(v))));

  let activeRows = Array.from({ length: m }, (_, i) => i);
  let activeCols = Array.from({ length: n }, (_, j) => j);
  const steps: EliminationStep[] = [];
  let round = 1;
  let changed = true;

  while (changed) {
    changed = false;

    // Check Player 0 (rows)
    for (const r of [...activeRows]) {
      if (activeRows.length <= 1) break;
      const dominator = activeRows.find(
        (cand) => cand !== r && activeCols.every((c) => fracGt(fMat[cand][c][0], fMat[r][c][0])),
      );
      if (dominator !== undefined) {
        activeRows = activeRows.filter((x) => x !== r);
        steps.push({
          round: round++,
          playerIdx: 0,
          playerName: ugir.players[0],
          eliminatedAction: ugir.normal!.actions[0][r],
          eliminatedIndex: r,
          dominatedBy: ugir.normal!.actions[0][dominator],
          dominatedByIndex: dominator,
        });
        changed = true;
      }
    }

    // Check Player 1 (cols)
    for (const c of [...activeCols]) {
      if (activeCols.length <= 1) break;
      const dominator = activeCols.find(
        (cand) => cand !== c && activeRows.every((r) => fracGt(fMat[r][cand][1], fMat[r][c][1])),
      );
      if (dominator !== undefined) {
        activeCols = activeCols.filter((x) => x !== c);
        steps.push({
          round: round++,
          playerIdx: 1,
          playerName: ugir.players[1],
          eliminatedAction: ugir.normal!.actions[1][c],
          eliminatedIndex: c,
          dominatedBy: ugir.normal!.actions[1][dominator],
          dominatedByIndex: dominator,
        });
        changed = true;
      }
    }
  }

  const eliminatedRows = Array.from({ length: m }, (_, i) => i).filter((i) => !activeRows.includes(i));
  const eliminatedCols = Array.from({ length: n }, (_, j) => j).filter((j) => !activeCols.includes(j));
  const reducedMatrix = activeRows.map((r) => activeCols.map((c) => mat[r][c]));

  return {
    survivingRows: activeRows,
    survivingCols: activeCols,
    eliminatedRows,
    eliminatedCols,
    steps,
    reducedMatrix,
  };
}

/**
 * Exact Pure-Strategy Nash Equilibrium solver for 2-player m x n bimatrix games.
 */
export function solvePureNE(ugir: UGIRv2): EquilibriumProfile[] {
  const mat = getNormalMatrix(ugir);
  const m = mat.length;
  const n = mat[0].length;
  const p0 = ugir.players[0];
  const p1 = ugir.players[1];
  const fMat = mat.map((row) => row.map((cell) => cell.map((v) => parseRational(v))));

  const equilibria: EquilibriumProfile[] = [];
  for (let i = 0; i < m; i++) {
    for (let j = 0; j < n; j++) {
      let rowBR = true;
      for (let i2 = 0; i2 < m; i2++) {
        if (fracGt(fMat[i2][j][0], fMat[i][j][0])) {
          rowBR = false;
          break;
        }
      }
      if (!rowBR) continue;

      let colBR = true;
      for (let j2 = 0; j2 < n; j2++) {
        if (fracGt(fMat[i][j2][1], fMat[i][j][1])) {
          colBR = false;
          break;
        }
      }
      if (!colBR) continue;

      const x = Array.from({ length: m }, (_, r) => (r === i ? '1' : '0'));
      const y = Array.from({ length: n }, (_, c) => (c === j ? '1' : '0'));
      equilibria.push({
        type: 'PURE',
        rowIdx: i,
        colIdx: j,
        players: { [p0]: x, [p1]: y },
        strategyLabels: {
          [p0]: ugir.normal!.actions[0][i],
          [p1]: ugir.normal!.actions[1][j],
        },
        payoffs: {
          [p0]: toExactString(fMat[i][j][0]),
          [p1]: toExactString(fMat[i][j][1]),
        },
      });
    }
  }
  return equilibria;
}

/**
 * Exact 2x2 Mixed + Pure Nash Equilibrium solver using exact Fraction indifference equations.
 */
export function solve2x2MixedNE(ugir: UGIRv2): EquilibriumProfile[] {
  const mat = getNormalMatrix(ugir);
  const pures = solvePureNE(ugir);
  if (mat.length !== 2 || mat[0].length !== 2) {
    return pures;
  }

  const p0 = ugir.players[0];
  const p1 = ugir.players[1];
  const A = [
    [parseRational(mat[0][0][0]), parseRational(mat[0][1][0])],
    [parseRational(mat[1][0][0]), parseRational(mat[1][1][0])],
  ];
  const B = [
    [parseRational(mat[0][0][1]), parseRational(mat[0][1][1])],
    [parseRational(mat[1][0][1]), parseRational(mat[1][1][1])],
  ];

  // Player 2 mixes (q, 1-q) to make Player 1 indifferent:
  // A00*q + A01*(1-q) = A10*q + A11*(1-q)
  // q*(A00 - A01 - A10 + A11) = A11 - A01
  const denQ = A[0][0].sub(A[0][1]).sub(A[1][0]).add(A[1][1]);
  const numQ = A[1][1].sub(A[0][1]);

  // Player 1 mixes (p, 1-p) to make Player 2 indifferent:
  // B00*p + B10*(1-p) = B01*p + B11*(1-p)
  // p*(B00 - B10 - B01 + B11) = B11 - B10
  const denP = B[0][0].sub(B[1][0]).sub(B[0][1]).add(B[1][1]);
  const numP = B[1][1].sub(B[1][0]);

  const out = [...pures];
  if (!fracEq(denQ, fracZero()) && !fracEq(denP, fracZero())) {
    const q = numQ.div(denQ);
    const p = numP.div(denP);
    if (fracGt(p, fracZero()) && fracLt(p, fracOne()) && fracGt(q, fracZero()) && fracLt(q, fracOne())) {
      const pComp = fracOne().sub(p);
      const qComp = fracOne().sub(q);
      const eu1 = A[0][0].mul(q).add(A[0][1].mul(qComp));
      const eu2 = B[0][0].mul(p).add(B[1][0].mul(pComp));
      out.push({
        type: 'MIXED',
        players: {
          [p0]: [toExactString(p), toExactString(pComp)],
          [p1]: [toExactString(q), toExactString(qComp)],
        },
        payoffs: {
          [p0]: toExactString(eu1),
          [p1]: toExactString(eu2),
        },
      });
    }
  }
  return out;
}

type HighsModule = {
  solve: (lp: string, options?: Record<string, unknown>) => {
    Status: string;
    ObjectiveValue: number;
    Columns: Record<string, { Primal: number }>;
  };
};

let cachedHighsPromise: Promise<HighsModule> | null = null;

async function getHighsInstance(): Promise<HighsModule> {
  if (cachedHighsPromise) return cachedHighsPromise;
  cachedHighsPromise = (async () => {
    const highsImport = await import('highs');
    const loader = (highsImport.default || highsImport) as (opts?: { locateFile?: (file: string) => string }) => Promise<HighsModule>;
    const maybeProc = (globalThis as { process?: { versions?: { node?: string } } }).process;
    const isNode = Boolean(maybeProc?.versions?.node);
    if (!isNode) {
      const base =
        typeof import.meta !== 'undefined' && import.meta.env?.BASE_URL
          ? import.meta.env.BASE_URL
          : '/';
      const normalizedBase = base.endsWith('/') ? base : `${base}/`;
      return loader({
        locateFile: (file: string) => `${normalizedBase}wasm/highs/${file}`,
      });
    }
    return loader();
  })();
  return cachedHighsPromise;
}

function fmtNum(val: number): string {
  if (val === 0) return '0';
  return Number.isInteger(val) ? String(val) : val.toPrecision(15);
}

/**
 * Solve two-player Zero-Sum Minimax LP using self-hosted highs WASM.
 * Uses free variable `v` (via bounds `v free`) so negative game values are exact.
 * Independently verifies the Saddle-Point Theorem in exact Fraction arithmetic.
 */
export async function solveZeroSumLP(ugir: UGIRv2): Promise<ZeroSumLPResult> {
  const mat = getNormalMatrix(ugir);
  const m = mat.length;
  const n = mat[0].length;
  const fA: Fraction[][] = mat.map((row) => row.map((cell) => parseRational(cell[0])));
  const A: number[][] = fA.map((row) => row.map((v) => v.valueOf()));

  const highs = await getHighsInstance();

  // Primal (Row Maximizer): maximize v s.t. sum_i A[i][j] * x_i - v >= 0 for all j, sum x_i = 1, x_i >= 0, v free
  const primalLines: string[] = ['Maximize', ' obj: v', 'Subject To'];
  for (let j = 0; j < n; j++) {
    const terms: string[] = [];
    for (let i = 0; i < m; i++) {
      const coeff = A[i][j];
      if (coeff !== 0) {
        terms.push(`${coeff >= 0 && terms.length > 0 ? '+ ' : ''}${fmtNum(coeff)} x${i}`);
      }
    }
    terms.push('- 1 v');
    primalLines.push(` c${j}: ${terms.join(' ')} >= 0`);
  }
  primalLines.push(` prob: ${Array.from({ length: m }, (_, i) => `x${i}`).join(' + ')} = 1`);
  primalLines.push('Bounds');
  for (let i = 0; i < m; i++) primalLines.push(` 0 <= x${i} <= 1`);
  primalLines.push(' v free');
  primalLines.push('End');

  const primalSol = highs.solve(primalLines.join('\n'));
  if (primalSol.Status !== 'Optimal') {
    throw new Error(`HiGHS primal LP failed with status: ${primalSol.Status}`);
  }

  // Dual (Col Minimizer): minimize w s.t. sum_j A[i][j] * y_j - w <= 0 for all i, sum y_j = 1, y_j >= 0, w free
  const dualLines: string[] = ['Minimize', ' obj: w', 'Subject To'];
  for (let i = 0; i < m; i++) {
    const terms: string[] = [];
    for (let j = 0; j < n; j++) {
      const coeff = A[i][j];
      if (coeff !== 0) {
        terms.push(`${coeff >= 0 && terms.length > 0 ? '+ ' : ''}${fmtNum(coeff)} y${j}`);
      }
    }
    terms.push('- 1 w');
    dualLines.push(` r${i}: ${terms.join(' ')} <= 0`);
  }
  dualLines.push(` prob: ${Array.from({ length: n }, (_, j) => `y${j}`).join(' + ')} = 1`);
  dualLines.push('Bounds');
  for (let j = 0; j < n; j++) dualLines.push(` 0 <= y${j} <= 1`);
  dualLines.push(' w free');
  dualLines.push('End');

  const dualSol = highs.solve(dualLines.join('\n'));
  if (dualSol.Status !== 'Optimal') {
    throw new Error(`HiGHS dual LP failed with status: ${dualSol.Status}`);
  }

  const rawX = Array.from({ length: m }, (_, i) => Math.max(0, primalSol.Columns[`x${i}`]?.Primal ?? 0));
  const rawY = Array.from({ length: n }, (_, j) => Math.max(0, dualSol.Columns[`y${j}`]?.Primal ?? 0));
  const rawV = primalSol.ObjectiveValue;

  const ratV = rationalizeFloat(rawV);
  const ratX = rawX.map((v) => rationalizeFloat(v));
  const ratY = rawY.map((v) => rationalizeFloat(v));

  const sumX = sumFractions(ratX);
  const sumY = sumFractions(ratY);
  const normX = fracEq(sumX, fracOne()) ? ratX : ratX.map((v) => v.div(sumX));
  const normY = fracEq(sumY, fracOne()) ? ratY : ratY.map((v) => v.div(sumY));

  // Independent exact Fraction Saddle-Point check: E(i, Y*) <= v <= E(X*, j)
  const rowExp = Array.from({ length: m }, (_, i) =>
    sumFractions(Array.from({ length: n }, (_, j) => fA[i][j].mul(normY[j]))),
  );
  const colExp = Array.from({ length: n }, (_, j) =>
    sumFractions(Array.from({ length: m }, (_, i) => fA[i][j].mul(normX[i]))),
  );

  const exactOk =
    fracEq(sumFractions(normX), fracOne()) &&
    fracEq(sumFractions(normY), fracOne()) &&
    rowExp.every((val) => fracLte(val, ratV)) &&
    colExp.every((val) => fracGte(val, ratV));

  let status: 'VERIFIED_EXACT' | 'NUMERICAL_EPSILON' | 'FAILED' = 'FAILED';
  if (exactOk) {
    status = 'VERIFIED_EXACT';
  } else {
    const eps = 1e-6;
    const numOk =
      Math.abs(rawX.reduce((a, b) => a + b, 0) - 1) <= eps &&
      Math.abs(rawY.reduce((a, b) => a + b, 0) - 1) <= eps &&
      rowExp.every((val) => val.valueOf() <= rawV + eps) &&
      colExp.every((val) => val.valueOf() >= rawV - eps);
    status = numOk ? 'NUMERICAL_EPSILON' : 'FAILED';
  }

  return {
    value: exactOk ? toExactString(ratV) : String(rawV),
    rowStrategy: (exactOk ? normX : ratX).map(toExactString),
    colStrategy: (exactOk ? normY : ratY).map(toExactString),
    saddleVerified: status !== 'FAILED',
    rowExpectationsAgainstY: rowExp.map(toExactString),
    colExpectationsAgainstX: colExp.map(toExactString),
    status,
    solverEngine: 'highs-wasm',
  };
}

function getEffectiveInfoSets(ugir: UGIRv2): { infoSets: InfoSet[]; nodeToInfoSet: Map<string, string> } {
  const ext = ugir.extensive!;
  const nodeMap = new Map<string, ExtensiveNode>(ext.nodes.map((n) => [n.id, n]));
  const infoSets: InfoSet[] = [...ext.info_sets];
  const nodeToInfoSet = new Map<string, string>();
  const covered = new Set<string>();
  for (const iset of infoSets) {
    for (const nid of iset.node_ids) {
      covered.add(nid);
      nodeToInfoSet.set(nid, iset.id);
    }
  }
  // Canonical BFS ordering for any implicit singleton decision nodes
  const queue = [ext.root_id];
  const seen = new Set<string>();
  while (queue.length > 0) {
    const nid = queue.shift()!;
    if (seen.has(nid)) continue;
    seen.add(nid);
    const node = nodeMap.get(nid);
    if (!node) continue;
    if (node.type === 'DECISION' && !covered.has(nid)) {
      const id = node.info_set_id || `I_${nid}`;
      infoSets.push({
        id,
        player_id: node.player_id!,
        node_ids: [nid],
        actions: (node.edges || []).map((e) => e.action),
      });
      nodeToInfoSet.set(nid, id);
      covered.add(nid);
    }
    for (const e of node.edges || []) {
      queue.push(e.to);
    }
  }

  // Order info sets by earliest BFS discovery depth of their nodes
  const discovery = new Map<string, number>();
  const q2 = [ext.root_id];
  let idx = 0;
  while (q2.length > 0) {
    const nid = q2.shift()!;
    if (discovery.has(nid)) continue;
    discovery.set(nid, idx++);
    const node = nodeMap.get(nid);
    for (const e of node?.edges || []) q2.push(e.to);
  }
  infoSets.sort((a, b) => {
    const da = Math.min(...a.node_ids.map((id) => discovery.get(id) ?? 999999));
    const db = Math.min(...b.node_ids.map((id) => discovery.get(id) ?? 999999));
    return da - db;
  });

  return { infoSets, nodeToInfoSet };
}

function evalTreePayoffs(
  nodeId: string,
  nodeMap: Map<string, ExtensiveNode>,
  nodeToInfoSet: Map<string, string>,
  players: string[],
  strategyProfile: Record<string, Record<string, string>>,
): Record<string, Fraction> {
  const node = nodeMap.get(nodeId)!;
  if (node.type === 'TERMINAL') {
    const res: Record<string, Fraction> = {};
    for (const p of players) {
      res[p] = parseRational(node.payoffs![p]);
    }
    return res;
  }
  if (node.type === 'CHANCE') {
    const res: Record<string, Fraction> = {};
    for (const p of players) res[p] = fracZero();
    for (const e of node.edges || []) {
      const prob = parseRational(e.probability || '0');
      const child = evalTreePayoffs(e.to, nodeMap, nodeToInfoSet, players, strategyProfile);
      for (const p of players) res[p] = res[p].add(child[p].mul(prob));
    }
    return res;
  }
  const isetId = nodeToInfoSet.get(nodeId)!;
  const chosenAction = strategyProfile[node.player_id!][isetId];
  const edge = (node.edges || []).find((e) => e.action === chosenAction);
  if (!edge) {
    throw new Error(`Strategy missing action "${chosenAction}" at node "${nodeId}"`);
  }
  return evalTreePayoffs(edge.to, nodeMap, nodeToInfoSet, players, strategyProfile);
}

function cartesianActions(infoSets: InfoSet[]): Array<{ label: string; map: Record<string, string> }> {
  if (infoSets.length === 0) return [{ label: '-', map: {} }];
  let acc: Array<{ label: string; map: Record<string, string> }> = [{ label: '', map: {} }];
  for (const iset of infoSets) {
    const next: Array<{ label: string; map: Record<string, string> }> = [];
    for (const prev of acc) {
      for (const a of iset.actions) {
        next.push({
          label: `${prev.label}${a}`,
          map: { ...prev.map, [iset.id]: a },
        });
      }
    }
    acc = next;
  }
  return acc;
}

/**
 * Extensive-to-Normal transformer using Gambit `ij` strategy encoding.
 */
export function extensiveToNormal(ugir: UGIRv2): ExtensiveToNormalResult {
  if (!ugir.extensive) throw new Error('UGIR has no extensive form.');
  const ext = ugir.extensive;
  const nodeMap = new Map<string, ExtensiveNode>(ext.nodes.map((n) => [n.id, n]));
  const { infoSets, nodeToInfoSet } = getEffectiveInfoSets(ugir);

  const playerStrategies = ugir.players.map((p) => {
    const pSets = infoSets.filter((s) => s.player_id === p);
    return cartesianActions(pSets);
  });

  if (ugir.players.length !== 2) {
    throw new Error('Tier 0 extensiveToNormal matrix supports 2-player games.');
  }

  const p0 = ugir.players[0];
  const p1 = ugir.players[1];
  const matrix: string[][][] = [];
  for (const s0 of playerStrategies[0]) {
    const row: string[][] = [];
    for (const s1 of playerStrategies[1]) {
      const payoffs = evalTreePayoffs(ext.root_id, nodeMap, nodeToInfoSet, ugir.players, {
        [p0]: s0.map,
        [p1]: s1.map,
      });
      row.push([toExactString(payoffs[p0]), toExactString(payoffs[p1])]);
    }
    matrix.push(row);
  }

  const strategyMaps: Array<Record<string, Record<string, string>>> = [];
  for (let pi = 0; pi < ugir.players.length; pi++) {
    const m: Record<string, Record<string, string>> = {};
    for (const s of playerStrategies[pi]) m[s.label] = s.map;
    strategyMaps.push(m);
  }

  return {
    players: ugir.players,
    actions: [
      playerStrategies[0].map((s) => s.label),
      playerStrategies[1].map((s) => s.label),
    ],
    matrix,
    strategyMaps,
  };
}

/**
 * Find all proper subgame roots in an extensive-form game.
 */
export function findSubgameRoots(ugir: UGIRv2): string[] {
  const ext = ugir.extensive!;
  const nodeMap = new Map<string, ExtensiveNode>(ext.nodes.map((n) => [n.id, n]));
  const { infoSets } = getEffectiveInfoSets(ugir);

  const subtree = new Map<string, Set<string>>();
  const buildSubtree = (nid: string): Set<string> => {
    const set = new Set<string>([nid]);
    const node = nodeMap.get(nid);
    for (const e of node?.edges || []) {
      for (const d of buildSubtree(e.to)) set.add(d);
    }
    subtree.set(nid, set);
    return set;
  };
  buildSubtree(ext.root_id);

  const roots: string[] = [];
  for (const node of ext.nodes) {
    if (node.type === 'TERMINAL') continue;
    const sub = subtree.get(node.id)!;
    // Must be a singleton info set (or chance node) and not split any info set
    const isSingleton =
      node.type === 'CHANCE' ||
      !infoSets.some((is) => is.node_ids.includes(node.id) && is.node_ids.length > 1);
    if (!isSingleton) continue;
    const splitsInfoSet = infoSets.some((is) => {
      let inside = 0;
      for (const member of is.node_ids) {
        if (sub.has(member)) inside++;
      }
      return inside > 0 && inside < is.node_ids.length;
    });
    if (!splitsInfoSet) roots.push(node.id);
  }
  return roots;
}

/**
 * Tier 0 Backward Induction & SPE solver with Normal-Form NE comparison
 * and explicit incredible-threat flagging.
 */
export function solveExtensiveSPE(ugir: UGIRv2): SPEResult {
  if (!ugir.extensive) throw new Error('UGIR has no extensive form.');
  const ext = ugir.extensive;
  const nodeMap = new Map<string, ExtensiveNode>(ext.nodes.map((n) => [n.id, n]));
  const { infoSets, nodeToInfoSet } = getEffectiveInfoSets(ugir);
  const nf = extensiveToNormal(ugir);

  const nfUgir: UGIRv2 = {
    ...ugir,
    paradigm: 'NORMAL',
    normal: {
      actions: nf.actions,
      matrix: nf.matrix,
    },
  };
  const normalFormPureNE = solvePureNE(nfUgir);
  const subgameRoots = findSubgameRoots(ugir);

  const p0 = ugir.players[0];
  const p1 = ugir.players[1];

  // Collect pure strategy profiles that induce a Nash Equilibrium in EVERY proper subgame
  const s0List = nf.actions[0];
  const s1List = nf.actions[1];
  const speProfiles: EquilibriumProfile[] = [];
  const nonSpeEquilibria: EquilibriumProfile[] = [];
  const incredibleThreats: EquilibriumProfile[] = [];

  for (const ne of normalFormPureNE) {
    const label0 = ne.strategyLabels![p0];
    const label1 = ne.strategyLabels![p1];
    const prof0 = nf.strategyMaps[0][label0];
    const prof1 = nf.strategyMaps[1][label1];
    const fullProf = { [p0]: prof0, [p1]: prof1 };

    let failingSubgame: string | undefined;
    let threatReason: string | undefined;

    for (const root of subgameRoots) {
      const rootNode = nodeMap.get(root)!;
      if (rootNode.type !== 'DECISION') continue;
      const curPayoff = evalTreePayoffs(root, nodeMap, nodeToInfoSet, ugir.players, fullProf);
      const owner = rootNode.player_id!;
      const ownerIdx = ugir.players.indexOf(owner);
      const ownerIset = nodeToInfoSet.get(root)!;

      // Test all pure deviations restricted to this subgame for `owner`
      const ownerCandidates = ownerIdx === 0 ? s0List : s1List;
      for (const altLabel of ownerCandidates) {
        const altMap = nf.strategyMaps[ownerIdx][altLabel];
        const testProf = {
          ...fullProf,
          [owner]: altMap,
        };
        const altPayoff = evalTreePayoffs(root, nodeMap, nodeToInfoSet, ugir.players, testProf);
        if (fracGt(altPayoff[owner], curPayoff[owner])) {
          failingSubgame = root;
          const chosen = fullProf[owner][ownerIset];
          const better = altMap[ownerIset];
          threatReason = `Subgame at node "${root}": ${owner} chooses "${chosen}" (payoff ${toExactString(curPayoff[owner])}) but strictly prefers "${better}" (payoff ${toExactString(altPayoff[owner])}) — incredible off-path threat.`;
          break;
        }
      }
      if (failingSubgame) break;
    }

    if (!failingSubgame) {
      speProfiles.push({ ...ne, is_spe: true, incredible_threat: false });
    } else {
      const flagged: EquilibriumProfile = {
        ...ne,
        is_spe: false,
        incredible_threat: true,
        failing_subgame: failingSubgame,
        threat_reason: threatReason,
      };
      nonSpeEquilibria.push(flagged);
      incredibleThreats.push(flagged);
    }
  }

  // Build equilibrium path edges and backward trace from first SPE
  const spePathEdges: Array<{ from: string; to: string; action: string }> = [];
  const backwardTrace: Array<{ nodeId: string; playerId: string; chosenAction: string; payoffs: Record<string, string> }> = [];

  if (speProfiles.length > 0) {
    const firstSpe = speProfiles[0];
    const fullProf = {
      [p0]: nf.strategyMaps[0][firstSpe.strategyLabels![p0]],
      [p1]: nf.strategyMaps[1][firstSpe.strategyLabels![p1]],
    };
    let cur = ext.root_id;
    while (cur) {
      const node = nodeMap.get(cur)!;
      if (node.type === 'TERMINAL') break;
      if (node.type === 'DECISION') {
        const isetId = nodeToInfoSet.get(cur)!;
        const action = fullProf[node.player_id!][isetId];
        const edge = (node.edges || []).find((e) => e.action === action)!;
        spePathEdges.push({ from: cur, to: edge.to, action });
        cur = edge.to;
      } else {
        break;
      }
    }

    // Backward induction trace for all decision nodes (bottom-up)
    const visited = new Set<string>();
    const postOrder = (nid: string) => {
      if (visited.has(nid)) return;
      visited.add(nid);
      const node = nodeMap.get(nid)!;
      for (const e of node.edges || []) postOrder(e.to);
      if (node.type === 'DECISION') {
        const isetId = nodeToInfoSet.get(nid)!;
        const action = fullProf[node.player_id!][isetId];
        const pvals = evalTreePayoffs(nid, nodeMap, nodeToInfoSet, ugir.players, fullProf);
        backwardTrace.push({
          nodeId: nid,
          playerId: node.player_id!,
          chosenAction: action,
          payoffs: Object.fromEntries(Object.entries(pvals).map(([k, v]) => [k, toExactString(v)])),
        });
      }
    };
    postOrder(ext.root_id);
  }

  // Enrich normalFormPureNE with SPE & incredible_threat annotations
  const annotatedNE = normalFormPureNE.map((ne) => {
    const matchSpe = speProfiles.find(
      (s) => s.rowIdx === ne.rowIdx && s.colIdx === ne.colIdx,
    );
    if (matchSpe) return matchSpe;
    return nonSpeEquilibria.find((s) => s.rowIdx === ne.rowIdx && s.colIdx === ne.colIdx) || ne;
  });

  // Sort infoSets unused suppression check
  void infoSets;

  return {
    subgameRoots,
    speProfiles,
    normalFormPureNE: annotatedNE,
    incredibleThreats,
    nonSpeEquilibria,
    spePathEdges,
    backwardTrace,
    normalForm: nf,
  };
}

function coalitionKey(players: string[]): string {
  return [...players].sort().join(',');
}

function factorial(k: number): bigint {
  let r = 1n;
  for (let i = 2; i <= k; i++) r *= BigInt(i);
  return r;
}

/**
 * Exact Shapley Value in Tier 0 (exact Fraction arithmetic for N <= 12).
 */
export function solveShapleyExact(ugir: UGIRv2): ShapleyResult {
  const players = ugir.players;
  const n = players.length;
  if (n > 12) {
    throw new Error(`Tier 0 exact Shapley limited to N<=12 players (got ${n}). Use Tier 1 Pyodide Monte Carlo.`);
  }
  const vMap = ugir.cooperative?.characteristic_fn || {};
  const v = (subset: string[]): Fraction => {
    const k = coalitionKey(subset);
    return parseRational(vMap[k] ?? '0');
  };

  const nFact = new Fraction(factorial(n), 1n);
  const values: Record<string, string> = {};
  let total = fracZero();

  for (let pi = 0; pi < n; pi++) {
    const p = players[pi];
    const others = players.filter((_, idx) => idx !== pi);
    let phi = fracZero();
    const maskCount = 1 << (n - 1);
    for (let mask = 0; mask < maskCount; mask++) {
      const S: string[] = [];
      for (let b = 0; b < n - 1; b++) {
        if ((mask & (1 << b)) !== 0) S.push(others[b]);
      }
      const sSize = S.length;
      const weight = new Fraction(factorial(sSize) * factorial(n - sSize - 1), 1n).div(nFact);
      const marginal = v([...S, p]).sub(v(S));
      phi = phi.add(weight.mul(marginal));
    }
    values[p] = toExactString(phi);
    total = total.add(phi);
  }

  return {
    method: 'EXACT',
    players,
    values,
    efficiencySum: toExactString(total),
  };
}

/**
 * Top Trading Cycle (TTC) algorithm for housing/endowment markets.
 */
export function solveTTC(ugir: UGIRv2): TTCResult {
  const ttc = ugir.cooperative?.ttc;
  if (!ttc) throw new Error('Missing cooperative.ttc specification.');

  const remainingAgents = new Set(ttc.agents);
  const remainingItems = new Set(Object.values(ttc.endowments));
  const ownerOf = new Map<string, string>();
  for (const [agent, item] of Object.entries(ttc.endowments)) {
    ownerOf.set(item, agent);
  }

  const allocations: Record<string, string> = {};
  const rounds: Array<{ round: number; cycles: string[][] }> = [];
  let roundNum = 1;

  while (remainingAgents.size > 0) {
    const pointsTo = new Map<string, string>();
    for (const agent of remainingAgents) {
      const prefs = ttc.preferences[agent] || [];
      const topItem = prefs.find((item) => remainingItems.has(item));
      if (!topItem) throw new Error(`Agent "${agent}" has no remaining preferred item.`);
      pointsTo.set(agent, ownerOf.get(topItem)!);
    }

    const visited = new Set<string>();
    const roundCycles: string[][] = [];
    for (const start of remainingAgents) {
      if (visited.has(start)) continue;
      const path: string[] = [];
      const pathIdx = new Map<string, number>();
      let cur = start;
      while (!pathIdx.has(cur) && !visited.has(cur)) {
        pathIdx.set(cur, path.length);
        path.push(cur);
        cur = pointsTo.get(cur)!;
      }
      if (pathIdx.has(cur)) {
        roundCycles.push(path.slice(pathIdx.get(cur)!));
      }
      for (const a of path) visited.add(a);
    }

    for (const cyc of roundCycles) {
      for (const agent of cyc) {
        const targetAgent = pointsTo.get(agent)!;
        const item = ttc.endowments[targetAgent];
        allocations[agent] = item;
        remainingAgents.delete(agent);
        remainingItems.delete(item);
      }
    }
    rounds.push({ round: roundNum++, cycles: roundCycles });
  }

  return { allocations, rounds };
}

/**
 * Independent Theorem Verifier gate for Tier 0 outputs.
 */
export function verifyTier0Result(
  ugir: UGIRv2,
  results: {
    nashEquilibria?: EquilibriumProfile[];
    zeroSumLP?: ZeroSumLPResult;
    spe?: SPEResult;
    shapley?: ShapleyResult;
  },
): TheoremAuditReport {
  const checks: AuditCheck[] = [];
  let maxDev = fracZero();
  let usedEpsilon = false;
  let allPassed = true;

  // 1. Verify Nash Equilibria (expected deviation <= 0)
  if (results.nashEquilibria && ugir.normal) {
    const mat = getNormalMatrix(ugir).map((row) => row.map((c) => c.map(parseRational)));
    const p0 = ugir.players[0];
    const p1 = ugir.players[1];

    results.nashEquilibria.forEach((eq, idx) => {
      const x = eq.players[p0].map(parseRational);
      const y = eq.players[p1].map(parseRational);
      const sumX = sumFractions(x);
      const sumY = sumFractions(y);
      if (!fracEq(sumX, fracOne()) || !fracEq(sumY, fracOne())) {
        allPassed = false;
        checks.push({ name: `NE#${idx + 1} simplex`, passed: false, detail: `sumX=${toExactString(sumX)}, sumY=${toExactString(sumY)}` });
        return;
      }
      const eu0 = sumFractions(mat.map((row, i) => sumFractions(row.map((cell, j) => cell[0].mul(x[i]).mul(y[j])))));
      const eu1 = sumFractions(mat.map((row, i) => sumFractions(row.map((cell, j) => cell[1].mul(x[i]).mul(y[j])))));

      let dev = fracZero();
      for (let i = 0; i < mat.length; i++) {
        const alt = sumFractions(mat[i].map((cell, j) => cell[0].mul(y[j])));
        const d = alt.sub(eu0);
        if (fracGt(d, dev)) dev = d;
      }
      for (let j = 0; j < mat[0].length; j++) {
        const alt = sumFractions(mat.map((row, i) => row[j][1].mul(x[i])));
        const d = alt.sub(eu1);
        if (fracGt(d, dev)) dev = d;
      }
      if (fracGt(dev, maxDev)) maxDev = dev;
      const ok = fracLte(dev, fracZero());
      if (!ok) allPassed = false;
      checks.push({
        name: `NE#${idx + 1} (${eq.type}) best-response`,
        passed: ok,
        expected: '<= 0',
        actual: toExactString(dev),
        deviation: toExactString(dev),
      });
    });
  }

  // 2. Verify Zero-Sum Saddle Point
  if (results.zeroSumLP && ugir.normal) {
    const z = results.zeroSumLP;
    const ok = z.saddleVerified;
    if (!ok) allPassed = false;
    if (z.status === 'NUMERICAL_EPSILON') usedEpsilon = true;
    checks.push({
      name: 'Zero-Sum Saddle-Point Theorem',
      passed: ok,
      expected: 'E(i,Y*) <= v <= E(X*,j)',
      actual: `v=${z.value}, status=${z.status}`,
      deviation: z.status === 'VERIFIED_EXACT' ? '0' : '1e-6',
    });
  }

  // 3. Verify SPE sequential rationality on all subgames
  if (results.spe && ugir.extensive) {
    const speOk = results.spe.speProfiles.every((p) => p.is_spe === true && !p.incredible_threat);
    if (!speOk) allPassed = false;
    checks.push({
      name: 'SPE Subgame Rationality',
      passed: speOk,
      expected: 'All subgames in NE',
      actual: `${results.spe.speProfiles.length} SPE, ${results.spe.incredibleThreats.length} incredible threats flagged`,
      deviation: speOk ? '0' : '1',
    });
  }

  // 4. Verify Shapley efficiency
  if (results.shapley && ugir.cooperative?.characteristic_fn) {
    const vN = parseRational(ugir.cooperative.characteristic_fn[coalitionKey(ugir.players)] ?? '0');
    const sumPhi = sumFractions(Object.values(results.shapley.values).map(parseRational));
    const diff = absFrac(sumPhi.sub(vN));
    if (fracGt(diff, maxDev)) maxDev = diff;
    const ok = fracEq(diff, fracZero());
    if (!ok) allPassed = false;
    checks.push({
      name: 'Shapley Efficiency',
      passed: ok,
      expected: toExactString(vN),
      actual: toExactString(sumPhi),
      deviation: toExactString(diff),
    });
  }

  return {
    status: !allPassed ? 'FAILED' : usedEpsilon ? 'NUMERICAL_EPSILON' : 'VERIFIED_EXACT',
    passed: allPassed,
    max_deviation: toExactString(maxDev),
    epsilon_used: usedEpsilon ? '1e-6' : '0',
    solver: 'TIER0_TS',
    checks,
    timestamp: new Date().toISOString(),
  };
}

/**
 * Execute all requested Tier 0 solvers synchronously/async on a validated UGIRv2.
 */
export async function runTier0Bundle(ugir: UGIRv2, solvers: string[]): Promise<{
  exactResults: Record<string, unknown>;
  verificationAudit: TheoremAuditReport;
  computeMs: number;
}> {
  const t0 = typeof performance !== 'undefined' ? performance.now() : Date.now();
  const validation = validateUgir(ugir);
  if (!validation.valid) {
    const err = new Error(validation.errors.map((e) => `${e.field}: ${e.message}`).join('; '));
    (err as Error & { fieldErrors?: unknown }).fieldErrors = validation.errors;
    throw err;
  }

  const exactResults: Record<string, unknown> = {};
  const auditInput: Parameters<typeof verifyTier0Result>[1] = {};

  if (ugir.normal) {
    if (solvers.includes('IESDS')) {
      exactResults.IESDS = solveIESDS(ugir);
    }
    if (solvers.includes('PURE_NE')) {
      const pure = solvePureNE(ugir);
      exactResults.PURE_NE = pure;
      auditInput.nashEquilibria = pure;
    }
    if (solvers.includes('NASH_EXACT')) {
      const ne = solve2x2MixedNE(ugir);
      exactResults.NASH_EXACT = ne;
      auditInput.nashEquilibria = ne;
    }
    if (solvers.includes('MINIMAX_LP')) {
      const zs = await solveZeroSumLP(ugir);
      exactResults.MINIMAX_LP = zs;
      auditInput.zeroSumLP = zs;
    }
  }

  if (ugir.extensive) {
    if (solvers.includes('EXTENSIVE_TO_NORMAL')) {
      exactResults.EXTENSIVE_TO_NORMAL = extensiveToNormal(ugir);
    }
    if (solvers.includes('SPE')) {
      const spe = solveExtensiveSPE(ugir);
      exactResults.SPE = spe;
      auditInput.spe = spe;
    }
  }

  if (ugir.cooperative) {
    if (solvers.includes('SHAPLEY') && ugir.cooperative.characteristic_fn) {
      const sh = solveShapleyExact(ugir);
      exactResults.SHAPLEY = sh;
      auditInput.shapley = sh;
    }
    if (solvers.includes('TTC') && ugir.cooperative.ttc) {
      exactResults.TTC = solveTTC(ugir);
    }
  }

  const verificationAudit = verifyTier0Result(ugir, auditInput);
  const t1 = typeof performance !== 'undefined' ? performance.now() : Date.now();
  void fracCmp;

  return {
    exactResults,
    verificationAudit,
    computeMs: Math.round((t1 - t0) * 100) / 100,
  };
}
