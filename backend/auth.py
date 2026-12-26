"""Authentication, password hashing, token signing, and RBAC helpers."""

import base64
import hashlib
import hmac
import json
import os
import time
from typing import Any, Dict, Optional

DEFAULT_JWT_SECRET = os.environ.get("JWT_SECRET", "precious-metal-erp-dev-secret-2026")
TOKEN_TTL_SECONDS = 7 * 24 * 3600
PBKDF2_ITERATIONS = 120000

BOSS_PERMISSIONS: Dict[str, Any] = {
    "view_scope": "all",
    "can_view_cost_strategy": True,
    "can_record_payment": True,
    "can_export": True,
    "can_delete": True,
}

DEFAULT_SALES_PERMISSIONS: Dict[str, Any] = {
    "view_scope": "own",
    "can_view_cost_strategy": False,
    "can_record_payment": True,
    "can_export": False,
    "can_delete": False,
}


def _b64url_encode(data: bytes) -> str:
    return base64.urlsafe_b64encode(data).rstrip(b"=").decode("ascii")


def _b64url_decode(segment: str) -> bytes:
    padding = "=" * ((4 - len(segment) % 4) % 4)
    return base64.urlsafe_b64decode(segment + padding)


def hash_password(password: str, iterations: int = PBKDF2_ITERATIONS) -> str:
    """Hash a password with PBKDF2-HMAC-SHA256 and a random 16-byte salt."""
    if not isinstance(password, str) or not password:
        raise ValueError("Password must be a non-empty string")
    salt = os.urandom(16)
    dk = hashlib.pbkdf2_hmac("sha256", password.encode("utf-8"), salt, iterations)
    return f"pbkdf2_sha256${iterations}${salt.hex()}${dk.hex()}"


def verify_password(password: str, stored_hash: str) -> bool:
    """Verify a plaintext password against a PBKDF2-HMAC-SHA256 hash."""
    if not password or not stored_hash:
        return False
    try:
        algo, iter_str, salt_hex, dk_hex = stored_hash.split("$", 3)
        if algo != "pbkdf2_sha256":
            return False
        iterations = int(iter_str)
        salt = bytes.fromhex(salt_hex)
        expected_dk = bytes.fromhex(dk_hex)
        computed_dk = hashlib.pbkdf2_hmac(
            "sha256", password.encode("utf-8"), salt, iterations
        )
        return hmac.compare_digest(computed_dk, expected_dk)
    except Exception:
        return False


def create_token(
    user: Dict[str, Any],
    ttl_seconds: int = TOKEN_TTL_SECONDS,
    secret: Optional[str] = None,
) -> str:
    """Sign an HMAC-SHA256 JWT-compatible token for the authenticated user."""
    key = (secret or os.environ.get("JWT_SECRET") or DEFAULT_JWT_SECRET).encode("utf-8")
    now = int(time.time())
    header = {"alg": "HS256", "typ": "JWT"}
    payload = {
        "sub": user["id"],
        "tid": user["tenant_id"],
        "role": user["role"],
        "username": user.get("username", ""),
        "iat": now,
        "exp": now + int(ttl_seconds),
    }
    h_b64 = _b64url_encode(json.dumps(header, separators=(",", ":")).encode("utf-8"))
    p_b64 = _b64url_encode(json.dumps(payload, separators=(",", ":")).encode("utf-8"))
    signing_input = f"{h_b64}.{p_b64}".encode("ascii")
    sig = hmac.new(key, signing_input, hashlib.sha256).digest()
    return f"{h_b64}.{p_b64}.{_b64url_encode(sig)}"


