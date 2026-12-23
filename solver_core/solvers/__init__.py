"""Pure-Python game theory solvers package."""

from .normal import (
    solve_iesds,
    solve_pure_ne,
    solve_support_enumeration,
    solve_lemke_howson,
    solve_zerosum_lp,
    solve_maxmin,
    solve_pareto_frontier,
    solve_correlated_equilibrium,
)
from .extensive import solve_extensive_spe, find_subgame_roots
from .repeated import solve_folk_delta, solve_cournot_repeated, solve_markov_value_iteration
from .bayesian import solve_static_bne, solve_first_price_auction, solve_double_auction, solve_signaling_pbe
from .cooperative import (
    solve_tu_core,
    solve_shapley,
    solve_nucleolus,
    solve_nash_bargaining,
    solve_ttc,
)
from .mechanism import solve_principal_agent, solve_vcg

__all__ = [
    "solve_iesds",
    "solve_pure_ne",
    "solve_support_enumeration",
    "solve_lemke_howson",
    "solve_zerosum_lp",
    "solve_maxmin",
    "solve_pareto_frontier",
    "solve_correlated_equilibrium",
    "solve_extensive_spe",
    "find_subgame_roots",
    "solve_folk_delta",
    "solve_cournot_repeated",
    "solve_markov_value_iteration",
    "solve_static_bne",
    "solve_first_price_auction",
    "solve_double_auction",
    "solve_signaling_pbe",
    "solve_tu_core",
    "solve_shapley",
    "solve_nucleolus",
    "solve_nash_bargaining",
    "solve_ttc",
    "solve_principal_agent",
    "solve_vcg",
]
