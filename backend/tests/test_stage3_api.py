import io

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, event
from sqlalchemy.orm import sessionmaker

from app.core.config import settings
from app.db.models import Edge, Incident
from app.db.seed import seed_database
from app.db.session import Base, get_db
from app.main import app


@pytest.fixture()
def api_client(tmp_path, monkeypatch):
    db_path = tmp_path / "test_nalanet.db"
    upload_dir = tmp_path / "uploads"
    upload_dir.mkdir(parents=True, exist_ok=True)
    monkeypatch.setattr(settings, "upload_dir", str(upload_dir))

    engine = create_engine(
        f"sqlite:///{db_path.as_posix()}",
        connect_args={"check_same_thread": False},
        future=True,
    )

    @event.listens_for(engine, "connect")
    def _fk_on(dbapi_conn, _rec):
        cursor = dbapi_conn.cursor()
        cursor.execute("PRAGMA foreign_keys=ON;")
        cursor.close()

    Base.metadata.create_all(bind=engine)
    TestingSession = sessionmaker(bind=engine, autoflush=False, autocommit=False)

    with TestingSession() as seed_session:
        seed_database(seed_session)

    def _override_get_db():
        db = TestingSession()
        try:
            yield db
        finally:
            db.close()

    app.dependency_overrides[get_db] = _override_get_db
    try:
        with TestClient(app) as client:
            yield client, TestingSession
    finally:
        app.dependency_overrides.clear()
        engine.dispose()


def test_dashboard_summary(api_client):
    client, _ = api_client
    res = client.get("/api/v1/dashboard/summary")
    assert res.status_code == 200
    body = res.json()
    assert body["data_source"] == "synthetic_demo"
    assert body["metrics"]["total_zones"] == 3
    assert body["metrics"]["total_nodes"] == 24
    assert body["metrics"]["total_edges"] == 30
    assert body["metrics"]["total_incidents"] == 14
    assert body["metrics"]["disconnected_nodes_structural"] == 2
    assert body["metrics"]["disconnected_nodes_operational"] == 13
    assert len(body["critical_assets"]) == 6
    assert len(body["recent_incidents"]) == 5
    assert "combined" in body["risk_distribution"]
    assert len(body["zone_summary"]) == 3


def test_zones_and_network_geojson(api_client):
    client, _ = api_client

    zones_res = client.get("/api/v1/zones")
    assert zones_res.status_code == 200
    zones = zones_res.json()["items"]
    assert len(zones) == 3

    geojson_res = client.get("/api/v1/network/geojson")
    assert geojson_res.status_code == 200
    geo = geojson_res.json()
    assert geo["type"] == "FeatureCollection"
    assert geo["metadata"]["data_source"] == "synthetic_demo"
    assert len(geo["features"]) == 54  # 24 nodes + 30 edges

    point_count = sum(1 for f in geo["features"] if f["geometry"]["type"] == "Point")
    line_count = sum(1 for f in geo["features"] if f["geometry"]["type"] == "LineString")
    assert point_count == 24
    assert line_count == 30

    # Zone filter reduces features cleanly
    filtered = client.get(f"/api/v1/network/geojson?zone_id={zones[0]['id']}")
    assert filtered.status_code == 200
    assert len(filtered.json()["features"]) < 54

    # Node detail includes upstream/downstream & risk
    nodes_res = client.get("/api/v1/nodes?page_size=50")
    jn_c1 = next(n for n in nodes_res.json()["items"] if n["code"] == "JN-C1")
    detail_res = client.get(f"/api/v1/nodes/{jn_c1['id']}")
    assert detail_res.status_code == 200
    detail = detail_res.json()
    assert detail["node"]["code"] == "JN-C1"
    assert detail["risk"]["level"] == "high"
    assert len(detail["upstream_node_codes"]) > 0


