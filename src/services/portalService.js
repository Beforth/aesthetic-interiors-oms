import { apiClient } from './apiClient';
import { withBackend } from './serviceMode';
import { projectService } from './projectService';
import { calculateProgress } from '../utils/progress';

/**
 * What a client sees of a project (progress + the site reports staff log) and the private link staff share with them.
 * Backend: `/api/v1/portal/`. In debug mode the same answers are built from the local sample data.
 *
 * Every method returns the same "update" shape:
 *   { project, progress: { percent, done, inProgress, total }, stages, updateCount, updates, lastUpdateDate, costBill }
 *
 * `costBill` is the project's live expense bill (stage work, contractor bills, site expenses, labour), in real amounts
 * and named by the work only. Staff manage it with getCostBill / setCostHidden / setRevisionReason.
 */
const BASE = '/portal';
const DSR_STORAGE_KEY = 'osm_dsr_entries_v2';
const LINKS_STORAGE_KEY = 'osm_share_links_v1';

/** The address a client opens, built from where this app is served. */
export function shareUrl(path) {
  return `${window.location.origin}${path}`;
}

// --------------------------------------------------------------------------- mock (debug mode)

function readJson(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}

function mockUpdateFor(project) {
  const stages = (project.stages || []).map((s) => ({
    id: String(s.id),
    order: s.order,
    name: s.name,
    status: String(s.status || 'not started').toLowerCase() === 'pending' ? 'not started' : s.status,
    startDate: s.startDate,
    endDate: s.endDate,
  }));
  const entries = readJson(DSR_STORAGE_KEY, [])
    .filter((e) => e.project === project.name)
    .sort((a, b) => String(b.date).localeCompare(String(a.date)));
  const updates = entries.slice(0, 50).map((e) => ({
    id: String(e.id),
    date: e.date,
    task: e.task,
    category: String(e.category || 'other').toLowerCase(),
    status: e.status || 'completed',
    note: e.note || '',
    photos: (e.attachments || []).map((a) => ({ id: String(a.id), url: a.url, caption: a.caption || '' })),
    by: e.authorName || null,
  }));
  return {
    project: {
      id: String(project.id),
      name: project.name,
      description: project.description || '',
      clientName: project.clientName || '',
      siteAddress: project.siteAddress || '',
      startDate: project.startDate,
      targetDate: project.targetDate || project.endDate || null,
      status: project.status || 'in progress',
    },
    progress: {
      percent: calculateProgress(stages),
      done: stages.filter((s) => s.status === 'done').length,
      inProgress: stages.filter((s) => s.status === 'in progress').length,
      total: stages.length,
    },
    stages,
    updateCount: entries.length,
    updates,
    lastUpdateDate: updates[0]?.date || null,
    costBill: emptyCostBill(project),
  };
}

/** Debug mode has no payments ledger, so the bill is empty there. */
function emptyCostBill(project) {
  return {
    contractValue: Number(project?.totalCost) || 0,
    total: 0,
    paid: 0,
    due: 0,
    itemCount: 0,
    hiddenCount: 0,
    revisionCount: 0,
    asOf: new Date().toISOString(),
    sections: [
      { key: 'stage', title: 'Stage work', total: 0, paid: 0, items: [] },
      { key: 'agency_bill', title: 'Contractor & vendor bills', total: 0, paid: 0, items: [] },
      { key: 'expense', title: 'Site expenses', total: 0, paid: 0, items: [] },
      { key: 'labour', title: 'Labour', total: 0, paid: 0, items: [] },
    ],
  };
}

const mockLinks = () => readJson(LINKS_STORAGE_KEY, {});
const saveMockLinks = (links) => localStorage.setItem(LINKS_STORAGE_KEY, JSON.stringify(links));

