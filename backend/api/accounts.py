from collections.abc import Iterator
from typing import Annotated, Any, Protocol

import httpx
import psycopg
from fastapi import APIRouter, Depends, HTTPException, Path, Request, status
from pydantic import BaseModel, field_validator

from api.auth import Claims, current_user

CLERK_API = "https://api.clerk.com/v1"
TIMEOUT_SECONDS = 5.0
PAGE_SIZE = 100
# Shared with web/src/lib/api.ts.
ACCOUNT_NAME_MAX = 40
USER_ID_PATTERN = r"^user_[A-Za-z0-9]+$"

router = APIRouter(prefix="/api/admin")


def get_admins(request: Request) -> frozenset[str]:
    return request.app.state.settings.admins


def require_admin(
    claims: Annotated[Claims, Depends(current_user)],
    admins: Annotated[frozenset[str], Depends(get_admins)],
) -> Claims:
    if claims["sub"] not in admins:
        raise HTTPException(status.HTTP_403_FORBIDDEN, "admins only")
    return claims


# --- Clerk ---


class ClerkUser(BaseModel):
    id: str
    email: str | None
    clerk_name: str


class ClerkError(Exception):
    pass


def user_from_clerk(item: dict[str, Any]) -> ClerkUser:
    emails = {e["id"]: e["email_address"] for e in item.get("email_addresses") or []}
    primary = emails.get(item.get("primary_email_address_id"))
    return ClerkUser(
        id=item["id"],
        email=primary or next(iter(emails.values()), None),
        clerk_name=" ".join(filter(None, (item.get("first_name"), item.get("last_name")))),
    )


class ClerkDirectory:
    def __init__(self, secret_key: str) -> None:
        self._headers = {"Authorization": f"Bearer {secret_key}"}

    def list(self) -> list[ClerkUser]:
        users: list[ClerkUser] = []
        try:
            with httpx.Client(headers=self._headers, timeout=TIMEOUT_SECONDS) as http:
                while True:
                    params = {"limit": PAGE_SIZE, "offset": len(users), "order_by": "created_at"}
                    page = http.get(f"{CLERK_API}/users", params=params).raise_for_status().json()
                    users += [user_from_clerk(item) for item in page]
                    if len(page) < PAGE_SIZE:
                        return users
        except (httpx.HTTPError, ValueError, KeyError, TypeError, AttributeError) as exc:
            raise ClerkError("could not list accounts") from exc


def get_directory(request: Request) -> ClerkDirectory:
    secret_key: str = request.app.state.settings.clerk_secret_key
    if not secret_key:
        raise HTTPException(
            status.HTTP_503_SERVICE_UNAVAILABLE, "CLERK_SECRET_KEY is not configured"
        )
    return ClerkDirectory(secret_key)


# --- storage ---


class AccountNameRepo(Protocol):
    def all(self) -> dict[str, str]: ...

    def set(self, clerk_user_id: str, name: str) -> None: ...

    def clear(self, clerk_user_id: str) -> None: ...


class PostgresAccountNameRepo:
    def __init__(self, conn: psycopg.Connection) -> None:
        self._conn = conn

    def all(self) -> dict[str, str]:
        return dict(self._conn.execute("SELECT clerk_user_id, name FROM account_names").fetchall())

    def set(self, clerk_user_id: str, name: str) -> None:
        self._conn.execute(
            """
            INSERT INTO account_names (clerk_user_id, name) VALUES (%s, %s)
            ON CONFLICT (clerk_user_id) DO UPDATE SET name = EXCLUDED.name, updated_at = now()
            """,
            (clerk_user_id, name),
        )

    def clear(self, clerk_user_id: str) -> None:
        self._conn.execute("DELETE FROM account_names WHERE clerk_user_id = %s", (clerk_user_id,))


def get_account_name_repo(request: Request) -> Iterator[AccountNameRepo]:
    database_url: str = request.app.state.settings.database_url
    if not database_url:
        raise HTTPException(status.HTTP_503_SERVICE_UNAVAILABLE, "DATABASE_URL is not configured")
    with psycopg.connect(database_url) as conn:
        yield PostgresAccountNameRepo(conn)


# --- API ---


class Account(ClerkUser):
    # what the admin called them; null falls back to the name on each row
    name: str | None


class AccountList(BaseModel):
    accounts: list[Account]


class NameIn(BaseModel):
    name: str

    @field_validator("name")
    @classmethod
    def _normalise(cls, value: str) -> str:
        value = " ".join(value.split())
        if len(value) > ACCOUNT_NAME_MAX:
            raise ValueError(f"name must be at most {ACCOUNT_NAME_MAX} characters")
        return value


class NameOut(BaseModel):
    name: str | None


# `require_admin` comes first, so nobody else reaches Clerk or the database
@router.get("/accounts", response_model=AccountList)
def list_accounts(
    claims: Annotated[Claims, Depends(require_admin)],
    directory: Annotated[ClerkDirectory, Depends(get_directory)],
    repo: Annotated[AccountNameRepo, Depends(get_account_name_repo)],
) -> AccountList:
    try:
        users = directory.list()
    except ClerkError as exc:
        raise HTTPException(status.HTTP_502_BAD_GATEWAY, str(exc)) from exc
    names = repo.all()
    return AccountList(accounts=[Account(**u.model_dump(), name=names.get(u.id)) for u in users])


@router.put("/accounts/{user_id}/name", response_model=NameOut)
def set_account_name(
    user_id: Annotated[str, Path(pattern=USER_ID_PATTERN)],
    body: NameIn,
    claims: Annotated[Claims, Depends(require_admin)],
    repo: Annotated[AccountNameRepo, Depends(get_account_name_repo)],
) -> NameOut:
    if body.name:
        repo.set(user_id, body.name)
    else:
        repo.clear(user_id)
    return NameOut(name=body.name or None)
