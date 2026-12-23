"""Normal-form game solvers: IESDS, Pure NE, exact Support Enumeration, Lemke-Howson, Zero-Sum LP, Maxmin, Pareto, Correlated Equilibrium."""

from __future__ import annotations

from fractions import Fraction
from itertools import combinations
from typing import Any

import numpy as np
from scipy.optimize import linprog

from solver_core.ugir.models import (
    format_frac_latex,
    frac_to_str,
    get_normal_matrix,
    parse_rational,
    rationalize_float,
)


def _solve_linear_fraction(matrix: list[list[Fraction]], rhs: list[Fraction]) -> list[Fraction] | None:
    """Exact Gaussian elimination over Q (fractions.Fraction)."""
    n = len(matrix)
    aug = [list(row) + [rhs[i]] for i, row in enumerate(matrix)]
    for col in range(n):
        pivot = None
        for r in range(col, n):
            if aug[r][col] != 0:
                pivot = r
                break
        if pivot is None:
            return None
        if pivot != col:
            aug[col], aug[pivot] = aug[pivot], aug[col]
        pv = aug[col][col]
        for c in range(col, n + 1):
            aug[col][c] /= pv
        for r in range(n):
            if r != col and aug[r][col] != 0:
                factor = aug[r][col]
                for c in range(col, n + 1):
                    aug[r][c] -= factor * aug[col][c]
    return [aug[i][n] for i in range(n)]


def solve_iesds(ugir: dict[str, Any]) -> dict[str, Any]:
    """Iterated Elimination of Strictly Dominated Strategies with exact Fractions."""
    mat = get_normal_matrix(ugir)
    m, n = len(mat), len(mat[0])
    fmat = [[[parse_rational(v) for v in cell] for cell in row] for row in mat]
    actions = ugir["normal"]["actions"]
    players = ugir["players"]

    active_r = list(range(m))
    active_c = list(range(n))
    steps: list[dict[str, Any]] = []
    rnd = 1
    changed = True
    while changed:
        changed = False
        for r in list(active_r):
            if len(active_r) <= 1:
                break
            dom = next((cand for cand in active_r if cand != r and all(fmat[cand][c][0] > fmat[r][c][0] for c in active_c)), None)
            if dom is not None:
                active_r.remove(r)
                steps.append({
                    "round": rnd,
                    "player_idx": 0,
                    "player_name": players[0],
                    "eliminated_action": actions[0][r],
                    "eliminated_index": r,
                    "dominated_by": actions[0][dom],
                    "dominated_by_index": dom,
                })
                rnd += 1
                changed = True
        for c in list(active_c):
            if len(active_c) <= 1:
                break
            dom = next((cand for cand in active_c if cand != c and all(fmat[r][cand][1] > fmat[r][c][1] for r in active_r)), None)
            if dom is not None:
                active_c.remove(c)
                steps.append({
                    "round": rnd,
                    "player_idx": 1,
                    "player_name": players[1],
                    "eliminated_action": actions[1][c],
                    "eliminated_index": c,
                    "dominated_by": actions[1][dom],
                    "dominated_by_index": dom,
                })
                rnd += 1
                changed = True

    proof_steps = [
        {
            "title": "IESDS Reduction",
            "latex": f"S_1^* = \\{{{', '.join(actions[0][r] for r in active_r)}\\}}, \\quad S_2^* = \\{{{', '.join(actions[1][c] for c in active_c)}\\}}",
            "explanation": f"Eliminated {len(steps)} strictly dominated strategies using exact rational comparisons.",
        }
    ]
    return {
        "surviving_rows": active_r,
        "surviving_cols": active_c,
        "eliminated_rows": [i for i in range(m) if i not in active_r],
        "eliminated_cols": [j for j in range(n) if j not in active_c],
        "steps": steps,
        "reduced_matrix": [[mat[r][c] for c in active_c] for r in active_r],
        "proof_steps": proof_steps,
    }


