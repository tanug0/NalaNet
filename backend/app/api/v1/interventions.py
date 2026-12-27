import json

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy.orm import Session

from app.api.v1.helpers import (
    load_network_state,
    next_code,
    paginate,
    serialize_intervention,
)
from app.core.constants import DATA_SOURCE_LABEL
from app.db.models import Intervention
from app.db.session import get_db
from app.schemas.domain import InterventionCreate, InterventionPreviewRequest
from app.services.intervention_sim import preview_intervention

router = APIRouter(prefix="/interventions", tags=["interventions"])


def _run_preview(db: Session, actions: list[dict]) -> dict:
    nodes, edges, incidents = load_network_state(db)
    try:
        return preview_intervention(nodes, edges, incidents, actions)
    except ValueError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc


@router.get("")
def list_interventions(
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=25, ge=1, le=200),
    db: Session = Depends(get_db),
) -> dict:
    query = db.query(Intervention).order_by(Intervention.created_at.desc(), Intervention.id.desc())
    items, meta = paginate(query, page, page_size)
    return {
        "data_source": DATA_SOURCE_LABEL,
        "items": [serialize_intervention(i) for i in items],
        **meta,
    }


@router.post("/preview")
def run_intervention_preview(
    payload: InterventionPreviewRequest,
    db: Session = Depends(get_db),
) -> dict:
    """Evaluate proposed actions on a copied graph without modifying live database records."""
    actions = [a.model_dump() for a in payload.actions]
    preview = _run_preview(db, actions)
    return {
        "data_source": DATA_SOURCE_LABEL,
        **preview,
    }


@router.post("", status_code=status.HTTP_201_CREATED)
def create_intervention_preview(
    payload: InterventionCreate,
    db: Session = Depends(get_db),
) -> dict:
    """Save a computed preview scenario. Does NOT apply changes to live network assets."""
    actions = [a.model_dump() for a in payload.actions]
    preview = _run_preview(db, actions)

    item = Intervention(
        code=next_code(db, Intervention, "INT"),
        name=payload.name,
        description=payload.description,
        actions_json=json.dumps(actions),
        baseline_metrics_json=json.dumps(preview["baseline"]),
        proposed_metrics_json=json.dumps(preview["proposed"]),
        delta_summary_json=json.dumps(preview["delta"]),
        status="preview",
        is_synthetic=False,
    )
    db.add(item)
    db.commit()
    db.refresh(item)

    result = serialize_intervention(item)
    result["preview_only"] = True
    result["affected_assets"] = preview["affected_assets"]
    return result


@router.get("/{intervention_id}")
def get_intervention(intervention_id: int, db: Session = Depends(get_db)) -> dict:
    item = db.query(Intervention).filter(Intervention.id == intervention_id).first()
    if not item:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Intervention not found.")

    result = serialize_intervention(item)
    result["preview_only"] = item.status == "preview"
    # Recompute per-asset deltas dynamically without modifying live DB.
    if result["actions"]:
        preview = _run_preview(db, result["actions"])
        result["affected_assets"] = preview["affected_assets"]
    else:
        result["affected_assets"] = []
    return result


@router.delete("/{intervention_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_intervention(intervention_id: int, db: Session = Depends(get_db)) -> None:
    item = db.query(Intervention).filter(Intervention.id == intervention_id).first()
    if not item:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Intervention not found.")
    db.delete(item)
    db.commit()
