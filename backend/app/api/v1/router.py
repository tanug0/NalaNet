from fastapi import APIRouter

from app.api.v1 import dashboard, incidents, interventions, network, risk, tasks, twin
from app.core.config import settings
from app.core.constants import DATA_SOURCE_LABEL, SYNTHETIC_DATA_DISCLAIMER

api_router = APIRouter()
api_router.include_router(dashboard.router)
api_router.include_router(network.router)
api_router.include_router(incidents.router)
api_router.include_router(risk.router)
api_router.include_router(tasks.router)
api_router.include_router(interventions.router)
api_router.include_router(twin.router)


@api_router.get("/meta", tags=["system"])
def get_meta() -> dict:
    return {
        "name": settings.app_name,
        "version": settings.app_version,
        "environment": settings.environment,
        "data_source": DATA_SOURCE_LABEL,
        "disclaimer": SYNTHETIC_DATA_DISCLAIMER,
        "stage": "stage_3_api",
        "modules": [
            "dashboard",
            "map",
            "incidents",
            "assets",
            "risk",
            "tasks",
            "twin",
            "interventions",
        ],
    }