def test_incident_create_filter_resolve_and_evidence(api_client):
    client, _ = api_client
    zone_id = client.get("/api/v1/zones").json()["items"][0]["id"]

    # Create incident
    create_res = client.post(
        "/api/v1/incidents",
        json={
            "title": "Test corner waterlogging report",
            "description": "Integration test report",
            "category": "waterlogging",
            "severity": "high",
            "lat": 18.5250,
            "lng": 73.8550,
            "zone_id": zone_id,
            "reported_by": "QA Inspector",
        },
    )
    assert create_res.status_code == 201
    created = create_res.json()
    assert created["code"].startswith("INC-")
    assert created["status"] == "open"
    assert created["is_synthetic"] is False

    # Filter by category & search
    filtered = client.get("/api/v1/incidents?category=waterlogging&search=Test%20corner")
    assert filtered.status_code == 200
    assert filtered.json()["total"] == 1
    assert filtered.json()["items"][0]["id"] == created["id"]

    # Valid PNG upload
    png_bytes = b"\x89PNG\r\n\x1a\n" + b"0" * 32
    upload_res = client.post(
        f"/api/v1/incidents/{created['id']}/evidence",
        files={"file": ("evidence.png", io.BytesIO(png_bytes), "image/png")},
    )
    assert upload_res.status_code == 200
    assert upload_res.json()["evidence_url"].startswith("/uploads/incidents/")

    # Invalid file extension rejected
    bad_upload = client.post(
        f"/api/v1/incidents/{created['id']}/evidence",
        files={"file": ("bad.txt", io.BytesIO(b"hello"), "text/plain")},
    )
    assert bad_upload.status_code == 400

    # Resolve incident
    resolve_res = client.post(
        f"/api/v1/incidents/{created['id']}/resolve",
        json={"resolution_note": "Cleared by crew."},
    )
    assert resolve_res.status_code == 200
    assert resolve_res.json()["status"] == "resolved"
    assert "[Resolved] Cleared by crew." in resolve_res.json()["evidence_note"]


def test_duplicate_check_without_merging(api_client):
    client, SessionLocal = api_client
    incidents = client.get("/api/v1/incidents?page_size=50").json()["items"]
    inc_001 = next(i for i in incidents if i["code"] == "INC-001")

    dup_res = client.get(f"/api/v1/incidents/{inc_001['id']}/duplicates")
    assert dup_res.status_code == 200
    body = dup_res.json()
    assert body["auto_merged"] is False
    assert body["candidate_count"] >= 1
    assert any(c["candidate_code"] == "INC-002" for c in body["candidates"])

    # Pre-submit check using matching location/time/category
    check_res = client.post(
        "/api/v1/incidents/check-duplicates",
        json={
            "lat": inc_001["lat"],
            "lng": inc_001["lng"],
            "category": inc_001["category"],
            "reported_at": inc_001["reported_at"],
        },
    )
    assert check_res.status_code == 200
    assert check_res.json()["auto_merged"] is False
    assert check_res.json()["candidate_count"] >= 2

    # Confirm zero automatic merges occurred
    with SessionLocal() as db:
        assert db.query(Incident).count() == 14
        assert db.query(Incident).filter(Incident.duplicate_of_id.isnot(None)).count() == 0


def test_risk_rankings_explain_disconnected_and_recompute(api_client):
    client, _ = api_client

    rank_res = client.get("/api/v1/risk/rankings?entity=edge&page_size=10")
    assert rank_res.status_code == 200
    items = rank_res.json()["items"]
    assert items[0]["code"] == "DR-C11"
    assert items[0]["level"] == "critical"

    explain_res = client.get(f"/api/v1/risk/explain/edge/{items[0]['entity_id']}")
    assert explain_res.status_code == 200
    exp = explain_res.json()
    assert exp["code"] == "DR-C11"
    assert set(exp["factors"].keys()) == {"condition", "silt_blockage", "incidents", "catchment_impact"}
    assert len(exp["explanation"]) == 4

    disc_res = client.get("/api/v1/risk/disconnected-segments")
    assert disc_res.status_code == 200
    disc = disc_res.json()
    assert disc["structural"]["node_codes"] == ["IN-N4", "MH-N3"]
    assert disc["operational"]["count"] == 13

    recomp_res = client.post("/api/v1/risk/recompute")
    assert recomp_res.status_code == 201
    assert recomp_res.json()["trigger"] == "manual_recompute"


def test_maintenance_task_workflow_and_completion_evidence(api_client):
    client, _ = api_client
    zone_id = client.get("/api/v1/zones").json()["items"][0]["id"]

    create_res = client.post(
        "/api/v1/tasks",
        json={
            "title": "Clear debris grate",
            "action_type": "clear_blockage",
            "priority": "high",
            "zone_id": zone_id,
        },
    )
    assert create_res.status_code == 201
    task_id = create_res.json()["id"]
    assert create_res.json()["status"] == "planned"

    assign_res = client.patch(
        f"/api/v1/tasks/{task_id}/status",
        json={"status": "assigned", "assigned_team": "Rapid Squad 2"},
    )
    assert assign_res.status_code == 200
    assert assign_res.json()["status"] == "assigned"
    assert assign_res.json()["assigned_team"] == "Rapid Squad 2"

    png_bytes = b"\x89PNG\r\n\x1a\n" + b"1" * 24
    complete_res = client.post(
        f"/api/v1/tasks/{task_id}/complete",
        data={"completion_note": "Verified clear after jetting."},
        files={"file": ("done.png", io.BytesIO(png_bytes), "image/png")},
    )
    assert complete_res.status_code == 200
    completed = complete_res.json()
    assert completed["status"] == "completed"
    assert completed["completed_at"] is not None
    assert completed["completion_evidence_url"].startswith("/uploads/tasks/")


