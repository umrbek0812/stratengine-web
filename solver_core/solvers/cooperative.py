"""Cooperative game theory solvers: TU Core LP, Exact/MC Shapley, Nucleolus, Nash Bargaining, TTC."""

from __future__ import annotations

from fractions import Fraction
from itertools import combinations
import math
import random
from typing import Any

import numpy as np
from scipy.optimize import linprog, minimize

from solver_core.ugir.models import coalition_key, format_frac_latex, frac_to_str, parse_rational, rationalize_float


def _v_lookup(players: list[str], char_fn: dict[str, str], subset: tuple[str, ...] | list[str]) -> Fraction:
    return parse_rational(char_fn.get(coalition_key(subset), "0"))


def solve_tu_core(ugir: dict[str, Any]) -> dict[str, Any]:
    """Compute TU Core existence and exact min/max player bounds via SciPy HiGHS LP."""
    coop = ugir.get("cooperative") or {}
    char_fn = coop.get("characteristic_fn")
    if char_fn is None:
        raise ValueError("Missing cooperative.characteristic_fn.")
    players = ugir["players"]
    n = len(players)
    if n > 12:
        raise ValueError(f"Exact Core LP limited to N <= 12 players (got {n}).")

    v_N = float(_v_lookup(players, char_fn, players))
    A_eq = np.ones((1, n))
    b_eq = np.array([v_N])

    rows_ub = []
    rhs_ub = []
    for size in range(1, n):
        for S in combinations(range(n), size):
            r = np.zeros(n)
            for idx in S:
                r[idx] = -1.0
            rows_ub.append(r)
            rhs_ub.append(-float(_v_lookup(players, char_fn, [players[i] for i in S])))

    A_ub = np.array(rows_ub) if rows_ub else None
    b_ub = np.array(rhs_ub) if rhs_ub else None
    bounds = [(None, None)] * n

    feas = linprog(np.zeros(n), A_ub=A_ub, b_ub=b_ub, A_eq=A_eq, b_eq=b_eq, bounds=bounds, method="highs")
    if not feas.success:
        return {
            "non_empty": False,
            "is_singleton": False,
            "sample_allocation": None,
            "core_bounds": {},
            "proof_steps": [
                {"title": "TU Core Existence", "latex": "\\mathcal{C}(N, v) = \\emptyset", "explanation": "HiGHS LP proved no imputation satisfies all coalitional rationality constraints."}
            ],
        }

    core_bounds: dict[str, list[str]] = {}
    singleton = True
    sample_alloc: list[str] = []
    for i, p in enumerate(players):
        c_min = np.zeros(n)
        c_min[i] = 1.0
        r_min = linprog(c_min, A_ub=A_ub, b_ub=b_ub, A_eq=A_eq, b_eq=b_eq, bounds=bounds, method="highs")
        c_max = np.zeros(n)
        c_max[i] = -1.0
        r_max = linprog(c_max, A_ub=A_ub, b_ub=b_ub, A_eq=A_eq, b_eq=b_eq, bounds=bounds, method="highs")
        lo = rationalize_float(float(r_min.fun))
        hi = rationalize_float(-float(r_max.fun))
        core_bounds[p] = [frac_to_str(lo), frac_to_str(hi)]
        if lo != hi:
            singleton = False
        sample_alloc.append(frac_to_str(lo))

    if not singleton:
        sample_alloc = [frac_to_str(rationalize_float(float(v))) for v in feas.x]

    return {
        "non_empty": True,
        "is_singleton": singleton,
        "sample_allocation": sample_alloc,
        "sample_map": dict(zip(players, sample_alloc)),
        "core_bounds": core_bounds,
        "proof_steps": [
            {
                "title": "TU Core Allocation Bounds",
                "latex": f"\\mathcal{{C}} = \\{{({', '.join(format_frac_latex(x) for x in sample_alloc)})\\}}" if singleton else f"\\mathcal{{C}} \\neq \\emptyset, \\; x \\in \\prod_i [{', '.join(core_bounds[p][0] + '..' + core_bounds[p][1] for p in players)}]",
                "explanation": "Solved via HiGHS LP over all 2^N - 2 non-trivial coalitional rationality inequalities.",
            }
        ],
    }


