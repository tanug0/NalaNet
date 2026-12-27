import json
from datetime import datetime, timedelta

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.db.models import (
    Edge,
    Incident,
    Intervention,
    MaintenanceTask,
    Node,
    RiskSnapshot,
    Zone,
)
from app.services.geo_utils import haversine_meters
from app.services.intervention_sim import preview_intervention
from app.services.risk_scorer import score_network_risk

# Fixed anchor timestamp so duplicate time-deltas are deterministic on every run.
BASE_TIME = datetime(2026, 12, 26, 10, 0, 0)

# Fictional basin centered near 18.5204 N, 73.8567 E (NOT real municipal infrastructure).
SYNTHETIC_ZONES = [
    {
        "code": "Z-NORTH",
        "name": "North Market Ward (Synthetic)",
        "description": "Fictional dense commercial upper catchment used for NalaNet prototype demonstration.",
    },
    {
        "code": "Z-CENTRAL",
        "name": "Central Civic Ward (Synthetic)",
        "description": "Fictional mid-basin collector network containing main trunk junctions.",
    },
    {
        "code": "Z-SOUTH",
        "name": "South Nala Corridor (Synthetic)",
        "description": "Fictional lower open-nala corridor discharging to two synthetic outfalls.",
    },
]

# 24 drainage nodes including 2 outfalls (OF-01, OF-02) and a 2-node unlinked spur (IN-N4, MH-N3).
SYNTHETIC_NODES = [
    # North Market Ward (8 nodes)
    ("IN-N1", "Bazaar Gate Inlet (Synthetic)", "inlet", "Z-NORTH", 18.5276, 73.8518, 566.5, 564.8, 72.0, "operational"),
    ("IN-N2", "Grain Yard Inlet (Synthetic)", "inlet", "Z-NORTH", 18.5272, 73.8554, 566.0, 564.2, 54.0, "degraded"),
    ("IN-N3", "Old Bus Stand Inlet (Synthetic)", "inlet", "Z-NORTH", 18.5262, 73.8588, 565.6, 563.8, 86.0, "operational"),
    ("MH-N1", "Market Cross Manhole (Synthetic)", "manhole", "Z-NORTH", 18.5256, 73.8538, 564.8, 562.6, 61.0, "operational"),
    ("MH-N2", "Station Road Manhole (Synthetic)", "manhole", "Z-NORTH", 18.5248, 73.8568, 564.2, 562.0, 44.0, "degraded"),
    ("JN-N1", "North Collector Junction (Synthetic)", "junction", "Z-NORTH", 18.5236, 73.8552, 563.4, 561.0, 58.0, "operational"),
    # Structurally disconnected lateral stub awaiting tie-in
    ("IN-N4", "East Lane Curb Inlet (Synthetic)", "inlet", "Z-NORTH", 18.5278, 73.8618, 566.2, 564.7, 79.0, "operational"),
    ("MH-N3", "Unlinked Stub Manhole (Synthetic)", "manhole", "Z-NORTH", 18.5264, 73.8626, 565.4, 563.6, 68.0, "offline"),
    # Central Civic Ward (8 nodes)
    ("IN-C1", "Town Hall Inlet (Synthetic)", "inlet", "Z-CENTRAL", 18.5228, 73.8520, 563.2, 561.4, 88.0, "operational"),
    ("IN-C2", "Library Square Inlet (Synthetic)", "inlet", "Z-CENTRAL", 18.5224, 73.8586, 562.9, 561.1, 66.0, "operational"),
    ("IN-C3", "Hospital East Inlet (Synthetic)", "inlet", "Z-CENTRAL", 18.5208, 73.8612, 561.8, 560.0, 91.0, "operational"),
    ("MH-C1", "Civic West Manhole (Synthetic)", "manhole", "Z-CENTRAL", 18.5218, 73.8538, 562.1, 559.8, 52.0, "operational"),
    ("MH-C2", "Civic East Manhole (Synthetic)", "manhole", "Z-CENTRAL", 18.5214, 73.8576, 561.7, 559.5, 49.0, "degraded"),
    ("MH-C3", "Park Edge Manhole (Synthetic)", "manhole", "Z-CENTRAL", 18.5196, 73.8598, 560.6, 558.4, 82.0, "operational"),
    ("JN-C1", "Central Trunk Junction (Synthetic)", "junction", "Z-CENTRAL", 18.5206, 73.8556, 561.0, 558.2, 34.0, "degraded"),
    ("JN-C2", "Mid-Basin Splitter (Synthetic)", "junction", "Z-CENTRAL", 18.5186, 73.8568, 559.8, 557.0, 74.0, "operational"),
    # South Nala Corridor (8 nodes including 2 outfalls)
    ("IN-S1", "Mill Road Inlet (Synthetic)", "inlet", "Z-SOUTH", 18.5178, 73.8532, 559.6, 557.9, 85.0, "operational"),
    ("IN-S2", "Depot Corner Inlet (Synthetic)", "inlet", "Z-SOUTH", 18.5170, 73.8606, 558.9, 557.1, 69.0, "operational"),
    ("MH-S1", "Canal West Manhole (Synthetic)", "manhole", "Z-SOUTH", 18.5166, 73.8548, 558.4, 556.0, 64.0, "operational"),
    ("MH-S2", "Canal East Manhole (Synthetic)", "manhole", "Z-SOUTH", 18.5160, 73.8588, 558.0, 555.6, 77.0, "operational"),
    ("JN-S1", "South Nala Confluence (Synthetic)", "junction", "Z-SOUTH", 18.5150, 73.8568, 557.1, 554.4, 56.0, "operational"),
    ("PS-S1", "Lift Pump Station S1 (Synthetic)", "pump_station", "Z-SOUTH", 18.5138, 73.8554, 556.2, 553.2, 71.0, "operational"),
    ("OF-01", "North Channel Outfall (Synthetic)", "outfall", "Z-SOUTH", 18.5122, 73.8542, 554.8, 551.8, 92.0, "operational"),
    ("OF-02", "South Canal Outfall (Synthetic)", "outfall", "Z-SOUTH", 18.5126, 73.8594, 555.0, 552.0, 89.0, "operational"),
]

