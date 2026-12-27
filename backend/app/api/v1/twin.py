from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session

from app.api.v1.helpers import load_network_risk
from app.core.constants import DATA_SOURCE_LABEL, SYNTHETIC_DATA_DISCLAIMER
from app.db.session import get_db
from app.services.geo_utils import project_to_local_meters

router = APIRouter(prefix="/twin", tags=["twin"])


@router.get("/scene")
def get_digital_twin_scene(
    zone_id: int | None = Query(default=None, ge=1),
    db: Session = Depends(get_db),
) -> dict:
    """Return lightweight procedural 3D geometry derived from live DB network records."""
    nodes, edges, _, risk = load_network_risk(db)
    if not nodes:
        return {
            "data_source": DATA_SOURCE_LABEL,
            "disclaimer": SYNTHETIC_DATA_DISCLAIMER,
            "origin": None,
            "bounds": None,
            "nodes": [],
            "edges": [],
        }

    # Anchor local coordinates to full-network centroid for stable camera framing.
    origin_lat = sum(n.lat for n in nodes) / len(nodes)
    origin_lng = sum(n.lng for n in nodes) / len(nodes)
    base_elevation = min(n.invert_level_m for n in nodes)

    node_risk = {n["entity_id"]: n for n in risk["nodes"]}
    edge_risk = {e["entity_id"]: e for e in risk["edges"]}

    visible_nodes = [n for n in nodes if zone_id is None or n.zone_id == zone_id]
    visible_node_ids = {n.id for n in visible_nodes}

    scene_nodes: list[dict] = []
    pos_by_id: dict[int, dict[str, float]] = {}

    for node in visible_nodes:
        x, z = project_to_local_meters(node.lat, node.lng, origin_lat, origin_lng)
        y_ground = round(node.elevation_m - base_elevation, 2)
        y_invert = round(node.invert_level_m - base_elevation, 2)
        pos_by_id[node.id] = {"x": x, "y": y_invert, "z": z}

        r = node_risk.get(node.id, {})
        scene_nodes.append(
            {
                "id": node.id,
                "code": node.code,
                "name": node.name,
                "node_type": node.node_type,
                "zone_id": node.zone_id,
                "zone_code": node.zone.code if node.zone else None,
                "status": node.status,
                "condition_score": node.condition_score,
                "risk_score": r.get("score", 0.0),
                "risk_level": r.get("level", "low"),
                "can_reach_outfall_structural": r.get("can_reach_outfall_structural", False),
                "can_reach_outfall_operational": r.get("can_reach_outfall_operational", False),
                "position": {"x": x, "y": y_invert, "z": z},
                "ground_y": y_ground,
                "depth_m": round(max(0.5, y_ground - y_invert), 2),
                "is_synthetic": node.is_synthetic,
            }
        )

    scene_edges: list[dict] = []
    for edge in edges:
        if edge.from_node_id not in visible_node_ids or edge.to_node_id not in visible_node_ids:
            continue
        r = edge_risk.get(edge.id, {})
        scene_edges.append(
            {
                "id": edge.id,
                "code": edge.code,
                "from_node_id": edge.from_node_id,
                "to_node_id": edge.to_node_id,
                "zone_id": edge.zone_id,
                "pipe_type": edge.pipe_type,
                "diameter_mm": edge.diameter_mm,
                "length_m": edge.length_m,
                "silt_level_pct": edge.silt_level_pct,
                "condition_score": edge.condition_score,
                "status": edge.status,
                "risk_score": r.get("score", 0.0),
                "risk_level": r.get("level", "low"),
                "can_reach_outfall_operational": r.get("can_reach_outfall_operational", False),
                "start": pos_by_id[edge.from_node_id],
                "end": pos_by_id[edge.to_node_id],
                "radius_m": round(max(0.35, edge.diameter_mm / 1000.0 * 1.8), 3),
                "is_synthetic": edge.is_synthetic,
            }
        )

    xs = [n["position"]["x"] for n in scene_nodes]
    ys = [n["position"]["y"] for n in scene_nodes]
    zs = [n["position"]["z"] for n in scene_nodes]

    return {
        "data_source": DATA_SOURCE_LABEL,
        "disclaimer": SYNTHETIC_DATA_DISCLAIMER,
        "geometry_note": "Local meter projection derived from synthetic lat/lng and invert elevations.",
        "origin": {
            "lat": round(origin_lat, 6),
            "lng": round(origin_lng, 6),
            "base_invert_m": round(base_elevation, 2),
        },
        "bounds": {
            "min_x": min(xs),
            "max_x": max(xs),
            "min_y": min(ys),
            "max_y": max(ys),
            "min_z": min(zs),
            "max_z": max(zs),
        }
        if scene_nodes
        else None,
        "summary": {
            "node_count": len(scene_nodes),
            "edge_count": len(scene_edges),
            "blocked_edges": sum(1 for e in scene_edges if e["status"] == "blocked"),
            "outfall_count": sum(1 for n in scene_nodes if n["node_type"] == "outfall"),
        },
        "nodes": scene_nodes,
        "edges": scene_edges,
    }
