"""Heavy Tier 2 compute engines: PyGambit C++ N-player Nash & Numba 100k+ ABM."""

from __future__ import annotations

from fractions import Fraction
from typing import Any

import numpy as np
import pygambit as gbt

from solver_core.ugir.models import frac_to_str, parse_rational, rationalize_float
from solver_core.verifier.audit import audit_solution

try:
    from numba import njit
    HAS_NUMBA = True
except Exception:  # pragma: no cover
    HAS_NUMBA = False
    def njit(*args, **kwargs):  # type: ignore
        def wrap(fn):
            return fn
        return wrap


def get_pygambit_version() -> str:
    return getattr(gbt, "__version__", "unknown")


def solve_nplayer_pygambit(ugir: dict[str, Any]) -> tuple[dict[str, Any], dict[str, Any]]:
    """Solve N-player normal-form game (n >= 2, built for n >= 4) using PyGambit C++ engine.

    Always passes every computed equilibrium through independent solver_core.verifier.audit.
    """
    players = ugir["players"]
    normal = ugir.get("normal")
    if not normal:
        raise ValueError("UGIR missing 'normal' form definition.")

    actions = normal["actions"]
    n_players = len(players)
    dims = tuple(len(a) for a in actions)

    if normal.get("payoffs_flat"):
        flat = normal["payoffs_flat"]
        arrs = []
        for p_idx in range(n_players):
            vals = [float(parse_rational(vec[p_idx])) for vec in flat]
            arrs.append(np.array(vals, dtype=float).reshape(dims))
    elif normal.get("matrix") and n_players == 2:
        mat = normal["matrix"]
        a0 = np.array([[float(parse_rational(mat[i][j][0])) for j in range(dims[1])] for i in range(dims[0])], dtype=float)
        a1 = np.array([[float(parse_rational(mat[i][j][1])) for j in range(dims[1])] for i in range(dims[0])], dtype=float)
        arrs = [a0, a1]
    else:
        raise ValueError("Provide payoffs_flat for N-player games (or matrix for 2-player).")

    game = gbt.Game.from_arrays(*arrs)
    # Assign human-readable player labels (PyGambit indexes game.players by string label)
    for p_obj, p_name in zip(list(game.players), players):
        p_obj.label = p_name

    # Run PyGambit C++ logit_solve (robust for N >= 3 players), fallback to gnm_solve
    nash_res = gbt.nash.logit_solve(game)
    raw_eqs = list(nash_res.equilibria)
    solver_used = "pygambit.nash.logit_solve"
    if not raw_eqs:
        nash_res = gbt.nash.gnm_solve(game)
        raw_eqs = list(nash_res.equilibria)
        solver_used = "pygambit.nash.gnm_solve"

    equilibria: list[dict[str, Any]] = []
    for eq in raw_eqs:
        p_map: dict[str, list[str]] = {}
        pay_map: dict[str, str] = {}
        is_pure = True
        for idx, p_obj in enumerate(game.players):
            probs = [float(eq[s]) for s in p_obj.strategies]
            total = sum(probs)
            if total > 0:
                probs = [max(0.0, v / total) for v in probs]
            # Snap values within 1e-6 of 0 or 1 cleanly to exact integers for sharp rational output
            snapped = []
            for v in probs:
                if abs(v) < 1e-6:
                    snapped.append(Fraction(0))
                elif abs(v - 1.0) < 1e-6:
                    snapped.append(Fraction(1))
                else:
                    snapped.append(rationalize_float(v, 1_000_000, tol=1e-7))
            # Renormalize if sum drifted slightly after snapping
            ssum = sum(snapped, Fraction(0))
            if ssum != 1 and ssum > 0:
                snapped = [v / ssum for v in snapped]
            if sum(1 for v in snapped if v > 0) > 1:
                is_pure = False
            p_map[players[idx]] = [frac_to_str(v) for v in snapped]
            pay_map[players[idx]] = frac_to_str(rationalize_float(float(eq.payoff(p_obj)), 1_000_000, tol=1e-6))

        equilibria.append({
            "type": "PURE" if is_pure else "MIXED",
            "players": p_map,
            "payoffs": pay_map,
            "engine": solver_used,
        })

    result_payload = {
        "method": "PYGAMBIT_CPP",
        "engine": solver_used,
        "pygambit_ver": get_pygambit_version(),
        "equilibria": equilibria,
    }
    audit = audit_solution(ugir, "NASH_EXACT", result_payload)
    return result_payload, audit


