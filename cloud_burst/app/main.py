"""StratEngine v2.0 Tier 2 Serverless Cloud Burst API (FastAPI)."""

from __future__ import annotations

import asyncio
import time
from typing import Any, Literal

from fastapi import Depends, FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel

from cloud_burst.app.auth import verify_supabase_jwt
from cloud_burst.app.gambit_solver import get_pygambit_version, solve_abm_numba, solve_nplayer_pygambit
from cloud_burst.app.nl_to_ugir import generate_ugir_from_prompt
from solver_core.runner import solve_request
from solver_core.ugir.validator import validate_ugir
from solver_core.verifier.audit import merge_audits

_BOOT_T0 = time.perf_counter()

app = FastAPI(title="StratEngine v2.0 Cloud Burst API", version="2.0.0")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=False,
    allow_methods=["GET", "POST", "OPTIONS"],
    allow_headers=["Authorization", "Content-Type"],
)

_COLD_START_MS = round((time.perf_counter() - _BOOT_T0) * 1000.0, 2)


class CloudSolveRequest(BaseModel):
    requestId: str = "cloud-req"
    ugir: dict[str, Any]
    solvers: list[str]
    abmParams: dict[str, Any] | None = None
    weights: dict[str, float] | None = None


class NlToUgirRequest(BaseModel):
    prompt: str
    lang: Literal["uz", "en", "ru"] = "en"


@app.get("/api/v2/cloud/health")
async def health() -> dict[str, Any]:
    return {
        "status": "ok",
        "pygambit_ver": get_pygambit_version(),
        "cold_start_ms": _COLD_START_MS,
    }


def _execute_cloud_solve(req: CloudSolveRequest) -> dict[str, Any]:
    t0 = time.perf_counter()
    val = validate_ugir(req.ugir)
    if not val["valid"]:
        raise HTTPException(
            status_code=422,
            detail={"code": "VALIDATION_422", "errors": val["errors"]},
        )

    exact_results: dict[str, Any] = {}
    solver_audits: dict[str, dict[str, Any]] = {}
    remaining_solvers: list[str] = []

    for s in req.solvers:
        if s == "NASH_EXACT" and len(req.ugir.get("players", [])) >= 3:
            res, audit = solve_nplayer_pygambit(req.ugir)
            exact_results["NASH_EXACT"] = res
            solver_audits["NASH_EXACT"] = audit
        elif s == "ABM" and req.abmParams and int(req.abmParams.get("G", 0)) > 10000:
            res, audit = solve_abm_numba(req.ugir, req.abmParams)
            exact_results["ABM"] = res
            solver_audits["ABM"] = audit
        else:
            remaining_solvers.append(s)

    if remaining_solvers:
        core_out = solve_request({
            "requestId": req.requestId,
            "ugir": req.ugir,
            "solvers": remaining_solvers,
            "abmParams": req.abmParams,
            "weights": req.weights,
        })
        if core_out["type"] == "ERROR":
            raise HTTPException(status_code=422, detail=core_out)
        exact_results.update(core_out.get("exactResults", {}))
        solver_audits.update(core_out.get("solverAudits", {}))

    overall_audit = merge_audits(solver_audits)
    elapsed_ms = round((time.perf_counter() - t0) * 1000.0, 2)

    return {
        "type": "VERIFIED_RESULT",
        "requestId": req.requestId,
        "tier": "TIER2_CLOUD",
        "exactResults": exact_results,
        "verificationAudit": overall_audit,
        "solverAudits": solver_audits,
        "computeMs": elapsed_ms,
    }


@app.post("/api/v2/cloud/solve")
async def cloud_solve(
    req: CloudSolveRequest,
    _claims: dict[str, Any] = Depends(verify_supabase_jwt),
) -> dict[str, Any]:
    try:
        return await asyncio.wait_for(asyncio.to_thread(_execute_cloud_solve, req), timeout=45.0)
    except asyncio.TimeoutError as exc:
        raise HTTPException(status_code=504, detail="Cloud Burst solver exceeded 45s timeout.") from exc
    except HTTPException:
        raise
    except Exception as exc:
        raise HTTPException(status_code=500, detail=str(exc)) from exc


@app.post("/api/v2/cloud/nl-to-ugir")
async def cloud_nl_to_ugir(
    req: NlToUgirRequest,
    _claims: dict[str, Any] = Depends(verify_supabase_jwt),
) -> dict[str, Any]:
    try:
        return await asyncio.wait_for(
            asyncio.to_thread(generate_ugir_from_prompt, req.prompt, req.lang),
            timeout=45.0,
        )
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc
    except Exception as exc:
        raise HTTPException(status_code=500, detail=str(exc)) from exc
