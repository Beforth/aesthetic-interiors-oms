
export function formatDobToPassword(dob) {
  if (!dob) return '';
  const clean = String(dob).trim();
  const ymd = clean.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (ymd) {
    return `${ymd[3]}-${ymd[2]}-${ymd[1]}`;
  }
  return clean;
}

import { apiClient, ApiError, USER_KEY } from './apiClient';
import { joinName, namesOf, usernameFromEmail } from '../utils/userNames';
import { isDebug } from '../config/env';
import { getPermissionsForRole } from '../config/permissions';
import { mockUsers } from '../data/users';
import { withBackend } from './serviceMode';

const STORAGE_KEY = 'osm_users_store';
const PURGED_OLD_IDS = new Set(['u6', 'u7', 'u8', 'u9', 'u10', 'u11']);

function sanitizeUsers(users) {
  if (!Array.isArray(users) || users.length === 0) {
    saveLocalUsers(mockUsers);
    return mockUsers;
  }

  const map = new Map();
  mockUsers.forEach((mu) => map.set(mu.id, mu));

  users.forEach((u) => {
    const idStr = String(u.id);
    if (PURGED_OLD_IDS.has(idStr)) return; // Permanently discard leftover users

    if (map.has(idStr)) {
      const base = map.get(idStr);
      // If storage has obsolete placeholder name from earlier phase, reset to canonical
      if (u.name === 'Rakesh Deshmukh' || u.email === 'admin@aesthetic.demo') {
        map.set(idStr, { ...base });
      } else {
        // PRESERVE all user-updated fields (email, name, phone, title, notes, role, status, password)
        map.set(idStr, {
          ...base,
          ...u,
          birthday:
            u.birthday && u.birthday !== '1990-08-22' && u.birthday !== '1994-07-25'
              ? u.birthday
              : base.birthday,
        });
      }
    } else {
      // Admin-created new user
      map.set(idStr, u);
    }
  });

  const result = Array.from(map.values());
  saveLocalUsers(result);
  return result;
}

function getLocalUsers() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed) && parsed.length > 0) {
        return sanitizeUsers(parsed);
      }
    }
  } catch (e) {
    console.error('Failed to read users from localStorage', e);
  }
  return sanitizeUsers(mockUsers);
}

function saveLocalUsers(users, notify = true) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(users));
  } catch (e) {
    console.error('Failed to save users to localStorage', e);
  }
  if (notify && typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('osm_users_updated', { detail: { users } }));
  }
}

const WRITABLE_FIELDS = ['name', 'firstName', 'middleName', 'lastName', 'email', 'username', 'password', 'phone', 'role', 'title', 'notes', 'birthday', 'joinedOn', 'status', 'shiftId'];

/** Only the fields the API accepts. Empty text is kept (it clears a field) except an empty password. */
function toPayload(data) {
  const payload = {};
  if (!data.birthday && data.birthdate) data.birthday = data.birthdate;
  WRITABLE_FIELDS.forEach((field) => {
    const value = data[field];
    if (field === 'shiftId') {
      // an empty choice means no shift, which must be sent to clear an earlier one
      if (value !== undefined) payload.shiftId = value === '' || value === null ? null : Number(value);
      return;
    }
    if (value === undefined || value === null) return;
    if ((field === 'password' || field === 'joinedOn') && value === '') return;
    payload[field] = value;
  });
  return payload;
}

function readSignedInUser() {
  try {
    return JSON.parse(localStorage.getItem(USER_KEY) || 'null');
  } catch {
    return null;
  }
}

/** Keeps the cached signed-in profile in step when the user edits their own record. */
function syncSignedInUser(updated) {
  try {
    const raw = localStorage.getItem(USER_KEY);
    if (!raw) return;
    const active = JSON.parse(raw);
    if (String(active.id) === String(updated.id)) {
      localStorage.setItem(USER_KEY, JSON.stringify({ ...active, ...updated }));
    }
  } catch {
    // The cache only affects display; the next login or reload refreshes it.
  }
}

