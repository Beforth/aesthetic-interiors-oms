import { mockExpenses } from '../data/expenses';
import { apiClient } from './apiClient';
import { withBackend, pick } from './serviceMode';

const STORAGE_KEY = 'osm_expenses_v1';
const ADVANCES_STORAGE_KEY = 'osm_salary_advances_v2';
const CLAIMS_URL = '/expenses/claims/';
const ADVANCES_URL = '/expenses/advances/';

function getStoredExpenses() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed) && parsed.length > 0) {
        return parsed;
      }
    }
  } catch (e) {
    console.error('Failed to read expenses from localStorage', e);
  }
  if (mockExpenses && mockExpenses.length > 0) {
    saveExpenses(mockExpenses);
    return mockExpenses;
  }
  return [];
}

function saveExpenses(expenses) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(expenses));
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('osm_expenses_updated', { detail: expenses }));
    }
  } catch (e) {
    console.error('Failed to save expenses to localStorage', e);
  }
}

// Salary advances of the standalone (debug) mode.
function getStoredAdvances(fallback = []) {
  try {
    const raw = localStorage.getItem(ADVANCES_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed) && parsed.length > 0) return parsed;
    }
  } catch (e) {
    console.error('Failed to read salary advances from localStorage', e);
  }
  if (Array.isArray(fallback) && fallback.length > 0) {
    saveStoredAdvances(fallback);
    return [...fallback];
  }
  return [];
}

function saveStoredAdvances(list) {
  try {
    localStorage.setItem(ADVANCES_STORAGE_KEY, JSON.stringify(list));
  } catch (e) {
    console.error('Failed to save salary advances to localStorage', e);
  }
}

const mockExpenseService = {
  async getAllExpenses() {
    return [...getStoredExpenses()];
  },

  async getExpenseById(id) {
    const list = getStoredExpenses();
    return list.find((e) => e.id === id) || null;
  },

  async createExpense(expenseData) {
    const list = getStoredExpenses();
    const newExpense = {
      id: `exp_${Date.now()}`,
      title: expenseData.title?.trim() || 'Untitled Expense',
      category: expenseData.category || 'Site Materials & Hardware',
      amount: Number(expenseData.amount) || 0,
      projectId: expenseData.projectId || null,
      projectName: expenseData.projectName || 'General Studio / Overhead',
      spentBy: expenseData.spentBy || 'Admin',
      spentById: expenseData.spentById || 'u1',
      date: expenseData.date || new Date().toISOString().split('T')[0],
      paymentMethod: expenseData.paymentMethod || 'UPI / PhonePe / GPay',
      status: expenseData.status || 'pending',
      receiptName: expenseData.receiptName || '',
      receiptUrl: expenseData.receiptUrl || '',
      receiptType: expenseData.receiptType || '',
      notes: expenseData.notes || '',
      createdAt: new Date().toISOString(),
      ...(expenseData.status === 'approved'
        ? { approvedBy: 'Admin', approvedAt: new Date().toISOString() }
        : {}),
    };

    const updated = [newExpense, ...list];
    saveExpenses(updated);
    return newExpense;
  },

  async updateExpense(id, updateData) {
    const list = getStoredExpenses();
    const updated = list.map((item) =>
      item.id === id ? { ...item, ...updateData, updatedAt: new Date().toISOString() } : item
    );
    saveExpenses(updated);
    return updated.find((e) => e.id === id) || null;
  },

  async updateExpenseStatus(id, newStatus, reviewerName = 'Admin') {
    const list = getStoredExpenses();
    const updated = list.map((item) => {
      if (item.id === id) {
        const patch = { status: newStatus };
        if (newStatus === 'approved') {
          patch.approvedBy = reviewerName;
          patch.approvedAt = new Date().toISOString();
        } else if (newStatus === 'reimbursed') {
          patch.reimbursedAt = new Date().toISOString();
        } else if (newStatus === 'rejected') {
          patch.rejectedBy = reviewerName;
          patch.rejectedAt = new Date().toISOString();
        }
        return { ...item, ...patch };
      }
      return item;
    });
    saveExpenses(updated);
    return updated.find((e) => e.id === id) || null;
  },

  async deleteExpense(id) {
    const list = getStoredExpenses();
    const updated = list.filter((item) => item.id !== id);
    saveExpenses(updated);
    return true;
  },

  async getExpenseStats() {
    const list = getStoredExpenses();
    const totalAmount = list.reduce((sum, e) => sum + (Number(e.amount) || 0), 0);
    const approvedAmount = list
      .filter((e) => e.status === 'approved' || e.status === 'reimbursed')
      .reduce((sum, e) => sum + (Number(e.amount) || 0), 0);
    const pendingList = list.filter((e) => e.status === 'pending');
    const pendingAmount = pendingList.reduce((sum, e) => sum + (Number(e.amount) || 0), 0);
    const reimbursedAmount = list
      .filter((e) => e.status === 'reimbursed')
      .reduce((sum, e) => sum + (Number(e.amount) || 0), 0);

    const catMap = {};
    list.forEach((e) => {
      catMap[e.category] = (catMap[e.category] || 0) + (Number(e.amount) || 0);
    });
    let topCat = 'None';
    let topCatAmount = 0;
    Object.entries(catMap).forEach(([cat, amt]) => {
      if (amt > topCatAmount) {
        topCat = cat;
        topCatAmount = amt;
      }
    });

    return {
      totalAmount,
      approvedAmount,
      pendingCount: pendingList.length,
      pendingAmount,
      reimbursedAmount,
      topCategory: topCat,
      topCategoryAmount: topCatAmount,
      totalCount: list.length,
    };
  },

  // Salary advances were kept in the page's localStorage before the backend existed.
  async getAllSalaryAdvances(fallback = []) {
    return getStoredAdvances(fallback);
  },

  async createSalaryAdvance(data, fallback = []) {
    const rows = getStoredAdvances(fallback);
    const row = {
      id: `adv-${Date.now()}`,
      employee: data.employee || '',
      employeeId: data.employeeId || '',
      title: data.title || 'Salary Advance',
      amount: Number(data.amount) || 0,
      date: data.date || new Date().toISOString().split('T')[0],
      dateRequired: data.dateRequired || '',
      reason: data.reason || '',
      emiMonths: Number(data.emiMonths) || 0,
      status: 'pending',
      createdAt: new Date().toISOString().split('T')[0],
    };
    saveStoredAdvances([row, ...rows]);
    return row;
  },

  async updateSalaryAdvanceStatus(id, newStatus, details = {}, fallback = []) {
    const rows = getStoredAdvances(fallback).map((row) =>
      String(row.id) === String(id)
        ? {
            ...row,
            status: newStatus,
            ...(newStatus === 'approved'
              ? {
                  approvedAmount: details.approvedAmount,
                  approvalNote: details.approvalNote || '',
                  approvedBy: details.reviewerName || 'Admin',
                  approvedAt: new Date().toISOString().split('T')[0],
                }
              : {}),
          }
        : row
    );
    saveStoredAdvances(rows);
    return rows.find((row) => String(row.id) === String(id)) || null;
  },

  async deleteSalaryAdvance(id, fallback = []) {
    saveStoredAdvances(getStoredAdvances(fallback).filter((row) => String(row.id) !== String(id)));
    return true;
  },
};

