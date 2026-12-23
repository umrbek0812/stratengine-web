"""Canonical UGIR v2.0 validator and deterministic SHA-256 hashing.

Mirrors web/src/lib/ugir.ts so TypeScript and Python produce identical
canonical hashes and validation error codes.
"""

from __future__ import annotations

from fractions import Fraction
import hashlib
import json
from typing import Any

from .models import frac_to_str, parse_rational

VALID_PARADIGMS = {
    "NORMAL",
    "EXTENSIVE",
    "BAYESIAN",
    "REPEATED",
    "STOCHASTIC",
    "COOPERATIVE",
    "MECHANISM",
    "CONTINUOUS",
}


def _strip_none(obj: Any) -> Any:
    if isinstance(obj, list):
        return [_strip_none(x) for x in obj]
    if isinstance(obj, dict):
        return {k: _strip_none(v) for k, v in sorted(obj.items()) if v is not None}
    return obj


def canonicalize_ugir(ugir: dict[str, Any]) -> str:
    """Produce canonical key-sorted JSON of mathematical game definition."""
    payload = {
        "ugir_version": ugir.get("ugir_version", "2.0"),
        "paradigm": ugir.get("paradigm"),
        "players": ugir.get("players"),
        "normal": ugir.get("normal"),
        "extensive": ugir.get("extensive"),
        "bayesian": ugir.get("bayesian"),
        "repeated": ugir.get("repeated"),
        "cooperative": ugir.get("cooperative"),
        "mechanism": ugir.get("mechanism"),
        "continuous": ugir.get("continuous"),
        "custom_script_py": ugir.get("custom_script_py") or None,
    }
    return json.dumps(_strip_none(payload), separators=(",", ":"), sort_keys=True, ensure_ascii=False)


def compute_canonical_sha256(ugir: dict[str, Any]) -> str:
    """Compute SHA-256 hex digest matching web/src/lib/ugir.ts."""
    return hashlib.sha256(canonicalize_ugir(ugir).encode("utf-8")).hexdigest()


