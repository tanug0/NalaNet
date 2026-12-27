DATA_SOURCE_LABEL = "synthetic_demo"

SYNTHETIC_DATA_DISCLAIMER = (
    "Synthetic demonstration dataset representing a fictional urban ward drainage network. "
    "Not connected to live municipal systems, sensors, or validated hydraulic simulation."
)

RISK_LEVEL_THRESHOLDS = {
    "critical": 75.0,
    "high": 55.0,
    "medium": 35.0,
    "low": 0.0,
}

# Initial deterministic duplicate-detection rules (location + time + category)
DUPLICATE_MAX_DISTANCE_METERS = 150.0
DUPLICATE_MAX_HOURS_APART = 72.0
DUPLICATE_SCORE_THRESHOLD = 65.0