# 30 directed edges (pure DAG). Edge DR-C11 (JN-C1 -> JN-C2) is blocked to create realistic operational isolation.
SYNTHETIC_EDGES = [
    # North (8 edges)
    ("DR-N01", "IN-N1", "MH-N1", "Z-NORTH", "closed_pipe", 450, 28.0, 76.0, "clear"),
    ("DR-N02", "IN-N2", "MH-N1", "Z-NORTH", "closed_pipe", 450, 62.0, 52.0, "partial_blockage"),
    ("DR-N03", "IN-N3", "MH-N2", "Z-NORTH", "closed_pipe", 450, 22.0, 84.0, "clear"),
    ("DR-N04", "IN-N1", "MH-N2", "Z-NORTH", "closed_pipe", 400, 35.0, 70.0, "clear"),
    ("DR-N05", "IN-N2", "JN-N1", "Z-NORTH", "closed_pipe", 450, 55.0, 58.0, "clear"),
    ("DR-N06", "MH-N1", "JN-N1", "Z-NORTH", "box_culvert", 800, 48.0, 64.0, "partial_blockage"),
    ("DR-N07", "MH-N2", "JN-N1", "Z-NORTH", "box_culvert", 800, 71.0, 46.0, "partial_blockage"),
    ("DR-N08", "IN-N4", "MH-N3", "Z-NORTH", "closed_pipe", 400, 42.0, 69.0, "clear"),  # disconnected stub
    # North -> Central & Central (11 edges)
    ("DR-C01", "JN-N1", "JN-C1", "Z-CENTRAL", "open_nala", 1200, 64.0, 55.0, "partial_blockage"),
    ("DR-C02", "IN-N3", "MH-C1", "Z-CENTRAL", "closed_pipe", 450, 18.0, 88.0, "clear"),
    ("DR-C03", "IN-C1", "MH-C1", "Z-CENTRAL", "closed_pipe", 450, 15.0, 90.0, "clear"),
    ("DR-C04", "IN-C2", "MH-C2", "Z-CENTRAL", "closed_pipe", 450, 46.0, 66.0, "clear"),
    ("DR-C05", "IN-C3", "MH-C3", "Z-CENTRAL", "closed_pipe", 450, 12.0, 94.0, "clear"),
    ("DR-C06", "MH-C1", "JN-C1", "Z-CENTRAL", "box_culvert", 900, 52.0, 60.0, "clear"),
    ("DR-C07", "MH-C2", "JN-C1", "Z-CENTRAL", "box_culvert", 900, 58.0, 48.0, "damaged"),
    ("DR-C08", "IN-C1", "JN-C1", "Z-CENTRAL", "closed_pipe", 400, 25.0, 82.0, "clear"),
    ("DR-C09", "IN-C2", "JN-C1", "Z-CENTRAL", "closed_pipe", 400, 39.0, 72.0, "clear"),
    ("DR-C10", "MH-C3", "JN-C2", "Z-CENTRAL", "box_culvert", 900, 19.0, 85.0, "clear"),
    ("DR-C11", "JN-C1", "JN-C2", "Z-CENTRAL", "open_nala", 1400, 88.0, 36.0, "blocked"),
    # Central -> South & South (11 edges)
    ("DR-S01", "JN-C2", "MH-S1", "Z-SOUTH", "open_nala", 1200, 32.0, 74.0, "clear"),
    ("DR-S02", "JN-C2", "MH-S2", "Z-SOUTH", "box_culvert", 1000, 26.0, 78.0, "clear"),
    ("DR-S03", "IN-S1", "MH-S1", "Z-SOUTH", "closed_pipe", 450, 14.0, 91.0, "clear"),
    ("DR-S04", "IN-S2", "MH-S2", "Z-SOUTH", "closed_pipe", 450, 38.0, 71.0, "clear"),
    ("DR-S05", "MH-S1", "JN-S1", "Z-SOUTH", "open_nala", 1200, 44.0, 65.0, "partial_blockage"),
    ("DR-S06", "MH-S2", "JN-S1", "Z-SOUTH", "box_culvert", 1000, 21.0, 81.0, "clear"),
    ("DR-S07", "JN-S1", "PS-S1", "Z-SOUTH", "box_culvert", 1500, 34.0, 70.0, "clear"),
    ("DR-S08", "PS-S1", "OF-01", "Z-SOUTH", "open_nala", 1600, 16.0, 90.0, "clear"),
    ("DR-S09", "MH-S2", "OF-02", "Z-SOUTH", "box_culvert", 1000, 19.0, 86.0, "clear"),
    ("DR-S10", "IN-S2", "PS-S1", "Z-SOUTH", "closed_pipe", 500, 24.0, 79.0, "clear"),
    ("DR-S11", "JN-S1", "OF-02", "Z-SOUTH", "open_nala", 1400, 29.0, 77.0, "clear"),
]

