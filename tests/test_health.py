from fastapi.testclient import TestClient

from app.main import app

client = TestClient(app)


def test_liveness_endpoint_reports_process_alive() -> None:
    response = client.get("/health/live")

    assert response.status_code == 200
    assert response.json() == {"status": "ok"}


def test_readiness_endpoint_stays_closed_until_dependencies_are_wired() -> None:
    response = client.get("/health/ready")

    assert response.status_code == 503
    assert response.json() == {
        "status": "not_ready",
        "checks": {"database": "not_configured"},
    }
