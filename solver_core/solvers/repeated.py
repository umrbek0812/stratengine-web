"""Repeated games (Folk Theorem, Grim Trigger, Tit-for-Tat, Cournot) and Stochastic Markov games."""

from __future__ import annotations

from fractions import Fraction
from typing import Any

import numpy as np
from scipy.optimize import linprog

from solver_core.ugir.models import format_frac_latex, frac_to_str, get_normal_matrix, parse_rational


def solve_cournot_repeated(a_str: str, c_str: str, current_delta_str: str = "3/5") -> dict[str, Any]:
    """Exact rational derivation of Repeated Cournot Duopoly Grim Trigger threshold.

    Inverse demand: P(Q) = a - Q, constant marginal cost c, 2 symmetric firms.
    Monopoly split: qM = (a-c)/4, piM = (a-c)^2/8
    Cournot NE:     qN = (a-c)/3, piN = (a-c)^2/9
    Best deviation: qD = 3(a-c)/8, piD = 9(a-c)^2/64
    Exact Folk threshold: delta >= (piD - piM) / (piD - piN) = 9/17
    """
    a = parse_rational(a_str)
    c = parse_rational(c_str)
    delta = parse_rational(current_delta_str)
    spread = a - c
    if spread <= 0:
        raise ValueError("Demand intercept 'a' must strictly exceed marginal cost 'c'.")

    q_m = spread / 4
    pi_m = (spread * spread) / 8

    q_n = spread / 3
    pi_n = (spread * spread) / 9

    q_d = Fraction(3, 8) * spread
    pi_d = Fraction(9, 64) * (spread * spread)

    delta_star = (pi_d - pi_m) / (pi_d - pi_n)
    sustainable = delta >= delta_star

    proof_steps = [
        {
            "title": "Symmetric Collusive Output (Monopoly Split)",
            "latex": f"q^M = \\frac{{a-c}}{{4}} = {format_frac_latex(q_m)}, \\quad \\pi^M = \\frac{{(a-c)^2}}{{8}} = {format_frac_latex(pi_m)}",
            "explanation": "Each firm produces half of the monopoly output Q^M = (a-c)/2.",
        },
        {
            "title": "Cournot–Nash Punishment Stage",
            "latex": f"q^N = \\frac{{a-c}}{{3}} = {format_frac_latex(q_n)}, \\quad \\pi^N = \\frac{{(a-c)^2}}{{9}} = {format_frac_latex(pi_n)}",
            "explanation": "Mutual static best response under Grim Trigger reversion.",
        },
        {
            "title": "Optimal One-Shot Deviation",
            "latex": f"q^D = \\frac{{3(a-c)}}{{8}} = {format_frac_latex(q_d)}, \\quad \\pi^D = \\frac{{9(a-c)^2}}{{64}} = {format_frac_latex(pi_d)}",
            "explanation": "Best response to opponent sticking to collusive output q^M.",
        },
        {
            "title": "Grim Trigger Incentive Constraint",
            "latex": f"\\frac{{\\pi^M}}{{1 - \\delta}} \\ge \\pi^D + \\frac{{\\delta \\pi^N}}{{1 - \\delta}} \\iff \\delta \\ge \\frac{{\\pi^D - \\pi^M}}{{\\pi^D - \\pi^N}} = {format_frac_latex(delta_star)}",
            "explanation": f"At δ = {frac_to_str(delta)}, collusion is {'SUSTAINABLE' if sustainable else 'NOT sustainable'}.",
        },
    ]

    return {
        "subtype": "COURNOT_DUOPOLY",
        "params": {"a": frac_to_str(a), "c": frac_to_str(c), "delta": frac_to_str(delta)},
        "pi_coop": frac_to_str(pi_m),
        "pi_ne": frac_to_str(pi_n),
        "pi_dev": frac_to_str(pi_d),
        "q_coop": frac_to_str(q_m),
        "q_ne": frac_to_str(q_n),
        "q_dev": frac_to_str(q_d),
        "delta_star": frac_to_str(delta_star),
        "sustainable_at_delta": sustainable,
        "proof_steps": proof_steps,
    }


