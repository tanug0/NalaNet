const API_BASE = (import.meta.env.VITE_API_BASE_URL || '').replace(/\/$/, '');

export function resolveMediaUrl(path) {
  if (!path) return '';
  if (path.startsWith('http://') || path.startsWith('https://')) return path;
  return `${API_BASE}${path}`;
}

export async function apiRequest(path, options = {}) {
  const url = `${API_BASE}${path}`;
  const isFormData = options.body instanceof FormData;
  const hasBody = options.body !== undefined && options.body !== null;

  const response = await fetch(url, {
    ...options,
    headers: {
      ...(hasBody && !isFormData ? { 'Content-Type': 'application/json' } : {}),
      ...(options.headers || {}),
    },
  });

  if (!response.ok) {
    let detail = `Request failed (${response.status})`;
    try {
      const payload = await response.json();
      if (Array.isArray(payload.detail)) {
        detail = payload.detail.map((d) => `${d.loc?.slice(-1)[0] || 'field'}: ${d.msg}`).join('; ');
      } else {
        detail = payload.detail || payload.message || detail;
      }
    } catch {
      // Keep fallback status text
    }
    throw new Error(detail);
  }

  if (response.status === 204) {
    return null;
  }
  return response.json();
}

export function buildQuery(params = {}) {
  const qs = new URLSearchParams();
  Object.entries(params).forEach(([key, value]) => {
    if (value !== undefined && value !== null && value !== '') {
      qs.set(key, String(value));
    }
  });
  const encoded = qs.toString();
  return encoded ? `?${encoded}` : '';
}

export const getHealth = () => apiRequest('/health');
export const getMeta = () => apiRequest('/api/v1/meta');
export const getZones = () => apiRequest('/api/v1/zones');
export const getDashboardSummary = (zoneId) =>
  apiRequest(`/api/v1/dashboard/summary${buildQuery({ zone_id: zoneId })}`);

export const getNetworkGeoJSON = (zoneId) =>
  apiRequest(`/api/v1/network/geojson${buildQuery({ zone_id: zoneId })}`);
export const getNodes = (params = {}) => apiRequest(`/api/v1/nodes${buildQuery(params)}`);
export const getNodeDetail = (nodeId) => apiRequest(`/api/v1/nodes/${nodeId}`);
export const getEdges = (params = {}) => apiRequest(`/api/v1/edges${buildQuery(params)}`);
export const getEdgeDetail = (edgeId) => apiRequest(`/api/v1/edges/${edgeId}`);

export const getIncidents = (params = {}) => apiRequest(`/api/v1/incidents${buildQuery(params)}`);
export const getIncidentDetail = (incidentId) => apiRequest(`/api/v1/incidents/${incidentId}`);
export const createIncident = (payload) =>
  apiRequest('/api/v1/incidents', { method: 'POST', body: JSON.stringify(payload) });
export const resolveIncident = (incidentId, resolutionNote) =>
  apiRequest(`/api/v1/incidents/${incidentId}/resolve`, {
    method: 'POST',
    body: JSON.stringify({ resolution_note: resolutionNote || null }),
  });
export const uploadIncidentEvidence = (incidentId, file) => {
  const formData = new FormData();
  formData.append('file', file);
  return apiRequest(`/api/v1/incidents/${incidentId}/evidence`, {
    method: 'POST',
    body: formData,
  });
};
export const checkDuplicateCandidates = (payload) =>
  apiRequest('/api/v1/incidents/check-duplicates', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
export const getIncidentDuplicates = (incidentId) =>
  apiRequest(`/api/v1/incidents/${incidentId}/duplicates`);

// Risk Intelligence
export const getRiskSummary = () => apiRequest('/api/v1/risk/summary');
export const getRiskRankings = (params = {}) =>
  apiRequest(`/api/v1/risk/rankings${buildQuery(params)}`);
export const getRiskExplanation = (entityType, entityId) =>
  apiRequest(`/api/v1/risk/explain/${entityType}/${entityId}`);
export const getDisconnectedSegments = () => apiRequest('/api/v1/risk/disconnected-segments');
export const recomputeRiskSnapshot = () =>
  apiRequest('/api/v1/risk/recompute', { method: 'POST' });

// Maintenance Tasks
export const getTasks = (params = {}) => apiRequest(`/api/v1/tasks${buildQuery(params)}`);
export const getTaskDetail = (taskId) => apiRequest(`/api/v1/tasks/${taskId}`);
export const createTask = (payload) =>
  apiRequest('/api/v1/tasks', { method: 'POST', body: JSON.stringify(payload) });
export const updateTask = (taskId, payload) =>
  apiRequest(`/api/v1/tasks/${taskId}`, { method: 'PATCH', body: JSON.stringify(payload) });
export const updateTaskStatus = (taskId, payload) =>
  apiRequest(`/api/v1/tasks/${taskId}/status`, { method: 'PATCH', body: JSON.stringify(payload) });
export const completeTaskWithEvidence = (taskId, completionNote, file) => {
  const formData = new FormData();
  if (completionNote) formData.append('completion_note', completionNote);
  if (file) formData.append('file', file);
  return apiRequest(`/api/v1/tasks/${taskId}/complete`, {
    method: 'POST',
    body: formData,
  });
};

// Interventions (Preview Only)
export const getInterventions = (params = {}) =>
  apiRequest(`/api/v1/interventions${buildQuery(params)}`);
export const getInterventionDetail = (interventionId) =>
  apiRequest(`/api/v1/interventions/${interventionId}`);
export const previewIntervention = (actions) =>
  apiRequest('/api/v1/interventions/preview', {
    method: 'POST',
    body: JSON.stringify({ actions }),
  });
export const saveInterventionPreview = (payload) =>
  apiRequest('/api/v1/interventions', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
export const deleteIntervention = (interventionId) =>
  apiRequest(`/api/v1/interventions/${interventionId}`, { method: 'DELETE' });

// 3D Digital Twin
export const getTwinScene = (zoneId) =>
  apiRequest(`/api/v1/twin/scene${buildQuery({ zone_id: zoneId })}`);
