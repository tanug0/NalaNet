import pytest
from sqlalchemy import create_engine, event
from sqlalchemy.orm import sessionmaker

from app.db.models import (
    Edge,
    Incident,
    Intervention,
    MaintenanceTask,
    Node,
    RiskSnapshot,
    Zone,
)
from app.db.seed import seed_database
from app.db.session import Base
from app.services.duplicate_detector import find_duplicate_candidates
from app.services.graph_engine import (
    build_drainage_graph,
    find_disconnected_segments,
    get_outfall_ids,
    get_outfall_reachability,
    get_upstream_catchment_count,
)
from app.services.intervention_sim import preview_intervention
from app.services.risk_scorer import score_network_risk


@pytest.fixture()
def db_session():
    engine = create_engine("sqlite:///:memory:", future=True)

    @event.listens_for(engine, "connect")
    def _fk_on(dbapi_conn, _rec):
        cursor = dbapi_conn.cursor()
        cursor.execute("PRAGMA foreign_keys=ON;")
        cursor.close()

    Base.metadata.create_all(bind=engine)
    TestingSession = sessionmaker(bind=engine, autoflush=False, autocommit=False)
    session = TestingSession()
    try:
        seed_database(session)
        yield session
    finally:
        session.close()
        engine.dispose()


def test_seed_counts_and_idempotency(db_session):
    first_counts = {
        "zones": db_session.query(Zone).count(),
        "nodes": db_session.query(Node).count(),
        "edges": db_session.query(Edge).count(),
        "incidents": db_session.query(Incident).count(),
        "tasks": db_session.query(MaintenanceTask).count(),
        "interventions": db_session.query(Intervention).count(),
        "risk_snapshots": db_session.query(RiskSnapshot).count(),
    }
    assert first_counts == {
        "zones": 3,
        "nodes": 24,
        "edges": 30,
        "incidents": 14,
        "tasks": 6,
        "interventions": 1,
        "risk_snapshots": 1,
    }

    # Verify exactly 2 outfalls and all seeded records flagged synthetic.
    assert db_session.query(Node).filter(Node.node_type == "outfall").count() == 2
    assert db_session.query(Node).filter(Node.is_synthetic.is_(False)).count() == 0
    assert db_session.query(Edge).filter(Edge.is_synthetic.is_(False)).count() == 0
    assert db_session.query(Incident).filter(Incident.is_synthetic.is_(False)).count() == 0

    # Re-running seed must not duplicate records.
    second_result = seed_database(db_session)
    assert second_result == first_counts
    assert db_session.query(Node).count() == 24
    assert db_session.query(Edge).count() == 30
    assert db_session.query(Incident).count() == 14


def test_outfall_reachability_and_disconnected_segments(db_session):
    nodes = db_session.query(Node).all()
    edges = db_session.query(Edge).all()
    nodes_by_code = {n.code: n for n in nodes}

    structural_graph = build_drainage_graph(nodes, edges, exclude_blocked=False)
    outfalls = get_outfall_ids(structural_graph)
    assert len(outfalls) == 2

    struct_reach = get_outfall_reachability(structural_graph, outfalls)
    assert struct_reach[nodes_by_code["JN-C1"].id]["can_reach_outfall"] is True
    assert struct_reach[nodes_by_code["IN-N4"].id]["can_reach_outfall"] is False
    assert struct_reach[nodes_by_code["MH-N3"].id]["can_reach_outfall"] is False

    struct_disc = find_disconnected_segments(structural_graph, outfalls)
    assert struct_disc["disconnected_node_codes"] == ["IN-N4", "MH-N3"]

    # Operational graph excludes blocked edge DR-C11 -> isolates upstream North/Central catchment.
    op_graph = build_drainage_graph(nodes, edges, exclude_blocked=True)
    op_reach = get_outfall_reachability(op_graph, outfalls)
    assert op_reach[nodes_by_code["JN-C1"].id]["can_reach_outfall"] is False
    assert op_reach[nodes_by_code["JN-N1"].id]["can_reach_outfall"] is False
    assert op_reach[nodes_by_code["JN-C2"].id]["can_reach_outfall"] is True

    # Upstream catchment counts grow downstream along the trunk.
    assert get_upstream_catchment_count(structural_graph, nodes_by_code["IN-N1"].id) == 0
    assert get_upstream_catchment_count(structural_graph, nodes_by_code["JN-N1"].id) > 0
    assert get_upstream_catchment_count(
        structural_graph, nodes_by_code["JN-C1"].id
    ) > get_upstream_catchment_count(structural_graph, nodes_by_code["JN-N1"].id)