def solve_shapley(ugir: dict[str, Any], mc_samples: int = 20000, seed: int = 42) -> dict[str, Any]:
    """Exact rational Shapley Value for N <= 15, Monte-Carlo permutation fallback for N > 15."""
    coop = ugir.get("cooperative") or {}
    char_fn = coop.get("characteristic_fn")
    if char_fn is None:
        raise ValueError("Missing cooperative.characteristic_fn.")
    players = ugir["players"]
    n = len(players)

    if n <= 15:
        n_fact = Fraction(math.factorial(n))
        values: dict[str, str] = {}
        val_list: list[str] = []
        total = Fraction(0)
        for i, p in enumerate(players):
            others = players[:i] + players[i + 1 :]
            phi = Fraction(0)
            for s in range(n):
                w = Fraction(math.factorial(s) * math.factorial(n - s - 1)) / n_fact
                for S in combinations(others, s):
                    marg = _v_lookup(players, char_fn, S + (p,)) - _v_lookup(players, char_fn, S)
                    phi += w * marg
            values[p] = frac_to_str(phi)
            val_list.append(frac_to_str(phi))
            total += phi
        return {
            "method": "EXACT",
            "players": players,
            "values": values,
            "values_vector": val_list,
            "efficiency_sum": frac_to_str(total),
            "proof_steps": [
                {
                    "title": "Exact Shapley Value",
                    "latex": f"\\phi = ({', '.join(format_frac_latex(x) for x in val_list)})",
                    "explanation": f"Computed exactly over Q via marginal contribution weights; Σφ_i = {frac_to_str(total)}.",
                }
            ],
        }

    # Monte Carlo fallback for N > 15
    rng = random.Random(seed)
    acc = {p: 0.0 for p in players}
    for _ in range(mc_samples):
        perm = list(players)
        rng.shuffle(perm)
        cur: list[str] = []
        prev_v = float(_v_lookup(players, char_fn, []))
        for p in perm:
            cur.append(p)
            nv = float(_v_lookup(players, char_fn, cur))
            acc[p] += nv - prev_v
            prev_v = nv
    values = {p: frac_to_str(rationalize_float(acc[p] / mc_samples)) for p in players}
    return {
        "method": "MONTE_CARLO",
        "samples": mc_samples,
        "players": players,
        "values": values,
        "values_vector": [values[p] for p in players],
        "efficiency_sum": frac_to_str(sum((parse_rational(v) for v in values.values()), Fraction(0))),
    }


def solve_nucleolus(ugir: dict[str, Any]) -> dict[str, Any]:
    """Compute the Nucleolus via sequential lexicographic HiGHS LP excess minimization (N <= 12)."""
    coop = ugir.get("cooperative") or {}
    char_fn = coop.get("characteristic_fn")
    if char_fn is None:
        raise ValueError("Missing cooperative.characteristic_fn.")
    players = ugir["players"]
    n = len(players)
    if n > 12:
        raise ValueError("Nucleolus LP limited to N <= 12.")

    v_N = float(_v_lookup(players, char_fn, players))
    coalitions = [
        (S, float(_v_lookup(players, char_fn, [players[i] for i in S])))
        for size in range(1, n)
        for S in combinations(range(n), size)
    ]

    # Equality rows start with efficiency sum x_i = v(N)
    eq_rows: list[np.ndarray] = [np.concatenate([np.ones(n), [0.0]])]
    eq_rhs: list[float] = [v_N]
    fixed_coalitions: set[int] = set()
    x_sol = np.zeros(n)

    for _ in range(len(coalitions)):
        free_indices = [idx for idx in range(len(coalitions)) if idx not in fixed_coalitions]
        if not free_indices:
            break
        ub_rows = []
        ub_rhs = []
        for idx in free_indices:
            S, vS = coalitions[idx]
            r = np.zeros(n + 1)
            for i in S:
                r[i] = -1.0
            r[-1] = -1.0  # -x(S) - eps <= -v(S) <=> v(S) - x(S) <= eps
            ub_rows.append(r)
            ub_rhs.append(-vS)

        c = np.zeros(n + 1)
        c[-1] = 1.0  # minimize eps
        res = linprog(
            c,
            A_ub=np.array(ub_rows),
            b_ub=np.array(ub_rhs),
            A_eq=np.array(eq_rows),
            b_eq=np.array(eq_rhs),
            bounds=[(None, None)] * (n + 1),
            method="highs",
        )
        if not res.success:
            break
        x_sol = res.x[:n]
        eps = float(res.x[-1])

        # Fix coalitions that cannot have their excess strictly lowered below eps
        newly_fixed = []
        for idx in free_indices:
            S, vS = coalitions[idx]
            excess = vS - sum(x_sol[i] for i in S)
            if abs(excess - eps) < 1e-7:
                # Test if coalition excess can go strictly lower while keeping eps
                c_test = np.zeros(n + 1)
                for i in S:
                    c_test[i] = 1.0  # maximize x(S) -> minimize -x(S)
                c_test = -c_test
                extra_eq_r = list(eq_rows)
                extra_eq_b = list(eq_rhs)
                ub_t_r = []
                ub_t_b = []
                for idx2 in free_indices:
                    S2, vS2 = coalitions[idx2]
                    rr = np.zeros(n + 1)
                    for i in S2:
                        rr[i] = -1.0
                    ub_t_r.append(rr)
                    ub_t_b.append(eps - vS2)
                test_res = linprog(
                    c_test,
                    A_ub=np.array(ub_t_r),
                    b_ub=np.array(ub_t_b),
                    A_eq=np.array(extra_eq_r),
                    b_eq=np.array(extra_eq_b),
                    bounds=[(None, None)] * (n + 1),
                    method="highs",
                )
                if test_res.success and abs((vS - (-float(test_res.fun))) - eps) < 1e-7:
                    newly_fixed.append(idx)

        if not newly_fixed:
            break
        for idx in newly_fixed:
            S, vS = coalitions[idx]
            r = np.zeros(n + 1)
            for i in S:
                r[i] = 1.0
            eq_rows.append(r)
            eq_rhs.append(vS - eps)
            fixed_coalitions.add(idx)

    vec = [frac_to_str(rationalize_float(float(v))) for v in x_sol]
    return {
        "players": players,
        "values": dict(zip(players, vec)),
        "values_vector": vec,
    }


