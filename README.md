# NalaNet — Urban Drainage Intelligence Platform

Hackathon prototype (target deadline: **30 December 2026**) built for municipal drainage maintenance teams to identify, investigate, and prioritize drainage failures using incident evidence, mapped drainage infrastructure, and deterministic graph-based network analysis.

> **Synthetic Demonstration Data & Scope Disclaimer**
> All drainage assets, coordinates, incidents, maintenance tasks, risk scores, and intervention previews in this repository use **clearly labelled synthetic demonstration data** representing a fictional urban ward basin (3 zones, 24 drainage nodes including 2 outfalls, 30 directed edges, 14 incidents, 6 maintenance tasks, 1 saved intervention preview, and 1 risk snapshot).
>
> **NalaNet does NOT:**
> - Connect to live municipal systems or real drainage telemetry/sensors.
> - Perform validated hydraulic or hydrological flow simulation (3D flow indicators are purely illustrative direction markers).
> - Use fake AI / black-box ML models for risk scoring or duplicate detection.

---

## Problem Statement & Solution

Municipal drainage teams often work with fragmented citizen complaints, static spreadsheets, and disconnected GIS layers, making it difficult to pinpoint which single blocked conduit isolates an entire upstream neighborhood or which incident reports refer to the same failure.

**NalaNet** unifies incident triage, mapped drainage infrastructure, maintenance work orders, explainable graph-risk scoring, cloned-graph intervention previews, and a lightweight 3D subsurface digital twin into a single dark command-center workspace powered by a real FastAPI + SQLite backend.

---

## Architecture & Technology Stack

```text
NalaNet/
├── backend/
│   ├── app/
│   │   ├── api/v1/          # REST routers: dashboard, network, incidents, risk, tasks, interventions, twin
│   │   ├── core/            # Config (pydantic-settings) and deterministic algorithm constants
│   │   ├── db/              # SQLite session, 7 SQLAlchemy models, idempotent synthetic seed
│   │   ├── schemas/         # Pydantic v2 request/response validation
│   │   ├── services/        # NetworkX graph engine, risk scorer, duplicate detector, intervention preview, geo projection
│   │   └── main.py          # FastAPI entrypoint, CORS, static /uploads, lifespan seed
│   ├── data/uploads/        # Local uploaded incident & task completion evidence images
│   ├── tests/               # Pytest unit & API integration tests (16 tests)
│   └── requirements.txt
└── frontend/
    ├── src/
    │   ├── api/             # Centralized /api/v1 fetch client + multipart upload helper
    │   ├── components/      # Reusable dark command-center UI primitives & synthetic-data notice
    │   ├── context/         # Global Zone filter context
    │   ├── layouts/         # Responsive CommandShell (sidebar, header, live API health badge)
    │   ├── modules/
    │   │   ├── dashboard/     # /             Command Dashboard
    │   │   ├── map/           # /map          2D GIS Network Map (React Leaflet + OSM)
    │   │   ├── incidents/     # /incidents    Incident CRUD, evidence upload, duplicate check
    │   │   ├── risk/          # /risk         Explainable Risk Intelligence & disconnected segments
    │   │   ├── tasks/         # /tasks        Maintenance tasks & completion evidence upload
    │   │   ├── interventions/ # /interventions Before/After cloned-graph previews (no live mutation)
    │   │   └── twin/          # /twin         Lazy-loaded 3D Digital Twin (R3F + Drei + Three.js)
    │   └── utils/           # Shared risk colors, enums, and date/label formatters
    ├── tailwind.config.js
    └── vite.config.js
```

### Stack
- **Frontend:** React `18.3.1`, Vite `5.4.11`, JavaScript, Tailwind CSS `3.4.15`, React Router `6.28.0`, Leaflet `1.9.4` + React Leaflet `4.2.1`, Recharts `2.13.3`, Three.js `0.169.0` + `@react-three/fiber` `8.17.10` + `@react-three/drei` `9.114.3`, Lucide React
- **Backend:** Python (`3.14.2` verified; `>=3.12` supported), FastAPI, Uvicorn, SQLite, SQLAlchemy `2.x`, NetworkX `3.x`, Pydantic `v2`, `pytest`, `httpx`

---

## Features & Deterministic Workflow

