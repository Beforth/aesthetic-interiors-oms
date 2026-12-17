import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { isDebug } from '../config/env';
import { apiClient } from '../services/apiClient';
import { attendanceService, cleanLocationName, formatIndianTime } from '../services/attendanceService';
import { cn } from '../lib/utils';
import { usePagination } from '../hooks/usePagination';

import PageHeader from '../components/ui/PageHeader';
import Card from '../components/ui/Card';
import StatCard from '../components/ui/StatCard';
import Button from '../components/ui/Button';
import Tabs from '../components/ui/Tabs';
import Modal from '../components/ui/Modal';
import Drawer from '../components/ui/Drawer';
import ConfirmDialog from '../components/ui/ConfirmDialog';
import Pagination from '../components/ui/Pagination';
import Table from '../components/ui/Table';
import { AlertCircleIcon, AlertIcon, ClockIcon, EyeIcon, MailIcon, MapPinIcon, TrashIcon, UndoIcon, XIcon } from '../components/ui/icons';
import DateInput from '../components/ui/DateInput';
import SelectField from '../components/ui/SelectField';
import Input from '../components/ui/Input';
import Textarea from '../components/ui/Textarea';
import FormDraft, { clearDraft, useDraftOpener } from '../components/domain/FormDraft';

const BASE = '/attendance';
const REQUEST_TYPES = [
  'Punch Regularization',
  'Missed Punch',
  'Undo Check-Out',
  'Field Duty',
  'On-Duty (Site Visit)',
  'Work From Home',
  'Other',
];
const NEEDS_TIMES = ['Punch Regularization', 'Missed Punch', 'Field Duty', 'On-Duty (Site Visit)'];
const NO_TIME = new Set(['', '-', '—', null, undefined]);
const hasTime = (value) => !NO_TIME.has(value);

const isoDay = (offset = 0) => {
  const d = new Date();
  d.setDate(d.getDate() + offset);
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};

/** The API sends 24-hour clock text ('18:05'); the page shows '06:05 PM'. */
function to12h(clock) {
  if (!clock) return null;
  const [h, m] = String(clock).split(':').map(Number);
  if (Number.isNaN(h) || Number.isNaN(m)) return clock;
  return `${String(h % 12 || 12).padStart(2, '0')}:${String(m).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`;
}

const hoursText = (minutes) => (minutes == null ? '—' : `${Math.floor(minutes / 60)}h ${String(minutes % 60).padStart(2, '0')}m`);

const RECORD_LABELS = {
  present: 'Present',
  late: 'Late',
  'half-day': 'Half Day',
  overtime: 'Present',
  absent: 'Absent',
  leave: 'Leave',
};

const REQUEST_STYLES = {
  pending: 'bg-amber-500/15 text-amber-700 dark:text-amber-400 border-amber-500/30',
  approved: 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border-emerald-500/30',
  rejected: 'bg-destructive/15 text-destructive border-destructive/30',
  withdrawn: 'bg-muted text-muted-foreground border-border',
};

function RequestStatus({ status }) {
  const key = String(status || 'pending').toLowerCase();
  return (
    <span
      className={cn(
        'inline-flex items-center px-2.5 py-1 rounded-full text-xs font-semibold border capitalize',
        REQUEST_STYLES[key] || REQUEST_STYLES.withdrawn
      )}
    >
      {key}
    </span>
  );
}

/** What a request the person deleted from their own list is remembered as (the server keeps the history). */
const hiddenKey = (userId) => `osm_hidden_attendance_requests_${userId}`;
const readHidden = (userId) => {
  try {
    return new Set(JSON.parse(localStorage.getItem(hiddenKey(userId)) || '[]'));
  } catch {
    return new Set();
  }
};

/**
 * Attendance for a site employee: only their own records and their own requests, one Check In / Check Out button.
 * No staff list, role filter, import, export or office settings.
 */