def solve_nash_bargaining(ugir: dict[str, Any]) -> dict[str, Any]:
    """Solve 2-player Nash Bargaining Solution: max (u1 - d1)^w1 * (u2 - d2)^w2."""
    bg = (ugir.get("cooperative") or {}).get("bargaining")
    if not bg:
        raise ValueError("Missing cooperative.bargaining specification.")
    d = [parse_rational(x) for x in bg["threat_point"]]
    w = [parse_rational(x) for x in (bg.get("weights") or ["1/2", "1/2"])]
    w_sum = sum(w, Fraction(0))
    w1, w2 = w[0] / w_sum, w[1] / w_sum

    if bg.get("linear_frontier"):
        lf = bg["linear_frontier"]
        a = parse_rational(lf["coeff_u1"])
        b = parse_rational(lf["coeff_u2"])
        c = parse_rational(lf["rhs"])
        # Exact closed-form for linear frontier a*u1 + b*u2 = c
        surplus = c - a * d[0] - b * d[1]
        if surplus < 0:
            raise ValueError("Threat point lies outside feasible bargaining frontier.")
        u1 = d[0] + w1 * (surplus / a)
        u2 = d[1] + w2 * (surplus / b)
        prod = ((u1 - d[0]) ** 1) * ((u2 - d[1]) ** 1)
        return {
            "players": ugir["players"][:2],
            "threat_point": [frac_to_str(d[0]), frac_to_str(d[1])],
            "solution": [frac_to_str(u1), frac_to_str(u2)],
            "nash_product": frac_to_str(prod),
            "proof_steps": [
                {
                    "title": "Exact Nash Bargaining Solution",
                    "latex": f"u^* = ({format_frac_latex(u1)}, {format_frac_latex(u2)}), \\quad d = ({format_frac_latex(d[0])}, {format_frac_latex(d[1])})",
                    "explanation": "Maximizes (u1 - d1)^w1 (u2 - d2)^w2 subject to the linear bargaining frontier.",
                }
            ],
        }

    # Convex hull of vertices fallback via scipy.optimize.minimize
    verts = np.array([[float(parse_rational(x)), float(parse_rational(y))] for x, y in bg["vertices"]], dtype=float)
    d_arr = np.array([float(d[0]), float(d[1])], dtype=float)
    k = len(verts)

    def obj(lam: np.ndarray) -> float:
        u = lam @ verts
        if u[0] <= d_arr[0] + 1e-12 or u[1] <= d_arr[1] + 1e-12:
            return 1e6
        return -(float(w1) * math.log(u[0] - d_arr[0]) + float(w2) * math.log(u[1] - d_arr[1]))

    res = minimize(
        obj,
        np.ones(k) / k,
        bounds=[(0.0, 1.0)] * k,
        constraints=[{"type": "eq", "fun": lambda l: float(np.sum(l) - 1.0)}],
    )
    u_star = res.x @ verts
    s1 = frac_to_str(rationalize_float(float(u_star[0])))
    s2 = frac_to_str(rationalize_float(float(u_star[1])))
    return {
        "players": ugir["players"][:2],
        "threat_point": [frac_to_str(d[0]), frac_to_str(d[1])],
        "solution": [s1, s2],
        "nash_product": str(round(float((u_star[0] - d_arr[0]) * (u_star[1] - d_arr[1])), 6)),
    }


def solve_ttc(ugir: dict[str, Any]) -> dict[str, Any]:
    """Top Trading Cycle (TTC) endowment-exchange algorithm."""
    ttc = (ugir.get("cooperative") or {}).get("ttc")
    if not ttc:
        raise ValueError("Missing cooperative.ttc specification.")
    rem_agents = set(ttc["agents"])
    rem_items = set(ttc["endowments"].values())
    owner_of = {item: ag for ag, item in ttc["endowments"].items()}

    allocations: dict[str, str] = {}
    rounds = []
    rnd = 1
    while rem_agents:
        pts: dict[str, str] = {}
        for ag in rem_agents:
            top = next(it for it in ttc["preferences"][ag] if it in rem_items)
            pts[ag] = owner_of[top]
        visited: set[str] = set()
        cycles = []
        for start in list(rem_agents):
            if start in visited:
                continue
            path: list[str] = []
            idx_map: dict[str, int] = {}
            cur = start
            while cur not in idx_map and cur not in visited:
                idx_map[cur] = len(path)
                path.append(cur)
                cur = pts[cur]
            if cur in idx_map:
                cycles.append(path[idx_map[cur] :])
            visited.update(path)
        for cyc in cycles:
            for ag in cyc:
                item = ttc["endowments"][pts[ag]]
                allocations[ag] = item
                rem_agents.remove(ag)
                rem_items.remove(item)
        rounds.append({"round": rnd, "cycles": cycles})
        rnd += 1
    return {"allocations": allocations, "rounds": rounds}