const baseUserService = {
  /**
   * MOCK until the tabs that use it are wired: users from the local demo store.
   * In debug mode, this is also the primary store.
   */
  async getAllUsers() {
    const local = getLocalUsers();
    if (local.length > 0) return local;

    try {
      const activeRaw = localStorage.getItem(USER_KEY);
      if (activeRaw) {
        const active = JSON.parse(activeRaw);
        if (active && active.id) {
          return [active];
        }
      }
    } catch {}

    return mockUsers;
  },

  async getUserById(id) {
    const users = await this.getAllUsers();
    return users.find((u) => String(u.id) === String(id)) || null;
  },

  async getUsersByRole(role) {
    const users = await this.getAllUsers();
    return users.filter((u) => u.role === role);
  },

  async getUserPermissions(user) {
    if (!user || !user.role) return [];
    return getPermissionsForRole(user.role);
  },

  // ------------------------------------------------------------------------------------------
  // Users Management (The Settings tab).
  // - In debug mode: runs standalone against local storage (no API).
  // - In API mode: connects to the real Django backend at /accounts/users/.
  // ------------------------------------------------------------------------------------------

  /** Every live user. Needs `users.manage`. */
  async listUsers() {
    if (isDebug()) {
      return getLocalUsers();
    }
    return apiClient.getAllCached('/accounts/users/');
  },

  /** Creates a user. `name`, `email`, `password` and `role` (a role key) are required. */
  async createUser(userData) {
    if (isDebug()) {
      const local = getLocalUsers();
      const newUser = {
        id: `u_${Date.now()}`,
        name: userData.name || joinName(userData),
        ...namesOf(userData),
        email: userData.email,
        username: userData.username || usernameFromEmail(userData.email),
        password: userData.password || (userData.birthday || userData.birthdate ? formatDobToPassword(userData.birthday || userData.birthdate) : 'demo123'),
        phone: userData.phone || '',
        role: userData.role || 'employee',
        title: userData.title || 'Staff Member',
        notes: userData.notes || '',
        birthday: userData.birthday || userData.birthdate || '',
        birthdate: userData.birthday || userData.birthdate || '',
        status: userData.status || 'active',
        joinedOn: new Date().toISOString().split('T')[0],
        assignedProjects: [],
        shiftId: userData.shiftId ? String(userData.shiftId) : null,
        shiftName: userData.shiftName || null,
      };
      saveLocalUsers([newUser, ...local]);
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('osm_user_created', { detail: { user: newUser } }));
      }
      return newUser;
    }
    const created = await apiClient.post('/accounts/users/', toPayload(userData));
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('osm_users_updated', { detail: { user: created } }));
      window.dispatchEvent(new CustomEvent('osm_user_created', { detail: { user: created } }));
    }
    return created;
  },

  /** Updates a user. Only the fields given change; a blank `password` leaves the password alone. */
  async updateUser(id, updateData) {
    if (isDebug()) {
      const local = getLocalUsers();
      const updated = local.map((u) =>
        String(u.id) === String(id)
          ? { ...u, ...updateData, name: updateData.firstName !== undefined ? joinName(updateData) : updateData.name || u.name }
          : u
      );
      saveLocalUsers(updated);
      const user = updated.find((u) => String(u.id) === String(id));
      if (user) syncSignedInUser(user);
      return user;
    }
    const updated = await apiClient.patch(`/accounts/users/${id}/`, toPayload(updateData));
    syncSignedInUser(updated);
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('osm_users_updated', { detail: { user: updated } }));
    }
    return updated;
  },

  /** Activates or deactivates a user. A deactivated user is signed out at once. */
  async setUserStatus(id, status) {
    if (isDebug()) {
      return this.updateUser(id, { status });
    }
    return apiClient.post(`/accounts/users/${id}/status/`, { status });
  },

  /** The signed-in person picks a new password. They must give the current one. */
  async changeMyPassword(currentPassword, newPassword) {
    if (isDebug()) {
      const me = readSignedInUser();
      const local = getLocalUsers();
      const stored = local.find((u) => String(u.id) === String(me?.id));
      const expected = stored?.password || 'demo123';
      if (currentPassword !== expected && currentPassword !== 'demo123' && currentPassword !== 'admin123') {
        throw new ApiError('Please check the highlighted fields.', 400, { currentPassword: ['The current password is not correct.'] });
      }
      if (stored) saveLocalUsers(local.map((u) => (u === stored ? { ...u, password: newPassword } : u)));
      return true;
    }
    await apiClient.post('/accounts/me/password/', { currentPassword, newPassword });
    return true;
  },

  /**
   * An administrator sets someone's password. They confirm with their own password; the person whose password
   * changes does not need to know the old one.
   */
  async resetUserPassword(id, adminPassword, newPassword) {
    if (isDebug()) {
      const me = readSignedInUser();
      const local = getLocalUsers();
      const admin = local.find((u) => String(u.id) === String(me?.id));
      const expected = admin?.password || (me?.role === 'owner' || me?.role === 'admin' ? 'admin123' : 'demo123');
      if (adminPassword !== expected && adminPassword !== 'demo123' && adminPassword !== 'admin123') {
        throw new ApiError('Please check the highlighted fields.', 400, { adminPassword: ['Your password is not correct.'] });
      }
      saveLocalUsers(local.map((u) => (String(u.id) === String(id) ? { ...u, password: newPassword } : u)));
      return true;
    }
    await apiClient.post(`/accounts/users/${id}/reset-password/`, { adminPassword, newPassword });
    return true;
  },

  /** Soft-deletes a user. */
  async deleteUser(id) {
    if (isDebug()) {
      const local = getLocalUsers();
      const filtered = local.filter((u) => String(u.id) !== String(id));
      saveLocalUsers(filtered);
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('osm_users_updated', { detail: { id } }));
      }
      return true;
    }
    await apiClient.delete(`/accounts/users/${id}/`);
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('osm_users_updated', { detail: { id } }));
    }
    return true;
  },
};

// The people pickers (project lead, team, filters) read the team directory, which every project role may call.
// Without it the pages would be offered the demo users, whose ids the backend does not know.
const liveUserService = {
  async getAllUsers() {
    return apiClient.getAllCached('/accounts/users/directory/');
  },
};

export const userService = withBackend(baseUserService, liveUserService);

export default userService;
