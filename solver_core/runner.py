"""Single JSON-in / JSON-out dispatcher shared by Pyodide WASM and Cloud Run."""

from __future__ import annotations

import json
import time
from typing import Any, Callable

from solver_core.solvers import (
    solve_correlated_equilibrium,
    solve_double_auction,
    solve_extensive_spe,
    solve_first_price_auction,
    solve_folk_delta,
    solve_iesds,
    solve_markov_value_iteration,
    solve_maxmin,
    solve_nash_bargaining,
    solve_nucleolus,
    solve_pareto_frontier,
    solve_principal_agent,
    solve_pure_ne,
    solve_shapley,
    solve_signaling_pbe,
    solve_static_bne,
    solve_support_enumeration,
    solve_ttc,
    solve_tu_core,
    solve_vcg,
    solve_zerosum_lp,
)
from solver_core.transformers import extensive_to_normal
from solver_core.ugir.validator import validate_ugir
from solver_core.verifier.audit import audit_solution, merge_audits


def solve_request(req: dict[str, Any], on_tick: Callable[[int, dict[str, float]], None] | None = None) -> dict[str, Any]:
    """Execute requested solvers on UGIRv2 and gate every result through Theorem Verifier."""
    t0 = time.perf_counter()
    ugir = req["ugir"]
    solvers = req.get("solvers", [])
    req_id = req.get("requestId", "req")

    val = validate_ugir(ugir)
    if not val["valid"]:
        return {
            "type": "ERROR",
            "requestId": req_id,
            "code": "VALIDATION_422",
            "message": "; ".join(f"{e['field']}: {e['message']}" for e in val["errors"]),
            "fieldErrors": val["errors"],
        }

    exact_results: dict[str, Any] = {}
    solver_audits: dict[str, dict[str, Any]] = {}
    proof_steps: list[dict[str, Any]] = []

    for s in solvers:
        res: dict[str, Any] | None = None
        if s == "IESDS":
            res = solve_iesds(ugir)
        elif s == "PURE_NE":
            res = solve_pure_ne(ugir)
        elif s == "NASH_EXACT":
            res = solve_support_enumeration(ugir)
        elif s == "MINIMAX_LP":
            res = solve_zerosum_lp(ugir)
        elif s == "MAXMIN":
            res = solve_maxmin(ugir)
        elif s == "PARETO":
            res = solve_pareto_frontier(ugir)
        elif s == "CORRELATED_EQ":
            res = solve_correlated_equilibrium(ugir)
        elif s == "EXTENSIVE_TO_NORMAL":
            res = extensive_to_normal(ugir)
        elif s == "SPE":
            res = solve_extensive_spe(ugir)
        elif s == "FOLK_DELTA":
            res = solve_folk_delta(ugir)
        elif s == "MARKOV_VI":
            res = solve_markov_value_iteration(ugir)
        elif s == "BNE_STATIC":
            res = solve_static_bne(ugir)
        elif s == "AUCTION_FPA":
            res = solve_first_price_auction(ugir)
        elif s == "AUCTION_DOUBLE":
            res = solve_double_auction(ugir)
        elif s == "PBE":
            res = solve_signaling_pbe(ugir)
        elif s == "CORE_LP":
            res = solve_tu_core(ugir)
        elif s == "SHAPLEY":
            res = solve_shapley(ugir)
        elif s == "NUCLEOLUS":
            res = solve_nucleolus(ugir)
        elif s == "NASH_BARGAINING":
            res = solve_nash_bargaining(ugir)
        elif s == "TTC":
            res = solve_ttc(ugir)
        elif s == "PRINCIPAL_AGENT":
            res = solve_principal_agent(ugir)
        elif s == "VCG":
            res = solve_vcg(ugir)
        elif s in ("ABM", "REPLICATOR_ODE", "ESS", "CONTINUOUS"):
            from solver_core.solvers.abm import (
                check_ess_from_ugir,
                run_abm_from_ugir,
                solve_continuous_from_ugir,
                solve_replicator_from_ugir,
            )
            if s == "ABM":
                res = run_abm_from_ugir(ugir, req.get("abmParams"), on_tick=on_tick)
            elif s == "REPLICATOR_ODE":
                res = solve_replicator_from_ugir(ugir)
            elif s == "ESS":
                res = check_ess_from_ugir(ugir)
            elif s == "CONTINUOUS":
                res = solve_continuous_from_ugir(ugir)
        elif s == "SYNTHESIZE":
            from solver_core.advisor.synthesizer import synthesize_decision
            res = synthesize_decision(ugir, exact_results, req.get("weights"))
        else:
            raise ValueError(f"Unsupported solver: {s}")

        if res is not None:
            exact_results[s] = res
            if "proof_steps" in res and isinstance(res["proof_steps"], list):
                proof_steps.extend(res["proof_steps"])
            if s not in ("SYNTHESIZE",):
                solver_audits[s] = audit_solution(ugir, s, res)

    overall_audit = merge_audits(solver_audits)
    elapsed_ms = round((time.perf_counter() - t0) * 1000.0, 2)

    return {
        "type": "VERIFIED_RESULT",
        "requestId": req_id,
        "tier": "TIER1_PYODIDE",
        "exactResults": exact_results,
        "verificationAudit": overall_audit,
        "solverAudits": solver_audits,
        "proofSteps": proof_steps,
        "computeMs": elapsed_ms,
    }


def solve_json(request_json: str, on_tick: Callable[[int, dict[str, float]], None] | None = None) -> str:
    """JSON string entrypoint called by Pyodide Web Worker."""
    req = json.loads(request_json)
    out = solve_request(req, on_tick=on_tick)
    return json.dumps(out)