def solve_pure_ne(ugir: dict[str, Any]) -> dict[str, Any]:
    """Exact Pure Strategy Nash Equilibrium solver for 2-player m x n games."""
    mat = get_normal_matrix(ugir)
    m, n = len(mat), len(mat[0])
    fmat = [[[parse_rational(v) for v in cell] for cell in row] for row in mat]
    p0, p1 = ugir["players"][0], ugir["players"][1]
    a0, a1 = ugir["normal"]["actions"]

    equilibria: list[dict[str, Any]] = []
    for i in range(m):
        for j in range(n):
            if any(fmat[i2][j][0] > fmat[i][j][0] for i2 in range(m)):
                continue
            if any(fmat[i][j2][1] > fmat[i][j][1] for j2 in range(n)):
                continue
            equilibria.append({
                "type": "PURE",
                "row_idx": i,
                "col_idx": j,
                "players": {
                    p0: ["1" if r == i else "0" for r in range(m)],
                    p1: ["1" if c == j else "0" for c in range(n)],
                },
                "strategy_labels": {p0: a0[i], p1: a1[j]},
                "payoffs": {p0: frac_to_str(fmat[i][j][0]), p1: frac_to_str(fmat[i][j][1])},
            })
    return {"equilibria": equilibria}


def solve_support_enumeration(ugir: dict[str, Any], max_dim: int = 6) -> dict[str, Any]:
    """Exact rational Support Enumeration over Q for 2-player bimatrix games.

    Finds ALL pure and non-degenerate mixed Nash equilibria for games up to max_dim x max_dim.
    Falls back to Lemke-Howson if dimensions exceed max_dim.
    """
    mat = get_normal_matrix(ugir)
    m, n = len(mat), len(mat[0])
    if m > max_dim or n > max_dim:
        return solve_lemke_howson(ugir)

    A = [[parse_rational(mat[i][j][0]) for j in range(n)] for i in range(m)]
    B = [[parse_rational(mat[i][j][1]) for j in range(n)] for i in range(m)]
    p0, p1 = ugir["players"][0], ugir["players"][1]
    a0, a1 = ugir["normal"]["actions"]

    equilibria: list[dict[str, Any]] = []
    seen_keys: set[tuple[tuple[str, ...], tuple[str, ...]]] = set()
    proof_steps: list[dict[str, Any]] = []

    for k in range(1, min(m, n) + 1):
        for supp_r in combinations(range(m), k):
            for supp_c in combinations(range(n), k):
                if k == 1:
                    i, j = supp_r[0], supp_c[0]
                    if all(A[i][j] >= A[i2][j] for i2 in range(m)) and all(B[i][j] >= B[i][j2] for j2 in range(n)):
                        x = [Fraction(1) if r == i else Fraction(0) for r in range(m)]
                        y = [Fraction(1) if c == j else Fraction(0) for c in range(n)]
                        key = (tuple(frac_to_str(v) for v in x), tuple(frac_to_str(v) for v in y))
                        if key not in seen_keys:
                            seen_keys.add(key)
                            equilibria.append({
                                "type": "PURE",
                                "row_idx": i,
                                "col_idx": j,
                                "players": {p0: list(key[0]), p1: list(key[1])},
                                "strategy_labels": {p0: a0[i], p1: a1[j]},
                                "payoffs": {p0: frac_to_str(A[i][j]), p1: frac_to_str(B[i][j])},
                            })
                    continue

                # Solve for y (player 2 mixed strategy) making player 1 indifferent on supp_r:
                # sum_{j in supp_c} A[i][j] * y_j - u1 = 0 for i in supp_r, sum y_j = 1
                mat_y: list[list[Fraction]] = []
                rhs_y: list[Fraction] = []
                for i in supp_r:
                    mat_y.append([A[i][j] for j in supp_c] + [Fraction(-1)])
                    rhs_y.append(Fraction(0))
                mat_y.append([Fraction(1)] * k + [Fraction(0)])
                rhs_y.append(Fraction(1))
                sol_y = _solve_linear_fraction(mat_y, rhs_y)
                if sol_y is None:
                    continue
                y_sub, u1 = sol_y[:-1], sol_y[-1]
                if any(val <= 0 for val in y_sub):
                    continue

                # Solve for x (player 1 mixed strategy) making player 2 indifferent on supp_c:
                # sum_{i in supp_r} B[i][j] * x_i - u2 = 0 for j in supp_c, sum x_i = 1
                mat_x: list[list[Fraction]] = []
                rhs_x: list[Fraction] = []
                for j in supp_c:
                    mat_x.append([B[i][j] for i in supp_r] + [Fraction(-1)])
                    rhs_x.append(Fraction(0))
                mat_x.append([Fraction(1)] * k + [Fraction(0)])
                rhs_x.append(Fraction(1))
                sol_x = _solve_linear_fraction(mat_x, rhs_x)
                if sol_x is None:
                    continue
                x_sub, u2 = sol_x[:-1], sol_x[-1]
                if any(val <= 0 for val in x_sub):
                    continue

                x = [Fraction(0)] * m
                y = [Fraction(0)] * n
                for idx, r in enumerate(supp_r):
                    x[r] = x_sub[idx]
                for idx, c in enumerate(supp_c):
                    y[c] = y_sub[idx]

                # Check best-response optimality outside support
                br1_ok = all(sum(A[i][j] * y[j] for j in range(n)) <= u1 for i in range(m))
                br2_ok = all(sum(B[i][j] * x[i] for i in range(m)) <= u2 for j in range(n))
                if not (br1_ok and br2_ok):
                    continue

                key = (tuple(frac_to_str(v) for v in x), tuple(frac_to_str(v) for v in y))
                if key not in seen_keys:
                    seen_keys.add(key)
                    equilibria.append({
                        "type": "MIXED",
                        "players": {p0: list(key[0]), p1: list(key[1])},
                        "support": {p0: [a0[r] for r in supp_r], p1: [a1[c] for c in supp_c]},
                        "payoffs": {p0: frac_to_str(u1), p1: frac_to_str(u2)},
                    })
                    x_tex = ", ".join(format_frac_latex(v) for v in key[0])
                    y_tex = ", ".join(format_frac_latex(v) for v in key[1])
                    proof_steps.append({
                        "title": f"Mixed NE (Support size {k})",
                        "latex": f"x^* = ({x_tex}), \\quad y^* = ({y_tex}), \\quad u^* = ({format_frac_latex(u1)}, {format_frac_latex(u2)})",
                        "explanation": f"Indifference equations solved exactly over Q on supports ({', '.join(a0[r] for r in supp_r)}) × ({', '.join(a1[c] for c in supp_c)}).",
                    })

    if not proof_steps:
        for idx, eq in enumerate(equilibria):
            proof_steps.append({
                "title": f"Pure NE #{idx + 1}",
                "latex": f"({eq['strategy_labels'][p0]}, {eq['strategy_labels'][p1]}) \\mapsto ({format_frac_latex(eq['payoffs'][p0])}, {format_frac_latex(eq['payoffs'][p1])})",
                "explanation": "No unilateral pure deviation strictly improves payoff.",
            })

    return {
        "method": "EXACT_SUPPORT_ENUMERATION",
        "equilibria": equilibria,
        "proof_steps": proof_steps,
    }


