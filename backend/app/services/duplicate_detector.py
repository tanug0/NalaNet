from datetime import datetime
from typing import Any, Iterable

from app.core.constants import (
    DUPLICATE_MAX_DISTANCE_METERS,
    DUPLICATE_MAX_HOURS_APART,
    DUPLICATE_SCORE_THRESHOLD,
)
from app.services.geo_utils import haversine_meters
from app.services.graph_engine import _attr

LOCATION_MAX_PTS = 35.0
TIME_MAX_PTS = 25.0
CATEGORY_MATCH_PTS = 40.0


def _hours_apart(dt1: datetime, dt2: datetime) -> float:
    return round(abs((dt1 - dt2).total_seconds()) / 3600.0, 2)


def find_duplicate_candidates(
    target: Any,
    existing_incidents: Iterable[Any],
    *,
    max_distance_m: float = DUPLICATE_MAX_DISTANCE_METERS,
    max_hours_apart: float = DUPLICATE_MAX_HOURS_APART,
    score_threshold: float = DUPLICATE_SCORE_THRESHOLD,
) -> list[dict[str, Any]]:
    """Return deterministic duplicate candidates using distance, time, and category only."""
    target_id = _attr(target, "id")
    target_lat = float(_attr(target, "lat"))
    target_lng = float(_attr(target, "lng"))
    target_cat = str(_attr(target, "category", "")).strip().lower()
    target_time: datetime = _attr(target, "reported_at")

    candidates: list[dict[str, Any]] = []

    for other in existing_incidents:
        other_id = _attr(other, "id")
        if target_id is not None and other_id == target_id:
            continue

        other_lat = float(_attr(other, "lat"))
        other_lng = float(_attr(other, "lng"))
        other_cat = str(_attr(other, "category", "")).strip().lower()
        other_time: datetime = _attr(other, "reported_at")

        distance_m = haversine_meters(target_lat, target_lng, other_lat, other_lng)
        hours_diff = _hours_apart(target_time, other_time)
        category_match = target_cat == other_cat and target_cat != ""

        loc_pts = (
            round(LOCATION_MAX_PTS * (1.0 - distance_m / max_distance_m), 2)
            if distance_m <= max_distance_m
            else 0.0
        )
        time_pts = (
            round(TIME_MAX_PTS * (1.0 - hours_diff / max_hours_apart), 2)
            if hours_diff <= max_hours_apart
            else 0.0
        )
        cat_pts = CATEGORY_MATCH_PTS if category_match else 0.0

        total_score = round(loc_pts + time_pts + cat_pts, 1)
        if total_score < score_threshold:
            continue

        reasons: list[str] = []
        if distance_m <= max_distance_m:
            reasons.append(f"Within {distance_m:.1f} m (limit {max_distance_m:.0f} m)")
        if hours_diff <= max_hours_apart:
            reasons.append(f"Reported {hours_diff:.1f} h apart (limit {max_hours_apart:.0f} h)")
        if category_match:
            reasons.append(f"Matching category: {target_cat}")

        candidates.append(
            {
                "candidate_id": other_id,
                "candidate_code": _attr(other, "code"),
                "title": _attr(other, "title"),
                "category": other_cat,
                "status": _attr(other, "status"),
                "distance_m": distance_m,
                "hours_apart": hours_diff,
                "category_match": category_match,
                "score": total_score,
                "score_breakdown": {
                    "location": loc_pts,
                    "time": time_pts,
                    "category": cat_pts,
                },
                "reasons": reasons,
            }
        )

    candidates.sort(key=lambda item: (-item["score"], item["distance_m"], item["hours_apart"]))
    return candidates
