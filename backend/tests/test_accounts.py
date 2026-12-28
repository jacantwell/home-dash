from collections.abc import Callable

import httpx
import pytest
import respx
from fastapi.testclient import TestClient

from api.accounts import ACCOUNT_NAME_MAX, CLERK_API, PAGE_SIZE, get_account_name_repo
from api.app import create_app
from api.auth import ClerkVerifier
from api.config import Settings
from tests.conftest import TokenFactory
from tests.fakes import InMemoryAccountNameRepo

Headers = Callable[..., dict[str, str]]

URL = "/api/admin/accounts"
ADMIN, HER = "user_admin", "user_her"
NAME_URL = f"{URL}/user_2abC/name"


def _clerk_user(user_id: str = HER, **overrides: object) -> dict[str, object]:
    return {
        "id": user_id,
        "first_name": None,
        "last_name": None,
        "primary_email_address_id": "idn_2",
        "email_addresses": [
            {"id": "idn_1", "email_address": "old@example.com"},
            {"id": "idn_2", "email_address": "her@example.com"},
        ],
        **overrides,
    }


@pytest.fixture
def settings(settings: Settings) -> Settings:
    return settings.model_copy(
        update={"admin_user_ids": f" {ADMIN}, ,user_other", "clerk_secret_key": "sk_test_x"}
    )


@pytest.fixture
def repo() -> InMemoryAccountNameRepo:
    return InMemoryAccountNameRepo()


@pytest.fixture
def client(
    settings: Settings, verifier: ClerkVerifier, repo: InMemoryAccountNameRepo
) -> TestClient:
    app = create_app(settings, verifier=verifier)
    app.dependency_overrides[get_account_name_repo] = lambda: repo
    return TestClient(app)


@pytest.fixture
def as_user(make_token: TokenFactory) -> Headers:
    return lambda sub=ADMIN: {"Authorization": f"Bearer {make_token(sub=sub)}"}


@pytest.mark.parametrize(
    ("method", "url", "body"),
    [
        pytest.param("GET", URL, None, id="list"),
        pytest.param("PUT", NAME_URL, {"name": "x"}, id="set"),
    ],
)
@pytest.mark.parametrize(
    ("admins", "caller", "expected"),
    [
        pytest.param(ADMIN, None, 401, id="signed-out"),
        pytest.param(ADMIN, HER, 403, id="not-admin"),
        pytest.param("", ADMIN, 403, id="no-admins-set"),
    ],
)
def test_only_admins_get_in(
    settings: Settings,
    verifier: ClerkVerifier,
    as_user: Headers,
    method: str,
    url: str,
    body: dict | None,
    admins: str,
    caller: str | None,
    expected: int,
) -> None:
    # no repo override or Clerk mock: getting past the check would not answer 401/403
    app = create_app(settings.model_copy(update={"admin_user_ids": admins}), verifier=verifier)
    headers = as_user(caller) if caller else {}
    response = TestClient(app).request(method, url, json=body, headers=headers)
    assert response.status_code == expected


@respx.mock
def test_list_joins_emails_and_names(
    client: TestClient, as_user: Headers, repo: InMemoryAccountNameRepo
) -> None:
    route = respx.get(f"{CLERK_API}/users").respond(json=[_clerk_user()])
    repo.set(HER, "Her")
    assert client.get(URL, headers=as_user()).json() == {
        "accounts": [{"id": HER, "email": "her@example.com", "clerk_name": "", "name": "Her"}]
    }
    assert route.calls.last.request.headers["Authorization"] == "Bearer sk_test_x"


@pytest.mark.parametrize(
    ("overrides", "email", "clerk_name"),
    [
        pytest.param({"primary_email_address_id": None}, "old@example.com", "", id="no-primary"),
        pytest.param({"email_addresses": []}, None, "", id="no-email"),
        pytest.param(
            {"first_name": "Ada", "last_name": "L"}, "her@example.com", "Ada L", id="named"
        ),
    ],
)
@respx.mock
def test_clerk_user_shapes(
    client: TestClient, as_user: Headers, overrides: dict, email: str | None, clerk_name: str
) -> None:
    respx.get(f"{CLERK_API}/users").respond(json=[_clerk_user(**overrides)])
    [account] = client.get(URL, headers=as_user()).json()["accounts"]
    assert (account["email"], account["clerk_name"], account["name"]) == (email, clerk_name, None)


@respx.mock
def test_list_reads_every_page(client: TestClient, as_user: Headers) -> None:
    pages = [[_clerk_user(f"user_{i}") for i in range(PAGE_SIZE)], [_clerk_user("user_last")]]
    route = respx.get(f"{CLERK_API}/users").mock(
        side_effect=[httpx.Response(200, json=page) for page in pages]
    )
    assert len(client.get(URL, headers=as_user()).json()["accounts"]) == PAGE_SIZE + 1
    assert [c.request.url.params["offset"] for c in route.calls] == ["0", str(PAGE_SIZE)]


@pytest.mark.parametrize(
    "reply",
    [
        pytest.param({"status_code": 401}, id="bad-key"),
        pytest.param({"json": {"errors": []}}, id="odd-body"),
    ],
)
@respx.mock
def test_clerk_failure_is_502(client: TestClient, as_user: Headers, reply: dict) -> None:
    respx.get(f"{CLERK_API}/users").respond(**reply)
    assert client.get(URL, headers=as_user()).status_code == 502


def test_missing_secret_is_503(
    settings: Settings, verifier: ClerkVerifier, as_user: Headers
) -> None:
    app = create_app(settings.model_copy(update={"clerk_secret_key": ""}), verifier=verifier)
    assert TestClient(app).get(URL, headers=as_user()).status_code == 503


@pytest.mark.parametrize(
    ("sent", "stored"),
    [
        pytest.param("  Big   Dave ", "Big Dave", id="squashed"),
        pytest.param("x" * ACCOUNT_NAME_MAX, "x" * ACCOUNT_NAME_MAX, id="longest"),
        pytest.param("   ", None, id="blank-clears"),
    ],
)
def test_set_name(
    client: TestClient,
    as_user: Headers,
    repo: InMemoryAccountNameRepo,
    sent: str,
    stored: str | None,
) -> None:
    repo.set("user_2abC", "Old")
    response = client.put(NAME_URL, json={"name": sent}, headers=as_user())
    assert response.json() == {"name": stored}
    assert repo.all().get("user_2abC") == stored


@pytest.mark.parametrize(
    ("url", "body"),
    [
        pytest.param(NAME_URL, {"name": "x" * (ACCOUNT_NAME_MAX + 1)}, id="too-long"),
        pytest.param(NAME_URL, {}, id="no-name"),
        pytest.param(f"{URL}/nope/name", {"name": "x"}, id="not-a-user-id"),
    ],
)
def test_set_name_rejects(client: TestClient, as_user: Headers, url: str, body: dict) -> None:
    assert client.put(url, json=body, headers=as_user()).status_code == 422
