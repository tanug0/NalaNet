import json
import math

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy.orm import Session

from app.api.v1.helpers import load_network_risk
from app.core.constants import DATA_SOURCE_LABEL, SYNTHETIC_DATA_DISCLAIMER
from app.db.models import RiskSnapshot
from app.db.session import get_db

router = APIRouter(prefix="/risk", tags=["risk"])


@router.get("/summary")
def get_risk_summary(db: Session = Depends(get_db)) -> dict:
    _, _, _, risk = load_network_risk(db)
    return {
        "data_source": DATA_SOURCE_LABEL,
        "disclaimer": SYNTHETIC_DATA_DISCLAIMER,
        "summary": risk["summary"],
        "disconnected_segments_structural": risk["disconnected_segments_structural"],
        "disconnected_segments_operational": risk["disconnected_segments_operational"],
    }


@router.get("/rankings")
def get_risk_rankings(
    entity: str = Query(default="all", pattern="^(all|node|edge)$"),
    zone_id: int | None = Query(default=None, ge=1),
    level: str | None = Query(default=None, pattern="^(low|medium|high|critical)$"),
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=25, ge=1, le=200),
    db: Session = Depends(get_db),
) -> dict:
    _, _, _, risk = load_network_risk(db)

    if entity == "node":
        items = list(risk["nodes"])
    elif entity == "edge":
        items = list(risk["edges"])
    else:
        items = list(risk["nodes"]) + list(risk["edges"])

    if zone_id is not None:
        items = [i for i in items if i["zone_id"] == zone_id]
    if level is not None:
        items = [i for i in items if i["level"] == level]

    items.sort(key=lambda item: (-item["score"], item["code"]))

    total = len(items)
    start = (page - 1) * page_size
    page_items = items[start : start + page_size]

    return {
        "data_source": DATA_SOURCE_LABEL,
        "items": page_items,
        "total": total,
        "page": page,
        "page_size": page_size,
        "pages": max(1, math.ceil(total / page_size)) if total > 0 else 1,
    }


@router.get("/explain/{entity_type}/{entity_id}")
def explain_entity_risk(
    entity_type: str,
    entity_id: int,
    db: Session = Depends(get_db),
) -> dict:
    if entity_type not in {"node", "edge"}:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="entity_type must be 'node' or 'edge'.",
        )

    _, _, _, risk = load_network_risk(db)
    collection = risk["nodes"] if entity_type == "node" else risk["edges"]
    entry = next((item for item in collection if item["entity_id"] == entity_id), None)
    if not entry:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"{entity_type.capitalize()} not found.",
        )

    return {
        "data_source": DATA_SOURCE_LABEL,
        "disclaimer": SYNTHETIC_DATA_DISCLAIMER,
        **entry,
    }


@router.get("/disconnected-segments")
def get_disconnected_segments(db: Session = Depends(get_db)) -> dict:
    _, _, _, risk = load_network_risk(db)
    return {
        "data_source": DATA_SOURCE_LABEL,
        "structural": {
            "count": risk["summary"]["disconnected_nodes_structural"],
            "node_codes": risk["summary"]["structural_disconnected_codes"],
            "segments": risk["disconnected_segments_structural"],
        },
        "operational": {
            "count": risk["summary"]["disconnected_nodes_operational"],
            "node_codes": risk["summary"]["operational_disconnected_codes"],
            "segments": risk["disconnected_segments_operational"],
        },
    }


@router.post("/recompute", status_code=status.HTTP_201_CREATED)
def recompute_risk_snapshot(db: Session = Depends(get_db)) -> dict:
    _, _, _, risk = load_network_risk(db)
    summary = risk["summary"]

    snapshot = RiskSnapshot(
        trigger="manual_recompute",
        avg_node_risk=summary["avg_node_risk"],
        avg_edge_risk=summary["avg_edge_risk"],
        max_risk_score=summary["max_risk_score"],
        high_risk_nodes=summary["high_risk_nodes"],
        high_risk_edges=summary["high_risk_edges"],
        disconnected_nodes=summary["disconnected_nodes_operational"],
        summary_json=json.dumps(summary),
        is_synthetic=True,
    )
    db.add(snapshot)
    db.commit()
    db.refresh(snapshot)

    return {
        "data_source": DATA_SOURCE_LABEL,
        "snapshot_id": snapshot.id,
        "trigger": snapshot.trigger,
        "created_at": snapshot.created_at.isoformat(),
        "summary": summary,
    }
