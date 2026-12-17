import { addNotification } from './notificationService';
import { apiClient } from './apiClient';
import { withBackend } from './serviceMode';
import { isDebug } from '../config/env';
import {
  mockTodayAttendance,
  mockOfficeLocation,
  mockLeaveTypes,
  mockAttendanceRequests,
  mockGeofenceSites,
  mockAttendanceOverviewStats,
  mockShiftStatus,
} from '../data/attendance';

const STORAGE_ATTENDANCE_KEY = 'osm_attendance_store_v3';
const STORAGE_OFFICE_KEY = 'osm_office_location_v3';
const STORAGE_LEAVE_TYPES_KEY = 'osm_leave_types_v3';
const STORAGE_REQUESTS_KEY = 'osm_attendance_requests_v3';
const STORAGE_OFFLINE_PUNCHES_KEY = 'osm_offline_punches_v3';
const STORAGE_SITES_KEY = 'osm_geofence_sites_v1';

/** Project-site pins saved in mock mode (live mode keeps them on the server). */
function getStoredSites() {
  try {
    return JSON.parse(localStorage.getItem(STORAGE_SITES_KEY) || '[]');
  } catch {
    return [];
  }
}

/**
 * Calculates Haversine distance in meters between two GPS coordinates.
 */

/**
 * Sanitizes location and office names by removing legacy brand strings (e.g. Neomed/Neomad).
 */
export function cleanLocationName(str) {
  if (!str || typeof str !== 'string') return '';
  return str
    .replace(/neom[ea]d\s*head\s*office/gi, 'Head Office')
    .replace(/neom[ea]d\s*office/gi, 'Head Office')
    .replace(/neom[ea]d/gi, 'Head Office')
    .replace(/\s+/g, ' ')
    .trim();
}


/**
 * Parses a time string (12-hour AM/PM, 24-hour, or ISO) into total minutes from midnight.
 */
export function parseTimeToMinutes(timeStr) {
  if (!timeStr) return null;
  if (timeStr instanceof Date) {
    return timeStr.getHours() * 60 + timeStr.getMinutes();
  }
  const s = String(timeStr).trim();
  if (s.includes('T')) {
    const d = new Date(s);
    if (!isNaN(d.getTime())) return d.getHours() * 60 + d.getMinutes();
  }
  const m12 = s.match(/^(\d{1,2}):(\d{2})(?::\d{2})?\s*(AM|PM)$/i);
  if (m12) {
    let hours = parseInt(m12[1], 10);
    const mins = parseInt(m12[2], 10);
    const meridiem = m12[3].toUpperCase();
    if (meridiem === 'PM' && hours < 12) hours += 12;
    if (meridiem === 'AM' && hours === 12) hours = 0;
    return hours * 60 + mins;
  }
  const m24 = s.match(/^(\d{1,2}):(\d{2})/);
  if (m24) {
    const hours = parseInt(m24[1], 10);
    const mins = parseInt(m24[2], 10);
    return hours * 60 + mins;
  }
  return null;
}

/**
 * Calculates attendance status based on office timing:
 * - <= 10:00: On time (present)
 * - 10:00 to 10:15: Grace period (present, isGrace: true)
 * - 10:15 to 10:30: Late with penalty (late, penalty: true)
 * - > 10:30: Half Day (half-day, penalty: true)
 */
export function calculateAttendanceStatus(checkInTime, officeSettings = {}) {
  const mins = parseTimeToMinutes(checkInTime);
  if (mins === null) return { status: 'present', penalty: false, isGrace: false };

  // Office start time, default 10:00 AM (600 mins)
  const officeStartMins = parseTimeToMinutes(officeSettings.officeStartTime || '10:00') ?? 600;
  const graceMins = Number(officeSettings.gracePeriodMinutes ?? 15); // e.g. 15 mins -> 10:15 (615 mins)
  const graceCutoff = officeStartMins + graceMins; // 615 mins (10:15)
  const penaltyCutoff = graceCutoff + 15; // 630 mins (10:30)

  if (mins <= officeStartMins) {
    return {
      status: 'present',
      penalty: false,
      isGrace: false,
      message: 'On Time',
    };
  }

  if (mins <= graceCutoff) {
    return {
      status: 'present',
      penalty: false,
      isGrace: true,
      message: 'Grace period (10:00 AM – 10:15 AM)',
    };
  }

  if (mins <= penaltyCutoff) {
    const lateMinutes = mins - officeStartMins;
    return {
      status: 'late',
      penalty: true,
      penaltyAmount: 100,
      lateMinutes,
      message: 'Late arrival between 10:15 AM and 10:30 AM. Penalty applies.',
    };
  }

  return {
    status: 'half-day',
    penalty: true,
    penaltyAmount: 250,
    lateMinutes: mins - officeStartMins,
    message: 'Checked in after 10:30 AM. Marked as Half Day.',
  };
}

export function calculateDistanceMeters(lat1, lon1, lat2, lon2) {
  if (lat1 === undefined || lon1 === undefined || lat2 === undefined || lon2 === undefined) {
    return 0;
  }
  const R = 6371e3; // Earth radius in meters
  const toRad = (deg) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) * Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Math.round(R * c);
}

function getStoredAttendance() {
  try {
    const raw = localStorage.getItem(STORAGE_ATTENDANCE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed) && parsed.length >= 4 && parsed.some(r => r.coordinates)) {
        const todayStr = new Date().toISOString().split('T')[0];
        if (!parsed.some(r => r.date === todayStr)) {
          mockTodayAttendance.forEach(m => {
            parsed.push({ ...m, date: todayStr });
          });
          saveAttendance(parsed);
        }
        return parsed;
      }
    }
  } catch (e) {
    console.error('Failed to read attendance from localStorage', e);
  }
  saveAttendance(mockTodayAttendance);
  return mockTodayAttendance;
}

function saveAttendance(records) {
  try {
    localStorage.setItem(STORAGE_ATTENDANCE_KEY, JSON.stringify(records));
  } catch (e) {
    console.error('Failed to save attendance to localStorage', e);
  }
}

function getStoredOfficeLocation() {
  try {
    const raw = localStorage.getItem(STORAGE_OFFICE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && parsed.lat && parsed.lng) return parsed;
    }
  } catch (e) {
    console.error('Failed to read office location from localStorage', e);
  }
  saveOfficeLocation(mockOfficeLocation);
  return mockOfficeLocation;
}