def verify_token(token: str, secret: Optional[str] = None) -> Optional[Dict[str, Any]]:
    """Verify an HMAC-SHA256 token and return its payload, or None if invalid/expired."""
    if not token or not isinstance(token, str):
        return None
    parts = token.strip().split(".")
    if len(parts) != 3:
        return None
    h_b64, p_b64, sig_b64 = parts
    key = (secret or os.environ.get("JWT_SECRET") or DEFAULT_JWT_SECRET).encode("utf-8")
    try:
        signing_input = f"{h_b64}.{p_b64}".encode("ascii")
        expected_sig = hmac.new(key, signing_input, hashlib.sha256).digest()
        actual_sig = _b64url_decode(sig_b64)
        if not hmac.compare_digest(expected_sig, actual_sig):
            return None
        payload = json.loads(_b64url_decode(p_b64).decode("utf-8"))
        if int(payload.get("exp", 0)) < int(time.time()):
            return None
        if not payload.get("sub") or not payload.get("tid"):
            return None
        return payload
    except Exception:
        return None


def extract_bearer_token(auth_header: Optional[str]) -> Optional[str]:
    if not auth_header:
        return None
    parts = auth_header.strip().split(" ", 1)
    if len(parts) == 2 and parts[0].lower() == "bearer":
        return parts[1].strip()
    return auth_header.strip()


def normalize_permissions(role: str, raw_perms: Any = None) -> Dict[str, Any]:
    """Return normalized permissions dict for a role."""
    if role == "boss":
        return dict(BOSS_PERMISSIONS)
    parsed: Dict[str, Any] = {}
    if isinstance(raw_perms, str):
        try:
            parsed = json.loads(raw_perms) or {}
        except Exception:
            parsed = {}
    elif isinstance(raw_perms, dict):
        parsed = dict(raw_perms)

    perms = dict(DEFAULT_SALES_PERMISSIONS)
    view_scope = parsed.get("view_scope", perms["view_scope"])
    perms["view_scope"] = "store" if view_scope == "store" else "own"
    for key in ("can_view_cost_strategy", "can_record_payment", "can_export", "can_delete"):
        if key in parsed:
            perms[key] = bool(parsed[key])
    # Sales users are strictly forbidden from deleting historical records per contract
    perms["can_delete"] = False
    return perms


def sanitize_user(row: Any) -> Dict[str, Any]:
    """Convert a DB user row or dict into an API-safe dict (without password_hash)."""
    d = dict(row)
    role = d.get("role", "sales")
    perms_raw = d.get("permissions") if "permissions" in d else d.get("permissions_json")
    return {
        "id": d["id"],
        "tenant_id": d["tenant_id"],
        "store_id": d.get("store_id") or "",
        "username": d["username"],
        "display_name": d.get("display_name") or d["username"],
        "phone": d.get("phone") or "",
        "role": role,
        "permissions": normalize_permissions(role, perms_raw),
        "status": d.get("status", "active"),
        "version": int(d.get("version", 1)),
        "updated_at": d.get("updated_at", ""),
    }


def is_boss(user: Dict[str, Any]) -> bool:
    return bool(user and user.get("role") == "boss")


def effective_permissions(user: Dict[str, Any]) -> Dict[str, Any]:
    if not user:
        return dict(DEFAULT_SALES_PERMISSIONS)
    return normalize_permissions(user.get("role", "sales"), user.get("permissions"))


def can_view_record(user: Dict[str, Any], record: Dict[str, Any]) -> bool:
    if not user or not record:
        return False
    if record.get("tenant_id") != user.get("tenant_id"):
        return False
    if is_boss(user):
        return True
    perms = effective_permissions(user)
    if perms.get("view_scope") == "store":
        return bool(user.get("store_id")) and record.get("store_id") == user.get("store_id")
    return record.get("salesperson_id") == user.get("id")


def can_edit_record(user: Dict[str, Any], record: Dict[str, Any]) -> bool:
    if not user or not record:
        return False
    if record.get("tenant_id") != user.get("tenant_id"):
        return False
    if is_boss(user):
        return True
    if record.get("salesperson_id") != user.get("id"):
        return False
    return record.get("settle_status") != "已结清"