const ADVANCE_FIELDS = [
  'employee', 'employeeId', 'employeeRef', 'employeeCode', 'title', 'amount', 'date',
  'dateRequired', 'reason', 'emiMonths',
];

function toApiExpense(data) {
  const body = pick(data, [
    'title', 'category', 'amount', 'projectId', 'projectName', 'spentBy',
    'spentById', 'date', 'paymentMethod', 'receiptName', 'receiptUrl',
    'receiptType', 'notes',
  ]);
  if (body.amount !== undefined) body.amount = Number(body.amount) || 0;
  return body;
}

function toApiAdvance(data) {
  const body = pick(data, ADVANCE_FIELDS);
  if (body.employeeRef === undefined && data.employeeId) body.employeeRef = data.employeeId;
  delete body.employeeId;
  ['amount', 'emiMonths'].forEach((key) => {
    if (key in body) body[key] = Number(body[key]) || 0;
  });
  return body;
}

// Live mode shows and saves only what the server has: an empty list stays empty and a failed save is reported.
const liveExpenseService = {
  getAllExpenses: () => apiClient.get(CLAIMS_URL),
  getExpenseById: (id) => apiClient.get(`${CLAIMS_URL}${id}/`),
  createExpense: (data) => apiClient.post(CLAIMS_URL, toApiExpense(data)),
  updateExpense: (id, data) => apiClient.patch(`${CLAIMS_URL}${id}/`, toApiExpense(data)),

  updateExpenseStatus: (id, newStatus, reviewerName = 'Admin') =>
    apiClient.post(`${CLAIMS_URL}${id}/status/`, { status: newStatus, reviewerName }),

  async deleteExpense(id) {
    await apiClient.delete(`${CLAIMS_URL}${id}/`);
    return true;
  },

  getExpenseStats: () => apiClient.get(`${CLAIMS_URL}summary/`),
  getAllSalaryAdvances: () => apiClient.get(ADVANCES_URL),
  createSalaryAdvance: (data) => apiClient.post(ADVANCES_URL, toApiAdvance(data)),

  updateSalaryAdvanceStatus: (id, newStatus, details = {}) =>
    apiClient.post(`${ADVANCES_URL}${id}/status/`, {
      status: newStatus,
      reviewerName: details.reviewerName,
      approvedAmount: details.approvedAmount,
      approvalNote: details.approvalNote,
    }),

  async deleteSalaryAdvance(id) {
    await apiClient.delete(`${ADVANCES_URL}${id}/`);
    return true;
  },
};

export const expenseService = withBackend(mockExpenseService, liveExpenseService);

export default expenseService;