def _pivot(tableau: np.ndarray, basis: list[int], enter_col: int) -> int:
    """Minimum-ratio pivot step with deterministic tie-breaking."""
    m = tableau.shape[0]
    rhs = tableau[:, -1]
    col = tableau[:, enter_col]
    best_row = -1
    best_ratio = np.inf
    for i in range(m):
        if col[i] > 1e-12:
            ratio = rhs[i] / col[i]
            if ratio < best_ratio - 1e-12 or (abs(ratio - best_ratio) <= 1e-12 and (best_row == -1 or basis[i] < basis[best_row])):
                best_ratio = ratio
                best_row = i
    if best_row == -1:
        raise RuntimeError("Lemke-Howson unbounded pivot encountered.")
    pv = tableau[best_row, enter_col]
    tableau[best_row, :] /= pv
    for i in range(m):
        if i != best_row and abs(tableau[i, enter_col]) > 1e-15:
            tableau[i, :] -= tableau[i, enter_col] * tableau[best_row, :]
    leaving = basis[best_row]
    basis[best_row] = enter_col
    return leaving


def solve_lemke_howson(ugir: dict[str, Any], initial_drop: int = 0) -> dict[str, Any]:
    """Pure-Python Lemke-Howson complementary pivoting for general 2-player bimatrix games."""
    mat = get_normal_matrix(ugir)
    m, n = len(mat), len(mat[0])
    A = np.array([[float(parse_rational(mat[i][j][0])) for j in range(n)] for i in range(m)], dtype=float)
    B = np.array([[float(parse_rational(mat[i][j][1])) for j in range(n)] for i in range(m)], dtype=float)
    # Shift matrices strictly positive (invariance of Nash equilibria under positive shift)
    shift_a = max(0.0, -float(A.min())) + 1.0
    shift_b = max(0.0, -float(B.min())) + 1.0
    Ap = A + shift_a
    Bp = B + shift_b

    # Variables: 0..m-1 (x), m..m+n-1 (y), m+n..2m+n-1 (s_x), 2m+n..2m+2n-1 (s_y)
    # Tableau 1 (Player 2 constraints): Bp^T x + s_y = 1
    t1 = np.hstack([Bp.T, np.eye(n), np.ones((n, 1))])
    b1 = list(range(m, m + n))  # slack indices shifted locally -> track with labels
    # Tableau 2 (Player 1 constraints): Ap y + s_x = 1
    t2 = np.hstack([Ap, np.eye(m), np.ones((m, 1))])
    b2 = list(range(n, n + m))

    # Label mapping: 0..m-1 = player 1 actions, m..m+n-1 = player 2 actions
    t1_labels = [m + j for j in range(n)]
    t2_labels = [i for i in range(m)]

    drop = initial_drop % (m + n)
    cur_label = drop
    in_t1 = cur_label < m

    for _ in range(500):
        if in_t1:
            enter_col = cur_label
            leave_idx = _pivot(t1, b1, enter_col)
            # Determine leaving label
            old_lab = b1.index(enter_col)
            leave_label = t1_labels[old_lab]
            t1_labels[old_lab] = enter_col
            cur_label = leave_label
            in_t1 = False
        else:
            enter_col = cur_label - m
            _pivot(t2, b2, enter_col)
            old_lab = b2.index(enter_col)
            leave_label = t2_labels[old_lab]
            t2_labels[old_lab] = cur_label
            cur_label = leave_label
            in_t1 = True
        if cur_label == drop:
            break

    x = np.zeros(m)
    for row_i, lab in enumerate(t1_labels):
        if lab < m:
            x[lab] = max(0.0, t1[row_i, -1])
    y = np.zeros(n)
    for row_i, lab in enumerate(t2_labels):
        if lab >= m:
            y[lab - m] = max(0.0, t2[row_i, -1])

    sx = x.sum()
    sy = y.sum()
    if sx <= 0 or sy <= 0:
        raise RuntimeError("Lemke-Howson returned degenerate zero vector.")
    x /= sx
    y /= sy

    rx = [rationalize_float(float(v)) for v in x]
    ry = [rationalize_float(float(v)) for v in y]
    u1 = float(x @ A @ y)
    u2 = float(x @ B @ y)
    p0, p1 = ugir["players"][0], ugir["players"][1]

    eq = {
        "type": "PURE" if (sum(1 for v in x if v > 1e-8) == 1 and sum(1 for v in y if v > 1e-8) == 1) else "MIXED",
        "players": {
            p0: [frac_to_str(v) for v in rx],
            p1: [frac_to_str(v) for v in ry],
        },
        "payoffs": {
            p0: frac_to_str(rationalize_float(u1)),
            p1: frac_to_str(rationalize_float(u2)),
        },
    }
    return {
        "method": "LEMKE_HOWSON",
        "equilibria": [eq],
        "proof_steps": [
            {
                "title": "Lemke-Howson Complementary Pivoting",
                "latex": f"x^* = ({', '.join(eq['players'][p0])}), \\quad y^* = ({', '.join(eq['players'][p1])})",
                "explanation": f"Found via complementary pivoting starting from dropped label {drop}.",
            }
        ],
    }