function randomToken() {
  const bytes = new Uint8Array(18);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

const mockPortalService = {
  async getProjectUpdate(projectId) {
    const project = await projectService.getProjectById(projectId);
    if (!project) throw Object.assign(new Error('Project not found'), { status: 404 });
    return mockUpdateFor(project);
  },

  /** The Site updates feed needs the backend; standalone mode has no feed to show. */
  async getUpdates() {
    return { count: 0, next: null, previous: null, results: [] };
  },

  async getPublicUpdate(token) {
    const projectId = Object.keys(mockLinks()).find((id) => mockLinks()[id] === token);
    if (!projectId) {
      throw Object.assign(new Error('This link is not valid any more. Ask your project coordinator for a new one.'), { status: 404 });
    }
    const update = await this.getProjectUpdate(projectId);
    return { ...update, updates: update.updates.map((u) => ({ ...u, by: null })) };
  },

  async getLink(projectId) {
    const token = mockLinks()[String(projectId)];
    return token ? { token, path: `/share/${token}` } : null;
  },

  async createLink(projectId) {
    const links = mockLinks();
    const token = randomToken();
    links[String(projectId)] = token;
    saveMockLinks(links);
    return { token, path: `/share/${token}` };
  },

  async revokeLink(projectId) {
    const links = mockLinks();
    delete links[String(projectId)];
    saveMockLinks(links);
  },

  async getCostBill(projectId) {
    return emptyCostBill(await projectService.getProjectById(projectId));
  },

  async setCostHidden(projectId) {
    return this.getCostBill(projectId);
  },

  async setRevisionReason(revisionId, reason) {
    return { id: revisionId, reason };
  },

  // other expenses: kept in memory only while running on sample data
  async listOtherExpenses(projectId) {
    return mockOther.filter((row) => row.projectId === String(projectId));
  },
  async addOtherExpense(projectId, body) {
    const row = {
      id: String(Date.now()), projectId: String(projectId), name: body.name, amount: Number(body.amount),
      date: body.date || new Date().toISOString().slice(0, 10), hasReceipt: Boolean(body.receipt), receipt: body.receipt || '',
      receiptName: body.receiptName || '', recordedBy: 'You', createdAt: new Date().toISOString(), revisions: [],
    };
    mockOther.unshift(row);
    return row;
  },
  async updateOtherExpense(id, body) {
    const row = mockOther.find((r) => r.id === String(id));
    if (!row) throw new Error('Expense not found');
    if (body.amount !== undefined && Number(body.amount) !== row.amount) {
      row.revisions.push({ id: `r${Date.now()}`, date: new Date().toISOString(), oldAmount: row.amount, newAmount: Number(body.amount), reason: body.reason || '', byName: 'You' });
    }
    Object.assign(row, { name: body.name ?? row.name, amount: body.amount !== undefined ? Number(body.amount) : row.amount });
    if (body.receipt !== undefined) Object.assign(row, { receipt: body.receipt, receiptName: body.receiptName || '', hasReceipt: Boolean(body.receipt) });
    return row;
  },
  async deleteOtherExpense(id) {
    const i = mockOther.findIndex((r) => r.id === String(id));
    if (i >= 0) mockOther.splice(i, 1);
  },
  async getOtherExpenseReceipt(id) {
    const row = mockOther.find((r) => r.id === String(id));
    return { receipt: row?.receipt || '', receiptName: row?.receiptName || '' };
  },
};
const mockOther = [];

// --------------------------------------------------------------------------- live (backend)

const livePortalService = {
  /** A signed-in client's own project (staff who may manage the link can preview any project). */
  getProjectUpdate(projectId) {
    return apiClient.get(`${BASE}/projects/${projectId}/update/`);
  },

  /**
   * The client's Site updates feed: every report on their projects, by whoever on the team wrote it, newest first.
   * `params`: page, pageSize, project, category, status, dateFrom, dateTo, search (empty ones are left out).
   * Returns `{ count, next, previous, results }`.
   */
  getUpdates({ page = 1, pageSize = 20, project, category, status, dateFrom, dateTo, search, order } = {}) {
    const query = new URLSearchParams({ page: String(page), page_size: String(pageSize) });
    Object.entries({ project, category, status, dateFrom, dateTo, search, order }).forEach(([key, value]) => {
      if (value) query.set(key, value);
    });
    return apiClient.get(`${BASE}/updates/?${query.toString()}`);
  },

  /** The page behind a shared link. No login; a switched-off or unknown link is a 404. */
  getPublicUpdate(token) {
    return apiClient.get(`${BASE}/public/${encodeURIComponent(token)}/`);
  },

  /** The project's link, or null while there is none. */
  getLink(projectId) {
    return apiClient.get(`${BASE}/projects/${projectId}/link/`);
  },

  /** Creates the link, or replaces the old one (the old address stops working at once). */
  createLink(projectId) {
    return apiClient.post(`${BASE}/projects/${projectId}/link/`);
  },

  revokeLink(projectId) {
    return apiClient.delete(`${BASE}/projects/${projectId}/link/`);
  },

  /** The owner's view of the client expense bill: hidden items included, with who changed what. */
  getCostBill(projectId) {
    return apiClient.get(`${BASE}/projects/${projectId}/cost-bill/`);
  },

  /** Hide one item from the client, or show it again. Returns the refreshed bill. */
  setCostHidden(projectId, source, sourceId, hidden) {
    return apiClient.post(`${BASE}/projects/${projectId}/cost-bill/visibility/`, { source, sourceId: Number(sourceId), hidden });
  },

  /** The reason the client sees next to an amount change. */
  setRevisionReason(revisionId, reason) {
    return apiClient.patch(`${BASE}/cost-revisions/${revisionId}/`, { reason });
  },

  /** Other expenses the owner records by hand on a project. They go on the client's bill at once. */
  listOtherExpenses(projectId) {
    return apiClient.get(`${BASE}/projects/${plain(projectId)}/other-expenses/`);
  },
  addOtherExpense(projectId, body) {
    return apiClient.post(`${BASE}/projects/${plain(projectId)}/other-expenses/`, body);
  },
  /** A new amount keeps the old one in the history the client sees; `reason` explains it. */
  updateOtherExpense(id, body) {
    return apiClient.patch(`${BASE}/other-expenses/${id}/`, body);
  },
  deleteOtherExpense(id) {
    return apiClient.delete(`${BASE}/other-expenses/${id}/`);
  },
  /** { receipt (data URL), receiptName }. Clients may open the receipts of their own projects. */
  getOtherExpenseReceipt(id) {
    return apiClient.get(`${BASE}/other-expenses/${id}/receipt/`);
  },
};
const plain = (id) => String(id).replace(/^P/i, '');

export const portalService = withBackend(mockPortalService, livePortalService);
export default portalService;
