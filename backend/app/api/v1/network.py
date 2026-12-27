from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.api.v1.helpers import (
    load_network_risk,
    paginate,
    serialize_edge,
    serialize_incident,
    serialize_node,
    serialize_zone,
)
from app.core.constants import DATA_SOURCE_LABEL, SYNTHETIC_DATA_DISCLAIMER
from app.db.models import Edge, Node, Zone
from app.db.session import get_db
from app.schemas.domain import EdgeCreate, EdgeUpdate, NodeCreate, NodeUpdate
from app.services.graph_engine import (
    build_drainage_graph,
    get_downstream_nodes,
    get_upstream_nodes,
)

router = APIRouter(tags=["network"])


@router.get("/zones")
def list_zones(db: Session = Depends(get_db)) -> dict:
    zones = db.query(Zone).order_by(Zone.code).all()
    return {
        "data_source": DATA_SOURCE_LABEL,
        "disclaimer": SYNTHETIC_DATA_DISCLAIMER,
        "items": [serialize_zone(z) for z in zones],
        "total": len(zones),
    }


@router.get("/nodes")
def list_nodes(
    zone_id: int | None = Query(default=None, ge=1),
    node_type: str | None = Query(default=None),
    node_status: str | None = Query(default=None, alias="status"),
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=50, ge=1, le=200),
    db: Session = Depends(get_db),
) -> dict:
    query = db.query(Node).order_by(Node.code)
    if zone_id is not None:
        query = query.filter(Node.zone_id == zone_id)
    if node_type:
        query = query.filter(Node.node_type == node_type)
    if node_status:
        query = query.filter(Node.status == node_status)

    items, meta = paginate(query, page, page_size)
    _, _, _, risk = load_network_risk(db)
    risk_by_id = {n["entity_id"]: n for n in risk["nodes"]}

    return {
        "data_source": DATA_SOURCE_LABEL,
        "items": [serialize_node(n, risk_by_id.get(n.id)) for n in items],
        **meta,
    }


@router.post("/nodes", status_code=status.HTTP_201_CREATED)
def create_node(payload: NodeCreate, db: Session = Depends(get_db)) -> dict:
    zone = db.query(Zone).filter(Zone.id == payload.zone_id).first()
    if not zone:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Zone not found.")

    node = Node(**payload.model_dump())
    db.add(node)
    try:
        db.commit()
    except IntegrityError as exc:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"Node with code '{payload.code}' already exists.",
        ) from exc
    db.refresh(node)
    return serialize_node(node)


@router.get("/nodes/{node_id}")
def get_node_detail(node_id: int, db: Session = Depends(get_db)) -> dict:
    node = db.query(Node).filter(Node.id == node_id).first()
    if not node:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Node not found.")

    nodes, edges, _, risk = load_network_risk(db)
    risk_entry = next((n for n in risk["nodes"] if n["entity_id"] == node.id), None)
    graph = build_drainage_graph(nodes, edges, exclude_blocked=False)
    node_code_by_id = {n.id: n.code for n in nodes}

    return {
        "data_source": DATA_SOURCE_LABEL,
        "node": serialize_node(node, risk_entry),
        "risk": risk_entry,
        "incoming_edges": [serialize_edge(e) for e in node.incoming_edges],
        "outgoing_edges": [serialize_edge(e) for e in node.outgoing_edges],
        "upstream_node_codes": [node_code_by_id[nid] for nid in get_upstream_nodes(graph, node.id)],
        "downstream_node_codes": [node_code_by_id[nid] for nid in get_downstream_nodes(graph, node.id)],
        "incidents": [serialize_incident(i) for i in node.incidents],
    }


@router.patch("/nodes/{node_id}")
def update_node(node_id: int, payload: NodeUpdate, db: Session = Depends(get_db)) -> dict:
    node = db.query(Node).filter(Node.id == node_id).first()
    if not node:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Node not found.")

    for field, value in payload.model_dump(exclude_unset=True).items():
        setattr(node, field, value)
    db.commit()
    db.refresh(node)
    return serialize_node(node)


@router.get("/edges")
def list_edges(
    zone_id: int | None = Query(default=None, ge=1),
    edge_status: str | None = Query(default=None, alias="status"),
    pipe_type: str | None = Query(default=None),
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=50, ge=1, le=200),
    db: Session = Depends(get_db),
) -> dict:
    query = db.query(Edge).order_by(Edge.code)
    if zone_id is not None:
        query = query.filter(Edge.zone_id == zone_id)
    if edge_status:
        query = query.filter(Edge.status == edge_status)
    if pipe_type:
        query = query.filter(Edge.pipe_type == pipe_type)

    items, meta = paginate(query, page, page_size)
    _, _, _, risk = load_network_risk(db)
    risk_by_id = {e["entity_id"]: e for e in risk["edges"]}

    return {
        "data_source": DATA_SOURCE_LABEL,
        "items": [serialize_edge(e, risk_by_id.get(e.id)) for e in items],
        **meta,
    }


