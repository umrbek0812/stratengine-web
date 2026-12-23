"""Evolutionary ABM (vectorized NumPy), Replicator Dynamics ODE, ESS verifier, and Continuous games."""

from __future__ import annotations

from typing import Any, Callable

import numpy as np
from scipy.integrate import solve_ivp
import sympy as sp
from sympy.parsing.sympy_parser import parse_expr

from solver_core.ugir.models import get_normal_matrix, parse_rational


def run_vectorized_abm(
    payoff_matrix: np.ndarray,
    strategy_names: list[str],
    N: int = 200,
    G: int = 300,
    K: int = 5,
    mu: float = 0.01,
    rho: float = 0.2,
    topology: str = "RANDOM",
    seed: int = 42,
    tick_every: int = 10,
    on_tick: Callable[[int, dict[str, float]], None] | None = None,
) -> dict[str, Any]:
    """Vectorized NumPy Agent-Based Evolutionary Game simulation."""
    rng = np.random.default_rng(seed)
    n_s = len(strategy_names)
    A = np.asarray(payoff_matrix, dtype=float)
    shift = max(0.0, -float(A.min())) + 1.0  # ensure positive fitness for proportional selection
    A_pos = A + shift

    # Initialize population evenly across strategies
    agents = np.arange(N) % n_s
    rng.shuffle(agents)

    generations: list[int] = []
    history: dict[str, list[float]] = {name: [] for name in strategy_names}

    n_replace = max(1, int(round(rho * N)))

    for g in range(G + 1):
        counts = np.bincount(agents, minlength=n_s).astype(float)
        shares = counts / N
        generations.append(g)
        for i, name in enumerate(strategy_names):
            history[name].append(round(float(shares[i]), 5))
        if on_tick is not None and (g % tick_every == 0 or g == G):
            on_tick(g, {name: float(shares[i]) for i, name in enumerate(strategy_names)})
        if g == G:
            break

        # Accumulate fitness over K interaction rounds
        fitness = np.zeros(N, dtype=float)
        for _ in range(K):
            if topology == "SPATIAL":
                # 1D ring neighbor pairing (random left/right offset per round)
                offset = int(rng.integers(1, max(2, min(4, N // 2))))
                opp_idx = (np.arange(N) + offset) % N
                fitness += A_pos[agents, agents[opp_idx]]
            else:
                perm = rng.permutation(N)
                p1 = perm[: N // 2]
                p2 = perm[N // 2 : 2 * (N // 2)]
                fitness[p1] += A_pos[agents[p1], agents[p2]]
                fitness[p2] += A_pos[agents[p2], agents[p1]]
        fitness /= max(1, K)

        # Pairwise imitation / death-replacement for n_replace agents
        dead_idx = rng.choice(N, size=n_replace, replace=False)
        models_idx = rng.choice(N, size=n_replace, replace=True)
        # Copy model strategy with Fermi / proportional imitation probability
        f_dead = fitness[dead_idx]
        f_mod = fitness[models_idx]
        prob_switch = np.clip(0.5 + 0.5 * (f_mod - f_dead) / (np.maximum(f_mod, f_dead) + 1e-9), 0.0, 1.0)
        # Stronger selection pressure via fitness-ratio exponent
        f_diff = f_mod - f_dead
        prob_switch = 1.0 / (1.0 + np.exp(-3.0 * np.clip(f_diff, -10.0, 10.0)))
        do_switch = rng.random(n_replace) < prob_switch
        agents[dead_idx[do_switch]] = agents[models_idx[do_switch]]

        # Mutation step
        if mu > 0:
            mut_mask = rng.random(N) < mu
            n_mut = int(mut_mask.sum())
            if n_mut > 0:
                agents[mut_mask] = rng.integers(0, n_s, size=n_mut)

    tail_start = max(0, int(len(generations) * 0.8))
    steady_state = {name: round(float(np.mean(history[name][tail_start:])), 5) for name in strategy_names}
    variance = {name: round(float(np.var(history[name][tail_start:])), 6) for name in strategy_names}
    final_shares = {name: history[name][-1] for name in strategy_names}

    # Check theoretical symmetric mixed NE for 2x2 games
    theoretical_share: dict[str, float] | None = None
    theo_err = 0.0
    if n_s == 2:
        denom = (A[0, 0] - A[0, 1] - A[1, 0] + A[1, 1])
        if abs(denom) > 1e-12:
            p_star = (A[1, 1] - A[0, 1]) / denom
            if 0.0 < p_star < 1.0:
                theoretical_share = {strategy_names[0]: float(p_star), strategy_names[1]: float(1.0 - p_star)}
                theo_err = abs(steady_state[strategy_names[0]] - float(p_star))

    return {
        "N": N,
        "G": G,
        "K": K,
        "mu": mu,
        "rho": rho,
        "topology": topology,
        "strategy_names": strategy_names,
        "generations": generations,
        "shares_history": history,
        "final_shares": final_shares,
        "steady_state_shares": steady_state,
        "tail_variance": variance,
        "theoretical_share": theoretical_share,
        "theoretical_error": round(theo_err, 5),
    }


def solve_replicator_ode(
    payoff_matrix: np.ndarray,
    strategy_names: list[str],
    x0: list[float] | None = None,
    t_end: float = 30.0,
) -> dict[str, Any]:
    """Integrate continuous-time Replicator Dynamics ODE: dx_i/dt = x_i ((Ax)_i - x^T A x)."""
    A = np.asarray(payoff_matrix, dtype=float)
    n_s = len(strategy_names)
    if x0 is None:
        # Skewed interior start so trajectory visually demonstrates convergence
        if n_s == 2:
            init = np.array([0.8, 0.2], dtype=float)
        else:
            init = np.ones(n_s, dtype=float) / n_s
    else:
        init = np.asarray(x0, dtype=float)
        init = init / np.sum(init)

    def rhs(_t: float, x: np.ndarray) -> np.ndarray:
        x_pos = np.maximum(0.0, x)
        s = x_pos.sum()
        if s > 0:
            x_pos = x_pos / s
        ax = A @ x_pos
        avg = float(x_pos @ ax)
        return x_pos * (ax - avg)

    t_eval = np.linspace(0.0, t_end, 150)
    sol = solve_ivp(rhs, (0.0, t_end), init, t_eval=t_eval, method="RK45", rtol=1e-7, atol=1e-9)
    return {
        "strategy_names": strategy_names,
        "t": [round(float(t), 4) for t in sol.t],
        "trajectories": {
            name: [round(float(max(0.0, min(1.0, sol.y[i, k]))), 6) for k in range(len(sol.t))]
            for i, name in enumerate(strategy_names)
        },
        "final_state": {name: round(float(sol.y[i, -1]), 6) for i, name in enumerate(strategy_names)},
    }


def check_ess(
    payoff_matrix: np.ndarray,
    candidate_x: list[float],
    strategy_names: list[str],
    tol: float = 1e-6,
) -> dict[str, Any]:
    """Verify Maynard Smith Evolutionary Stable Strategy (ESS) conditions.

    1. Nash condition:     u(x*, x*) >= u(y, x*) for all pure y
    2. Stability condition: if u(y, x*) == u(x*, x*) and y != x*, then u(x*, y) > u(y, y)
    """
    A = np.asarray(payoff_matrix, dtype=float)
    x = np.asarray(candidate_x, dtype=float)
    x = x / np.sum(x)
    n_s = len(strategy_names)

    u_xx = float(x @ A @ x)
    is_nash = True
    is_ess = True
    details: list[str] = []

    # Check pure vertices
    for i in range(n_s):
        y = np.zeros(n_s)
        y[i] = 1.0
        u_yx = float(y @ A @ x)
        if u_yx > u_xx + tol:
            is_nash = False
            is_ess = False
            details.append(f"Invadable by pure strategy '{strategy_names[i]}': u(y,x*)={u_yx:.4f} > u(x*,x*)={u_xx:.4f}.")
        elif abs(u_yx - u_xx) <= tol and np.linalg.norm(y - x) > tol:
            u_xy = float(x @ A @ y)
            u_yy = float(y @ A @ y)
            if u_xy <= u_yy + tol:
                is_ess = False
                details.append(f"Fails stability tie-break vs '{strategy_names[i]}': u(x*,y)={u_xy:.4f} <= u(y,y)={u_yy:.4f}.")

    # Also test random interior mutants on the simplex (important for mixed ESS)
    rng = np.random.default_rng(7)
    for _ in range(100):
        y = rng.dirichlet(np.ones(n_s))
        if np.linalg.norm(y - x) <= 1e-2:
            continue
        u_yx = float(y @ A @ x)
        if u_yx > u_xx + tol:
            is_nash = False
            is_ess = False
            break
        if abs(u_yx - u_xx) <= tol:
            u_xy = float(x @ A @ y)
            u_yy = float(y @ A @ y)
            if u_xy <= u_yy + 1e-12:
                is_ess = False
                details.append("Invadable by interior mutant mixture.")
                break

    return {
        "candidate": {name: round(float(x[i]), 6) for i, name in enumerate(strategy_names)},
        "is_nash": is_nash,
        "is_ess": is_ess,
        "verified": is_ess,
        "expected_payoff": round(u_xx, 6),
        "details": details or ["Satisfies Maynard Smith ESS equilibrium and mutant-invasion stability conditions."],
    }


def _extract_symmetric_payoff(ugir: dict[str, Any]) -> tuple[np.ndarray, list[str]]:
    mat = get_normal_matrix(ugir)
    m, n = len(mat), len(mat[0])
    A = np.array([[float(parse_rational(mat[i][j][0])) for j in range(n)] for i in range(m)], dtype=float)
    names = list(ugir["normal"]["actions"][0])
    return A, names


def run_abm_from_ugir(
    ugir: dict[str, Any],
    abm_params: dict[str, Any] | None = None,
    on_tick: Callable[[int, dict[str, float]], None] | None = None,
) -> dict[str, Any]:
    A, names = _extract_symmetric_payoff(ugir)
    defaults = (ugir.get("continuous") or {}).get("abm_defaults") or {}
    p = {**defaults, **(abm_params or {})}
    return run_vectorized_abm(
        A,
        names,
        N=int(p.get("N", 200)),
        G=int(p.get("G", 300)),
        K=int(p.get("K", 5)),
        mu=float(parse_rational(p.get("mu", "1/100"))),
        rho=float(parse_rational(p.get("rho", "1/5"))),
        topology=str(p.get("topology", "RANDOM")),
        seed=int(p.get("seed", 42)),
        tick_every=int(p.get("tick_every", max(1, int(p.get("G", 300)) // 30))),
        on_tick=on_tick,
    )


def solve_replicator_from_ugir(ugir: dict[str, Any]) -> dict[str, Any]:
    A, names = _extract_symmetric_payoff(ugir)
    return solve_replicator_ode(A, names)


def check_ess_from_ugir(ugir: dict[str, Any]) -> dict[str, Any]:
    A, names = _extract_symmetric_payoff(ugir)
    # Candidate: exact symmetric mixed NE for 2x2 if it exists, otherwise test pure strategies
    if len(names) == 2:
        denom = A[0, 0] - A[0, 1] - A[1, 0] + A[1, 1]
        if abs(denom) > 1e-12:
            p = (A[1, 1] - A[0, 1]) / denom
            if 0.0 < p < 1.0:
                return check_ess(A, [float(p), float(1.0 - p)], names)
    for i in range(len(names)):
        cand = [1.0 if j == i else 0.0 for j in range(len(names))]
        res = check_ess(A, cand, names)
        if res["is_ess"]:
            return res
    return check_ess(A, [1.0 / len(names)] * len(names), names)


def solve_continuous_from_ugir(ugir: dict[str, Any]) -> dict[str, Any]:
    """Safe SymPy adaptive discretization of continuous game kernel M(x,y) on [a,b] x [c,d]."""
    cont = ugir.get("continuous") or {}
    expr1_s = cont.get("payoff_expr_p1", "-(x - y)**2")
    expr2_s = cont.get("payoff_expr_p2", "(x - y)**2")
    dx = cont.get("domain_x") or ["0", "1"]
    dy = cont.get("domain_y") or ["0", "1"]
    grid_n = int(cont.get("grid_n", 25))

    x, y = sp.symbols("x y", real=True)
    safe_locals = {"x": x, "y": y, "sin": sp.sin, "cos": sp.cos, "exp": sp.exp, "log": sp.log, "sqrt": sp.sqrt, "Abs": sp.Abs}
    e1 = parse_expr(expr1_s, local_dict=safe_locals, evaluate=True)
    e2 = parse_expr(expr2_s, local_dict=safe_locals, evaluate=True)
    f1 = sp.lambdify((x, y), e1, modules="numpy")
    f2 = sp.lambdify((x, y), e2, modules="numpy")

    xs = np.linspace(float(parse_rational(dx[0])), float(parse_rational(dx[1])), grid_n)
    ys = np.linspace(float(parse_rational(dy[0])), float(parse_rational(dy[1])), grid_n)
    X, Y = np.meshgrid(xs, ys, indexing="ij")
    M1 = np.asarray(f1(X, Y), dtype=float)
    M2 = np.asarray(f2(X, Y), dtype=float)

    # Approximate saddle / pure best-response intersection on grid
    row_mins = M1.min(axis=1)
    maximin_i = int(np.argmax(row_mins))
    col_maxs = M1.max(axis=0)
    minimax_j = int(np.argmin(col_maxs))
    gap = float(col_maxs[minimax_j] - row_mins[maximin_i])

    return {
        "grid_n": grid_n,
        "xs": [round(float(v), 4) for v in xs],
        "ys": [round(float(v), 4) for v in ys],
        "surface_p1": np.round(M1, 4).tolist(),
        "surface_p2": np.round(M2, 4).tolist(),
        "maximin_x": round(float(xs[maximin_i]), 4),
        "minimax_y": round(float(ys[minimax_j]), 4),
        "lower_value": round(float(row_mins[maximin_i]), 4),
        "upper_value": round(float(col_maxs[minimax_j]), 4),
        "saddle_gap": round(gap, 4),
        "has_pure_saddle": gap <= 1e-2,
    }
