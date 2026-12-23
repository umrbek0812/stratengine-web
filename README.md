# StratEngine v2.0

**Browser-Native & Cloud Game Theory Decision Platform** — zero-local-execution architecture powered by self-hosted `highs` WASM, Pyodide Python 3.12 (`numpy`, `scipy`, `sympy`, `networkx`), an independent **Theorem Verifier** post-audit gate, optional Supabase Cloud Sync (RLS), and optional Tier 2 Serverless Cloud Burst (`PyGambit` C++, `Numba`, Gemini NL → UGIR).

- **Live Web App (GitHub Pages):** https://umrbek0812.github.io/stratengine-web/
- **Repository:** https://github.com/umrbek0812/stratengine-web

## Views (`VIEW-01` – `VIEW-08`)

| View ID | Name | Route | Purpose |
| --- | --- | --- | --- |
| `VIEW-01` | Workspace & Templates | `/#/` | IndexedDB models, Golden Fixtures (`TF-01`–`TF-07`), JSON import/export, optional AI Scenario Builder |
| `VIEW-02` | Strategic Matrix Studio | `/#/model/:id/matrix` | Interactive `m × n` payoff matrix, real-time IESDS, Pure/Exact Mixed NE, HiGHS Zero-Sum LP |
| `VIEW-03` | Extensive Kuhn Tree | `/#/model/:id/tree` | React Flow decision/chance/terminal tree, dashed Info Sets, Perfect Recall check, SPE vs incredible threats |
| `VIEW-04` | Bayesian, Coop & Mech | `/#/model/:id/advanced` | Bayesian types/auctions/signaling, TU Core/Shapley/Bargaining/TTC, Repeated `δ`, Mechanism IC/IR & VCG |
| `VIEW-05` | Solver & Proof Inspector | `/#/model/:id/solve` | Full solver runner, `VerificationBanner`, KaTeX proofs, Plotly Pareto plot |
| `VIEW-06` | Evolutionary ABM Lab | `/#/model/:id/abm` | Live streaming `N, G, K, μ, ρ` NumPy ABM, Replicator Dynamics ODE, Maynard Smith ESS check |
| `VIEW-07` | Decision Synthesizer | `/#/model/:id/decision` | Weighted cross-model Decision Matrix + offline **DOCX** and **PDF** report export |
| `VIEW-08` | In-Browser Script Lab | `/#/model/:id/script` | Monaco Python editor in sandboxed Pyodide Worker with hard timeout termination & auto-respawn |

## Golden Test Fixtures (`TF-01` – `TF-07`)

- **TF-01 (Battle of the Sexes 2×2):** 2 pure NE + exact mixed `P1=(1/3, 2/3)`, `P2=(2/3, 1/3)` (`VERIFIED_EXACT`)
- **TF-02 (Zero-Sum 2×3):** `v = 8/5`, `X* = (3/5, 2/5)`, `Y* = (4/5, 0, 1/5)` + Saddle-Point audit
- **TF-03 (Microsoft–Google Browser SPE):** 3 NF NE (`{A,AA}`, `{A,AJ}`, `{J,JJ}`), unique SPE `{A,AJ}`, `{J,JJ}` flagged as incredible threat
- **TF-04 (Repeated Cournot Duopoly):** Exact Grim Trigger Folk threshold `delta >= 9/17`
- **TF-05 (First-Price Symmetric Auction `U[0,1]`):** Exact `b(v) = v/2` + symbolic FOC/SOC audit
- **TF-06 (Glove Market):** Unique Core `{(1, 0, 0)}`, Shapley `(2/3, 1/6, 1/6)`
- **TF-07 (Hawk–Dove Evolutionary ABM):** Converges near `V/C = 0.5`, Replicator ODE `0.5`, ESS verified

## Monorepo Layout

```text
stratengine-web/
├── docs/                 # Architecture v2.0 & execution prompts
├── solver_core/          # Pure-Python core (Pyodide WASM & Cloud Run shared; zero C++ deps)
├── web/                  # Vite + React 19 + TypeScript 5 + Tailwind v4 SPA
├── cloud_burst/          # Optional Tier 2 FastAPI + PyGambit C++ + Numba + Gemini NL->UGIR
├── supabase/schema.sql   # PostgreSQL 16 DDL with strict per-operation RLS policies
└── .github/workflows/    # Automated pytest, Vitest, Vite build, and GitHub Pages deploy
```

## Optional Cloud Configuration

### 1. Supabase Cloud Sync (Cross-Device Sync)
The app works 100% offline in **Local Browser Mode (IndexedDB)** by default. To enable cross-device sync:
1. Run `supabase/schema.sql` once in the **Supabase Web SQL Editor**.
2. Copy `web/.env.example` to `web/.env` (or set Vite build secrets/vars):
   - `VITE_SUPABASE_URL`
   - `VITE_SUPABASE_ANON_KEY`

### 2. Optional Tier 2 Cloud Burst (`cloud_burst/`)
Deploy `cloud_burst/Dockerfile` to Google Cloud Run, Modal, or Render (scale-to-zero) using `cloud_burst/.env.example`, then set `VITE_CLOUD_BURST_URL` on the web build. Never place `SUPABASE_JWT_SECRET` or `GEMINI_API_KEY` in the frontend bundle.

## Local Development & Tests

```bash
# Python tests (pure-Python core + optional Cloud Burst)
python3 -m venv .venv && source .venv/bin/activate
pip install numpy scipy sympy networkx pydantic pytest
PYTHONPATH=. pytest solver_core/tests -v

# Web tests & build
cd web
npm ci
npm test
npm run build
```
