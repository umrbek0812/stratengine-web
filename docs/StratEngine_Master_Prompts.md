# StratEngine v2.0 — Autonomous AI Agent Execution Runbook

> **Instructions for the AI Coding Agent:**
> You are building **StratEngine v2.0** (a 100% Web & Cloud, Zero-Local-Execution Game Theory Decision Platform) based strictly on `docs/StratEngine_Cloud_Web_Architecture_v2.docx`.
>
> **Execution Protocol:**
> 1. Execute the phases **strictly in order (Phase 1 → Phase 2 → Phase 3 → Phase 4)**.
> 2. **Do NOT proceed** to the next phase until every item in the current phase's **Mandatory Exit Gate** passes 100% (all tests green, build succeeds, zero fabricated/mocked math outputs).
> 3. Respect all **Hard Environment Constraints** across every phase:
>    - End user is on a locked corporate workstation (HTTPS port 443 only; no local Python, Node, Docker, or terminal).
>    - No external CDN reliance for WASM assets (bundle/self-host under `web/public/wasm/`).
>    - No WebSockets (use browser Web Workers `postMessage` and standard HTTPS `fetch`).
>    - Exact rational/decimal string representation in UGIR (`"3/5"`, `"120.50"`) — never raw IEEE 754 floats for payoffs or probabilities.

---

## PHASE 1: Static SPA + Tier 0 MVP (Matrix, Kuhn Tree, `highs` LP)

Act as a Principal Frontend & Mathematical Systems Engineer. Initialize the monorepo (`web/` using Vite + React 19 + TypeScript 5 + Tailwind CSS + Node 22+ LTS) and implement:

### 1.1 Deliverables
1. **UGIR v2.0 Schema & Validator (`web/src/lib/ugir.ts`)**:
   - Strict TypeScript types + Zod schema for `UGIRv2` (`NORMAL`, `EXTENSIVE`, `BAYESIAN`, `REPEATED`, `COOPERATIVE`, `MECHANISM`, `CONTINUOUS`).
   - Canonical SHA-256 hashing (`crypto.subtle.digest`) for deterministic caching.
   - Structural validators: tree acyclicity (DAG/rooted tree), Nature probabilities summing to `1`, Information Set action consistency, and **Perfect Recall** check.
2. **Offline-First Storage (`web/src/lib/dexieDb.ts`)**:
   - IndexedDB via Dexie.js storing `game_models` and `solver_results`, plus JSON Export/Import buttons.
3. **Tier 0 Fast-Path Web Worker (`web/src/workers/tsFastWorker.ts`) & ComputeRouter (`web/src/lib/computeRouter.ts`)**:
   - Implement typed `SolveRequest` / `WorkerEvent` RPC protocol.
   - Bundle/copy `highs` (`highs@^1.15.4`) WASM files into `web/public/wasm/`.
   - Solvers in Tier 0 (`<20ms` target):
     - **IESDS** (Iterated Elimination of Strictly Dominated Strategies with step log).
     - **Pure Strategy Nash Equilibrium** ($m \times n$ bimatrix).
     - **2x2 Exact Mixed Nash Equilibrium** (exact fractions via `fraction.js`).
     - **Zero-Sum Minimax LP** using `highs` (WASM) + Saddle-Point Theorem post-check ($E(i, Y^*) \le v \le E(X^*, j)$).
     - **Extensive Form Backward Induction & SPE** + **Extensive-to-Normal** transformer (Gambit `ij` strategy encoding).
