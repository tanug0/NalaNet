from datetime import datetime, timezone
from typing import Optional

from sqlalchemy import (
    Boolean,
    CheckConstraint,
    DateTime,
    Float,
    ForeignKey,
    Integer,
    String,
    Text,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.session import Base


def utc_now() -> datetime:
    return datetime.now(timezone.utc).replace(tzinfo=None)


class Zone(Base):
    __tablename__ = "zones"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    code: Mapped[str] = mapped_column(String(32), unique=True, nullable=False, index=True)
    name: Mapped[str] = mapped_column(String(120), nullable=False)
    description: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    is_synthetic: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=utc_now, nullable=False)

    nodes: Mapped[list["Node"]] = relationship(back_populates="zone")
    edges: Mapped[list["Edge"]] = relationship(back_populates="zone")
    incidents: Mapped[list["Incident"]] = relationship(back_populates="zone")
    tasks: Mapped[list["MaintenanceTask"]] = relationship(back_populates="zone")


class Node(Base):
    __tablename__ = "nodes"
    __table_args__ = (
        CheckConstraint("condition_score >= 0 AND condition_score <= 100", name="ck_node_condition"),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    code: Mapped[str] = mapped_column(String(32), unique=True, nullable=False, index=True)
    name: Mapped[str] = mapped_column(String(120), nullable=False)
    node_type: Mapped[str] = mapped_column(String(32), nullable=False)  # manhole, inlet, junction, outfall, pump_station
    zone_id: Mapped[int] = mapped_column(ForeignKey("zones.id", ondelete="RESTRICT"), nullable=False, index=True)

    lat: Mapped[float] = mapped_column(Float, nullable=False)
    lng: Mapped[float] = mapped_column(Float, nullable=False)
    elevation_m: Mapped[float] = mapped_column(Float, nullable=False)
    invert_level_m: Mapped[float] = mapped_column(Float, nullable=False)

    condition_score: Mapped[float] = mapped_column(Float, default=80.0, nullable=False)  # 0 (poor) - 100 (good)
    status: Mapped[str] = mapped_column(String(32), default="operational", nullable=False)  # operational, degraded, blocked, offline
    notes: Mapped[Optional[str]] = mapped_column(Text, nullable=True)

    is_synthetic: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=utc_now, nullable=False)
    updated_at: Mapped[datetime] = mapped_column(DateTime, default=utc_now, onupdate=utc_now, nullable=False)

    zone: Mapped["Zone"] = relationship(back_populates="nodes")
    outgoing_edges: Mapped[list["Edge"]] = relationship(
        back_populates="from_node",
        foreign_keys="Edge.from_node_id",
    )
    incoming_edges: Mapped[list["Edge"]] = relationship(
        back_populates="to_node",
        foreign_keys="Edge.to_node_id",
    )
    incidents: Mapped[list["Incident"]] = relationship(back_populates="linked_node")
    tasks: Mapped[list["MaintenanceTask"]] = relationship(back_populates="node")


class Edge(Base):
    __tablename__ = "edges"
    __table_args__ = (
        CheckConstraint("from_node_id != to_node_id", name="ck_edge_no_self_loop"),
        CheckConstraint("silt_level_pct >= 0 AND silt_level_pct <= 100", name="ck_edge_silt"),
        CheckConstraint("condition_score >= 0 AND condition_score <= 100", name="ck_edge_condition"),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    code: Mapped[str] = mapped_column(String(32), unique=True, nullable=False, index=True)
    from_node_id: Mapped[int] = mapped_column(ForeignKey("nodes.id", ondelete="RESTRICT"), nullable=False, index=True)
    to_node_id: Mapped[int] = mapped_column(ForeignKey("nodes.id", ondelete="RESTRICT"), nullable=False, index=True)
    zone_id: Mapped[int] = mapped_column(ForeignKey("zones.id", ondelete="RESTRICT"), nullable=False, index=True)

    pipe_type: Mapped[str] = mapped_column(String(32), default="closed_pipe", nullable=False)  # closed_pipe, open_nala, box_culvert
    diameter_mm: Mapped[int] = mapped_column(Integer, default=600, nullable=False)
    length_m: Mapped[float] = mapped_column(Float, nullable=False)
    silt_level_pct: Mapped[float] = mapped_column(Float, default=15.0, nullable=False)  # 0 (clean) - 100 (full)
    condition_score: Mapped[float] = mapped_column(Float, default=80.0, nullable=False)  # 0 (poor) - 100 (good)
    status: Mapped[str] = mapped_column(String(32), default="clear", nullable=False)  # clear, partial_blockage, blocked, damaged

    is_synthetic: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=utc_now, nullable=False)
    updated_at: Mapped[datetime] = mapped_column(DateTime, default=utc_now, onupdate=utc_now, nullable=False)

    zone: Mapped["Zone"] = relationship(back_populates="edges")
    from_node: Mapped["Node"] = relationship(back_populates="outgoing_edges", foreign_keys=[from_node_id])
    to_node: Mapped["Node"] = relationship(back_populates="incoming_edges", foreign_keys=[to_node_id])
    incidents: Mapped[list["Incident"]] = relationship(back_populates="linked_edge")
    tasks: Mapped[list["MaintenanceTask"]] = relationship(back_populates="edge")


