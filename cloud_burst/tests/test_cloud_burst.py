"""Phase 4 Cloud Burst & RLS verification tests."""

from __future__ import annotations

import json
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import MagicMock

from fastapi.testclient import TestClient
import jwt
import pytest

from cloud_burst.app import main as cb_main
from cloud_burst.app import nl_to_ugir

TEST_SECRET = "stratengine-test-jwt-secret-key-2026"


def _make_jwt(sub: str = "user-123", secret: str = TEST_SECRET) -> str:
    return jwt.encode({"sub": sub, "role": "authenticated"}, secret, algorithm="HS256")


@pytest.fixture(autouse=True)
def _set_jwt_env(monkeypatch):
    monkeypatch.setenv("SUPABASE_JWT_SECRET", TEST_SECRET)


def test_health_endpoint_reports_pygambit_version():
    client = TestClient(cb_main.app)
    resp = client.get("/api/v2/cloud/health")
    assert resp.status_code == 200
    body = resp.json()
    assert body["status"] == "ok"
    assert body["pygambit_ver"].startswith("16.")
    assert isinstance(body["cold_start_ms"], (int, float))


def test_unauthorized_requests_return_401():
    client = TestClient(cb_main.app)
    r1 = client.post("/api/v2/cloud/solve", json={"ugir": {}, "solvers": ["NASH_EXACT"]})
    assert r1.status_code == 401
    r2 = client.post("/api/v2/cloud/nl-to-ugir", json={"prompt": "test", "lang": "uz"})
    assert r2.status_code == 401
    # Wrong signature
    bad_tok = _make_jwt(secret="wrong-secret")
    r3 = client.post(
        "/api/v2/cloud/solve",
        headers={"Authorization": f"Bearer {bad_tok}"},
        json={"ugir": {}, "solvers": ["NASH_EXACT"]},
    )
    assert r3.status_code == 401


def test_4player_normal_form_pygambit_verified_by_audit():
    # 4-player symmetric coordination game (2x2x2x2 = 16 profiles)
    # All choosing A yields (3,3,3,3); all choosing B yields (2,2,2,2); mismatch yields 0
    payoffs_flat = []
    for a0 in (0, 1):
        for a1 in (0, 1):
            for a2 in (0, 1):
                for a3 in (0, 1):
                    if a0 == a1 == a2 == a3 == 0:
                        payoffs_flat.append(["3", "3", "3", "3"])
                    elif a0 == a1 == a2 == a3 == 1:
                        payoffs_flat.append(["2", "2", "2", "2"])
                    else:
                        payoffs_flat.append(["0", "0", "0", "0"])

    ugir = {
        "ugir_version": "2.0",
        "title": "4-Player Stag Coordination",
        "paradigm": "NORMAL",
        "players": ["P1", "P2", "P3", "P4"],
        "normal": {
            "actions": [["A", "B"], ["A", "B"], ["A", "B"], ["A", "B"]],
            "payoffs_flat": payoffs_flat,
        },
    }

    client = TestClient(cb_main.app)
    token = _make_jwt()
    resp = client.post(
        "/api/v2/cloud/solve",
        headers={"Authorization": f"Bearer {token}"},
        json={"requestId": "4p-test", "ugir": ugir, "solvers": ["NASH_EXACT"]},
    )
    assert resp.status_code == 200, resp.text
    body = resp.json()
    assert body["type"] == "VERIFIED_RESULT"
    assert body["tier"] == "TIER2_CLOUD"
    assert body["verificationAudit"]["passed"] is True
    assert float(body["verificationAudit"]["max_deviation"]) <= 1e-5
    nash = body["exactResults"]["NASH_EXACT"]
    assert nash["method"] == "PYGAMBIT_CPP"
    assert len(nash["equilibria"]) >= 1


def test_nl_to_ugir_validates_structured_output(monkeypatch):
    mock_payload = {
        "draft_ugir": {
            "ugir_version": "2.0",
            "title": "Ikki Do'kon Narx Urushi",
            "paradigm": "NORMAL",
            "players": ["Do'kon A", "Do'kon B"],
            "normal": {
                "actions": [["Yuqori", "Past"], ["Yuqori", "Past"]],
                "matrix": [[["10", "10"], ["2", "12"]], [["12", "2"], ["5", "5"]]],
                "is_zero_sum": False,
            },
        },
        "extracted_papi": {
            "players": ["Do'kon A", "Do'kon B"],
            "actions": {"Do'kon A": ["Yuqori", "Past"], "Do'kon B": ["Yuqori", "Past"]},
            "payoff_interpretation": "Monthly profit units",
            "information_structure": "Simultaneous complete information",
        },
        "assumptions": ["Single-shot pricing game", "Symmetric demand across stores"],
    }

    fake_client = MagicMock()
    fake_client.interactions.create.return_value = SimpleNamespace(output_text=json.dumps(mock_payload))

    out = nl_to_ugir.generate_ugir_from_prompt(
        "Ikki do'kon bir vaqtda yuqori yoki past narx belgilaydi.",
        lang="uz",
        client=fake_client,
    )
    assert out["draft_ugir"]["title"] == "Ikki Do'kon Narx Urushi"
    assert out["validation"]["valid"] is True
    assert len(out["assumptions"]) == 2
    # Confirm gemini-4-hydrogen & new Interactions response_format schema used
    kwargs = fake_client.interactions.create.call_args.kwargs
    assert kwargs["model"] == "gemini-4-hydrogen"
    assert kwargs["response_format"]["type"] == "text"
    assert kwargs["response_format"]["mime_type"] == "application/json"
    assert "schema" in kwargs["response_format"]

    # Also test endpoint with monkeypatched generator
    monkeypatch.setattr(cb_main, "generate_ugir_from_prompt", lambda prompt, lang: out)
    client = TestClient(cb_main.app)
    r = client.post(
        "/api/v2/cloud/nl-to-ugir",
        headers={"Authorization": f"Bearer {_make_jwt()}"},
        json={"prompt": "test", "lang": "uz"},
    )
    assert r.status_code == 200
    assert r.json()["extracted_papi"]["players"] == ["Do'kon A", "Do'kon B"]


def test_supabase_rls_blocks_cross_user_access():
    schema_sql = (Path(__file__).resolve().parents[2] / "supabase" / "schema.sql").read_text(encoding="utf-8")
    for tbl in ("public.game_models", "public.solver_results"):
        assert f"ALTER TABLE {tbl} ENABLE ROW LEVEL SECURITY;" in schema_sql
        assert f"ON {tbl}" in schema_sql
    # Every CREATE POLICY must restrict access using auth.uid() = user_id (zero 'USING (true)' leaks)
    assert "USING (true)" not in schema_sql
    assert schema_sql.count("auth.uid() = user_id") >= 10
