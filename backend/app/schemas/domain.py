from datetime import datetime
from typing import Literal

from pydantic import BaseModel, Field

NodeType = Literal["manhole", "inlet", "junction", "outfall", "pump_station"]
NodeStatus = Literal["operational", "degraded", "blocked", "offline"]
PipeType = Literal["closed_pipe", "open_nala", "box_culvert"]
EdgeStatus = Literal["clear", "partial_blockage", "blocked", "damaged"]
IncidentCategory = Literal["waterlogging", "blockage", "overflow", "collapse", "silt_buildup"]
SeverityLevel = Literal["low", "medium", "high", "critical"]
IncidentStatus = Literal["open", "investigating", "linked_duplicate", "task_created", "resolved"]
TaskActionType = Literal["desilt", "clear_blockage", "repair_structure", "inspect"]
TaskStatus = Literal["planned", "assigned", "in_progress", "completed", "cancelled"]
RiskLevel = Literal["low", "medium", "high", "critical"]


class ZoneCreate(BaseModel):
    code: str = Field(..., min_length=2, max_length=32)
    name: str = Field(..., min_length=2, max_length=120)
    description: str | None = None
    is_synthetic: bool = True


class NodeCreate(BaseModel):
    code: str = Field(..., min_length=2, max_length=32)
    name: str = Field(..., min_length=2, max_length=120)
    node_type: NodeType
    zone_id: int
    lat: float = Field(..., ge=-90.0, le=90.0)
    lng: float = Field(..., ge=-180.0, le=180.0)
    elevation_m: float
    invert_level_m: float
    condition_score: float = Field(default=80.0, ge=0.0, le=100.0)
    status: NodeStatus = "operational"
    notes: str | None = None
    is_synthetic: bool = False


class EdgeCreate(BaseModel):
    code: str = Field(..., min_length=2, max_length=32)
    from_node_id: int
    to_node_id: int
    zone_id: int
    pipe_type: PipeType = "closed_pipe"
    diameter_mm: int = Field(default=600, gt=0)
    length_m: float = Field(..., gt=0)
    silt_level_pct: float = Field(default=15.0, ge=0.0, le=100.0)
    condition_score: float = Field(default=80.0, ge=0.0, le=100.0)
    status: EdgeStatus = "clear"
    is_synthetic: bool = False


class IncidentCreate(BaseModel):
    title: str = Field(..., min_length=3, max_length=160)
    description: str | None = None
    category: IncidentCategory
    severity: SeverityLevel
    lat: float = Field(..., ge=-90.0, le=90.0)
    lng: float = Field(..., ge=-180.0, le=180.0)
    zone_id: int
    linked_node_id: int | None = None
    linked_edge_id: int | None = None
    reported_by: str | None = None
    evidence_note: str | None = None


class InterventionAction(BaseModel):
    action_type: Literal["desilt_edge", "clear_edge_blockage", "repair_edge", "repair_node", "unblock_node"]
    target_id: int
    target_silt_pct: float | None = Field(default=None, ge=0.0, le=100.0)
    target_condition_score: float | None = Field(default=None, ge=0.0, le=100.0)


class NodeUpdate(BaseModel):
    name: str | None = Field(default=None, min_length=2, max_length=120)
    condition_score: float | None = Field(default=None, ge=0.0, le=100.0)
    status: NodeStatus | None = None
    notes: str | None = None


class EdgeUpdate(BaseModel):
    silt_level_pct: float | None = Field(default=None, ge=0.0, le=100.0)
    condition_score: float | None = Field(default=None, ge=0.0, le=100.0)
    status: EdgeStatus | None = None


class IncidentUpdate(BaseModel):
    title: str | None = Field(default=None, min_length=3, max_length=160)
    description: str | None = None
    category: IncidentCategory | None = None
    severity: SeverityLevel | None = None
    status: IncidentStatus | None = None
    linked_node_id: int | None = None
    linked_edge_id: int | None = None
    evidence_note: str | None = None


class IncidentResolveRequest(BaseModel):
    resolution_note: str | None = Field(default=None, max_length=500)


class DuplicateCheckRequest(BaseModel):
    lat: float = Field(..., ge=-90.0, le=90.0)
    lng: float = Field(..., ge=-180.0, le=180.0)
    category: IncidentCategory
    reported_at: datetime | None = None
    exclude_incident_id: int | None = None
    max_distance_m: float | None = Field(default=None, gt=0.0, le=2000.0)
    max_hours_apart: float | None = Field(default=None, gt=0.0, le=720.0)


class TaskCreate(BaseModel):
    title: str = Field(..., min_length=3, max_length=160)
    action_type: TaskActionType
    priority: SeverityLevel = "medium"
    assigned_team: str | None = Field(default=None, max_length=80)
    zone_id: int | None = None
    incident_id: int | None = None
    node_id: int | None = None
    edge_id: int | None = None
    due_date: datetime | None = None
    notes: str | None = None


class TaskUpdate(BaseModel):
    title: str | None = Field(default=None, min_length=3, max_length=160)
    action_type: TaskActionType | None = None
    priority: SeverityLevel | None = None
    assigned_team: str | None = Field(default=None, max_length=80)
    due_date: datetime | None = None
    notes: str | None = None


class TaskStatusUpdate(BaseModel):
    status: TaskStatus
    assigned_team: str | None = Field(default=None, max_length=80)
    notes: str | None = None


class InterventionPreviewRequest(BaseModel):
    actions: list[InterventionAction] = Field(..., min_length=1, max_length=25)


class InterventionCreate(BaseModel):
    name: str = Field(..., min_length=3, max_length=160)
    description: str | None = None
    actions: list[InterventionAction] = Field(..., min_length=1, max_length=25)
