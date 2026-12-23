import { z } from 'zod';
import { fracEq, fracGt, fracOne, isValidRationalStr, parseRational, sumFractions } from './rational';

export const RationalStringSchema = z
  .string()
  .trim()
  .refine(isValidRationalStr, { message: 'Must be an exact integer, decimal, or fraction (e.g., "3/5", "120.50", "-2").' });

export const ParadigmSchema = z.enum([
  'NORMAL',
  'EXTENSIVE',
  'BAYESIAN',
  'REPEATED',
  'STOCHASTIC',
  'COOPERATIVE',
  'MECHANISM',
  'CONTINUOUS',
]);
export type Paradigm = z.infer<typeof ParadigmSchema>;

export const NormalFormSchema = z.object({
  actions: z.array(z.array(z.string().min(1)).min(1)).min(2),
  /**
   * Flat row-major list of payoff vectors, OR nested 2D grid for 2-player games.
   * Canonical representation: payoffs_flat[flatIdx][playerIdx] as exact rational string.
   * For 2-player convenience, matrix[row][col][playerIdx] is also supported and preferred for display.
   */
  matrix: z.array(z.array(z.array(RationalStringSchema))).optional(),
  payoffs_flat: z.array(z.array(RationalStringSchema)).optional(),
  is_zero_sum: z.boolean().optional(),
});

export const ExtensiveEdgeSchema = z.object({
  action: z.string().min(1),
  to: z.string().min(1),
  probability: RationalStringSchema.optional(),
});

export const ExtensiveNodeSchema = z.object({
  id: z.string().min(1),
  type: z.enum(['DECISION', 'CHANCE', 'TERMINAL']),
  player_id: z.string().optional(),
  info_set_id: z.string().optional(),
  label: z.string().optional(),
  position: z.object({ x: z.number(), y: z.number() }).optional(),
  edges: z.array(ExtensiveEdgeSchema).optional(),
  payoffs: z.record(z.string(), RationalStringSchema).optional(),
});

export const InfoSetSchema = z.object({
  id: z.string().min(1),
  player_id: z.string().min(1),
  node_ids: z.array(z.string().min(1)).min(1),
  actions: z.array(z.string().min(1)).min(1),
  label: z.string().optional(),
});

export const ExtensiveFormSchema = z.object({
  root_id: z.string().min(1),
  nodes: z.array(ExtensiveNodeSchema).min(1),
  info_sets: z.array(InfoSetSchema).default([]),
});

export const BayesianTypeSchema = z.object({
  id: z.string().min(1),
  label: z.string().min(1),
  prior: RationalStringSchema,
});

export const BayesianSchema = z.object({
  subtype: z.enum(['STATIC_HARSANYI', 'FIRST_PRICE_AUCTION', 'DOUBLE_AUCTION', 'SIGNALING']).default('STATIC_HARSANYI'),
  types: z.record(z.string(), z.array(BayesianTypeSchema)).optional(),
  /** For static Harsanyi games: map from "type1|type2" to 2-player payoff matrix */
  type_profiles: z
    .array(
      z.object({
        type_ids: z.record(z.string(), z.string()),
        prior: RationalStringSchema,
        actions: z.record(z.string(), z.array(z.string().min(1))),
        matrix: z.array(z.array(z.array(RationalStringSchema))),
      }),
    )
    .optional(),
  auction: z
    .object({
      num_bidders: z.number().int().min(2).max(20).default(2),
      value_min: RationalStringSchema.default('0'),
      value_max: RationalStringSchema.default('1'),
      k_weight: RationalStringSchema.default('1/2'),
      distribution: z.enum(['UNIFORM']).default('UNIFORM'),
    })
    .optional(),
  signaling: z
    .object({
      sender_types: z.array(BayesianTypeSchema).min(2),
      messages: z.array(z.string().min(1)).min(2),
      receiver_actions: z.array(z.string().min(1)).min(2),
      /** payoffs[typeId][message][action] = [senderPayoff, receiverPayoff] */
      payoffs: z.record(
        z.string(),
        z.record(z.string(), z.record(z.string(), z.tuple([RationalStringSchema, RationalStringSchema]))),
      ),
    })
    .optional(),
});