1. **Command Dashboard (`/`)** — Live KPIs (zones, nodes, edges, active incidents, critical/high assets, disconnected nodes), Recharts risk distribution bar chart, critical priority asset table, zone-level rollup, and recent incidents.
2. **2D GIS Network Map (`/map`)** — OpenStreetMap basemap with dark styling, GeoJSON directed pipes and nodes from `/api/v1/network/geojson`, risk-based color encoding, blocked conduit dashed styling, incident markers, layer toggles, legend, Asset Inspector, and deep-link support (`?focusType=node|edge&focusId={id}`).
3. **Incident Management (`/incidents`)** — Filterable/paginated table, detail drawer (`?incidentId={id}`), new incident modal with linked node auto-fill coordinates, photo evidence upload (`.jpg`/`.jpeg`/`.png`/`.webp`, max 5 MB), resolve workflow, and **deterministic duplicate candidate checking** (location `35 pts` + time `25 pts` + category `40 pts`, threshold `65.0`; never auto-merges).
4. **Risk Intelligence (`/risk`)** — Network risk summary, manual snapshot recomputation, ranked nodes/edges with filters, explainable score breakdown (Condition `25`, Silt/Blockage `30`, Open Incidents `25`, Catchment Impact `20`), factor bar chart, structural vs. operational disconnected segments, and links straight to the 2D Map.
5. **Maintenance Tasks (`/tasks`)** — Work order table, KPI strip, creation modal linked to incidents/nodes/edges, team assignment & status transitions, and completion workflow with photo evidence upload.
6. **Before / After Intervention Preview (`/interventions`)** — Multi-action scenario builder evaluated on an in-memory **cloned NetworkX graph** (`POST /api/v1/interventions/preview`) showing before/after KPIs, delta bar charts, reconnected upstream nodes, affected asset table, and saved preview management (`GET/POST/DELETE /api/v1/interventions`). **Preview only — never mutates live network assets.**
7. **3D Drainage Digital Twin (`/twin`)** — Lazy-loaded procedural Three.js / React Three Fiber subsurface scene driven directly by `GET /api/v1/twin/scene`, distinct geometry for outfalls/pump stations/junctions/manholes, vertical shaft risers up to a reference ground grid, risk-based coloring, blocked pipe indicators, illustrative downstream direction hints, hover tooltips, asset inspector, camera presets (`Fit Network`, `Top-Down`, `Focus Blocked`, `Outfalls`), read-only Before/After overlay from saved previews, and WebGL error/fallback screen.

---

## Local Setup & Run Instructions

### Prerequisites
- **Python 3.12+** (tested on Python `3.14.2`)
- **Node.js 20+** and **npm** (tested on Node `v24.13.0` / npm `11.6.2`)

### 1. Backend (FastAPI + SQLite)
```powershell
cd backend
python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt
uvicorn app.main:app --host 127.0.0.1 --port 8000 --reload
```
On startup, the backend initializes `backend/data/nalanet.db` and runs the **idempotent** synthetic data seed automatically.
- Health check: `http://127.0.0.1:8000/health`
- Interactive OpenAPI docs: `http://127.0.0.1:8000/docs`

### 2. Frontend (React + Vite)
In a second terminal:
```powershell
cd frontend
npm install
npm run dev -- --host 127.0.0.1 --port 5173
```
- Application URL: `http://127.0.0.1:5173`
- Vite dev proxy automatically forwards `/api`, `/health`, and `/uploads` to `http://127.0.0.1:8000`.

### 3. Tests & Production Build
```powershell
# Backend unit + API integration tests
backend\.venv\Scripts\python.exe -m pytest backend\tests -v

# Frontend production build
npm --prefix frontend run build
```

---

## Environment Configuration

### Backend (`backend/.env.example`)
| Variable | Default | Purpose |
| --- | --- | --- |
| `APP_NAME` | `NalaNet API` | FastAPI title & health response |
| `ENVIRONMENT` | `development` | Environment label |
| `DATABASE_URL` | `sqlite:///./data/nalanet.db` | SQLAlchemy DB URL |
| `UPLOAD_DIR` | `./data/uploads` | Local directory for incident/task photo uploads |
| `CORS_ORIGINS` | `http://localhost:5173,http://127.0.0.1:5173` | Comma-separated allowed browser origins |

### Frontend (`frontend/.env.example`)
| Variable | Default | Purpose |
| --- | --- | --- |
| `VITE_API_BASE_URL` | *(empty — uses Vite dev proxy)* | Backend origin URL when deployed separately |

---

## Known Limitations

- **Single-workspace, no authentication:** Designed strictly as a hackathon prototype; production use requires auth/RBAC.
- **Synthetic dataset only:** Fictional ward coordinates and asset states are used for demonstration.
- **No live sensors or municipal API integration:** Updates occur only through user actions in the UI/API.
- **No validated hydraulic simulation:** Risk scores and intervention previews use deterministic graph reachability and weighted heuristics; 3D flow beads show illustrative direction only.
- **Local file storage:** Uploaded images are stored on disk under `backend/data/uploads/` (not cloud object storage).
- **Preview-only interventions:** Saving or running an intervention scenario does not mutate live asset rows.

---

## Credits

- Map tiles & data: [OpenStreetMap](https://www.openstreetmap.org/) contributors (via Leaflet & React Leaflet).
- Open-source stack: FastAPI, SQLAlchemy, NetworkX, Pydantic, React, Vite, Tailwind CSS, Recharts, Three.js, React Three Fiber, Drei, and Lucide Icons.