export function EmployeeAttendancePage() {
  const { currentUser } = useAuth();
  const toast = useToast();
  const me = String(currentUser?.id ?? '');

  const [tab, setTab] = useState('records');
  const [records, setRecords] = useState([]);
  const [requests, setRequests] = useState([]);
  const [loading, setLoading] = useState(true);
  const [punching, setPunching] = useState(false);
  const [from, setFrom] = useState(isoDay(-30));
  const [to, setTo] = useState(isoDay(0));
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [hidden, setHidden] = useState(() => readHidden(me));

  const [viewRecord, setViewRecord] = useState(null);
  const [viewRequest, setViewRequest] = useState(null);
  const [confirmOut, setConfirmOut] = useState(false);
  const [withdrawTarget, setWithdrawTarget] = useState(null);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [isRequestOpen, setIsRequestOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({ type: REQUEST_TYPES[0], date: isoDay(0), reason: '', requestedCheckIn: '', requestedCheckOut: '', place: '' });
  const [formErrors, setFormErrors] = useState({});
  // where I may check in: the office and my own projects' sites
  const [places, setPlaces] = useState([]);
  // where I can say I was in a request: the office and my projects (with or without a saved location)
  const [requestPlaces, setRequestPlaces] = useState([]);
  useEffect(() => {
    attendanceService.getMyCheckInPlaces().then((list) => setPlaces(Array.isArray(list) ? list : [])).catch(() => {});
    attendanceService.getPlaces().then((list) => setRequestPlaces(Array.isArray(list) ? list : [])).catch(() => {});
  }, []);
  // a request about a working day says where the person was (not for undoing a check-out or working from home)
  const asksPlace = (type) => !['Undo Check-Out', 'Work From Home'].includes(type);

  const load = useCallback(async () => {
    try {
      if (isDebug()) {
        const [today, list] = await Promise.all([attendanceService.getTodayAttendance(), attendanceService.getRequests()]);
        setRecords((today || []).filter((r) => String(r.userId) === me && !r.placeholder));
        setRequests((list || []).filter((r) => String(r.userId) === me));
      } else {
        // only the signed-in person's own rows ("me"), even for someone the server would show everyone to
        const [recordRows, requestRows] = await Promise.all([
          apiClient.getAll(`${BASE}/records/`, { from, to, person: 'me' }),
          apiClient.getAll(`${BASE}/requests/`, { person: 'me' }),
        ]);
        setRecords(
          recordRows.map((r) => ({
            ...r,
            checkInTime: to12h(r.checkInTime),
            checkOutTime: to12h(r.checkOutTime),
          }))
        );
        setRequests(
          requestRows.map((r) => ({
            ...r,
            requestedCheckIn: to12h(r.requestedCheckIn) || '',
            requestedCheckOut: to12h(r.requestedCheckOut) || '',
          }))
        );
      }
    } catch (err) {
      toast.error(err.message || 'Could not load your attendance');
    } finally {
      setLoading(false);
    }
  }, [from, to, me, toast]);

  useEffect(() => {
    load();
  }, [load]);

  const today = isoDay(0);
  const todayRecord = records.find((r) => r.date === today);
  const checkedIn = hasTime(todayRecord?.checkInTime);
  const checkedOut = checkedIn && hasTime(todayRecord?.checkOutTime);
  const working = checkedIn && !checkedOut;

  // minutes worked today: counts up while punched in, fixed once punched out
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!working) return undefined;
    const timer = setInterval(() => setNow(Date.now()), 30000);
    return () => clearInterval(timer);
  }, [working]);
  const workedToday = working
    ? todayRecord?.checkInAt
      ? Math.max(0, Math.floor((now - new Date(todayRecord.checkInAt).getTime()) / 60000))
      : null
    : checkedOut
    ? todayRecord?.workedMinutes ?? null
    : null;

  // ---- punch -------------------------------------------------------------------------------------------------------
  const readLocation = () =>
    new Promise((resolve, reject) => {
      const fail = () => reject(new Error('Could not get your location. Allow location access for this site and try again.'));
      if (!navigator.geolocation) return fail();
      navigator.geolocation.getCurrentPosition(
        (pos) =>
          resolve({ lat: pos.coords.latitude, lng: pos.coords.longitude, accuracy: Math.round(pos.coords.accuracy) }),
        fail,
        { enableHighAccuracy: true, timeout: 10000, maximumAge: 0 }
      );
    });

  const punch = async (action) => {
    setPunching(true);
    try {
      let coordinates;
      try {
        coordinates = await readLocation();
      } catch (err) {
        if (!isDebug()) throw err;
        const office = await attendanceService.getOfficeLocation();
        coordinates = { lat: office.lat, lng: office.lng, accuracy: 10 };
      }
      const saved = await attendanceService.punchAttendance({ user: currentUser, coordinates, action });
      toast.success(action === 'check-out' ? `Checked out at ${saved.checkOutTime || 'now'}` : `Checked in at ${saved.checkInTime || 'now'}`);
      window.dispatchEvent(new CustomEvent('osm_attendance_updated'));
      await load();
    } catch (err) {
      toast.error(err.message || 'Could not record your punch');
    } finally {
      setPunching(false);
    }
  };

  const onPunchClick = () => (working ? setConfirmOut(true) : punch('check-in'));

  // ---- requests ----------------------------------------------------------------------------------------------------
  const openRequest = () => {
    setForm({ type: REQUEST_TYPES[0], date: isoDay(0), reason: '', requestedCheckIn: '', requestedCheckOut: '', place: '' });
    setFormErrors({});
    setIsRequestOpen(true);
  };

  useDraftOpener('attendance-request', 'Attendance request', openRequest);

  const submitRequest = async (e) => {
    e.preventDefault();
    const errors = {};
    if (!form.date) errors.date = 'Attendance date is required';
    if (!form.reason.trim() || form.reason.trim().length < 5) errors.reason = 'Give a reason (at least 5 characters)';
    if (['Punch Regularization', 'Missed Punch'].includes(form.type) && !form.requestedCheckIn.trim()) {
      errors.requestedCheckIn = 'Check-in time is required';
    }
    if (asksPlace(form.type) && requestPlaces.length > 0 && !form.place) {
      errors.place = 'Choose where you were working';
    }
    if (Object.keys(errors).length) {
      setFormErrors(errors);
      return;
    }
    setSaving(true);
    try {
      const withTimes = NEEDS_TIMES.includes(form.type);
      const body = {
        date: form.date,
        type: form.type,
        reason: form.reason.trim(),
        ...(withTimes && form.requestedCheckIn.trim() ? { requestedCheckIn: form.requestedCheckIn.trim() } : {}),
        ...(withTimes && form.requestedCheckOut.trim() ? { requestedCheckOut: form.requestedCheckOut.trim() } : {}),
        ...(asksPlace(form.type) && form.place ? { place: form.place } : {}),
      };
      if (isDebug()) {
        await attendanceService.submitRequest({ ...body, userId: me, employeeName: currentUser?.name });
      } else {
        await apiClient.post(`${BASE}/requests/`, body); // for yourself: no userId
      }
      clearDraft('attendance-request');
      toast.success('Request sent for approval');
      setIsRequestOpen(false);
      setTab('requests');
      await load();
    } catch (err) {
      if (err.errors && typeof err.errors === 'object') {
        const found = {};
        Object.entries(err.errors).forEach(([field, messages]) => {
          found[field] = Array.isArray(messages) ? messages.join(' ') : String(messages);
        });
        setFormErrors(found);
      }
      toast.error(err.message || 'Could not send the request');
    } finally {
      setSaving(false);
    }
  };

  const withdraw = async (request) => {
    setSaving(true);
    try {
      if (isDebug()) await attendanceService.withdrawRequest(request.id);
      else await apiClient.delete(`${BASE}/requests/${request.id}/`);
      toast.success('Request withdrawn');
      setWithdrawTarget(null);
      setViewRequest(null);
      await load();
    } catch (err) {
      toast.error(err.message || 'Could not withdraw the request');
    } finally {
      setSaving(false);
    }
  };

  /** Delete: a request still waiting is withdrawn; one already decided is only removed from this list. */
  const remove = async (request) => {
    if (String(request.status).toLowerCase() === 'pending') {
      await withdraw(request);
      setDeleteTarget(null);
      return;
    }
    const next = new Set(hidden).add(String(request.id));
    setHidden(next);
    try {
      localStorage.setItem(hiddenKey(me), JSON.stringify([...next]));
    } catch {
      // the row simply comes back after a refresh
    }
    setDeleteTarget(null);
    toast.success('Request removed from your list');
  };

  const visibleRequests = useMemo(
    () =>
      requests
        .filter((r) => !hidden.has(String(r.id)))
        .filter((r) => statusFilter === 'ALL' || String(r.status).toLowerCase() === statusFilter)
        .sort((a, b) => String(b.createdAt || b.date).localeCompare(String(a.createdAt || a.date))),
    [requests, hidden, statusFilter]
  );

  const visibleRecords = useMemo(
    () => [...records].filter((r) => r.date >= from && r.date <= to).sort((a, b) => b.date.localeCompare(a.date)),
    [records, from, to]
  );

  const recordsPager = usePagination(visibleRecords);
  const requestsPager = usePagination(visibleRequests);

  const recordActions = (r) => (
    <button
      type="button"
      onClick={() => setViewRecord(r)}
      className="p-2 text-muted-foreground hover:text-primary hover:bg-primary/10 rounded-lg transition-colors cursor-pointer"
      title="View details"
    >
      <EyeIcon className="size-4" />
    </button>
  );
  const requestActions = (req) => {
    const pending = String(req.status).toLowerCase() === 'pending';
    return (
      <div className="flex items-center justify-end gap-1.5">
        <button
          type="button"
          onClick={() => setViewRequest(req)}
          className="p-1.5 rounded-lg text-muted-foreground hover:text-primary hover:bg-primary/10 transition-colors cursor-pointer"
          title="View details"
        >
          <EyeIcon className="size-4" />
        </button>
        {pending && (
          <button
            type="button"
            onClick={() => setWithdrawTarget(req)}
            className="p-1.5 rounded-lg text-muted-foreground hover:text-amber-600 hover:bg-amber-500/10 transition-colors cursor-pointer"
            title="Withdraw request"
          >
            <UndoIcon className="size-4" />
          </button>
        )}
        <button
          type="button"
          onClick={() => setDeleteTarget(req)}
          className="p-1.5 rounded-lg text-muted-foreground hover:text-destructive hover:bg-destructive/10 transition-colors cursor-pointer"
          title="Delete request"
        >
          <TrashIcon className="size-4" />
        </button>
      </div>
    );
  };
  // phone list columns: the first is the line's title, "status" shows beside it, the rest open on a tap
  const recordColumns = [
    { key: 'date', header: 'Date' },
    { key: 'status', header: 'Status', render: (r) => RECORD_LABELS[r.status] || r.status },
    { key: 'in', header: 'Check-In', render: (r) => formatIndianTime(r.checkInTime) },
    { key: 'out', header: 'Check-Out', render: (r) => formatIndianTime(r.checkOutTime) },
    { key: 'site', header: 'Checked In At', render: (r) => (r.site ? cleanLocationName(r.site) : '—') },
    { key: 'hours', header: 'Hours', render: (r) => hoursText(r.workedMinutes) },
    { key: 'actions', header: 'Actions', render: (r) => recordActions(r) },
  ];
  const requestColumns = [
    { key: 'date', header: 'Date' },
    { key: 'status', header: 'Status', render: (req) => <RequestStatus status={req.status} /> },
    { key: 'type', header: 'Type' },
    { key: 'place', header: 'Location', render: (req) => req.placeName || '—' },
    { key: 'reason', header: 'Reason' },
    { key: 'actions', header: 'Actions', render: (req) => requestActions(req) },
  ];

  const punchLabel = punching ? 'Verifying GPS...' : checkedOut ? 'Checked Out' : working ? 'Check Out' : 'Check In';

  return (
    <div className="space-y-6">
      <PageHeader
        title="Attendance"
        subtitle="Your check-ins and requests"
        actions={
          <Button
            variant={checkedOut ? 'secondary' : 'primary'}
            size="sm"
            leadingIcon={checkedOut ? 'check' : working ? 'logout' : 'clock'}
            disabled={punching || checkedOut || loading}
            onClick={onPunchClick}
          >
            {punchLabel}
          </Button>
        }
      />

      {/* where this person's Check In works, so nobody tries at a site they are not on */}
      {places.length > 0 && !checkedOut && (
        <div className="flex flex-wrap items-center gap-1.5 rounded-xl border border-border bg-card px-3 py-2.5 text-xs">
          <span className="font-medium text-muted-foreground">You can check in at:</span>
          {places.map((place) => (
            <span key={place.id} className="rounded-full border border-border bg-secondary px-2.5 py-0.5 font-medium text-foreground">
              {place.name}
              {place.type === 'office' ? ' (office)' : ''}
            </span>
          ))}
        </div>
      )}

      {/* Late / Penalty / Half Day Individual Notice */}
      {checkedIn && todayRecord?.status === 'late' && (
        <div className="p-4 rounded-xl border border-destructive/30 bg-destructive/10 text-destructive flex items-start gap-3 animate-in fade-in slide-in-from-top-1 duration-300">
          <AlertCircleIcon className="size-5 shrink-0 mt-0.5 text-destructive" />
          <div className="space-y-1">
            <p className="text-sm font-bold text-destructive">
              Late Arrival Notice: Penalty Applied
            </p>
            <p className="text-xs text-destructive/90 leading-relaxed">
              You checked in at <strong className="font-mono">{formatIndianTime(todayRecord.checkInTime)}</strong> (after the 10:15 AM grace cutoff). You have been marked <strong>Late</strong> and a late penalty applies.
            </p>
          </div>
        </div>
      )}

      {checkedIn && todayRecord?.status === 'half-day' && (
        <div className="p-4 rounded-xl border border-warning/30 bg-warning/10 text-warning flex items-start gap-3 animate-in fade-in slide-in-from-top-1 duration-300">
          <AlertIcon className="size-5 shrink-0 mt-0.5 text-warning" />
          <div className="space-y-1">
            <p className="text-sm font-bold text-warning">
              Half Day Marked
            </p>
            <p className="text-xs text-warning/90 leading-relaxed">
              You checked in at <strong className="font-mono">{formatIndianTime(todayRecord.checkInTime)}</strong> (after 10:30 AM). Your attendance for today has been recorded as <strong>Half Day</strong>.
            </p>
          </div>
        </div>
      )}

      {checkedIn && todayRecord?.isGrace && (
        <div className="p-4 rounded-xl border border-info/30 bg-info/10 text-info flex items-start gap-3 animate-in fade-in slide-in-from-top-1 duration-300">
          <ClockIcon className="size-5 shrink-0 mt-0.5 text-info" />
          <div className="space-y-1">
            <p className="text-sm font-bold text-info">
              Grace Period Arrival
            </p>
            <p className="text-xs text-info/90 leading-relaxed">
              You checked in at <strong className="font-mono">{formatIndianTime(todayRecord.checkInTime)}</strong> within the 15-minute grace period (10:00 AM – 10:15 AM). No penalty applied.
            </p>
          </div>
        </div>
      )}

      {/* Today at a glance: the first thing the employee sees on this page */}
      {/* phone: four small tiles in one row */}
      <div className="grid grid-cols-4 gap-1.5 sm:hidden">
        {[
          ['In', checkedIn ? formatIndianTime(todayRecord.checkInTime) : '—'],
          ['Out', checkedOut ? formatIndianTime(todayRecord.checkOutTime) : '—'],
          ['Worked', hoursText(workedToday)],
          ['Status', checkedOut ? 'Out' : working ? 'In' : 'Not in'],
        ].map(([label, value]) => (
          <div key={label} className="flex min-w-0 flex-col items-center gap-0.5 rounded-xl border border-border bg-card px-1 py-2 text-center">
            <span className="text-[10px] font-medium text-muted-foreground">{label}</span>
            <span className="w-full truncate font-mono text-xs font-semibold text-foreground">{value}</span>
          </div>
        ))}
      </div>
      <div className="hidden gap-3 sm:grid sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="Check-in" icon={<ClockIcon />} value={checkedIn ? formatIndianTime(todayRecord.checkInTime) : '—'} />
        <StatCard label="Check-out" icon={<ClockIcon />} value={checkedOut ? formatIndianTime(todayRecord.checkOutTime) : '—'} />
        <StatCard label="Working today" icon={<ClockIcon />} value={hoursText(workedToday)} />
        <StatCard label="Status" icon={<MapPinIcon />} value={checkedOut ? 'Checked out' : working ? 'Checked in' : 'Not checked in'} valueClassName="text-lg" />
      </div>

      <Tabs
        tabs={[
          { id: 'records', label: 'Records', icon: ClockIcon, count: visibleRecords.length },
          { id: 'requests', label: 'Requests', icon: MailIcon, count: visibleRequests.length },
        ]}
        activeTab={tab}
        onChange={setTab}
      />

      {tab === 'records' && (
        <Card bodyClassName="p-5">
          <div className="flex flex-wrap items-center gap-2 mb-4">
            <div className="flex items-center gap-1.5 bg-card border border-border px-2.5 py-1 rounded-lg shadow-2xs">
              <span className="text-[11px] font-medium text-muted-foreground">From:</span>
              <DateInput bare value={from} max={to} onChange={(e) => setFrom(e.target.value)} className="w-auto min-w-[9.5rem]" />
            </div>
            <div className="flex items-center gap-1.5 bg-card border border-border px-2.5 py-1 rounded-lg shadow-2xs">
              <span className="text-[11px] font-medium text-muted-foreground">To:</span>
              <DateInput bare value={to} min={from} onChange={(e) => setTo(e.target.value)} className="w-auto min-w-[9.5rem]" />
            </div>
          </div>

          {/* phones: the shared compact list (tap a day for its details) */}
          <Table
            className="md:hidden"
            variant="clean"
            columns={recordColumns}
            data={recordsPager.paginatedItems}
            loading={loading}
            pagination={false}
            emptyTitle="No attendance records in this period."
            emptyDescription=""
          />
          <div className="hidden overflow-x-auto rounded-xl border border-border bg-card md:block">
            <table className="w-full text-left text-xs">
              <thead className="bg-muted/50 border-b border-border uppercase font-semibold text-[10px] text-muted-foreground tracking-wider">
                <tr>
                  <th className="p-3">Date</th>
                  <th className="p-3">Check-In</th>
                  <th className="p-3">Check-Out</th>
                  <th className="p-3">Site</th>
                  <th className="p-3">Hours</th>
                  <th className="p-3">Status</th>
                  <th className="p-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {loading ? (
                  <tr><td colSpan={7} className="p-8 text-center text-muted-foreground">Loading…</td></tr>
                ) : visibleRecords.length === 0 ? (
                  <tr><td colSpan={7} className="p-8 text-center text-muted-foreground">No attendance records in this period.</td></tr>
                ) : (
                  recordsPager.paginatedItems.map((r) => (
                    <tr key={r.id} className="hover:bg-muted/40 transition-colors">
                      <td className="p-3 font-medium text-foreground whitespace-nowrap">{r.date}</td>
                      <td className="p-3 font-mono font-semibold text-foreground">{formatIndianTime(r.checkInTime)}</td>
                      <td className="p-3 font-mono font-semibold text-foreground">{formatIndianTime(r.checkOutTime)}</td>
                      <td className="p-3 text-foreground">
                        <span className="inline-flex items-center gap-1">
                          <MapPinIcon className="size-3.5 text-primary shrink-0" />
                          {r.site ? cleanLocationName(r.site) : '—'}
                        </span>
                        {/* an entry a manager made for me, so I know I was marked present and by whom */}
                        {r.markedBy && r.markedBy !== 'self' && (
                          <span className="mt-0.5 block text-[11px] font-medium text-muted-foreground">Marked by {r.markedBy}</span>
                        )}
                      </td>
                      <td className="p-3 font-mono text-foreground">{hoursText(r.workedMinutes)}</td>
                      <td className="p-3 text-foreground">{RECORD_LABELS[r.status] || r.status}</td>
                      <td className="p-3 text-right">{recordActions(r)}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
          <Pagination {...recordsPager.pagination} />
        </Card>
      )}

      {tab === 'requests' && (
        <Card bodyClassName="p-5 sm:p-6 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <h2 className="text-xl sm:text-2xl font-bold text-foreground tracking-tight">Attendance request</h2>
            <div className="flex items-center gap-2">
              <SelectField
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                className="w-auto min-w-[7rem]"
                title="Filter by status"
              >
                <option value="ALL">All Status</option>
                <option value="pending">Pending</option>
                <option value="approved">Approved</option>
                <option value="rejected">Rejected</option>
                <option value="withdrawn">Withdrawn</option>
              </SelectField>
              <Button variant="primary" size="sm" leadingIcon="plus" onClick={openRequest}>
                Request
              </Button>
            </div>
          </div>

          {/* phones: the shared compact list (tap a request for its details) */}
          <Table
            className="md:hidden"
            variant="clean"
            columns={requestColumns}
            data={requestsPager.paginatedItems}
            pagination={false}
            emptyTitle="No requests yet"
            emptyDescription="Missed a punch or checked out by mistake? Send a request for approval."
          />
          <div className="hidden overflow-x-auto rounded-xl border border-border bg-card md:block">
            <table className="w-full text-left text-xs">
              <thead className="bg-muted/50 border-b border-border uppercase font-semibold text-[10px] text-muted-foreground tracking-wider">
                <tr>
                  <th className="p-3.5">Date</th>
                  <th className="p-3.5">Type</th>
                  <th className="p-3.5">Reason</th>
                  <th className="p-3.5 text-center">Status</th>
                  <th className="p-3.5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {visibleRequests.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="p-12 text-center text-muted-foreground">
                      <div className="flex flex-col items-center">
                        <div className="size-12 rounded-2xl bg-muted/60 flex items-center justify-center mb-3">
                          <MailIcon className="size-6 opacity-70" />
                        </div>
                        <h4 className="text-sm font-semibold text-foreground">No requests yet</h4>
                        <p className="text-xs mt-1">Missed a punch or checked out by mistake? Send a request for approval.</p>
                      </div>
                    </td>
                  </tr>
                ) : (
                  requestsPager.paginatedItems.map((req) => {
                    return (
                      <tr key={req.id} className="hover:bg-muted/40 transition-colors">
                        <td className="p-3.5 whitespace-nowrap font-medium text-foreground">{req.date}</td>
                        <td className="p-3.5 text-foreground">
                          {req.type}
                          {req.placeName && <span className="mt-0.5 block text-[11px] text-muted-foreground">at {req.placeName}</span>}
                        </td>
                        <td className="p-3.5 max-w-xs sm:max-w-md">
                          <p className="text-foreground leading-relaxed line-clamp-2" title={req.reason}>{req.reason}</p>
                        </td>
                        <td className="p-3.5 text-center"><RequestStatus status={req.status} /></td>
                        <td className="p-3.5 text-right whitespace-nowrap">{requestActions(req)}</td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
          <Pagination {...requestsPager.pagination} />
        </Card>
      )}

      {/* Record details */}
      {viewRecord && (
        <Drawer isOpen onClose={() => setViewRecord(null)} title="Attendance details" subtitle={viewRecord.date} size="half"
          footer={<Button variant="outline" size="sm" onClick={() => setViewRecord(null)}>Close</Button>}>
          <div className="grid grid-cols-2 gap-3 text-xs">
            <div><p className="text-muted-foreground">Status</p><p className="font-semibold text-foreground mt-0.5">{RECORD_LABELS[viewRecord.status] || viewRecord.status}</p></div>
            <div><p className="text-muted-foreground">Hours</p><p className="font-semibold text-foreground mt-0.5">{hoursText(viewRecord.workedMinutes)}</p></div>
            <div><p className="text-muted-foreground">Check-in</p><p className="font-mono font-semibold text-foreground mt-0.5">{formatIndianTime(viewRecord.checkInTime)}</p></div>
            <div><p className="text-muted-foreground">Check-out</p><p className="font-mono font-semibold text-foreground mt-0.5">{formatIndianTime(viewRecord.checkOutTime)}</p></div>
            <div className="col-span-2">
              <p className="text-muted-foreground">Site</p>
              <p className="font-semibold text-foreground mt-0.5 flex items-center gap-1"><MapPinIcon className="size-3.5 text-primary" />{viewRecord.site ? cleanLocationName(viewRecord.site) : '—'}</p>
              {viewRecord.distanceMeters != null && <p className="text-[11px] text-muted-foreground mt-0.5">{viewRecord.distanceMeters} m from the site when you checked in</p>}
            </div>
            {viewRecord.correctionReason && (
              <div className="col-span-2 p-2.5 rounded-lg bg-amber-500/10 border border-amber-500/30">
                <p className="text-amber-800 dark:text-amber-300 font-semibold">Changed by your manager</p>
                <p className="text-amber-800 dark:text-amber-300 mt-0.5">{viewRecord.correctionReason}</p>
              </div>
            )}
          </div>
        </Drawer>
      )}

      {/* Request details */}
      {viewRequest && (
        <Drawer isOpen onClose={() => setViewRequest(null)} title="Request details" subtitle={`${viewRequest.type} • ${viewRequest.date}`} size="half"
          footer={
            <div className="flex items-center justify-end gap-2 w-full">
              {String(viewRequest.status).toLowerCase() === 'pending' && (
                <Button variant="outline" size="sm" onClick={() => setWithdrawTarget(viewRequest)}>Withdraw request</Button>
              )}
              <Button variant="primary" size="sm" onClick={() => setViewRequest(null)}>Close</Button>
            </div>
          }>
          <div className="space-y-3 text-xs">
            <div className="flex items-center justify-between"><span className="text-muted-foreground">Status</span><RequestStatus status={viewRequest.status} /></div>
            {(viewRequest.requestedCheckIn || viewRequest.requestedCheckOut) && (
              <div className="grid grid-cols-2 gap-3">
                <div><p className="text-muted-foreground">Requested check-in</p><p className="font-mono font-semibold text-foreground mt-0.5">{viewRequest.requestedCheckIn || '—'}</p></div>
                <div><p className="text-muted-foreground">Requested check-out</p><p className="font-mono font-semibold text-foreground mt-0.5">{viewRequest.requestedCheckOut || '—'}</p></div>
              </div>
            )}
            {viewRequest.placeName && (
              <div><p className="text-muted-foreground">Where you were</p><p className="font-semibold text-foreground mt-0.5">{viewRequest.placeName}</p></div>
            )}
            <div><p className="text-muted-foreground">Your reason</p><p className="text-foreground mt-0.5 leading-relaxed">{viewRequest.reason}</p></div>
            {viewRequest.decidedBy && (
              <div className="p-2.5 rounded-lg bg-muted/50 border border-border">
                <p className="text-muted-foreground">Decided by <strong className="text-foreground">{viewRequest.decidedBy}</strong></p>
                {viewRequest.decisionNote && <p className="text-foreground mt-0.5">{viewRequest.decisionNote}</p>}
              </div>
            )}
          </div>
        </Drawer>
      )}

      {/* New request */}
      <Modal
        isOpen={isRequestOpen}
        onClose={() => setIsRequestOpen(false)}
        title="Attendance request"
        subtitle="Ask for a day to be fixed or added"
        size="lg"
        footer={
          <div className="flex items-center justify-end gap-2 w-full">
            <Button type="button" variant="outline" size="sm" onClick={() => setIsRequestOpen(false)}>Cancel</Button>
            <Button type="submit" form="employee-request-form" variant="primary" size="sm" loading={saving}>Send request</Button>
          </div>
        }
      >
        <form id="employee-request-form" onSubmit={submitRequest} noValidate className="space-y-4 text-xs">
          <FormDraft formKey="attendance-request" data={form} onRestore={(saved) => setForm((prev) => ({ ...prev, ...saved }))} />
          <div className="space-y-1.5">
            <label className="block text-[11px] font-bold text-muted-foreground uppercase tracking-wider">Request Type</label>
            <SelectField
              value={form.type}
              onChange={(e) => { setForm({ ...form, type: e.target.value }); setFormErrors({}); }}
              className="w-full"
            >
              {REQUEST_TYPES.map((t) => <option key={t} value={t}>{t}</option>)}
            </SelectField>
            {form.type === 'Undo Check-Out' && (
              <p className="text-[11px] text-muted-foreground">Checked out by mistake? Your manager can remove today's check-out so you can check out again later.</p>
            )}
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <label className="block text-[11px] font-bold text-muted-foreground uppercase tracking-wider">Attendance Date</label>
              <div className="flex items-center gap-1.5">
                <button type="button" onClick={() => setForm((p) => ({ ...p, date: isoDay(0) }))} className="px-2 py-0.5 text-[10px] font-semibold rounded bg-primary/10 text-primary hover:bg-primary/20 border border-primary/20 cursor-pointer">Today</button>
                <button type="button" onClick={() => setForm((p) => ({ ...p, date: isoDay(-1) }))} className="px-2 py-0.5 text-[10px] font-semibold rounded bg-muted hover:bg-muted/80 text-foreground border border-border cursor-pointer">Yesterday</button>
              </div>
            </div>
            <DateInput
             
              value={form.date}
              max={isoDay(0)}
              onChange={(e) => setForm({ ...form, date: e.target.value })}
              className={cn('w-full px-3 py-2 border rounded-lg bg-card text-foreground text-xs cursor-pointer', formErrors.date ? 'border-destructive' : 'border-border')}
            />
            {formErrors.date && <p className="text-[11px] font-medium text-destructive">{formErrors.date}</p>}
          </div>

          {asksPlace(form.type) && requestPlaces.length > 0 && (
            <div className="space-y-1.5">
              <label className="block text-[11px] font-bold text-muted-foreground uppercase tracking-wider">Where were you working?</label>
              <SelectField
                value={form.place}
                onChange={(e) => { setForm({ ...form, place: e.target.value }); setFormErrors((p) => ({ ...p, place: null })); }}
                className={cn('w-full', formErrors.place && 'border-destructive')}
              >
                <option value="">Choose the office or a project…</option>
                {requestPlaces.map((pl) => (
                  <option key={pl.id} value={pl.id}>
                    {pl.type === 'office' ? `${pl.name} (office)` : pl.name}
                  </option>
                ))}
              </SelectField>
              {formErrors.place && <p className="text-[11px] font-medium text-destructive">{formErrors.place}</p>}
            </div>
          )}

          {NEEDS_TIMES.includes(form.type) && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <label className="block text-[11px] font-bold text-muted-foreground uppercase tracking-wider">Check-in Time</label>
                <Input type="text" placeholder="e.g. 09:30 AM" value={form.requestedCheckIn}
                  onChange={(e) => setForm({ ...form, requestedCheckIn: e.target.value })}
                  className="w-full font-mono" aria-invalid={Boolean(formErrors.requestedCheckIn)} />
                {formErrors.requestedCheckIn && <p className="text-[11px] font-medium text-destructive">{formErrors.requestedCheckIn}</p>}
              </div>
              <div className="space-y-1.5">
                <label className="block text-[11px] font-bold text-muted-foreground uppercase tracking-wider">Check-out Time</label>
                <Input type="text" placeholder="e.g. 06:30 PM" value={form.requestedCheckOut}
                  onChange={(e) => setForm({ ...form, requestedCheckOut: e.target.value })}
                  className="w-full font-mono" />
              </div>
            </div>
          )}

          <div className="space-y-1.5">
            <label className="block text-[11px] font-bold text-muted-foreground uppercase tracking-wider">Reason</label>
            <Textarea
              rows={3}
              value={form.reason}
              onChange={(e) => setForm({ ...form, reason: e.target.value })}
              placeholder="Tell your manager what happened..."
              className="w-full resize-none" aria-invalid={Boolean(formErrors.reason)}
            />
            {formErrors.reason && <p className="text-[11px] font-medium text-destructive">{formErrors.reason}</p>}
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        isOpen={confirmOut}
        title="Check out?"
        message="Are you sure you want to check out for today? You cannot check in again today without a request."
        confirmText="Check Out"
        confirmVariant="primary"
        onCancel={() => setConfirmOut(false)}
        onConfirm={() => { setConfirmOut(false); punch('check-out'); }}
      />
      <ConfirmDialog
        isOpen={!!withdrawTarget}
        title="Withdraw this request?"
        message="Your manager will no longer see it as waiting for a decision."
        confirmText="Withdraw"
        loading={saving}
        onCancel={() => setWithdrawTarget(null)}
        onConfirm={() => withdraw(withdrawTarget)}
      />
      <ConfirmDialog
        isOpen={!!deleteTarget}
        title="Delete this request?"
        message={
          deleteTarget && String(deleteTarget.status).toLowerCase() === 'pending'
            ? 'It is still waiting, so deleting it withdraws it.'
            : 'It will be removed from your list. Your manager keeps the record.'
        }
        confirmText="Delete"
        onCancel={() => setDeleteTarget(null)}
        onConfirm={() => remove(deleteTarget)}
      />
    </div>
  );
}

export default EmployeeAttendancePage;
