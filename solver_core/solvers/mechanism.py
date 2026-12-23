"""Mechanism design solvers: Principal-Agent IC/IR optimizer and VCG Clarke-pivot payments."""

from __future__ import annotations

from fractions import Fraction
from typing import Any

from scipy.optimize import minimize

from solver_core.ugir.models import format_frac_latex, frac_to_str, parse_rational, rationalize_float


def solve_vcg(ugir: dict[str, Any]) -> dict[str, Any]:
    """Exact rational Vickrey–Clarke–Groves (VCG) mechanism with Clarke pivot rule."""
    vcg = (ugir.get("mechanism") or {}).get("vcg")
    if not vcg:
        raise ValueError("Missing mechanism.vcg specification.")

    agents = vcg["agents"]
    outcomes = vcg["outcomes"]
    vals = {
        ag: {oc: parse_rational(vcg["valuations"][ag][oc]) for oc in outcomes}
        for ag in agents
    }

    # Welfare-maximizing outcome x*
    best_outcome = max(outcomes, key=lambda oc: sum((vals[ag][oc] for ag in agents), Fraction(0)))
    total_welfare = sum((vals[ag][best_outcome] for ag in agents), Fraction(0))

    payments: dict[str, str] = {}
    utilities: dict[str, str] = {}
    for ag in agents:
        others = [a for a in agents if a != ag]
        best_without = max(outcomes, key=lambda oc: sum((vals[o][oc] for o in others), Fraction(0)))
        w_without = sum((vals[o][best_without] for o in others), Fraction(0))
        others_at_star = sum((vals[o][best_outcome] for o in others), Fraction(0))
        tax = w_without - others_at_star
        payments[ag] = frac_to_str(tax)
        utilities[ag] = frac_to_str(vals[ag][best_outcome] - tax)

    return {
        "chosen_outcome": best_outcome,
        "total_welfare": frac_to_str(total_welfare),
        "payments": payments,
        "utilities": utilities,
        "proof_steps": [
            {
                "title": "VCG Allocation & Clarke Pivot Taxes",
                "latex": f"x^* = \\text{{{best_outcome}}}, \\quad W(x^*) = {format_frac_latex(total_welfare)}",
                "explanation": "Truthful reporting is a weakly dominant strategy; every agent pays their externality on others.",
            }
        ],
    }


def solve_principal_agent(ugir: dict[str, Any]) -> dict[str, Any]:
    """Solve adverse-selection Principal-Agent contract menu (q_k, t_k) subject to IC and IR constraints.

    Agent type k has utility U_k(q, t) = t - cost_coeff_k * (q^2 / 2).
    Principal profit is sum_k p_k * (value_coeff_k * q_k - t_k).
    """
    pa = (ugir.get("mechanism") or {}).get("principal_agent")
    if not pa:
        raise ValueError("Missing mechanism.principal_agent specification.")
    types = pa["types"]
    k = len(types)
    probs = [float(parse_rational(t["prob"])) for t in types]
    costs = [float(parse_rational(t["cost_coeff"])) for t in types]
    values = [float(parse_rational(t["value_coeff"])) for t in types]
    outside = [float(parse_rational(t.get("outside_option", "0"))) for t in types]
    q_max = float(parse_rational(pa.get("max_quantity", "10")))

    # Variables: [q_0..q_{k-1}, t_0..t_{k-1}]
    def neg_profit(x: list[float]) -> float:
        qs = x[:k]
        ts = x[k:]
        return -sum(probs[i] * (values[i] * qs[i] - ts[i]) for i in range(k))

    constraints = []
    # IR constraints: t_i - 0.5 * cost_i * q_i^2 >= outside_i
    for i in range(k):
        constraints.append({
            "type": "ineq",
            "fun": lambda x, i=i: x[k + i] - 0.5 * costs[i] * x[i] ** 2 - outside[i],
        })
    # IC constraints: U_i(q_i, t_i) >= U_i(q_j, t_j)
    for i in range(k):
        for j in range(k):
            if i == j:
                continue
            constraints.append({
                "type": "ineq",
                "fun": lambda x, i=i, j=j: (x[k + i] - 0.5 * costs[i] * x[i] ** 2)
                - (x[k + j] - 0.5 * costs[i] * x[j] ** 2),
            })

    x0 = [min(q_max, values[i] / max(costs[i], 1e-6)) for i in range(k)]
    t0 = [outside[i] + 0.5 * costs[i] * x0[i] ** 2 for i in range(k)]
    bounds = [(0.0, q_max)] * k + [(None, None)] * k

    res = minimize(
        neg_profit,
        x0 + t0,
        bounds=bounds,
        constraints=constraints,
        method="SLSQP",
        options={"ftol": 1e-12, "maxiter": 500},
    )
    qs = [float(res.x[i]) for i in range(k)]
    ts = [float(res.x[k + i]) for i in range(k)]
    profit = -float(res.fun)

    menu = []
    for i, t in enumerate(types):
        u_i = ts[i] - 0.5 * costs[i] * qs[i] ** 2
        menu.append({
            "type_id": t["id"],
            "label": t["label"],
            "quantity": frac_to_str(rationalize_float(qs[i], 1_000_000, tol=1e-9)),
            "transfer": frac_to_str(rationalize_float(ts[i], 1_000_000, tol=1e-9)),
            "agent_utility": frac_to_str(rationalize_float(u_i, 1_000_000, tol=1e-9)),
            "outside_option": frac_to_str(parse_rational(t.get("outside_option", "0"))),
        })

    return {
        "menu": menu,
        "principal_expected_profit": frac_to_str(rationalize_float(profit, 1_000_000, tol=1e-9)),
        "solver_success": bool(res.success),
        "proof_steps": [
            {
                "title": "Optimal IC/IR Contract Menu",
                "latex": f"\\mathbb{{E}}[\\Pi] = {format_frac_latex(rationalize_float(profit, 1_000_000, tol=1e-9))}",
                "explanation": "Maximized principal expected profit subject to all Individual Rationality (IR) and Incentive Compatibility (IC) constraints.",
            }
        ],
    }