export const RepeatedSchema = z.object({
  subtype: z.enum(['STAGE_GAME', 'COURNOT_DUOPOLY', 'STOCHASTIC_MARKOV']).default('STAGE_GAME'),
  discount_factor: RationalStringSchema.default('9/10'),
  horizon: z.union([z.literal('INFINITE'), z.number().int().min(1)]).default('INFINITE'),
  strategy_profile: z.enum(['GRIM_TRIGGER', 'TIT_FOR_TAT']).default('GRIM_TRIGGER'),
  coop_action_indices: z.array(z.number().int().min(0)).optional(),
  punish_action_indices: z.array(z.number().int().min(0)).optional(),
  cournot: z
    .object({
      demand_intercept_a: RationalStringSchema,
      marginal_cost_c: RationalStringSchema,
      num_firms: z.number().int().min(2).max(10).default(2),
    })
    .optional(),
  markov: z
    .object({
      states: z.array(z.string().min(1)).min(1),
      discount_factor: RationalStringSchema,
      /** matrices[state][row][col] = number-as-rational string for player 1 (zero-sum) */
      matrices: z.record(z.string(), z.array(z.array(RationalStringSchema))),
      /** transitions[state][row][col] = array of next-state probabilities summing to 1 */
      transitions: z.record(z.string(), z.array(z.array(z.array(RationalStringSchema)))),
    })
    .optional(),
});

export const CooperativeSchema = z.object({
  subtype: z.enum(['TU_GAME', 'NASH_BARGAINING', 'TTC']).default('TU_GAME'),
  /** Coalition values keyed by sorted comma-joined player IDs; empty coalition key is "" */
  characteristic_fn: z.record(z.string(), RationalStringSchema).optional(),
  bargaining: z
    .object({
      threat_point: z.array(RationalStringSchema).min(2),
      /** Linear frontier: a*u1 + b*u2 <= c, or explicit vertices */
      linear_frontier: z
        .object({
          coeff_u1: RationalStringSchema,
          coeff_u2: RationalStringSchema,
          rhs: RationalStringSchema,
        })
        .optional(),
      vertices: z.array(z.tuple([RationalStringSchema, RationalStringSchema])).optional(),
      weights: z.array(RationalStringSchema).optional(),
    })
    .optional(),
  ttc: z
    .object({
      agents: z.array(z.string().min(1)).min(2),
      endowments: z.record(z.string(), z.string()),
      preferences: z.record(z.string(), z.array(z.string())),
    })
    .optional(),
});

export const MechanismSchema = z.object({
  subtype: z.enum(['PRINCIPAL_AGENT', 'VCG']).default('PRINCIPAL_AGENT'),
  principal_agent: z
    .object({
      types: z.array(
        z.object({
          id: z.string().min(1),
          label: z.string().min(1),
          prob: RationalStringSchema,
          cost_coeff: RationalStringSchema,
          value_coeff: RationalStringSchema,
          outside_option: RationalStringSchema.default('0'),
        }),
      ),
      max_quantity: RationalStringSchema.default('10'),
    })
    .optional(),
  vcg: z
    .object({
      agents: z.array(z.string().min(1)).min(2),
      outcomes: z.array(z.string().min(1)).min(2),
      /** valuations[agentId][outcomeId] = exact rational string */
      valuations: z.record(z.string(), z.record(z.string(), RationalStringSchema)),
    })
    .optional(),
});

export const ContinuousSchema = z.object({
  subtype: z.enum(['CONTINUOUS_KERNEL', 'EVOLUTIONARY_ABM']).default('EVOLUTIONARY_ABM'),
  payoff_expr_p1: z.string().optional(),
  payoff_expr_p2: z.string().optional(),
  domain_x: z.tuple([RationalStringSchema, RationalStringSchema]).optional(),
  domain_y: z.tuple([RationalStringSchema, RationalStringSchema]).optional(),
  grid_n: z.number().int().min(5).max(80).optional(),
  abm_defaults: z
    .object({
      N: z.number().int().min(10).max(200000).default(200),
      G: z.number().int().min(10).max(200000).default(300),
      K: z.number().int().min(1).max(100).default(5),
      mu: RationalStringSchema.default('1/100'),
      rho: RationalStringSchema.default('1/5'),
      topology: z.enum(['RANDOM', 'SPATIAL']).default('RANDOM'),
    })
    .optional(),
});