def validate_ugir(ugir: dict[str, Any]) -> dict[str, Any]:
    """Validate UGIR v2.0 structure, exact rationals, acyclicity, Nature probs, and Perfect Recall."""
    errors: list[dict[str, str]] = []

    if not isinstance(ugir, dict):
        return {"valid": False, "errors": [{"field": "root", "code": "SCHEMA_INVALID", "message": "UGIR must be an object."}]}

    if ugir.get("ugir_version", "2.0") != "2.0":
        errors.append({"field": "ugir_version", "code": "VERSION_MISMATCH", "message": "ugir_version must be '2.0'."})

    paradigm = ugir.get("paradigm")
    if paradigm not in VALID_PARADIGMS:
        errors.append({"field": "paradigm", "code": "INVALID_PARADIGM", "message": f"Unknown paradigm {paradigm!r}."})

    players = ugir.get("players")
    if not isinstance(players, list) or len(players) == 0:
        errors.append({"field": "players", "code": "MISSING_PLAYERS", "message": "players must be a non-empty list."})
        return {"valid": False, "errors": errors}

    if len(set(players)) != len(players):
        errors.append({"field": "players", "code": "DUPLICATE_PLAYER", "message": "Player IDs must be unique."})
    player_set = set(players)

    # Normal form checks
    normal = ugir.get("normal")
    if normal is not None:
        actions = normal.get("actions", [])
        if len(actions) != len(players):
            errors.append({
                "field": "normal.actions",
                "code": "PLAYER_ACTION_MISMATCH",
                "message": f"Expected {len(players)} action lists, got {len(actions)}.",
            })
        elif len(players) == 2 and normal.get("matrix"):
            mat = normal["matrix"]
            m, n = len(actions[0]), len(actions[1])
            if len(mat) != m:
                errors.append({"field": "normal.matrix", "code": "DIM_MISMATCH", "message": f"Expected {m} rows."})
            for i, row in enumerate(mat):
                if len(row) != n:
                    errors.append({"field": f"normal.matrix.{i}", "code": "DIM_MISMATCH", "message": f"Row {i} expected {n} cols."})
                for j, cell in enumerate(row):
                    if len(cell) != 2:
                        errors.append({"field": f"normal.matrix.{i}.{j}", "code": "PAYOFF_ARITY", "message": "Expected 2 payoffs."})
                    for p, val in enumerate(cell):
                        try:
                            parse_rational(val)
                        except ValueError as exc:
                            errors.append({"field": f"normal.matrix.{i}.{j}.{p}", "code": "INVALID_RATIONAL", "message": str(exc)})
        elif normal.get("payoffs_flat"):
            expected = 1
            for a_list in actions:
                expected *= len(a_list)
            flat = normal["payoffs_flat"]
            if len(flat) != expected:
                errors.append({"field": "normal.payoffs_flat", "code": "DIM_MISMATCH", "message": f"Expected {expected} vectors, got {len(flat)}."})
            for idx, vec in enumerate(flat):
                if len(vec) != len(players):
                    errors.append({"field": f"normal.payoffs_flat.{idx}", "code": "PAYOFF_ARITY", "message": f"Expected {len(players)} payoffs."})
                for p, val in enumerate(vec):
                    try:
                        parse_rational(val)
                    except ValueError as exc:
                        errors.append({"field": f"normal.payoffs_flat.{idx}.{p}", "code": "INVALID_RATIONAL", "message": str(exc)})

    is_perfect_recall: bool | None = None
    imperfect_recall_details: list[str] = []

    ext = ugir.get("extensive")
    if ext is not None:
        node_map: dict[str, dict[str, Any]] = {}
        for node in ext.get("nodes", []):
            nid = node["id"]
            if nid in node_map:
                errors.append({"field": f"extensive.nodes.{nid}", "code": "DUPLICATE_NODE_ID", "message": f"Duplicate node '{nid}'."})
            node_map[nid] = node

        root_id = ext.get("root_id")
        if root_id not in node_map:
            errors.append({"field": "extensive.root_id", "code": "MISSING_ROOT", "message": f"Root '{root_id}' missing."})

        parent_count: dict[str, int] = {}
        for node in ext.get("nodes", []):
            nid = node["id"]
            ntype = node.get("type")
            edges = node.get("edges") or []
            if ntype == "TERMINAL":
                if edges:
                    errors.append({"field": f"extensive.nodes.{nid}.edges", "code": "TERMINAL_HAS_EDGES", "message": "Terminal cannot have edges."})
                payoffs = node.get("payoffs")
                if not payoffs:
                    errors.append({"field": f"extensive.nodes.{nid}.payoffs", "code": "MISSING_PAYOFFS", "message": "Terminal missing payoffs."})
                else:
                    for p in players:
                        if p not in payoffs:
                            errors.append({"field": f"extensive.nodes.{nid}.payoffs.{p}", "code": "MISSING_PLAYER_PAYOFF", "message": f"Missing payoff for '{p}'."})
                        else:
                            try:
                                parse_rational(payoffs[p])
                            except ValueError as exc:
                                errors.append({"field": f"extensive.nodes.{nid}.payoffs.{p}", "code": "INVALID_RATIONAL", "message": str(exc)})
            else:
                if not edges:
                    errors.append({"field": f"extensive.nodes.{nid}.edges", "code": "NON_TERMINAL_LEAF", "message": "Non-terminal needs edges."})
                seen_acts: set[str] = set()
                for e in edges:
                    act = e["action"]
                    if act in seen_acts:
                        errors.append({"field": f"extensive.nodes.{nid}.edges", "code": "DUPLICATE_ACTION", "message": f"Duplicate action '{act}'."})
                    seen_acts.add(act)
                    tgt = e["to"]
                    if tgt not in node_map:
                        errors.append({"field": f"extensive.nodes.{nid}.edges.{act}", "code": "DANGLING_EDGE", "message": f"Missing target '{tgt}'."})
                    else:
                        parent_count[tgt] = parent_count.get(tgt, 0) + 1

            if ntype == "DECISION" and node.get("player_id") not in player_set:
                errors.append({"field": f"extensive.nodes.{nid}.player_id", "code": "INVALID_PLAYER", "message": f"Invalid player '{node.get('player_id')}'."})

            if ntype == "CHANCE" and edges:
                probs: list[Fraction] = []
                bad = False
                for e in edges:
                    pr = e.get("probability")
                    if pr is None:
                        errors.append({"field": f"extensive.nodes.{nid}.probs", "code": "MISSING_NATURE_PROB", "message": "Missing probability."})
                        bad = True
                        continue
                    try:
                        pf = parse_rational(pr)
                        if pf <= 0:
                            errors.append({"field": f"extensive.nodes.{nid}.probs", "code": "NON_POSITIVE_PROB", "message": f"Probability {pr} must be > 0."})
                            bad = True
                        probs.append(pf)
                    except ValueError as exc:
                        errors.append({"field": f"extensive.nodes.{nid}.probs", "code": "INVALID_RATIONAL", "message": str(exc)})
                        bad = True
                if not bad:
                    s = sum(probs, Fraction(0))
                    if s != Fraction(1):
                        errors.append({"field": f"extensive.nodes.{nid}.probs", "code": "NATURE_PROB_SUM", "message": f"Chance probs sum to {frac_to_str(s)}, expected 1."})

        # Tree checks + DFS cycle detection
        if root_id in node_map:
            if parent_count.get(root_id, 0) != 0:
                errors.append({"field": "extensive.root_id", "code": "ROOT_HAS_PARENT", "message": "Root cannot have incoming edges."})
            for nid, cnt in parent_count.items():
                if nid != root_id and cnt > 1:
                    errors.append({"field": f"extensive.nodes.{nid}", "code": "MULTIPLE_PARENTS", "message": f"Node '{nid}' has {cnt} parents."})

            state: dict[str, int] = {}
            has_cycle = False

            def dfs(nid: str) -> None:
                nonlocal has_cycle
                st = state.get(nid, 0)
                if st == 1:
                    has_cycle = True
                    errors.append({"field": f"extensive.nodes.{nid}", "code": "TREE_CYCLE", "message": f"Cycle detected at '{nid}'."})
                    return
                if st == 2:
                    return
                state[nid] = 1
                for edge in node_map[nid].get("edges") or []:
                    if edge["to"] in node_map:
                        dfs(edge["to"])
                state[nid] = 2

            dfs(root_id)
            if not has_cycle:
                for nid in node_map:
                    if state.get(nid, 0) != 2:
                        errors.append({"field": f"extensive.nodes.{nid}", "code": "UNREACHABLE_NODE", "message": f"Node '{nid}' unreachable."})

            # Info sets consistency + implicit singletons
            info_sets = list(ext.get("info_sets") or [])
            node_to_iset: dict[str, str] = {}
            covered: set[str] = set()
            for iset in info_sets:
                iid = iset["id"]
                owner = iset["player_id"]
                if owner not in player_set:
                    errors.append({"field": f"extensive.info_sets.{iid}.player_id", "code": "INVALID_PLAYER", "message": f"Unknown player '{owner}'."})
                for nid in iset["node_ids"]:
                    covered.add(nid)
                    node_to_iset[nid] = iid
                    n = node_map.get(nid)
                    if not n:
                        errors.append({"field": f"extensive.info_sets.{iid}.node_ids", "code": "MISSING_NODE", "message": f"Missing node '{nid}'."})
                        continue
                    if n.get("type") != "DECISION":
                        errors.append({"field": f"extensive.info_sets.{iid}.node_ids", "code": "NON_DECISION_IN_INFO_SET", "message": f"Node '{nid}' not DECISION."})
                        continue
                    if n.get("player_id") != owner:
                        errors.append({"field": f"extensive.info_sets.{iid}", "code": "INFO_SET_PLAYER_MISMATCH", "message": f"Owner mismatch on '{nid}'."})
                    n_acts = [e["action"] for e in (n.get("edges") or [])]
                    if n_acts != iset["actions"]:
                        errors.append({"field": f"extensive.info_sets.{iid}", "code": "INFO_SET_ACTION_MISMATCH", "message": f"Actions mismatch on '{nid}'."})

            for nid, node in node_map.items():
                if node.get("type") == "DECISION" and nid not in covered:
                    iid = node.get("info_set_id") or f"singleton_{nid}"
                    node_to_iset[nid] = iid
                    info_sets.append({"id": iid, "player_id": node["player_id"], "node_ids": [nid], "actions": [e["action"] for e in (node.get("edges") or [])]})

            if not has_cycle:
                paths: dict[str, list[tuple[str, str | None, str | None, str]]] = {}

                def record_paths(nid: str, path: list[tuple[str, str | None, str | None, str]]) -> None:
                    paths[nid] = path
                    n = node_map[nid]
                    for e in n.get("edges") or []:
                        if e["to"] in node_map:
                            step = (
                                nid,
                                n.get("player_id") if n.get("type") == "DECISION" else None,
                                node_to_iset.get(nid) if n.get("type") == "DECISION" else None,
                                e["action"],
                            )
                            record_paths(e["to"], path + [step])

                record_paths(root_id, [])
                is_perfect_recall = True
                for iset in info_sets:
                    valid_ids = [nid for nid in iset["node_ids"] if nid in paths]
                    if len(valid_ids) <= 1:
                        continue
                    owner = iset["player_id"]
                    for i, a in enumerate(valid_ids):
                        ancestors_a = {s[0] for s in paths[a]}
                        for j, b in enumerate(valid_ids):
                            if i != j and b in ancestors_a:
                                is_perfect_recall = False
                                imperfect_recall_details.append(f"Info set '{iset['id']}' contains ancestor '{b}' and descendant '{a}'.")
                    def hist(nid: str) -> tuple[tuple[str | None, str], ...]:
                        return tuple((s[2], s[3]) for s in paths[nid] if s[1] == owner)
                    ref = hist(valid_ids[0])
                    for other in valid_ids[1:]:
                        if hist(other) != ref:
                            is_perfect_recall = False
                            imperfect_recall_details.append(f"Info set '{iset['id']}' violates perfect recall between '{valid_ids[0]}' and '{other}'.")

    # Bayesian priors
    bayes = ugir.get("bayesian")
    if bayes:
        sig = bayes.get("signaling")
        if sig and sig.get("sender_types"):
            s = sum((parse_rational(t["prior"]) for t in sig["sender_types"]), Fraction(0))
            if s != Fraction(1):
                errors.append({"field": "bayesian.signaling.sender_types", "code": "PRIOR_SUM", "message": f"Priors sum to {frac_to_str(s)}, expected 1."})
        tprofs = bayes.get("type_profiles")
        if tprofs:
            s = sum((parse_rational(tp["prior"]) for tp in tprofs), Fraction(0))
            if s != Fraction(1):
                errors.append({"field": "bayesian.type_profiles", "code": "PRIOR_SUM", "message": f"Type profile priors sum to {frac_to_str(s)}, expected 1."})

    # Repeated discount range
    rep = ugir.get("repeated")
    if rep and rep.get("discount_factor") is not None:
        d = parse_rational(rep["discount_factor"])
        if d < 0 or d >= 1:
            errors.append({"field": "repeated.discount_factor", "code": "DISCOUNT_RANGE", "message": f"Discount factor must satisfy 0 <= delta < 1, got {frac_to_str(d)}."})

    res: dict[str, Any] = {"valid": len(errors) == 0, "errors": errors}
    if is_perfect_recall is not None:
        res["is_perfect_recall"] = is_perfect_recall
    if imperfect_recall_details:
        res["imperfect_recall_details"] = imperfect_recall_details
    return res
