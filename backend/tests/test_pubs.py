from collections.abc import Callable
from uuid import UUID, uuid4

import pytest
from fastapi.testclient import TestClient

from api.app import create_app
from api.auth import ClerkVerifier
from api.config import Settings
from api.pubs import ADDRESS_MAX, CATEGORIES, ICONS, NAME_MAX, NOTE_MAX, get_pub_repo
from tests.conftest import TokenFactory
from tests.fakes import InMemoryPubRepo

Headers = Callable[[str], dict[str, str]]

URL = "/api/pubs"
ME, HER, ADMIN = "user_me", "user_her", "user_admin"
PUB = {"name": "The Prospect of Whitby", "lat": 51.507, "lng": -0.051, "osm_ref": "node/123"}
SCORES = {"beer": 7.5, "aesthetic": 10}


@pytest.fixture
def repo() -> InMemoryPubRepo:
    return InMemoryPubRepo()


@pytest.fixture
def client(settings: Settings, verifier: ClerkVerifier, repo: InMemoryPubRepo) -> TestClient:
    app = create_app(settings.model_copy(update={"admin_user_ids": ADMIN}), verifier=verifier)
    app.dependency_overrides[get_pub_repo] = lambda: repo
    return TestClient(app)


@pytest.fixture
def as_user(make_token: TokenFactory) -> Headers:
    def _headers(sub: str = ME) -> dict[str, str]:
        return {"Authorization": f"Bearer {make_token(sub=sub, name=sub.removeprefix('user_'))}"}

    return _headers


def _pub(repo: InMemoryPubRepo, owner: str = ME, osm_ref: str | None = None) -> UUID:
    return repo.create(
        name="The Mayflower",
        address=None,
        lat=51.5,
        lng=-0.05,
        osm_ref=osm_ref,
        clerk_user_id=owner,
        added_by_name=owner,
    ).id


def _rating_url(pub_id: UUID) -> str:
    return f"{URL}/{pub_id}/rating"


# --- auth -----------------------------------------------------------------------


def test_list_is_public(client: TestClient) -> None:
    assert client.get(URL).json() == {"pubs": []}


def test_list_rejects_a_bad_token(client: TestClient, make_token: TokenFactory) -> None:
    headers = {"Authorization": f"Bearer {make_token(exp_delta=-120)}"}
    assert client.get(URL, headers=headers).status_code == 401


@pytest.mark.parametrize(
    ("method", "path", "body"),
    [
        pytest.param("POST", URL, PUB, id="create"),
        pytest.param("PUT", f"{URL}/{uuid4()}/rating", {"scores": SCORES}, id="rate"),
        pytest.param("PUT", f"{URL}/{uuid4()}/icon", {"icon": "pie"}, id="icon"),
        pytest.param("DELETE", f"{URL}/{uuid4()}", None, id="delete"),
    ],
)
def test_writes_need_a_token(
    client: TestClient, repo: InMemoryPubRepo, method: str, path: str, body: dict | None
) -> None:
    assert client.request(method, path, json=body).status_code == 401
    assert repo.pubs == {}


# --- create -----------------------------------------------------------------------


def test_create_returns_the_pub(client: TestClient, as_user: Headers) -> None:
    body = {**PUB, "name": "  The  Prospect of Whitby ", "address": "57 Wapping Wall"}
    response = client.post(URL, json=body, headers=as_user())
    assert response.status_code == 201
    pub = response.json()
    assert pub["name"] == "The Prospect of Whitby"
    assert pub["address"] == "57 Wapping Wall"
    assert pub["added_by_name"] == "me"
    assert pub["deletable"] is False
    assert pub["ratings"] == []
    assert "clerk_user_id" not in pub


def test_create_without_osm_ref(client: TestClient, as_user: Headers) -> None:
    body = {"name": "Garden party", "lat": 51.5, "lng": -0.1}
    assert client.post(URL, json=body, headers=as_user()).json()["osm_ref"] is None


