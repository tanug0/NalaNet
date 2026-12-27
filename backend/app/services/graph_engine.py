from collections import deque
from typing import Any, Iterable

import networkx as nx


def _attr(obj: Any, key: str, default: Any = None) -> Any:
    if isinstance(obj, dict):
        return obj.get(key, default)
    return getattr(obj, key, default)


def build_drainage_graph(
    nodes: Iterable[Any],
    edges: Iterable[Any],
    *,
    exclude_blocked: bool = False,
) -> nx.DiGraph:
    """Build a NetworkX DiGraph where edges point downstream (from_node_id -> to_node_id)."""
    graph = nx.DiGraph()
    blocked_nodes: set[int] = set()

    for node in nodes:
        node_id = int(_attr(node, "id"))
        status = _attr(node, "status", "operational")
        if exclude_blocked and status in {"blocked", "offline"}:
            blocked_nodes.add(node_id)
        graph.add_node(
            node_id,
            code=_attr(node, "code"),
            name=_attr(node, "name"),
            node_type=_attr(node, "node_type"),
            zone_id=_attr(node, "zone_id"),
            status=status,
            condition_score=float(_attr(node, "condition_score", 80.0)),
        )

    for edge in edges:
        edge_id = int(_attr(edge, "id"))
        u = int(_attr(edge, "from_node_id"))
        v = int(_attr(edge, "to_node_id"))
        status = _attr(edge, "status", "clear")
        if exclude_blocked and (status == "blocked" or u in blocked_nodes or v in blocked_nodes):
            continue
        if u not in graph or v not in graph:
            continue
        graph.add_edge(
            u,
            v,
            edge_id=edge_id,
            code=_attr(edge, "code"),
            zone_id=_attr(edge, "zone_id"),
            status=status,
            silt_level_pct=float(_attr(edge, "silt_level_pct", 0.0)),
            condition_score=float(_attr(edge, "condition_score", 80.0)),
            length_m=float(_attr(edge, "length_m", 0.0)),
        )

    return graph


def get_outfall_ids(graph: nx.DiGraph) -> list[int]:
    return sorted(
        node_id
        for node_id, data in graph.nodes(data=True)
        if data.get("node_type") == "outfall"
    )


def get_upstream_nodes(graph: nx.DiGraph, node_id: int) -> list[int]:
    if node_id not in graph:
        return []
    return sorted(nx.ancestors(graph, node_id))


def get_downstream_nodes(graph: nx.DiGraph, node_id: int) -> list[int]:
    if node_id not in graph:
        return []
    return sorted(nx.descendants(graph, node_id))


def get_upstream_catchment_count(graph: nx.DiGraph, node_id: int) -> int:
    """Count distinct upstream drainage nodes feeding into `node_id`."""
    return len(get_upstream_nodes(graph, node_id))


def get_outfall_reachability(
    graph: nx.DiGraph,
    outfall_ids: list[int] | None = None,
) -> dict[int, dict[str, Any]]:
    """Compute whether each node has a directed downstream path to any outfall."""
    outfalls = outfall_ids if outfall_ids is not None else get_outfall_ids(graph)
    reversed_graph = graph.reverse(copy=False)

    # Multi-source BFS upstream from all outfalls gives exact shortest downstream hops.
    distance: dict[int, int] = {}
    nearest_outfall: dict[int, int] = {}
    queue: deque[int] = deque()

    for outfall_id in outfalls:
        if outfall_id in reversed_graph:
            distance[outfall_id] = 0
            nearest_outfall[outfall_id] = outfall_id
            queue.append(outfall_id)

    while queue:
        current = queue.popleft()
        next_dist = distance[current] + 1
        for upstream in reversed_graph.neighbors(current):
            if upstream not in distance:
                distance[upstream] = next_dist
                nearest_outfall[upstream] = nearest_outfall[current]
                queue.append(upstream)

    result: dict[int, dict[str, Any]] = {}
    for node_id in sorted(graph.nodes()):
        reachable = node_id in distance
        result[node_id] = {
            "can_reach_outfall": reachable,
            "nearest_outfall_id": nearest_outfall.get(node_id),
            "hops_to_outfall": distance.get(node_id),
        }
    return result


def find_disconnected_segments(
    graph: nx.DiGraph,
    outfall_ids: list[int] | None = None,
) -> dict[str, Any]:
    """Identify nodes and directed edges that cannot reach any outfall."""
    reachability = get_outfall_reachability(graph, outfall_ids)
    disconnected_node_ids = sorted(
        node_id for node_id, info in reachability.items() if not info["can_reach_outfall"]
    )
    disconnected_set = set(disconnected_node_ids)

    subgraph = graph.subgraph(disconnected_set)
    components: list[dict[str, Any]] = []
    if disconnected_set:
        for idx, comp_nodes in enumerate(nx.weakly_connected_components(subgraph), start=1):
            node_list = sorted(comp_nodes)
            edge_codes = sorted(
                graph.edges[u, v].get("code", f"{u}->{v}")
                for u, v in subgraph.subgraph(node_list).edges()
            )
            components.append(
                {
                    "segment_index": idx,
                    "node_ids": node_list,
                    "node_codes": [graph.nodes[n].get("code", str(n)) for n in node_list],
                    "edge_codes": edge_codes,
                }
            )

    return {
        "disconnected_node_ids": disconnected_node_ids,
        "disconnected_node_codes": [graph.nodes[n].get("code", str(n)) for n in disconnected_node_ids],
        "disconnected_count": len(disconnected_node_ids),
        "segments": components,
    }
