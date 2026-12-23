"""Exact rational utilities and lightweight UGIR v2.0 dataclass/dict helpers.

Pure Python (stdlib fractions + math) with zero C++ dependencies so the exact
same module executes inside Pyodide WebAssembly and CPython CI/Cloud Run.
"""

from __future__ import annotations

from fractions import Fraction
import math
import re
from typing import Any

RATIONAL_RE = re.compile(r"^[+-]?(?:\d+\s*/\s*[+-]?\d+|\d+(?:\.\d+)?|\.\d+)$")


def parse_rational(value: str | int | Fraction) -> Fraction:
    """Parse an exact integer, decimal string, or fraction string into Fraction."""
    if isinstance(value, Fraction):
        return value
    if isinstance(value, bool):
        raise ValueError(f"Boolean is not a valid rational: {value!r}")
    if isinstance(value, int):
        return Fraction(value)
    if isinstance(value, float):
        if not math.isfinite(value):
            raise ValueError(f"Non-finite float is not a valid rational: {value!r}")
        return Fraction(str(value))
    if not isinstance(value, str):
        raise ValueError(f"Expected rational string, got {type(value).__name__}")
    s = value.strip().replace(" ", "")
    if not s or not RATIONAL_RE.match(s):
        raise ValueError(f"Invalid exact rational string: {value!r}")
    if "/" in s:
        num_s, den_s = s.split("/", 1)
        den = int(den_s)
        if den == 0:
            raise ValueError(f"Division by zero in rational string: {value!r}")
        return Fraction(int(num_s), den)
    return Fraction(s)


def frac_to_str(f: Fraction) -> str:
    """Emit canonical improper rational string ('8/5', '9/17', '0', '-2')."""
    if f.denominator == 1:
        return str(f.numerator)
    return f"{f.numerator}/{f.denominator}"


def rationalize_float(x: float, max_denominator: int = 1_000_000, tol: float = 1e-9) -> Fraction:
    """Recover an exact Fraction from an LP float via limit_denominator."""
    if not math.isfinite(x):
        raise ValueError(f"Cannot rationalize non-finite float: {x!r}")
    if abs(x) < 1e-12:
        return Fraction(0)
    if abs(x - round(x)) < 1e-10:
        return Fraction(int(round(x)))
    cand = Fraction(x).limit_denominator(max_denominator)
    if abs(float(cand) - x) <= tol:
        return cand
    return Fraction(x).limit_denominator(max_denominator)


def format_frac_latex(val: str | Fraction) -> str:
    """Render exact fraction string as LaTeX."""
    f = val if isinstance(val, Fraction) else parse_rational(val)
    if f.denominator == 1:
        return str(f.numerator)
    if f.numerator < 0:
        return f"-\\frac{{{-f.numerator}}}{{{f.denominator}}}"
    return f"\\frac{{{f.numerator}}}{{{f.denominator}}}"


def get_normal_matrix(ugir: dict[str, Any]) -> list[list[list[str]]]:
    """Return 2-player matrix[row][col][player] of rational strings."""
    normal = ugir.get("normal")
    if not normal:
        raise ValueError("UGIR has no 'normal' form definition.")
    mat = normal.get("matrix")
    if mat:
        return mat
    flat = normal.get("payoffs_flat")
    actions = normal.get("actions", [])
    if flat and len(actions) == 2:
        m = len(actions[0])
        n = len(actions[1])
        return [[flat[i * n + j] for j in range(n)] for i in range(m)]
    raise ValueError("Normal form matrix missing or >2 players (use payoffs_flat).")


def coalition_key(players: list[str] | tuple[str, ...] | set[str]) -> str:
    """Canonical sorted comma-joined coalition key; empty set is ''."""
    return ",".join(sorted(players))


def get_payoff_vector_nd(ugir: dict[str, Any], action_indices: tuple[int, ...]) -> list[str]:
    """Fetch payoff vector for an N-player pure action profile."""
    normal = ugir.get("normal")
    if not normal:
        raise ValueError("UGIR has no 'normal' form.")
    actions = normal["actions"]
    flat = normal.get("payoffs_flat")
    if flat:
        idx = 0
        for p, a_idx in enumerate(action_indices):
            stride = 1
            for q in range(p + 1, len(action_indices)):
                stride *= len(actions[q])
            idx += a_idx * stride
        return flat[idx]
    mat = normal.get("matrix")
    if mat and len(action_indices) == 2:
        return mat[action_indices[0]][action_indices[1]]
    raise ValueError("Cannot index payoff vector.")
