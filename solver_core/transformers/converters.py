"""Exact-rational transformers between Extensive, Normal, and Bayesian Harsanyi forms."""

from __future__ import annotations

from collections import deque
from fractions import Fraction
from itertools import product
from typing import Any

from solver_core.ugir.models import frac_to_str, get_normal_matrix, parse_rational


def get_effective_info_sets(ugir: dict[str, Any]) -> tuple[list[dict[str, Any]], dict[str, str]]:
    """Collect explicit + implicit singleton info sets ordered by canonical BFS discovery."""
    ext = ugir["extensive"]
    node_map = {n["id"]: n for n in ext["nodes"]}
    info_sets = list(ext.get("info_sets") or [])
    node_to_iset: dict[str, str] = {}
    covered: set[str] = set()
    for iset in info_sets:
        for nid in iset["node_ids"]:
            covered.add(nid)
            node_to_iset[nid] = iset["id"]

    discovery: dict[str, int] = {}
    q: deque[str] = deque([ext["root_id"]])
    idx = 0
    while q:
        nid = q.popleft()
        if nid in discovery:
            continue
        discovery[nid] = idx
        idx += 1
        node = node_map[nid]
        if node.get("type") == "DECISION" and nid not in covered:
            iid = node.get("info_set_id") or f"I_{nid}"
            info_sets.append({
                "id": iid,
                "player_id": node["player_id"],
                "node_ids": [nid],
                "actions": [e["action"] for e in (node.get("edges") or [])],
            })
            node_to_iset[nid] = iid
            covered.add(nid)
        for e in node.get("edges") or []:
            q.append(e["to"])

    info_sets.sort(key=lambda s: min(discovery.get(nid, 999999) for nid in s["node_ids"]))
    return info_sets, node_to_iset


def eval_tree_payoffs(
    node_id: str,
    node_map: dict[str, dict[str, Any]],
    node_to_iset: dict[str, str],
    players: list[str],
    strategy_profile: dict[str, dict[str, str]],
) -> dict[str, Fraction]:
    """Evaluate exact expected payoffs under a pure strategy profile from node_id."""
    node = node_map[node_id]
    ntype = node["type"]
    if ntype == "TERMINAL":
        return {p: parse_rational(node["payoffs"][p]) for p in players}
    if ntype == "CHANCE":
        out = {p: Fraction(0) for p in players}
        for e in node.get("edges") or []:
            prob = parse_rational(e["probability"])
            child = eval_tree_payoffs(e["to"], node_map, node_to_iset, players, strategy_profile)
            for p in players:
                out[p] += prob * child[p]
        return out
    iset_id = node_to_iset[node_id]
    chosen = strategy_profile[node["player_id"]][iset_id]
    for e in node.get("edges") or []:
        if e["action"] == chosen:
            return eval_tree_payoffs(e["to"], node_map, node_to_iset, players, strategy_profile)
    raise ValueError(f"Action '{chosen}' not found at node '{node_id}'.")


def _cartesian_player_strategies(info_sets: list[dict[str, Any]]) -> list[tuple[str, dict[str, str]]]:
    if not info_sets:
        return [("-", {})]
    combos = list(product(*[s["actions"] for s in info_sets]))
    out: list[tuple[str, dict[str, str]]] = []
    for combo in combos:
        label = "".join(combo)
        mapping = {s["id"]: act for s, act in zip(info_sets, combo)}
        out.append((label, mapping))
    return out


def extensive_to_normal(ugir: dict[str, Any]) -> dict[str, Any]:
    """Convert extensive-form game to Normal Form with Gambit `ij` strategy labels."""
    ext = ugir["extensive"]
    players = ugir["players"]
    node_map = {n["id"]: n for n in ext["nodes"]}
    info_sets, node_to_iset = get_effective_info_sets(ugir)

    p_strats = []
    for p in players:
        p_sets = [s for s in info_sets if s["player_id"] == p]
        p_strats.append(_cartesian_player_strategies(p_sets))

    actions = [[lbl for lbl, _ in strats] for strats in p_strats]
    strategy_maps = [{lbl: mp for lbl, mp in strats} for strats in p_strats]

    if len(players) == 2:
        matrix: list[list[list[str]]] = []
        for _, mp0 in p_strats[0]:
            row: list[list[str]] = []
            for _, mp1 in p_strats[1]:
                pay = eval_tree_payoffs(
                    ext["root_id"],
                    node_map,
                    node_to_iset,
                    players,
                    {players[0]: mp0, players[1]: mp1},
                )
                row.append([frac_to_str(pay[players[0]]), frac_to_str(pay[players[1]])])
            matrix.append(row)
        return {
            "players": players,
            "actions": actions,
            "matrix": matrix,
            "strategy_maps": strategy_maps,
        }

    payoffs_flat: list[list[str]] = []
    for profile in product(*p_strats):
        prof_map = {p: mp for p, (_, mp) in zip(players, profile)}
        pay = eval_tree_payoffs(ext["root_id"], node_map, node_to_iset, players, prof_map)
        payoffs_flat.append([frac_to_str(pay[p]) for p in players])

    return {
        "players": players,
        "actions": actions,
        "payoffs_flat": payoffs_flat,
        "strategy_maps": strategy_maps,
    }