export const UGIRv2Schema = z.object({
  ugir_version: z.literal('2.0').default('2.0'),
  id: z.string().optional(),
  title: z.string().min(1).max(200),
  description: z.string().optional(),
  paradigm: ParadigmSchema,
  players: z.array(z.string().min(1)).min(1),
  normal: NormalFormSchema.optional(),
  extensive: ExtensiveFormSchema.optional(),
  bayesian: BayesianSchema.optional(),
  repeated: RepeatedSchema.optional(),
  cooperative: CooperativeSchema.optional(),
  mechanism: MechanismSchema.optional(),
  continuous: ContinuousSchema.optional(),
  custom_script_py: z.string().optional(),
  metadata: z.record(z.string(), z.unknown()).optional(),
});

export type UGIRv2 = z.infer<typeof UGIRv2Schema>;
export type ExtensiveNode = z.infer<typeof ExtensiveNodeSchema>;
export type InfoSet = z.infer<typeof InfoSetSchema>;

export interface ValidationErrorItem {
  field: string;
  code: string;
  message: string;
}

export interface ValidationResult {
  valid: boolean;
  errors: ValidationErrorItem[];
  is_perfect_recall?: boolean;
  imperfect_recall_details?: string[];
}

function stableSortValue(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map(stableSortValue);
  }
  if (value !== null && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    const keys = Object.keys(value as Record<string, unknown>).sort();
    for (const k of keys) {
      const v = (value as Record<string, unknown>)[k];
      if (v !== undefined) {
        out[k] = stableSortValue(v);
      }
    }
    return out;
  }
  return value;
}

/**
 * Produce a canonical JSON string of the mathematical game definition,
 * omitting display-only metadata so TS and Python produce identical SHA-256 hashes.
 */
export function canonicalizeUgir(ugir: UGIRv2): string {
  const mathPayload: Record<string, unknown> = {
    ugir_version: ugir.ugir_version,
    paradigm: ugir.paradigm,
    players: ugir.players,
    normal: ugir.normal,
    extensive: ugir.extensive,
    bayesian: ugir.bayesian,
    repeated: ugir.repeated,
    cooperative: ugir.cooperative,
    mechanism: ugir.mechanism,
    continuous: ugir.continuous,
    custom_script_py: ugir.custom_script_py || undefined,
  };
  return JSON.stringify(stableSortValue(mathPayload));
}

export async function sha256Hex(text: string): Promise<string> {
  const bytes = new TextEncoder().encode(text);
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  const arr = Array.from(new Uint8Array(digest));
  return arr.map((b) => b.toString(16).padStart(2, '0')).join('');
}

export async function computeCanonicalSha256(ugir: UGIRv2): Promise<string> {
  return sha256Hex(canonicalizeUgir(ugir));
}

export function getNormalMatrix(ugir: UGIRv2): string[][][] {
  const normal = ugir.normal;
  if (!normal) {
    throw new Error('UGIR has no normal form definition.');
  }
  if (normal.matrix && normal.matrix.length > 0) {
    return normal.matrix;
  }
  if (normal.payoffs_flat && normal.actions.length === 2) {
    const m = normal.actions[0].length;
    const n = normal.actions[1].length;
    const mat: string[][][] = [];
    for (let i = 0; i < m; i++) {
      const row: string[][] = [];
      for (let j = 0; j < n; j++) {
        row.push(normal.payoffs_flat[i * n + j]);
      }
      mat.push(row);
    }
    return mat;
  }
  throw new Error('Normal form matrix is missing or has >2 players (use payoffs_flat).');
}

export function getPayoffVector(ugir: UGIRv2, actionIndices: number[]): string[] {
  const normal = ugir.normal;
  if (!normal) throw new Error('No normal form');
  if (normal.payoffs_flat && normal.payoffs_flat.length > 0) {
    let idx = 0;
    for (let p = 0; p < actionIndices.length; p++) {
      let stride = 1;
      for (let q = p + 1; q < actionIndices.length; q++) {
        stride *= normal.actions[q].length;
      }
      idx += actionIndices[p] * stride;
    }
    return normal.payoffs_flat[idx];
  }
  if (normal.matrix && actionIndices.length === 2) {
    return normal.matrix[actionIndices[0]][actionIndices[1]];
  }
  throw new Error('Cannot index payoff vector.');
}

