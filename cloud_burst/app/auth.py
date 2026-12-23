"""Supabase JWT Bearer token verification for Tier 2 Cloud Burst endpoints."""

from __future__ import annotations

import os
from typing import Any

from fastapi import Header, HTTPException
import jwt


def get_jwt_secret() -> str:
    return os.environ.get("SUPABASE_JWT_SECRET", "")


async def verify_supabase_jwt(authorization: str | None = Header(default=None)) -> dict[str, Any]:
    """Validate Authorization: Bearer <supabase-jwt> using HS256."""
    if not authorization or not authorization.startswith("Bearer "):
        raise HTTPException(status_code=401, detail="Missing or malformed Bearer token.")
    token = authorization.split(" ", 1)[1].strip()
    if not token:
        raise HTTPException(status_code=401, detail="Empty Bearer token.")

    secret = get_jwt_secret()
    if not secret:
        raise HTTPException(status_code=401, detail="Server JWT verification secret is not configured.")

    try:
        payload = jwt.decode(
            token,
            secret,
            algorithms=["HS256"],
            options={"verify_aud": False},
        )
    except jwt.PyJWTError as exc:
        raise HTTPException(status_code=401, detail=f"Invalid Supabase JWT: {exc}") from exc

    if not payload.get("sub"):
        raise HTTPException(status_code=401, detail="JWT missing 'sub' user claim.")
    return payload
