import math

EARTH_RADIUS_M = 6_371_000.0


def haversine_meters(lat1: float, lng1: float, lat2: float, lng2: float) -> float:
    """Return great-circle distance in meters between two WGS84 points."""
    phi1 = math.radians(lat1)
    phi2 = math.radians(lat2)
    d_phi = math.radians(lat2 - lat1)
    d_lambda = math.radians(lng2 - lng1)

    a = (
        math.sin(d_phi / 2.0) ** 2
        + math.cos(phi1) * math.cos(phi2) * math.sin(d_lambda / 2.0) ** 2
    )
    c = 2.0 * math.atan2(math.sqrt(a), math.sqrt(max(0.0, 1.0 - a)))
    return round(EARTH_RADIUS_M * c, 2)


def project_to_local_meters(
    lat: float,
    lng: float,
    origin_lat: float,
    origin_lng: float,
) -> tuple[float, float]:
    """Project lat/lng to local east (x) and north (z) offsets in meters."""
    cos_lat = math.cos(math.radians(origin_lat))
    x = math.radians(lng - origin_lng) * EARTH_RADIUS_M * cos_lat
    z = -math.radians(lat - origin_lat) * EARTH_RADIUS_M
    return round(x, 2), round(z, 2)
