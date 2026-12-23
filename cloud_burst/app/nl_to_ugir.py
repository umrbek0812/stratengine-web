"""Natural-language strategic scenario to validated UGIR v2.0 draft via Gemini API.

Uses the current google-genai SDK Interactions API with structured JSON output
on model gemini-4-hydrogen. The LLM extracts PAPI assumptions and structures
the game ONLY — it NEVER computes equilibria.
"""

from __future__ import annotations

import json
import os
from typing import Any, Literal

from solver_core.ugir.validator import validate_ugir

SYSTEM_PROMPT = (
    "You are a Game Theory Formalization Assistant. Extract PAPI "
    "(Players, Actions, Payoffs as exact rational/decimal strings like '3/5' or '2', "
    "Information structure) from the user's strategic scenario and output a valid "
    "UGIR v2.0 draft JSON. NEVER compute Nash equilibria, SPE, or any solution — "
    "only formalize the game definition and state your modeling assumptions clearly."
)

NL_TO_UGIR_SCHEMA: dict[str, Any] = {
    "type": "object",
    "required": ["draft_ugir", "extracted_papi", "assumptions"],
    "properties": {
        "draft_ugir": {
            "type": "object",
            "required": ["ugir_version", "title", "paradigm", "players"],
            "properties": {
                "ugir_version": {"type": "string", "enum": ["2.0"]},
                "title": {"type": "string"},
                "description": {"type": "string"},
                "paradigm": {
                    "type": "string",
                    "enum": ["NORMAL", "EXTENSIVE", "BAYESIAN", "REPEATED", "STOCHASTIC", "COOPERATIVE", "MECHANISM", "CONTINUOUS"],
                },
                "players": {"type": "array", "items": {"type": "string"}},
                "normal": {
                    "type": "object",
                    "properties": {
                        "actions": {"type": "array", "items": {"type": "array", "items": {"type": "string"}}},
                        "matrix": {
                            "type": "array",
                            "items": {
                                "type": "array",
                                "items": {"type": "array", "items": {"type": "string"}},
                            },
                        },
                        "is_zero_sum": {"type": "boolean"},
                    },
                },
            },
        },
        "extracted_papi": {
            "type": "object",
            "properties": {
                "players": {"type": "array", "items": {"type": "string"}},
                "actions": {"type": "object"},
                "payoff_interpretation": {"type": "string"},
                "information_structure": {"type": "string"},
            },
        },
        "assumptions": {
            "type": "array",
            "items": {"type": "string"},
        },
    },
}


def generate_ugir_from_prompt(
    prompt: str,
    lang: Literal["uz", "en", "ru"] = "en",
    client: Any | None = None,
) -> dict[str, Any]:
    """Call Gemini Interactions API (gemini-4-hydrogen) to produce a validated UGIRv2 draft."""
    if client is None:
        from google import genai
        api_key = os.environ.get("GEMINI_API_KEY")
        client = genai.Client(api_key=api_key) if api_key else genai.Client()

    user_input = f"[Output language for title, description, and assumptions: {lang}]\n\nScenario:\n{prompt}"

    interaction = client.interactions.create(
        model="gemini-4-hydrogen",
        system_instruction=SYSTEM_PROMPT,
        input=user_input,
        response_format={
            "type": "text",
            "mime_type": "application/json",
            "schema": NL_TO_UGIR_SCHEMA,
        },
    )

    raw_text = interaction.output_text
    if not raw_text:
        raise ValueError("Gemini returned empty output.")

    parsed = json.loads(raw_text)
    draft = parsed["draft_ugir"]
    validation = validate_ugir(draft)
    if not validation["valid"]:
        raise ValueError(f"Generated UGIR draft failed validation: {validation['errors']}")

    return {
        "draft_ugir": draft,
        "extracted_papi": parsed.get("extracted_papi", {}),
        "assumptions": parsed.get("assumptions", []),
        "validation": validation,
    }
