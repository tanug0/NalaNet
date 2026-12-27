from collections import defaultdict
from typing import Any, Iterable

from app.core.constants import RISK_LEVEL_THRESHOLDS
from app.services.graph_engine import (
    _attr,
    build_drainage_graph,
    find_disconnected_segments,
    get_outfall_ids,
    get_outfall_reachability,
    get_upstream_catchment_count,
)

SEVERITY_WEIGHTS = {
    "critical": 12.0,
    "high": 8.0,
    "medium": 5.0,
    "low": 2.0,
}

INACTIVE_INCIDENT_STATUSES = {"resolved", "linked_duplicate"}

EDGE_STATUS_PENALTY = {
    "clear": 0.0,
    "partial_blockage": 8.0,
    "damaged": 10.0,
    "blocked": 14.0,
}

NODE_STATUS_PENALTY = {
    "operational": 0.0,
    "degraded": 9.0,
    "blocked": 18.0,
    "offline": 18.0,
}

MAX_CONDITION_PTS = 25.0
MAX_SILT_BLOCKAGE_PTS = 30.0
MAX_INCIDENT_PTS = 25.0
MAX_CATCHMENT_PTS = 20.0


def classify_risk_level(score: float) -> str:
    if score >= RISK_LEVEL_THRESHOLDS["critical"]:
        return "critical"
    if score >= RISK_LEVEL_THRESHOLDS["high"]:
        return "high"
    if score >= RISK_LEVEL_THRESHOLDS["medium"]:
        return "medium"
    return "low"


def _compute_incident_points(incident_list: list[Any]) -> tuple[float, int, str | None]:
    active = [
        inc for inc in incident_list if _attr(inc, "status", "open") not in INACTIVE_INCIDENT_STATUSES
    ]
    raw_sum = sum(SEVERITY_WEIGHTS.get(_attr(inc, "severity", "low"), 2.0) for inc in active)
    points = round(min(MAX_INCIDENT_PTS, raw_sum), 2)
    note = None
    if active:
        sev_summary = ", ".join(
            f"{_attr(inc, 'code', '?')} ({_attr(inc, 'severity', 'low')})" for inc in active[:3]
        )
        note = f"{len(active)} active incident(s): {sev_summary}"
        if len(active) > 3:
            note += f" +{len(active) - 3} more"
    return points, len(active), note