# 14 synthetic incidents including 3 deliberate duplicate pairs (location + time + category)
# and 1 contrasting different-category neighbor near Pair 1.
SYNTHETIC_INCIDENTS = [
    # Duplicate Pair 1 (waterlogging near JN-C1, ~33 m apart, 3 h apart)
    ("INC-001", "Knee-deep waterlogging at Central Trunk", "Synthetic citizen report of pooling after storm.", "waterlogging", "critical", "open", 18.5206, 73.8556, "Z-CENTRAL", "JN-C1", "DR-C11", "Ward Desk (Synthetic)", 2),
    ("INC-002", "Standing water blocking Central junction lane", "Second synthetic report near same junction.", "waterlogging", "high", "open", 18.5208, 73.8558, "Z-CENTRAL", "JN-C1", None, "Field Crew A (Synthetic)", 5),
    # Duplicate Pair 2 (blockage on DR-C11, ~45 m apart, 8 h apart)
    ("INC-003", "Debris jam in open nala downstream of JN-C1", "Synthetic visual inspection of choked channel.", "blockage", "critical", "investigating", 18.5197, 73.8561, "Z-CENTRAL", "JN-C1", "DR-C11", "Inspector R. (Synthetic)", 10),
    ("INC-004", "Solid waste blockage slowing trunk culvert", "Synthetic duplicate report near mid-trunk.", "blockage", "high", "open", 18.5194, 73.8564, "Z-CENTRAL", None, "DR-C11", "Hotline (Synthetic)", 18),
    # Duplicate Pair 3 (overflow near MH-N2, ~58 m apart, 14 h apart)
    ("INC-005", "Manhole overflow near Station Road", "Synthetic report of surcharge from MH-N2.", "overflow", "high", "open", 18.5248, 73.8568, "Z-NORTH", "MH-N2", "DR-N07", "Shopkeeper (Synthetic)", 20),
    ("INC-006", "Drain overflowing onto Station Road curb", "Follow-up synthetic overflow call.", "overflow", "medium", "open", 18.5252, 73.8572, "Z-NORTH", "MH-N2", None, "Ward Desk (Synthetic)", 34),
    # Non-duplicate contrast (close to INC-001 in space/time, different category)
    ("INC-007", "Heavy silt deposit spotted at Central grating", "Different category from INC-001 waterlogging.", "silt_buildup", "medium", "open", 18.5205, 73.8554, "Z-CENTRAL", "JN-C1", "DR-C07", "Field Crew B (Synthetic)", 6),
    # Remaining standalone incidents across all 3 zones
    ("INC-008", "Slow drainage near Grain Yard inlet", "Synthetic partial obstruction report.", "silt_buildup", "medium", "open", 18.5272, 73.8554, "Z-NORTH", "IN-N2", "DR-N02", "Hotline (Synthetic)", 42),
    ("INC-009", "Unlinked stub manhole cover sunk", "Synthetic report on disconnected spur.", "collapse", "medium", "investigating", 18.5264, 73.8626, "Z-NORTH", "MH-N3", "DR-N08", "Inspector S. (Synthetic)", 96),
    ("INC-010", "Cracked culvert wall at Civic East", "Synthetic structural damage report.", "collapse", "high", "task_created", 18.5214, 73.8576, "Z-CENTRAL", "MH-C2", "DR-C07", "Engineer K. (Synthetic)", 120),
    ("INC-011", "Minor gutter pooling at Town Hall", "Synthetic low-severity puddle.", "waterlogging", "low", "open", 18.5228, 73.8520, "Z-CENTRAL", "IN-C1", "DR-C03", "Citizen (Synthetic)", 140),
    ("INC-012", "Silt mound narrowing Canal West channel", "Synthetic pre-monsoon silt check.", "silt_buildup", "medium", "open", 18.5166, 73.8548, "Z-SOUTH", "MH-S1", "DR-S05", "Field Crew C (Synthetic)", 160),
    ("INC-013", "Trash rack fouling at Lift Pump S1", "Synthetic pump intake alert.", "blockage", "high", "open", 18.5138, 73.8554, "Z-SOUTH", "PS-S1", "DR-S07", "Operator (Synthetic)", 26),
    ("INC-014", "Resolved puddle near Hospital East", "Synthetic closed incident for baseline test.", "waterlogging", "low", "resolved", 18.5208, 73.8612, "Z-CENTRAL", "IN-C3", "DR-C05", "Field Crew A (Synthetic)", 200),
]