function sameStringList(a: string[], b: string[]): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    if (a[i] !== b[i]) return false;
  }
  return true;
}

/**
 * Full structural validator for UGIRv2, including:
 * - Schema & exact rational syntax checks
 * - Extensive-form rooted tree acyclicity & reachability
 * - Nature probabilities strictly positive and summing to exact 1
 * - Information set consistency (same player, identical action lists)
 * - Perfect Recall check (every node in an info set shares identical player history)
 */
export function validateUgir(raw: unknown): ValidationResult {
  const parsed = UGIRv2Schema.safeParse(raw);
  if (!parsed.success) {
    return {
      valid: false,
      errors: parsed.error.issues.map((issue) => ({
        field: issue.path.join('.') || 'root',
        code: 'SCHEMA_INVALID',
        message: issue.message,
      })),
    };
  }

  const ugir = parsed.data;
  const errors: ValidationErrorItem[] = [];
  const playerSet = new Set(ugir.players);

  // Validate unique player IDs
  if (playerSet.size !== ugir.players.length) {
    errors.push({ field: 'players', code: 'DUPLICATE_PLAYER', message: 'Player IDs must be unique.' });
  }

  // Normal form validation
  if (ugir.normal) {
    const nPlayers = ugir.players.length;
    if (ugir.normal.actions.length !== nPlayers) {
      errors.push({
        field: 'normal.actions',
        code: 'PLAYER_ACTION_MISMATCH',
        message: `Expected ${nPlayers} action lists, got ${ugir.normal.actions.length}.`,
      });
    } else if (nPlayers === 2 && ugir.normal.matrix) {
      const m = ugir.normal.actions[0].length;
      const n = ugir.normal.actions[1].length;
      if (ugir.normal.matrix.length !== m) {
        errors.push({ field: 'normal.matrix', code: 'DIM_MISMATCH', message: `Expected ${m} rows in matrix.` });
      }
      for (let i = 0; i < ugir.normal.matrix.length; i++) {
        if (ugir.normal.matrix[i].length !== n) {
          errors.push({
            field: `normal.matrix.${i}`,
            code: 'DIM_MISMATCH',
            message: `Row ${i} expected ${n} columns, got ${ugir.normal.matrix[i].length}.`,
          });
        }
        for (let j = 0; j < ugir.normal.matrix[i].length; j++) {
          if (ugir.normal.matrix[i][j].length !== 2) {
            errors.push({
              field: `normal.matrix.${i}.${j}`,
              code: 'PAYOFF_ARITY',
              message: `Cell (${i},${j}) expected 2 payoffs.`,
            });
          }
        }
      }
    } else if (ugir.normal.payoffs_flat) {
      const totalProfiles = ugir.normal.actions.reduce((acc, a) => acc * a.length, 1);
      if (ugir.normal.payoffs_flat.length !== totalProfiles) {
        errors.push({
          field: 'normal.payoffs_flat',
          code: 'DIM_MISMATCH',
          message: `Expected ${totalProfiles} payoff vectors, got ${ugir.normal.payoffs_flat.length}.`,
        });
      }
    } else if (nPlayers >= 2) {
      errors.push({
        field: 'normal.matrix',
        code: 'MISSING_PAYOFFS',
        message: 'Provide either matrix (2-player) or payoffs_flat.',
      });
    }
  }

  let isPerfectRecall: boolean | undefined;
  const imperfectRecallDetails: string[] = [];

  // Extensive form validation
  if (ugir.extensive) {
    const ext = ugir.extensive;
    const nodeMap = new Map<string, ExtensiveNode>();
    for (const node of ext.nodes) {
      if (nodeMap.has(node.id)) {
        errors.push({
          field: `extensive.nodes.${node.id}`,
          code: 'DUPLICATE_NODE_ID',
          message: `Duplicate node ID "${node.id}".`,
        });
      }
      nodeMap.set(node.id, node);
    }

    if (!nodeMap.has(ext.root_id)) {
      errors.push({
        field: 'extensive.root_id',
        code: 'MISSING_ROOT',
        message: `Root node "${ext.root_id}" does not exist.`,
      });
    }

    // Node-level checks
    const parentCount = new Map<string, number>();
    for (const node of ext.nodes) {
      if (node.type === 'TERMINAL') {
        if (node.edges && node.edges.length > 0) {
          errors.push({
            field: `extensive.nodes.${node.id}.edges`,
            code: 'TERMINAL_HAS_EDGES',
            message: `Terminal node "${node.id}" cannot have outgoing edges.`,
          });
        }
        if (!node.payoffs) {
          errors.push({
            field: `extensive.nodes.${node.id}.payoffs`,
            code: 'MISSING_PAYOFFS',
            message: `Terminal node "${node.id}" is missing payoff map.`,
          });
        } else {
          for (const p of ugir.players) {
            if (!(p in node.payoffs)) {
              errors.push({
                field: `extensive.nodes.${node.id}.payoffs.${p}`,
                code: 'MISSING_PLAYER_PAYOFF',
                message: `Terminal node "${node.id}" missing payoff for player "${p}".`,
              });
            }
          }
        }
      } else {
        if (!node.edges || node.edges.length === 0) {
          errors.push({
            field: `extensive.nodes.${node.id}.edges`,
            code: 'NON_TERMINAL_LEAF',
            message: `Non-terminal node "${node.id}" must have at least one outgoing edge.`,
          });
        } else {
          const seenActions = new Set<string>();
          for (const edge of node.edges) {
            if (seenActions.has(edge.action)) {
              errors.push({
                field: `extensive.nodes.${node.id}.edges`,
                code: 'DUPLICATE_ACTION',
                message: `Node "${node.id}" has duplicate action "${edge.action}".`,
              });
            }
            seenActions.add(edge.action);
            if (!nodeMap.has(edge.to)) {
              errors.push({
                field: `extensive.nodes.${node.id}.edges.${edge.action}`,
                code: 'DANGLING_EDGE',
                message: `Edge "${edge.action}" from "${node.id}" targets missing node "${edge.to}".`,
              });
            } else {
              parentCount.set(edge.to, (parentCount.get(edge.to) || 0) + 1);
            }
          }
        }
      }

      if (node.type === 'DECISION') {
        if (!node.player_id || !playerSet.has(node.player_id)) {
          errors.push({
            field: `extensive.nodes.${node.id}.player_id`,
            code: 'INVALID_PLAYER',
            message: `Decision node "${node.id}" has invalid player_id "${node.player_id || ''}".`,
          });
        }
      }

      if (node.type === 'CHANCE' && node.edges && node.edges.length > 0) {
        const probs = [];
        let probError = false;
        for (const edge of node.edges) {
          if (!edge.probability) {
            errors.push({
              field: `extensive.nodes.${node.id}.probs`,
              code: 'MISSING_NATURE_PROB',
              message: `Chance edge "${edge.action}" at node "${node.id}" missing probability.`,
            });
            probError = true;
            continue;
          }
          try {
            const p = parseRational(edge.probability);
            if (!fracGt(p, parseRational('0'))) {
              errors.push({
                field: `extensive.nodes.${node.id}.probs`,
                code: 'NON_POSITIVE_PROB',
                message: `Chance probability "${edge.probability}" at "${node.id}" must be strictly positive.`,
              });
              probError = true;
            }
            probs.push(p);
          } catch {
            probError = true;
          }
        }
        if (!probError) {
          const sum = sumFractions(probs);
          if (!fracEq(sum, fracOne())) {
            errors.push({
              field: `extensive.nodes.${node.id}.probs`,
              code: 'NATURE_PROB_SUM',
              message: `Chance probabilities at node "${node.id}" sum to ${sum.toFraction(false)}, must equal 1.`,
            });
          }
        }
      }
    }

    // Check rooted tree structure: root in-degree 0, every other node in-degree 1, acyclic
    if (nodeMap.has(ext.root_id)) {
      if ((parentCount.get(ext.root_id) || 0) !== 0) {
        errors.push({
          field: 'extensive.root_id',
          code: 'ROOT_HAS_PARENT',
          message: `Root node "${ext.root_id}" cannot have incoming edges.`,
        });
      }
      for (const [nid, cnt] of parentCount.entries()) {
        if (nid !== ext.root_id && cnt > 1) {
          errors.push({
            field: `extensive.nodes.${nid}`,
            code: 'MULTIPLE_PARENTS',
            message: `Node "${nid}" has ${cnt} parents; Kuhn game trees must be strict trees.`,
          });
        }
      }

      // DFS cycle detection + reachability
      const state = new Map<string, number>(); // 0=unvisited, 1=visiting, 2=done
      let hasCycle = false;
      const dfs = (nid: string) => {
        if (state.get(nid) === 1) {
          hasCycle = true;
          errors.push({
            field: `extensive.nodes.${nid}`,
            code: 'TREE_CYCLE',
            message: `Cycle detected involving node "${nid}".`,
          });
          return;
        }
        if (state.get(nid) === 2) return;
        state.set(nid, 1);
        const node = nodeMap.get(nid);
        if (node?.edges) {
          for (const e of node.edges) {
            if (nodeMap.has(e.to)) dfs(e.to);
          }
        }
        state.set(nid, 2);
      };
      dfs(ext.root_id);

      if (!hasCycle) {
        for (const node of ext.nodes) {
          if (state.get(node.id) !== 2) {
            errors.push({
              field: `extensive.nodes.${node.id}`,
              code: 'UNREACHABLE_NODE',
              message: `Node "${node.id}" is unreachable from root "${ext.root_id}".`,
            });
          }
        }
      }

      // Information set consistency
      const infoSetMap = new Map<string, InfoSet>();
      const effectiveInfoSets: InfoSet[] = [];
      for (const iset of ext.info_sets) {
        if (infoSetMap.has(iset.id)) {
          errors.push({
            field: `extensive.info_sets.${iset.id}`,
            code: 'DUPLICATE_INFO_SET',
            message: `Duplicate information set ID "${iset.id}".`,
          });
        }
        infoSetMap.set(iset.id, iset);
        effectiveInfoSets.push(iset);
        if (!playerSet.has(iset.player_id)) {
          errors.push({
            field: `extensive.info_sets.${iset.id}.player_id`,
            code: 'INVALID_PLAYER',
            message: `Info set "${iset.id}" references unknown player "${iset.player_id}".`,
          });
        }
        for (const nid of iset.node_ids) {
          const n = nodeMap.get(nid);
          if (!n) {
            errors.push({
              field: `extensive.info_sets.${iset.id}.node_ids`,
              code: 'MISSING_NODE',
              message: `Info set "${iset.id}" references missing node "${nid}".`,
            });
            continue;
          }
          if (n.type !== 'DECISION') {
            errors.push({
              field: `extensive.info_sets.${iset.id}.node_ids`,
              code: 'NON_DECISION_IN_INFO_SET',
              message: `Node "${nid}" in info set "${iset.id}" is not a DECISION node.`,
            });
            continue;
          }
          if (n.player_id !== iset.player_id) {
            errors.push({
              field: `extensive.info_sets.${iset.id}`,
              code: 'INFO_SET_PLAYER_MISMATCH',
              message: `Node "${nid}" belongs to "${n.player_id}", not info set owner "${iset.player_id}".`,
            });
          }
          const nodeActions = (n.edges || []).map((e) => e.action);
          if (!sameStringList(nodeActions, iset.actions)) {
            errors.push({
              field: `extensive.info_sets.${iset.id}`,
              code: 'INFO_SET_ACTION_MISMATCH',
              message: `Node "${nid}" actions [${nodeActions.join(', ')}] do not match info set "${iset.id}" actions [${iset.actions.join(', ')}].`,
            });
          }
        }
      }

      // Build implicit singleton info sets for decision nodes not explicitly listed
      const coveredNodes = new Set<string>();
      for (const iset of effectiveInfoSets) {
        for (const nid of iset.node_ids) coveredNodes.add(nid);
      }
      const nodeToInfoSet = new Map<string, string>();
      for (const iset of effectiveInfoSets) {
        for (const nid of iset.node_ids) nodeToInfoSet.set(nid, iset.id);
      }
      for (const node of ext.nodes) {
        if (node.type === 'DECISION' && !coveredNodes.has(node.id)) {
          const autoId = node.info_set_id || `singleton_${node.id}`;
          nodeToInfoSet.set(node.id, autoId);
          effectiveInfoSets.push({
            id: autoId,
            player_id: node.player_id!,
            node_ids: [node.id],
            actions: (node.edges || []).map((e) => e.action),
          });
        }
      }

      // Perfect Recall Check (only if tree is acyclic)
      if (!hasCycle) {
        const nodePaths = new Map<string, Array<{ nodeId: string; playerId?: string; infoSetId?: string; action: string }>>();
        const recordPaths = (
          nid: string,
          path: Array<{ nodeId: string; playerId?: string; infoSetId?: string; action: string }>,
        ) => {
          nodePaths.set(nid, path);
          const node = nodeMap.get(nid);
          if (!node?.edges) return;
          for (const e of node.edges) {
            if (!nodeMap.has(e.to)) continue;
            const step = {
              nodeId: nid,
              playerId: node.type === 'DECISION' ? node.player_id : undefined,
              infoSetId: node.type === 'DECISION' ? nodeToInfoSet.get(nid) : undefined,
              action: e.action,
            };
            recordPaths(e.to, [...path, step]);
          }
        };
        recordPaths(ext.root_id, []);

        isPerfectRecall = true;
        for (const iset of effectiveInfoSets) {
          if (iset.node_ids.length <= 1) continue;
          const validIds = iset.node_ids.filter((id) => nodePaths.has(id));
          if (validIds.length <= 1) continue;

          // Rule 1: No node in I can be a proper ancestor of another node in I
          for (let i = 0; i < validIds.length; i++) {
            const pA = nodePaths.get(validIds[i])!;
            const ancestorsA = new Set(pA.map((s) => s.nodeId));
            for (let j = 0; j < validIds.length; j++) {
              if (i !== j && ancestorsA.has(validIds[j])) {
                isPerfectRecall = false;
                imperfectRecallDetails.push(
                  `Info set "${iset.id}" (player ${iset.player_id}) contains ancestor node "${validIds[j]}" and descendant "${validIds[i]}".`,
                );
              }
            }
          }

          // Rule 2: All nodes in I share the exact same sequence of (infoSetId, action) owned by player
          const playerHistory = (nid: string) =>
            (nodePaths.get(nid) || [])
              .filter((s) => s.playerId === iset.player_id)
              .map((s) => `${s.infoSetId}:${s.action}`)
              .join('->');

          const refHist = playerHistory(validIds[0]);
          for (let i = 1; i < validIds.length; i++) {
            const hist = playerHistory(validIds[i]);
            if (hist !== refHist) {
              isPerfectRecall = false;
              imperfectRecallDetails.push(
                `Info set "${iset.id}" (player ${iset.player_id}) violates perfect recall: "${validIds[0]}" has history [${refHist || '∅'}], while "${validIds[i]}" has [${hist || '∅'}].`,
              );
            }
          }
        }
      }
    }
  }

  // Bayesian validation
  if (ugir.bayesian?.signaling) {
    const priors = ugir.bayesian.signaling.sender_types.map((t) => parseRational(t.prior));
    const total = sumFractions(priors);
    if (!fracEq(total, fracOne())) {
      errors.push({
        field: 'bayesian.signaling.sender_types',
        code: 'PRIOR_SUM',
        message: `Sender type priors sum to ${total.toFraction(false)}, must equal 1.`,
      });
    }
  }
  if (ugir.bayesian?.type_profiles && ugir.bayesian.type_profiles.length > 0) {
    const priors = ugir.bayesian.type_profiles.map((tp) => parseRational(tp.prior));
    const total = sumFractions(priors);
    if (!fracEq(total, fracOne())) {
      errors.push({
        field: 'bayesian.type_profiles',
        code: 'PRIOR_SUM',
        message: `Bayesian type profile priors sum to ${total.toFraction(false)}, must equal 1.`,
      });
    }
  }

  // Repeated validation
  if (ugir.repeated) {
    const d = parseRational(ugir.repeated.discount_factor);
    if (d.compare(0) < 0 || d.compare(1) >= 0) {
      errors.push({
        field: 'repeated.discount_factor',
        code: 'DISCOUNT_RANGE',
        message: `Discount factor must satisfy 0 <= delta < 1, got ${d.toFraction(false)}.`,
      });
    }
  }

  return {
    valid: errors.length === 0,
    errors,
    is_perfect_recall: isPerfectRecall,
    imperfect_recall_details: imperfectRecallDetails.length > 0 ? imperfectRecallDetails : undefined,
  };
}
