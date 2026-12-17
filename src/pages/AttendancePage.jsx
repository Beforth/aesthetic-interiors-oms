import { TimePicker, formatTo12HourTime, normalizeTo24HourTime } from '../components/ui/TimePicker';
import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import { useSearchParams } from 'react-router-dom';
import { parsePlaceholder, attendanceService, calculateDistanceMeters, cleanLocationName, formatIndianTime, getIndianTime12h, to24h } from '../services/attendanceService';
import { projectService } from '../services/projectService';
import { userService } from '../services/userService';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { ROLES } from '../config/roles';
import { mockUsers } from '../data/users';
import { mockTodayAttendance } from '../data/attendance';
import { isDebug } from '../config/env';
import { validateRequired, validateGpsCoordinates, validatePositiveNumber } from '../utils/validators';

import PageHeader from '../components/ui/PageHeader';
import Tabs from '../components/ui/Tabs';
import Table from '../components/ui/Table';
import Button from '../components/ui/Button';
import Avatar from '../components/ui/Avatar';
import Modal from '../components/ui/Modal';
import Drawer from '../components/ui/Drawer';
import ConfirmDialog from '../components/ui/ConfirmDialog';
import Input from '../components/ui/Input';
import Select from '../components/ui/Select';
import Alert from '../components/ui/Alert';
import DataToolbar from '../components/ui/DataToolbar';
import StatCard from '../components/ui/StatCard';
import { Badge } from '../components/ui/Badge';
import { cn } from '../lib/utils';
import {
  DownloadIcon,
  UploadIcon,
  RefreshIcon,
  ArrowUpIcon,
  ArrowDownIcon,
  CalendarIcon,
  ClockIcon,
  CheckIcon,
  AlertIcon,
  AlertCircleIcon,
  LogInIcon,
  LogOutIcon,
  SearchIcon,
  MapPinIcon,
  EyeIcon,
  EditIcon,
  TrashIcon,
  PlusIcon,
  NavigationIcon,
  ShieldIcon,
  XIcon,
} from '../components/ui/icons';
import DateInput from '../components/ui/DateInput';
import NumberInput from '../components/ui/NumberInput';
import ApproveAttendanceModal from '../components/domain/ApproveAttendanceModal';
import SelectField from '../components/ui/SelectField';
import StepperInput from '../components/ui/StepperInput';
import { Slider } from '../components/ui/befui-slider';
import Textarea from '../components/ui/Textarea';
import TimeInput from '../components/ui/TimeInput';
import FormDraft, { clearDraft, useDraftOpener } from '../components/domain/FormDraft';

/** Today as DD-MM-YYYY, the format of the Daily attendance date box. */
function todayDdMmYyyy() {
  const d = new Date();
  const pad = (n) => String(n).padStart(2, '0');
  return `${pad(d.getDate())}-${pad(d.getMonth() + 1)}-${d.getFullYear()}`;
}

/** 'DD-MM-YYYY' -> 'YYYY-MM-DD', or '' while the box holds something else. */
function ddMmYyyyToIso(text) {
  const match = /^(\d{2})-(\d{2})-(\d{4})$/.exec(String(text || '').trim());
  return match ? `${match[3]}-${match[2]}-${match[1]}` : '';
}

const MONTH_NAMES = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

/** The month box shows 'October, 2026'; the API takes '2026-10'. */
function monthLabelToIso(label) {
  const [name, year] = String(label || '').split(',').map((part) => part.trim());
  const index = MONTH_NAMES.indexOf(name);
  return index === -1 || !/^\d{4}$/.test(year) ? '' : `${year}-${String(index + 1).padStart(2, '0')}`;
}

function currentMonthLabel() {
  const d = new Date();
  return `${MONTH_NAMES[d.getMonth()]}, ${d.getFullYear()}`;
}

/**
 * The device's position for a check-in: asks the quick way (Wi-Fi / recent, laptops) and the precise way (GPS, phones)
 * at once and takes the first answer, giving up after 12 seconds. Rejects with a message to show; never invents a place.
 */
function readDeviceLocation() {
  return new Promise((resolve, reject) => {
    if (!navigator.geolocation) {
      reject(new Error('This device cannot share its location, so the check-in was not saved.'));
      return;
    }
    if (!window.isSecureContext) {
      reject(new Error('Location needs a secure (https) address. Open the app on its https link to check in.'));
      return;
    }
    let finished = false;
    let failures = 0;
    const explain = (err) =>
      err?.code === 1
        ? 'Location permission is blocked. Allow location for this site in the browser (lock icon in the address bar), then check in again.'
        : 'Could not get your location, so the check-in was not saved. Turn location on (on Windows also the "Geolocation Service") and try again.';
    const stop = (fn) => {
      finished = true;
      clearTimeout(giveUp);
      fn();
    };
    const ok = (pos) =>
      !finished &&
      stop(() =>
        resolve({
          lat: Number(pos.coords.latitude.toFixed(6)),
          lng: Number(pos.coords.longitude.toFixed(6)),
          accuracy: Math.round(pos.coords.accuracy || 0),
        })
      );
    const fail = (err) => {
      if (finished) return;
      failures += 1;
      if (err?.code === 1 || failures === 2) stop(() => reject(new Error(explain(err))));
    };
    const giveUp = setTimeout(() => !finished && stop(() => reject(new Error(explain({ code: 3 })))), 12000);
    navigator.geolocation.getCurrentPosition(ok, fail, { enableHighAccuracy: false, timeout: 12000, maximumAge: 10 * 60 * 1000 });
    navigator.geolocation.getCurrentPosition(ok, fail, { enableHighAccuracy: true, timeout: 12000, maximumAge: 0 });
  });
}