SYNTHETIC_TASKS = [
    ("TSK-001", "Clear trunk blockage on DR-C11", "clear_blockage", "critical", "planned", "Rapid Response Team 1", "Z-CENTRAL", "INC-003", "JN-C1", "DR-C11", 1),
    ("TSK-002", "Desilt Station Road connector DR-N07", "desilt", "high", "assigned", "Jetting Crew North", "Z-NORTH", "INC-005", "MH-N2", "DR-N07", 2),
    ("TSK-003", "Repair damaged culvert wall DR-C07", "repair_structure", "high", "in_progress", "Civil Patch Unit", "Z-CENTRAL", "INC-010", "MH-C2", "DR-C07", 4),
    ("TSK-004", "Inspect disconnected stub MH-N3", "inspect", "medium", "planned", "Survey Team B", "Z-NORTH", "INC-009", "MH-N3", "DR-N08", 5),
    ("TSK-005", "Desilt Canal West channel DR-S05", "desilt", "medium", "planned", "South Desilting Squad", "Z-SOUTH", "INC-012", "MH-S1", "DR-S05", 6),
    ("TSK-006", "Post-rain inspection at Hospital East", "inspect", "low", "completed", "Field Crew A", "Z-CENTRAL", "INC-014", "IN-C3", "DR-C05", -2),
]