@njit
def _numba_abm_loop(payoff: np.ndarray, N: int, G: int, K: int, mu: float, rho: float, seed: int) -> np.ndarray:
    np.random.seed(seed)
    n_s = payoff.shape[0]
    agents = np.empty(N, dtype=np.int64)
    for i in range(N):
        agents[i] = i % n_s
    n_replace = max(1, int(round(rho * N)))

    # Accumulate tail (last 20%) strategy counts
    tail_start = int(G * 0.8)
    tail_counts = np.zeros(n_s, dtype=np.float64)
    tail_steps = 0

    for g in range(G):
        if g >= tail_start:
            for i in range(N):
                tail_counts[agents[i]] += 1.0
            tail_steps += 1

        fitness = np.zeros(N, dtype=np.float64)
        for _ in range(K):
            perm = np.random.permutation(N)
            half = N // 2
            for p in range(half):
                a = perm[p]
                b = perm[p + half]
                sa = agents[a]
                sb = agents[b]
                fitness[a] += payoff[sa, sb]
                fitness[b] += payoff[sb, sa]
        for i in range(N):
            fitness[i] /= max(1, K)

        for _ in range(n_replace):
            d_idx = np.random.randint(0, N)
            m_idx = np.random.randint(0, N)
            diff = fitness[m_idx] - fitness[d_idx]
            if diff > 10.0:
                diff = 10.0
            elif diff < -10.0:
                diff = -10.0
            prob = 1.0 / (1.0 + np.exp(-3.0 * diff))
            if np.random.random() < prob:
                agents[d_idx] = agents[m_idx]

        if mu > 0.0:
            for i in range(N):
                if np.random.random() < mu:
                    agents[i] = np.random.randint(0, n_s)

    if tail_steps > 0:
        tail_counts /= (tail_steps * N)
    return tail_counts


def solve_abm_numba(ugir: dict[str, Any], abm_params: dict[str, Any]) -> tuple[dict[str, Any], dict[str, Any]]:
    """Run high-throughput ABM simulation using Numba JIT (supports 100k+ generations)."""
    mat = ugir["normal"]["matrix"]
    names = list(ugir["normal"]["actions"][0])
    A = np.array([[float(parse_rational(cell[0])) for cell in row] for row in mat], dtype=np.float64)
    shift = max(0.0, -float(A.min())) + 1.0
    A_pos = A + shift

    N = int(abm_params.get("N", 200))
    G = int(abm_params.get("G", 100000))
    K = int(abm_params.get("K", 5))
    mu = float(parse_rational(abm_params.get("mu", "1/100")))
    rho = float(parse_rational(abm_params.get("rho", "1/5")))
    seed = int(abm_params.get("seed", 42))

    shares = _numba_abm_loop(A_pos, N, G, K, mu, rho, seed)
    steady = {names[i]: round(float(shares[i]), 5) for i in range(len(names))}

    theo_share = None
    theo_err = 0.0
    if len(names) == 2:
        denom = A[0, 0] - A[0, 1] - A[1, 0] + A[1, 1]
        if abs(denom) > 1e-12:
            p_star = (A[1, 1] - A[0, 1]) / denom
            if 0.0 < p_star < 1.0:
                theo_share = {names[0]: float(p_star), names[1]: float(1.0 - p_star)}
                theo_err = abs(steady[names[0]] - float(p_star))

    res = {
        "engine": "numba-njit" if HAS_NUMBA else "numpy-fallback",
        "N": N,
        "G": G,
        "K": K,
        "steady_state_shares": steady,
        "theoretical_share": theo_share,
        "theoretical_error": round(theo_err, 5),
    }
    audit = audit_solution(ugir, "ABM", res)
    return res, audit