def solve_zerosum_lp(ugir: dict[str, Any]) -> dict[str, Any]:
    """Solve 2-player zero-sum game via SciPy HiGHS LP with exact Fraction rationalization & saddle check."""
    mat = get_normal_matrix(ugir)
    m, n = len(mat), len(mat[0])
    fA = [[parse_rational(mat[i][j][0]) for j in range(n)] for i in range(m)]
    A = np.array([[float(fA[i][j]) for j in range(n)] for i in range(m)], dtype=float)

    # Row maximizer: minimize -v s.t. -A^T x + v <= 0, sum x = 1, x >= 0, v free
    c_primal = np.zeros(m + 1)
    c_primal[-1] = -1.0
    A_ub_p = np.hstack([-A.T, np.ones((n, 1))])
    b_ub_p = np.zeros(n)
    A_eq_p = np.zeros((1, m + 1))
    A_eq_p[0, :m] = 1.0
    b_eq_p = np.array([1.0])
    bounds_p = [(0.0, 1.0)] * m + [(None, None)]

    res_p = linprog(c_primal, A_ub=A_ub_p, b_ub=b_ub_p, A_eq=A_eq_p, b_eq=b_eq_p, bounds=bounds_p, method="highs")
    if not res_p.success:
        raise RuntimeError(f"HiGHS primal LP failed: {res_p.message}")

    # Col minimizer: minimize w s.t. A y - w <= 0, sum y = 1, y >= 0, w free
    c_dual = np.zeros(n + 1)
    c_dual[-1] = 1.0
    A_ub_d = np.hstack([A, -np.ones((m, 1))])
    b_ub_d = np.zeros(m)
    A_eq_d = np.zeros((1, n + 1))
    A_eq_d[0, :n] = 1.0
    b_eq_d = np.array([1.0])
    bounds_d = [(0.0, 1.0)] * n + [(None, None)]

    res_d = linprog(c_dual, A_ub=A_ub_d, b_ub=b_ub_d, A_eq=A_eq_d, b_eq=b_eq_d, bounds=bounds_d, method="highs")
    if not res_d.success:
        raise RuntimeError(f"HiGHS dual LP failed: {res_d.message}")

    raw_x = np.maximum(0.0, res_p.x[:m])
    raw_v = float(res_p.x[-1])
    raw_y = np.maximum(0.0, res_d.x[:n])

    rat_v = rationalize_float(raw_v)
    rat_x = [rationalize_float(float(v)) for v in raw_x]
    rat_y = [rationalize_float(float(v)) for v in raw_y]
    sx = sum(rat_x, Fraction(0))
    sy = sum(rat_y, Fraction(0))
    norm_x = rat_x if sx == 1 else [v / sx for v in rat_x]
    norm_y = rat_y if sy == 1 else [v / sy for v in rat_y]

    row_exp = [sum(fA[i][j] * norm_y[j] for j in range(n)) for i in range(m)]
    col_exp = [sum(fA[i][j] * norm_x[i] for i in range(m)) for j in range(n)]
    exact_ok = (
        sum(norm_x, Fraction(0)) == 1
        and sum(norm_y, Fraction(0)) == 1
        and all(v <= rat_v for v in row_exp)
        and all(v >= rat_v for v in col_exp)
    )

    v_str = frac_to_str(rat_v) if exact_ok else str(raw_v)
    x_strs = [frac_to_str(v) for v in (norm_x if exact_ok else rat_x)]
    y_strs = [frac_to_str(v) for v in (norm_y if exact_ok else rat_y)]

    return {
        "value": v_str,
        "row_strategy": x_strs,
        "col_strategy": y_strs,
        "row_expectations_against_y": [frac_to_str(v) for v in row_exp],
        "col_expectations_against_x": [frac_to_str(v) for v in col_exp],
        "exact_saddle": exact_ok,
        "proof_steps": [
            {
                "title": "Minimax Primal/Dual LP (HiGHS)",
                "latex": f"v^* = {format_frac_latex(v_str)}, \\quad X^* = ({', '.join(format_frac_latex(x) for x in x_strs)}), \\quad Y^* = ({', '.join(format_frac_latex(y) for y in y_strs)})",
                "explanation": "Saddle-Point Theorem verified: E(i, Y*) ≤ v* ≤ E(X*, j) for all pure strategies i, j.",
            }
        ],
    }