@router.post("/edges", status_code=status.HTTP_201_CREATED)
def create_edge(payload: EdgeCreate, db: Session = Depends(get_db)) -> dict:
    if payload.from_node_id == payload.to_node_id:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="from_node_id and to_node_id must differ.",
        )
    if not db.query(Zone).filter(Zone.id == payload.zone_id).first():
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Zone not found.")
    if not db.query(Node).filter(Node.id == payload.from_node_id).first():
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="from_node not found.")
    if not db.query(Node).filter(Node.id == payload.to_node_id).first():
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="to_node not found.")

    edge = Edge(**payload.model_dump())
    db.add(edge)
    try:
        db.commit()
    except IntegrityError as exc:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"Edge with code '{payload.code}' already exists.",
        ) from exc
    db.refresh(edge)
    return serialize_edge(edge)


@router.get("/edges/{edge_id}")
def get_edge_detail(edge_id: int, db: Session = Depends(get_db)) -> dict:
    edge = db.query(Edge).filter(Edge.id == edge_id).first()
    if not edge:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Edge not found.")

    _, _, _, risk = load_network_risk(db)
    risk_entry = next((e for e in risk["edges"] if e["entity_id"] == edge.id), None)

    return {
        "data_source": DATA_SOURCE_LABEL,
        "edge": serialize_edge(edge, risk_entry),
        "risk": risk_entry,
        "incidents": [serialize_incident(i) for i in edge.incidents],
    }


@router.patch("/edges/{edge_id}")
def update_edge(edge_id: int, payload: EdgeUpdate, db: Session = Depends(get_db)) -> dict:
    edge = db.query(Edge).filter(Edge.id == edge_id).first()
    if not edge:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Edge not found.")

    for field, value in payload.model_dump(exclude_unset=True).items():
        setattr(edge, field, value)
    db.commit()
    db.refresh(edge)
    return serialize_edge(edge)


@router.get("/network/geojson")
def get_network_geojson(
    zone_id: int | None = Query(default=None, ge=1),
    db: Session = Depends(get_db),
) -> dict:
    nodes, edges, _, risk = load_network_risk(db)
    node_by_id = {n.id: n for n in nodes}
    node_risk = {n["entity_id"]: n for n in risk["nodes"]}
    edge_risk = {e["entity_id"]: e for e in risk["edges"]}

    features: list[dict] = []

    for node in nodes:
        if zone_id is not None and node.zone_id != zone_id:
            continue
        r = node_risk.get(node.id, {})
        features.append(
            {
                "type": "Feature",
                "id": f"node-{node.id}",
                "geometry": {
                    "type": "Point",
                    "coordinates": [node.lng, node.lat],
                },
                "properties": {
                    "entity_type": "node",
                    "id": node.id,
                    "code": node.code,
                    "name": node.name,
                    "node_type": node.node_type,
                    "zone_id": node.zone_id,
                    "zone_code": node.zone.code if node.zone else None,
                    "status": node.status,
                    "condition_score": node.condition_score,
                    "elevation_m": node.elevation_m,
                    "invert_level_m": node.invert_level_m,
                    "risk_score": r.get("score", 0.0),
                    "risk_level": r.get("level", "low"),
                    "can_reach_outfall_structural": r.get("can_reach_outfall_structural", False),
                    "can_reach_outfall_operational": r.get("can_reach_outfall_operational", False),
                    "is_synthetic": node.is_synthetic,
                },
            }
        )

    for edge in edges:
        if zone_id is not None and edge.zone_id != zone_id:
            continue
        u = node_by_id.get(edge.from_node_id)
        v = node_by_id.get(edge.to_node_id)
        if not u or not v:
            continue
        r = edge_risk.get(edge.id, {})
        features.append(
            {
                "type": "Feature",
                "id": f"edge-{edge.id}",
                "geometry": {
                    "type": "LineString",
                    "coordinates": [[u.lng, u.lat], [v.lng, v.lat]],
                },
                "properties": {
                    "entity_type": "edge",
                    "id": edge.id,
                    "code": edge.code,
                    "from_node_id": edge.from_node_id,
                    "from_node_code": u.code,
                    "to_node_id": edge.to_node_id,
                    "to_node_code": v.code,
                    "zone_id": edge.zone_id,
                    "zone_code": edge.zone.code if edge.zone else None,
                    "pipe_type": edge.pipe_type,
                    "diameter_mm": edge.diameter_mm,
                    "length_m": edge.length_m,
                    "silt_level_pct": edge.silt_level_pct,
                    "condition_score": edge.condition_score,
                    "status": edge.status,
                    "risk_score": r.get("score", 0.0),
                    "risk_level": r.get("level", "low"),
                    "can_reach_outfall_structural": r.get("can_reach_outfall_structural", False),
                    "can_reach_outfall_operational": r.get("can_reach_outfall_operational", False),
                    "is_synthetic": edge.is_synthetic,
                },
            }
        )

    return {
        "type": "FeatureCollection",
        "metadata": {
            "data_source": DATA_SOURCE_LABEL,
            "disclaimer": SYNTHETIC_DATA_DISCLAIMER,
            "zone_filter_id": zone_id,
            "feature_count": len(features),
        },
        "features": features,
    }