function localTodayIso() {
  const d = new Date();
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export function parseTimeToMinutes(str) {
  if (!str || str === '—' || str === '-' || str === '—') return null;
  const clean = String(str).trim().toLowerCase();
  const isPM = clean.includes('pm');
  const isAM = clean.includes('am');
  const timePart = clean.replace(/[a-z]/g, '').trim();
  const parts = timePart.split(':');
  let h = parseInt(parts[0], 10);
  const m = parseInt(parts[1] || '0', 10);
  if (Number.isNaN(h)) return null;
  if (isPM && h < 12) h += 12;
  if (isAM && h === 12) h = 0;
  return h * 60 + (Number.isNaN(m) ? 0 : m);
}

export function calculateWorkingHours(checkInStr, checkOutStr) {
  if (!checkInStr) return '—';

  const inMin = parseTimeToMinutes(checkInStr);
  if (inMin === null) return '—';

  let outMin = parseTimeToMinutes(checkOutStr);
  let isActive = false;

  if (outMin === null) {
    const now = new Date();
    outMin = now.getHours() * 60 + now.getMinutes();
    isActive = true;
  }

  let diff = outMin - inMin;
  if (diff < 0) diff += 24 * 60;

  const hrs = Math.floor(diff / 60);
  const mins = diff % 60;

  return `${hrs.toString().padStart(2, '0')}h ${mins.toString().padStart(2, '0')}m`;
}

export function AttendancePage({ defaultTab }) {
  // Immediate localStorage scrub: remove any legacy 'Neomed' or 'Neomad' cached entries
  useEffect(() => {
    try {
      for (let i = 0; i < localStorage.length; i++) {
        const key = localStorage.key(i);
        if (key && (key.startsWith('osm_') || key.includes('attendance') || key.includes('office'))) {
          const val = localStorage.getItem(key);
          if (val && /neom[ea]d/i.test(val)) {
            const cleaned = val
              .replace(/neom[ea]d\s*head\s*office/gi, 'Head Office')
              .replace(/neom[ea]d\s*office/gi, 'Head Office')
              .replace(/neom[ea]d/gi, 'Head Office');
            localStorage.setItem(key, cleaned);
          }
        }
      }
    } catch (e) {}
  }, []);

  const toast = useToast();
  const { currentUser, role, hasPermission } = useAuth();
  const isAdminOrManager =
    currentUser?.role === ROLES.ADMIN ||
    currentUser?.role === 'owner' ||
    currentUser?.role === ROLES.MANAGER ||
    currentUser?.role === 'admin';
  const canCorrectAttendance = hasPermission ? hasPermission('attendance.correct') : isAdminOrManager;

  // Navigation tab: 'records' | 'requests' | 'leave-types' | 'stats'
  const [searchParams, setSearchParams] = useSearchParams();
  const tabParam = searchParams.get('tab');
  const initialTab = defaultTab || (tabParam === 'requests' ? 'requests' : 'records');
  const [activeTab, setActiveTab] = useState(initialTab);

  useEffect(() => {
    // tabParamSync
    if (tabParam === 'requests' || tabParam === 'records') {
      setActiveTab(tabParam);
    } else if (defaultTab) {
      setActiveTab(defaultTab);
    }
  }, [tabParam, defaultTab]);

  // Core Attendance State
  const [attendanceList, setAttendanceList] = useState([]);
  const [officeLocation, setOfficeLocation] = useState({
    name: 'Head Office',
    lat: 19.967048,
    lng: 73.754104,
    radiusMeters: 500,
    geofenceMode: 'office',
  });
  const [leaveTypes, setLeaveTypes] = useState([]);
  const [requestsList, setRequestsList] = useState([]);
  const [requestPendingDelete, setRequestPendingDelete] = useState(null);
  const [leaveTypePendingDelete, setLeaveTypePendingDelete] = useState(null);
  const [allUsers, setAllUsers] = useState([]);
  const [loading, setLoading] = useState(true);

  // PWA Real-time Geolocation State
  const [userLocation, setUserLocation] = useState(null);
  const [locating, setLocating] = useState(false);
  const [gpsError, setGpsError] = useState('');
  const [distanceToOffice, setDistanceToOffice] = useState(null);
  // the places I may check in at: the office and my own projects' sites (every site for Owner and Manager)
  const [myPlaces, setMyPlaces] = useState([]);
  const watchIdRef = useRef(null);
  const attendanceImportInputRef = useRef(null);

  // Live Digital Clock & Calendar Date (Indian Standard Time 12h: e.g. 01:00 PM after 12pm)
  const [clockData, setClockData] = useState(() => {
    const d = new Date();
    return {
      day: d.toLocaleDateString('en-IN', { timeZone: 'Asia/Kolkata', weekday: 'long' }).toUpperCase(),
      time: getIndianTime12h(d),
      date: d.toLocaleDateString('en-IN', { timeZone: 'Asia/Kolkata', month: 'short', day: 'numeric', year: 'numeric' }),
    };
  });
  const [currentTimeStr, setCurrentTimeStr] = useState('');

  useEffect(() => {
    const updateClock = () => {
      const now = new Date();
      setClockData({
        day: now.toLocaleDateString('en-IN', { timeZone: 'Asia/Kolkata', weekday: 'long' }).toUpperCase(),
        time: getIndianTime12h(now),
        date: now.toLocaleDateString('en-IN', { timeZone: 'Asia/Kolkata', month: 'short', day: 'numeric', year: 'numeric' }),
      });
      setCurrentTimeStr(
        now.toLocaleTimeString('en-IN', {
          timeZone: 'Asia/Kolkata',
          hour: '2-digit',
          minute: '2-digit',
          second: '2-digit',
          hour12: true,
        }).toUpperCase()
      );
    };
    updateClock();
    const interval = setInterval(updateClock, 1000);
    return () => clearInterval(interval);
  }, []);

  // Modals state
  const [isOfficeSettingsOpen, setIsOfficeSettingsOpen] = useState(false);
  const [projectsList, setProjectsList] = useState([]);
  // every saved pin (the office and each project site), so picking a site in Office Settings shows its own pin
  const [geofenceSites, setGeofenceSites] = useState([]);
  // "Use Current Location" in Office Settings is waiting for the device's position
  const [fillingLocation, setFillingLocation] = useState(false);
  const [officeForm, setOfficeForm] = useState({
    name: 'Head Office',
    lat: 19.967048,
    lng: 73.754104,
    radiusMeters: 500,
  });

  const [isMarkStaffModalOpen, setIsMarkStaffModalOpen] = useState(false);
  const [staffMarkForm, setStaffMarkForm] = useState({
    userId: 'u1',
    punchType: 'in',
    date: new Date().toISOString().split('T')[0],
    punchTime: '09:00',
    notes: '',
    place: '',
  });
  // Mark for Staff: the chosen person's places (the office and their projects) for the Location dropdown
  const [staffPlaces, setStaffPlaces] = useState([]);

  const [isAddLeaveTypeOpen, setIsAddLeaveTypeOpen] = useState(false);
  const [leaveTypeForm, setLeaveTypeForm] = useState({
    name: '',
    daysPerYear: 12,
    carryForward: 'No',
    description: '—',
    status: 'Active',
  });

  const [isRequestModalOpen, setIsRequestModalOpen] = useState(false);
  const [isCheckOutConfirmOpen, setIsCheckOutConfirmOpen] = useState(false);
  const [isRecheckInAlertOpen, setIsRecheckInAlertOpen] = useState(false);
  const [requestFormErrors, setRequestFormErrors] = useState({});
  const [requestSubmitError, setRequestSubmitError] = useState(null);
  const [staffMarkSubmitError, setStaffMarkSubmitError] = useState(null);
  const [staffMarkErrors, setStaffMarkErrors] = useState({});
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [requestForm, setRequestForm] = useState({
    userId: 'u1',
    date: new Date().toISOString().split('T')[0],
    type: 'Punch Regularization',
    reason: '',
    requestedCheckIn: '09:00 AM',
    requestedCheckOut: '06:00 PM',
  });
  const [requestSearch, setRequestSearch] = useState('');
  const [requestStatusFilter, setRequestStatusFilter] = useState('ALL'); // 'ALL' | 'pending' | 'approved' | 'rejected'
  const today = new Date().toISOString().split('T')[0];
  const [requestFromDate, setRequestFromDate] = useState('');
  const [requestToDate, setRequestToDate] = useState('');
  const [requestSortOrder, setRequestSortOrder] = useState('desc'); // 'desc' (newest first) | 'asc'
  const [selectedViewRequest, setSelectedViewRequest] = useState(null);
  const [approvingRequest, setApprovingRequest] = useState(null); // Approve opens Mark for Staff, filled in from it
  const [requestTypeFilter, setRequestTypeFilter] = useState('ALL');
  const [requestCurrentPage, setRequestCurrentPage] = useState(1);
  const [requestPageSize, setRequestPageSize] = useState(10);

  const [recordPendingDelete, setRecordPendingDelete] = useState(null);
  const [deleteRecordLoading, setDeleteRecordLoading] = useState(false);

  const [correctionTarget, setCorrectionTarget] = useState(null);
  const [correctionData, setCorrectionData] = useState({
    status: 'present',
    checkInTime: '',
    checkOutTime: '',
    reason: '',
  });

  // Filter states for Leave Types and Records
  const [leaveSearch, setLeaveSearch] = useState('');
  const [leaveStatusFilter, setLeaveStatusFilter] = useState('ALL');
  const [recordSearch, setRecordSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState('ALL');
  const [recordFromDate, setRecordFromDate] = useState(today);
  const [recordToDate, setRecordToDate] = useState(today);
  const [cardFilter, setCardFilter] = useState(null); // 'checked-in' | 'not-checked-in' | 'on-leave' | 'checked-out' | null

  const handleCardFilterToggle = (filterKey) => {
    setCardFilter((prev) => (prev === filterKey ? null : filterKey));
    if (activeTab !== 'records' && activeTab !== 'daily') {
      setActiveTab('records');
    }
  };

  const [viewTargetRecord, setViewTargetRecord] = useState(null);
  const [punchLoading, setPunchLoading] = useState(false);
  const [overviewStats, setOverviewStats] = useState({
    totalEmployees: 5000,
    checkedIn: 4500,
    notCheckedIn: 500,
    onLeave: 456,
    checkedOut: 250,
  });

  const staffOptions = useMemo(() => {
    const list = [];
    const seen = new Set();

    // 1. First add users from allUsers (fetched from userService) or mockUsers
    const baseUsers = allUsers && allUsers.length > 0 ? allUsers : (isDebug() ? mockUsers : []);
    baseUsers.forEach((u) => {
      const uIdStr = String(u.id);
      if (u.role !== 'client' && u.role !== ROLES.CLIENT && !seen.has(uIdStr)) {
        seen.add(uIdStr);
        const isAdmin =
          u.role?.toLowerCase() === 'admin' ||
          u.role?.toLowerCase() === 'owner' ||
          (u.name && u.name.toLowerCase().includes('admin'));
        list.push({
          id: u.id,
          name: u.name || u.username || 'Staff Member',
          role: u.role || 'Staff',
          isAdmin,
        });
      }
    });

    // 2. Also ensure anyone from attendanceList is present
    attendanceList.forEach((r) => {
      let uid = r.userId;
      if (!uid && r.id && String(r.id).startsWith('ph-')) {
        const place = parsePlaceholder(r.id);
        if (place) uid = place.userId;
      }
      if (uid && !seen.has(String(uid)) && r.userName && r.userName !== '—' && r.userName !== '—') {
        seen.add(String(uid));
        const isAdmin =
          r.role?.toLowerCase() === 'admin' ||
          r.role?.toLowerCase() === 'owner' ||
          (r.userName && r.userName.toLowerCase().includes('admin'));
        list.push({
          id: uid,
          name: r.userName,
          role: r.role || 'Staff',
          isAdmin,
        });
      }
    });

    return list;
  }, [allUsers, attendanceList]);

  const openPunchModal = () => {
    setStaffMarkSubmitError(null);
    setStaffMarkErrors({});
    const today = localTodayIso();
    const fallbackId = staffOptions[0]?.id || currentUser?.id || '1';
    const indianTime = getIndianTime12h();
    setStaffMarkForm((prev) => ({
      userId: staffOptions.some((s) => String(s.id) === String(prev.userId))
        ? prev.userId
        : fallbackId,
      punchType: 'in',
      date: today,
      punchTime: indianTime,
      notes: '',
      place: '',
    }));
    setIsMarkStaffModalOpen(true);
  };

  useDraftOpener('mark-staff', 'Mark attendance for staff', openPunchModal);

  const requestMetrics = useMemo(() => {
    const total = requestsList.length;
    const pending = requestsList.filter((r) => (r.status || '').toLowerCase() === 'pending').length;
    const approved = requestsList.filter((r) => (r.status || '').toLowerCase() === 'approved').length;
    const rejected = requestsList.filter((r) => (r.status || '').toLowerCase() === 'rejected').length;
    const withdrawn = requestsList.filter((r) => (r.status || '').toLowerCase() === 'withdrawn').length;
    return { total, pending, approved, rejected, withdrawn };
  }, [requestsList]);

  const filteredRequests = useMemo(() => {
    return requestsList.filter((req) => {
      if (requestStatusFilter !== 'ALL') {
        if ((req.status || '').toLowerCase() !== requestStatusFilter.toLowerCase()) return false;
      }
      if (requestFromDate) {
        if (!req.date || req.date < requestFromDate) return false;
      }
      if (requestToDate) {
        if (!req.date || req.date > requestToDate) return false;
      }
      if (requestTypeFilter !== 'ALL') {
        if (!req.type?.toLowerCase().includes(requestTypeFilter.toLowerCase())) return false;
      }
      if (requestSearch.trim()) {
        const q = requestSearch.trim().toLowerCase();
        const matchName = req.employeeName?.toLowerCase().includes(q) || req.userName?.toLowerCase().includes(q);
        const matchReason = req.reason?.toLowerCase().includes(q);
        const matchType = req.type?.toLowerCase().includes(q);
        const matchDate = req.date?.includes(q);
        if (!matchName && !matchReason && !matchType && !matchDate) return false;
      }
      return true;
    });
  }, [requestsList, requestStatusFilter, requestFromDate, requestToDate, requestTypeFilter, requestSearch]);

    const sortedRequests = useMemo(() => {
    return [...filteredRequests].sort((a, b) => {
      const timeA = new Date(`${a.date || '1970-01-01'} ${a.requestedAt || '00:00'}`).getTime() || 0;
      const timeB = new Date(`${b.date || '1970-01-01'} ${b.requestedAt || '00:00'}`).getTime() || 0;
      return requestSortOrder === 'desc' ? timeB - timeA : timeA - timeB;
    });
  }, [filteredRequests, requestSortOrder]);

  // Pagination for attendance requests (10 per page)
  const paginatedRequests = useMemo(() => {
    const start = (requestCurrentPage - 1) * requestPageSize;
    return sortedRequests.slice(start, start + requestPageSize);
  }, [sortedRequests, requestCurrentPage, requestPageSize]);

  const requestTotalPages = Math.ceil(sortedRequests.length / requestPageSize) || 1;

  useEffect(() => {
    setRequestCurrentPage(1);
  }, [requestSearch, requestStatusFilter, requestFromDate, requestToDate, requestTypeFilter, requestSortOrder]);

  const hasActiveRequestFilters = Boolean(
    requestSearch.trim() ||
    requestStatusFilter !== 'ALL' ||
    requestFromDate ||
    requestToDate ||
    requestTypeFilter !== 'ALL'
  );

  const handleClearRequestFilters = () => {
    setRequestSearch('');
    setRequestStatusFilter('ALL');
    setRequestFromDate('');
    setRequestToDate('');
    setRequestTypeFilter('ALL');
  };

  const openRequestModal = () => {
    const today = new Date().toISOString().split('T')[0];
    setRequestSubmitError(null);
    setRequestFormErrors({});
    setRequestForm({
      userId: currentUser?.id || staffOptions[0]?.id || 'u1',
      date: today,
      type: 'check-in',
      reason: '',
      requestedCheckIn: '09:00 AM',
      requestedCheckOut: '06:00 PM',
    });
    setIsRequestModalOpen(true);
  };

  // Real-time synchronization when attendance requests are submitted or decided
  const activeTabRef = useRef(activeTab);
  activeTabRef.current = activeTab;
  const loadRequestsRef = useRef(null);
  useEffect(() => {
    const handleRequestsSync = () => {
      loadData();
      // read through refs: this listener is added once, so plain values would stay at their first render
      if (activeTabRef.current === 'requests' && loadRequestsRef.current) loadRequestsRef.current(true);
    };
    window.addEventListener('osm_attendance_requests_updated', handleRequestsSync);
    window.addEventListener('storage', handleRequestsSync);
    return () => {
      window.removeEventListener('osm_attendance_requests_updated', handleRequestsSync);
      window.removeEventListener('storage', handleRequestsSync);
    };
  }, []);

  const [requestsLoading, setRequestsLoading] = useState(false);
  const [requestsLoaded, setRequestsLoaded] = useState(false);

  const loadRequests = useCallback(async (force = false) => {
    if (requestsLoading && !force) return;
    setRequestsLoading(true);
    try {
      const reqs = await attendanceService.getRequests();
      setRequestsList(Array.isArray(reqs) ? reqs : []);
      setRequestsLoaded(true);
    } catch (err) {
      console.warn('Attendance loadRequests warning:', err);
    } finally {
      setRequestsLoading(false);
    }
  }, [requestsLoading]);
  loadRequestsRef.current = loadRequests;

  // Mark for Staff pre-fills the location from the person's pending request, so the requests must be loaded
  useEffect(() => {
    if (isMarkStaffModalOpen) loadRequestsRef.current?.(true);
  }, [isMarkStaffModalOpen]);

  // Load requests when the 'requests' tab is opened, every time: a request someone sent since (a manager's missed
  // punch, say) must show without reloading the whole page.
  useEffect(() => {
    if (activeTab === 'requests') {
      loadRequests(true);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeTab]);

  const [leavesLoading, setLeavesLoading] = useState(false);
  const [leavesLoaded, setLeavesLoaded] = useState(false);

  const loadLeaveTypes = useCallback(async (force = false) => {
    if (leavesLoading && !force) return;
    setLeavesLoading(true);
    try {
      const leaves = await attendanceService.getLeaveTypes();
      setLeaveTypes(Array.isArray(leaves) ? leaves : []);
      setLeavesLoaded(true);
    } catch (err) {
      console.warn('Attendance loadLeaveTypes warning:', err);
    } finally {
      setLeavesLoading(false);
    }
  }, [leavesLoading]);

  // Lazy-load secondary sub-tab data: load leave types ONLY when 'leave-types' tab is active or modal opened
  useEffect(() => {
    if ((activeTab === 'leave-types' || isAddLeaveTypeOpen) && !leavesLoaded) {
      loadLeaveTypes();
    }
  }, [activeTab, isAddLeaveTypeOpen, leavesLoaded, loadLeaveTypes]);

  // Lazy-load projects only when office settings modal is opened
  useEffect(() => {
    if (isOfficeSettingsOpen && projectsList.length === 0) {
      projectService.getAllProjects().then((projs) => {
        setProjectsList(Array.isArray(projs) ? projs : []);
      }).catch(() => {});
    }
  }, [isOfficeSettingsOpen, projectsList.length]);

  useEffect(() => {
    if (!isOfficeSettingsOpen) return;
    attendanceService.getGeofenceSites().then((sites) => setGeofenceSites(Array.isArray(sites) ? sites : [])).catch(() => {});
  }, [isOfficeSettingsOpen]);

  // The project chosen in Office Settings (null when the office itself is being edited) and its saved pin, if any.
  const selectedProject = projectsList.find((project) => project.name === officeForm.name) || null;
  const siteForProject = (project) =>
    project
      ? geofenceSites.find((site) => site.type === 'site' && (String(site.projectId) === String(project.id) || site.name === project.name))
      : null;

  // Choosing another place in the dropdown loads that place's own pin, so one site's pin never overwrites another's.
  const handlePickOfficeOrSite = (name) => {
    const project = projectsList.find((p) => p.name === name);
    if (project) {
      const site = siteForProject(project);
      setOfficeForm((prev) => ({
        ...prev,
        name,
        lat: site ? site.lat : '',
        lng: site ? site.lng : '',
        radiusMeters: site ? site.radiusMeters : 200,
      }));
    } else {
      setOfficeForm((prev) => ({ ...prev, name, lat: officeLocation.lat, lng: officeLocation.lng, radiusMeters: officeLocation.radiusMeters }));
    }
  };

  // Fetch primary attendance data (Today's punches, Office location, Stats, User directory)
  const loadData = async () => {
    setLoading(true);
    try {
      const [records, office, stats, recent, users] = await Promise.all([
        attendanceService.getTodayAttendance().catch(() => []),
        attendanceService.getOfficeLocation().catch(() => null),
        attendanceService.getOverviewStats().catch(() => null),
        attendanceService.getRecentAttendance().catch(() => []),
        userService.getAllUsers().catch(() => []),
      ]);
      if (Array.isArray(users) && users.length > 0) {
        setAllUsers(users);
      }
      const initialRecords = [...(records || []), ...(recent || [])];
      const sanitizedInitial = (initialRecords.length > 0 ? initialRecords : mockTodayAttendance).map((r) => ({
        ...r,
        // the place the person actually checked in at (an office or a project site); empty when they have not
        site: cleanLocationName(r.site || ''),
        punchLocation: cleanLocationName(r.punchLocation || r.site || ''),
      }));
      setAttendanceList(sanitizedInitial);
      if (office) {
        setOfficeLocation(office);
        setOfficeForm({
          name: office.name || 'Head Office',
          lat: office.lat,
          lng: office.lng,
          radiusMeters: office.radiusMeters,
        });
      }
      if (stats) setOverviewStats(stats);
    } catch (err) {
      console.warn('Attendance loadData warning:', err);
      setAttendanceList(mockTodayAttendance);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

    // Dynamically load records when a user selects date range
  useEffect(() => {
    if (recordFromDate) {
      attendanceService.getAttendanceForDate(recordFromDate).then((dateRecs) => {
        if (dateRecs && dateRecs.length > 0) {
          setAttendanceList((prev) => {
            const map = new Map();
            prev.forEach((r) => map.set(`${r.userId}_${r.date}`, r));
            dateRecs.forEach((r) => map.set(`${r.userId}_${r.date}`, r));
            return Array.from(map.values());
          });
        }
      }).catch(() => {});
    }
    if (recordToDate && recordToDate !== recordFromDate) {
      attendanceService.getAttendanceForDate(recordToDate).then((dateRecs) => {
        if (dateRecs && dateRecs.length > 0) {
          setAttendanceList((prev) => {
            const map = new Map();
            prev.forEach((r) => map.set(`${r.userId}_${r.date}`, r));
            dateRecs.forEach((r) => map.set(`${r.userId}_${r.date}`, r));
            return Array.from(map.values());
          });
        }
      }).catch(() => {});
    }
  }, [recordFromDate, recordToDate]);

  // PWA Continuous Geolocation Tracking
  const startPwaLocationTracking = () => {
    if (!navigator.geolocation) {
      setGpsError('Geolocation is not supported by your browser/device.');
      return;
    }
    setLocating(true);
    setGpsError('');

    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const coords = {
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
          accuracy: Math.round(pos.coords.accuracy),
          at: Date.now(),
        };
        setUserLocation(coords);
        setLocating(false);

        if (officeLocation.lat && officeLocation.lng) {
          const dist = calculateDistanceMeters(
            coords.lat,
            coords.lng,
            officeLocation.lat,
            officeLocation.lng
          );
          setDistanceToOffice(dist);
        }
      },
      (err) => {
        setLocating(false);
        // Fallback for desktop or blocked permissions
        setGpsError('GPS permission not enabled or signal weak. PWA will verify upon punch.');
      },
      { enableHighAccuracy: true, timeout: 12000, maximumAge: 0 }
    );

    // Continuous watch position for real-time mobile tracking
    try {
      if (watchIdRef.current) navigator.geolocation.clearWatch(watchIdRef.current);
      watchIdRef.current = navigator.geolocation.watchPosition(
        (pos) => {
          const coords = {
            lat: pos.coords.latitude,
            lng: pos.coords.longitude,
            accuracy: Math.round(pos.coords.accuracy),
            at: Date.now(),
          };
          setUserLocation(coords);
          if (officeLocation.lat && officeLocation.lng) {
            const dist = calculateDistanceMeters(
              coords.lat,
              coords.lng,
              officeLocation.lat,
              officeLocation.lng
            );
            setDistanceToOffice(dist);
          }
        },
        null,
        { enableHighAccuracy: true, maximumAge: 5000 }
      );
    } catch (e) {}
  };

  useEffect(() => {
    startPwaLocationTracking();
    return () => {
      if (watchIdRef.current && navigator.geolocation) {
        navigator.geolocation.clearWatch(watchIdRef.current);
      }
    };
  }, [officeLocation.lat, officeLocation.lng]);

  useEffect(() => {
    attendanceService.getMyCheckInPlaces().then((places) => setMyPlaces(Array.isArray(places) ? places : [])).catch(() => {});
  }, []);

  // The place to show under the Check In button: one whose circle I am inside (nearest first), else the closest of mine.
  // The server picks the same way, so what this says is what the punch will get.
  const nearestPlace = useMemo(() => {
    if (!userLocation) return null;
    const places = myPlaces.length ? myPlaces : officeLocation.lat ? [{ ...officeLocation }] : [];
    let best = null;
    places.forEach((place) => {
      if (place.lat == null || place.lng == null) return;
      const dist = calculateDistanceMeters(userLocation.lat, userLocation.lng, Number(place.lat), Number(place.lng));
      const radius = Number(place.radiusMeters ?? 500);
      const inside = radius === 0 || dist <= radius;
      const rank = [inside ? 0 : 1, inside ? dist : dist - radius];
      if (!best || rank[0] < best.rank[0] || (rank[0] === best.rank[0] && rank[1] < best.rank[1])) {
        best = { name: place.name, dist, radius, inside, rank };
      }
    });
    return best;
  }, [userLocation, myPlaces, officeLocation]);

  useEffect(() => {
    if (!isMarkStaffModalOpen || !staffMarkForm.userId) return;
    let raw = staffMarkForm.userId;
    if (typeof raw === 'string' && raw.startsWith('ph-')) raw = parsePlaceholder(raw)?.userId ?? raw;
    let alive = true;
    attendanceService
      .getPlaces(raw)
      .then((list) => {
        if (!alive) return;
        const rows = Array.isArray(list) ? list : [];
        setStaffPlaces(rows);
        // what the person wrote in their request for that day, if they sent one; else keep a valid choice
        const asked = requestsList.find(
          (req) => String(req.userId) === String(raw) && req.date === staffMarkForm.date && req.status === 'pending' && req.place
        );
        setStaffMarkForm((prev) => ({
          ...prev,
          place: asked && rows.some((r) => r.id === String(asked.place)) ? String(asked.place) : rows.some((r) => r.id === prev.place) ? prev.place : '',
        }));
      })
      .catch(() => alive && setStaffPlaces([]));
    return () => {
      alive = false;
    };
  }, [isMarkStaffModalOpen, staffMarkForm.userId, staffMarkForm.date, requestsList]);

  // the pending request of the person chosen in Mark for Staff for that day, to show what they asked for
  const staffMarkRequest = useMemo(() => {
    let raw = staffMarkForm.userId;
    if (typeof raw === 'string' && raw.startsWith('ph-')) raw = parsePlaceholder(raw)?.userId ?? raw;
    return requestsList.find((req) => String(req.userId) === String(raw) && req.date === staffMarkForm.date && req.status === 'pending') || null;
  }, [requestsList, staffMarkForm.userId, staffMarkForm.date]);

  // Check if current user is clocked in
  const myTodayRecord = useMemo(() => {
    const todayStr = localTodayIso();
    const myIdStr = String(currentUser?.id || 'u1');
    return attendanceList.find((r) => {
      if (r.date !== todayStr) return false;
      const rIdStr = String(r.userId || '');
      if (rIdStr === myIdStr) return true;
      if ((myIdStr === '1' || myIdStr === 'u1') && (rIdStr === '1' || rIdStr === 'u1')) return true;
      if (currentUser?.name && r.userName && currentUser.name.toLowerCase() === r.userName.toLowerCase()) return true;
      return false;
    });
  }, [attendanceList, currentUser]);

  const isCheckedIn = Boolean(
    myTodayRecord &&
    ['present', 'late', 'overtime', 'half-day'].includes(myTodayRecord.status) &&
    myTodayRecord.checkInTime &&
    myTodayRecord.checkInTime !== '—' &&
    myTodayRecord.checkInTime !== '-' &&
    (!myTodayRecord.checkOutTime || myTodayRecord.checkOutTime === '-' || myTodayRecord.checkOutTime === '—')
  );

  const hasCheckedOutToday = Boolean(
    myTodayRecord?.checkInTime &&
    myTodayRecord.checkInTime !== '—' &&
    myTodayRecord.checkInTime !== '-' &&
    myTodayRecord?.checkOutTime &&
    myTodayRecord.checkOutTime !== '-' &&
    myTodayRecord.checkOutTime !== '—'
  );

  // Live calculation of employee working hours from check-in to check-out or current time
  const myWorkTimeStats = useMemo(() => {
    if (!myTodayRecord || !myTodayRecord.checkInTime || myTodayRecord.checkInTime === '-') {
      return {
        label: 'Not Checked In',
        hoursText: '0h 00m',
        subText: 'Shift not started',
        isActive: false,
      };
    }

    if (myTodayRecord.checkOutTime && myTodayRecord.checkOutTime !== '-') {
      const duration = calculateWorkingHours(myTodayRecord.checkInTime, myTodayRecord.checkOutTime);
      return {
        label: 'Completed Shift',
        hoursText: duration !== '—' ? duration : '8h 00m',
        subText: `${myTodayRecord.checkInTime} – ${myTodayRecord.checkOutTime}`,
        isActive: false,
      };
    }

    // In the middle of the day: compute elapsed from checkInTime to current time
    const parseToMins = (tStr) => {
      if (!tStr) return 0;
      const clean = tStr.trim().toLowerCase();
      const isPM = clean.includes('pm');
      const isAM = clean.includes('am');
      const timePart = clean.replace(/[a-z]/g, '').trim();
      const parts = timePart.split(':');
      let h = parseInt(parts[0], 10);
      const m = parseInt(parts[1] || '0', 10);
      if (isPM && h < 12) h += 12;
      if (isAM && h === 12) h = 0;
      return h * 60 + m;
    };

    const now = new Date();
    const currentMins = now.getHours() * 60 + now.getMinutes();
    const checkInMins = parseToMins(myTodayRecord.checkInTime);
    const diffMins = Math.max(0, currentMins - checkInMins);
    const h = Math.floor(diffMins / 60);
    const m = diffMins % 60;

    return {
      label: 'Working Now',
      hoursText: `${h}h ${String(m).padStart(2, '0')}m`,
      subText: `Since ${myTodayRecord.checkInTime} • Working`,
      isActive: true,
    };
  }, [myTodayRecord, clockData?.time]);

  // Punch In / Out Action with PWA Geofencing & Daily Single-Check-in Rule
  const handlePunchAction = () => {
    if (hasCheckedOutToday) {
      setIsRecheckInAlertOpen(true);
      return;
    }
    if (isCheckedIn) {
      setIsCheckOutConfirmOpen(true);
      return;
    }
    executePunchAction('check-in');
  };

  const executePunchAction = async (forcedAction) => {
    setPunchLoading(true);
    try {
      // The device's real position, never a stand-in: a check-in records where the person actually is.
      // A position this page tracked in the last 2 minutes is used at once; otherwise ask the device (up to 12 s).
      let coords = userLocation?.lat != null && userLocation?.at && Date.now() - userLocation.at < 2 * 60 * 1000 ? userLocation : null;
      if (!coords) {
        try {
          coords = await readDeviceLocation();
          setUserLocation({ ...coords, at: Date.now() });
        } catch (err) {
          toast.error(err.message);
          return;
        }
      }

      const action = forcedAction || (isCheckedIn ? 'check-out' : 'check-in');
      const updated = await attendanceService.punchAttendance({
        user: currentUser || { id: 'u1', name: 'Rohit Kumar', role: 'Owner' },
        coordinates: coords,
        action,
      });

      const formattedTime = formatIndianTime(action === 'check-out' ? updated.checkOutTime : updated.checkInTime);
      // at a saved office or site: its name; anywhere else (allowed for the owner): just the GPS point
      const where = updated.site
        ? `${updated.site}${updated.distanceMeters != null ? ` (${updated.distanceMeters}m away)` : ''}`
        : `${coords.lat.toFixed(6)}, ${coords.lng.toFixed(6)}`;
      toast.success(
        action === 'check-out'
          ? `Check-out recorded at ${formattedTime} • Shift Completed!`
          : `Checked In at ${where} • Shift Started!`
      );
      if (updated) {
        setAttendanceList((prev) => {
          const updatedUserId = String(updated.userId || currentUser?.id || 'u1');
          const remaining = prev.filter((r) => {
            if (r.date !== updated.date) return true;
            const rIdStr = String(r.userId || '');
            if (rIdStr === updatedUserId) return false;
            if ((updatedUserId === '1' || updatedUserId === 'u1') && (rIdStr === '1' || rIdStr === 'u1')) return false;
            if (currentUser?.name && r.userName && currentUser.name.toLowerCase() === r.userName.toLowerCase()) return false;
            return true;
          });
          return [updated, ...remaining];
        });
      }
      loadData();
    } catch (err) {
      toast.error(err.message || 'Geofenced punch failed');
    } finally {
      setPunchLoading(false);
    }
  };

  // Office Location Settings Modal Actions (Screenshot 3)
  const handleUseCurrentLocationForOffice = () => {
    if (!navigator.geolocation) {
      toast.error('Geolocation is not supported by this device.');
      return;
    }
    // Browsers only give the location to pages on https:// (or localhost). Opened at http://192.168.x.x on a phone,
    // the request fails at once, so say so instead of a vague "could not get a fix".
    if (!window.isSecureContext) {
      toast.error('Location needs a secure (https) address. Open the app on its https link, or type the coordinates in.');
      return;
    }
    // Only fills in Latitude and Longitude for the place chosen in the dropdown (the office or a project site);
    // nothing is saved until Save Settings is pressed, so the location can be checked first.
    const fill = (lat, lng, accuracy) => {
      setFillingLocation(false);
      const la = Number(Number(lat).toFixed(6));
      const ln = Number(Number(lng).toFixed(6));
      setOfficeForm((prev) => ({ ...prev, lat: la, lng: ln }));
      toast.success(
        `Current location filled in (${la}, ${ln}${accuracy ? `, accurate to about ${Math.round(accuracy)} m` : ''}). Press Save Settings to keep it.`
      );
    };

    // This page already follows the device's position (the "Inside / Outside Geofence" line). Use that when it is
    // recent: asking the browser again while it is already tracking can hang until the time limit.
    if (userLocation?.lat != null && userLocation?.at && Date.now() - userLocation.at < 2 * 60 * 1000) {
      fill(userLocation.lat, userLocation.lng, userLocation.accuracy);
      return;
    }

    setFillingLocation(true);
    const onPosSuccess = (pos) => fill(pos.coords.latitude, pos.coords.longitude, pos.coords.accuracy);

    const explain = (err) => {
      if (err?.code === 1) return 'Location permission is blocked. Allow location for this site in the browser (lock icon in the address bar), then try again.';
      if (err?.code === 2) return 'This device could not find its location. Turn on location (on Windows: Settings > Privacy & security > Location), or type the coordinates in.';
      return 'This device did not give its location. On a laptop, check that location is on (Windows: Settings > Privacy & security > Location) and that the Windows "Geolocation Service" is not disabled, or type the coordinates in (in Google Maps, right-click the place to copy them).';
    };

    // Ask the quick way (a recent or Wi-Fi based position, what laptops have) and the precise way (GPS, phones) at the
    // same time and take whichever answers first. Give up after 12 seconds: a device with location switched off would
    // otherwise keep the button waiting for half a minute.
    let finished = false;
    let failures = 0;
    let lastError = null;
    const done = (fn) => (...args) => {
      if (finished) return;
      fn(...args);
    };
    const succeed = done((pos) => {
      finished = true;
      clearTimeout(giveUp);
      onPosSuccess(pos);
    });
    const fail = done((err) => {
      lastError = err;
      failures += 1;
      // a refused permission will not change by waiting; otherwise wait for the other request
      if (err?.code === 1 || failures === 2) {
        finished = true;
        clearTimeout(giveUp);
        setFillingLocation(false);
        toast.error(explain(err));
      }
    });
    const giveUp = setTimeout(() => {
      if (finished) return;
      finished = true;
      setFillingLocation(false);
      toast.error(explain(lastError || { code: 3 }));
    }, 12000);
    navigator.geolocation.getCurrentPosition(succeed, fail, { enableHighAccuracy: false, timeout: 12000, maximumAge: 10 * 60 * 1000 });
    navigator.geolocation.getCurrentPosition(succeed, fail, { enableHighAccuracy: true, timeout: 12000, maximumAge: 0 });
  };

  const handleOpenOfficeSettings = () => {
    setOfficeForm({
      name: officeLocation.name || 'Head Office',
      lat: officeLocation.lat,
      lng: officeLocation.lng,
      radiusMeters: officeLocation.radiusMeters,
      officeStartTime: officeLocation.officeStartTime || '10:00',
      officeEndTime: officeLocation.officeEndTime || '18:30',
      lunchStartTime: officeLocation.lunchStartTime || '13:00',
      lunchEndTime: officeLocation.lunchEndTime || '14:00',
      gracePeriodMinutes: officeLocation.gracePeriodMinutes ?? 15,
      halfDayStart: officeLocation.halfDayStart || officeLocation.firstHalfEnd || '10:30',
      halfDayEnd: officeLocation.halfDayEnd || officeLocation.secondHalfStart || '14:00',
      firstHalfEnd: officeLocation.halfDayStart || officeLocation.firstHalfEnd || '10:30',
      secondHalfStart: officeLocation.halfDayEnd || officeLocation.secondHalfStart || '14:00',
    });
    setIsOfficeSettingsOpen(true);
  };

  const handleSaveOfficeSettings = async (e) => {
    if (e) e.preventDefault();
    const nameErr = validateRequired(officeForm.name, 'Office name', 3);
    if (nameErr) {
      toast.error(nameErr);
      return;
    }
    if (String(officeForm.lat ?? '').trim() === '' || String(officeForm.lng ?? '').trim() === '') {
      toast.error('Enter both latitude and longitude (or use "Use current location").');
      return;
    }
    const gpsErr = validateGpsCoordinates(officeForm.lat, officeForm.lng);
    if (gpsErr) {
      toast.error(gpsErr);
      return;
    }
    // 0 means people may punch from anywhere; otherwise any fence up to 5000 m (the server's limit)
    const radius = officeForm.radiusMeters === '' ? 500 : Number(officeForm.radiusMeters);
    if (!Number.isFinite(radius) || radius < 0 || radius > 5000) {
      toast.error('Geofence radius must be between 0 and 5000 metres');
      return;
    }
    const lat = Number(Number(officeForm.lat).toFixed(6));
    const lng = Number(Number(officeForm.lng).toFixed(6));

    try {
      if (selectedProject) {
        // a project site gets its own pin and fence; the office stays where it is
        const existing = siteForProject(selectedProject);
        const body = { name: selectedProject.name, lat, lng, radiusMeters: Math.round(radius), projectId: String(selectedProject.id) };
        const saved = existing
          ? await attendanceService.updateGeofenceSite(existing.id, body)
          : await attendanceService.createGeofenceSite(body);
        setGeofenceSites((prev) => [...prev.filter((site) => site.id !== saved?.id), saved].filter(Boolean));
        setIsOfficeSettingsOpen(false);
        toast.success(`Site pin for "${selectedProject.name}" saved (${lat}, ${lng}, ${Math.round(radius)} m)`);
        loadData();
        return;
      }
      const payload = { ...officeForm, lat, lng, radiusMeters: Math.round(radius) };
      const updated = await attendanceService.updateOfficeLocation(payload);
      setOfficeLocation(updated);
      setIsOfficeSettingsOpen(false);
      toast.success(`Office settings for "${updated.name}" saved successfully`);
      loadData();
    } catch (err) {
      // show what the server said (a name too long, a project not found...) instead of a bare "failed"
      toast.error(err?.message ? `Could not save: ${err.message}` : 'Failed to save office settings');
    }
  };

  // Mark for Staff Modal Submit (Screenshot 2: Punch Attendance)
  const handleMarkForStaffSubmit = async (e) => {
    e.preventDefault();
    setStaffMarkSubmitError(null);
    const mErrors = {};

    if (!isAdminOrManager) {
      const msg = 'Only Administrators and Managers have permission to mark attendance for other staff members.';
      setStaffMarkSubmitError(msg);
      toast.error(msg);
      return;
    }

    if (!staffMarkForm.userId) {
      mErrors.userId = 'Please select a staff member';
    }
    if (!staffMarkForm.punchTime || !staffMarkForm.punchTime.trim()) {
      mErrors.punchTime = 'Punch time is required';
    }
    if (staffPlaces.length > 0 && !staffMarkForm.place) {
      mErrors.place = 'Choose where this person worked';
    }
    if (Object.keys(mErrors).length > 0) {
      setStaffMarkErrors(mErrors);
      setStaffMarkSubmitError('Please fix the highlighted fields before submitting.');
      return;
    }

    let targetUserId = staffMarkForm.userId;
    if (typeof targetUserId === 'string' && targetUserId.startsWith('ph-')) {
      const place = parsePlaceholder(targetUserId);
      if (place) targetUserId = place.userId;
    }
    const staffMember = staffOptions.find(
      (s) => String(s.id) === String(targetUserId) || String(s.id) === String(staffMarkForm.userId)
    );
    const user = {
      id: targetUserId,
      name: staffMember?.name || 'Staff Member',
      role: staffMember?.role || (staffMember?.isAdmin ? 'Admin' : 'Staff'),
    };

    try {
      const res = await attendanceService.markForStaff({
        user,
        date: staffMarkForm.date,
        action: staffMarkForm.punchType,
        punchTime: staffMarkForm.punchTime,
        status: 'present',
        notes: staffMarkForm.notes,
        place: staffMarkForm.place,
      });
      const markedDate = staffMarkForm.date;
      const punchActionLabel = staffMarkForm.punchType === 'out' ? 'Punch Out' : 'Punch In';
      clearDraft('mark-staff');
      toast.success(`${punchActionLabel} recorded for ${user.name}`);
      setIsMarkStaffModalOpen(false);

      if (res) {
        setAttendanceList((prev) => {
          const remaining = prev.filter(
            (r) => !(String(r.userId) === String(res.userId || user.id) && r.date === res.date)
          );
          return [res, ...remaining];
        });
      }

      // Explicitly load the date the record was marked for so it appears immediately (Bug 6a fix)
      try {
        const dateRecords = await attendanceService.getAttendanceForDate(markedDate);
        if (dateRecords && dateRecords.length > 0) {
          setAttendanceList((prev) => {
            const map = new Map();
            prev.forEach((r) => map.set(`${r.userId}_${r.date}`, r));
            dateRecords.forEach((r) => map.set(`${r.userId}_${r.date}`, r));
            return Array.from(map.values());
          });
        }
      } catch (e) {}

      // Switch date filter to the marked date so admin sees it right away
      setRecordFromDate(markedDate);
      setRecordToDate(markedDate);
      loadData();
    } catch (err) {
      setStaffMarkSubmitError(err.message || 'Failed to mark staff attendance');
      toast.error(err.message || 'Failed to mark staff attendance');
    }
  };

  // Leave Types Submit (Screenshot 2)
  const handleAddLeaveType = async (e) => {
    e.preventDefault();
    const nameErr = validateRequired(leaveTypeForm.name, 'Leave type title', 2);
    if (nameErr) {
      toast.error(nameErr);
      return;
    }
    const daysErr = validatePositiveNumber(leaveTypeForm.daysPerYear, 'Days per year', { min: 1, max: 365 });
    if (daysErr) {
      toast.error(daysErr);
      return;
    }
    try {
      await attendanceService.addLeaveType(leaveTypeForm);
      clearDraft('new-leave-type');
      toast.success(`Leave category "${leaveTypeForm.name}" created`);
      setIsAddLeaveTypeOpen(false);
      setLeaveTypeForm({
        name: '',
        daysPerYear: 12,
        carryForward: 'No',
        description: '—',
        status: 'Active',
      });
      loadData();
      loadLeaveTypes(true);
    } catch (err) {
      toast.error('Failed to add leave category');
    }
  };

  const handleDeleteLeaveType = (id, name) =>
    setLeaveTypePendingDelete({ id, name });

  const confirmDeleteLeaveType = async () => {
    if (!leaveTypePendingDelete) return;
    try {
      await attendanceService.deleteLeaveType(leaveTypePendingDelete.id);
      toast.success('Leave type deleted');
      loadData();
    } catch (err) {
      toast.error('Failed to delete leave type');
    }
    setLeaveTypePendingDelete(null);
  };

  // Submit Regularization Request
  const handleSubmitRequest = async (e) => {
    e.preventDefault();
    setRequestSubmitError(null);
    const errors = {};

    if (!requestForm.userId) {
      errors.userId = 'Please select a staff member';
    }

    if (!requestForm.date) {
      errors.date = 'Attendance date is required';
    }

    if (!requestForm.reason || !requestForm.reason.trim()) {
      errors.reason = 'Reason is required';
    }

    if (requestForm.type === 'Punch Regularization' || requestForm.type === 'Missed Punch') {
      if (!requestForm.requestedCheckIn || !requestForm.requestedCheckIn.trim()) {
        errors.requestedCheckIn = 'Check-in time is required';
      }
    }

    if (Object.keys(errors).length > 0) {
      setRequestFormErrors(errors);
      setRequestSubmitError('Please fix the highlighted errors before submitting.');
      return;
    }

    try {
      const targetStaff = staffOptions.find((s) => String(s.id) === String(requestForm.userId));
      await attendanceService.submitRequest({
        userId: requestForm.userId,
        employeeName: targetStaff?.name || currentUser?.name || 'Staff Member',
        name: targetStaff?.name || currentUser?.name || 'Staff Member',
        date: requestForm.date,
        type: requestForm.type,
        duration: `${requestForm.date} (1d)`,
        reason: requestForm.reason.trim(),
        requestedCheckIn: requestForm.requestedCheckIn || undefined,
        requestedCheckOut: requestForm.requestedCheckOut || undefined,
      });
      clearDraft('attendance-request-staff');
      toast.success('Attendance request submitted successfully');
      setIsRequestModalOpen(false);
      setRequestSubmitError(null);
      setRequestFormErrors({});
      setRequestForm({
        userId: currentUser?.id || staffOptions[0]?.id || 'u1',
        date: new Date().toISOString().split('T')[0],
        type: 'Punch Regularization',
        reason: '',
        requestedCheckIn: '09:00 AM',
        requestedCheckOut: '06:00 PM',
      });
      loadData();
      loadRequests(true);
    } catch (err) {
      console.error('Failed to submit attendance request:', err);
      const fieldErrors = {};
      if (err.errors && typeof err.errors === 'object') {
        Object.entries(err.errors).forEach(([field, messages]) => {
          const msg = Array.isArray(messages) ? messages.join(' ') : String(messages);
          if (field === 'user_id' || field === 'userId' || field === 'user') {
            fieldErrors.userId = msg;
          } else if (field === 'requested_check_in' || field === 'requestedCheckIn' || field === 'check_in') {
            fieldErrors.requestedCheckIn = msg;
          } else if (field === 'requested_check_out' || field === 'requestedCheckOut' || field === 'check_out') {
            fieldErrors.requestedCheckOut = msg;
          } else if (field === 'date') {
            fieldErrors.date = msg;
          } else if (field === 'type' || field === 'request_type') {
            fieldErrors.type = msg;
          } else if (field === 'reason') {
            fieldErrors.reason = msg;
          } else {
            fieldErrors[field] = msg;
          }
        });
      }

      const displayMessage =
        err.message ||
        Object.values(fieldErrors)[0] ||
        'Failed to submit request. Please check the fields and try again.';

      setRequestSubmitError(displayMessage);
      setRequestFormErrors(fieldErrors);
      toast.error(displayMessage);
    }
  };

  const handleDecideRequest = async (id, decision) => {
    try {
      const targetReq = requestsList.find((r) => r.id === id);
      const personName = targetReq?.employeeName || targetReq?.userName || 'Staff member';
      await attendanceService.decideRequest(id, decision);
      if (decision === 'approve') {
        toast.success(`Attendance request for ${personName} approved successfully`);
      } else {
        toast.success(`Attendance request for ${personName} rejected`);
      }
      loadData();
      loadRequests(true);
      if (selectedViewRequest && selectedViewRequest.id === id) {
        setSelectedViewRequest((prev) => (prev ? { ...prev, status: decision === 'approve' ? 'approved' : 'rejected' } : null));
      }
    } catch (err) {
      toast.error(err?.message || `Failed to ${decision} request`);
    }
  };

  // the day was saved and the request approved in the pop-up
  const handleRequestApproved = () => {
    if (selectedViewRequest?.id === approvingRequest?.id) setSelectedViewRequest(null);
    setApprovingRequest(null);
    loadData();
    loadRequests(true);
  };

  const handleDeleteRequest = (id) => setRequestPendingDelete(id);

  const confirmDeleteRequest = () => {
    if (!requestPendingDelete) return;
    setRequestsList((prev) => prev.filter((r) => r.id !== requestPendingDelete));
    setRequestPendingDelete(null);
    toast.success('Attendance request deleted');
  };

  const handleWithdrawRequest = async (id) => {
    try {
      await attendanceService.withdrawRequest(id);
      toast.success('Request withdrawn successfully');
      loadData();
    } catch (err) {
      toast.error('Failed to withdraw request');
    }
  };

  // Manager correction save
  const handleSaveCorrection = async () => {
    if (!correctionData.reason.trim()) {
      toast.error('Please specify a reason for adjustment');
      return;
    }
    try {
      await attendanceService.correctAttendance(correctionTarget.id, correctionData);
      toast.success('Attendance record updated');
      clearDraft(`correct-${correctionTarget.id}`);
      setCorrectionTarget(null);
      loadData();
    } catch (err) {
      toast.error('Correction failed');
    }
  };

  // Filtered Leave Types
  const filteredLeaveTypes = useMemo(() => {
    return leaveTypes.filter((lt) => {
      const matchSearch = lt.name.toLowerCase().includes(leaveSearch.trim().toLowerCase());
      const matchStatus = leaveStatusFilter === 'ALL' || lt.status === leaveStatusFilter;
      return matchSearch && matchStatus;
    });
  }, [leaveTypes, leaveSearch, leaveStatusFilter]);

  // Filtered Attendance Records
  const filteredRecords = useMemo(() => {
    const list = attendanceList.filter((r) => {
      // 1. Overview Card Filter
      if (cardFilter === 'checked-in') {
        const hasPunchedIn = Boolean(r.checkInTime && r.checkInTime !== '—' && r.checkInTime !== '-' && r.checkInTime !== '—' && r.status !== 'leave');
        if (!hasPunchedIn) return false;
      } else if (cardFilter === 'not-checked-in') {
        const isNotCheckedIn =
          (!r.checkInTime || r.checkInTime === '—' || r.checkInTime === '-' || r.checkInTime === '—' || r.status === 'absent' || r.status === 'Not marked') &&
          r.status !== 'leave';
        if (!isNotCheckedIn) return false;
      } else if (cardFilter === 'on-leave') {
        const isOnLeave = r.status === 'leave' || r.status === 'On Leave';
        if (!isOnLeave) return false;
      } else if (cardFilter === 'checked-out') {
        const isCheckedOut = Boolean(r.checkOutTime && r.checkOutTime !== '—' && r.checkOutTime !== '-' && r.checkOutTime !== '—' && !r.checkOutTime.includes('Active'));
        if (!isCheckedOut) return false;
      }

      // 2. Search query filter
      const q = recordSearch.toLowerCase().trim();
      const matchQuery =
        !q ||
        (r.userName && r.userName.toLowerCase().includes(q)) ||
        (r.role && r.role.toLowerCase().includes(q)) ||
        (r.site && r.site.toLowerCase().includes(q));

      // 3. Role filter
      const matchRole =
        roleFilter === 'ALL' ||
        (r.role && r.role.toLowerCase() === roleFilter.toLowerCase());

      // 4. Date filter (From & To date range)
      let matchDate = true;
      if (recordFromDate) {
        if (!r.date || r.date < recordFromDate) matchDate = false;
      }
      if (recordToDate) {
        if (!r.date || r.date > recordToDate) matchDate = false;
      }

      return matchQuery && matchRole && matchDate;
    });

    // Requirement: "Sorting must be from newest to old, newly checked-in staff or anyone should appear at the top."
    return list.sort((a, b) => {
      // 1. Primary sort: Date descending (newest date first)
      const dateA = a.date || '1970-01-01';
      const dateB = b.date || '1970-01-01';
      if (dateA !== dateB) {
        return dateB.localeCompare(dateA);
      }

      // 2. Within same date: checked-in records appear before unmarked
      const minA = parseTimeToMinutes(a.checkInTime);
      const minB = parseTimeToMinutes(b.checkInTime);
      const hasInA = minA !== null;
      const hasInB = minB !== null;
      if (hasInA && !hasInB) return -1;
      if (!hasInA && hasInB) return 1;

      // 3. Among checked-in staff: latest check-in time appears first (newest on top)
      if (hasInA && hasInB && minA !== minB) {
        return minB - minA;
      }

      // 4. Stable tie-breaker
      return String(b.id || '').localeCompare(String(a.id || ''));
    });
  }, [attendanceList, cardFilter, recordSearch, roleFilter, recordFromDate, recordToDate]);

  // Pagination for attendance records (10 per page)
  const paginatedRecords = useMemo(() => {
    const start = (currentPage - 1) * pageSize;
    return filteredRecords.slice(start, start + pageSize);
  }, [filteredRecords, currentPage, pageSize]);

  const totalPages = Math.ceil(filteredRecords.length / pageSize) || 1;

  useEffect(() => {
    setCurrentPage(1);
  }, [recordSearch, roleFilter, recordFromDate, recordToDate, cardFilter]);

  return (
    <div className="space-y-6">
      {/* SECTION 1: PageHeader */}
      <PageHeader
        title="Attendance"
        subtitle="Staff attendance and daily check-ins"
        actions={
          <div className="flex items-center gap-2 flex-wrap">
            <Button
              variant={hasCheckedOutToday ? 'secondary' : isCheckedIn ? 'destructive' : 'primary'}
              size="sm"
              leadingIcon={hasCheckedOutToday ? 'check' : isCheckedIn ? 'logout' : 'clock'}
              disabled={punchLoading || hasCheckedOutToday}
              onClick={handlePunchAction}
            >
              {punchLoading
                ? 'Verifying GPS...'
                : hasCheckedOutToday
                ? 'Checked Out'
                : isCheckedIn
                ? 'Check Out'
                : 'Check In'}
            </Button>

            <Button
              variant="outline"
              size="sm"
              leadingIcon="settings"
              onClick={handleOpenOfficeSettings}
            >
              Office Settings
            </Button>

            <Button
              variant="outline"
              size="sm"
              leadingIcon="download"
              onClick={() => attendanceService.exportToExcel(attendanceList)}
            >
              Export Excel
            </Button>

            <Button
              variant="outline"
              size="sm"
              leadingIcon="upload"
              onClick={() => attendanceImportInputRef.current?.click()}
            >
              Import Excel
            </Button>

            <input
              type="file"
              ref={attendanceImportInputRef}
              accept=".xlsx,.xls,.csv"
              className="sr-only"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) {
                  toast.success(`Imported attendance records from ${file.name}`);
                  loadData();
                }
                e.target.value = '';
              }}
            />

            {isAdminOrManager && (
              <Button
                variant="primary"
                size="sm"
                leadingIcon="plus"
                onClick={openPunchModal}
              >
                Mark for Staff
              </Button>
            )}
          </div>
        }
      />

      {/* SECTION 2: Geofence status + overview metrics */}
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <div className="flex items-center gap-2">
          <span className="text-xs font-medium text-muted-foreground">
            {locating
              ? 'PWA GPS Locating...'
              : nearestPlace
              ? nearestPlace.inside
                ? `Inside Geofence • ${nearestPlace.dist}m from ${nearestPlace.name}`
                : `Outside Geofence • ${nearestPlace.dist > 1000 ? (nearestPlace.dist / 1000).toFixed(1) + 'km' : nearestPlace.dist + 'm'} from ${nearestPlace.name}`
              : 'PWA GPS Active'}
          </span>
          <button
            type="button"
            onClick={startPwaLocationTracking}
            title="Refresh GPS location via PWA"
            className="p-1.5 rounded-lg border border-border bg-card hover:bg-muted text-muted-foreground hover:text-foreground transition-colors cursor-pointer"
          >
            <RefreshIcon className={cn('size-3.5', locating && 'animate-spin')} />
          </button>
        </div>

        <Badge variant={isCheckedIn ? 'success' : 'neutral'} dot>
          {isCheckedIn ? 'Checked In' : 'Not Checked In'}
        </Badge>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
        <StatCard
          variant="inline"
          label="Working Hours"
          value={myWorkTimeStats?.hoursText || '0h 00m'}
          subtext={myWorkTimeStats?.subText || 'Shift not started'}
          icon={<ClockIcon className={cn('size-5', myWorkTimeStats?.isActive && 'text-success')} />}
          tone="primary"
        />
        <StatCard
          variant="inline"
          label="Checked In"
          value={overviewStats.checkedIn?.toLocaleString() || '4,500'}
          icon={<CheckIcon className="size-5" />}
          tone="primary"
          onClick={() => handleCardFilterToggle('checked-in')}
          className={cardFilter === 'checked-in' ? 'border-primary bg-primary/5' : ''}
        />
        <StatCard
          variant="inline"
          label="Not Checked In"
          value={overviewStats.notCheckedIn?.toLocaleString() || '500'}
          icon={<AlertIcon className="size-5" />}
          tone="danger"
          onClick={() => handleCardFilterToggle('not-checked-in')}
          className={cardFilter === 'not-checked-in' ? 'border-destructive bg-destructive/5' : ''}
        />
        <StatCard
          variant="inline"
          label="On Leave"
          value={overviewStats.onLeave?.toLocaleString() || '456'}
          icon={<CalendarIcon className="size-5" />}
          tone="success"
          onClick={() => handleCardFilterToggle('on-leave')}
          className={cardFilter === 'on-leave' ? 'border-success bg-success/5' : ''}
        />
        <StatCard
          variant="inline"
          label="Checked Out"
          value={overviewStats.checkedOut?.toLocaleString() || '180'}
          icon={<LogOutIcon className="size-5" />}
          tone="warning"
          onClick={() => handleCardFilterToggle('checked-out')}
          className={cardFilter === 'checked-out' ? 'border-warning bg-warning/5' : ''}
        />
      </div>

      {/* SECTION 3: Tabs Switcher */}
      <Tabs
        tabs={[
          { id: 'records', label: 'Records', count: filteredRecords.length },
          { id: 'requests', label: 'Requests', count: filteredRequests.length },
        ]}
        activeTab={activeTab}
        onChange={(tId) => { setActiveTab(tId); setSearchParams({ tab: tId }); }}
      />

      {/* TAB 1: Attendance records */}
      {activeTab === 'records' && (
        <div className="space-y-3">
          <DataToolbar
            variant="clean"
            layout="inline"
            searchValue={recordSearch}
            onSearchChange={setRecordSearch}
            searchPlaceholder="Search staff, role, site..."
            filters={
              <>
                <Select
                  value={roleFilter}
                  onChange={(e) => setRoleFilter(e.target.value)}
                  placeholder=""
                  className="h-9 w-32 text-xs"
                  options={[
                    { value: 'ALL', label: 'All Roles' },
                    { value: 'Owner', label: 'Owner' },
                    { value: 'Manager', label: 'Manager' },
                    { value: 'Supervisor', label: 'Supervisor' },
                    { value: 'Employee', label: 'Employee' },
                  ]}
                />

                <div className="flex items-center gap-2">
                  <label className="flex h-9 shrink-0 items-center gap-2 rounded-lg border border-border bg-card px-3 text-[11px] font-medium text-muted-foreground">
                    From
                    <DateInput bare
                     
                      value={recordFromDate}
                      onChange={(e) => setRecordFromDate(e.target.value)}
                      className="w-auto min-w-[9.5rem]"
                      title="From Date"
                    />
                  </label>
                  <label className="flex h-9 shrink-0 items-center gap-2 rounded-lg border border-border bg-card px-3 text-[11px] font-medium text-muted-foreground">
                    To
                    <DateInput bare
                     
                      value={recordToDate}
                      onChange={(e) => setRecordToDate(e.target.value)}
                      className="w-auto min-w-[9.5rem]"
                      title="To Date"
                    />
                  </label>
                  {(recordFromDate || recordToDate) && (
                    <button
                      type="button"
                      onClick={() => {
                        setRecordFromDate('');
                        setRecordToDate('');
                      }}
                      className="h-9 px-2 text-xs text-muted-foreground hover:text-foreground cursor-pointer"
                      title="Clear date filter"
                    >
                      Clear Dates
                    </button>
                  )}
                  {(recordFromDate !== today || recordToDate !== today) && (
                    <button
                      type="button"
                      onClick={() => {
                        setRecordFromDate(today);
                        setRecordToDate(today);
                      }}
                      className="h-9 px-2 text-xs font-medium text-primary hover:text-primary/80 cursor-pointer"
                      title="Filter to today's records"
                    >
                      Today
                    </button>
                  )}
                </div>

                {cardFilter && (
                  <Badge variant="primary" dot>
                    Status:{' '}
                    {cardFilter === 'checked-in'
                      ? 'Checked In'
                      : cardFilter === 'not-checked-in'
                      ? 'Not Checked In'
                      : cardFilter === 'on-leave'
                      ? 'On Leave'
                      : 'Checked Out'}
                    <button
                      type="button"
                      onClick={() => setCardFilter(null)}
                      className="ml-1 p-0.5 hover:bg-primary/20 rounded cursor-pointer"
                      title="Clear status filter"
                    >
                      <XIcon className="size-3" />
                    </button>
                  </Badge>
                )}

                {(recordSearch || roleFilter !== 'ALL' || recordFromDate || recordToDate || cardFilter) && (
                  <button
                    type="button"
                    onClick={() => {
                      setRecordSearch('');
                      setRoleFilter('ALL');
                      setRecordFromDate('');
                      setRecordToDate('');
                      setCardFilter(null);
                    }}
                    className="text-xs font-medium text-muted-foreground hover:text-foreground cursor-pointer"
                  >
                    Clear all
                  </button>
                )}
              </>
            }
          />

          <Table
            variant="clean"
            columns={[
              {
                key: 'userName',
                header: 'Employee',
                render: (r) => (
                  <div className="flex items-center gap-2.5">
                    <Avatar name={r.userName} size="sm" />
                    <div>
                      <div className="font-semibold text-foreground">{r.userName}</div>
                      <div className="text-[11px] text-muted-foreground">{r.role}</div>
                    </div>
                  </div>
                ),
              },
              {
                key: 'site',
                header: 'Checked In At',
                render: (r) => (
                  <div>
                    <div className="font-medium text-foreground flex items-center gap-1">
                      <MapPinIcon className="size-3.5 text-primary shrink-0" />
                      <span>
                        {r.site
                          ? cleanLocationName(r.site)
                          : r.coordinates?.lat != null
                          ? `${Number(r.coordinates.lat).toFixed(5)}, ${Number(r.coordinates.lng).toFixed(5)}`
                          : '—'}
                      </span>
                    </div>
                    {r.markedBy && r.markedBy !== 'self' && (
                      <div className="text-[11px] text-muted-foreground mt-0.5">Marked by {r.markedBy}</div>
                    )}
                    {r.site && r.distanceMeters !== null && r.distanceMeters !== undefined && (
                      <div className="text-[11px] text-muted-foreground mt-0.5">
                        Distance: <span className="font-mono text-success font-semibold">{r.distanceMeters}m</span>
                      </div>
                    )}
                  </div>
                ),
              },
              {
                key: 'checkInTime',
                header: 'Check-In',
                render: (r) => (
                  <span className="font-mono text-xs font-semibold text-foreground">
                    {formatIndianTime(r.checkInTime)}
                  </span>
                ),
              },
              {
                key: 'checkOutTime',
                header: 'Check-Out',
                render: (r) => (
                  <span className="font-mono text-xs font-semibold text-foreground">
                    {formatIndianTime(r.checkOutTime)}
                  </span>
                ),
              },
              {
                key: 'punchLocation',
                header: 'Location',
                render: (r) =>
                  r.coordinates?.lat && r.coordinates?.lng ? (
                    <div className="flex flex-col">
                      <div className="flex items-center gap-1 font-medium text-foreground text-[11px]">
                        <MapPinIcon className="size-3 text-success shrink-0" />
                        <span className="truncate">{r.punchLocation || r.site ? cleanLocationName(r.punchLocation || r.site) : 'No saved site'}</span>
                      </div>
                      <span className="font-mono text-[10px] text-muted-foreground mt-0.5">
                        {r.coordinates.lat.toFixed(4)}° N, {r.coordinates.lng.toFixed(4)}° E
                      </span>
                    </div>
                  ) : (
                    <div className="flex items-center gap-1 text-[11px] text-muted-foreground">
                      <MapPinIcon className="size-3 shrink-0" />
                      <span>{r.site ? cleanLocationName(r.site) : '—'}</span>
                    </div>
                  ),
              },
              {
                key: 'hours',
                header: 'Hours',
                render: (r) => (
                  <span className="font-mono text-[11px] text-foreground font-medium">
                    {calculateWorkingHours(r.checkInTime, r.checkOutTime)}
                  </span>
                ),
              },
              {
                key: 'actions',
                header: 'Actions',
                align: 'right',
                render: (r) => (
                  <div className="flex items-center justify-end gap-1">
                    <button
                      type="button"
                      onClick={() => setViewTargetRecord(r)}
                      className="p-2 text-muted-foreground hover:text-primary hover:bg-primary/10 rounded-lg transition-colors cursor-pointer"
                      aria-label="View"
                      title="View"
                    >
                      <EyeIcon className="size-4" />
                    </button>
                    {isAdminOrManager && (
                      <button
                        type="button"
                        onClick={() => {
                          setCorrectionTarget(r);
                          setCorrectionData({
                            status: r.status,
                            checkInTime: r.checkInTime || '09:00 AM',
                            checkOutTime: r.checkOutTime || '06:00 PM',
                            reason: r.correctionReason || '',
                          });
                        }}
                        className="p-2 text-muted-foreground hover:text-warning hover:bg-warning/10 rounded-lg transition-colors cursor-pointer"
                        aria-label="Edit"
                        title="Edit"
                      >
                        <EditIcon className="size-4" />
                      </button>
                    )}
                    {isAdminOrManager && (
                      <button
                        type="button"
                        onClick={() => setRecordPendingDelete(r)}
                        className="p-2 text-muted-foreground hover:text-destructive hover:bg-destructive/10 rounded-lg transition-colors cursor-pointer"
                        aria-label="Delete"
                        title="Delete"
                      >
                        <TrashIcon className="size-4" />
                      </button>
                    )}
                  </div>
                ),
              },
            ]}
            data={paginatedRecords}
            keyField="id"
            emptyTitle="No attendance records found"
            emptyDescription="No attendance records match the current filters."
            pagination={{
              currentPage,
              totalPages,
              totalItems: filteredRecords.length,
              pageSize,
              onPageChange: setCurrentPage,
              onPageSizeChange: (size) => {
                setPageSize(size);
                setCurrentPage(1);
              },
            }}
          />
        </div>
      )}

      {/* TAB 2: Attendance requests */}
      {activeTab === 'requests' && (
        <div className="space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 className="text-xl sm:text-2xl font-bold text-foreground tracking-tight">
                Attendance request
              </h2>
            </div>
            <Button
              variant="primary"
              size="sm"
              leadingIcon="plus"
              onClick={openRequestModal}
            >
              Request
            </Button>
          </div>

          <DataToolbar
            variant="clean"
            layout="inline"
            searchValue={requestSearch}
            onSearchChange={setRequestSearch}
            searchPlaceholder="Search by staff name or reason..."
            filters={
              <>
                <div className="flex items-center gap-2">
                  <label className="flex h-9 shrink-0 items-center gap-2 rounded-lg border border-border bg-card px-3 text-[11px] font-medium text-muted-foreground">
                    From
                    <DateInput bare
                     
                      value={requestFromDate}
                      onChange={(e) => setRequestFromDate(e.target.value)}
                      className="w-auto min-w-[9.5rem]"
                      title="From Date"
                    />
                  </label>
                  <label className="flex h-9 shrink-0 items-center gap-2 rounded-lg border border-border bg-card px-3 text-[11px] font-medium text-muted-foreground">
                    To
                    <DateInput bare
                     
                      value={requestToDate}
                      onChange={(e) => setRequestToDate(e.target.value)}
                      className="w-auto min-w-[9.5rem]"
                      title="To Date"
                    />
                  </label>
                </div>

                <Select
                  value={requestTypeFilter}
                  onChange={(e) => setRequestTypeFilter(e.target.value)}
                  placeholder=""
                  className="h-9 w-40 text-xs"
                  options={[
                    { value: 'ALL', label: 'All Types' },
                    { value: 'Punch Regularization', label: 'Punch Regularization' },
                    { value: 'Missed Punch', label: 'Missed Punch' },
                    { value: 'Field Duty', label: 'Field Duty' },
                    { value: 'On-Duty (Site Visit)', label: 'On-Duty (Site Visit)' },
                    { value: 'Work From Home', label: 'Work From Home' },
                    { value: 'Other', label: 'Other' },
                  ]}
                />

                <Select
                  value={requestStatusFilter}
                  onChange={(e) => setRequestStatusFilter(e.target.value)}
                  placeholder=""
                  className="h-9 w-32 text-xs"
                  options={[
                    { value: 'ALL', label: 'All Status' },
                    { value: 'pending', label: 'Pending' },
                    { value: 'approved', label: 'Approved' },
                    { value: 'rejected', label: 'Rejected' },
                  ]}
                />

                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setRequestSortOrder((prev) => (prev === 'desc' ? 'asc' : 'desc'))}
                  className="h-9 text-xs"
                  title={
                    requestSortOrder === 'desc'
                      ? 'Showing newest first. Click to sort oldest first.'
                      : 'Showing oldest first. Click to sort newest first.'
                  }
                >
                  {requestSortOrder === 'desc' ? (
                    <ArrowDownIcon className="size-3.5 text-primary" />
                  ) : (
                    <ArrowUpIcon className="size-3.5 text-primary" />
                  )}
                  {requestSortOrder === 'desc' ? 'Newest' : 'Oldest'}
                </Button>

                {(requestSearch || requestStatusFilter !== 'ALL' || requestTypeFilter !== 'ALL' || requestFromDate || requestToDate) && (
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => {
                      setRequestSearch('');
                      setRequestStatusFilter('ALL');
                      setRequestTypeFilter('ALL');
                      setRequestFromDate('');
                      setRequestToDate('');
                    }}
                    className="h-9 text-xs text-muted-foreground hover:text-foreground"
                  >
                    Reset
                  </Button>
                )}
              </>
            }
          />

          <Table
            variant="clean"
            columns={[
              {
                key: 'employeeName',
                header: 'Person Name',
                render: (req) => {
                  const personName = req.employeeName || req.userName || 'Staff Member';
                  return (
                    <div className="flex items-center gap-3 whitespace-nowrap">
                      <Avatar name={personName} size="sm" />
                      <div>
                        <div className="font-semibold text-foreground text-xs sm:text-sm">
                          {personName}
                        </div>
                        {req.role && (
                          <div className="text-[11px] text-muted-foreground">{req.role}</div>
                        )}
                      </div>
                    </div>
                  );
                },
              },
              {
                key: 'reason',
                header: 'Reason',
                render: (req) => (
                  <div className="max-w-md">
                    <p className="text-foreground text-xs leading-relaxed line-clamp-2" title={req.reason}>
                      {req.reason}
                    </p>
                    {req.placeName && (
                      <p className="mt-0.5 flex items-center gap-1 text-[11px] font-medium text-primary">
                        <MapPinIcon className="size-3 shrink-0" />
                        {req.placeName}
                      </p>
                    )}
                  </div>
                ),
              },
              {
                key: 'status',
                header: 'Status',
                align: 'center',
                render: (req) => {
                  const status = (req.status || '').toLowerCase();
                  if (status === 'pending' && req.canDecide === false) {
                    // your own request: someone else decides it
                    return <Badge variant="warning"><ClockIcon className="size-3.5" /> Pending</Badge>;
                  }
                  if (status === 'pending') {
                    return (
                      <div className="inline-flex items-center justify-center gap-2 whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => setApprovingRequest(req)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold rounded-lg bg-success/10 text-success border border-success/30 hover:bg-success/20 transition-colors cursor-pointer"
                          title="Approve Request"
                        >
                          <CheckIcon className="size-3.5" />
                          Approve
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDecideRequest(req.id, 'reject')}
                          className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold rounded-lg bg-destructive/10 text-destructive border border-destructive/30 hover:bg-destructive/20 transition-colors cursor-pointer"
                          title="Reject Request"
                        >
                          <XIcon className="size-3.5" />
                          Reject
                        </button>
                      </div>
                    );
                  }
                  if (status === 'approved') {
                    return (
                      <Badge variant="success">
                        <CheckIcon className="size-3.5" /> Approved
                      </Badge>
                    );
                  }
                  if (status === 'rejected') {
                    return (
                      <Badge variant="danger">
                        <XIcon className="size-3.5" /> Rejected
                      </Badge>
                    );
                  }
                  return <Badge variant="neutral">{req.status || 'Unknown'}</Badge>;
                },
              },
              {
                key: 'actions',
                header: 'Action',
                align: 'right',
                render: (req) => (
                  <div className="flex items-center justify-end gap-1.5 whitespace-nowrap">
                    <button
                      type="button"
                      onClick={() => setSelectedViewRequest(req)}
                      className="p-1.5 rounded-lg text-muted-foreground hover:text-primary hover:bg-primary/10 transition-colors cursor-pointer"
                      title="View details"
                    >
                      <EyeIcon className="size-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeleteRequest(req.id)}
                      className="p-1.5 rounded-lg text-muted-foreground hover:text-destructive hover:bg-destructive/10 transition-colors cursor-pointer"
                      title="Delete request"
                    >
                      <TrashIcon className="size-4" />
                    </button>
                  </div>
                ),
              },
            ]}
            data={paginatedRequests}
            keyField="id"
            emptyTitle="No attendance requests found"
            emptyDescription={
              requestSearch || requestStatusFilter !== 'ALL' || requestTypeFilter !== 'ALL' || requestFromDate || requestToDate
                ? 'No requests match your current filters. Try resetting the filters.'
                : 'No attendance requests submitted yet.'
            }
            pagination={
              sortedRequests.length > 0
                ? {
                    currentPage: requestCurrentPage,
                    totalPages: requestTotalPages,
                    totalItems: sortedRequests.length,
                    pageSize: requestPageSize,
                    onPageChange: setRequestCurrentPage,
                    onPageSizeChange: (size) => {
                      setRequestPageSize(size);
                      setRequestCurrentPage(1);
                    },
                  }
                : undefined
            }
          />
        </div>
      )}

      {/* MODAL 1: Office Location Settings */}
      <Modal
        isOpen={isOfficeSettingsOpen}
        onClose={() => setIsOfficeSettingsOpen(false)}
        badge={
          <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-md text-[11px] font-semibold border border-success/30 bg-success/10 text-success">
            <ShieldIcon className="size-3 text-success" />
            <span>Office Geofence ({officeForm.radiusMeters || 0}m)</span>
          </span>
        }
        title="Office Settings"
        size="lg"
        bodyClassName="p-6"
      >
        <form onSubmit={handleSaveOfficeSettings} className="space-y-4 text-xs">
          {/* Office Name / Project Site Dropdown */}
          <div className="space-y-1.5">
            <label className="block text-[11px] font-bold text-muted-foreground uppercase tracking-wider">
              Office / Project Site Name
            </label>
            <SelectField
              value={officeForm.name}
              onChange={(e) => handlePickOfficeOrSite(e.target.value)}
              className="w-full"
            >
              <option value="Main Office (BeForth Nashik)">Main Office (BeForth Nashik)</option>
              <option value="Head Office">Head Office</option>
              <option value="Head Office (Nashik HQ)">Head Office (Nashik HQ)</option>
              {projectsList.map((project) => (
                <option key={project.id} value={project.name}>
                  {project.name} {project.siteAddress ? `(${project.siteAddress})` : ''}
                  {siteForProject(project) ? ' • location saved' : ''}
                </option>
              ))}
              {officeForm.name &&
                officeForm.name !== 'Main Office (BeForth Nashik)' &&
                officeForm.name !== 'Head Office' &&
                officeForm.name !== 'Head Office (Nashik HQ)' &&
                !projectsList.some((p) => p.name === officeForm.name) && (
                  <option value={officeForm.name}>{officeForm.name}</option>
                )}
            </SelectField>
          </div>

          {/* Latitude & Longitude */}
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <label className="block text-[11px] font-bold text-muted-foreground uppercase tracking-wider">
                Latitude
              </label>
              <NumberInput
               
                step="any"
                value={officeForm.lat}
                onChange={(e) => setOfficeForm({ ...officeForm, lat: e.target.value })}
                className="w-full"
              />
            </div>
            <div className="space-y-1.5">
              <label className="block text-[11px] font-bold text-muted-foreground uppercase tracking-wider">
                Longitude
              </label>
              <NumberInput
               
                step="any"
                value={officeForm.lng}
                onChange={(e) => setOfficeForm({ ...officeForm, lng: e.target.value })}
                className="w-full"
              />
            </div>
          </div>

          {/* Geo-Fence Radius Slider & Input */}
          <div className="space-y-2 pt-2 border-t border-border">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <label className="block text-[11px] font-bold text-muted-foreground uppercase tracking-wider">
                  Geo-Fence Radius
                </label>
                <p className="text-[11px] text-muted-foreground mt-0.5">
                  Type an exact value in the box for a tight fence (e.g. 1m or 2m), or drag to adjust.
                </p>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <NumberInput
                 
                  min="0"
                  max="5000"
                  value={officeForm.radiusMeters}
                  onChange={(e) => {
                    const val = e.target.value;
                    setOfficeForm({
                      ...officeForm,
                      radiusMeters: val === '' ? '' : parseInt(val, 10) || 0,
                    });
                  }}
                  className="w-24"
                  placeholder="0"
                />
                <span className="text-xs text-muted-foreground font-medium">m</span>
              </div>
            </div>

            <Slider
              aria-label="Fence radius in metres"
              min={0}
              max={5000}
              step={25}
              value={officeForm.radiusMeters === '' ? 0 : officeForm.radiusMeters}
              onValueChange={(radiusMeters) => setOfficeForm({ ...officeForm, radiusMeters })}
              format={(v) => `${v} m`}
            />
            <div className="flex justify-between text-[10px] text-muted-foreground font-mono">
              <span>0m</span>
              <span>5000m</span>
            </div>
          </div>

          {/* Shift Timing & Attendance Policies */}
          <div className="pt-3 border-t border-border space-y-3">
            <label className="block text-[11px] font-bold text-muted-foreground uppercase tracking-wider">
              Shift Timing & Attendance Policies
            </label>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {/* Office Timing */}
              <div className="space-y-1.5 p-3 rounded-lg border border-border bg-card">
                <label className="block text-[11px] font-bold text-foreground">
                  Office Timing
                </label>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <span className="text-[10px] text-muted-foreground font-medium block mb-1">Start Time</span>
                    <TimeInput
                     
                      value={officeForm.officeStartTime}
                      onChange={(e) => setOfficeForm({ ...officeForm, officeStartTime: e.target.value })}
                      className="w-full font-mono h-8 text-xs"
                    />
                  </div>
                  <div>
                    <span className="text-[10px] text-muted-foreground font-medium block mb-1">End Time</span>
                    <TimeInput
                     
                      value={officeForm.officeEndTime}
                      onChange={(e) => setOfficeForm({ ...officeForm, officeEndTime: e.target.value })}
                      className="w-full font-mono h-8 text-xs"
                    />
                  </div>
                </div>
              </div>

              {/* Lunch Time */}
              <div className="space-y-1.5 p-3 rounded-lg border border-border bg-card">
                <label className="block text-[11px] font-bold text-foreground">
                  Lunch Time
                </label>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <span className="text-[10px] text-muted-foreground font-medium block mb-1">Lunch Start</span>
                    <TimeInput
                     
                      value={officeForm.lunchStartTime}
                      onChange={(e) => setOfficeForm({ ...officeForm, lunchStartTime: e.target.value })}
                      className="w-full font-mono h-8 text-xs"
                    />
                  </div>
                  <div>
                    <span className="text-[10px] text-muted-foreground font-medium block mb-1">Lunch End</span>
                    <TimeInput
                     
                      value={officeForm.lunchEndTime}
                      onChange={(e) => setOfficeForm({ ...officeForm, lunchEndTime: e.target.value })}
                      className="w-full font-mono h-8 text-xs"
                    />
                  </div>
                </div>
              </div>

              {/* Grace Period */}
              <div className="space-y-1.5 p-3 rounded-lg border border-border bg-card">
                <div className="flex items-center justify-between">
                  <label className="block text-[11px] font-bold text-foreground">
                    Grace Period
                  </label>
                  <span className="text-[10px] text-muted-foreground">Late punch buffer</span>
                </div>
                <div className="flex items-center gap-2 pt-1">
                  <StepperInput
                   
                    min="0"
                    max="120"
                    value={officeForm.gracePeriodMinutes}
                    onChange={(e) =>
                      setOfficeForm({
                        ...officeForm,
                        gracePeriodMinutes: e.target.value === '' ? '' : parseInt(e.target.value, 10) || 0,
                      })
                    }
                   
                  />
                  <span className="text-xs text-muted-foreground font-medium">minutes</span>
                </div>
              </div>

              {/* Half Day (First half, Second half) */}
              <div className="space-y-1.5 p-3 rounded-lg border border-border bg-card">
                <label className="block text-[11px] font-bold text-foreground">
                  Half Day
                </label>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <span className="text-[10px] text-muted-foreground font-medium block mb-1">Start</span>
                    <TimeInput
                     
                      value={officeForm.halfDayStart || officeForm.firstHalfEnd || '10:30'}
                      onChange={(e) => setOfficeForm({ ...officeForm, halfDayStart: e.target.value, firstHalfEnd: e.target.value })}
                      className="w-full font-mono h-8 text-xs"
                      data-tooltip="Half day start time"
                    />
                  </div>
                  <div>
                    <span className="text-[10px] text-muted-foreground font-medium block mb-1">End</span>
                    <TimeInput
                     
                      value={officeForm.halfDayEnd || officeForm.secondHalfStart || '14:00'}
                      onChange={(e) => setOfficeForm({ ...officeForm, halfDayEnd: e.target.value, secondHalfStart: e.target.value })}
                      className="w-full font-mono h-8 text-xs"
                      data-tooltip="Half day end time"
                    />
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Footer Buttons with moved "Use Current Location" button placed near flex items-center justify-end gap-2 pt-4 border-t border-border at right side */}
          <div className="sticky bottom-0 -mx-6 -mb-6 px-6 py-3 bg-card border-t border-border z-20 flex items-center justify-end gap-2 shadow-xs">
            <div className="flex items-center justify-end gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={handleUseCurrentLocationForOffice}
                disabled={fillingLocation}
                className="gap-1.5 text-xs font-semibold text-primary border-primary/30 hover:bg-primary/10"
                data-tooltip="Fill in Latitude and Longitude from this device's location"
              >
                <NavigationIcon className={cn('size-3.5 text-primary', fillingLocation && 'animate-pulse')} />
                <span>{fillingLocation ? 'Finding location…' : 'Use Current Location'}</span>
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setIsOfficeSettingsOpen(false)}
              >
                Cancel
              </Button>
              <Button
                type="submit"
                variant="primary"
                size="sm"
                className="gap-1.5"
              >
                <CheckIcon className="size-3.5" />
                <span>Save Settings</span>
              </Button>
            </div>
          </div>
        </form>
      </Modal>

      {/* Approving a request: Mark for Staff, filled in from what the person asked */}
      <ApproveAttendanceModal request={approvingRequest} onClose={() => setApprovingRequest(null)} onApproved={handleRequestApproved} />

      {/* MODAL 2: Mark attendance for staff */}
      <Modal
        isOpen={isMarkStaffModalOpen}
        onClose={() => setIsMarkStaffModalOpen(false)}
        title="Mark attendance for staff"
        subtitle="Record a manual punch on behalf of a team member"
        size="lg"
        footer={
          <>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => setIsMarkStaffModalOpen(false)}
            >
              Cancel
            </Button>
            <Button
              type="submit"
              form="mark-staff-form"
              variant="primary"
              size="sm"
              leadingIcon="check"
            >
              {staffMarkForm.punchType === 'out' ? 'Punch Out' : 'Punch In'}
            </Button>
          </>
        }
      >
        <form id="mark-staff-form" onSubmit={handleMarkForStaffSubmit} className="space-y-5">
          <FormDraft formKey="mark-staff" data={staffMarkForm} onRestore={(saved) => setStaffMarkForm((prev) => ({ ...prev, ...saved }))} />
          {staffMarkSubmitError && (
            <Alert
              type="danger"
              title="Could not mark attendance"
              onDismiss={() => setStaffMarkSubmitError(null)}
            >
              <p>{staffMarkSubmitError}</p>
              {Object.values(staffMarkErrors).filter(Boolean).length > 0 && (
                <ul className="mt-1 list-disc list-inside space-y-0.5">
                  {Object.entries(staffMarkErrors)
                    .filter(([, msg]) => Boolean(msg))
                    .map(([key, msg]) => (
                      <li key={key}>{msg}</li>
                    ))}
                </ul>
              )}
            </Alert>
          )}

          <Tabs
            tabs={[
              { id: 'in', label: 'Punch In', icon: LogInIcon },
              { id: 'out', label: 'Punch Out', icon: LogOutIcon },
            ]}
            activeTab={staffMarkForm.punchType}
            onChange={(punchType) =>
              setStaffMarkForm((prev) => ({ ...prev, punchType }))
            }
          />

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="sm:col-span-2 space-y-1.5">
              <label className="block text-[11px] font-semibold text-muted-foreground uppercase tracking-wider">
                Staff member
              </label>
              <Select
                value={staffMarkForm.userId}
                onChange={(e) => {
                  setStaffMarkForm({ ...staffMarkForm, userId: e.target.value });
                  if (staffMarkErrors.userId) setStaffMarkErrors((p) => ({ ...p, userId: null }));
                  if (staffMarkSubmitError) setStaffMarkSubmitError(null);
                }}
                error={staffMarkErrors.userId}
                placeholder="Select staff..."
                options={staffOptions.map((staff) => ({
                  value: staff.id,
                  label: staff.isAdmin ? `${staff.name} (Admin)` : staff.name,
                }))}
              />
            </div>

            <div className="space-y-1.5">
              <label className="block text-[11px] font-semibold text-muted-foreground uppercase tracking-wider">
                Attendance date
              </label>
              <Input
                type="date"
                value={staffMarkForm.date}
                onChange={(e) => setStaffMarkForm({ ...staffMarkForm, date: e.target.value })}
              />
            </div>

            <TimePicker
              label={staffMarkForm.punchType === 'out' ? 'Check-out time' : 'Check-in time'}
              value={staffMarkForm.punchTime}
              onChange={(val) => {
                setStaffMarkForm((prev) => ({ ...prev, punchTime: val }));
                if (staffMarkErrors?.punchTime) setStaffMarkErrors((p) => ({ ...p, punchTime: null }));
                if (staffMarkSubmitError) setStaffMarkSubmitError(null);
              }}
              error={staffMarkErrors?.punchTime}
              required
            />

            {staffPlaces.length > 0 && (
              <div className="sm:col-span-2 space-y-1.5">
                <label className="block text-[11px] font-semibold text-muted-foreground uppercase tracking-wider">
                  Location
                </label>
                <Select
                  value={staffMarkForm.place}
                  onChange={(e) => {
                    setStaffMarkForm((prev) => ({ ...prev, place: e.target.value }));
                    if (staffMarkErrors.place) setStaffMarkErrors((p) => ({ ...p, place: null }));
                  }}
                  error={staffMarkErrors.place}
                  placeholder="Choose the office or a project..."
                  options={staffPlaces.map((pl) => ({
                    value: pl.id,
                    label: pl.type === 'office' ? `${pl.name} (office)` : pl.name,
                  }))}
                />
                {staffMarkRequest?.placeName ? (
                  <p className="text-[11px] text-muted-foreground">
                    Their request for this day says: <span className="font-semibold text-foreground">{staffMarkRequest.placeName}</span>
                    {staffMarkRequest.reason ? ` — “${staffMarkRequest.reason}”` : ''}
                  </p>
                ) : (
                  <p className="text-[11px] text-muted-foreground">Only this person's office and projects are listed.</p>
                )}
              </div>
            )}
          </div>

          <div className="flex items-start gap-2.5 rounded-lg border border-border bg-muted/40 px-3.5 py-3">
            <ShieldIcon className="size-4 text-warning shrink-0 mt-0.5" />
            <p className="text-xs text-muted-foreground leading-relaxed">
              Location verification is bypassed for manual punches. The entry will be saved against the selected staff member.
            </p>
          </div>
        </form>
      </Modal>

      {/* MODAL 3: Add Leave Type (Screenshot 2) */}
      <Modal
        isOpen={isAddLeaveTypeOpen}
        onClose={() => setIsAddLeaveTypeOpen(false)}
        title="Add Leave Type"
      >
        <form onSubmit={handleAddLeaveType} className="space-y-4 text-xs">
          <FormDraft formKey="new-leave-type" data={leaveTypeForm} onRestore={(saved) => setLeaveTypeForm((prev) => ({ ...prev, ...saved }))} />
          <div className="space-y-1">
            <label className="block text-[11px] font-bold text-muted-foreground uppercase">Leave Type Title</label>
            <Input
              type="text"
              required
              value={leaveTypeForm.name}
              onChange={(e) => setLeaveTypeForm({ ...leaveTypeForm, name: e.target.value })}
              placeholder="e.g. Casual Leave, Maternity Leave"
              className="w-full"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1">
              <label className="block text-[11px] font-bold text-muted-foreground uppercase">Days / Year</label>
              <StepperInput
               
                min="1"
                max="365"
                value={leaveTypeForm.daysPerYear}
                onChange={(e) => {
                  const val = e.target.value;
                  setLeaveTypeForm({ ...leaveTypeForm, daysPerYear: val === '' ? '' : parseInt(val, 10) || 0 });
                }}
               
              />
            </div>
            <div className="space-y-1">
              <label className="block text-[11px] font-bold text-muted-foreground uppercase">Carry Forward</label>
              <SelectField
                value={leaveTypeForm.carryForward}
                onChange={(e) => setLeaveTypeForm({ ...leaveTypeForm, carryForward: e.target.value })}
                className="w-full"
              >
                <option value="No">No</option>
                <option value="Yes">Yes</option>
              </SelectField>
            </div>
          </div>

          <div className="space-y-1">
            <label className="block text-[11px] font-bold text-muted-foreground uppercase">Description</label>
            <Input
              type="text"
              value={leaveTypeForm.description}
              onChange={(e) => setLeaveTypeForm({ ...leaveTypeForm, description: e.target.value })}
              placeholder="Optional notes"
              className="w-full"
            />
          </div>

          <div className="flex items-center justify-end gap-2 pt-3 border-t border-border">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setIsAddLeaveTypeOpen(false)}
            >
              Cancel
            </Button>
            <Button
              type="submit"
              variant="primary"
              size="sm"
            >
              Create Leave Type
            </Button>
          </div>
        </form>
      </Modal>

      {/* MODAL 5: Manager Correction Modal */}
      {correctionTarget && (
        <Modal
          isOpen={!!correctionTarget}
          onClose={() => setCorrectionTarget(null)}
          title={`Correct Attendance Entry • ${correctionTarget.userName}`}
        >
          <div className="space-y-4 text-xs">
            <FormDraft formKey={`correct-${correctionTarget.id}`} data={correctionData} onRestore={(saved) => setCorrectionData((prev) => ({ ...prev, ...saved }))} />
            <div className="space-y-1">
              <label className="block text-[11px] font-bold text-muted-foreground uppercase">Status</label>
              <SelectField
                value={correctionData.status}
                onChange={(e) => setCorrectionData({ ...correctionData, status: e.target.value })}
                className="w-full"
              >
                <option value="present">Present</option>
                <option value="absent">Absent</option>
                <option value="half-day">Half Day</option>
              </SelectField>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <label className="block text-[11px] font-bold text-muted-foreground uppercase">Check-In Time</label>
                <Input
                  type="text"
                  value={correctionData.checkInTime}
                  onChange={(e) => setCorrectionData({ ...correctionData, checkInTime: e.target.value })}
                  className="w-full font-mono"
                />
              </div>
              <div className="space-y-1">
                <label className="block text-[11px] font-bold text-muted-foreground uppercase">Check-Out Time</label>
                <Input
                  type="text"
                  value={correctionData.checkOutTime}
                  onChange={(e) => setCorrectionData({ ...correctionData, checkOutTime: e.target.value })}
                  className="w-full font-mono"
                />
              </div>
            </div>

            <div className="space-y-1">
              <label className="block text-[11px] font-bold text-muted-foreground uppercase">Correction Reason</label>
              <Input
                type="text"
                required
                value={correctionData.reason}
                onChange={(e) => setCorrectionData({ ...correctionData, reason: e.target.value })}
                placeholder="Manager note or regularization reason"
                className="w-full"
              />
            </div>

            <div className="flex items-center justify-end gap-2 pt-3 border-t border-border">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setCorrectionTarget(null)}
              >
                Cancel
              </Button>
              <Button
                type="submit"
                variant="primary"
                size="sm"
                onClick={handleSaveCorrection}
              >
                Save Correction
              </Button>
            </div>
          </div>
        </Modal>
      )}

      {/* MODAL 6: View Attendance Record Modal */}
      {viewTargetRecord && (
        <Drawer size="half"
          isOpen={!!viewTargetRecord}
          onClose={() => setViewTargetRecord(null)}
          title="Staff Attendance Punch Record"
          subtitle={`${viewTargetRecord.userName} • ${viewTargetRecord.role}`}
          footer={
            <Button variant="outline" size="sm" onClick={() => setViewTargetRecord(null)}>
              Close
            </Button>
          }
        >
          <div className="space-y-4 text-xs">
            <div className="p-3.5 bg-muted/50 rounded-xl border border-border grid grid-cols-2 gap-3">
              <div>
                <span className="text-[10px] uppercase font-bold text-muted-foreground">Date</span>
                <p className="font-semibold text-foreground mt-0.5">{viewTargetRecord.date}</p>
              </div>
              <div>
                <span className="text-[10px] uppercase font-bold text-muted-foreground">Total Working Hours</span>
                <p className="font-bold text-foreground mt-0.5">
                  {calculateWorkingHours(viewTargetRecord.checkInTime, viewTargetRecord.checkOutTime)}
                </p>
              </div>
              <div>
                <span className="text-[10px] uppercase font-bold text-muted-foreground">Check-In Time</span>
                <p className="font-mono font-medium text-foreground mt-0.5">{formatIndianTime(viewTargetRecord.checkInTime)}</p>
              </div>
              <div>
                <span className="text-[10px] uppercase font-bold text-muted-foreground">Check-Out Time</span>
                <p className="font-mono font-medium text-foreground mt-0.5">{formatIndianTime(viewTargetRecord.checkOutTime)}</p>
              </div>
            </div>

            <div className="p-3.5 bg-muted/50 rounded-xl border border-border space-y-2">
              <span className="text-[10px] uppercase font-bold text-muted-foreground">Punch Location</span>
              <div className="flex items-center gap-1.5 font-medium text-foreground">
                <MapPinIcon className="size-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                <span>{cleanLocationName(viewTargetRecord.punchLocation || viewTargetRecord.site || '') || '—'}</span>
              </div>
              {viewTargetRecord.coordinates && (
                <p className="font-mono text-[11px] text-muted-foreground">
                  GPS: {viewTargetRecord.coordinates.lat?.toFixed(6)}° N, {viewTargetRecord.coordinates.lng?.toFixed(6)}° E (Accuracy: {viewTargetRecord.coordinates.accuracy || 10}m)
                </p>
              )}
            </div>

            {viewTargetRecord.correctionReason && (
              <div className="p-3 bg-amber-500/10 rounded-xl border border-amber-500/20">
                <span className="text-[10px] uppercase font-bold text-amber-700 dark:text-amber-400">Adjustment Note</span>
                <p className="text-amber-800 dark:text-amber-300 mt-0.5">{viewTargetRecord.correctionReason}</p>
              </div>
            )}
          </div>
        </Drawer>
      )}

      {/* Regularization Request Modal */}
      {isRequestModalOpen && (
        <Modal
          isOpen={isRequestModalOpen}
          onClose={() => {
            setIsRequestModalOpen(false);
            setRequestFormErrors({});
          }}
          title="Attendance Request"
          subtitle="Submit missed punches or adjustments with actual arrival and departure times"
          size="md"
        >
          <form onSubmit={handleSubmitRequest} className="space-y-4 text-xs">
            <FormDraft formKey="attendance-request-staff" data={requestForm} onRestore={(saved) => setRequestForm((prev) => ({ ...prev, ...saved }))} />
            {/* Red Alert / Error Box */}
            {requestSubmitError && (
              <div
                role="alert"
                className="p-3.5 rounded-xl bg-destructive/10 border border-destructive/30 text-destructive text-xs flex items-start gap-2.5 animate-in fade-in duration-200"
              >
                <AlertCircleIcon className="size-4 shrink-0 mt-0.5 text-destructive" />
                <div className="flex-1 min-w-0">
                  <p className="font-semibold text-destructive">{requestSubmitError}</p>
                  {Object.values(requestFormErrors).filter(Boolean).length > 0 && (
                    <ul className="mt-1 list-disc list-inside space-y-0.5 text-[11px] opacity-90 text-destructive">
                      {Object.entries(requestFormErrors)
                        .filter(([, msg]) => Boolean(msg))
                        .map(([key, msg]) => (
                          <li key={key}>{msg}</li>
                        ))}
                    </ul>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => setRequestSubmitError(null)}
                  className="shrink-0 text-destructive/70 hover:text-destructive p-0.5 transition-colors cursor-pointer"
                  aria-label="Dismiss error"
                >
                  <XIcon className="size-3.5" />
                </button>
              </div>
            )}

            {/* Staff Member Selector */}
            <div className="space-y-1.5">
              <label className="block text-[11px] font-bold text-muted-foreground uppercase tracking-wider">
                Staff Member <span className="text-destructive">*</span>
              </label>
              {canCorrectAttendance ? (
                <SelectField
                  value={requestForm.userId}
                  onChange={(e) => {
                    setRequestForm({ ...requestForm, userId: e.target.value });
                    if (requestFormErrors.userId) {
                      setRequestFormErrors((prev) => ({ ...prev, userId: null }));
                    }
                    if (requestSubmitError) setRequestSubmitError(null);
                  }}
                  className={cn(
                    'w-full px-3 py-2 border rounded-lg bg-card text-foreground font-medium text-xs transition-colors cursor-pointer',
                    requestFormErrors.userId
                      ? 'border-destructive ring-1 ring-destructive/40 bg-destructive/5'
                      : 'border-border focus:ring-1 focus:ring-primary'
                  )}
                >
                  {staffOptions.map((staff) => (
                    <option key={staff.id} value={staff.id}>
                      {staff.isAdmin ? `${staff.name} (Admin)` : staff.name}
                    </option>
                  ))}
                </SelectField>
              ) : (
                <Input
                  type="text"
                  disabled
                  value={currentUser?.name || 'Staff Member'}
                  className="w-full"
                />
              )}
              {requestFormErrors.userId && (
                <p className="text-[11px] font-medium text-destructive">{requestFormErrors.userId}</p>
              )}
            </div>

            {/* Request Type */}
            <div className="space-y-1.5">
              <label className="block text-[11px] font-bold text-muted-foreground uppercase tracking-wider">
                Request Type <span className="text-destructive">*</span>
              </label>
              <SelectField
                value={requestForm.type}
                onChange={(e) => {
                  setRequestForm({ ...requestForm, type: e.target.value });
                  setRequestFormErrors({});
                  if (requestSubmitError) setRequestSubmitError(null);
                }}
                className={cn(
                  'w-full px-3 py-2 border rounded-lg bg-card text-foreground font-medium text-xs transition-colors cursor-pointer',
                  requestFormErrors.type
                    ? 'border-destructive ring-1 ring-destructive/40 bg-destructive/5'
                    : 'border-border focus:ring-1 focus:ring-primary'
                )}
              >
                <option value="Punch Regularization">Punch Regularization</option>
                <option value="Missed Punch">Missed Punch</option>
                <option value="Field Duty">Field Duty</option>
                <option value="On-Duty (Site Visit)">On-Duty (Site Visit)</option>
                <option value="Work From Home">Work From Home</option>
                <option value="Other">Other</option>
              </SelectField>
              {requestFormErrors.type && (
                <p className="text-[11px] font-medium text-destructive">{requestFormErrors.type}</p>
              )}
            </div>

            {/* Date with quick presets */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <label className="block text-[11px] font-bold text-muted-foreground uppercase tracking-wider">
                  Attendance Date <span className="text-destructive">*</span>
                </label>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      const today = new Date().toISOString().split('T')[0];
                      setRequestForm((prev) => ({ ...prev, date: today }));
                      if (requestFormErrors.date) setRequestFormErrors((p) => ({ ...p, date: null }));
                      if (requestSubmitError) setRequestSubmitError(null);
                    }}
                    className="px-2 py-0.5 text-[10px] font-semibold rounded bg-primary/10 text-primary hover:bg-primary/20 border border-primary/20 transition-colors cursor-pointer"
                  >
                    Today
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const y = new Date(Date.now() - 86400000).toISOString().split('T')[0];
                      setRequestForm((prev) => ({ ...prev, date: y }));
                      if (requestFormErrors.date) setRequestFormErrors((p) => ({ ...p, date: null }));
                      if (requestSubmitError) setRequestSubmitError(null);
                    }}
                    className="px-2 py-0.5 text-[10px] font-semibold rounded bg-muted hover:bg-muted/80 text-foreground border border-border transition-colors cursor-pointer"
                  >
                    Yesterday
                  </button>
                </div>
              </div>
              <DateInput
               
                required
                value={requestForm.date}
                onChange={(e) => {
                  setRequestForm({ ...requestForm, date: e.target.value });
                  if (requestFormErrors.date) {
                    setRequestFormErrors((prev) => ({ ...prev, date: null }));
                  }
                  if (requestSubmitError) setRequestSubmitError(null);
                }}
                className={cn(
                  'w-full px-3 py-2 border rounded-lg bg-card text-foreground text-xs transition-colors cursor-pointer',
                  requestFormErrors.date
                    ? 'border-destructive ring-1 ring-destructive/40 bg-destructive/5'
                    : 'border-border focus:ring-1 focus:ring-primary'
                )}
              />
              {requestFormErrors.date && (
                <p className="text-[11px] font-medium text-destructive">{requestFormErrors.date}</p>
              )}
            </div>

            {/* Check-in & Check-out time fields */}
            {(requestForm.type === 'Punch Regularization' || requestForm.type === 'Missed Punch' || requestForm.type === 'Field Duty' || requestForm.type === 'On-Duty (Site Visit)') && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <TimePicker
                  label="Check-in Time"
                  value={requestForm.requestedCheckIn}
                  onChange={(val) => {
                    const formatted = formatTo12HourTime(val) || val;
                    setRequestForm((prev) => ({ ...prev, requestedCheckIn: formatted }));
                    if (requestFormErrors.requestedCheckIn) {
                      setRequestFormErrors((p) => ({ ...p, requestedCheckIn: null }));
                    }
                    if (requestSubmitError) setRequestSubmitError(null);
                  }}
                  error={requestFormErrors.requestedCheckIn}
                  required={requestForm.type === 'Punch Regularization' || requestForm.type === 'Missed Punch'}
                />

                <TimePicker
                  label="Check-out Time"
                  value={requestForm.requestedCheckOut}
                  onChange={(val) => {
                    const formatted = formatTo12HourTime(val) || val;
                    setRequestForm((prev) => ({ ...prev, requestedCheckOut: formatted }));
                    if (requestFormErrors.requestedCheckOut) {
                      setRequestFormErrors((p) => ({ ...p, requestedCheckOut: null }));
                    }
                    if (requestSubmitError) setRequestSubmitError(null);
                  }}
                  error={requestFormErrors.requestedCheckOut}
                />
              </div>
            )}

            {/* Reason field (Required by backend) */}
            <div className="space-y-1.5">
              <label className="block text-[11px] font-bold text-muted-foreground uppercase tracking-wider">
                Reason <span className="text-destructive">*</span>
              </label>
              <Textarea
                rows={2}
                required
                placeholder="Enter reason for request (required)..."
                value={requestForm.reason}
                onChange={(e) => {
                  setRequestForm({ ...requestForm, reason: e.target.value });
                  if (requestFormErrors.reason) {
                    setRequestFormErrors((prev) => ({ ...prev, reason: null }));
                  }
                  if (requestSubmitError) setRequestSubmitError(null);
                }}
                className="w-full resize-none" aria-invalid={Boolean(requestFormErrors.reason)}
              />
              {requestFormErrors.reason && (
                <p className="text-[11px] font-medium text-destructive">{requestFormErrors.reason}</p>
              )}
            </div>

            {/* Action buttons */}
            <div className="flex items-center justify-end gap-2 pt-3 border-t border-border">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => {
                  setIsRequestModalOpen(false);
                  setRequestSubmitError(null);
                  setRequestFormErrors({});
                }}
              >
                Cancel
              </Button>
              <Button
                type="submit"
                variant="primary"
                size="sm"
                leadingIcon="check"
              >
                Request
              </Button>
            </div>
          </form>
        </Modal>
      )}

      {/* ConfirmDialog for Deleting Attendance Record */}
      <ConfirmDialog
        isOpen={!!recordPendingDelete}
        title="Delete attendance record?"
        message={`Are you sure you want to delete the attendance record for "${recordPendingDelete?.userName}" on ${recordPendingDelete?.date}? This action cannot be undone.`}
        confirmText="Delete Record"
        confirmVariant="danger"
        loading={deleteRecordLoading}
        onConfirm={async () => {
          if (!recordPendingDelete) return;
          setDeleteRecordLoading(true);
          try {
            await attendanceService.deleteAttendanceRecord(recordPendingDelete.id);
            toast.success('Attendance record deleted');
            setRecordPendingDelete(null);
            loadData();
          } catch (err) {
            toast.error('Failed to delete attendance record');
          } finally {
            setDeleteRecordLoading(false);
          }
        }}
        onCancel={() => setRecordPendingDelete(null)}
      />

      {/* ConfirmDialog for Deleting Attendance Request */}
      <ConfirmDialog
        isOpen={!!requestPendingDelete}
        title="Delete attendance request?"
        message="Are you sure you want to delete this attendance request? This action cannot be undone."
        confirmText="Delete"
        confirmVariant="danger"
        onConfirm={confirmDeleteRequest}
        onCancel={() => setRequestPendingDelete(null)}
      />

      {/* ConfirmDialog for Deleting Leave Type */}
      <ConfirmDialog
        isOpen={!!leaveTypePendingDelete}
        title="Delete leave type?"
        message={`Are you sure you want to delete the leave type "${leaveTypePendingDelete?.name}"? This action cannot be undone.`}
        confirmText="Delete"
        confirmVariant="danger"
        onConfirm={confirmDeleteLeaveType}
        onCancel={() => setLeaveTypePendingDelete(null)}
      />

      {/* Confirm Check-Out Dialog */}
      <ConfirmDialog
        isOpen={isCheckOutConfirmOpen}
        title="Confirm Check Out"
        message="Are you sure you want to check out for today? This will record your check-out time in Indian Standard Time and conclude your active shift."
        confirmText="Check Out"
        cancelText="Cancel"
        confirmVariant="primary"
        loading={punchLoading}
        onConfirm={async () => {
          setIsCheckOutConfirmOpen(false);
          await executePunchAction('check-out');
        }}
        onCancel={() => setIsCheckOutConfirmOpen(false)}
      />

      {/* Re-check-in Alert Dialog */}
      <ConfirmDialog
        isOpen={isRecheckInAlertOpen}
        title="Already Checked Out"
        message="You have already recorded your check-out for today. If you need to make adjustments to your hours or undo your check-out, please submit an Attendance Request."
        confirmText="OK"
        cancelText="Close"
        confirmVariant="primary"
        onConfirm={() => setIsRecheckInAlertOpen(false)}
        onCancel={() => setIsRecheckInAlertOpen(false)}
      />

      {/* Attendance Request View Details Modal */}
      {selectedViewRequest && (
        <Drawer size="half"
          isOpen={!!selectedViewRequest}
          onClose={() => setSelectedViewRequest(null)}
          title="Attendance Request Details"
        >
          <div className="space-y-4 text-xs">
            {/* Staff Info Header */}
            <div className="flex items-center justify-between p-3.5 rounded-xl bg-muted/40 border border-border">
              <div className="flex items-center gap-3">
                <Avatar name={selectedViewRequest.employeeName || selectedViewRequest.userName || 'Staff'} size="md" />
                <div>
                  <h4 className="font-bold text-sm text-foreground">
                    {selectedViewRequest.employeeName || selectedViewRequest.userName}
                  </h4>
                  <p className="text-muted-foreground text-[11px] mt-0.5">
                    {selectedViewRequest.role ? `${selectedViewRequest.role} • ` : ''}
                    Submitted: {selectedViewRequest.requestedAt || selectedViewRequest.date || '—'}
                  </p>
                </div>
              </div>
              <div>
                {(selectedViewRequest.status || '').toLowerCase() === 'approved' && (
                  <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-semibold bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border border-emerald-500/30">
                    <CheckIcon className="size-3.5" /> Approved
                  </span>
                )}
                {(selectedViewRequest.status || '').toLowerCase() === 'rejected' && (
                  <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-semibold bg-destructive/15 text-destructive border border-destructive/30">
                    <XIcon className="size-3.5" /> Rejected
                  </span>
                )}
                {(selectedViewRequest.status || '').toLowerCase() === 'pending' && (
                  <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-semibold bg-warning/15 text-warning border border-warning/30">
                    <ClockIcon className="size-3.5" /> Pending Review
                  </span>
                )}
                {(selectedViewRequest.status || '').toLowerCase() === 'withdrawn' && (
                  <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-medium bg-muted text-muted-foreground border border-border">
                    Withdrawn
                  </span>
                )}
              </div>
            </div>

            {/* Details Grid */}
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 p-3.5 rounded-xl border border-border bg-card">
              <div>
                <span className="text-[10px] font-bold text-muted-foreground uppercase tracking-wider block">
                  Attendance Date
                </span>
                <div className="flex items-center gap-1.5 mt-1 font-semibold text-foreground">
                  <CalendarIcon className="size-3.5 text-muted-foreground" />
                  <span>{selectedViewRequest.date || '—'}</span>
                </div>
              </div>

              <div>
                <span className="text-[10px] font-bold text-muted-foreground uppercase tracking-wider block">
                  Requested Check-In
                </span>
                <div className="flex items-center gap-1.5 mt-1 font-semibold text-emerald-600 dark:text-emerald-400 font-mono">
                  <LogInIcon className="size-3.5" />
                  <span>{formatIndianTime(selectedViewRequest.requestedCheckIn)}</span>
                </div>
              </div>

              <div>
                <span className="text-[10px] font-bold text-muted-foreground uppercase tracking-wider block">
                  Requested Check-Out
                </span>
                <div className="flex items-center gap-1.5 mt-1 font-semibold text-emerald-600 dark:text-emerald-400 font-mono">
                  <LogOutIcon className="size-3.5" />
                  <span>{formatIndianTime(selectedViewRequest.requestedCheckOut)}</span>
                </div>
              </div>

              <div>
                <span className="text-[10px] font-bold text-muted-foreground uppercase tracking-wider block">
                  Working Hours
                </span>
                <div className="flex items-center gap-1.5 mt-1 font-medium text-foreground">
                  <ClockIcon className="size-3.5 text-muted-foreground" />
                  <span>{calculateWorkingHours(selectedViewRequest.requestedCheckIn, selectedViewRequest.requestedCheckOut)}</span>
                </div>
              </div>

              <div>
                <span className="text-[10px] font-bold text-muted-foreground uppercase tracking-wider block">
                  Request Type
                </span>
                <div className="mt-1 font-medium text-foreground">
                  {selectedViewRequest.type || 'Punch Regularization'}
                </div>
              </div>

              <div>
                <span className="text-[10px] font-bold text-muted-foreground uppercase tracking-wider block">
                  Current Status
                </span>
                <div className="mt-1 font-medium capitalize text-foreground">
                  {selectedViewRequest.status || 'Pending'}
                </div>
              </div>
            </div>

            {/* Reason Box */}
            <div className="p-3.5 rounded-xl border border-border bg-muted/30">
              <span className="text-[10px] font-bold text-muted-foreground uppercase tracking-wider block mb-1">
                Reason for Regularization / Correction
              </span>
              <p className="text-foreground font-medium leading-relaxed">
                {selectedViewRequest.reason || 'No specific reason provided.'}
              </p>
            </div>

            {/* Modal Actions Footer */}
            <div className="flex items-center justify-between pt-3 border-t border-border">
              <Button
                variant="outline"
                size="sm"
                onClick={() => setSelectedViewRequest(null)}
              >
                Close
              </Button>

              {(selectedViewRequest.status || '').toLowerCase() === 'pending' && (
                <div className="flex items-center gap-2">
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => handleDecideRequest(selectedViewRequest.id, 'reject')}
                    className="text-destructive hover:bg-destructive/10 border-destructive/30"
                  >
                    Reject
                  </Button>
                  <Button
                    variant="primary"
                    size="sm"
                    onClick={() => setApprovingRequest(selectedViewRequest)}
                  >
                    Approve Request
                  </Button>
                </div>
              )}
            </div>
          </div>
        </Drawer>
      )}
    </div>
  );
}

export default AttendancePage;
