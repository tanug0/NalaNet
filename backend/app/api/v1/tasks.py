from fastapi import APIRouter, Depends, File, Form, HTTPException, Query, UploadFile, status
from sqlalchemy.orm import Session

from app.api.v1.helpers import next_code, paginate, save_evidence_file, serialize_task
from app.core.constants import DATA_SOURCE_LABEL
from app.db.models import Edge, Incident, MaintenanceTask, Node, Zone, utc_now
from app.db.session import get_db
from app.schemas.domain import TaskCreate, TaskStatusUpdate, TaskUpdate

router = APIRouter(prefix="/tasks", tags=["tasks"])


def _validate_task_refs(
    db: Session,
    zone_id: int | None = None,
    incident_id: int | None = None,
    node_id: int | None = None,
    edge_id: int | None = None,
) -> None:
    if zone_id is not None and not db.query(Zone).filter(Zone.id == zone_id).first():
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Zone not found.")
    if incident_id is not None and not db.query(Incident).filter(Incident.id == incident_id).first():
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Incident not found.")
    if node_id is not None and not db.query(Node).filter(Node.id == node_id).first():
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Node not found.")
    if edge_id is not None and not db.query(Edge).filter(Edge.id == edge_id).first():
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Edge not found.")


@router.get("")
def list_tasks(
    zone_id: int | None = Query(default=None, ge=1),
    task_status: str | None = Query(default=None, alias="status"),
    priority: str | None = Query(default=None),
    assigned_team: str | None = Query(default=None),
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=25, ge=1, le=200),
    db: Session = Depends(get_db),
) -> dict:
    query = db.query(MaintenanceTask).order_by(MaintenanceTask.created_at.desc(), MaintenanceTask.id.desc())
    if zone_id is not None:
        query = query.filter(MaintenanceTask.zone_id == zone_id)
    if task_status:
        query = query.filter(MaintenanceTask.status == task_status)
    if priority:
        query = query.filter(MaintenanceTask.priority == priority)
    if assigned_team:
        query = query.filter(MaintenanceTask.assigned_team.ilike(f"%{assigned_team.strip()}%"))

    items, meta = paginate(query, page, page_size)
    return {
        "data_source": DATA_SOURCE_LABEL,
        "items": [serialize_task(t) for t in items],
        **meta,
    }


@router.post("", status_code=status.HTTP_201_CREATED)
def create_task(payload: TaskCreate, db: Session = Depends(get_db)) -> dict:
    _validate_task_refs(db, payload.zone_id, payload.incident_id, payload.node_id, payload.edge_id)

    initial_status = "assigned" if payload.assigned_team else "planned"
    task = MaintenanceTask(
        code=next_code(db, MaintenanceTask, "TSK"),
        title=payload.title,
        action_type=payload.action_type,
        priority=payload.priority,
        status=initial_status,
        assigned_team=payload.assigned_team,
        zone_id=payload.zone_id,
        incident_id=payload.incident_id,
        node_id=payload.node_id,
        edge_id=payload.edge_id,
        due_date=(payload.due_date.replace(tzinfo=None) if payload.due_date else None),
        notes=payload.notes,
        is_synthetic=False,
    )
    db.add(task)
    db.commit()
    db.refresh(task)
    return serialize_task(task)


@router.get("/{task_id}")
def get_task(task_id: int, db: Session = Depends(get_db)) -> dict:
    task = db.query(MaintenanceTask).filter(MaintenanceTask.id == task_id).first()
    if not task:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Maintenance task not found.")
    return serialize_task(task)


@router.patch("/{task_id}")
def update_task(task_id: int, payload: TaskUpdate, db: Session = Depends(get_db)) -> dict:
    task = db.query(MaintenanceTask).filter(MaintenanceTask.id == task_id).first()
    if not task:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Maintenance task not found.")

    updates = payload.model_dump(exclude_unset=True)
    if "due_date" in updates and updates["due_date"] is not None:
        updates["due_date"] = updates["due_date"].replace(tzinfo=None)

    for field, value in updates.items():
        setattr(task, field, value)
    db.commit()
    db.refresh(task)
    return serialize_task(task)


@router.patch("/{task_id}/status")
def update_task_status(
    task_id: int,
    payload: TaskStatusUpdate,
    db: Session = Depends(get_db),
) -> dict:
    task = db.query(MaintenanceTask).filter(MaintenanceTask.id == task_id).first()
    if not task:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Maintenance task not found.")

    task.status = payload.status
    if payload.assigned_team is not None:
        task.assigned_team = payload.assigned_team
    if payload.notes:
        task.notes = f"{task.notes}\n{payload.notes.strip()}" if task.notes else payload.notes.strip()
    if payload.status == "completed":
        task.completed_at = utc_now()
    elif task.completed_at is not None:
        task.completed_at = None

    db.commit()
    db.refresh(task)
    return serialize_task(task)


@router.post("/{task_id}/complete")
def complete_task_with_evidence(
    task_id: int,
    completion_note: str | None = Form(default=None),
    file: UploadFile | None = File(default=None),
    db: Session = Depends(get_db),
) -> dict:
    task = db.query(MaintenanceTask).filter(MaintenanceTask.id == task_id).first()
    if not task:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Maintenance task not found.")

    evidence_url = None
    if file is not None and file.filename:
        evidence_url = save_evidence_file(file, subdir="tasks")

    notes_parts = [task.notes] if task.notes else []
    if completion_note and completion_note.strip():
        notes_parts.append(f"[Completed] {completion_note.strip()}")
    if evidence_url:
        notes_parts.append(f"[Completion evidence: {evidence_url}]")

    task.status = "completed"
    task.completed_at = utc_now()
    task.notes = "\n".join(notes_parts) if notes_parts else None

    db.commit()
    db.refresh(task)
    result = serialize_task(task)
    result["completion_evidence_url"] = evidence_url
    return result
