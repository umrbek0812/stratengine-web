import { db, type StoredLifeScenario } from './dexieDb';
import type { LifeScenario } from './lifeDecisionEngine';
import { classifySituation } from './lifeDecisionEngine';

export async function saveLifeScenario(scenario: LifeScenario): Promise<StoredLifeScenario> {
  const cls = classifySituation(scenario.answers);
  const now = new Date().toISOString();
  const payload: LifeScenario = { ...scenario, updatedAt: now };
  const record: StoredLifeScenario = {
    id: payload.id,
    title: payload.title,
    domain: payload.domain,
    situation_type: cls.type,
    payload,
    updated_at: now,
  };
  await db.life_scenarios.put(record);
  return record;
}

export async function listLifeScenarios(): Promise<StoredLifeScenario[]> {
  return db.life_scenarios.orderBy('updated_at').reverse().toArray();
}

export async function getLifeScenario(id: string): Promise<LifeScenario | undefined> {
  const rec = await db.life_scenarios.get(id);
  return rec?.payload as LifeScenario | undefined;
}

export async function deleteLifeScenario(id: string): Promise<void> {
  await db.life_scenarios.delete(id);
}
