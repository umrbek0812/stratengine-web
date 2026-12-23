-- StratEngine v2.0 — Supabase Cloud PostgreSQL 16 DDL & Strict Row-Level Security
-- Run once in the Supabase Web SQL Editor (no local migration tool required).

CREATE TABLE IF NOT EXISTS public.game_models (
    id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id           UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    title             VARCHAR(200) NOT NULL,
    paradigm          VARCHAR(40) NOT NULL CHECK (paradigm IN (
                          'NORMAL','EXTENSIVE','BAYESIAN','REPEATED','STOCHASTIC',
                          'COOPERATIVE','MECHANISM','CONTINUOUS')),
    ugir_version      VARCHAR(16) NOT NULL DEFAULT '2.0',
    ugir_payload      JSONB NOT NULL,          -- All payoffs as exact rational strings ('3/5', '120.50')
    custom_script_py  TEXT,                    -- User-authored Python payoff/ABM script
    canonical_sha256  CHAR(64) NOT NULL,
    is_perfect_recall BOOLEAN,
    updated_at        TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.solver_results (
    id                 UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id            UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    model_id           UUID NOT NULL REFERENCES public.game_models(id) ON DELETE CASCADE,
    cache_key          CHAR(64) NOT NULL,      -- SHA256(canonical_sha256 + solver_config)
    compute_tier       VARCHAR(16) NOT NULL CHECK (compute_tier IN ('TIER0_TS','TIER1_PYODIDE','TIER2_CLOUD')),
    exact_results      JSONB NOT NULL,         -- Equilibria, payoffs, KaTeX proof steps
    verification_audit JSONB NOT NULL,         -- Theorem Verifier: PASS/FAIL + max_deviation
    decision_matrix    JSONB,                  -- Cross-model synthesized recommendation
    compute_ms         INT NOT NULL,
    created_at         TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Strict Row-Level Security (every user accesses ONLY their own rows)
ALTER TABLE public.game_models ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.solver_results ENABLE ROW LEVEL SECURITY;

-- Explicit per-operation policies for public.game_models
DROP POLICY IF EXISTS "owner_models_select" ON public.game_models;
DROP POLICY IF EXISTS "owner_models_insert" ON public.game_models;
DROP POLICY IF EXISTS "owner_models_update" ON public.game_models;
DROP POLICY IF EXISTS "owner_models_delete" ON public.game_models;

CREATE POLICY "owner_models_select" ON public.game_models
    FOR SELECT USING (auth.uid() = user_id);
CREATE POLICY "owner_models_insert" ON public.game_models
    FOR INSERT WITH CHECK (auth.uid() = user_id);
CREATE POLICY "owner_models_update" ON public.game_models
    FOR UPDATE USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
CREATE POLICY "owner_models_delete" ON public.game_models
    FOR DELETE USING (auth.uid() = user_id);

-- Explicit per-operation policies for public.solver_results
DROP POLICY IF EXISTS "owner_results_select" ON public.solver_results;
DROP POLICY IF EXISTS "owner_results_insert" ON public.solver_results;
DROP POLICY IF EXISTS "owner_results_update" ON public.solver_results;
DROP POLICY IF EXISTS "owner_results_delete" ON public.solver_results;

CREATE POLICY "owner_results_select" ON public.solver_results
    FOR SELECT USING (auth.uid() = user_id);
CREATE POLICY "owner_results_insert" ON public.solver_results
    FOR INSERT WITH CHECK (auth.uid() = user_id);
CREATE POLICY "owner_results_update" ON public.solver_results
    FOR UPDATE USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
CREATE POLICY "owner_results_delete" ON public.solver_results
    FOR DELETE USING (auth.uid() = user_id);

-- Composite indexes
CREATE INDEX IF NOT EXISTS idx_models_user_updated ON public.game_models (user_id, updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_results_cache_key   ON public.solver_results (user_id, cache_key);