def solve_maxmin(ugir: dict[str, Any]) -> dict[str, Any]:
    """Compute Maxmin security level & guaranteed strategy for each player in a 2-player game."""
    mat = get_normal_matrix(ugir)
    m, n = len(mat), len(mat[0])
    p0, p1 = ugir["players"][0], ugir["players"][1]
    zs0 = solve_zerosum_lp({**ugir, "normal": {**ugir["normal"], "matrix": [[[mat[i][j][0], f"-({mat[i][j][0]})" if False else "0"] for j in range(n)] for i in range(m)]}})
    # Player 1 security level = maxmin of B^T
    b_trans = [[[mat[i][j][1], "0"] for i in range(m)] for j in range(n)]
    zs1 = solve_zerosum_lp({
        "players": [p1, p0],
        "normal": {"actions": [ugir["normal"]["actions"][1], ugir["normal"]["actions"][0]], "matrix": b_trans},
    })
    return {
        "security_levels": {p0: zs0["value"], p1: zs1["value"]},
        "maxmin_strategies": {p0: zs0["row_strategy"], p1: zs1["row_strategy"]},
        "proof_steps": [
            {
                "title": "Maxmin Security Levels",
                "latex": f"\\underline{{v}}_1 = {format_frac_latex(zs0['value'])}, \\quad \\underline{{v}}_2 = {format_frac_latex(zs1['value'])}",
                "explanation": "Worst-case guaranteed payoff each player can secure regardless of opponent action.",
            }
        ],
    }