function saveOfficeLocation(location) {
  try {
    localStorage.setItem(STORAGE_OFFICE_KEY, JSON.stringify(location));
  } catch (e) {
    console.error('Failed to save office location to localStorage', e);
  }
}

function getStoredLeaveTypes() {
  try {
    const raw = localStorage.getItem(STORAGE_LEAVE_TYPES_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed) && parsed.length > 0) return parsed;
    }
  } catch (e) {
    console.error('Failed to read leave types from localStorage', e);
  }
  saveLeaveTypes(mockLeaveTypes);
  return mockLeaveTypes;
}

function saveLeaveTypes(types) {
  try {
    localStorage.setItem(STORAGE_LEAVE_TYPES_KEY, JSON.stringify(types));
  } catch (e) {
    console.error('Failed to save leave types to localStorage', e);
  }
}

function getStoredRequests() {
  try {
    const raw = localStorage.getItem(STORAGE_REQUESTS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed) && parsed.length > 0) {
        const existingIds = new Set(parsed.map((r) => String(r.id)));
        let changed = false;
        mockAttendanceRequests.forEach((mr) => {
          if (!existingIds.has(String(mr.id))) {
            parsed.push(mr);
            changed = true;
          }
        });
        // Sync sample items to ensure Rohit Kumar & Suresh Gaikwad match
        parsed.forEach((r) => {
          if (r.id === 'req-1' && r.employeeName !== 'Rohit Kumar') {
            r.employeeName = 'Rohit Kumar';
            r.name = 'Rohit Kumar';
            r.type = 'Punch Regularization';
            changed = true;
          }
          if (r.id === 'req-2' && r.type !== 'Missed Punch') {
            r.employeeName = 'Suresh Gaikwad';
            r.name = 'Suresh Gaikwad';
            r.type = 'Missed Punch';
            changed = true;
          }
        });
        if (changed) {
          saveRequests(parsed, false);
        }
        return parsed;
      }
    }
  } catch (e) {
    console.error('Failed to read attendance requests from localStorage', e);
  }
  saveRequests(mockAttendanceRequests, false);
  return mockAttendanceRequests;
}

function saveRequests(requests, notify = true) {
  try {
    localStorage.setItem(STORAGE_REQUESTS_KEY, JSON.stringify(requests));
  } catch (e) {
    console.error('Failed to save attendance requests to localStorage', e);
  }
  if (notify && typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('osm_attendance_requests_updated', { detail: { requests } }));
    window.dispatchEvent(new CustomEvent('osm_attendance_updated'));
  }
}