def seed_database(db: Session) -> dict[str, int]:
    """Idempotently populate SQLite with clearly labelled synthetic demo data."""
    existing_zones = db.scalar(select(func.count(Zone.id))) or 0
    if existing_zones > 0:
        return {
            "zones": existing_zones,
            "nodes": db.scalar(select(func.count(Node.id))) or 0,
            "edges": db.scalar(select(func.count(Edge.id))) or 0,
            "incidents": db.scalar(select(func.count(Incident.id))) or 0,
            "tasks": db.scalar(select(func.count(MaintenanceTask.id))) or 0,
            "interventions": db.scalar(select(func.count(Intervention.id))) or 0,
            "risk_snapshots": db.scalar(select(func.count(RiskSnapshot.id))) or 0,
        }

    # 1. Zones
    zone_map: dict[str, Zone] = {}
    for item in SYNTHETIC_ZONES:
        zone = Zone(
            code=item["code"],
            name=item["name"],
            description=item["description"],
            is_synthetic=True,
        )
        db.add(zone)
        zone_map[item["code"]] = zone
    db.flush()

    # 2. Nodes
    node_map: dict[str, Node] = {}
    for code, name, node_type, z_code, lat, lng, elev, inv, cond, status in SYNTHETIC_NODES:
        node = Node(
            code=code,
            name=name,
            node_type=node_type,
            zone_id=zone_map[z_code].id,
            lat=lat,
            lng=lng,
            elevation_m=elev,
            invert_level_m=inv,
            condition_score=cond,
            status=status,
            notes="Synthetic demonstration node — not real municipal infrastructure.",
            is_synthetic=True,
        )
        db.add(node)
        node_map[code] = node
    db.flush()

    # 3. Edges
    edge_map: dict[str, Edge] = {}
    for code, u_code, v_code, z_code, pipe_type, diam, silt, cond, status in SYNTHETIC_EDGES:
        u = node_map[u_code]
        v = node_map[v_code]
        length_m = max(10.0, haversine_meters(u.lat, u.lng, v.lat, v.lng))
        edge = Edge(
            code=code,
            from_node_id=u.id,
            to_node_id=v.id,
            zone_id=zone_map[z_code].id,
            pipe_type=pipe_type,
            diameter_mm=diam,
            length_m=length_m,
            silt_level_pct=silt,
            condition_score=cond,
            status=status,
            is_synthetic=True,
        )
        db.add(edge)
        edge_map[code] = edge
    db.flush()

    # 4. Incidents
    inc_map: dict[str, Incident] = {}
    for (
        code,
        title,
        desc,
        cat,
        sev,
        status,
        lat,
        lng,
        z_code,
        n_code,
        e_code,
        reporter,
        hours_ago,
    ) in SYNTHETIC_INCIDENTS:
        inc = Incident(
            code=code,
            title=title,
            description=desc,
            category=cat,
            severity=sev,
            status=status,
            lat=lat,
            lng=lng,
            zone_id=zone_map[z_code].id,
            linked_node_id=node_map[n_code].id if n_code else None,
            linked_edge_id=edge_map[e_code].id if e_code else None,
            reported_by=reporter,
            evidence_note="Synthetic demo evidence note.",
            reported_at=BASE_TIME - timedelta(hours=hours_ago),
            is_synthetic=True,
        )
        db.add(inc)
        inc_map[code] = inc
    db.flush()

    # 5. Maintenance Tasks
    for (
        code,
        title,
        action_type,
        priority,
        status,
        team,
        z_code,
        inc_code,
        n_code,
        e_code,
        due_days,
    ) in SYNTHETIC_TASKS:
        task = MaintenanceTask(
            code=code,
            title=title,
            action_type=action_type,
            priority=priority,
            status=status,
            assigned_team=team,
            zone_id=zone_map[z_code].id if z_code else None,
            incident_id=inc_map[inc_code].id if inc_code else None,
            node_id=node_map[n_code].id if n_code else None,
            edge_id=edge_map[e_code].id if e_code else None,
            due_date=BASE_TIME + timedelta(days=due_days),
            completed_at=BASE_TIME - timedelta(hours=4) if status == "completed" else None,
            notes="Synthetic demonstration maintenance task.",
            is_synthetic=True,
        )
        db.add(task)
    db.flush()

    all_nodes = list(node_map.values())
    all_edges = list(edge_map.values())
    all_incidents = list(inc_map.values())

    # 6. Initial Intervention Preview (computed dynamically, NOT applied)
    sample_actions = [
        {"action_type": "clear_edge_blockage", "target_id": edge_map["DR-C11"].id, "target_silt_pct": 12.0},
        {"action_type": "repair_edge", "target_id": edge_map["DR-C07"].id, "target_condition_score": 88.0},
        {"action_type": "desilt_edge", "target_id": edge_map["DR-N07"].id, "target_silt_pct": 10.0},
    ]
    preview = preview_intervention(all_nodes, all_edges, all_incidents, sample_actions)
    db.add(
        Intervention(
            code="INT-001",
            name="Clear Central Trunk & Desilt Feeder (Preview)",
            description="Synthetic preview scenario evaluating blockage clearance on DR-C11, wall repair on DR-C07, and desilting DR-N07.",
            actions_json=json.dumps(sample_actions),
            baseline_metrics_json=json.dumps(preview["baseline"]),
            proposed_metrics_json=json.dumps(preview["proposed"]),
            delta_summary_json=json.dumps(preview["delta"]),
            status="preview",
            is_synthetic=True,
        )
    )

    # 7. Initial Risk Snapshot (computed dynamically from seeded data)
    risk_result = score_network_risk(all_nodes, all_edges, all_incidents)
    summary = risk_result["summary"]
    db.add(
        RiskSnapshot(
            trigger="seed",
            avg_node_risk=summary["avg_node_risk"],
            avg_edge_risk=summary["avg_edge_risk"],
            max_risk_score=summary["max_risk_score"],
            high_risk_nodes=summary["high_risk_nodes"],
            high_risk_edges=summary["high_risk_edges"],
            disconnected_nodes=summary["disconnected_nodes_operational"],
            summary_json=json.dumps(summary),
            is_synthetic=True,
        )
    )

    db.commit()

    return {
        "zones": len(zone_map),
        "nodes": len(node_map),
        "edges": len(edge_map),
        "incidents": len(inc_map),
        "tasks": len(SYNTHETIC_TASKS),
        "interventions": 1,
        "risk_snapshots": 1,
    }