def normal_to_extensive(ugir: dict[str, Any]) -> dict[str, Any]:
    """Convert a 2-player Normal Form game to a sequential-representation Kuhn tree with an information set."""
    players = ugir["players"]
    if len(players) != 2:
        raise ValueError("normal_to_extensive supports 2-player games.")
    mat = get_normal_matrix(ugir)
    a0, a1 = ugir["normal"]["actions"]

    nodes: list[dict[str, Any]] = []
    root_edges = []
    p2_node_ids = []
    for i, act0 in enumerate(a0):
        nid = f"n1_{i}"
        p2_node_ids.append(nid)
        root_edges.append({"action": act0, "to": nid})
        c_edges = []
        for j, act1 in enumerate(a1):
            tid = f"t_{i}_{j}"
            c_edges.append({"action": act1, "to": tid})
            nodes.append({
                "id": tid,
                "type": "TERMINAL",
                "label": f"({act0},{act1})",
                "position": {"x": 80 + (i * len(a1) + j) * 140, "y": 320},
                "payoffs": {players[0]: mat[i][j][0], players[1]: mat[i][j][1]},
            })
        nodes.append({
            "id": nid,
            "type": "DECISION",
            "player_id": players[1],
            "info_set_id": "I_P2",
            "label": f"{players[1]} (unobs. {act0})",
            "position": {"x": 160 + i * 260, "y": 170},
            "edges": c_edges,
        })

    nodes.insert(0, {
        "id": "n0",
        "type": "DECISION",
        "player_id": players[0],
        "info_set_id": "I_P1",
        "label": players[0],
        "position": {"x": 290, "y": 40},
        "edges": root_edges,
    })

    return {
        "ugir_version": "2.0",
        "title": f"{ugir.get('title', 'Game')} (Extensive)",
        "paradigm": "EXTENSIVE",
        "players": players,
        "extensive": {
            "root_id": "n0",
            "nodes": nodes,
            "info_sets": [
                {"id": "I_P1", "player_id": players[0], "node_ids": ["n0"], "actions": list(a0)},
                {"id": "I_P2", "player_id": players[1], "node_ids": p2_node_ids, "actions": list(a1)},
            ],
        },
    }


def bayesian_to_harsanyi(ugir: dict[str, Any]) -> dict[str, Any]:
    """Transform a finite 2-player Bayesian game into its Harsanyi Ex-Ante Normal Form.

    Each player's ex-ante pure strategy maps every possible type of that player
    to an action. Expected payoffs are exact Fraction averages over priors.
    """
    bayes = ugir.get("bayesian") or {}
    tprofs = bayes.get("type_profiles")
    if not tprofs:
        raise ValueError("Missing bayesian.type_profiles for Harsanyi transformation.")

    players = ugir["players"]
    if len(players) != 2:
        raise ValueError("bayesian_to_harsanyi currently supports 2-player finite games.")
    p0, p1 = players[0], players[1]

    # Collect type -> available actions map for each player
    p0_types: dict[str, list[str]] = {}
    p1_types: dict[str, list[str]] = {}
    for tp in tprofs:
        t0 = tp["type_ids"][p0]
        t1 = tp["type_ids"][p1]
        p0_types.setdefault(t0, list(tp["actions"][p0]))
        p1_types.setdefault(t1, list(tp["actions"][p1]))

    t0_list = sorted(p0_types.keys())
    t1_list = sorted(p1_types.keys())

    s0_list = [
        (",".join(f"{t}:{a}" for t, a in zip(t0_list, combo)), dict(zip(t0_list, combo)))
        for combo in product(*[p0_types[t] for t in t0_list])
    ]
    s1_list = [
        (",".join(f"{t}:{a}" for t, a in zip(t1_list, combo)), dict(zip(t1_list, combo)))
        for combo in product(*[p1_types[t] for t in t1_list])
    ]

    matrix: list[list[list[str]]] = []
    for _, s0_map in s0_list:
        row: list[list[str]] = []
        for _, s1_map in s1_list:
            eu0 = Fraction(0)
            eu1 = Fraction(0)
            for tp in tprofs:
                pr = parse_rational(tp["prior"])
                t0 = tp["type_ids"][p0]
                t1 = tp["type_ids"][p1]
                r_idx = tp["actions"][p0].index(s0_map[t0])
                c_idx = tp["actions"][p1].index(s1_map[t1])
                cell = tp["matrix"][r_idx][c_idx]
                eu0 += pr * parse_rational(cell[0])
                eu1 += pr * parse_rational(cell[1])
            row.append([frac_to_str(eu0), frac_to_str(eu1)])
        matrix.append(row)

    return {
        "ugir_version": "2.0",
        "title": f"{ugir.get('title', 'Bayesian Game')} (Harsanyi Normal Form)",
        "paradigm": "NORMAL",
        "players": players,
        "normal": {
            "actions": [[lbl for lbl, _ in s0_list], [lbl for lbl, _ in s1_list]],
            "matrix": matrix,
            "is_zero_sum": False,
        },
        "metadata": {"source": "harsanyi_ex_ante", "type_orders": {p0: t0_list, p1: t1_list}},
    }