4. **Core UI Views (`VIEW-01`, `VIEW-02`, `VIEW-03`)**:
   - `VIEW-01` (`/`): Workspace Dashboard, preloaded templates (*Prisoner's Dilemma*, *Battle of the Sexes*, *Zero-Sum 2x3*, *Microsoft-Google Browser SPE*), JSON Import/Export.
   - `VIEW-02` (`/model/:id/matrix`): Interactive $m \times n$ Matrix Editor with live IESDS highlighting and instant Tier 0 solve panel.
   - `VIEW-03` (`/model/:id/tree`): Interactive Kuhn Tree Canvas using `@xyflow/react` (React Flow) supporting Player nodes, Nature nodes with probabilities, Terminal payoff nodes, and dashed Information Set groupings.
   - Implement all 5 UI states: Loading, Populated, Empty, Error (with field pointers), Disabled.
5. **Cloud CI/CD**:
   - Add `.github/workflows/deploy.yml` running `vitest` + `vite build` ready for Cloudflare Pages / GitHub Pages.

### 1.2 Phase 1 Mandatory Exit Gate
Write Vitest unit tests (`web/src/workers/__tests__/tier0.test.ts`) and run `npm test` + `npm run build`:
- **TF-01 (Battle of the Sexes 2x2):** Finds all 3 NE: `(0,0)`, `(1,1)`, and exact mixed `(1/3, 2/3)` / `(2/3, 1/3)`.
- **TF-02 (Zero-Sum 2x3 Rectangular Game):** Finds `v = 8/5`, `X* = (3/5, 2/5)`, `Y* = (4/5, 0, 1/5)` and passes Saddle-Point verification.
- **TF-03 (Microsoft-Google Browser Game):** Identifies 3 Normal-Form NE (`{A,AA}`, `{A,AJ}`, `{J,JJ}`), isolates `{A,AJ}` as the unique SPE, and flags `{J,JJ}` as an incredible threat.

---

## PHASE 2: Pyodide WebAssembly Worker + `solver_core` + Theorem Verifier

Act as a Principal Computational Game Theorist and Full-Stack Engineer. Build Phase 2 on top of Phase 1.

### 2.1 Hard Invariants
- `solver_core/` MUST be pure Python (`numpy`, `scipy`, `sympy`, `fractions`, `dataclasses`/`pydantic`) with **zero C++ native dependencies** (no `pygambit` or `numba` here) so the exact same code runs inside **Pyodide WebAssembly** in the browser AND in `pytest` CI.
- **Self-Hosted Pyodide**: Configure `pyodideWorker.ts` to load Pyodide and wheels from configurable self-hosted `/public/wasm/pyodide/` (with fallback flag) and cache assets via Service Worker (`sw.js`).
- **Mandatory Theorem Verifier**: NO solver output may be returned as `VERIFIED` until `solver_core/verifier/audit.py` independently checks the mathematical equilibrium conditions.

### 2.2 Deliverables
1. **Pure Python Mathematical Core (`solver_core/`)**:
   - `ugir/validator.py`: Canonical UGIR v2.0 validator (exact `Fraction` parsing).
   - `transformers/converters.py`: Extensive $\leftrightarrow$ Normal, Bayesian $\to$ Harsanyi Ex-Ante Normal Form.
   - `solvers/normal.py`: Support Enumeration & Lemke-Howson for general $m \times n$ bimatrix games, SciPy HiGHS LP for large zero-sum, Maxmin security levels, Pareto Frontier.
   - `solvers/repeated.py`: Finite/Infinite Repeated Games — Grim Trigger & Tit-for-Tat stability, exact Folk Theorem minimum discount factor $\delta^*$, and Stochastic/Markov Shapley Value Iteration.
   - `solvers/bayesian.py`: Static BNE (Harsanyi + Support Enum), First-Price Symmetric Auction & Double Auction solver, Dynamic Signaling **PBE** (Bayes rule on-path beliefs + off-path belief checks, Separating vs Pooling classification).
   - `solvers/cooperative.py`: TU Cooperative Games — Core existence & bounds (SciPy HiGHS LP), Exact Shapley Value (Monte-Carlo fallback for $N>15$), Nucleolus (sequential LP lexicographic minimization), Nash Bargaining Solution ($\max \prod(u_i - d_i)$ with threat point $d$), Top Trading Cycle (TTC).
   - `solvers/mechanism.py`: Principal-Agent IC/IR constraint optimizer (SciPy `linprog`/`minimize`) and VCG payment calculator.
   - `verifier/audit.py`: Independent post-audit checking NE deviation ($u_i(s_i^*, s_{-i}^*) \ge u_i(s_i, s_{-i}^*) - \epsilon$), Zero-sum saddle-point, SPE subgame restriction, PBE on-path Bayes consistency, and Cooperative efficiency/Core inequalities.
2. **Tier 1 Pyodide Web Worker (`web/src/workers/pyodideWorker.ts`)**:
   - Boots Pyodide in background on app load, emitting `PYODIDE_BOOT` progress events (never blocking Tier 0).
   - Mounts `solver_core/` into Pyodide virtual FS and connects to `computeRouter.ts`.
3. **New UI Views (`VIEW-04`, `VIEW-05`)**:
   - `VIEW-04` (`/model/:id/advanced`): Tabbed studio for Bayesian Types/Priors, Cooperative Coalitions $v(S)$ & Bargaining threat point, Repeated $\delta$, and Mechanism Design IC/IR inputs.
   - `VIEW-05` (`/model/:id/solve`): Solver & Math Proof Inspector with `VerificationBanner` (`VERIFIED_EXACT` / `NUMERICAL_EPSILON` / `FAILED`), KaTeX step-by-step proofs (`katex`), Plotly 2D Best-Response / Pareto plots, and Kuhn Tree SPE path overlay.

### 2.3 Phase 2 Mandatory Exit Gate
Create `solver_core/tests/test_golden_fixtures.py` and verify 100% pass via `pytest` (and add to GitHub Actions):
- **TF-01 (Battle of Sexes):** Exact fractions `(1/3, 2/3)` & `(2/3, 1/3)` + Verifier PASS.
- **TF-02 (Zero-Sum 2x3):** `v = 8/5`, `X* = (3/5, 2/5)`, `Y* = (4/5, 0, 1/5)` + Verifier PASS.
- **TF-03 (Microsoft-Google SPE):** Unique SPE `{A,AJ}` + Verifier PASS.
- **TF-04 (Repeated Cournot Duopoly):** Exact Grim Trigger threshold `delta >= 9/17`.
- **TF-05 (First-Price Symmetric Auction $U[0,1]$, 2 bidders):** Optimal bid function `b(v) = v / 2`.
- **TF-06 (Glove Market: 1 Left, 2 Right):** Core `= {(1, 0, 0)}`, Shapley `= (2/3, 1/6, 1/6)` + Verifier PASS.

---

## PHASE 3: In-Browser Python Script Lab + Evolutionary ABM + Decision Synthesizer

Act as a Principal Frontend Architect and Quantitative Modeling Engineer. Build Phase 3 on top of Phase 2.

### 3.1 Deliverables
1. **Evolutionary ABM & Continuous Games (`solver_core/solvers/abm.py`)**:
   - Vectorized NumPy Agent-Based Model supporting parameters: population $N$, generations $G$, rounds $K$, mutation rate $\mu$, death/replacement rate $\rho$, and pairing topology (random / spatial).
   - Emit live `ABM_TICK` progress updates via Pyodide callback $\to$ `Worker.postMessage()` every $k$ generations.
   - Replicator Dynamics ODE (`scipy.integrate.solve_ivp`) and ESS (Evolutionary Stable Strategy) verifier.
   - Continuous game $M(x,y)$ on $[0,1]^2$ adaptive discretization + saddle-point check.
2. **In-Browser Python Script Lab (`VIEW-08` — `/model/:id/script`)**:
   - Embed `@monaco-editor/react` (Monaco Editor) configured for Python with starter templates:
     1. Custom continuous payoff function (e.g., Cournot/Stackelberg with custom cost).
     2. Custom ABM strategy class (*Tit-for-Tat*, *Grim Trigger*, *Pavlov*, *Generous TfT*).
     3. Parameter sensitivity sweep script returning Plotly data.
   - Execute user Python scripts strictly inside the isolated Pyodide Web Worker with a hard execution timeout (terminate & respawn worker on infinite loop) and display stdout/stderr + exact line numbers for errors.
   - Save `custom_script_py` alongside the model in IndexedDB.
3. **Evolutionary ABM Lab UI (`VIEW-06` — `/model/:id/abm`)**:
   - Interactive sliders for $N, G, K, \mu, \rho$ + Play/Pause/Reset controls.
   - Real-time Plotly strategy-share convergence chart and 2D/3D simplex phase portrait.
4. **Unified Cross-Model Decision Synthesizer (`solver_core/advisor/synthesizer.py` & `VIEW-07` — `/model/:id/decision`)**:
   - Aggregate results from all executed paradigms (Static NE, Maxmin Security Level, Dynamic SPE, Repeated $\delta^*$, Bayesian sensitivity, Cooperative Shapley/Nash Bargaining surplus, and Evolutionary ESS/ABM convergence) into a single **Unified Decision Matrix**.
   - Provide user-adjustable decision weights (Risk Aversion vs. Expected Payoff vs. Fairness/Cooperation).
   - **100% In-Browser Export**: Generate and download clean **PDF** and **DOCX** (using `docx` JS library in-browser) executive decision reports containing the matrix, formatted equations, and Theorem Verifier audit badge.

### 3.2 Phase 3 Mandatory Exit Gate
- **TF-07 (Hawk-Dove Evolutionary ABM):** Running $N=200, G=300$ converges within tolerance around theoretical mixed NE ($V/C$) and passes ESS check.
- **Script Lab Safety:** Writing `while True: pass` in Monaco Editor terminates cleanly after timeout and recovers the Pyodide worker without freezing the browser tab.
- **Export Verification:** Clicking "Export DOCX" in `VIEW-07` downloads a valid `.docx` report completely offline.

---

## PHASE 4: Supabase Cloud Sync + Optional Serverless Cloud Burst

Act as a Principal Cloud & Security Engineer. Build Phase 4 on top of Phase 3.

### 4.1 Hard Security & Resilience Invariants
- **Offline-First Graceful Degradation**: If Supabase or Cloud Burst endpoints are unreachable or blocked by a corporate proxy, the app MUST display a `"Local Browser Mode (IndexedDB)"` status badge and keep all Tier 0 & Tier 1 features 100% functional.
- **Strict RLS**: Every Supabase table must enforce `auth.uid() = user_id`. Never expose service-role keys or Gemini API keys in the frontend bundle.

### 4.2 Deliverables
1. **Supabase Cloud Sync (`supabase/schema.sql` & `web/src/lib/supabaseSync.ts`)**:
   - Provide `supabase/schema.sql` implementing `public.game_models` and `public.solver_results` with Row-Level Security (RLS) policies and composite indexes from Architecture v2.0 Section 3.1.
   - Integrate `@supabase/supabase-js` with Magic Link / OAuth login.
   - Implement bidirectional background sync between Dexie (IndexedDB) and Supabase using `updated_at` and `canonical_sha256` conflict detection.
2. **Optional Tier 2 Cloud Burst Service (`cloud_burst/`)**:
   - Lightweight FastAPI (Python 3.12+) containerized service (`Dockerfile`) ready for scale-to-zero deployment on Google Cloud Run / Modal / Render.
   - Reuses `solver_core/` plus `pygambit` (C++) for heavy $n \ge 4$ player mixed Nash equilibria and `numba` for 100k+ generation ABM.
   - Endpoints:
     - `POST /api/v2/cloud/solve`: Verifies Supabase JWT, runs solver with strict 45s timeout and `solver_core.verifier.audit`, returns `VERIFIED_RESULT`.
     - `POST /api/v2/cloud/nl-to-ugir`: Calls Gemini API (Structured Output JSON) to convert natural-language strategic scenarios (`uz`/`en`/`ru`) into a validated `UGIRv2` draft + extracted PAPI assumptions. (LLM NEVER computes equilibria.)
     - `GET /api/v2/cloud/health`: Returns service health and `pygambit` version.
3. **ComputeRouter Tier 2 Integration (`web/src/lib/computeRouter.ts`)**:
   - Automatically detect when a game exceeds browser limits (e.g., $n \ge 4$ mixed NE or $G > 10,000$ ABM) and prompt the user with a `"Send to Cloud Burst"` action.
   - Add an `"AI Scenario Builder (NL -> UGIR)"` modal in `VIEW-01` calling `/api/v2/cloud/nl-to-ugir` and opening the generated model directly in `VIEW-02`/`VIEW-03` for review.

### 4.3 Phase 4 Mandatory Exit Gate
- End-to-end test proving:
  1. Offline mode works cleanly with zero uncaught promise rejections when network is disabled.
  2. Supabase RLS blocks cross-user reads.
  3. `cloud_burst` passes `pytest` including a 4-player normal-form game solved via `pygambit` and verified by `verifier/audit.py`.