const mockAttendanceService = {
  async getTodayAttendance() {
    return apiClient.execute(async () => {
      return [...getStoredAttendance()];
    }, 'Today attendance records fetched');
  },

  async getRecentAttendance() {
    return apiClient.execute(async () => {
      return [];
    }, 'Recent attendance fetched');
  },

  async getAttendanceForDate(date) {
    return apiClient.execute(async () => {
      if (!date) return [];
      const records = getStoredAttendance();
      return records.filter((r) => r.date === date);
    }, 'Attendance for date fetched');
  },

  async getOfficeLocation() {
    return apiClient.execute(async () => {
      return { ...getStoredOfficeLocation() };
    }, 'Office location fetched');
  },

  /** The rules used to pre-fill timings in the report drawers. */
  async getAttendanceSettings() {
    const office = getStoredOfficeLocation();
    return {
      shiftStart: office.officeStartTime || '09:30',
      shiftEnd: office.officeEndTime || '18:30',
      graceMinutes: Number(office.gracePeriodMinutes ?? 15),
      halfDayBelowMinutes: 240,
    };
  },

  async updateOfficeLocation(settings) {
    return apiClient.execute(async () => {
      const current = getStoredOfficeLocation();
      const updated = {
        ...current,
        name: settings.name || current.name,
        lat: Number(settings.lat ?? current.lat),
        lng: Number(settings.lng ?? current.lng),
        radiusMeters: Number(settings.radiusMeters ?? current.radiusMeters),
        geofenceMode: settings.geofenceMode || (settings.radiusMeters === 0 ? 'anywhere' : 'office'),
        officeStartTime: settings.officeStartTime || current.officeStartTime || '09:30',
        officeEndTime: settings.officeEndTime || current.officeEndTime || '18:30',
        lunchStartTime: settings.lunchStartTime || current.lunchStartTime || '13:00',
        lunchEndTime: settings.lunchEndTime || current.lunchEndTime || '14:00',
        gracePeriodMinutes: settings.gracePeriodMinutes !== undefined ? Number(settings.gracePeriodMinutes) : (current.gracePeriodMinutes ?? 15),
        firstHalfEnd: settings.firstHalfEnd || current.firstHalfEnd || '13:30',
        secondHalfStart: settings.secondHalfStart || current.secondHalfStart || '14:00',
      };
      saveOfficeLocation(updated);
      return updated;
    }, 'Office location updated');
  },

  async getGeofenceSites() {
    return apiClient.execute(async () => {
      const office = getStoredOfficeLocation();
      return [
        {
          id: office.id || 'OFFICE_HEAD',
          name: office.name,
          address: office.address,
          lat: office.lat,
          lng: office.lng,
          radiusMeters: office.radiusMeters,
          type: 'office',
        },
        ...getStoredSites(),
        ...mockGeofenceSites.filter((s) => s.id !== 'OFFICE_HEAD' && !getStoredSites().some((x) => x.name === s.name)),
      ];
    }, 'Geofence sites fetched');
  },

  /** Where a person can be recorded (mock mode: just the office). */
  async getPlaces() {
    const office = getStoredOfficeLocation();
    return [{ id: 'office', name: office.name, type: 'office', status: null, hasPin: true }];
  },

  /** Where I may check in (mock mode: every pin). */
  async getMyCheckInPlaces() {
    return this.getGeofenceSites();
  },

  async createGeofenceSite(site) {
    return apiClient.execute(async () => {
      const created = { ...site, id: `SITE_${Date.now()}`, type: 'site', isActive: true };
      localStorage.setItem(STORAGE_SITES_KEY, JSON.stringify([...getStoredSites(), created]));
      return created;
    }, 'Site added');
  },

  async updateGeofenceSite(id, changes) {
    return apiClient.execute(async () => {
      const sites = getStoredSites();
      const existing = sites.find((x) => x.id === id) || { id, type: 'site', isActive: true };
      const updated = { ...existing, ...changes };
      localStorage.setItem(STORAGE_SITES_KEY, JSON.stringify([...sites.filter((x) => x.id !== id), updated]));
      return updated;
    }, 'Site updated');
  },

  async getLeaveTypes() {
    return apiClient.execute(async () => {
      return [...getStoredLeaveTypes()];
    }, 'Leave types fetched');
  },

  async addLeaveType(leaveType) {
    return apiClient.execute(async () => {
      const types = getStoredLeaveTypes();
      const newType = {
        id: `lt-${Date.now()}`,
        name: leaveType.name,
        daysPerYear: Number(leaveType.daysPerYear) || 10,
        carryForward: leaveType.carryForward || 'No',
        description: leaveType.description || '—',
        status: leaveType.status || 'Active',
      };
      types.push(newType);
      saveLeaveTypes(types);
      return newType;
    }, 'Leave type added');
  },

  async updateLeaveType(id, data) {
    return apiClient.execute(async () => {
      const types = getStoredLeaveTypes();
      const updated = types.map((t) => (t.id === id ? { ...t, ...data } : t));
      saveLeaveTypes(updated);
      return updated.find((t) => t.id === id);
    }, 'Leave type updated');
  },

  async deleteLeaveType(id) {
    return apiClient.execute(async () => {
      const types = getStoredLeaveTypes();
      const filtered = types.filter((t) => t.id !== id);
      saveLeaveTypes(filtered);
      return { success: true };
    }, 'Leave type deleted');
  },

  async getRequests() {
    return apiClient.execute(async () => {
      return [...getStoredRequests()];
    }, 'Attendance requests fetched');
  },

  async submitRequest(req) {
    return apiClient.execute(async () => {
      const requests = getStoredRequests();
      const newReq = {
        id: `req-${Date.now()}`,
        userId: req.userId || null,
        date: req.date || new Date().toISOString().split('T')[0],
        type: req.type || 'Regularization',
        reason: req.reason || '',
        requestedCheckIn: req.requestedCheckIn || '',
        requestedCheckOut: req.requestedCheckOut || '',
        status: 'pending',
        requestedAt: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        employeeName: req.employeeName || 'Rohit Kumar',
      };
      requests.unshift(newReq);
      saveRequests(requests);
      return newReq;
    }, 'Attendance request submitted');
  },

  async decideRequest(id, decision) {
    return apiClient.execute(async () => {
      const requests = getStoredRequests();
      let found = false;
      const targetReq = requests.find((r) => String(r.id) === String(id));
      const updated = requests.map((req) => {
        if (String(req.id) === String(id)) {
          found = true;
          return {
            ...req,
            status: decision === 'approve' ? 'approved' : 'rejected',
            decidedAt: new Date().toISOString(),
          };
        }
        return req;
      });

      if (!found) {
        updated.push({
          id,
          status: decision === 'approve' ? 'approved' : 'rejected',
          decidedAt: new Date().toISOString(),
        });
      }

      saveRequests(updated);

      if (decision === 'approve' && targetReq) {
        const records = getStoredAttendance();
        const existingIdx = records.findIndex(
          (r) => (targetReq.userId && String(r.userId) === String(targetReq.userId)) || r.userName === targetReq.employeeName
        );
        if (existingIdx !== -1) {
          records[existingIdx] = {
            ...records[existingIdx],
            checkInTime: targetReq.requestedCheckIn || records[existingIdx].checkInTime || '09:00 AM',
            checkOutTime: targetReq.requestedCheckOut || records[existingIdx].checkOutTime || '06:00 PM',
            status: 'present',
            correctionReason: `Regularization Approved: ${targetReq.reason || 'Approved'}`,
          };
          saveAttendance(records);
        }
      }

      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('osm_attendance_requests_updated', { detail: { id, decision } }));
        window.dispatchEvent(new CustomEvent('osm_attendance_updated'));
      }

      return { success: true };
    }, `Attendance request ${decision}d`);
  },

  async withdrawRequest(id) {
    return apiClient.execute(async () => {
      const requests = getStoredRequests();
      const updated = requests.map((req) => {
        if (req.id === id) {
          return {
            ...req,
            status: 'withdrawn',
            withdrawnAt: new Date().toISOString(),
          };
        }
        return req;
      });
      saveRequests(updated);
      return { success: true };
    }, 'Attendance request withdrawn');
  },

  async getOverviewStats() {
    return { ...mockAttendanceOverviewStats };
  },

  async getShiftStatus() {
    return { ...mockShiftStatus };
  },

  /**
   * PWA Punch in/out with Geofence validation
   */
  async punchAttendance({ user, coordinates, action = 'check-in' }) {
    return apiClient.execute(async () => {
      const office = getStoredOfficeLocation();
      const distance = calculateDistanceMeters(
        coordinates?.lat || 0,
        coordinates?.lng || 0,
        office.lat,
        office.lng
      );

      const isInside =
        office.radiusMeters === 0 ||
        office.geofenceMode === 'anywhere' ||
        distance <= office.radiusMeters;

      const nowTime = getIndianTime12h();
      const todayStr = new Date().toISOString().split('T')[0];

      const records = getStoredAttendance();
      let rawUserId = user?.id ?? user?.userId ?? user;
      if (typeof rawUserId === 'string' && rawUserId.startsWith('ph-')) {
        const place = parsePlaceholder(rawUserId);
        if (place) rawUserId = place.userId;
      }
      const targetUserIdStr = String(rawUserId || user?.id || 'u1');
      const existingIdx = records.findIndex((r) => {
        if (r.date !== todayStr) return false;
        const rIdStr = String(r.userId || '');
        if (rIdStr === targetUserIdStr) return true;
        if ((targetUserIdStr === '1' || targetUserIdStr === 'u1') && (rIdStr === '1' || rIdStr === 'u1')) return true;
        if (user?.name && r.userName && user.name.toLowerCase() === r.userName.toLowerCase()) return true;
        return false;
      });

      let record;
      if (existingIdx !== -1) {
        record = {
          ...records[existingIdx],
          status: records[existingIdx].status === 'absent' ? 'present' : (records[existingIdx].status || 'present'),
          verified: isInside,
          coordinates,
          distanceMeters: distance,
          withinGeofence: isInside,
          checkInTime:
            action === 'check-in'
              ? nowTime
              : (records[existingIdx].checkInTime || nowTime),
          checkOutTime: action === 'check-out' ? nowTime : records[existingIdx].checkOutTime,
        };
        records.splice(existingIdx, 1);
        records.unshift(record);
      } else {
        record = {
          id: `att-${Date.now()}`,
          userId: user?.id || 'u1',
          userName: user?.name || 'Rohit Kumar',
          role: user?.role || 'Owner',
          siteId: office.id,
          site: office.name,
          date: todayStr,
          checkInTime: nowTime,
          checkOutTime: null,
          status: 'present',
          verified: isInside,
          coordinates,
          distanceMeters: distance,
          withinGeofence: isInside,
          correctionReason: null,
        };
        records.unshift(record);
      }

      saveAttendance(records);

      // Save offline sync record if offline
      if (!navigator.onLine) {
        try {
          const offline = JSON.parse(localStorage.getItem(STORAGE_OFFLINE_PUNCHES_KEY) || '[]');
          offline.push({ ...record, punchedAt: new Date().toISOString() });
          localStorage.setItem(STORAGE_OFFLINE_PUNCHES_KEY, JSON.stringify(offline));
        } catch (e) {}
      }

      return record;
    }, `Attendance ${action} recorded`);
  },

  /**
   * Delete attendance record
   */
  async deleteAttendanceRecord(id) {
    return apiClient.execute(async () => {
      const records = getStoredAttendance();
      const updated = records.filter((r) => r.id !== id);
      saveAttendance(updated);
      return updated;
    }, 'Attendance record deleted');
  },

  /**
   * Mark attendance manually for staff member (Admin/Manager action)
   */
  async markForStaff({
    user,
    date,
    action = 'in',
    punchTime = '',
    status = 'present',
    checkInTime = '',
    checkOutTime = '',
    notes = '',
  }) {
    return apiClient.execute(async () => {
      const records = getStoredAttendance();
      const attendanceDate = date || new Date().toISOString().split('T')[0];
      const office = getStoredOfficeLocation();

      let rawUserId = user?.id ?? user?.userId ?? user;
      if (typeof rawUserId === 'string' && rawUserId.startsWith('ph-')) {
        const place = parsePlaceholder(rawUserId);
        if (place) rawUserId = place.userId;
      }
      const existingIdx = records.findIndex(
        (r) => String(r.userId) === String(rawUserId) && r.date === attendanceDate
      );
      const existing = existingIdx !== -1 ? records[existingIdx] : null;

      let resolvedCheckIn = existing?.checkInTime || null;
      let resolvedCheckOut = existing?.checkOutTime || null;

      if (action === 'in') {
        resolvedCheckIn = punchTime || checkInTime || '09:00 AM';
      } else if (action === 'out') {
        resolvedCheckOut = punchTime || checkOutTime || '06:00 PM';
        if (!resolvedCheckIn) {
          resolvedCheckIn = '09:00 AM';
        }
      } else {
        if (checkInTime) resolvedCheckIn = checkInTime;
        if (checkOutTime) resolvedCheckOut = checkOutTime;
      }

      const record = {
        id: existing?.id || `att-staff-${Date.now()}`,
        userId: String(rawUserId),
        userName: user.name,
        role: user.role || 'Staff',
        siteId: office.id,
        site: office.name,
        date: attendanceDate,
        checkInTime: resolvedCheckIn,
        checkOutTime: resolvedCheckOut,
        status: 'present',
        verified: true,
        coordinates: { lat: office.lat, lng: office.lng },
        distanceMeters: 0,
        withinGeofence: true,
        correctionReason: notes ? `Admin Marked: ${notes}` : `Marked by Administrator (${action === 'out' ? 'Punch Out' : 'Punch In'})`,
      };

      if (existingIdx !== -1) {
        records.splice(existingIdx, 1);
        records.unshift(record);
      } else {
        records.unshift(record);
      }

      saveAttendance(records);
      return record;
    }, 'Staff attendance marked');
  },

  /**
   * Manager attendance correction
   */
  async correctAttendance(recordId, correction) {
    return apiClient.execute(async () => {
      const records = getStoredAttendance();
      const updated = records.map((r) =>
        r.id === recordId
          ? {
              ...r,
              status: correction.status || r.status,
              checkInTime: correction.checkInTime || r.checkInTime,
              checkOutTime: correction.checkOutTime || r.checkOutTime,
              correctionReason: correction.reason || 'Corrected by Manager',
            }
          : r
      );
      saveAttendance(updated);
      return updated.find((r) => r.id === recordId);
    }, 'Attendance record corrected');
  },

  /**
   * Export records to CSV / Excel
   */
  exportToExcel(records) {
    const headers = [
      'ID',
      'Employee Name',
      'Role',
      'Date',
      'Status',
      'Check-In Time',
      'Check-Out Time',
      'Office / Site',
      'GPS Verified',
      'Distance (meters)',
      'Correction Reason',
    ];

    const rows = (records || []).map((r) => [
      r.id,
      `"${r.userName || ''}"`,
      `"${r.role || ''}"`,
      r.date || '',
      r.status || '',
      r.checkInTime || '-',
      r.checkOutTime || '-',
      `"${r.site || ''}"`,
      r.withinGeofence ? 'Yes' : 'No',
      r.distanceMeters ?? '-',
      `"${r.correctionReason || ''}"`,
    ]);

    const csvContent = [headers.join(','), ...rows.map((row) => row.join(','))].join('\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.setAttribute('href', url);
    link.setAttribute('download', `Attendance_Report_${new Date().toISOString().split('T')[0]}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  },
};

// ----------------------------------------------------------------------------------------------------------------
// Live (backend) implementation. Leave types use the editable /leave/type-definitions/ catalogue;
// local storage remains the fallback for empty/unreachable reads and failed writes.
// ----------------------------------------------------------------------------------------------------------------
const BASE = '/attendance';
const LEAVE_TYPE_DEFINITIONS_URL = '/leave/type-definitions/';
const isNumericId = (value) => /^\d+$/.test(String(value ?? ''));

/** Defaults for a leave type that only exists in the old string endpoint or local storage. */
const DEFAULT_LEAVE_TYPE_VALUES = {
  daysPerYear: 12,
  carryForward: 'No',
  description: '—',
  status: 'Active',
};

/** Deterministic id for a leave type that has no persisted backend/local id yet. */
function stableBackendLeaveTypeId(name) {
  const key = String(name).trim();
  const slug = key.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'leave';
  let hash = 0;
  for (let i = 0; i < key.length; i += 1) {
    hash = (hash * 31 + key.charCodeAt(i)) | 0;
  }
  return `lt-be-${slug}-${Math.abs(hash).toString(36)}`;
}

/** The catalogue endpoint already returns the page's object shape; tolerate older string rows too. */
function normalizeLeaveType(row) {
  if (typeof row === 'string') {
    return { id: stableBackendLeaveTypeId(row), name: row.trim(), ...DEFAULT_LEAVE_TYPE_VALUES };
  }
  return {
    id: String(row?.id ?? stableBackendLeaveTypeId(row?.name || '')),
    name: String(row?.name || '').trim(),
    daysPerYear: Number(row?.daysPerYear ?? DEFAULT_LEAVE_TYPE_VALUES.daysPerYear) || DEFAULT_LEAVE_TYPE_VALUES.daysPerYear,
    carryForward: row?.carryForward || DEFAULT_LEAVE_TYPE_VALUES.carryForward,
    description: row?.description || DEFAULT_LEAVE_TYPE_VALUES.description,
    status: row?.status || DEFAULT_LEAVE_TYPE_VALUES.status,
  };
}

/** Only numeric ids are persisted rows; local-only ids stay in the localStorage fallback. */
function isPersistedLeaveTypeId(id) {
  return isNumericId(id);
}

function toApiLeaveType(payload) {
  return {
    name: String(payload.name || '').trim(),
    daysPerYear: Number(payload.daysPerYear) || 12,
    carryForward: payload.carryForward || 'No',
    description: payload.description && payload.description !== '—' ? payload.description : '',
    status: payload.status || 'Active',
  };
}

/** The backend sends 24-hour clock text ('18:05'); the page shows and sends '06:05 PM'. */
export function formatIndianTime(val) {
  if (!val || val === '—' || val === '-') return '—';
  const str = String(val).trim();
  
  // If it's an ISO date string like 2026-10-30T13:45:00Z or similar
  if (str.includes('T') || str.includes('Z')) {
    const d = new Date(str);
    if (!isNaN(d.getTime())) {
      return d.toLocaleTimeString('en-IN', {
        timeZone: 'Asia/Kolkata',
        hour: '2-digit',
        minute: '2-digit',
        hour12: true,
      }).toUpperCase();
    }
  }

  // If it already has AM/PM
  const lower = str.toLowerCase();
  const hasAm = lower.includes('am');
  const hasPm = lower.includes('pm');
  if (hasAm || hasPm) {
    const cleanTime = lower.replace(/[a-z]/g, '').trim();
    const [hStr, mStr] = cleanTime.split(':');
    let h = parseInt(hStr, 10);
    const m = parseInt(mStr || '0', 10);
    if (isNaN(h)) return str;
    const period = hasPm ? 'PM' : 'AM';
    const displayH = h % 12 || 12;
    return `${String(displayH).padStart(2, '0')}:${String(m).padStart(2, '0')} ${period}`;
  }

  // If it's HH:mm or HH:mm:ss
  if (str.includes(':')) {
    const parts = str.split(':');
    let h = parseInt(parts[0], 10);
    const m = parseInt(parts[1] || '0', 10);
    if (isNaN(h)) return str;
    const period = h >= 12 ? 'PM' : 'AM';
    const displayH = h % 12 || 12;
    return `${String(displayH).padStart(2, '0')}:${String(m).padStart(2, '0')} ${period}`;
  }

  return str;
}

export function getIndianTime12h(date = new Date()) {
  return date.toLocaleTimeString('en-IN', {
    timeZone: 'Asia/Kolkata',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  }).toUpperCase();
}

export function to12h(clock) {
  if (!clock || clock === '—' || clock === '-') return null;
  return formatIndianTime(clock);
}

export function to24h(clock) {
  if (!clock || clock === '—' || clock === '-') return null;
  const clean = String(clock).trim();
  const lower = clean.toLowerCase();
  const isPM = lower.includes('pm');
  const isAM = lower.includes('am');
  const timeOnly = clean.replace(/[^\d:]/g, '').trim();
  if (!timeOnly) return null;
  const parts = timeOnly.split(':');
  let h = parseInt(parts[0], 10);
  let m = parseInt(parts[1] || '0', 10);
  let s = parseInt(parts[2] || '0', 10);
  if (Number.isNaN(h)) return null;
  if (isPM && h < 12) h += 12;
  if (isAM && h === 12) h = 0;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

function localDate(offsetDays = 0) {
  const d = new Date();
  d.setDate(d.getDate() + offsetDays);
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/** A roster row without a record has no id; the page needs one to key the row and to find it again. */
function fromApiRecord(record) {
  if (!record) return record;
  const rawId = record.id ?? record.recordId ?? record.record_id;
  const userId =
    record.userId ??
    record.user_id ??
    (record.user && typeof record.user === 'object' ? record.user.id : record.user);
  const userName =
    record.userName ??
    record.user_name ??
    record.name ??
    record.employee_name ??
    record.employeeName ??
    (record.user && typeof record.user === 'object' ? (record.user.name || record.user.username) : undefined) ??
    '—';
  const role =
    record.role ??
    record.userRole ??
    record.user_role ??
    record.designation ??
    (record.user && typeof record.user === 'object' ? record.user.role : undefined) ??
    'Staff';
  const checkInRaw =
    record.checkInTime ??
    record.check_in_time ??
    record.checkIn ??
    record.check_in ??
    record.punchIn ??
    record.punch_in;
  const checkOutRaw =
    record.checkOutTime ??
    record.check_out_time ??
    record.checkOut ??
    record.check_out ??
    record.punchOut ??
    record.punch_out;
  const placeholder = !rawId;
  const date = record.date || new Date().toISOString().split('T')[0];
  const status = record.status === 'not-checked-in' ? 'absent' : (record.status || (checkInRaw ? 'present' : 'absent'));

  return {
    ...record,
    id: placeholder ? `ph-${userId}-${date}` : String(rawId),
    userId: userId !== undefined && userId !== null ? String(userId) : undefined,
    userName,
    role,
    date,
    placeholder,
    status,
    checkInTime: to12h(checkInRaw),
    checkOutTime: to12h(checkOutRaw),
  };
}

function fromApiRequest(request) {
  if (!request) return request;
  const userId = request.userId ?? request.user_id ?? (request.user && typeof request.user === 'object' ? request.user.id : request.user);
  const employeeName = request.employeeName ?? request.employee_name ?? request.userName ?? request.user_name ?? (request.user && typeof request.user === 'object' ? request.user.name : undefined);
  return {
    ...request,
    userId: userId !== undefined && userId !== null ? String(userId) : request.userId,
    employeeName: employeeName || request.employeeName,
    requestedCheckIn: to12h(request.requestedCheckIn || request.requested_check_in || request.checkIn) || '',
    requestedCheckOut: to12h(request.requestedCheckOut || request.requested_check_out || request.checkOut) || '',
    requestedAt: to12h(request.requestedAt || request.requested_at) || '',
  };
}

/** 'ph-12-2026-10-27' -> the person and day of a roster row that has no record yet. */
export function parsePlaceholder(id) {
  const match = /^ph-(.+)-(\d{4}-\d{2}-\d{2})$/.exec(String(id));
  if (!match) return null;
  const parsedNum = Number(match[1]);
  return { userId: !Number.isNaN(parsedNum) ? parsedNum : match[1], date: match[2] };
}

function toApiOffice(settings) {
  const body = {};
  if (settings.name !== undefined) body.name = settings.name;
  if (settings.address !== undefined) body.address = settings.address;
  if (settings.lat !== undefined) body.lat = Number(settings.lat);
  if (settings.lng !== undefined) body.lng = Number(settings.lng);
  if (settings.radiusMeters !== undefined) body.radiusMeters = Number(settings.radiusMeters);
  if (settings.geofenceMode) body.geofenceMode = settings.geofenceMode;
  if (settings.officeStartTime) body.officeStartTime = settings.officeStartTime;
  if (settings.officeEndTime) body.officeEndTime = settings.officeEndTime;
  if (settings.lunchStartTime) body.lunchStartTime = settings.lunchStartTime;
  if (settings.lunchEndTime) body.lunchEndTime = settings.lunchEndTime;
  if (settings.gracePeriodMinutes !== undefined) body.gracePeriodMinutes = Number(settings.gracePeriodMinutes);
  if (settings.firstHalfEnd) body.firstHalfEnd = settings.firstHalfEnd;
  if (settings.secondHalfStart) body.secondHalfStart = settings.secondHalfStart;
  return body;
}

function query(params) {
  const entries = Object.entries(params).filter(([, v]) => v !== undefined && v !== null && v !== '');
  return entries.length ? `?${new URLSearchParams(entries).toString()}` : '';
}

/** The page's labels for a day's status in the Daily attendance table. */
const DAILY_LABELS = {
  present: 'Present',
  late: 'Late',
  'half-day': 'Half Day',
  overtime: 'Present', // overtime is off for now: such a day is a day worked
  absent: 'Absent',
  leave: 'Leave',
  'not-marked': 'Not marked',
  off: 'Not marked',
};

/** The report drawer's status choices -> what the API takes (null means "remove the record"). */
const DAY_STATUS = {
  Present: 'present',
  Late: 'late',
  'Half Day': 'half-day',
  Absent: 'absent',
  Leave: 'leave',
  'Unmarked Working Days': null,
};

const liveAttendanceService = {
  /** Today's roster: everyone expected, with people who have not punched shown as not checked in. */
  async getTodayAttendance() {
    const today = localDate();
    try {
      const rows = await apiClient.getAll(`${BASE}/records/`, { from: today, to: today });
      const records = rows.map(fromApiRecord);
      if (records && records.length > 0) return records;
      return [...getStoredAttendance()];
    } catch (err) {
      console.warn('Backend getTodayAttendance failed, falling back to stored test records:', err);
      return [...getStoredAttendance()];
    }
  },

  /** The real records of the six days before today, for the date filter of the Records tab. */

  async getRecentAttendance() {
    try {
      const rows = await apiClient.getAll(`${BASE}/records/`, { from: localDate(-6), to: localDate(-1) });
      return rows.map(fromApiRecord);
    } catch (err) {
      console.warn('Backend getRecentAttendance failed:', err);
      return [];
    }
  },

  async getAttendanceForDate(date) {
    if (!date) return [];
    try {
      const rows = await apiClient.getAll(`${BASE}/records/`, { from: date, to: date });
      const records = rows.map(fromApiRecord);
      if (records && records.length > 0) return records;
      return getStoredAttendance().filter((r) => r.date === date);
    } catch (err) {
      console.warn('Backend getAttendanceForDate failed:', err);
      return getStoredAttendance().filter((r) => r.date === date);
    }
  },

  async getOfficeLocation() {
    return apiClient.getCached(`${BASE}/office/`);
  },

  /** Shift and rule timings come from the same settings the reports use. */
  async getAttendanceSettings() {
    return apiClient.getCached(`${BASE}/settings/`);
  },

  async updateOfficeLocation(settings) {
    return apiClient.patch(`${BASE}/office/`, toApiOffice(settings));
  },

  async getGeofenceSites() {
    return apiClient.getAllCached(`${BASE}/sites/`);
  },

  /**
   * Where a person can be recorded: the office, then their projects (every project for Owner and Manager).
   * Leave out userId for yourself. Each: { id: 'office' | projectId, name, type, status, hasPin }.
   */
  async getPlaces(userId) {
    const rows = await apiClient.get(`${BASE}/places/${userId ? `?userId=${encodeURIComponent(userId)}` : ''}`);
    return Array.isArray(rows) ? rows : [];
  },

  /** Where I may check in: the office and my own projects' sites (every site for Owner and Manager). */
  async getMyCheckInPlaces() {
    const today = await apiClient.get(`${BASE}/today/`);
    return Array.isArray(today?.sites) ? today.sites : [];
  },

  /** A project site's own pin and fence: { name, lat, lng, radiusMeters, projectId }. */
  async createGeofenceSite(site) {
    return apiClient.post(`${BASE}/sites/`, site);
  },

  async updateGeofenceSite(id, changes) {
    return apiClient.patch(`${BASE}/sites/${id}/`, changes);
  },

  /**
   * The editable catalogue lives at GET /leave/type-definitions/ and already uses the page's
   * object shape. Local rows with a different name (including mock-only entries) are preserved,
   * and an empty or unreachable backend returns the full local list.
   */
  async getLeaveTypes() {
    try {
      const rows = await apiClient.get(LEAVE_TYPE_DEFINITIONS_URL);
      const backendTypes = (Array.isArray(rows) ? rows : [])
        .map(normalizeLeaveType)
        .filter((row) => row.name);

      if (backendTypes.length === 0) return mockAttendanceService.getLeaveTypes();

      const seen = new Set(backendTypes.map((row) => row.name.toLowerCase()));
      const result = [...backendTypes];

      // Keep local-only additions. Backend rows are authoritative for names they provide.
      [...getStoredLeaveTypes(), ...mockLeaveTypes].forEach((local) => {
        if (!local || typeof local.name !== 'string') return;
        const key = local.name.trim().toLowerCase();
        if (!key || seen.has(key)) return;
        seen.add(key);
        result.push({ ...local });
      });

      return result;
    } catch (err) {
      console.warn('Backend getLeaveTypes failed, falling back to the local leave types:', err);
      return mockAttendanceService.getLeaveTypes();
    }
  },

  async addLeaveType(leaveType) {
    try {
      const row = await apiClient.post(LEAVE_TYPE_DEFINITIONS_URL, toApiLeaveType(leaveType));
      return normalizeLeaveType(row);
    } catch (err) {
      console.warn('Backend addLeaveType failed, falling back to local storage:', err);
      return mockAttendanceService.addLeaveType(leaveType);
    }
  },

  async updateLeaveType(id, data) {
    if (!isPersistedLeaveTypeId(id)) return mockAttendanceService.updateLeaveType(id, data);
    try {
      const row = await apiClient.patch(`${LEAVE_TYPE_DEFINITIONS_URL}${id}/`, toApiLeaveType(data));
      return normalizeLeaveType(row);
    } catch (err) {
      console.warn('Backend updateLeaveType failed, falling back to local storage:', err);
      return mockAttendanceService.updateLeaveType(id, data);
    }
  },

  async deleteLeaveType(id) {
    if (!isPersistedLeaveTypeId(id)) return mockAttendanceService.deleteLeaveType(id);
    try {
      await apiClient.delete(`${LEAVE_TYPE_DEFINITIONS_URL}${id}/`);
      return { success: true };
    } catch (err) {
      console.warn('Backend deleteLeaveType failed, falling back to local storage:', err);
      return mockAttendanceService.deleteLeaveType(id);
    }
  },

  async getRequests() {
    try {
      const live = (await apiClient.getAll(`${BASE}/requests/`)).map(fromApiRequest);
      const stored = getStoredRequests();
      const liveIds = new Set(live.map((r) => String(r.id)));
      // only what this browser saved while the server could not be reached; never the demo sample rows
      const sampleIds = new Set(mockAttendanceRequests.map((r) => String(r.id)));
      const extra = stored.filter((r) => !liveIds.has(String(r.id)) && !sampleIds.has(String(r.id)));
      return [...extra, ...live];
    } catch (err) {
      console.warn('Backend getRequests failed, falling back to local storage:', err);
      return mockAttendanceService.getRequests();
    }
  },

  async submitRequest(req) {
    let rawId = req.userId ?? req.user?.id ?? req.user;
    if (typeof rawId === 'string' && rawId.startsWith('ph-')) {
      const place = parsePlaceholder(rawId);
      if (place) rawId = place.userId;
    }
    const numId = Number(rawId);
    const validId = !Number.isNaN(numId) ? numId : rawId;

    const checkIn24 = req.requestedCheckIn ? to24h(req.requestedCheckIn) : undefined;
    const checkOut24 = req.requestedCheckOut ? to24h(req.requestedCheckOut) : undefined;

    const body = {
      date: req.date,
      type: req.type,
      request_type: req.type,
      reason: req.reason || '',
    };

    if (validId !== undefined && validId !== null && validId !== '') {
      body.userId = validId;
      body.user_id = validId;
      body.user = validId;
    }

    if (req.requestedCheckIn) {
      body.requestedCheckIn = req.requestedCheckIn;
      body.requested_check_in = checkIn24 || req.requestedCheckIn;
      body.check_in = checkIn24 || req.requestedCheckIn;
      body.checkIn = req.requestedCheckIn;
    }
    if (req.requestedCheckOut) {
      body.requestedCheckOut = req.requestedCheckOut;
      body.requested_check_out = checkOut24 || req.requestedCheckOut;
      body.check_out = checkOut24 || req.requestedCheckOut;
      body.checkOut = req.requestedCheckOut;
    }
    // where the person says they were: 'office' or one of their project ids
    if (req.place) body.place = String(req.place);
    if (req.employeeName) {
      body.employee_name = req.employeeName;
      body.employeeName = req.employeeName;
    }

    try {
      const res = await apiClient.post(`${BASE}/requests/`, body);
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('osm_attendance_requests_updated', { detail: res }));
      }
      return fromApiRequest(res);
    } catch (err) {
      // If there are explicit field validation errors from backend, rethrow so form can display specific field errors
      if (err.errors && typeof err.errors === 'object' && Object.keys(err.errors).length > 0) {
        throw err;
      }
      // With the live server, a request kept only in this browser never reaches the owner for approval,
      // so the person must see the failure instead of a false "submitted".
      if (!isDebug()) throw err;
      // If server unreachable, endpoint missing, or returned general 4xx/5xx failure,
      // save to local mock requests gracefully so user workflows are never blocked
      console.warn('Backend submitRequest failed, falling back to local storage:', err);
      const fallbackResult = await mockAttendanceService.submitRequest({
        ...req,
        userId: validId,
      });
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('osm_attendance_requests_updated', { detail: fallbackResult }));
      }
      return fallbackResult;
    }
  },

  /** `details` (approve only): what the approver checked: { date, checkInTime, checkOutTime, place, note }. */
  async decideRequest(id, decision, details) {
    // a request saved only in this browser (`req-…`) is decided here; a server request must succeed on the server
    if (String(id).startsWith('req-')) return mockAttendanceService.decideRequest(id, decision);
    const res = await apiClient.post(`${BASE}/requests/${id}/${decision === 'approve' ? 'approve' : 'reject'}/`, details);
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('osm_attendance_requests_updated', { detail: { id, decision } }));
      window.dispatchEvent(new CustomEvent('osm_attendance_updated'));
    }
    return res;
  },

  async withdrawRequest(id) {
    try {
      await apiClient.delete(`${BASE}/requests/${id}/`);
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('osm_attendance_requests_updated', { detail: { id, deleted: true } }));
      }
      return { success: true };
    } catch (liveErr) {
      console.warn('Backend withdrawRequest failed, falling back to local storage:', liveErr);
      return mockAttendanceService.withdrawRequest(id);
    }
  },

  async getOverviewStats() {
    return apiClient.get(`${BASE}/overview/`);
  },

  async punchAttendance({ user, coordinates, action = 'check-in' }) {
    const record = await apiClient.post(`${BASE}/punch/`, {
      action,
      punch_type: action === 'check-out' ? 'out' : 'in',
      punchType: action === 'check-out' ? 'out' : 'in',
      latitude: coordinates?.lat,
      longitude: coordinates?.lng,
      accuracy: coordinates?.accuracy ?? undefined,
    });
    return fromApiRecord(record);
  },

  async deleteAttendanceRecord(id) {
    if (!isNumericId(id)) throw new Error('This day has no record to delete.');
    await apiClient.delete(`${BASE}/records/${id}/`);
    return true;
  },

  /** Mark one punch (in or out) for a staff member, or a whole day by status. */
  async markForStaff({ user, date, action = 'in', punchTime = '', status, checkInTime = '', checkOutTime = '', notes = '', place = '' }) {
    let rawId = user?.id ?? user?.userId ?? user;
    if (typeof rawId === 'string' && rawId.startsWith('ph-')) {
      const place = parsePlaceholder(rawId);
      if (place) rawId = place.userId;
    }
    const numId = Number(rawId);
    const validId = !Number.isNaN(numId) ? numId : rawId;
    const body = {
      userId: validId,
      user_id: validId,
      date,
    };
    if (notes) body.notes = notes;
    if (place) body.place = String(place); // the office or one of the person's projects
    if (punchTime) {
      body.punchType = action === 'out' ? 'out' : 'in';
      body.punch_type = action === 'out' ? 'out' : 'in';
      body.punchTime = punchTime;
      body.punch_time = punchTime;
    } else {
      body.status = status || 'present';
      if (checkInTime) {
        body.checkInTime = checkInTime;
        body.check_in = checkInTime;
      }
      if (checkOutTime) {
        body.checkOutTime = checkOutTime;
        body.check_out = checkOutTime;
      }
    }
    try {
      return fromApiRecord(await apiClient.post(`${BASE}/records/`, body));
    } catch (liveErr) {
      console.warn('Backend markForStaff failed, falling back to local storage:', liveErr);
      return mockAttendanceService.markForStaff({ user, date, action, punchTime, status, checkInTime, checkOutTime, notes });
    }
  },

  async correctAttendance(recordId, correction) {
    const place = parsePlaceholder(recordId);
    const times = {};
    if (correction.checkInTime) times.checkInTime = correction.checkInTime;
    if (correction.checkOutTime !== undefined) {
      times.checkOutTime = correction.checkOutTime ? correction.checkOutTime : null;
    }
    if (place) {
      // nothing was recorded for that day yet, so correcting it means recording it
      const body = { userId: place.userId, date: place.date, status: correction.status || 'present', ...times };
      if (correction.reason) body.notes = correction.reason;
      return fromApiRecord(await apiClient.post(`${BASE}/records/`, body));
    }
    const body = { ...times, reason: correction.reason || 'Corrected by manager' };
    if (correction.status) body.status = correction.status;
    return fromApiRecord(await apiClient.patch(`${BASE}/records/${recordId}/`, body));
  },

  // ---- the Daily attendance and Attendance summary tabs -------------------------------------------------------
  /** One row per person for a day (`date` is YYYY-MM-DD), in the shape the Daily attendance table shows. */
  async getDailyAttendance({ date, department } = {}) {
    const rows = await apiClient.getAll(`${BASE}/daily/`, {
      date,
      department: department && !['All', 'ALL'].includes(department) ? department : undefined,
    });
    return rows.map((row) => ({
      id: row.userId,
      recordId: row.recordId,
      employeeCode: row.employeeCode,
      name: row.name,
      department: row.department,
      designation: row.designation,
      status: DAILY_LABELS[row.status] || row.status,
      shift: row.shift,
      checkIn: to12h(row.checkIn) || '—',
      checkOut: to12h(row.checkOut) || '—',
      hoursWorked: row.hoursWorked ?? 0,
    }));
  },

  /** One row per person for a month (`month` is YYYY-MM). */
  async getAttendanceSummary({ month, department } = {}) {
    const rows = await apiClient.getAll(`${BASE}/summary/`, {
      month,
      department: department && !['All', 'ALL'].includes(department) ? department : undefined,
    });
    return rows.map((row) => ({ ...row, id: row.userId }));
  },

  /** The days behind one number of the summary. `category` is the dialog's label ("Late", "Half Day"...). */
  async getSummaryDays({ userId, month, category }) {
    // the money columns open the days they come from
    const base = { 'Late Penalty': 'Late' }[category] || category;
    const key = { 'Unmarked Working Days': 'unmarked', 'Half Day': 'half-day' }[base] || String(base).toLowerCase();
    const days = await apiClient.get(`${BASE}/summary/days/${query({ user: userId, month, category: key })}`);
    return days.map((day) => ({
      date: day.date,
      recordId: day.recordId,
      // The clicked metric chooses which days to show; the day's own status is what the editor must change.
      status: day.status || base,
      checkIn: to12h(day.checkIn),
      checkOut: to12h(day.checkOut),
      hoursWorked: day.hoursWorked ?? 0,
    }));
  },

  /**
   * Change one day from a report drawer. "Unmarked" removes the record; anything else records or corrects it.
   * Timings are always sent for worked days so the report cannot re-derive a different status from invented times.
   */
  async setDayStatus({ userId, date, recordId, status, checkInTime, checkOutTime }) {
    const wanted = DAY_STATUS[status];
    const reason = 'Changed from an attendance report';
    if (wanted === undefined) throw new Error(`Unknown attendance status: ${status}`);

    if (wanted === null) {
      if (recordId) await apiClient.delete(`${BASE}/records/${recordId}/`);
      return null;
    }

    const timings =
      wanted === 'absent' || wanted === 'leave'
        ? {}
        : { checkInTime: checkInTime || null, checkOutTime: checkOutTime || null };
    if (recordId) {
      return apiClient.patch(`${BASE}/records/${recordId}/`, { status: wanted, reason, ...timings });
    }
    return apiClient.post(`${BASE}/records/`, {
      userId: Number(userId),
      date,
      status: wanted,
      notes: reason,
      ...timings,
    });
  },
};

export const attendanceService = withBackend(mockAttendanceService, liveAttendanceService);

export default attendanceService;
