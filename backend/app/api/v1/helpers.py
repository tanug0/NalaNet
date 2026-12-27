import json
import math
import uuid
from pathlib import Path
from typing import Any

from fastapi import HTTPException, UploadFile, status
from sqlalchemy import func, select
from sqlalchemy.orm import Query, Session

from app.core.config import settings
from app.core.constants import DATA_SOURCE_LABEL
from app.db.models import Edge, Incident, Intervention, MaintenanceTask, Node, Zone
from app.services.risk_scorer import score_network_risk

ALLOWED_UPLOAD_EXTENSIONS = {".jpg", ".jpeg", ".png", ".webp"}
ALLOWED_UPLOAD_CONTENT_TYPES = {"image/jpeg", "image/png", "image/webp"}
MAX_UPLOAD_BYTES = 5 * 1024 * 1024  # 5 MB


def paginate(query: Query, page: int, page_size: int) -> tuple[list[Any], dict[str, int]]:
    total = query.count()
    items = query.offset((page - 1) * page_size).limit(page_size).all()
    pages = max(1, math.ceil(total / page_size)) if total > 0 else 1
    return items, {
        "total": total,
        "page": page,
        "page_size": page_size,
        "pages": pages,
    }


def next_code(db: Session, model: type[Any], prefix: str) -> str:
    count = db.scalar(select(func.count(model.id))) or 0
    candidate_num = count + 1
    while True:
        code = f"{prefix}-{candidate_num:03d}"
        exists = db.scalar(select(model.id).where(model.code == code))
        if exists is None:
            return code
        candidate_num += 1


def load_network_state(db: Session) -> tuple[list[Node], list[Edge], list[Incident]]:
    nodes = db.query(Node).order_by(Node.id).all()
    edges = db.query(Edge).order_by(Edge.id).all()
    incidents = db.query(Incident).order_by(Incident.id).all()
    return nodes, edges, incidents


def load_network_risk(db: Session) -> tuple[list[Node], list[Edge], list[Incident], dict[str, Any]]:
    nodes, edges, incidents = load_network_state(db)
    risk = score_network_risk(nodes, edges, incidents)
    return nodes, edges, incidents, risk


def save_evidence_file(upload: UploadFile, subdir: str) -> str:
    filename = upload.filename or ""
    ext = Path(filename).suffix.lower()
    if ext not in ALLOWED_UPLOAD_EXTENSIONS or (
        upload.content_type and upload.content_type.lower() not in ALLOWED_UPLOAD_CONTENT_TYPES
    ):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Unsupported file type. Allowed: .jpg, .jpeg, .png, .webp",
        )

    data = upload.file.read(MAX_UPLOAD_BYTES + 1)
    if len(data) == 0:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Uploaded file is empty.",
        )
    if len(data) > MAX_UPLOAD_BYTES:
        raise HTTPException(
            status_code=status.HTTP_413_CONTENT_TOO_LARGE,
            detail="Uploaded file exceeds the 5 MB limit.",
        )

    target_dir = Path(settings.upload_dir) / subdir
    target_dir.mkdir(parents=True, exist_ok=True)
    safe_name = f"{uuid.uuid4().hex}{ext}"
    (target_dir / safe_name).write_bytes(data)
    return f"/uploads/{subdir}/{safe_name}"


def serialize_zone(zone: Zone) -> dict[str, Any]:
    return {
        "id": zone.id,
        "code": zone.code,
        "name": zone.name,
        "description": zone.description,
        "is_synthetic": zone.is_synthetic,
        "created_at": zone.created_at.isoformat(),
    }


def serialize_node(node: Node, risk_entry: dict[str, Any] | None = None) -> dict[str, Any]:
    data = {
        "id": node.id,
        "code": node.code,
        "name": node.name,
        "node_type": node.node_type,
        "zone_id": node.zone_id,
        "zone_code": node.zone.code if node.zone else None,
        "lat": node.lat,
        "lng": node.lng,
        "elevation_m": node.elevation_m,
        "invert_level_m": node.invert_level_m,
        "condition_score": node.condition_score,
        "status": node.status,
        "notes": node.notes,
        "is_synthetic": node.is_synthetic,
        "created_at": node.created_at.isoformat(),
        "updated_at": node.updated_at.isoformat(),
    }
    if risk_entry:
        data.update(
            {
                "risk_score": risk_entry["score"],
                "risk_level": risk_entry["level"],
                "can_reach_outfall_structural": risk_entry["can_reach_outfall_structural"],
                "can_reach_outfall_operational": risk_entry["can_reach_outfall_operational"],
                "upstream_catchment_count": risk_entry["upstream_catchment_count"],
                "active_incident_count": risk_entry["active_incident_count"],
            }
        )
    return data


