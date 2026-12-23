"""Extensive-form Backward Induction & Subgame Perfect Equilibrium (SPE) solver."""

from __future__ import annotations

from typing import Any

from solver_core.solvers.normal import solve_pure_ne
from solver_core.transformers.converters import (
    eval_tree_payoffs,
    extensive_to_normal,
    get_effective_info_sets,
)
from solver_core.ugir.models import frac_to_str


def find_subgame_roots(ugir: dict[str, Any]) -> list[str]:
    """Identify all proper subgame roots in an extensive-form game tree."""
    ext = ugir["extensive"]
    node_map = {n["id"]: n for n in ext["nodes"]}
    info_sets, _ = get_effective_info_sets(ugir)

    subtree: dict[str, set[str]] = {}

    def build(nid: str) -> set[str]:
        s = {nid}
        for e in node_map[nid].get("edges") or []:
            s |= build(e["to"])
        subtree[nid] = s
        return s

    build(ext["root_id"])

    roots: list[str] = []
    for node in ext["nodes"]:
        if node["type"] == "TERMINAL":
            continue
        nid = node["id"]
        sub = subtree[nid]
        is_singleton = node["type"] == "CHANCE" or not any(
            nid in iset["node_ids"] and len(iset["node_ids"]) > 1 for iset in info_sets
        )
        if not is_singleton:
            continue
        splits_iset = False
        for iset in info_sets:
            inside = sum(1 for member in iset["node_ids"] if member in sub)
            if 0 < inside < len(iset["node_ids"]):
                splits_iset = True
                break
        if not splits_iset:
            roots.append(nid)
    return roots


def solve_extensive_spe(ugir: dict[str, Any]) -> dict[str, Any]:
    """Isolate Subgame Perfect Equilibria and flag non-SPE Nash equilibria as incredible threats."""
    ext = ugir["extensive"]
    players = ugir["players"]
    node_map = {n["id"]: n for n in ext["nodes"]}
    info_sets, node_to_iset = get_effective_info_sets(ugir)
    nf = extensive_to_normal(ugir)

    nf_ugir = {
        "ugir_version": "2.0",
        "title": ugir.get("title", ""),
        "paradigm": "NORMAL",
        "players": players,
        "normal": {"actions": nf["actions"], "matrix": nf["matrix"]},
    }
    nf_ne = solve_pure_ne(nf_ugir)["equilibria"]
    subgame_roots = find_subgame_roots(ugir)

    p0, p1 = players[0], players[1]
    spe_profiles: list[dict[str, Any]] = []
    incredible_threats: list[dict[str, Any]] = []
    annotated_ne: list[dict[str, Any]] = []

    for ne in nf_ne:
        lbl0 = ne["strategy_labels"][p0]
        lbl1 = ne["strategy_labels"][p1]
        full_prof = {
            p0: nf["strategy_maps"][0][lbl0],
            p1: nf["strategy_maps"][1][lbl1],
        }
        failing_subgame = None
        threat_reason = None

        for root in subgame_roots:
            rnode = node_map[root]
            if rnode["type"] != "DECISION":
                continue
            owner = rnode["player_id"]
            owner_idx = players.index(owner)
            owner_iset = node_to_iset[root]
            cur_pay = eval_tree_payoffs(root, node_map, node_to_iset, players, full_prof)
            for alt_lbl in nf["actions"][owner_idx]:
                alt_map = nf["strategy_maps"][owner_idx][alt_lbl]
                test_prof = dict(full_prof)
                test_prof[owner] = alt_map
                alt_pay = eval_tree_payoffs(root, node_map, node_to_iset, players, test_prof)
                if alt_pay[owner] > cur_pay[owner]:
                    failing_subgame = root
                    threat_reason = (
                        f"Subgame '{root}': {owner} plays '{full_prof[owner][owner_iset]}' "
                        f"(payoff {frac_to_str(cur_pay[owner])}) instead of '{alt_map[owner_iset]}' "
                        f"(payoff {frac_to_str(alt_pay[owner])}) — incredible threat."
                    )
                    break
            if failing_subgame:
                break

        entry = dict(ne)
        if failing_subgame is None:
            entry["is_spe"] = True
            entry["incredible_threat"] = False
            spe_profiles.append(entry)
        else:
            entry["is_spe"] = False
            entry["incredible_threat"] = True
            entry["failing_subgame"] = failing_subgame
            entry["threat_reason"] = threat_reason
            incredible_threats.append(entry)
        annotated_ne.append(entry)

    # Trace equilibrium path & bottom-up backward induction log
    spe_path_edges: list[dict[str, str]] = []
    backward_trace: list[dict[str, Any]] = []
    if spe_profiles:
        first = spe_profiles[0]
        full_prof = {
            p0: nf["strategy_maps"][0][first["strategy_labels"][p0]],
            p1: nf["strategy_maps"][1][first["strategy_labels"][p1]],
        }
        cur = ext["root_id"]
        while node_map[cur]["type"] != "TERMINAL":
            node = node_map[cur]
            if node["type"] != "DECISION":
                break
            act = full_prof[node["player_id"]][node_to_iset[cur]]
            edge = next(e for e in node["edges"] if e["action"] == act)
            spe_path_edges.append({"from": cur, "to": edge["to"], "action": act})
            cur = edge["to"]

        visited: set[str] = set()

        def post_order(nid: str) -> None:
            if nid in visited:
                return
            visited.add(nid)
            node = node_map[nid]
            for e in node.get("edges") or []:
                post_order(e["to"])
            if node["type"] == "DECISION":
                act = full_prof[node["player_id"]][node_to_iset[nid]]
                pv = eval_tree_payoffs(nid, node_map, node_to_iset, players, full_prof)
                backward_trace.append({
                    "node_id": nid,
                    "player_id": node["player_id"],
                    "chosen_action": act,
                    "payoffs": {p: frac_to_str(pv[p]) for p in players},
                })

        post_order(ext["root_id"])

    proof_steps = [
        {
            "title": "Normal-Form Nash Equilibria",
            "latex": ",\\; ".join(f"\\{{{ne['strategy_labels'][p0]}, {ne['strategy_labels'][p1]}\\}}" for ne in annotated_ne),
            "explanation": f"Identified {len(annotated_ne)} pure Normal-Form NE across {len(subgame_roots)} proper subgames.",
        },
        {
            "title": "Unique Subgame Perfect Equilibrium Refinement",
            "latex": ",\\; ".join(f"\\{{{s['strategy_labels'][p0]}, {s['strategy_labels'][p1]}\\}}" for s in spe_profiles) or "\\emptyset",
            "explanation": f"Eliminated {len(incredible_threats)} non-credible threat equilibria by enforcing sequential rationality at every subgame.",
        },
    ]

    return {
        "subgame_roots": subgame_roots,
        "spe_profiles": spe_profiles,
        "normal_form_pure_ne": annotated_ne,
        "incredible_threats": incredible_threats,
        "spe_path_edges": spe_path_edges,
        "backward_trace": backward_trace,
        "normal_form": nf,
        "proof_steps": proof_steps,
    }