def solve_folk_delta(ugir: dict[str, Any]) -> dict[str, Any]:
    """Compute exact Grim Trigger / Tit-for-Tat discount factor threshold delta*."""
    rep = ugir.get("repeated") or {}
    if rep.get("subtype") == "COURNOT_DUOPOLY" and rep.get("cournot"):
        c = rep["cournot"]
        return solve_cournot_repeated(
            c["demand_intercept_a"],
            c["marginal_cost_c"],
            rep.get("discount_factor", "3/5"),
        )

    mat = get_normal_matrix(ugir)
    m, n = len(mat), len(mat[0])
    fmat = [[[parse_rational(v) for v in cell] for cell in row] for row in mat]
    coop = rep.get("coop_action_indices") or [0, 0]
    punish = rep.get("punish_action_indices") or [m - 1, n - 1]
    delta = parse_rational(rep.get("discount_factor", "9/10"))

    ci, cj = coop[0], coop[1]
    pi, pj = punish[0], punish[1]

    pi_m0, pi_m1 = fmat[ci][cj][0], fmat[ci][cj][1]
    pi_n0, pi_n1 = fmat[pi][pj][0], fmat[pi][pj][1]
    pi_d0 = max(fmat[r][cj][0] for r in range(m))
    pi_d1 = max(fmat[ci][c][1] for c in range(n))

    thresholds = []
    for dev, coop_p, pun_p in [(pi_d0, pi_m0, pi_n0), (pi_d1, pi_m1, pi_n1)]:
        if dev <= coop_p:
            thresholds.append(Fraction(0))
        elif dev <= pun_p:
            thresholds.append(Fraction(1))
        else:
            thresholds.append((dev - coop_p) / (dev - pun_p))

    delta_star = max(thresholds)
    sustainable = delta >= delta_star
    profile = rep.get("strategy_profile", "GRIM_TRIGGER")

    return {
        "subtype": "STAGE_GAME",
        "strategy_profile": profile,
        "pi_coop": frac_to_str(pi_m0),
        "pi_ne": frac_to_str(pi_n0),
        "pi_dev": frac_to_str(pi_d0),
        "player_thresholds": {
            ugir["players"][0]: frac_to_str(thresholds[0]),
            ugir["players"][1]: frac_to_str(thresholds[1]),
        },
        "delta_star": frac_to_str(delta_star),
        "current_delta": frac_to_str(delta),
        "sustainable_at_delta": sustainable,
        "proof_steps": [
            {
                "title": f"{profile} Minimum Discount Factor",
                "latex": f"\\delta^* = \\max_i \\frac{{\\pi_i^D - \\pi_i^M}}{{\\pi_i^D - \\pi_i^N}} = {format_frac_latex(delta_star)}",
                "explanation": f"Cooperation is {'sustainable' if sustainable else 'unstable'} at δ = {frac_to_str(delta)}.",
            }
        ],
    }


def solve_markov_value_iteration(ugir: dict[str, Any], tol: float = 1e-8, max_iter: int = 500) -> dict[str, Any]:
    """Shapley Value Iteration for discounted two-player zero-sum Markov/Stochastic games."""
    mk = (ugir.get("repeated") or {}).get("markov")
    if not mk:
        raise ValueError("Missing repeated.markov specification.")
    states = mk["states"]
    n_s = len(states)
    gamma = float(parse_rational(mk["discount_factor"]))
    V = np.zeros(n_s, dtype=float)

    state_strategies: dict[str, dict[str, list[float]]] = {}
    iters = 0
    for it in range(max_iter):
        iters = it + 1
        V_new = np.zeros(n_s, dtype=float)
        for s_idx, s_name in enumerate(states):
            R = np.array([[float(parse_rational(v)) for v in row] for row in mk["matrices"][s_name]], dtype=float)
            m, n = R.shape
            Q = np.zeros((m, n), dtype=float)
            trans = mk["transitions"][s_name]
            for i in range(m):
                for j in range(n):
                    probs = np.array([float(parse_rational(p)) for p in trans[i][j]], dtype=float)
                    Q[i, j] = R[i, j] + gamma * float(probs @ V)
            # Solve zero-sum matrix game Q via HiGHS LP
            c = np.zeros(m + 1)
            c[-1] = -1.0
            A_ub = np.hstack([-Q.T, np.ones((n, 1))])
            A_eq = np.zeros((1, m + 1))
            A_eq[0, :m] = 1.0
            res = linprog(c, A_ub=A_ub, b_ub=np.zeros(n), A_eq=A_eq, b_eq=np.array([1.0]), bounds=[(0, 1)] * m + [(None, None)], method="highs")
            V_new[s_idx] = float(res.x[-1])
            state_strategies[s_name] = {"row_policy": [round(float(x), 6) for x in res.x[:m]]}

        diff = float(np.max(np.abs(V_new - V)))
        V = V_new
        if diff < tol:
            break

    return {
        "states": states,
        "values": {s: round(float(V[i]), 6) for i, s in enumerate(states)},
        "discount_factor": frac_to_str(parse_rational(mk["discount_factor"])),
        "iterations": iters,
        "policies": state_strategies,
    }
