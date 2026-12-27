from fastapi import APIRouter, Depends, File, HTTPException, Query, UploadFile, status
from sqlalchemy import or_
from sqlalchemy.orm import Session

from app.api.v1.helpers import (
    next_code,
    paginate,
    save_evidence_file,
    serialize_incident,
)
from app.core.constants import (
    DATA_SOURCE_LABEL,
    DUPLICATE_MAX_DISTANCE_METERS,
    DUPLICATE_MAX_HOURS_APART,
)
from app.db.models import Edge, Incident, Node, Zone, utc_now
from app.db.session import get_db
from app.schemas.domain import (
    DuplicateCheckRequest,
    IncidentCreate,
    IncidentResolveRequest,
    IncidentUpdate,
)
from app.services.duplicate_detector import find_duplicate_candidates

router = APIRouter(prefix="/incidents", tags=["incidents"])


def _validate_incident_refs(
    db: Session,
    zone_id: int | None = None,
    node_id: int | None = None,
    edge_id: int | None = None,
) -> None:
    if zone_id is not None and not db.query(Zone).filter(Zone.id == zone_id).first():
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Zone not found.")
    if node_id is not None and not db.query(Node).filter(Node.id == node_id).first():
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Linked node not found.")
    if edge_id is not None and not db.query(Edge).filter(Edge.id == edge_id).first():
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Linked edge not found.")


@router.get("")
def list_incidents(
    zone_id: int | None = Query(default=None, ge=1),
    category: str | None = Query(default=None),
    severity: str | None = Query(default=None),
    incident_status: str | None = Query(default=None, alias="status"),
    search: str | None = Query(default=None, max_length=100),
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=25, ge=1, le=200),
    db: Session = Depends(get_db),
) -> dict:
    query = db.query(Incident).order_by(Incident.reported_at.desc(), Incident.id.desc())
    if zone_id is not None:
        query = query.filter(Incident.zone_id == zone_id)
    if category:
        query = query.filter(Incident.category == category)
    if severity:
        query = query.filter(Incident.severity == severity)
    if incident_status:
        query = query.filter(Incident.status == incident_status)
    if search:
        pattern = f"%{search.strip()}%"
        query = query.filter(
            or_(
                Incident.code.ilike(pattern),
                Incident.title.ilike(pattern),
                Incident.description.ilike(pattern),
            )
        )

    items, meta = paginate(query, page, page_size)
    return {
        "data_source": DATA_SOURCE_LABEL,
        "items": [serialize_incident(i) for i in items],
        **meta,
    }


@router.post("", status_code=status.HTTP_201_CREATED)
def create_incident(payload: IncidentCreate, db: Session = Depends(get_db)) -> dict:
    _validate_incident_refs(db, payload.zone_id, payload.linked_node_id, payload.linked_edge_id)

    incident = Incident(
        code=next_code(db, Incident, "INC"),
        title=payload.title,
        description=payload.description,
        category=payload.category,
        severity=payload.severity,
        status="open",
        lat=payload.lat,
        lng=payload.lng,
        zone_id=payload.zone_id,
        linked_node_id=payload.linked_node_id,
        linked_edge_id=payload.linked_edge_id,
        reported_by=payload.reported_by,
        evidence_note=payload.evidence_note,
        reported_at=utc_now(),
        is_synthetic=False,
    )
    db.add(incident)
    db.commit()
    db.refresh(incident)
    return serialize_incident(incident)


@router.post("/check-duplicates")
def check_duplicates_for_payload(
    payload: DuplicateCheckRequest,
    db: Session = Depends(get_db),
) -> dict:
    """Evaluate duplicate candidates without creating or merging any records."""
    existing = db.query(Incident).all()
    target = {
        "id": payload.exclude_incident_id,
        "lat": payload.lat,
        "lng": payload.lng,
        "category": payload.category,
        "reported_at": (payload.reported_at.replace(tzinfo=None) if payload.reported_at else utc_now()),
    }
    candidates = find_duplicate_candidates(
        target,
        existing,
        max_distance_m=payload.max_distance_m or DUPLICATE_MAX_DISTANCE_METERS,
        max_hours_apart=payload.max_hours_apart or DUPLICATE_MAX_HOURS_APART,
    )
    return {
        "auto_merged": False,
        "candidate_count": len(candidates),
        "candidates": candidates,
    }


@router.get("/{incident_id}")
def get_incident(incident_id: int, db: Session = Depends(get_db)) -> dict:
    incident = db.query(Incident).filter(Incident.id == incident_id).first()
    if not incident:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Incident not found.")

    existing = db.query(Incident).all()
    candidates = find_duplicate_candidates(incident, existing)
    data = serialize_incident(incident)
    data["duplicate_candidate_count"] = len(candidates)
    return data


@router.patch("/{incident_id}")
def update_incident(
    incident_id: int,
    payload: IncidentUpdate,
    db: Session = Depends(get_db),
) -> dict:
    incident = db.query(Incident).filter(Incident.id == incident_id).first()
    if not incident:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Incident not found.")

    updates = payload.model_dump(exclude_unset=True)
    _validate_incident_refs(
        db,
        node_id=updates.get("linked_node_id"),
        edge_id=updates.get("linked_edge_id"),
    )

    for field, value in updates.items():
        setattr(incident, field, value)
    db.commit()
    db.refresh(incident)
    return serialize_incident(incident)


@router.post("/{incident_id}/resolve")
def resolve_incident(
    incident_id: int,
    payload: IncidentResolveRequest | None = None,
    db: Session = Depends(get_db),
) -> dict:
    incident = db.query(Incident).filter(Incident.id == incident_id).first()
    if not incident:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Incident not found.")

    incident.status = "resolved"
    if payload and payload.resolution_note:
        note = f"[Resolved] {payload.resolution_note.strip()}"
        incident.evidence_note = f"{incident.evidence_note}\n{note}" if incident.evidence_note else note
    db.commit()
    db.refresh(incident)
    return serialize_incident(incident)


@router.post("/{incident_id}/evidence")
def upload_incident_evidence(
    incident_id: int,
    file: UploadFile = File(...),
    db: Session = Depends(get_db),
) -> dict:
    incident = db.query(Incident).filter(Incident.id == incident_id).first()
    if not incident:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Incident not found.")

    evidence_url = save_evidence_file(file, subdir="incidents")
    incident.evidence_url = evidence_url
    db.commit()
    db.refresh(incident)
    return serialize_incident(incident)


@router.get("/{incident_id}/duplicates")
def get_incident_duplicates(
    incident_id: int,
    db: Session = Depends(get_db),
) -> dict:
    """Return duplicate candidates for an incident. Never merges records automatically."""
    incident = db.query(Incident).filter(Incident.id == incident_id).first()
    if not incident:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Incident not found.")

    existing = db.query(Incident).all()
    candidates = find_duplicate_candidates(incident, existing)
    return {
        "incident_id": incident.id,
        "incident_code": incident.code,
        "auto_merged": False,
        "candidate_count": len(candidates),
        "candidates": candidates,
    }
