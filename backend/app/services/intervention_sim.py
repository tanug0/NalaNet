from typing import Any, Iterable

from app.services.graph_engine import _attr
from app.services.risk_scorer import score_network_risk


def _clone_node(node: Any) -> dict[str, Any]:
    return {
        "id": int(_attr(node, "id")),
        "code": _attr(node, "code"),
        "name": _attr(node, "name"),
        "node_type": _attr(node, "node_type"),
        "zone_id": _attr(node, "zone_id"),
        "status": _attr(node, "status", "operational"),
        "condition_score": float(_attr(node, "condition_score", 80.0)),
    }


def _clone_edge(edge: Any) -> dict[str, Any]:
    return {
        "id": int(_attr(edge, "id")),
        "code": _attr(edge, "code"),
        "from_node_id": int(_attr(edge, "from_node_id")),
        "to_node_id": int(_attr(edge, "to_node_id")),
        "zone_id": _attr(edge, "zone_id"),
        "status": _attr(edge, "status", "clear"),
        "silt_level_pct": float(_attr(edge, "silt_level_pct", 0.0)),
        "condition_score": float(_attr(edge, "condition_score", 80.0)),
        "length_m": float(_attr(edge, "length_m", 0.0)),
    }


def _clone_incident(inc: Any) -> dict[str, Any]:
    return {
        "id": int(_attr(inc, "id")),
        "code": _attr(inc, "code"),
        "severity": _attr(inc, "severity", "low"),
        "status": _attr(inc, "status", "open"),
        "linked_node_id": _attr(inc, "linked_node_id"),
        "linked_edge_id": _attr(inc, "linked_edge_id"),
    }


def preview_intervention(
    nodes: Iterable[Any],
    edges: Iterable[Any],
    incidents: Iterable[Any],
    actions: Iterable[dict[str, Any]],
) -> dict[str, Any]:
    """Evaluate proposed actions on an in-memory copy of the network without DB mutation."""
    node_copies = [_clone_node(n) for n in nodes]
    edge_copies = [_clone_edge(e) for e in edges]
    incident_copies = [_clone_incident(i) for i in incidents]

    baseline = score_network_risk(node_copies, edge_copies, incident_copies)

    # Apply actions only to cloned dicts.
    nodes_by_id = {n["id"]: n for n in node_copies}
    edges_by_id = {e["id"]: e for e in edge_copies}
    applied_actions: list[dict[str, Any]] = []

    for action in actions:
        action_type = action["action_type"]
        target_id = int(action["target_id"])

        if action_type == "desilt_edge":
            edge = edges_by_id.get(target_id)
            if not edge:
                raise ValueError(f"Edge id {target_id} not found")
            target_silt = action.get("target_silt_pct")
            edge["silt_level_pct"] = float(target_silt if target_silt is not None else 10.0)
            if edge["status"] == "partial_blockage":
                edge["status"] = "clear"
            applied_actions.append({"action_type": action_type, "target_code": edge["code"]})

        elif action_type == "clear_edge_blockage":
            edge = edges_by_id.get(target_id)
            if not edge:
                raise ValueError(f"Edge id {target_id} not found")
            edge["status"] = "clear"
            edge["silt_level_pct"] = min(edge["silt_level_pct"], float(action.get("target_silt_pct") or 12.0))
            applied_actions.append({"action_type": action_type, "target_code": edge["code"]})

        elif action_type == "repair_edge":
            edge = edges_by_id.get(target_id)
            if not edge:
                raise ValueError(f"Edge id {target_id} not found")
            target_cond = action.get("target_condition_score")
            edge["condition_score"] = float(target_cond if target_cond is not None else 90.0)
            if edge["status"] == "damaged":
                edge["status"] = "clear"
            applied_actions.append({"action_type": action_type, "target_code": edge["code"]})

        elif action_type == "repair_node":
            node = nodes_by_id.get(target_id)
            if not node:
                raise ValueError(f"Node id {target_id} not found")
            target_cond = action.get("target_condition_score")
            node["condition_score"] = float(target_cond if target_cond is not None else 90.0)
            if node["status"] == "degraded":
                node["status"] = "operational"
            applied_actions.append({"action_type": action_type, "target_code": node["code"]})

        elif action_type == "unblock_node":
            node = nodes_by_id.get(target_id)
            if not node:
                raise ValueError(f"Node id {target_id} not found")
            node["status"] = "operational"
            applied_actions.append({"action_type": action_type, "target_code": node["code"]})

        else:
            raise ValueError(f"Unsupported action_type: {action_type}")

    proposed = score_network_risk(node_copies, edge_copies, incident_copies)

    base_summary = baseline["summary"]
    prop_summary = proposed["summary"]

    delta_summary = {
        "avg_node_risk_delta": round(prop_summary["avg_node_risk"] - base_summary["avg_node_risk"], 2),
        "avg_edge_risk_delta": round(prop_summary["avg_edge_risk"] - base_summary["avg_edge_risk"], 2),
        "max_risk_score_delta": round(prop_summary["max_risk_score"] - base_summary["max_risk_score"], 2),
        "high_risk_nodes_delta": prop_summary["high_risk_nodes"] - base_summary["high_risk_nodes"],
        "high_risk_edges_delta": prop_summary["high_risk_edges"] - base_summary["high_risk_edges"],
        "reconnected_nodes": (
            base_summary["disconnected_nodes_operational"] - prop_summary["disconnected_nodes_operational"]
        ),
    }

    before_nodes = {n["entity_id"]: n for n in baseline["nodes"]}
    before_edges = {e["entity_id"]: e for e in baseline["edges"]}

    affected_assets: list[dict[str, Any]] = []
    for n in proposed["nodes"]:
        prev = before_nodes[n["entity_id"]]
        if abs(n["score"] - prev["score"]) >= 0.1 or (
            n["can_reach_outfall_operational"] != prev["can_reach_outfall_operational"]
        ):
            affected_assets.append(
                {
                    "entity_type": "node",
                    "entity_id": n["entity_id"],
                    "code": n["code"],
                    "before_score": prev["score"],
                    "after_score": n["score"],
                    "delta": round(n["score"] - prev["score"], 1),
                    "before_level": prev["level"],
                    "after_level": n["level"],
                    "reconnected": n["can_reach_outfall_operational"] and not prev["can_reach_outfall_operational"],
                }
            )

    for e in proposed["edges"]:
        prev = before_edges[e["entity_id"]]
        if abs(e["score"] - prev["score"]) >= 0.1 or (
            e["can_reach_outfall_operational"] != prev["can_reach_outfall_operational"]
        ):
            affected_assets.append(
                {
                    "entity_type": "edge",
                    "entity_id": e["entity_id"],
                    "code": e["code"],
                    "before_score": prev["score"],
                    "after_score": e["score"],
                    "delta": round(e["score"] - prev["score"], 1),
                    "before_level": prev["level"],
                    "after_level": e["level"],
                    "reconnected": e["can_reach_outfall_operational"] and not prev["can_reach_outfall_operational"],
                }
            )

    affected_assets.sort(key=lambda item: item["delta"])

    return {
        "preview_only": True,
        "applied_actions": applied_actions,
        "baseline": base_summary,
        "proposed": prop_summary,
        "delta": delta_summary,
        "affected_assets": affected_assets,
    }