class Incident(Base):
    __tablename__ = "incidents"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    code: Mapped[str] = mapped_column(String(32), unique=True, nullable=False, index=True)
    title: Mapped[str] = mapped_column(String(160), nullable=False)
    description: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    category: Mapped[str] = mapped_column(String(32), nullable=False, index=True)  # waterlogging, blockage, overflow, collapse, silt_buildup
    severity: Mapped[str] = mapped_column(String(16), nullable=False, index=True)  # low, medium, high, critical
    status: Mapped[str] = mapped_column(String(32), default="open", nullable=False, index=True)  # open, investigating, linked_duplicate, task_created, resolved

    lat: Mapped[float] = mapped_column(Float, nullable=False)
    lng: Mapped[float] = mapped_column(Float, nullable=False)
    zone_id: Mapped[int] = mapped_column(ForeignKey("zones.id", ondelete="RESTRICT"), nullable=False, index=True)
    linked_node_id: Mapped[Optional[int]] = mapped_column(ForeignKey("nodes.id", ondelete="SET NULL"), nullable=True, index=True)
    linked_edge_id: Mapped[Optional[int]] = mapped_column(ForeignKey("edges.id", ondelete="SET NULL"), nullable=True, index=True)

    reported_by: Mapped[Optional[str]] = mapped_column(String(80), nullable=True)
    evidence_note: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    evidence_url: Mapped[Optional[str]] = mapped_column(String(255), nullable=True)

    duplicate_of_id: Mapped[Optional[int]] = mapped_column(ForeignKey("incidents.id", ondelete="SET NULL"), nullable=True)
    reported_at: Mapped[datetime] = mapped_column(DateTime, default=utc_now, nullable=False, index=True)
    updated_at: Mapped[datetime] = mapped_column(DateTime, default=utc_now, onupdate=utc_now, nullable=False)
    is_synthetic: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)

    zone: Mapped["Zone"] = relationship(back_populates="incidents")
    linked_node: Mapped[Optional["Node"]] = relationship(back_populates="incidents")
    linked_edge: Mapped[Optional["Edge"]] = relationship(back_populates="incidents")
    duplicate_of: Mapped[Optional["Incident"]] = relationship(remote_side=[id])
    tasks: Mapped[list["MaintenanceTask"]] = relationship(back_populates="incident")


class MaintenanceTask(Base):
    __tablename__ = "maintenance_tasks"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    code: Mapped[str] = mapped_column(String(32), unique=True, nullable=False, index=True)
    title: Mapped[str] = mapped_column(String(160), nullable=False)
    action_type: Mapped[str] = mapped_column(String(32), nullable=False)  # desilt, clear_blockage, repair_structure, inspect
    priority: Mapped[str] = mapped_column(String(16), default="medium", nullable=False)  # low, medium, high, critical
    status: Mapped[str] = mapped_column(String(32), default="planned", nullable=False)  # planned, assigned, in_progress, completed, cancelled
    assigned_team: Mapped[Optional[str]] = mapped_column(String(80), nullable=True)

    zone_id: Mapped[Optional[int]] = mapped_column(ForeignKey("zones.id", ondelete="SET NULL"), nullable=True, index=True)
    incident_id: Mapped[Optional[int]] = mapped_column(ForeignKey("incidents.id", ondelete="SET NULL"), nullable=True, index=True)
    node_id: Mapped[Optional[int]] = mapped_column(ForeignKey("nodes.id", ondelete="SET NULL"), nullable=True, index=True)
    edge_id: Mapped[Optional[int]] = mapped_column(ForeignKey("edges.id", ondelete="SET NULL"), nullable=True, index=True)

    due_date: Mapped[Optional[datetime]] = mapped_column(DateTime, nullable=True)
    notes: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=utc_now, nullable=False)
    completed_at: Mapped[Optional[datetime]] = mapped_column(DateTime, nullable=True)
    is_synthetic: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)

    zone: Mapped[Optional["Zone"]] = relationship(back_populates="tasks")
    incident: Mapped[Optional["Incident"]] = relationship(back_populates="tasks")
    node: Mapped[Optional["Node"]] = relationship(back_populates="tasks")
    edge: Mapped[Optional["Edge"]] = relationship(back_populates="tasks")


class Intervention(Base):
    __tablename__ = "interventions"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    code: Mapped[str] = mapped_column(String(32), unique=True, nullable=False, index=True)
    name: Mapped[str] = mapped_column(String(160), nullable=False)
    description: Mapped[Optional[str]] = mapped_column(Text, nullable=True)

    actions_json: Mapped[str] = mapped_column(Text, nullable=False)
    baseline_metrics_json: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    proposed_metrics_json: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    delta_summary_json: Mapped[Optional[str]] = mapped_column(Text, nullable=True)

    status: Mapped[str] = mapped_column(String(24), default="preview", nullable=False)  # preview, applied
    is_synthetic: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=utc_now, nullable=False)


class RiskSnapshot(Base):
    __tablename__ = "risk_snapshots"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    trigger: Mapped[str] = mapped_column(String(48), nullable=False)  # seed, manual_recompute
    avg_node_risk: Mapped[float] = mapped_column(Float, nullable=False)
    avg_edge_risk: Mapped[float] = mapped_column(Float, nullable=False)
    max_risk_score: Mapped[float] = mapped_column(Float, nullable=False)
    high_risk_nodes: Mapped[int] = mapped_column(Integer, nullable=False)
    high_risk_edges: Mapped[int] = mapped_column(Integer, nullable=False)
    disconnected_nodes: Mapped[int] = mapped_column(Integer, nullable=False)
    summary_json: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    is_synthetic: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=utc_now, nullable=False)