def score_network_risk(
    nodes: Iterable[Any],
    edges: Iterable[Any],
    incidents: Iterable[Any] = (),
) -> dict[str, Any]:
    """Compute explainable deterministic risk scores (0-100) for every node and edge."""
    node_list = list(nodes)
    edge_list = list(edges)
    incident_list = list(incidents)

    structural_graph = build_drainage_graph(node_list, edge_list, exclude_blocked=False)
    operational_graph = build_drainage_graph(node_list, edge_list, exclude_blocked=True)
    outfall_ids = get_outfall_ids(structural_graph)

    structural_reach = get_outfall_reachability(structural_graph, outfall_ids)
    operational_reach = get_outfall_reachability(operational_graph, outfall_ids)
    structural_disconnected = find_disconnected_segments(structural_graph, outfall_ids)
    operational_disconnected = find_disconnected_segments(operational_graph, outfall_ids)

    node_incidents: dict[int, list[Any]] = defaultdict(list)
    edge_incidents: dict[int, list[Any]] = defaultdict(list)
    for inc in incident_list:
        ln_id = _attr(inc, "linked_node_id")
        le_id = _attr(inc, "linked_edge_id")
        if ln_id is not None:
            node_incidents[int(ln_id)].append(inc)
        if le_id is not None:
            edge_incidents[int(le_id)].append(inc)

    adjacent_edge_silt: dict[int, list[float]] = defaultdict(list)
    for edge in edge_list:
        silt = float(_attr(edge, "silt_level_pct", 0.0))
        adjacent_edge_silt[int(_attr(edge, "from_node_id"))].append(silt)
        adjacent_edge_silt[int(_attr(edge, "to_node_id"))].append(silt)

    upstream_counts: dict[int, int] = {
        int(_attr(n, "id")): get_upstream_catchment_count(structural_graph, int(_attr(n, "id")))
        for n in node_list
    }
    max_catchment = max(upstream_counts.values(), default=1) or 1

    node_scores: list[dict[str, Any]] = []
    for node in node_list:
        nid = int(_attr(node, "id"))
        code = _attr(node, "code", str(nid))
        node_type = _attr(node, "node_type", "manhole")
        status = _attr(node, "status", "operational")
        condition_score = max(0.0, min(100.0, float(_attr(node, "condition_score", 80.0))))

        cond_pts = round(((100.0 - condition_score) / 100.0) * MAX_CONDITION_PTS, 2)

        adj_silt_vals = adjacent_edge_silt.get(nid, [])
        avg_adj_silt = sum(adj_silt_vals) / len(adj_silt_vals) if adj_silt_vals else 0.0
        silt_pts = round(
            min(
                MAX_SILT_BLOCKAGE_PTS,
                NODE_STATUS_PENALTY.get(status, 0.0) + (avg_adj_silt * 0.14),
            ),
            2,
        )

        inc_pts, active_inc_count, inc_note = _compute_incident_points(node_incidents.get(nid, []))

        upstream_count = upstream_counts.get(nid, 0)
        can_reach_struct = structural_reach.get(nid, {}).get("can_reach_outfall", False)
        can_reach_op = operational_reach.get(nid, {}).get("can_reach_outfall", False)
        # Blocked/offline assets also lose operational path.
        disconnected_boost = 0.0
        if node_type != "outfall" and not can_reach_op:
            disconnected_boost = 4.0
        catchment_pts = round(
            min(MAX_CATCHMENT_PTS, (upstream_count / max_catchment) * 16.0 + disconnected_boost),
            2,
        )

        total_score = round(
            max(0.0, min(100.0, cond_pts + silt_pts + inc_pts + catchment_pts)),
            1,
        )
        level = classify_risk_level(total_score)

        explanation = [f"Condition {condition_score:.0f}/100 contributes {cond_pts:.1f} pts"]
        explanation.append(
            f"Status '{status}' & avg adjacent silt {avg_adj_silt:.0f}% contribute {silt_pts:.1f} pts"
        )
        if inc_note:
            explanation.append(f"{inc_note} contribute {inc_pts:.1f} pts")
        else:
            explanation.append("No active linked incidents (0.0 pts)")
        catch_note = f"{upstream_count} upstream node(s) contribute {catchment_pts:.1f} pts"
        if node_type != "outfall" and not can_reach_struct:
            catch_note += " (structurally disconnected from outfall)"
        elif node_type != "outfall" and not can_reach_op:
            catch_note += " (operationally isolated by blockage)"
        explanation.append(catch_note)

        node_scores.append(
            {
                "entity_type": "node",
                "entity_id": nid,
                "code": code,
                "name": _attr(node, "name"),
                "zone_id": _attr(node, "zone_id"),
                "node_type": node_type,
                "status": status,
                "score": total_score,
                "level": level,
                "can_reach_outfall_structural": can_reach_struct,
                "can_reach_outfall_operational": can_reach_op,
                "upstream_catchment_count": upstream_count,
                "active_incident_count": active_inc_count,
                "factors": {
                    "condition": cond_pts,
                    "silt_blockage": silt_pts,
                    "incidents": inc_pts,
                    "catchment_impact": catchment_pts,
                },
                "explanation": explanation,
            }
        )

    edge_scores: list[dict[str, Any]] = []
    for edge in edge_list:
        eid = int(_attr(edge, "id"))
        code = _attr(edge, "code", str(eid))
        from_id = int(_attr(edge, "from_node_id"))
        to_id = int(_attr(edge, "to_node_id"))
        status = _attr(edge, "status", "clear")
        silt_pct = max(0.0, min(100.0, float(_attr(edge, "silt_level_pct", 0.0))))
        condition_score = max(0.0, min(100.0, float(_attr(edge, "condition_score", 80.0))))

        cond_pts = round(((100.0 - condition_score) / 100.0) * MAX_CONDITION_PTS, 2)
        silt_pts = round(
            min(
                MAX_SILT_BLOCKAGE_PTS,
                (silt_pct / 100.0) * 18.0 + EDGE_STATUS_PENALTY.get(status, 0.0),
            ),
            2,
        )
        inc_pts, active_inc_count, inc_note = _compute_incident_points(edge_incidents.get(eid, []))

        upstream_count = 1 + upstream_counts.get(from_id, 0)
        can_reach_struct = structural_reach.get(to_id, {}).get("can_reach_outfall", False)
        can_reach_op = status != "blocked" and operational_reach.get(to_id, {}).get(
            "can_reach_outfall", False
        )
        disconnected_boost = 4.0 if not can_reach_op else 0.0
        catchment_pts = round(
            min(
                MAX_CATCHMENT_PTS,
                (upstream_count / max(max_catchment + 1, 1)) * 16.0 + disconnected_boost,
            ),
            2,
        )

        total_score = round(
            max(0.0, min(100.0, cond_pts + silt_pts + inc_pts + catchment_pts)),
            1,
        )
        level = classify_risk_level(total_score)

        explanation = [f"Condition {condition_score:.0f}/100 contributes {cond_pts:.1f} pts"]
        explanation.append(
            f"Silt {silt_pct:.0f}% & status '{status}' contribute {silt_pts:.1f} pts"
        )
        if inc_note:
            explanation.append(f"{inc_note} contribute {inc_pts:.1f} pts")
        else:
            explanation.append("No active linked incidents (0.0 pts)")
        catch_note = f"{upstream_count} draining node(s) upstream contribute {catchment_pts:.1f} pts"
        if not can_reach_struct:
            catch_note += " (downstream path missing outfall)"
        elif not can_reach_op:
            catch_note += " (operationally disconnected)"
        explanation.append(catch_note)

        edge_scores.append(
            {
                "entity_type": "edge",
                "entity_id": eid,
                "code": code,
                "zone_id": _attr(edge, "zone_id"),
                "from_node_id": from_id,
                "to_node_id": to_id,
                "status": status,
                "silt_level_pct": silt_pct,
                "score": total_score,
                "level": level,
                "can_reach_outfall_structural": can_reach_struct,
                "can_reach_outfall_operational": can_reach_op,
                "upstream_catchment_count": upstream_count,
                "active_incident_count": active_inc_count,
                "factors": {
                    "condition": cond_pts,
                    "silt_blockage": silt_pts,
                    "incidents": inc_pts,
                    "catchment_impact": catchment_pts,
                },
                "explanation": explanation,
            }
        )

    node_scores.sort(key=lambda item: (-item["score"], item["code"]))
    edge_scores.sort(key=lambda item: (-item["score"], item["code"]))

    avg_node = round(sum(n["score"] for n in node_scores) / len(node_scores), 2) if node_scores else 0.0
    avg_edge = round(sum(e["score"] for e in edge_scores) / len(edge_scores), 2) if edge_scores else 0.0
    max_score = max(
        [n["score"] for n in node_scores] + [e["score"] for e in edge_scores],
        default=0.0,
    )
    high_nodes = sum(1 for n in node_scores if n["level"] in {"high", "critical"})
    high_edges = sum(1 for e in edge_scores if e["level"] in {"high", "critical"})

    return {
        "summary": {
            "avg_node_risk": avg_node,
            "avg_edge_risk": avg_edge,
            "max_risk_score": max_score,
            "high_risk_nodes": high_nodes,
            "high_risk_edges": high_edges,
            "total_nodes": len(node_scores),
            "total_edges": len(edge_scores),
            "disconnected_nodes_structural": structural_disconnected["disconnected_count"],
            "disconnected_nodes_operational": operational_disconnected["disconnected_count"],
            "structural_disconnected_codes": structural_disconnected["disconnected_node_codes"],
            "operational_disconnected_codes": operational_disconnected["disconnected_node_codes"],
        },
        "nodes": node_scores,
        "edges": edge_scores,
        "disconnected_segments_structural": structural_disconnected["segments"],
        "disconnected_segments_operational": operational_disconnected["segments"],
    }
