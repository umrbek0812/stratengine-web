"""Golden Test Fixtures TF-01..TF-06 (Phase 2 Mandatory Exit Gate)."""

from __future__ import annotations

import pytest

from solver_core.runner import solve_request
from solver_core.solvers.cooperative import solve_shapley, solve_tu_core
from solver_core.verifier.audit import audit_solution


def test_tf01_battle_of_sexes():
    ugir = {
        "ugir_version": "2.0",
        "title": "TF-01 Battle of the Sexes",
        "paradigm": "NORMAL",
        "players": ["P1", "P2"],
        "normal": {
            "actions": [["Opera", "Football"], ["Opera", "Football"]],
            "matrix": [[["1", "2"], ["0", "0"]], [["0", "0"], ["2", "1"]]],
        },
    }
    resp = solve_request({"requestId": "tf01", "ugir": ugir, "solvers": ["NASH_EXACT"]})
    assert resp["type"] == "VERIFIED_RESULT"
    assert resp["verificationAudit"]["status"] == "VERIFIED_EXACT"

    eqs = resp["exactResults"]["NASH_EXACT"]["equilibria"]
    assert len(eqs) == 3
    mixed = next(e for e in eqs if e["type"] == "MIXED")
    assert mixed["players"]["P1"] == ["1/3", "2/3"]
    assert mixed["players"]["P2"] == ["2/3", "1/3"]
    assert mixed["payoffs"] == {"P1": "2/3", "P2": "2/3"}


def test_tf02_zerosum_2x3():
    ugir = {
        "ugir_version": "2.0",
        "title": "TF-02 Zero-Sum 2x3",
        "paradigm": "NORMAL",
        "players": ["Row", "Col"],
        "normal": {
            "actions": [["R1", "R2"], ["C1", "C2", "C3"]],
            "matrix": [[["2", "-2"], ["3", "-3"], ["0", "0"]], [["1", "-1"], ["2", "-2"], ["4", "-4"]]],
            "is_zero_sum": True,
        },
    }
    resp = solve_request({"requestId": "tf02", "ugir": ugir, "solvers": ["MINIMAX_LP"]})
    assert resp["type"] == "VERIFIED_RESULT"
    assert resp["verificationAudit"]["status"] == "VERIFIED_EXACT"

    zs = resp["exactResults"]["MINIMAX_LP"]
    assert zs["value"] == "8/5"
    assert zs["row_strategy"] == ["3/5", "2/5"]
    assert zs["col_strategy"] == ["4/5", "0", "1/5"]


def test_tf03_microsoft_google_spe():
    ugir = {
        "ugir_version": "2.0",
        "title": "TF-03 Microsoft-Google SPE",
        "paradigm": "EXTENSIVE",
        "players": ["Microsoft", "Google"],
        "extensive": {
            "root_id": "n0",
            "nodes": [
                {"id": "n0", "type": "DECISION", "player_id": "Microsoft", "info_set_id": "I_M", "edges": [{"action": "A", "to": "n1"}, {"action": "J", "to": "n2"}]},
                {"id": "n1", "type": "DECISION", "player_id": "Google", "info_set_id": "I_G1", "edges": [{"action": "A", "to": "t_AA"}, {"action": "J", "to": "t_AJ"}]},
                {"id": "n2", "type": "DECISION", "player_id": "Google", "info_set_id": "I_G2", "edges": [{"action": "A", "to": "t_JA"}, {"action": "J", "to": "t_JJ"}]},
                {"id": "t_AA", "type": "TERMINAL", "payoffs": {"Microsoft": "3", "Google": "2"}},
                {"id": "t_AJ", "type": "TERMINAL", "payoffs": {"Microsoft": "0", "Google": "0"}},
                {"id": "t_JA", "type": "TERMINAL", "payoffs": {"Microsoft": "0", "Google": "0"}},
                {"id": "t_JJ", "type": "TERMINAL", "payoffs": {"Microsoft": "2", "Google": "3"}},
            ],
            "info_sets": [
                {"id": "I_M", "player_id": "Microsoft", "node_ids": ["n0"], "actions": ["A", "J"]},
                {"id": "I_G1", "player_id": "Google", "node_ids": ["n1"], "actions": ["A", "J"]},
                {"id": "I_G2", "player_id": "Google", "node_ids": ["n2"], "actions": ["A", "J"]},
            ],
        },
    }
    resp = solve_request({"requestId": "tf03", "ugir": ugir, "solvers": ["SPE"]})
    assert resp["verificationAudit"]["status"] == "VERIFIED_EXACT"
    spe = resp["exactResults"]["SPE"]
    assert len(spe["spe_profiles"]) == 1
    assert spe["spe_profiles"][0]["strategy_labels"] == {"Microsoft": "A", "Google": "AJ"}
    assert any(t["strategy_labels"] == {"Microsoft": "J", "Google": "JJ"} and t["incredible_threat"] for t in spe["incredible_threats"])


def test_tf04_repeated_cournot_duopoly():
    ugir = {
        "ugir_version": "2.0",
        "title": "TF-04 Repeated Cournot",
        "paradigm": "REPEATED",
        "players": ["Firm 1", "Firm 2"],
        "repeated": {
            "subtype": "COURNOT_DUOPOLY",
            "discount_factor": "3/5",
            "horizon": "INFINITE",
            "strategy_profile": "GRIM_TRIGGER",
            "cournot": {"demand_intercept_a": "12", "marginal_cost_c": "0", "num_firms": 2},
        },
    }
    resp = solve_request({"requestId": "tf04", "ugir": ugir, "solvers": ["FOLK_DELTA"]})
    assert resp["verificationAudit"]["status"] == "VERIFIED_EXACT"
    assert resp["exactResults"]["FOLK_DELTA"]["delta_star"] == "9/17"
    assert resp["exactResults"]["FOLK_DELTA"]["sustainable_at_delta"] is True


