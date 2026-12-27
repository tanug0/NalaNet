from collections import Counter

from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session

from app.api.v1.helpers import load_network_risk, serialize_incident
from app.core.constants import DATA_SOURCE_LABEL, SYNTHETIC_DATA_DISCLAIMER
from app.db.models import Incident, MaintenanceTask, RiskSnapshot, Zone
from app.db.session import get_db

router = APIRouter(prefix="/dashboard", tags=["dashboard"])


@router.get("/summary")
def get_dashboard_summary(
    zone_id: int | None = Query(default=None, ge=1),
    db: Session = Depends(get_db),
) -> dict:
    zones = db.query(Zone).order_by(Zone.code).all()
    _nodes, _edges, incidents, risk = load_network_risk(db)

    node_scores = risk["nodes"]
    edge_scores = risk["edges"]

    if zone_id is not None:
        node_scores = [n for n in node_scores if n["zone_id"] == zone_id]
        edge_scores = [e for e in edge_scores if e["zone_id"] == zone_id]
        filtered_incidents = [i for i in incidents if i.zone_id == zone_id]
    else:
        filtered_incidents = incidents

    active_incidents = [
        i for i in filtered_incidents if i.status not in {"resolved", "linked_duplicate"}
    ]
    recent_incidents = sorted(filtered_incidents, key=lambda i: i.reported_at, reverse=True)[:5]

    tasks_query = db.query(MaintenanceTask)
    if zone_id is not None:
        tasks_query = tasks_query.filter(MaintenanceTask.zone_id == zone_id)
    tasks = tasks_query.all()
    task_status_counts = Counter(t.status for t in tasks)

    node_level_counts = Counter(n["level"] for n in node_scores)
    edge_level_counts = Counter(e["level"] for e in edge_scores)
    combined_levels = {
        level: node_level_counts.get(level, 0) + edge_level_counts.get(level, 0)
        for level in ["critical", "high", "medium", "low"]
    }

    critical_assets = sorted(
        node_scores + edge_scores,
        key=lambda item: (-item["score"], item["code"]),
    )[:6]

    zone_rollup = []
    for zone in zones:
        z_nodes = [n for n in risk["nodes"] if n["zone_id"] == zone.id]
        z_edges = [e for e in risk["edges"] if e["zone_id"] == zone.id]
        z_all = z_nodes + z_edges
        z_open_inc = sum(
            1
            for i in incidents
            if i.zone_id == zone.id and i.status not in {"resolved", "linked_duplicate"}
        )
        zone_rollup.append(
            {
                "zone_id": zone.id,
                "code": zone.code,
                "name": zone.name,
                "node_count": len(z_nodes),
                "edge_count": len(z_edges),
                "avg_risk_score": round(sum(a["score"] for a in z_all) / len(z_all), 1)
                if z_all
                else 0.0,
                "high_or_critical_assets": sum(
                    1 for a in z_all if a["level"] in {"high", "critical"}
                ),
                "active_incidents": z_open_inc,
                "is_synthetic": zone.is_synthetic,
            }
        )

    snapshots = (
        db.query(RiskSnapshot)
        .order_by(RiskSnapshot.created_at.desc())
        .limit(10)
        .all()
    )

    return {
        "data_source": DATA_SOURCE_LABEL,
        "disclaimer": SYNTHETIC_DATA_DISCLAIMER,
        "zone_filter_id": zone_id,
        "metrics": {
            "total_zones": len(zones),
            "total_nodes": len(node_scores),
            "total_edges": len(edge_scores),
            "active_incidents": len(active_incidents),
            "total_incidents": len(filtered_incidents),
            "critical_or_high_assets": combined_levels["critical"] + combined_levels["high"],
            "disconnected_nodes_structural": risk["summary"]["disconnected_nodes_structural"],
            "disconnected_nodes_operational": risk["summary"]["disconnected_nodes_operational"],
            "avg_node_risk": round(sum(n["score"] for n in node_scores) / len(node_scores), 2)
            if node_scores
            else 0.0,
            "avg_edge_risk": round(sum(e["score"] for e in edge_scores) / len(edge_scores), 2)
            if edge_scores
            else 0.0,
            "open_tasks": sum(
                task_status_counts.get(s, 0) for s in ["planned", "assigned", "in_progress"]
            ),
            "completed_tasks": task_status_counts.get("completed", 0),
        },
        "risk_distribution": {
            "combined": combined_levels,
            "nodes": {
                level: node_level_counts.get(level, 0)
                for level in ["critical", "high", "medium", "low"]
            },
            "edges": {
                level: edge_level_counts.get(level, 0)
                for level in ["critical", "high", "medium", "low"]
            },
        },
        "incident_by_category": dict(Counter(i.category for i in filtered_incidents)),
        "task_status_counts": dict(task_status_counts),
        "zone_summary": zone_rollup,
        "recent_incidents": [serialize_incident(i) for i in recent_incidents],
        "critical_assets": critical_assets,
        "risk_snapshots": [
            {
                "id": s.id,
                "trigger": s.trigger,
                "avg_node_risk": s.avg_node_risk,
                "avg_edge_risk": s.avg_edge_risk,
                "max_risk_score": s.max_risk_score,
                "disconnected_nodes": s.disconnected_nodes,
                "created_at": s.created_at.isoformat(),
            }
            for s in reversed(snapshots)
        ],
    }