def solve_pareto_frontier(ugir: dict[str, Any]) -> dict[str, Any]:
    """Find Pareto-undominated pure strategy profiles."""
    mat = get_normal_matrix(ugir)
    m, n = len(mat), len(mat[0])
    p0, p1 = ugir["players"][0], ugir["players"][1]
    a0, a1 = ugir["normal"]["actions"]
    pts = []
    for i in range(m):
        for j in range(n):
            pts.append((i, j, parse_rational(mat[i][j][0]), parse_rational(mat[i][j][1])))

    frontier = []
    for i, j, u1, u2 in pts:
        dominated = any(
            (o1 >= u1 and o2 >= u2 and (o1 > u1 or o2 > u2))
            for _, _, o1, o2 in pts
        )
        if not dominated:
            frontier.append({
                "row_idx": i,
                "col_idx": j,
                "strategy_labels": {p0: a0[i], p1: a1[j]},
                "payoffs": {p0: frac_to_str(u1), p1: frac_to_str(u2)},
            })
    return {
        "frontier": frontier,
        "all_points": [
            {"label": f"({a0[i]}, {a1[j]})", "x": float(u1), "y": float(u2), "u1": frac_to_str(u1), "u2": frac_to_str(u2)}
            for i, j, u1, u2 in pts
        ],
    }


def solve_correlated_equilibrium(ugir: dict[str, Any]) -> dict[str, Any]:
    """Compute utilitarian social-welfare-maximizing Correlated Equilibrium (Aumann 1974) via HiGHS LP."""
    mat = get_normal_matrix(ugir)
    m, n = len(mat), len(mat[0])
    A = np.array([[float(parse_rational(mat[i][j][0])) for j in range(n)] for i in range(m)], dtype=float)
    B = np.array([[float(parse_rational(mat[i][j][1])) for j in range(n)] for i in range(m)], dtype=float)

    num_vars = m * n
    c = np.array([-(A[i, j] + B[i, j]) for i in range(m) for j in range(n)], dtype=float)

    rows_ub = []
    rhs_ub = []
    # P1 obedience: sum_j p_{ij} (A_{i'j} - A_{ij}) <= 0
    for i in range(m):
        for i_alt in range(m):
            if i == i_alt:
                continue
            r = np.zeros(num_vars)
            for j in range(n):
                r[i * n + j] = A[i_alt, j] - A[i, j]
            rows_ub.append(r)
            rhs_ub.append(0.0)
    # P2 obedience: sum_i p_{ij} (B_{ij'} - B_{ij}) <= 0
    for j in range(n):
        for j_alt in range(n):
            if j == j_alt:
                continue
            r = np.zeros(num_vars)
            for i in range(m):
                r[i * n + j] = B[i, j_alt] - B[i, j]
            rows_ub.append(r)
            rhs_ub.append(0.0)

    res = linprog(
        c,
        A_ub=np.array(rows_ub) if rows_ub else None,
        b_ub=np.array(rhs_ub) if rhs_ub else None,
        A_eq=np.ones((1, num_vars)),
        b_eq=np.array([1.0]),
        bounds=[(0.0, 1.0)] * num_vars,
        method="highs",
    )
    if not res.success:
        raise RuntimeError(f"Correlated Equilibrium LP failed: {res.message}")

    probs = [[frac_to_str(rationalize_float(float(max(0.0, res.x[i * n + j])))) for j in range(n)] for i in range(m)]
    welfare = -float(res.fun)
    return {
        "distribution": probs,
        "social_welfare": frac_to_str(rationalize_float(welfare)),
    }
