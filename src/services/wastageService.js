import { apiClient } from './apiClient';

const URL = '/expenses/wastage/';

/** Wasted material (Expenses > Wastage). The server returns only the records the signed-in person may see. */
export const wastageService = {
  list: () => apiClient.get(URL),
  get: (id) => apiClient.get(`${URL}${id}/`), // with the photo
  options: () => apiClient.get(`${URL}options/`),
  create: (data) => apiClient.post(URL, data),
  remove: (id) => apiClient.delete(`${URL}${id}/`),
};

export default wastageService;
