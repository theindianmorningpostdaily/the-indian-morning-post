"""Supabase Storage: keeps generated article images in one public bucket."""
from __future__ import annotations

import requests

from config import SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY

BUCKET = "article-images"
_BASE = f"{SUPABASE_URL}/storage/v1"


def _auth() -> dict:
    return {
        "apikey": SUPABASE_SERVICE_ROLE_KEY,
        "Authorization": f"Bearer {SUPABASE_SERVICE_ROLE_KEY}",
    }


def _ensure_bucket() -> None:
    """Create the public bucket the first time it is needed."""
    if requests.get(f"{_BASE}/bucket/{BUCKET}", headers=_auth(), timeout=30).ok:
        return
    resp = requests.post(
        f"{_BASE}/bucket",
        headers=_auth(),
        json={"id": BUCKET, "name": BUCKET, "public": True},
        timeout=30,
    )
    if not resp.ok:
        raise RuntimeError(f"create bucket {resp.status_code}: {resp.text[:200]}")


def upload_image(path: str, data: bytes) -> str:
    """Store a JPEG and return its public URL."""
    _ensure_bucket()
    resp = requests.post(
        f"{_BASE}/object/{BUCKET}/{path}",
        headers={
            **_auth(),
            "Content-Type": "image/jpeg",
            "Cache-Control": "max-age=31536000",
            "x-upsert": "true",
        },
        data=data,
        timeout=60,
    )
    if not resp.ok:
        raise RuntimeError(f"upload {resp.status_code}: {resp.text[:200]}")
    return f"{_BASE}/object/public/{BUCKET}/{path}"
