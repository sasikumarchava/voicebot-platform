import axios from "axios";

const api = axios.create({
  baseURL: "/api",
  headers: { "Content-Type": "application/json" },
});

export default api;

// --- Bots ---
export const botsApi = {
  list: () => api.get("/bots").then((r) => r.data),
  get: (id: string) => api.get(`/bots/${id}`).then((r) => r.data),
  create: (data: unknown) => api.post("/bots", data).then((r) => r.data),
  update: (id: string, data: unknown) => api.patch(`/bots/${id}`, data).then((r) => r.data),
  delete: (id: string) => api.delete(`/bots/${id}`),
  duplicate: (id: string) => api.post(`/bots/${id}/duplicate`).then((r) => r.data),
};

// --- Settings ---
export const settingsApi = {
  get: () => api.get("/settings/raw").then((r) => r.data),
  getMasked: () => api.get("/settings").then((r) => r.data),
  update: (data: unknown) => api.put("/settings", data).then((r) => r.data),
  patch: (data: unknown) => api.patch("/settings", data).then((r) => r.data),
  getCartesiaVoices: () => api.get("/settings/cartesia/voices").then((r) => r.data),
  getCartesiaModels: () => api.get("/settings/cartesia/models").then((r) => r.data),
  getLLMModels: () => api.get("/settings/llm/models").then((r) => r.data),
  getToolsCatalog: () => api.get("/settings/tools/catalog").then((r) => r.data),
};

// --- Calls ---
export const callsApi = {
  list: () => api.get("/calls").then((r) => r.data),
  get: (id: string) => api.get(`/calls/${id}`).then((r) => r.data),
  startOutbound: (data: unknown) => api.post("/calls/outbound", data).then((r) => r.data),
};

// --- Bolna Agent ---
export const bolnaApi = {
  syncAgent: (botId: string) => api.post(`/bolna/sync/${botId}`).then((r) => r.data),
};

// --- Campaigns ---
export const campaignsApi = {
  list: () => api.get("/campaigns").then((r) => r.data),
  get: (id: string) => api.get(`/campaigns/${id}`).then((r) => r.data),
  create: (data: unknown) => api.post("/campaigns", data).then((r) => r.data),
  update: (id: string, data: unknown) => api.put(`/campaigns/${id}`, data).then((r) => r.data),
  delete: (id: string) => api.delete(`/campaigns/${id}`),
  addContacts: (id: string, contacts: unknown[]) =>
    api.post(`/campaigns/${id}/contacts`, { contacts }).then((r) => r.data),
  clearContacts: (id: string) => api.delete(`/campaigns/${id}/contacts`),
  run: (id: string) => api.post(`/campaigns/${id}/run`).then((r) => r.data),
  pause: (id: string) => api.post(`/campaigns/${id}/pause`).then((r) => r.data),
  reset: (id: string) => api.post(`/campaigns/${id}/reset`).then((r) => r.data),
};
