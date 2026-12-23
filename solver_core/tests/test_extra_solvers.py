"""Additional tests covering Nucleolus, Nash Bargaining, TTC, Signaling PBE, VCG, Principal-Agent, Markov VI, and BNE."""

from __future__ import annotations

from solver_core.runner import solve_request
from solver_core.solvers.normal import solve_correlated_equilibrium, solve_maxmin, solve_pareto_frontier


def test_cooperative_nucleolus_bargaining_ttc():
    glove = {
        "ugir_version": "2.0",
        "title": "Glove Market",
        "paradigm": "COOPERATIVE",
        "players": ["L1", "R1", "R2"],
        "cooperative": {
            "subtype": "TU_GAME",
            "characteristic_fn": {"": "0", "L1": "0", "R1": "0", "R2": "0", "L1,R1": "1", "L1,R2": "1", "R1,R2": "0", "L1,R1,R2": "1"},
        },
    }
    nuc = solve_request({"requestId": "nuc", "ugir": glove, "solvers": ["NUCLEOLUS"]})
    assert nuc["exactResults"]["NUCLEOLUS"]["values_vector"] == ["1", "0", "0"]

    barg = {
        "ugir_version": "2.0",
        "title": "Nash Bargaining",
        "paradigm": "COOPERATIVE",
        "players": ["P1", "P2"],
        "cooperative": {
            "subtype": "NASH_BARGAINING",
            "bargaining": {
                "threat_point": ["2", "0"],
                "linear_frontier": {"coeff_u1": "1", "coeff_u2": "1", "rhs": "10"},
                "weights": ["1/2", "1/2"],
            },
        },
    }
    bres = solve_request({"requestId": "bg", "ugir": barg, "solvers": ["NASH_BARGAINING"]})
    assert bres["exactResults"]["NASH_BARGAINING"]["solution"] == ["6", "4"]

    ttc = {
        "ugir_version": "2.0",
        "title": "TTC Housing",
        "paradigm": "COOPERATIVE",
        "players": ["A", "B", "C"],
        "cooperative": {
            "subtype": "TTC",
            "ttc": {
                "agents": ["A", "B", "C"],
                "endowments": {"A": "H1", "B": "H2", "C": "H3"},
                "preferences": {
                    "A": ["H2", "H1", "H3"],
                    "B": ["H1", "H3", "H2"],
                    "C": ["H2", "H3", "H1"],
                },
            },
        },
    }
    tres = solve_request({"requestId": "ttc", "ugir": ttc, "solvers": ["TTC"]})
    assert tres["exactResults"]["TTC"]["allocations"] == {"A": "H2", "B": "H1", "C": "H3"}


def test_signaling_pbe_and_mechanism_vcg_pa():
    # Simple job-market signaling game admitting separating PBE
    sig = {
        "ugir_version": "2.0",
        "title": "Job Signaling",
        "paradigm": "BAYESIAN",
        "players": ["Worker", "Firm"],
        "bayesian": {
            "subtype": "SIGNALING",
            "signaling": {
                "sender_types": [
                    {"id": "H", "label": "High", "prior": "1/2"},
                    {"id": "L", "label": "Low", "prior": "1/2"},
                ],
                "messages": ["Edu", "NoEdu"],
                "receiver_actions": ["Hire", "Reject"],
                "payoffs": {
                    "H": {
                        "Edu": {"Hire": ["8", "5"], "Reject": ["-2", "0"]},
                        "NoEdu": {"Hire": ["10", "5"], "Reject": ["0", "0"]},
                    },
                    "L": {
                        "Edu": {"Hire": ["-2", "-5"], "Reject": ["-10", "0"]},
                        "NoEdu": {"Hire": ["10", "-5"], "Reject": ["0", "0"]},
                    },
                },
            },
        },
    }
    pbe_res = solve_request({"requestId": "pbe", "ugir": sig, "solvers": ["PBE"]})
    assert pbe_res["verificationAudit"]["passed"] is True
    assert pbe_res["exactResults"]["PBE"]["count"] >= 1
    assert any(p["classification"] == "SEPARATING" for p in pbe_res["exactResults"]["PBE"]["pbes"])

    vcg = {
        "ugir_version": "2.0",
        "title": "Bridge VCG",
        "paradigm": "MECHANISM",
        "players": ["A", "B", "C"],
        "mechanism": {
            "subtype": "VCG",
            "vcg": {
                "agents": ["A", "B", "C"],
                "outcomes": ["Build", "Skip"],
                "valuations": {
                    "A": {"Build": "5", "Skip": "0"},
                    "B": {"Build": "4", "Skip": "0"},
                    "C": {"Build": "-6", "Skip": "0"},
                },
            },
        },
    }
    vres = solve_request({"requestId": "vcg", "ugir": vcg, "solvers": ["VCG"]})
    assert vres["exactResults"]["VCG"]["chosen_outcome"] == "Build"
    assert vres["exactResults"]["VCG"]["payments"]["A"] == "2"
    assert vres["exactResults"]["VCG"]["payments"]["B"] == "1"
    assert vres["exactResults"]["VCG"]["payments"]["C"] == "0"

    pa = {
        "ugir_version": "2.0",
        "title": "Principal-Agent",
        "paradigm": "MECHANISM",
        "players": ["Principal", "Agent"],
        "mechanism": {
            "subtype": "PRINCIPAL_AGENT",
            "principal_agent": {
                "max_quantity": "10",
                "types": [
                    {"id": "LowCost", "label": "Efficient", "prob": "1/2", "cost_coeff": "1", "value_coeff": "4", "outside_option": "0"},
                    {"id": "HighCost", "label": "Inefficient", "prob": "1/2", "cost_coeff": "2", "value_coeff": "4", "outside_option": "0"},
                ],
            },
        },
    }
    pres = solve_request({"requestId": "pa", "ugir": pa, "solvers": ["PRINCIPAL_AGENT"]})
    assert pres["verificationAudit"]["passed"] is True


def test_markov_vi_and_normal_extras():
    mk = {
        "ugir_version": "2.0",
        "title": "Markov Zero-Sum",
        "paradigm": "REPEATED",
        "players": ["P1", "P2"],
        "repeated": {
            "subtype": "STOCHASTIC_MARKOV",
            "discount_factor": "1/2",
            "markov": {
                "states": ["S0", "S1"],
                "discount_factor": "1/2",
                "matrices": {
                    "S0": [["1", "-1"], ["-1", "1"]],
                    "S1": [["2", "0"], ["0", "2"]],
                },
                "transitions": {
                    "S0": [[["1", "0"], ["1/2", "1/2"]], [["1/2", "1/2"], ["0", "1"]]],
                    "S1": [[["1/2", "1/2"], ["1", "0"]], [["1", "0"], ["0", "1"]]],
                },
            },
        },
    }
    mres = solve_request({"requestId": "mk", "ugir": mk, "solvers": ["MARKOV_VI"]})
    assert mres["exactResults"]["MARKOV_VI"]["iterations"] > 0

    bos = {
        "ugir_version": "2.0",
        "title": "BoS Extras",
        "paradigm": "NORMAL",
        "players": ["P1", "P2"],
        "normal": {
            "actions": [["Opera", "Football"], ["Opera", "Football"]],
            "matrix": [[["1", "2"], ["0", "0"]], [["0", "0"], ["2", "1"]]],
        },
    }
    assert solve_maxmin(bos)["security_levels"]["P1"] == "2/3"
    assert len(solve_pareto_frontier(bos)["frontier"]) == 2
    ce = solve_correlated_equilibrium(bos)
    assert ce["social_welfare"] == "3"