@pytest.mark.parametrize(
    "body",
    [
        pytest.param({}, id="empty"),
        pytest.param({**PUB, "name": "   "}, id="blank-name"),
        pytest.param({**PUB, "name": "x" * (NAME_MAX + 1)}, id="long-name"),
        pytest.param({**PUB, "address": "x" * (ADDRESS_MAX + 1)}, id="long-address"),
        pytest.param({**PUB, "lat": 91}, id="lat-high"),
        pytest.param({**PUB, "lng": -181}, id="lng-low"),
        pytest.param({**PUB, "osm_ref": "node/abc"}, id="bad-osm-ref"),
        pytest.param({**PUB, "osm_ref": "pub/1"}, id="bad-osm-kind"),
    ],
)
def test_create_rejects_bad_body(
    client: TestClient, as_user: Headers, repo: InMemoryPubRepo, body: dict
) -> None:
    assert client.post(URL, json=body, headers=as_user()).status_code == 422
    assert repo.pubs == {}


def test_same_osm_pub_twice_is_409(
    client: TestClient, as_user: Headers, repo: InMemoryPubRepo
) -> None:
    assert client.post(URL, json=PUB, headers=as_user()).status_code == 201
    response = client.post(URL, json=PUB, headers=as_user(HER))
    assert response.status_code == 409
    assert "already on the map" in response.json()["detail"]
    assert len(repo.pubs) == 1


# --- rating -----------------------------------------------------------------------


def test_rate_returns_pub_with_my_rating(
    client: TestClient, as_user: Headers, repo: InMemoryPubRepo
) -> None:
    pub_id = _pub(repo)
    body = {"scores": SCORES, "note": "  great river view  "}
    response = client.put(_rating_url(pub_id), json=body, headers=as_user())
    assert response.status_code == 200
    [rating] = response.json()["ratings"]
    assert rating["scores"] == SCORES
    assert rating["note"] == "great river view"
    assert rating["rater_name"] == "me"
    assert rating["mine"] is True


def test_rating_again_replaces_mine_and_keeps_hers(
    client: TestClient, as_user: Headers, repo: InMemoryPubRepo
) -> None:
    pub_id = _pub(repo)
    client.put(_rating_url(pub_id), json={"scores": {"beer": 2}}, headers=as_user(HER))
    client.put(_rating_url(pub_id), json={"scores": {"beer": 3}}, headers=as_user())
    client.put(_rating_url(pub_id), json={"scores": {"beer": 5}}, headers=as_user())
    ratings = client.get(URL, headers=as_user()).json()["pubs"][0]["ratings"]
    assert {(r["rater_name"], r["scores"]["beer"], r["mine"]) for r in ratings} == {
        ("her", 2, False),
        ("me", 5, True),
    }


@pytest.mark.parametrize("category", CATEGORIES)
@pytest.mark.parametrize("score", [1, 7.5, 10])
def test_rate_accepts_every_category(
    client: TestClient, as_user: Headers, repo: InMemoryPubRepo, category: str, score: float
) -> None:
    body = {"scores": {category: score}}
    assert client.put(_rating_url(_pub(repo)), json=body, headers=as_user()).status_code == 200


@pytest.mark.parametrize(
    "body",
    [
        pytest.param({}, id="no-scores"),
        pytest.param({"scores": {}}, id="empty-scores"),
        pytest.param({"scores": {"beer": 0.5}}, id="too-low"),
        pytest.param({"scores": {"beer": 10.5}}, id="too-high"),
        pytest.param({"scores": {"beer": 7.25}}, id="quarter-point"),
        pytest.param({"scores": {"beer": "4"}}, id="string-score"),
        pytest.param({"scores": {"beer": True}}, id="bool-score"),
        pytest.param({"scores": {"crisps": 4}}, id="unknown-category"),
        pytest.param({"scores": {"pint": 4}}, id="retired-category"),
        pytest.param({"scores": SCORES, "note": "x" * (NOTE_MAX + 1)}, id="long-note"),
    ],
)
def test_rate_rejects_bad_body(
    client: TestClient, as_user: Headers, repo: InMemoryPubRepo, body: dict
) -> None:
    pub_id = _pub(repo)
    assert client.put(_rating_url(pub_id), json=body, headers=as_user()).status_code == 422
    assert repo.pubs[pub_id].ratings == []