def test_intervention_preview_does_not_mutate_live_network(api_client):
    client, SessionLocal = api_client
    edges = client.get("/api/v1/edges?page_size=50").json()["items"]
    dr_c11 = next(e for e in edges if e["code"] == "DR-C11")

    preview_res = client.post(
        "/api/v1/interventions/preview",
        json={
            "actions": [
                {
                    "action_type": "clear_edge_blockage",
                    "target_id": dr_c11["id"],
                    "target_silt_pct": 10.0,
                }
            ]
        },
    )
    assert preview_res.status_code == 200
    preview = preview_res.json()
    assert preview["preview_only"] is True
    assert preview["delta"]["reconnected_nodes"] == 11
    assert preview["delta"]["avg_edge_risk_delta"] < 0

    save_res = client.post(
        "/api/v1/interventions",
        json={
            "name": "API Preview Scenario",
            "description": "Saved preview only",
            "actions": [
                {
                    "action_type": "clear_edge_blockage",
                    "target_id": dr_c11["id"],
                    "target_silt_pct": 10.0,
                }
            ],
        },
    )
    assert save_res.status_code == 201
    saved = save_res.json()
    assert saved["status"] == "preview"
    assert saved["preview_only"] is True

    # Confirm live DB edge DR-C11 is untouched
    with SessionLocal() as db:
        live_edge = db.query(Edge).filter(Edge.id == dr_c11["id"]).one()
        assert live_edge.status == "blocked"
        assert live_edge.silt_level_pct == 88.0


def test_digital_twin_scene_response(api_client):
    client, _ = api_client
    res = client.get("/api/v1/twin/scene")
    assert res.status_code == 200
    scene = res.json()
    assert scene["data_source"] == "synthetic_demo"
    assert scene["summary"]["node_count"] == 24
    assert scene["summary"]["edge_count"] == 30
    assert scene["summary"]["outfall_count"] == 2
    assert scene["summary"]["blocked_edges"] == 1
    assert "min_x" in scene["bounds"]

    sample_node = scene["nodes"][0]
    assert set(sample_node["position"].keys()) == {"x", "y", "z"}
    assert "risk_level" in sample_node

    sample_edge = scene["edges"][0]
    assert set(sample_edge["start"].keys()) == {"x", "y", "z"}
    assert set(sample_edge["end"].keys()) == {"x", "y", "z"}
    assert sample_edge["radius_m"] > 0


def test_invalid_ids_and_inputs_return_proper_errors(api_client):
    client, _ = api_client

    assert client.get("/api/v1/nodes/99999").status_code == 404
    assert client.get("/api/v1/edges/99999").status_code == 404
    assert client.get("/api/v1/incidents/99999").status_code == 404
    assert client.get("/api/v1/tasks/99999").status_code == 404
    assert client.get("/api/v1/interventions/99999").status_code == 404
    assert client.get("/api/v1/risk/explain/invalid/1").status_code == 400
    assert client.get("/api/v1/risk/explain/node/99999").status_code == 404

    # Invalid coordinates / validation error
    bad_inc = client.post(
        "/api/v1/incidents",
        json={
            "title": "Bad coords",
            "category": "waterlogging",
            "severity": "high",
            "lat": 200.0,
            "lng": 73.85,
            "zone_id": 1,
        },
    )
    assert bad_inc.status_code == 422

    # Invalid intervention target
    bad_iv = client.post(
        "/api/v1/interventions/preview",
        json={"actions": [{"action_type": "desilt_edge", "target_id": 99999}]},
    )
    assert bad_iv.status_code == 400

    # Invalid status enum on task
    tasks = client.get("/api/v1/tasks").json()["items"]
    bad_status = client.patch(
        f"/api/v1/tasks/{tasks[0]['id']}/status",
        json={"status": "not_a_valid_status"},
    )
    assert bad_status.status_code == 422
