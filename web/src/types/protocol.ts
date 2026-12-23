export type ComputeTier = 'TIER0_TS' | 'TIER1_PYODIDE' | 'TIER2_CLOUD';

export type SolverName =
  | 'IESDS'
  | 'PURE_NE'
  | 'NASH_EXACT'
  | 'MINIMAX_LP'
  | 'MAXMIN'
  | 'PARETO'
  | 'CORRELATED_EQ'
  | 'SPE'
  | 'EXTENSIVE_TO_NORMAL'
  | 'FOLK_DELTA'
  | 'MARKOV_VI'
  | 'BNE_STATIC'
  | 'AUCTION_FPA'
  | 'AUCTION_DOUBLE'
  | 'PBE'
  | 'SHAPLEY'
  | 'CORE_LP'
  | 'NUCLEOLUS'
  | 'NASH_BARGAINING'
  | 'TTC'
  | 'PRINCIPAL_AGENT'
  | 'VCG'
  | 'ABM'
  | 'REPLICATOR_ODE'
  | 'ESS'
  | 'CONTINUOUS'
  | 'SYNTHESIZE';

export interface ProofStep {
  title: string;
  latex: string;
  explanation?: string;
}

export interface AuditCheck {
  name: string;
  passed: boolean;
  expected?: string;
  actual?: string;
  deviation?: string;
  detail?: string;
}

export type AuditStatus = 'VERIFIED_EXACT' | 'NUMERICAL_EPSILON' | 'FAILED';

export interface TheoremAuditReport {
  status: AuditStatus;
  passed: boolean;
  max_deviation: string;
  epsilon_used: string;
  solver: string;
  checks: AuditCheck[];
  timestamp?: string;
}

export interface AbmParams {
  N: number;
  G: number;
  K: number;
  mu: string;
  rho: string;
  topology?: 'RANDOM' | 'SPATIAL';
  seed?: number;
  tick_every?: number;
  initial_shares?: Record<string, string>;
}

export interface SolveRequest {
  requestId: string;
  ugir: import('../lib/ugir').UGIRv2;
  solvers: SolverName[];
  customScriptPy?: string;
  preferredTier?: 'AUTO' | 'BROWSER_ONLY' | 'CLOUD_BURST';
  abmParams?: AbmParams;
  weights?: DecisionWeights;
}

export interface DecisionWeights {
  payoff: number;
  risk: number;
  fairness: number;
}

export type WorkerEvent =
  | { type: 'PYODIDE_BOOT'; progressPct: number; status: string }
  | { type: 'SOLVER_PROGRESS'; requestId: string; solver: string; pct: number }
  | { type: 'ABM_TICK'; requestId: string; gen: number; shares: Record<string, number> }
  | {
      type: 'VERIFIED_RESULT';
      requestId: string;
      tier: ComputeTier;
      exactResults: Record<string, unknown>;
      verificationAudit: TheoremAuditReport;
      solverAudits?: Record<string, TheoremAuditReport>;
      proofSteps?: ProofStep[];
      computeMs: number;
    }
  | {
      type: 'SCRIPT_RESULT';
      requestId: string;
      stdout: string;
      stderr: string;
      errorLine?: number;
      plots?: Array<{ data: unknown[]; layout?: Record<string, unknown> }>;
      result?: unknown;
      computeMs: number;
    }
  | {
      type: 'ERROR';
      requestId: string;
      code: 'VALIDATION_422' | 'TIMEOUT' | 'CLOUD_REQUIRED' | 'RUNTIME_ERROR';
      message: string;
      fieldErrors?: Array<{ field: string; code: string; message: string }>;
      errorLine?: number;
    };

export interface VerificationResultSummary {
  status: AuditStatus;
  maxDeviation: string;
  tier: ComputeTier;
  computeMs: number;
}

export interface DecisionMatrixRow {
  strategy: string;
  player: string;
  payoffScore: number;
  riskScore: number;
  fairnessScore: number;
  robustnessScore: number;
  compositeScore: number;
  rank: number;
  tags: string[];
  notes: string;
}

export interface DecisionSynthesisResult {
  recommendedStrategy: string;
  summary: string;
  weights: DecisionWeights;
  matrix: DecisionMatrixRow[];
  alerts: Array<{ severity: 'info' | 'warning' | 'critical'; title: string; detail: string }>;
  paradigmHighlights: Record<string, string>;
}