def test_risk_scoring_bounds_explainability_and_spread(db_session):
    nodes = db_session.query(Node).all()
    edges = db_session.query(Edge).all()
    incidents = db_session.query(Incident).all()

    result = score_network_risk(nodes, edges, incidents)
    all_scored = result["nodes"] + result["edges"]

    for item in all_scored:
        assert 0.0 <= item["score"] <= 100.0
        assert item["level"] in {"low", "medium", "high", "critical"}
        factor_sum = sum(item["factors"].values())
        assert abs(min(100.0, factor_sum) - item["score"]) <= 0.2
        assert len(item["explanation"]) == 4

    # Seed data must produce genuine spread across risk tiers.
    levels = {item["level"] for item in all_scored}
    assert "low" in levels
    assert "medium" in levels
    assert "high" in levels or "critical" in levels

    # Resolved incident INC-014 must contribute 0 incident points to IN-C3 and DR-C05.
    node_map = {n["code"]: n for n in result["nodes"]}
    edge_map = {e["code"]: e for e in result["edges"]}
    assert node_map["IN-C3"]["factors"]["incidents"] == 0.0
    assert edge_map["DR-C05"]["factors"]["incidents"] == 0.0

    # Blocked main trunk DR-C11 should be the highest-risk edge.
    assert result["edges"][0]["code"] == "DR-C11"


def test_duplicate_detection_rules_without_merging(db_session):
    incidents = db_session.query(Incident).all()
    by_code = {i.code: i for i in incidents}

    # Pair 1: INC-001 <-> INC-002 (same waterlogging category, close space/time)
    cands_001 = find_duplicate_candidates(by_code["INC-001"], incidents)
    cand_codes_001 = [c["candidate_code"] for c in cands_001]
    assert "INC-002" in cand_codes_001
    # INC-007 is nearby in space/time but different category (silt_buildup) -> excluded below threshold.
    assert "INC-007" not in cand_codes_001
    assert cands_001[0]["reasons"]

    # Pair 2: INC-003 <-> INC-004 (blockage)
    cands_003 = find_duplicate_candidates(by_code["INC-003"], incidents)
    assert "INC-004" in [c["candidate_code"] for c in cands_003]

    # Pair 3: INC-005 <-> INC-006 (overflow)
    cands_005 = find_duplicate_candidates(by_code["INC-005"], incidents)
    assert "INC-006" in [c["candidate_code"] for c in cands_005]

    # Records remain unmerged in DB.
    assert db_session.query(Incident).filter(Incident.duplicate_of_id.isnot(None)).count() == 0
    assert db_session.query(Incident).count() == 14


def test_intervention_preview_does_not_mutate_database(db_session):
    nodes = db_session.query(Node).all()
    edges = db_session.query(Edge).all()
    incidents = db_session.query(Incident).all()
    dr_c11 = next(e for e in edges if e.code == "DR-C11")

    assert dr_c11.status == "blocked"
    assert dr_c11.silt_level_pct == 88.0

    preview = preview_intervention(
        nodes,
        edges,
        incidents,
        [
            {
                "action_type": "clear_edge_blockage",
                "target_id": dr_c11.id,
                "target_silt_pct": 10.0,
            }
        ],
    )

    assert preview["preview_only"] is True
    assert preview["delta"]["avg_edge_risk_delta"] < 0
    assert preview["delta"]["reconnected_nodes"] > 0

    affected_c11 = next(a for a in preview["affected_assets"] if a["code"] == "DR-C11")
    assert affected_c11["after_score"] < affected_c11["before_score"]

    # Verify DB record is completely unchanged.
    db_session.expire_all()
    refreshed = db_session.query(Edge).filter(Edge.code == "DR-C11").one()
    assert refreshed.status == "blocked"
    assert refreshed.silt_level_pct == 88.0

    # Invalid target ID raises ValueError cleanly.
    with pytest.raises(ValueError, match="not found"):
        preview_intervention(
            nodes,
            edges,
            incidents,
            [{"action_type": "desilt_edge", "target_id": 999999}],
        )
