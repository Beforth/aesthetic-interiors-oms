import { apiClient } from './apiClient';

/** Figures for the Reports page that the server works out (see backend reports/services.py and attendance/reports.py). */
export const reportService = {
  /** Money received and spent. `from`/`to` are YYYY-MM-DD (none: everything); `project` limits it to one project. */
  getSales({ from, to, project } = {}) {
    const query = new URLSearchParams(Object.entries({ from, to, project }).filter(([, value]) => value)).toString();
    return apiClient.get(`/reports/sales/${query ? `?${query}` : ''}`);
  },
  /** One row per person with every date of the month (YYYY-MM). */
  getMonthlyRegister({ month, department }) {
    return apiClient.getAll('/attendance/register/', { month, department: department === 'ALL' ? undefined : department });
  },
};

export default reportService;