def serialize_edge(edge: Edge, risk_entry: dict[str, Any] | None = None) -> dict[str, Any]:
    data = {
        "id": edge.id,
        "code": edge.code,
        "from_node_id": edge.from_node_id,
        "from_node_code": edge.from_node.code if edge.from_node else None,
        "to_node_id": edge.to_node_id,
        "to_node_code": edge.to_node.code if edge.to_node else None,
        "zone_id": edge.zone_id,
        "zone_code": edge.zone.code if edge.zone else None,
        "pipe_type": edge.pipe_type,
        "diameter_mm": edge.diameter_mm,
        "length_m": edge.length_m,
        "silt_level_pct": edge.silt_level_pct,
        "condition_score": edge.condition_score,
        "status": edge.status,
        "is_synthetic": edge.is_synthetic,
        "created_at": edge.created_at.isoformat(),
        "updated_at": edge.updated_at.isoformat(),
    }
    if risk_entry:
        data.update(
            {
                "risk_score": risk_entry["score"],
                "risk_level": risk_entry["level"],
                "can_reach_outfall_structural": risk_entry["can_reach_outfall_structural"],
                "can_reach_outfall_operational": risk_entry["can_reach_outfall_operational"],
                "upstream_catchment_count": risk_entry["upstream_catchment_count"],
                "active_incident_count": risk_entry["active_incident_count"],
            }
        )
    return data


def serialize_incident(inc: Incident) -> dict[str, Any]:
    return {
        "id": inc.id,
        "code": inc.code,
        "title": inc.title,
        "description": inc.description,
        "category": inc.category,
        "severity": inc.severity,
        "status": inc.status,
        "lat": inc.lat,
        "lng": inc.lng,
        "zone_id": inc.zone_id,
        "zone_code": inc.zone.code if inc.zone else None,
        "linked_node_id": inc.linked_node_id,
        "linked_node_code": inc.linked_node.code if inc.linked_node else None,
        "linked_edge_id": inc.linked_edge_id,
        "linked_edge_code": inc.linked_edge.code if inc.linked_edge else None,
        "reported_by": inc.reported_by,
        "evidence_note": inc.evidence_note,
        "evidence_url": inc.evidence_url,
        "duplicate_of_id": inc.duplicate_of_id,
        "reported_at": inc.reported_at.isoformat(),
        "updated_at": inc.updated_at.isoformat(),
        "is_synthetic": inc.is_synthetic,
    }


def serialize_task(task: MaintenanceTask) -> dict[str, Any]:
    return {
        "id": task.id,
        "code": task.code,
        "title": task.title,
        "action_type": task.action_type,
        "priority": task.priority,
        "status": task.status,
        "assigned_team": task.assigned_team,
        "zone_id": task.zone_id,
        "zone_code": task.zone.code if task.zone else None,
        "incident_id": task.incident_id,
        "incident_code": task.incident.code if task.incident else None,
        "node_id": task.node_id,
        "node_code": task.node.code if task.node else None,
        "edge_id": task.edge_id,
        "edge_code": task.edge.code if task.edge else None,
        "due_date": task.due_date.isoformat() if task.due_date else None,
        "notes": task.notes,
        "created_at": task.created_at.isoformat(),
        "completed_at": task.completed_at.isoformat() if task.completed_at else None,
        "is_synthetic": task.is_synthetic,
    }


def serialize_intervention(item: Intervention) -> dict[str, Any]:
    return {
        "id": item.id,
        "code": item.code,
        "name": item.name,
        "description": item.description,
        "status": item.status,
        "actions": json.loads(item.actions_json) if item.actions_json else [],
        "baseline": json.loads(item.baseline_metrics_json) if item.baseline_metrics_json else None,
        "proposed": json.loads(item.proposed_metrics_json) if item.proposed_metrics_json else None,
        "delta": json.loads(item.delta_summary_json) if item.delta_summary_json else None,
        "is_synthetic": item.is_synthetic,
        "data_source": DATA_SOURCE_LABEL,
        "created_at": item.created_at.isoformat(),
    }
