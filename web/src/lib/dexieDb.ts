import Dexie, { type Table } from 'dexie';
import { computeCanonicalSha256, validateUgir, type Paradigm, type UGIRv2 } from './ugir';
import type { ComputeTier, DecisionSynthesisResult, TheoremAuditReport } from '../types/protocol';

export interface StoredGameModel {
  id: string;
  title: string;
  paradigm: Paradigm;
  ugir_version: '2.0';
  ugir_payload: UGIRv2;
  custom_script_py?: string;
  canonical_sha256: string;
  is_perfect_recall?: boolean;
  updated_at: string;
  sync_status: 'local' | 'synced' | 'pending' | 'conflict';
  remote_user_id?: string;
  conflict_snapshot?: UGIRv2;
}

export interface StoredSolverResult {
  id: string;
  model_id: string;
  cache_key: string;
  compute_tier: ComputeTier;
  exact_results: Record<string, unknown>;
  verification_audit: TheoremAuditReport;
  decision_matrix?: DecisionSynthesisResult;
  compute_ms: number;
  created_at: string;
}

export interface StoredLifeScenario {
  id: string;
  title: string;
  domain: string;
  situation_type: string;
  payload: unknown;
  updated_at: string;
}

export class StratEngineDatabase extends Dexie {
  game_models!: Table<StoredGameModel, string>;
  solver_results!: Table<StoredSolverResult, string>;
  life_scenarios!: Table<StoredLifeScenario, string>;

  constructor() {
    super('StratEngineDB');
    this.version(1).stores({
      game_models: 'id, title, paradigm, canonical_sha256, updated_at, sync_status',
      solver_results: 'id, model_id, cache_key, compute_tier, created_at',
    });
    this.version(2).stores({
      game_models: 'id, title, paradigm, canonical_sha256, updated_at, sync_status',
      solver_results: 'id, model_id, cache_key, compute_tier, created_at',
      life_scenarios: 'id, title, domain, situation_type, updated_at',
    });
  }
}

export const db = new StratEngineDatabase();

function makeUuid(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

export async function saveGameModel(ugir: UGIRv2, existingId?: string): Promise<StoredGameModel> {
  const validation = validateUgir(ugir);
  const id = existingId || ugir.id || makeUuid();
  const payload: UGIRv2 = { ...ugir, id };
  const canonical_sha256 = await computeCanonicalSha256(payload);
  const record: StoredGameModel = {
    id,
    title: payload.title,
    paradigm: payload.paradigm,
    ugir_version: '2.0',
    ugir_payload: payload,
    custom_script_py: payload.custom_script_py,
    canonical_sha256,
    is_perfect_recall: validation.is_perfect_recall,
    updated_at: new Date().toISOString(),
    sync_status: 'pending',
  };
  await db.game_models.put(record);
  return record;
}

export async function listGameModels(): Promise<StoredGameModel[]> {
  return db.game_models.orderBy('updated_at').reverse().toArray();
}

export async function getGameModel(id: string): Promise<StoredGameModel | undefined> {
  return db.game_models.get(id);
}

export async function deleteGameModel(id: string): Promise<void> {
  await db.transaction('rw', db.game_models, db.solver_results, async () => {
    await db.solver_results.where('model_id').equals(id).delete();
    await db.game_models.delete(id);
  });
}

export async function saveSolverResult(
  modelId: string,
  cacheKey: string,
  computeTier: ComputeTier,
  exactResults: Record<string, unknown>,
  verificationAudit: TheoremAuditReport,
  computeMs: number,
  decisionMatrix?: DecisionSynthesisResult,
): Promise<StoredSolverResult> {
  const rec: StoredSolverResult = {
    id: makeUuid(),
    model_id: modelId,
    cache_key: cacheKey,
    compute_tier: computeTier,
    exact_results: exactResults,
    verification_audit: verificationAudit,
    decision_matrix: decisionMatrix,
    compute_ms: Math.round(computeMs),
    created_at: new Date().toISOString(),
  };
  await db.solver_results.put(rec);
  return rec;
}

export async function getCachedSolverResult(cacheKey: string): Promise<StoredSolverResult | undefined> {
  const rows = await db.solver_results.where('cache_key').equals(cacheKey).toArray();
  if (rows.length === 0) return undefined;
  rows.sort((a, b) => b.created_at.localeCompare(a.created_at));
  return rows[0];
}

export async function getLatestResultsForModel(modelId: string): Promise<StoredSolverResult[]> {
  const rows = await db.solver_results.where('model_id').equals(modelId).toArray();
  rows.sort((a, b) => b.created_at.localeCompare(a.created_at));
  return rows;
}

export async function exportWorkspaceJson(): Promise<string> {
  const models = await db.game_models.toArray();
  const results = await db.solver_results.toArray();
  return JSON.stringify(
    {
      schema: 'stratengine-workspace-v2',
      exported_at: new Date().toISOString(),
      models: models.map((m) => m.ugir_payload),
      solver_results_count: results.length,
    },
    null,
    2,
  );
}

export async function exportModelJson(modelId: string): Promise<string> {
  const model = await db.game_models.get(modelId);
  if (!model) throw new Error(`Model not found: ${modelId}`);
  return JSON.stringify(model.ugir_payload, null, 2);
}

export async function importWorkspaceJson(rawJson: string): Promise<{
  imported: StoredGameModel[];
  errors: string[];
}> {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawJson);
  } catch (e) {
    return { imported: [], errors: [`Invalid JSON: ${(e as Error).message}`] };
  }

  const candidateList: unknown[] = [];
  if (Array.isArray(parsed)) {
    candidateList.push(...parsed);
  } else if (parsed && typeof parsed === 'object' && 'models' in parsed && Array.isArray((parsed as { models: unknown[] }).models)) {
    candidateList.push(...(parsed as { models: unknown[] }).models);
  } else {
    candidateList.push(parsed);
  }

  const imported: StoredGameModel[] = [];
  const errors: string[] = [];
  for (let idx = 0; idx < candidateList.length; idx++) {
    const check = validateUgir(candidateList[idx]);
    if (!check.valid) {
      errors.push(`Item #${idx + 1}: ${check.errors.map((e) => `${e.field}: ${e.message}`).join('; ')}`);
      continue;
    }
    const saved = await saveGameModel(candidateList[idx] as UGIRv2);
    imported.push(saved);
  }
  return { imported, errors };
}