def test_tf05_first_price_auction():
    ugir = {
        "ugir_version": "2.0",
        "title": "TF-05 First-Price Auction",
        "paradigm": "BAYESIAN",
        "players": ["Bidder 1", "Bidder 2"],
        "bayesian": {
            "subtype": "FIRST_PRICE_AUCTION",
            "auction": {"num_bidders": 2, "value_min": "0", "value_max": "1"},
        },
    }
    resp = solve_request({"requestId": "tf05", "ugir": ugir, "solvers": ["AUCTION_FPA"]})
    assert resp["verificationAudit"]["status"] == "VERIFIED_EXACT"
    auc = resp["exactResults"]["AUCTION_FPA"]
    assert auc["slope"] == "1/2"
    assert auc["b_expr"] == "v/2"
    assert auc["soc_negative"] is True


def test_tf06_glove_market():
    ugir = {
        "ugir_version": "2.0",
        "title": "TF-06 Glove Market",
        "paradigm": "COOPERATIVE",
        "players": ["L1", "R1", "R2"],
        "cooperative": {
            "subtype": "TU_GAME",
            "characteristic_fn": {
                "": "0",
                "L1": "0",
                "R1": "0",
                "R2": "0",
                "L1,R1": "1",
                "L1,R2": "1",
                "R1,R2": "0",
                "L1,R1,R2": "1",
            },
        },
    }
    resp = solve_request({"requestId": "tf06", "ugir": ugir, "solvers": ["CORE_LP", "SHAPLEY"]})
    assert resp["verificationAudit"]["status"] == "VERIFIED_EXACT"
    core = resp["exactResults"]["CORE_LP"]
    assert core["non_empty"] is True
    assert core["is_singleton"] is True
    assert core["sample_allocation"] == ["1", "0", "0"]

    sh = resp["exactResults"]["SHAPLEY"]
    assert sh["values_vector"] == ["2/3", "1/6", "1/6"]


def test_verifier_catches_tampered_equilibrium():
    ugir = {
        "ugir_version": "2.0",
        "title": "Tampered BoS",
        "paradigm": "NORMAL",
        "players": ["P1", "P2"],
        "normal": {
            "actions": [["Opera", "Football"], ["Opera", "Football"]],
            "matrix": [[["1", "2"], ["0", "0"]], [["0", "0"], ["2", "1"]]],
        },
    }
    fake_res = {"equilibria": [{"type": "MIXED", "players": {"P1": ["1/2", "1/2"], "P2": ["1/2", "1/2"]}}]}
    audit = audit_solution(ugir, "NASH_EXACT", fake_res)
    assert audit["passed"] is False
    assert audit["status"] == "FAILED"


def test_tf07_hawk_dove_evolutionary_abm():
    ugir = {
        "ugir_version": "2.0",
        "title": "TF-07 Hawk-Dove",
        "paradigm": "CONTINUOUS",
        "players": ["Row", "Column"],
        "normal": {
            "actions": [["Hawk", "Dove"], ["Hawk", "Dove"]],
            "matrix": [[["-1", "-1"], ["2", "0"]], [["0", "2"], ["1", "1"]]],
        },
        "continuous": {
            "subtype": "EVOLUTIONARY_ABM",
            "abm_defaults": {"N": 200, "G": 300, "K": 5, "mu": "1/100", "rho": "1/5", "topology": "RANDOM"},
        },
    }
    ticks = []
    resp = solve_request(
        {
            "requestId": "tf07",
            "ugir": ugir,
            "solvers": ["ABM", "REPLICATOR_ODE", "ESS", "SYNTHESIZE"],
            "abmParams": {"N": 200, "G": 300, "K": 5, "mu": "1/100", "rho": "1/5", "topology": "RANDOM", "seed": 42, "tick_every": 30},
        },
        on_tick=lambda gen, shares: ticks.append((gen, shares)),
    )
    assert resp["type"] == "VERIFIED_RESULT"
    assert resp["verificationAudit"]["passed"] is True
    assert len(ticks) >= 10

    abm = resp["exactResults"]["ABM"]
    assert abs(abm["steady_state_shares"]["Hawk"] - 0.5) <= 0.1

    ode = resp["exactResults"]["REPLICATOR_ODE"]
    assert abs(ode["final_state"]["Hawk"] - 0.5) <= 1e-3

    ess = resp["exactResults"]["ESS"]
    assert ess["is_ess"] is True
    assert abs(ess["candidate"]["Hawk"] - 0.5) <= 1e-5

    synth = resp["exactResults"]["SYNTHESIZE"]
    assert synth["recommendedStrategy"] in ("Hawk", "Dove")
    assert len(synth["matrix"]) == 2


def test_decision_synthesizer_detects_nash_pareto_gap():
    pd = {
        "ugir_version": "2.0",
        "title": "Prisoner's Dilemma",
        "paradigm": "NORMAL",
        "players": ["P1", "P2"],
        "normal": {
            "actions": [["Cooperate", "Defect"], ["Cooperate", "Defect"]],
            "matrix": [[["3", "3"], ["0", "5"]], [["5", "0"], ["1", "1"]]],
        },
    }
    resp = solve_request({"requestId": "pd-syn", "ugir": pd, "solvers": ["NASH_EXACT", "MAXMIN", "PARETO", "SYNTHESIZE"]})
    assert resp["verificationAudit"]["passed"] is True
    alerts = resp["exactResults"]["SYNTHESIZE"]["alerts"]
    assert any("Nash–Pareto" in a["title"] for a in alerts)