def test_rate_missing_pub_is_404(client: TestClient, as_user: Headers) -> None:
    body = {"scores": SCORES}
    assert client.put(_rating_url(uuid4()), json=body, headers=as_user()).status_code == 404


# --- icon -------------------------------------------------------------------------


@pytest.mark.parametrize("icon", ICONS)
def test_anyone_signed_in_can_set_the_icon(
    client: TestClient, as_user: Headers, repo: InMemoryPubRepo, icon: str
) -> None:
    pub_id = _pub(repo, owner=ME)
    assert client.get(URL).json()["pubs"][0]["icon"] is None
    response = client.put(f"{URL}/{pub_id}/icon", json={"icon": icon}, headers=as_user(HER))
    assert response.status_code == 200
    assert response.json()["icon"] == icon
    assert client.get(URL).json()["pubs"][0]["icon"] == icon


@pytest.mark.parametrize("body", [{}, {"icon": None}, {"icon": "owl"}, {"icon": "<svg>"}])
def test_icon_rejects_bad_body(
    client: TestClient, as_user: Headers, repo: InMemoryPubRepo, body: dict
) -> None:
    pub_id = _pub(repo)
    assert client.put(f"{URL}/{pub_id}/icon", json=body, headers=as_user()).status_code == 422
    assert repo.pubs[pub_id].icon is None


def test_icon_on_missing_pub_is_404(client: TestClient, as_user: Headers) -> None:
    response = client.put(f"{URL}/{uuid4()}/icon", json={"icon": "pie"}, headers=as_user())
    assert response.status_code == 404


# --- listing ----------------------------------------------------------------------


def test_list_newest_first(client: TestClient, repo: InMemoryPubRepo) -> None:
    first, second = _pub(repo), _pub(repo)
    ids = [p["id"] for p in client.get(URL).json()["pubs"]]
    assert ids == [str(second), str(first)]


@pytest.mark.parametrize(
    ("caller", "mine", "deletable"),
    [
        pytest.param(None, False, False, id="anonymous"),
        pytest.param(ME, True, False, id="owner"),
        pytest.param(ADMIN, False, True, id="admin"),
        pytest.param(HER, False, False, id="someone-else"),
    ],
)
def test_list_flags_depend_on_caller(
    client: TestClient,
    as_user: Headers,
    repo: InMemoryPubRepo,
    caller: str | None,
    mine: bool,
    deletable: bool,
) -> None:
    pub_id = _pub(repo, owner=ME)
    repo.rate(pub_id=pub_id, clerk_user_id=ME, rater_name="me", scores=SCORES, note=None)
    headers = as_user(caller) if caller else {}
    [pub] = client.get(URL, headers=headers).json()["pubs"]
    assert pub["deletable"] is deletable
    assert pub["ratings"][0]["mine"] is mine


# --- delete -----------------------------------------------------------------------


def test_admin_can_delete_any_pub(
    client: TestClient, as_user: Headers, repo: InMemoryPubRepo
) -> None:
    pub_id = _pub(repo, owner=ME)
    assert client.delete(f"{URL}/{pub_id}", headers=as_user(ADMIN)).status_code == 204
    assert repo.pubs == {}


@pytest.mark.parametrize("caller", [ME, HER])
def test_non_admin_cannot_delete(
    client: TestClient, as_user: Headers, repo: InMemoryPubRepo, caller: str
) -> None:
    pub_id = _pub(repo, owner=ME)
    assert client.delete(f"{URL}/{pub_id}", headers=as_user(caller)).status_code == 403
    assert pub_id in repo.pubs


def test_delete_missing_is_404(client: TestClient, as_user: Headers) -> None:
    assert client.delete(f"{URL}/{uuid4()}", headers=as_user(ADMIN)).status_code == 404
