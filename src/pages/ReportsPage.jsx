'use client';

import React, { useState, useMemo, useEffect, useRef } from 'react';
import { useToast } from '../context/ToastContext';
import { cn } from '../lib/utils';
import { usePagination } from '../hooks/usePagination';
import Button from '../components/ui/Button';
import Input from '../components/ui/Input';
import { Select } from '../components/ui/Select';
import { TimePicker } from '../components/ui/TimePicker';
import { Drawer } from '../components/ui/Drawer';
import { Table } from '../components/ui/Table';
import { DataToolbar } from '../components/ui/DataToolbar';
import PageHeader from '../components/ui/PageHeader';
import { EmptyState } from '../components/ui/EmptyState';
import { Spinner } from '../components/ui/Spinner';
import { Alert } from '../components/ui/Alert';
import { Tabs } from '../components/ui/Tabs';
import { CollectionChartsDrawer } from '../components/domain/CollectionChartsDrawer';
import { MonthlyRegister } from '../components/domain/MonthlyRegister';
import { SalesReport } from '../components/domain/SalesReport';
import { StageProgressDrawer } from '../components/domain/StageProgressDrawer';
import {
  DownloadIcon,
  RefreshIcon,
  ArrowUpDownIcon,
  FileTextIcon,
  CalendarIcon,
  UsersIcon,
  WalletIcon,
} from '../components/ui/icons';
import { apiClient } from '../services/apiClient';
import { attendanceService, parseTimeToMinutes } from '../services/attendanceService';
import { projectService } from '../services/projectService';
import { getLocalReportRows } from '../data/reportsData';

const REPORT_CATEGORIES = [
  {
    key: 'project',
    title: 'Project',
    icon: FileTextIcon,
    items: [
      { id: 'project-portfolio', label: 'Project portfolio', desc: 'Projects with client, status, value and overall progress.' },
      { id: 'project-collections', label: 'Budget vs collection', desc: 'Contract value, collected amount and pending balance by project, plus sales and where the money went.' },
    ],
  },
  {
    key: 'attendance',
    title: 'Attendance',
    icon: UsersIcon,
    items: [
      { id: 'daily-attendance', label: 'Daily Attendance', desc: 'Present, late, absent and unmarked records for one day.' },
      { id: 'attendance-summary', label: 'Attendance Summary', desc: 'Monthly present, late, half day, overtime, absent and unmarked days per employee.' },
      { id: 'monthly-register', label: 'Monthly register', desc: 'Check in, check out and hours for every date, with late, early, overtime, grace and short hours. Prints on A4 landscape.' },
    ],
  },
  {
    key: 'leave-advances',
    title: 'Leave & Advances',
    icon: CalendarIcon,
    items: [
      { id: 'leave-balance', label: 'Leave balance', desc: 'Accrued, consumed and remaining leave per staff member.' },
      { id: 'salary-advances', label: 'Salary advances', desc: 'Advance amount, EMI plan, deducted amount and balance per employee.' },
    ],
  },
  {
    key: 'payment-sheet',
    title: 'Payment Sheet',
    icon: FileTextIcon,
    items: [
      { id: 'payment-sheet', label: 'Payment sheet', desc: 'Gross salary, deductions and net take-home pay by employee.' },
      { id: 'dept-cost', label: 'Department-wise cost', desc: 'Workforce cost rolled up by department.' },
    ],
  },
  {
    key: 'payments',
    title: 'Payments',
    icon: WalletIcon,
    items: [
      { id: 'client-receipts', label: 'Client receipts', desc: 'Instalments with project, client, amount, due date and unpaid balance.' },
      { id: 'labour-payouts', label: 'Labour payouts', desc: 'Employee-wise payouts with trade, project, amount and payment status.' },
    ],
  },
];

const SUMMARY_METRICS = {
  present: { label: 'Present', category: 'present' },
  late: { label: 'Late', category: 'late' },
  halfDay: { label: 'Half Day', category: 'half-day' },
  overtime: { label: 'Overtime', category: 'overtime' },
  absent: { label: 'Absent', category: 'absent' },
  unmarked: { label: 'Unmarked Working Days', category: 'unmarked' },
  latePenalty: { label: 'Late Penalty', category: 'late' },
  overtimeAmount: { label: 'Overtime Amount', category: 'overtime' },
};

const DAY_STATUS_OPTIONS = [
  { value: 'Present', label: 'Present' },
  { value: 'Late', label: 'Late' },
  { value: 'Half Day', label: 'Half day' },
  { value: 'Overtime', label: 'Overtime' },
  { value: 'Absent', label: 'Absent' },
  { value: 'Leave', label: 'On leave' },
  { value: 'Unmarked Working Days', label: 'Not marked' },
];

const DEFAULT_ATTENDANCE_SETTINGS = {
  shiftStart: '09:00',
  shiftEnd: '18:00',
  graceMinutes: 15,
  halfDayBelowMinutes: 240,
  overtimeMinMinutes: 30,
};

const TIMELESS_STATUSES = new Set(['Absent', 'Leave', 'Unmarked Working Days']);

function toMonthValue(date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
}

function toDateValue(date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

function monthLabel(value) {
  if (!value) return '';
  const [year, month] = value.split('-').map(Number);
  const date = new Date(year, month - 1, 1);
  if (Number.isNaN(date.getTime())) return value;
  return `${date.toLocaleDateString('en-US', { month: 'long' })}, ${date.getFullYear()}`;
}

function formatDateLabel(value) {
  if (!value) return '—';
  const [year, month, day] = value.split('-').map(Number);
  const date = new Date(year, month - 1, day);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleDateString('en-US', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });
}

function normalizeStatusLabel(value) {
  const map = {
    present: 'Present',
    late: 'Late',
    'half-day': 'Half Day',
    'half day': 'Half Day',
    overtime: 'Overtime',
    absent: 'Absent',
    leave: 'Leave',
    unmarked: 'Unmarked Working Days',
    'not-marked': 'Unmarked Working Days',
    'not marked': 'Unmarked Working Days',
    off: 'Unmarked Working Days',
  };
  return map[String(value || '').toLowerCase()] || 'Present';
}

function statusTone(status) {
  const value = String(status || '').toLowerCase();
  if (value === 'present') return 'bg-success/10 text-success border-success/20';
  if (value === 'late') return 'bg-warning/10 text-warning border-warning/20';
  if (value.includes('half')) return 'bg-info/10 text-info border-info/20';
  if (value === 'overtime') return 'bg-primary/10 text-primary border-primary/20';
  if (value === 'absent' || value === 'leave') return 'bg-destructive/10 text-destructive border-destructive/20';
  return 'bg-muted text-muted-foreground border-border';
}

function needsTiming(status) {
  return !TIMELESS_STATUSES.has(status);
}

function toClockMinutes(value) {
  const minutes = parseTimeToMinutes(value);
  return minutes === null ? null : ((minutes % 1440) + 1440) % 1440;
}

function toClock(minutes) {
  const safe = Math.max(0, Math.round(minutes));
  const hours = Math.floor(safe / 60) % 24;
  return `${String(hours).padStart(2, '0')}:${String(safe % 60).padStart(2, '0')}`;
}

/** Fill the timing inputs with times that actually produce the chosen status in the reports. */
function timingDefaults(status, settings, existing = {}) {
  const cfg = { ...DEFAULT_ATTENDANCE_SETTINGS, ...(settings || {}) };
  const shiftStart = toClockMinutes(cfg.shiftStart) ?? 540;
  const shiftEnd = toClockMinutes(cfg.shiftEnd) ?? 1080;
  const grace = Number(cfg.graceMinutes ?? 15) || 0;
  const halfDayBelow = Number(cfg.halfDayBelowMinutes ?? 240) || 240;
  const overtimeMin = Number(cfg.overtimeMinMinutes ?? 30) || 30;
  const existingIn = toClockMinutes(existing.checkIn);
  const existingOut = toClockMinutes(existing.checkOut);
  const lateLimit = shiftStart + grace;

  if (!needsTiming(status)) return { checkInTime: '', checkOutTime: '' };

  if (status === 'Half Day') {
    const checkIn = existingIn ?? shiftStart;
    return {
      checkInTime: toClock(checkIn),
      checkOutTime: toClock(checkIn + Math.max(30, halfDayBelow - 30)),
    };
  }

  if (status === 'Overtime') {
    const checkIn = existingIn !== null && existingIn <= lateLimit ? existingIn : shiftStart;
    return {
      checkInTime: toClock(checkIn),
      checkOutTime: toClock(shiftEnd + Math.max(60, overtimeMin)),
    };
  }

  if (status === 'Late') {
    const checkIn = existingIn !== null && existingIn > lateLimit ? existingIn : lateLimit + 1;
    const checkOut = existingOut !== null && existingOut > checkIn ? existingOut : shiftEnd;
    return { checkInTime: toClock(checkIn), checkOutTime: toClock(checkOut) };
  }

  // Present: never keep short or late times that would make the report read half day or late.
  const checkIn = existingIn !== null && existingIn <= lateLimit ? existingIn : shiftStart;
  const checkOut = existingOut !== null && existingOut - checkIn >= halfDayBelow ? existingOut : shiftEnd;
  return {
    checkInTime: toClock(checkIn),
    checkOutTime: toClock(Math.max(checkOut, checkIn + halfDayBelow)),
  };
}

function timingDescription(status) {
  if (status === 'Present') return 'Enter the full shift timings. A short day is read as a half day.';
  if (status === 'Late') return 'Check in after the grace period so the day reads as late.';
  if (status === 'Half Day') return 'Enter a check-out before the half-day limit.';
  if (status === 'Overtime') return 'Enter a check-out past the shift end so the overtime hours are counted.';
  return 'Choose a worked status to enter its timings.';
}

function timingError(editor) {
  if (!editor || !needsTiming(editor.status)) return '';
  const checkIn = toClockMinutes(editor.checkInTime);
  const checkOut = toClockMinutes(editor.checkOutTime);
  if (checkIn === null || checkOut === null) {
    return `Enter check-in and check-out times for ${editor.status.toLowerCase()}.`;
  }
  if (checkOut <= checkIn) return 'Check-out must be after check-in.';
  return '';
}

function renderTimingFields(editor, onChange, disabled) {
  if (!needsTiming(editor.status)) {
    return (
      <p className="text-[11px] text-muted-foreground rounded-lg border border-border bg-muted/40 px-3 py-2">
        No timings are needed for {editor.status.toLowerCase()}.
      </p>
    );
  }

  return (
    <div className="space-y-2">
      <div className="grid grid-cols-2 gap-3">
        <TimePicker
          label="Check in"
          required
          value={editor.checkInTime}
          onChange={(value) => onChange('checkInTime', value)}
          disabled={disabled}
          placeholder="Select time"
        />
        <TimePicker
          label="Check out"
          required
          value={editor.checkOutTime}
          onChange={(value) => onChange('checkOutTime', value)}
          disabled={disabled}
          placeholder="Select time"
        />
      </div>
      <p className="text-[11px] text-muted-foreground">{timingDescription(editor.status)}</p>
    </div>
  );
}

function formatMoney(value) {
  const number = Number(value);
  return `₹${(Number.isFinite(number) ? number : 0).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;
}

function formatHours(value) {
  const number = Number(value);
  return Number.isFinite(number) ? `${number.toFixed(2)} h` : '—';
}

function csvCell(value) {
  return `"${String(value ?? '').replace(/"/g, '""')}"`;
}

function downloadCsv(filename, headers, rows) {
  const content = [headers, ...rows].map((row) => row.map(csvCell).join(',')).join('\r\n');
  const blob = new Blob([content], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

function isAttendanceReport(id) {
  return ['daily-attendance', 'attendance-summary'].includes(id);
}

function isPaymentReport(id) {
  return ['client-receipts', 'labour-payouts'].includes(id);
}

function isProjectReport(id) {
  return ['project-portfolio', 'project-collections'].includes(id);
}

const LIVE_REPORT_ENDPOINTS = {
  'leave-balance': '/reports/leave-balance/',
  'salary-advances': '/reports/salary-advances/',
  'payment-sheet': '/reports/payment-sheet/',
  'dept-cost': '/reports/department-cost/',
};

const LOCAL_REPORT_IDS = new Set([
  'leave-balance',
  'salary-advances',
  'payment-sheet',
  'dept-cost',
]);

function isLocalReport(id) {
  return LOCAL_REPORT_IDS.has(id);
}

function supportsDepartmentFilter(id) {
  return isAttendanceReport(id) || ['payment-sheet', 'dept-cost'].includes(id);
}

function hasLiveData(id) {
  return isAttendanceReport(id) || isProjectReport(id) || isPaymentReport(id) || isLocalReport(id);
}

function titleCase(value) {
  return String(value || '—')
    .replace(/[_-]/g, ' ')
    .replace(/\b\w/g, (letter) => letter.toUpperCase());
}

function reportStatusTone(value) {
  const status = String(value || '').toLowerCase().replace(/[_-]/g, ' ');
  if (status === 'done' || status === 'completed' || status === 'paid') return 'bg-success/10 text-success border-success/20';
  if (status === 'overdue') return 'bg-destructive/10 text-destructive border-destructive/20';
  if (status === 'in progress' || status === 'blocked' || status === 'on hold' || status === 'partially paid') {
    return 'bg-warning/10 text-warning border-warning/20';
  }
  if (status === 'todo' || status === 'to do' || status === 'pending' || status === 'not started' || status === 'inactive') {
    return 'bg-muted text-muted-foreground border-border';
  }
  return 'bg-info/10 text-info border-info/20';
}

function ReportStatusPill({ value }) {
  return (
    <span className={cn('inline-flex items-center rounded-full border px-2.5 py-0.5 text-[11px] font-semibold', reportStatusTone(value))}>
      {titleCase(value)}
    </span>
  );
}

function progressForStages(stages) {
  const list = Array.isArray(stages) ? stages : [];
  if (!list.length) return 0;
  const points = list.reduce((total, stage) => {
    const status = String(stage.status || '').toLowerCase().replace(/[_-]/g, ' ');
    if (status === 'done') return total + 100;
    if (status === 'in progress') return total + 50;
    return total;
  }, 0);
  return Math.round(points / list.length);
}

function installmentRowsFromSchedules(schedules) {
  return (Array.isArray(schedules) ? schedules : [])
    .flatMap((schedule) =>
      (Array.isArray(schedule.installments) ? schedule.installments : []).map((installment) => ({
        projectName: schedule.projectName,
        clientName: schedule.clientName,
        title: installment.title,
        amount: installment.amount,
        dueDate: installment.dueDate,
        status: installment.status,
        paidAmount: installment.paidAmount,
        paidDate: installment.paidDate,
        paymentMode: installment.paymentMode,
        receiptNumber: installment.receiptNumber,
        order: installment.order,
      }))
    )
    .sort(
      (a, b) =>
        String(a.projectName || '').localeCompare(String(b.projectName || '')) ||
        (Number(a.order) || 0) - (Number(b.order) || 0)
    );
}

function paymentCsvConfig(reportId, rows) {
  if (reportId === 'client-receipts') {
    return {
      filename: 'client-receipts.csv',
      headers: ['Project', 'Client', 'Instalment', 'Due date', 'Amount', 'Status', 'Paid', 'Paid date', 'Mode', 'Receipt'],
      rows: installmentRowsFromSchedules(rows).map((row) => [
        row.projectName,
        row.clientName,
        row.title,
        row.dueDate,
        row.amount,
        titleCase(row.status),
        row.paidAmount,
        row.paidDate,
        row.paymentMode,
        row.receiptNumber,
      ]),
    };
  }

  if (reportId === 'labour-payouts') {
    return {
      filename: 'labour-payouts.csv',
      headers: ['Employee', 'Trade', 'Project', 'Wage type', 'Rate', 'Units', 'Amount', 'Status', 'Paid date', 'Mode', 'Voucher'],
      rows: rows.map((row) => [
        row.employeeName,
        row.trade,
        row.projectName,
        titleCase(row.wageType),
        row.rate,
        row.units,
        row.amount,
        titleCase(row.status),
        row.paidDate,
        row.paymentMode,
        row.voucherNumber,
      ]),
    };
  }

  return { filename: `${reportId}.csv`, headers: [], rows: [] };
}

function projectCsvConfig(reportId, rows) {
  if (reportId === 'project-portfolio') {
    return {
      filename: 'project-portfolio.csv',
      headers: ['Project', 'Client', 'Status', 'Start date', 'Target date', 'Total cost', 'Progress %', 'Stages done', 'Stages total'],
      rows: rows.map((project) => {
        const stages = Array.isArray(project.stages) ? project.stages : [];
        return [
          project.name,
          project.clientName,
          titleCase(project.status),
          project.startDate,
          project.targetDate,
          project.totalCost,
          progressForStages(stages),
          stages.filter((stage) => String(stage.status || '').toLowerCase() === 'done').length,
          stages.length,
        ];
      }),
    };
  }

  if (reportId === 'project-collections') {
    return {
      filename: 'project-budget-collection.csv',
      headers: ['Project', 'Client', 'Contract value', 'Collected', 'Pending', 'Advance paid', 'Instalments', 'Overdue'],
      rows: rows.map((row) => [
        row.projectName,
        row.clientName,
        row.totalCost,
        row.totalPaid,
        row.totalPending,
        row.advancePaid,
        Array.isArray(row.installments) ? row.installments.length : 0,
        Array.isArray(row.installments) ? row.installments.filter((item) => item.status === 'overdue').length : 0,
      ]),
    };
  }

  return { filename: `${reportId}.csv`, headers: [], rows: [] };
}

function localReportCsvConfig(reportId, rows) {
  if (reportId === 'leave-balance') {
    return {
      filename: 'leave-balance.csv',
      headers: ['Employee', 'Employee code', 'Leave type', 'Accrued', 'Consumed', 'Remaining'],
      rows: rows.map((row) => [row.name, row.employeeCode, row.leaveType, row.accrued, row.consumed, row.remaining]),
    };
  }

  if (reportId === 'salary-advances') {
    return {
      filename: 'salary-advances.csv',
      headers: ['Employee', 'Employee code', 'Amount', 'Date', 'EMI months', 'EMI amount', 'Deducted', 'Balance', 'Status'],
      rows: rows.map((row) => [
        row.name,
        row.employeeCode,
        row.amount,
        row.date,
        row.emiMonths,
        row.emiAmount,
        row.deducted,
        row.balance,
        titleCase(row.status),
      ]),
    };
  }

  if (reportId === 'payment-sheet') {
    return {
      filename: 'payment-sheet.csv',
      headers: ['Employee', 'Employee code', 'Department', 'Designation', 'Gross', 'Deductions', 'Net pay'],
      rows: rows.map((row) => [row.name, row.employeeCode, row.department, row.designation, row.gross, row.deductions, row.net]),
    };
  }

  if (reportId === 'dept-cost') {
    return {
      filename: 'department-wise-cost.csv',
      headers: ['Department', 'Employees', 'Gross', 'Total cost'],
      rows: rows.map((row) => [row.name, row.employees, row.gross, row.totalCost]),
    };
  }

  return { filename: `${reportId}.csv`, headers: [], rows: [] };
}

/** Generic report table with the standard 10 / 25 / 30 pagination. */
function ReportDataTable({ headers, rows, onRowClick }) {
  const tableRows = useMemo(
    () =>
      rows.map((cells, rowIndex) =>
        cells.reduce((row, cell, cellIndex) => {
          row[String(cellIndex)] = cell;
          return row;
        }, { __key: rowIndex })
      ),
    [rows]
  );
  const pager = usePagination(tableRows);

  return (
    <Table
      variant="clean"
      keyField="__key"
      columns={headers.map((header, index) => ({
        key: String(index),
        header,
        cellClassName: index === 0 ? 'font-medium text-foreground' : index === 1 ? 'text-foreground' : '',
      }))}
      data={pager.paginatedItems}
      pagination={pager.pagination}
      onRowClick={onRowClick ? (row) => onRowClick(row.__key) : undefined}
    />
  );
}

export function ReportsPage() {
  const toast = useToast();
  const drawerSequence = useRef(0);
  const reportNavRef = useRef(null);

  // Keyboard navigation for the report sidebar (arrows / j-k), like the reference Reports screen.
  const handleReportNavKeyDown = (event) => {
    if (!['ArrowDown', 'ArrowUp', 'j', 'k'].includes(event.key)) return;
    const buttons = Array.from(reportNavRef.current?.querySelectorAll('button[data-report]') ?? []);
    const index = buttons.indexOf(document.activeElement);
    if (index < 0) return;
    event.preventDefault();
    const step = event.key === 'ArrowDown' || event.key === 'j' ? 1 : -1;
    const next = buttons[Math.max(0, Math.min(buttons.length - 1, index + step))];
    next?.focus();
    next?.click();
  };

  const [activeReportId, setActiveReportId] = useState('project-portfolio');
  const [selectedMonth, setSelectedMonth] = useState(() => toMonthValue(new Date()));
  const [selectedDate, setSelectedDate] = useState(() => toDateValue(new Date()));
  const [selectedDept, setSelectedDept] = useState('ALL');
  const [sortAsc, setSortAsc] = useState(true);
  const [refreshKey, setRefreshKey] = useState(0);

  const [reportRows, setReportRows] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [dayDrawer, setDayDrawer] = useState(null);
  const [chartRecord, setChartRecord] = useState(null);
  const [stageProject, setStageProject] = useState(null);
  const [collectionView, setCollectionView] = useState('projects');
  // Sales and the Monthly register load and filter their own data; they leave what Export CSV saves here.
  const exportRef = useRef(null);
  const showsSales = activeReportId === 'project-collections' && collectionView === 'sales';
  const showsRegister = activeReportId === 'monthly-register';
  const [savingDay, setSavingDay] = useState(false);
  const [attendanceSettings, setAttendanceSettings] = useState(DEFAULT_ATTENDANCE_SETTINGS);

  // The report drawers pre-fill timings from the same shift/rules the backend uses to classify a day.
  useEffect(() => {
    let cancelled = false;
    Promise.resolve(attendanceService.getAttendanceSettings())
      .then((settings) => {
        if (!cancelled && settings) setAttendanceSettings({ ...DEFAULT_ATTENDANCE_SETTINGS, ...settings });
      })
      .catch(() => {
        if (!cancelled) setAttendanceSettings(DEFAULT_ATTENDANCE_SETTINGS);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const monthOptions = useMemo(
    () =>
      Array.from({ length: 6 }, (_, index) => {
        const date = new Date();
        date.setDate(1);
        date.setMonth(date.getMonth() - index);
        return { value: toMonthValue(date), label: monthLabel(toMonthValue(date)) };
      }),
    []
  );

  const currentCategory = useMemo(
    () => REPORT_CATEGORIES.find((category) => category.items.some((item) => item.id === activeReportId)) || REPORT_CATEGORIES[0],
    [activeReportId]
  );

  const currentReportMeta = useMemo(
    () => currentCategory.items.find((item) => item.id === activeReportId) || currentCategory.items[0],
    [activeReportId, currentCategory]
  );

  const sortedRows = useMemo(() => {
    const rows = Array.isArray(reportRows) ? [...reportRows] : [];
    const filtered =
      selectedDept === 'ALL' ? rows : rows.filter((row) => !row.department || row.department === selectedDept);

    return filtered.sort((a, b) => {
      const label = (row) =>
        String(row.name || row.employeeName || row.employeeCode || row.projectName || row.title || row.agencyName || '');
      const left = label(a).localeCompare(label(b));
      return sortAsc ? left : -left;
    });
  }, [reportRows, selectedDept, sortAsc]);

  const reportPager = usePagination(sortedRows);

  const departmentOptions = useMemo(() => {
    const values = new Set((Array.isArray(reportRows) ? reportRows : []).map((row) => row.department).filter(Boolean));
    if (selectedDept !== 'ALL') values.add(selectedDept);
    return [
      { value: 'ALL', label: 'All departments' },
      ...Array.from(values)
        .sort((a, b) => String(a).localeCompare(String(b)))
        .map((value) => ({ value, label: value })),
    ];
  }, [reportRows, selectedDept]);

  useEffect(() => {
    if (!hasLiveData(activeReportId)) {
      setReportRows([]);
      setLoading(false);
      setError('');
      return undefined;
    }

    let cancelled = false;
    setLoading(true);
    setError('');

    let request;

    if (activeReportId === 'daily-attendance') {
      request = attendanceService.getDailyAttendance({ date: selectedDate, department: selectedDept });
    } else if (activeReportId === 'attendance-summary') {
      request = attendanceService.getAttendanceSummary({ month: selectedMonth, department: selectedDept });
    } else if (LIVE_REPORT_ENDPOINTS[activeReportId]) {
      const endpoint = LIVE_REPORT_ENDPOINTS[activeReportId];
      request = apiClient
        .get(endpoint)
        .then((rows) => (Array.isArray(rows) && rows.length > 0 ? rows : getLocalReportRows(activeReportId)))
        .catch(() => getLocalReportRows(activeReportId));
    } else if (isLocalReport(activeReportId)) {
      request = Promise.resolve(getLocalReportRows(activeReportId));
    } else if (activeReportId === 'project-portfolio') {
      request = projectService.getAllProjects();
    } else if (activeReportId === 'project-collections' || activeReportId === 'client-receipts') {
      request = apiClient.getAll('/payments/schedules/');
    } else if (activeReportId === 'labour-payouts') {
      request = apiClient.getAll('/payments/labour/');
    }

    Promise.resolve(request)
      .then((rows) => {
        if (!cancelled) setReportRows(Array.isArray(rows) ? rows : []);
      })
      .catch((cause) => {
        if (!cancelled) {
          setReportRows([]);
          setError(cause?.response?.data?.detail || cause?.message || 'Unable to load this report.');
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [activeReportId, selectedMonth, selectedDate, selectedDept, refreshKey]);

  const dayDrawerToken = dayDrawer?.token;

  useEffect(() => {
    if (!dayDrawer || dayDrawer.mode !== 'days') return undefined;

    let cancelled = false;
    setDayDrawer((previous) => (previous ? { ...previous, daysLoading: true, daysError: '' } : previous));

    Promise.resolve(
      attendanceService.getSummaryDays({
        userId: dayDrawer.userId,
        month: dayDrawer.month,
        category: dayDrawer.category,
      })
    )
      .then((days) => {
        if (!cancelled) {
          const loadedDays = Array.isArray(days) ? days : [];
          const edits = {};
          loadedDays.forEach((day) => {
            const status = normalizeStatusLabel(day.status);
            edits[day.date] = { status, ...timingDefaults(status, attendanceSettings, day), dirty: false };
          });
          setDayDrawer((previous) =>
            previous && previous.token === dayDrawerToken
              ? { ...previous, days: loadedDays, edits, daysLoading: false, timingError: '' }
              : previous
          );
        }
      })
      .catch((cause) => {
        if (!cancelled) {
          setDayDrawer((previous) =>
            previous && previous.token === dayDrawerToken
              ? {
                  ...previous,
                  days: [],
                  edits: {},
                  daysLoading: false,
                  daysError: cause?.response?.data?.detail || cause?.message || 'Unable to load days.',
                }
              : previous
          );
        }
      });

    return () => {
      cancelled = true;
    };
  }, [dayDrawerToken, attendanceSettings]);

  const handleExportCsv = () => {
    if (showsSales || showsRegister) {
      const file = exportRef.current?.();
      if (!file || !file.rows.length) {
        toast.info('No rows to export.');
        return;
      }
      downloadCsv(file.filename, file.headers, file.rows);
      toast.success(`${showsSales ? 'Sales' : currentReportMeta.label} exported to CSV`);
      return;
    }
    if (!hasLiveData(activeReportId)) {
      toast.info('This report has no live data source yet.');
      return;
    }
    if (!reportRows.length) {
      toast.info('No rows to export.');
      return;
    }

    if (activeReportId === 'attendance-summary') {
      downloadCsv(
        `attendance-summary-${selectedMonth}.csv`,
        [
          'Sr No',
          'Employee Code',
          'Full Name',
          'Department',
          'Present',
          'Late',
          'Half Day',
          'Overtime Hours',
          'Absent',
          'Unmarked Working Days',
          'Late Penalty',
          'Overtime Amount',
        ],
        sortedRows.map((row, index) => [
          index + 1,
          row.employeeCode,
          row.name,
          row.department,
          row.present,
          row.late,
          row.halfDay,
          row.overtime,
          row.absent,
          row.unmarked,
          row.latePenalty,
          row.overtimeAmount,
        ])
      );
    } else if (isProjectReport(activeReportId)) {
      const config = projectCsvConfig(activeReportId, reportRows);
      downloadCsv(config.filename, config.headers, config.rows);
    } else if (isPaymentReport(activeReportId)) {
      const config = paymentCsvConfig(activeReportId, reportRows);
      downloadCsv(config.filename, config.headers, config.rows);
    } else if (isLocalReport(activeReportId)) {
      const config = localReportCsvConfig(activeReportId, sortedRows);
      downloadCsv(config.filename, config.headers, config.rows);
    } else {
      downloadCsv(
        `daily-attendance-${selectedDate}.csv`,
        [
          'Sr No',
          'Employee Code',
          'Full Name',
          'Department',
          'Designation',
          'Status',
          'Shift',
          'Check In',
          'Check Out',
          'Hours Worked',
          'Overtime Hours',
        ],
        sortedRows.map((row, index) => [
          index + 1,
          row.employeeCode,
          row.name,
          row.department,
          row.designation,
          row.status,
          row.shift,
          row.checkIn,
          row.checkOut,
          row.hoursWorked,
          row.overtimeHrs,
        ])
      );
    }

    toast.success(`${currentReportMeta.label} exported to CSV`);
  };

  const openSummaryCell = (row, key) => {
    const metric = SUMMARY_METRICS[key];
    if (!metric || !row.userId) return;
    setDayDrawer({
      mode: 'days',
      token: ++drawerSequence.current,
      userId: row.userId,
      name: row.name,
      label: metric.label,
      category: metric.category,
      month: selectedMonth,
      days: [],
      edits: {},
      daysLoading: true,
      daysError: '',
      timingError: '',
    });
  };

  const openDailyStatus = (row) => {
    const status = normalizeStatusLabel(row.status);
    setDayDrawer({
      mode: 'day',
      token: ++drawerSequence.current,
      userId: row.id,
      row,
      name: row.name,
      status,
      ...timingDefaults(status, attendanceSettings, row),
      timingError: '',
    });
  };

  // A date of the Monthly register: the day opens with the times exactly as they are recorded.
  const openRegisterDay = (person, day) => {
    setDayDrawer({
      mode: 'day',
      token: ++drawerSequence.current,
      userId: person.userId,
      row: day,
      date: day.date,
      name: person.name,
      status: day.recordId ? normalizeStatusLabel(day.status) : 'Unmarked Working Days',
      checkInTime: day.checkIn || '',
      checkOutTime: day.checkOut || '',
      timingError: '',
    });
  };

  const chooseDailyStatus = (status) => {
    setDayDrawer((previous) =>
      previous
        ? {
            ...previous,
            status,
            ...timingDefaults(status, attendanceSettings, previous.row),
            timingError: '',
          }
        : previous
    );
  };

  const updateDayEdit = (date, patch) => {
    setDayDrawer((previous) => {
      if (!previous || previous.mode !== 'days') return previous;
      const current = previous.edits?.[date] || {};
      return {
        ...previous,
        edits: { ...previous.edits, [date]: { ...current, ...patch, dirty: true } },
        timingError: '',
      };
    });
  };

  const chooseDayStatus = (day, status) => {
    updateDayEdit(day.date, { status, ...timingDefaults(status, attendanceSettings, day), dirty: true });
  };

  const saveSummaryDays = () => {
    if (!dayDrawer || dayDrawer.mode !== 'days') return;

    const pending = Object.entries(dayDrawer.edits || {}).filter(([, edit]) => edit.dirty);
    if (!pending.length) {
      toast.info('No attendance changes to save.');
      return;
    }

    const invalid = pending.find(([date, edit]) => Boolean(timingError(edit)));
    if (invalid) {
      const message = `${formatDateLabel(invalid[0])}: ${timingError(invalid[1])}`;
      setDayDrawer((previous) => (previous ? { ...previous, timingError: message } : previous));
      toast.error(message);
      return;
    }

    const dayByDate = new Map((dayDrawer.days || []).map((day) => [day.date, day]));
    setSavingDay(true);
    Promise.all(
      pending.map(([date, edit]) => {
        const day = dayByDate.get(date);
        return Promise.resolve(
          attendanceService.setDayStatus({
            userId: dayDrawer.userId,
            date,
            recordId: day?.recordId,
            status: edit.status,
            checkInTime: edit.checkInTime,
            checkOutTime: edit.checkOutTime,
          })
        );
      })
    )
      .then(() => {
        toast.success(`Updated ${pending.length} attendance day${pending.length === 1 ? '' : 's'}`);
        setRefreshKey((value) => value + 1);
        setDayDrawer((previous) =>
          previous
            ? {
                ...previous,
                token: ++drawerSequence.current,
                edits: {},
                daysLoading: true,
                daysError: '',
                timingError: '',
              }
            : previous
        );
      })
      .catch((cause) => {
        toast.error(cause?.response?.data?.detail || cause?.message || 'Unable to update attendance.');
      })
      .finally(() => setSavingDay(false));
  };

  const saveDailyStatus = () => {
    if (!dayDrawer || dayDrawer.mode !== 'day') return;

    const invalid = timingError(dayDrawer);
    if (invalid) {
      setDayDrawer((previous) => (previous ? { ...previous, timingError: invalid } : previous));
      toast.error(invalid);
      return;
    }

    setSavingDay(true);
    Promise.resolve(
      attendanceService.setDayStatus({
        userId: dayDrawer.userId,
        date: dayDrawer.date || selectedDate,
        recordId: dayDrawer.row.recordId,
        status: dayDrawer.status,
        checkInTime: dayDrawer.checkInTime,
        checkOutTime: dayDrawer.checkOutTime,
      })
    )
      .then(() => {
        toast.success(`Updated attendance for ${dayDrawer.name}`);
        setRefreshKey((value) => value + 1);
        setDayDrawer(null);
      })
      .catch((cause) => {
        toast.error(cause?.response?.data?.detail || cause?.message || 'Unable to update attendance.');
      })
      .finally(() => setSavingDay(false));
  };

  // On phones the whole line (the name, e.g. "Unmarked Working Days", and the number) is one button, so tapping
  // either opens the same days drawer. On a laptop the cell shows just the number under the column heading.
  const renderMetricButton = (row, key, className, label = SUMMARY_METRICS[key].label) => (
    <button
      type="button"
      onClick={() => openSummaryCell(row, key)}
      className="group cursor-pointer max-md:-ml-3 max-md:flex max-md:w-screen max-md:max-w-[calc(100%+0.75rem)] max-md:items-center max-md:justify-between max-md:gap-3 max-md:text-left"
      title={`View ${SUMMARY_METRICS[key].label.toLowerCase()} days`}
    >
      <span className="text-[13px] text-muted-foreground group-hover:underline md:hidden">{label}</span>
      <span className={cn('font-mono font-semibold group-hover:underline', className)}>{row[key] ?? 0}</span>
    </button>
  );
  // the heading is not plain text, so the phone list does not repeat it beside the button above
  const metricHeader = (text) => <span>{text}</span>;

  const renderLoading = () => (
    <div className="flex min-h-[220px] flex-col items-center justify-center gap-2 text-muted-foreground">
      <Spinner size="lg" />
      <span className="text-xs font-medium">Loading report…</span>
    </div>
  );

  const renderError = () => (
    <div className="p-5">
      <Alert
        type="danger"
        title="Unable to load report"
        action={
          <Button variant="outline" size="sm" onClick={() => setRefreshKey((value) => value + 1)}>
            Retry
          </Button>
        }
      >
        {error}
      </Alert>
    </div>
  );

  const renderEmpty = () => (
    <div className="p-5">
      <EmptyState
        icon="folder"
        title={isAttendanceReport(activeReportId) ? 'No attendance records' : 'No report records'}
        description={
          isAttendanceReport(activeReportId)
            ? 'No rows matched the selected filters. Try another date, month or department.'
            : `No records were returned for ${currentReportMeta.label.toLowerCase()}.`
        }
      />
    </div>
  );

  const renderSummaryTable = () => (
    <Table
      variant="clean"
      keyField="userId"
      data={reportPager.paginatedItems}
      pagination={reportPager.pagination}
      columns={[
        { key: 'srNo', header: 'Sr No', align: 'center', cellClassName: 'font-mono text-muted-foreground', render: (_, __, index) => index + 1 },
        { key: 'employeeCode', header: 'Employee Code', cellClassName: 'font-mono text-muted-foreground' },
        { key: 'name', header: 'Full Name', cellClassName: 'font-semibold text-foreground' },
        { key: 'department', header: 'Department' },
        { key: 'present', header: metricHeader('Present'), align: 'center', render: (row) => renderMetricButton(row, 'present', 'text-success', 'Present') },
        { key: 'late', header: metricHeader('Late'), align: 'center', render: (row) => renderMetricButton(row, 'late', 'text-warning', 'Late') },
        { key: 'halfDay', header: metricHeader('Half Day'), align: 'center', render: (row) => renderMetricButton(row, 'halfDay', 'text-info', 'Half Day') },
        { key: 'overtime', header: metricHeader('Overtime (hrs)'), align: 'center', render: (row) => renderMetricButton(row, 'overtime', 'text-primary', 'Overtime (hrs)') },
        { key: 'absent', header: metricHeader('Absent'), align: 'center', render: (row) => renderMetricButton(row, 'absent', 'text-destructive', 'Absent') },
        { key: 'unmarked', header: metricHeader('Unmarked Working Days'), align: 'center', render: (row) => renderMetricButton(row, 'unmarked', 'text-muted-foreground', 'Unmarked Working Days') },
        { key: 'latePenalty', header: metricHeader('Late Penalty (₹)'), align: 'right', render: (row) => renderMetricButton(row, 'latePenalty', 'text-muted-foreground', 'Late Penalty (₹)') },
        { key: 'overtimeAmount', header: metricHeader('Overtime Amount (₹)'), align: 'right', render: (row) => renderMetricButton(row, 'overtimeAmount', 'text-success', 'Overtime Amount (₹)') },
      ]}
    />
  );

  const renderDailyTable = () => (
    <Table
      variant="clean"
      keyField="id"
      data={reportPager.paginatedItems}
      pagination={reportPager.pagination}
      columns={[
        { key: 'srNo', header: 'Sr No', cellClassName: 'font-mono text-muted-foreground', render: (_, __, index) => index + 1 },
        { key: 'employeeCode', header: 'Employee Code', cellClassName: 'font-mono text-muted-foreground' },
        { key: 'name', header: 'Full Name', cellClassName: 'font-medium text-foreground' },
        { key: 'department', header: 'Department' },
        { key: 'designation', header: 'Designation' },
        {
          key: 'status',
          header: 'Status',
          render: (row) => {
            const status = normalizeStatusLabel(row.status);
            return (
              <button
                type="button"
                onClick={() => openDailyStatus(row)}
                className={cn(
                  'inline-flex items-center rounded-full border px-3 py-1 text-xs font-semibold transition-all hover:scale-[1.02] cursor-pointer',
                  statusTone(status)
                )}
                title="Change status"
              >
                {status}
              </button>
            );
          },
        },
        { key: 'shift', header: 'Shift' },
        { key: 'checkIn', header: 'Check In', cellClassName: 'font-mono text-muted-foreground' },
        { key: 'checkOut', header: 'Check Out', cellClassName: 'font-mono text-muted-foreground' },
        { key: 'hoursWorked', header: 'Hours Worked', cellClassName: 'font-mono text-foreground', render: (row) => formatHours(row.hoursWorked) },
        { key: 'overtimeHrs', header: 'Overtime', cellClassName: 'font-mono text-foreground', render: (row) => formatHours(row.overtimeHrs) },
      ]}
    />
  );

  const renderProjectTable = (headers, rows, onRowClick) => (
    <ReportDataTable headers={headers} rows={rows} onRowClick={onRowClick} />
  );

  const renderPortfolioTable = () =>
    renderProjectTable(
      ['Project', 'Client', 'Status', 'Start date', 'Target date', 'Contract value', 'Progress', 'Stages'],
      reportRows.map((project) => {
        const stages = Array.isArray(project.stages) ? project.stages : [];
        const done = stages.filter((stage) => String(stage.status || '').toLowerCase().replace(/[_-]/g, ' ') === 'done').length;
        const progress = progressForStages(stages);
        return [
          project.name,
          project.clientName,
          <ReportStatusPill value={project.status} />,
          project.startDate,
          project.targetDate,
          formatMoney(project.totalCost),
          <div className="flex items-center gap-2">
            <div className="h-1.5 w-16 overflow-hidden rounded-full bg-muted">
              <div className="h-full rounded-full bg-primary" style={{ width: `${progress}%` }} />
            </div>
            <span className="font-mono text-foreground">{progress}%</span>
          </div>,
          <button
            type="button"
            onClick={(event) => {
              event.stopPropagation();
              setStageProject(project);
            }}
            title="See which stages are completed and which are left"
            className="cursor-pointer rounded-md bg-primary/10 px-2.5 py-1 font-mono font-semibold text-primary transition-colors hover:bg-primary/20"
          >
            {done}/{stages.length}
          </button>,
        ];
      })
    );

  const renderCollectionTable = () =>
    renderProjectTable(
      ['Project', 'Client', 'Contract value', 'Collected', 'Pending', 'Advance paid', 'Instalments', 'Overdue'],
      reportRows.map((row) => {
        const installments = Array.isArray(row.installments) ? row.installments : [];
        const overdue = installments.filter((item) => item.status === 'overdue').length;
        return [
          row.projectName,
          row.clientName,
          formatMoney(row.totalCost),
          formatMoney(row.totalPaid),
          <span className={cn('font-mono font-semibold', Number(row.totalPending) > 0 ? 'text-warning' : 'text-success')}>
            {formatMoney(row.totalPending)}
          </span>,
          formatMoney(row.advancePaid),
          installments.length,
          overdue > 0 ? <span className="font-mono font-semibold text-destructive">{overdue}</span> : '—',
        ];
      }),
      (index) => setChartRecord(reportRows[index] || null)
    );

  const renderClientReceiptsTable = () =>
    renderProjectTable(
      ['Project', 'Client', 'Instalment', 'Due date', 'Amount', 'Status', 'Paid', 'Paid date', 'Mode', 'Receipt'],
      installmentRowsFromSchedules(reportRows).map((row) => [
        row.projectName,
        row.clientName,
        row.title,
        row.dueDate,
        <span className="font-mono">{formatMoney(row.amount)}</span>,
        <ReportStatusPill value={row.status} />,
        <span className={cn('font-mono font-semibold', Number(row.paidAmount) > 0 ? 'text-success' : 'text-muted-foreground')}>
          {formatMoney(row.paidAmount)}
        </span>,
        row.paidDate,
        row.paymentMode,
        row.receiptNumber,
      ])
    );

  const renderLabourPayoutsTable = () =>
    renderProjectTable(
      ['Employee', 'Trade', 'Project', 'Wage type', 'Rate', 'Units', 'Amount', 'Status', 'Paid date', 'Voucher'],
      reportRows.map((row) => [
        row.employeeName,
        row.trade,
        row.projectName,
        titleCase(row.wageType),
        <span className="font-mono">{formatMoney(row.rate)}</span>,
        `${row.units ?? '—'}${row.unitLabel ? ` ${row.unitLabel}` : ''}`,
        <span className="font-mono font-semibold text-foreground">{formatMoney(row.amount)}</span>,
        <ReportStatusPill value={row.status} />,
        row.paidDate,
        row.voucherNumber,
      ])
    );

  const renderLeaveBalanceTable = () =>
    renderProjectTable(
      ['Employee', 'Code', 'Leave type', 'Accrued', 'Consumed', 'Remaining'],
      sortedRows.map((row) => [
        row.name,
        row.employeeCode,
        row.leaveType,
        row.accrued,
        row.consumed,
        <span
          className={cn(
            'font-mono font-semibold',
            Number(row.remaining) <= 3 ? 'text-warning' : 'text-foreground'
          )}
        >
          {row.remaining}
        </span>,
      ])
    );

  const renderSalaryAdvancesTable = () =>
    renderProjectTable(
      ['Employee', 'Code', 'Amount', 'Date', 'EMI plan', 'Deducted', 'Balance', 'Status'],
      sortedRows.map((row) => [
        row.name,
        row.employeeCode,
        <span className="font-mono">{formatMoney(row.amount)}</span>,
        row.date,
        `${row.emiMonths} × ${formatMoney(row.emiAmount)}`,
        <span className="font-mono text-foreground">{formatMoney(row.deducted)}</span>,
        <span className="font-mono text-foreground">{formatMoney(row.balance)}</span>,
        <ReportStatusPill value={row.status} />,
      ])
    );

  const renderPaymentSheetTable = () =>
    renderProjectTable(
      ['Employee', 'Department', 'Designation', 'Gross', 'Deductions', 'Net pay'],
      sortedRows.map((row) => [
        row.name,
        row.department,
        row.designation,
        <span className="font-mono">{formatMoney(row.gross)}</span>,
        <span className="font-mono text-warning">{formatMoney(row.deductions)}</span>,
        <span className="font-mono font-semibold text-foreground">{formatMoney(row.net)}</span>,
      ])
    );

  const renderCostTable = () =>
    renderProjectTable(
      ['Department', 'Employees', 'Gross', 'Total cost'],
      sortedRows.map((row) => [
        row.name,
        row.employees,
        <span className="font-mono">{formatMoney(row.gross)}</span>,
        <span className="font-mono font-semibold text-foreground">{formatMoney(row.totalCost)}</span>,
      ])
    );

  const renderReportShell = (content) => (
    <div className="overflow-hidden rounded-lg border border-border bg-card">{content}</div>
  );

  const renderLiveReport = () => {
    let table;

    if (loading) return renderReportShell(renderLoading());
    if (error) return renderReportShell(renderError());
    if (!reportRows.length) return renderReportShell(renderEmpty());

    if (activeReportId === 'attendance-summary') table = renderSummaryTable();
    else if (activeReportId === 'daily-attendance') table = renderDailyTable();
    else if (activeReportId === 'project-portfolio') table = renderPortfolioTable();
    else if (activeReportId === 'project-collections') table = renderCollectionTable();
    else if (activeReportId === 'leave-balance') table = renderLeaveBalanceTable();
    else if (activeReportId === 'salary-advances') table = renderSalaryAdvancesTable();
    else if (activeReportId === 'payment-sheet') table = renderPaymentSheetTable();
    else if (activeReportId === 'dept-cost') table = renderCostTable();
    else if (activeReportId === 'client-receipts') table = renderClientReceiptsTable();
    else if (activeReportId === 'labour-payouts') table = renderLabourPayoutsTable();

    return renderReportShell(table);
  };

  return (
    <div className="grid gap-4 pb-12 animate-fadeIn">
      <PageHeader
        title="Reports"
        subtitle="Pick a report on the left. Every table can be exported to CSV."
        className="mb-0"
        actions={
          <div className="flex items-center gap-2">
            <Button variant="outline" size="sm" onClick={handleExportCsv} className="h-8">
              <DownloadIcon className="size-3.5" />
              Export CSV
            </Button>
          </div>
        }
      />

      <div className="grid gap-6 lg:grid-cols-[15rem_minmax(0,1fr)]">
        {/* Mobile report picker */}
        <div className="lg:hidden">
          <Select
            aria-label="Select report"
            value={activeReportId}
            onChange={(event) => setActiveReportId(event.target.value)}
            options={REPORT_CATEGORIES.flatMap((category) =>
              category.items.map((item) => ({
                value: item.id,
                label: `${category.title} — ${item.label}`,
              }))
            )}
          />
        </div>

        {/* Grouped report navigation */}
        <nav
          ref={reportNavRef}
          aria-label="Reports"
          onKeyDown={handleReportNavKeyDown}
          className="hidden content-start gap-5 lg:grid"
        >
          {REPORT_CATEGORIES.map((category) => (
            <div key={category.key} className="grid gap-0.5">
              <p className="mb-1 px-2.5 text-[11px] font-medium uppercase tracking-wider text-muted-foreground/80">
                {category.title}
              </p>
              {category.items.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  data-report={item.id}
                  aria-current={item.id === activeReportId ? 'page' : undefined}
                  onClick={() => setActiveReportId(item.id)}
                  className={cn(
                    'flex h-8 cursor-pointer items-center rounded-md px-2.5 text-left text-[13px] font-medium outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring/40',
                    item.id === activeReportId
                      ? 'bg-accent text-accent-foreground'
                      : 'text-muted-foreground hover:bg-secondary hover:text-foreground'
                  )}
                >
                  {item.label}
                </button>
              ))}
            </div>
          ))}
        </nav>

        <div className="min-w-0 space-y-3">
          <div>
            <h2 className="text-base font-semibold text-foreground">{currentReportMeta.label}</h2>
            <p className="mt-0.5 text-xs text-muted-foreground">
              {currentReportMeta.desc}
              {activeReportId === 'project-collections' && !showsSales && ' Click a project for its details.'}
              {activeReportId === 'project-portfolio' && ' Click the stages number to see what is completed and what is left.'}
            </p>
          </div>

          {activeReportId === 'project-collections' && (
            <Tabs
              tabs={[{ id: 'projects', label: 'By project' }, { id: 'sales', label: 'Sales' }]}
              activeTab={collectionView}
              onChange={setCollectionView}
            />
          )}

          {showsSales ? (
            <SalesReport exportRef={exportRef} />
          ) : showsRegister ? (
            <MonthlyRegister monthOptions={monthOptions} refreshKey={refreshKey} onPickDay={openRegisterDay} exportRef={exportRef} />
          ) : (
            <>
              <DataToolbar
                variant="clean"
                layout="inline"
                totalCount={sortedRows.length}
                filters={
                  <>
                    {activeReportId === 'daily-attendance' && (
                      <Input
                        type="date"
                        aria-label="Date filter"
                        value={selectedDate}
                        onChange={(event) => setSelectedDate(event.target.value)}
                        className="h-9 w-40 text-xs"
                      />
                    )}

                    {activeReportId === 'attendance-summary' && (
                      <div className="w-44">
                        <Select
                          aria-label="Month filter"
                          value={selectedMonth}
                          onChange={(event) => setSelectedMonth(event.target.value)}
                          options={monthOptions}
                          className="h-9 text-xs"
                        />
                      </div>
                    )}

                    {supportsDepartmentFilter(activeReportId) && (
                      <div className="w-44">
                        <Select
                          aria-label="Department filter"
                          value={selectedDept}
                          onChange={(event) => setSelectedDept(event.target.value)}
                          options={departmentOptions}
                          className="h-9 text-xs"
                        />
                      </div>
                    )}

                    <button
                      type="button"
                      onClick={() => setSortAsc((value) => !value)}
                      title="Toggle sort order"
                      aria-label="Toggle sort order"
                      className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-border bg-card text-muted-foreground transition-colors hover:bg-muted hover:text-foreground cursor-pointer"
                    >
                      <ArrowUpDownIcon className="size-3.5" />
                    </button>
                  </>
                }
              />

              {renderLiveReport()}
            </>
          )}
        </div>
      </div>

      <StageProgressDrawer project={stageProject} onClose={() => setStageProject(null)} />
      <CollectionChartsDrawer record={chartRecord} onClose={() => setChartRecord(null)} />

      <Drawer
        isOpen={Boolean(dayDrawer)}
        onClose={() => setDayDrawer(null)}
        title={dayDrawer?.mode === 'days' ? 'Edit attendance days' : 'Mark attendance'}
        subtitle={
          dayDrawer?.mode === 'days'
            ? `${dayDrawer.name} · ${monthLabel(dayDrawer.month)} · ${dayDrawer.label}`
            : `${dayDrawer?.name || ''} · ${formatDateLabel(dayDrawer?.date || selectedDate)}`
        }
        placement="right"
        size="md"
        footer={
          dayDrawer ? (
            <>
              <button
                type="button"
                onClick={() => setDayDrawer(null)}
                className="px-5 py-2.5 rounded-xl border border-border bg-card text-xs font-semibold text-foreground hover:bg-muted transition-colors cursor-pointer"
              >
                {dayDrawer.mode === 'days' ? 'Close' : 'Cancel'}
              </button>
              <button
                type="button"
                onClick={dayDrawer.mode === 'days' ? saveSummaryDays : saveDailyStatus}
                disabled={
                  savingDay ||
                  (dayDrawer.mode === 'days' &&
                    !Object.values(dayDrawer.edits || {}).some((edit) => edit.dirty))
                }
                className="px-5 py-2.5 rounded-xl bg-primary text-primary-foreground text-xs font-bold hover:opacity-90 transition-opacity cursor-pointer disabled:opacity-50"
              >
                {savingDay
                  ? 'Saving…'
                  : dayDrawer.mode === 'days'
                    ? `Save changes${
                        Object.values(dayDrawer.edits || {}).some((edit) => edit.dirty)
                          ? ` (${Object.values(dayDrawer.edits).filter((edit) => edit.dirty).length})`
                          : ''
                      }`
                    : 'Save'}
              </button>
            </>
          ) : null
        }
      >
        <div className="space-y-3 py-1">
          {dayDrawer?.timingError && (
            <Alert type="danger" title="Check the attendance timings">
              {dayDrawer.timingError}
            </Alert>
          )}

          {dayDrawer?.mode === 'days' && (
            <>
              {dayDrawer.daysLoading ? (
                <div className="flex items-center justify-center py-8 text-muted-foreground">
                  <Spinner size="lg" />
                </div>
              ) : dayDrawer.daysError ? (
                <Alert type="danger" title="Unable to load days">
                  {dayDrawer.daysError}
                </Alert>
              ) : !dayDrawer.days?.length ? (
                <EmptyState icon="folder" title="No days found" description="There are no days behind this number." />
              ) : (
                dayDrawer.days.map((day) => {
                  const editor = dayDrawer.edits?.[day.date] || {
                    status: normalizeStatusLabel(day.status),
                    ...timingDefaults(normalizeStatusLabel(day.status), attendanceSettings, day),
                    dirty: false,
                  };
                  return (
                    <div
                      key={`${day.date}-${day.recordId || 'new'}`}
                      className={cn(
                        'rounded-lg border bg-card p-3 space-y-3',
                        editor.dirty ? 'border-primary/40 bg-primary/5' : 'border-border'
                      )}
                    >
                      <div className="flex items-center justify-between gap-3">
                        <span className="text-xs font-semibold text-foreground">{formatDateLabel(day.date)}</span>
                        <span className="text-[11px] font-mono text-muted-foreground">
                          {day.checkIn || '—'} → {day.checkOut || '—'}
                        </span>
                      </div>
                      <Select
                        aria-label={`Status for ${formatDateLabel(day.date)}`}
                        value={editor.status}
                        onChange={(event) => chooseDayStatus(day, event.target.value)}
                        options={DAY_STATUS_OPTIONS}
                        disabled={savingDay}
                        className="h-9 text-xs"
                      />
                      {renderTimingFields(
                        editor,
                        (field, value) => updateDayEdit(day.date, { [field]: value }),
                        savingDay
                      )}
                      {editor.dirty && (
                        <span className="text-[10px] font-semibold uppercase tracking-wide text-primary">
                          Unsaved change
                        </span>
                      )}
                    </div>
                  );
                })
              )}
            </>
          )}

          {dayDrawer?.mode === 'day' && (
            <div className="space-y-3 py-1">
              <div className="space-y-2">
                <label className="text-xs font-semibold text-muted-foreground block">Status</label>
                <Select
                  aria-label="Attendance status"
                  value={dayDrawer.status}
                  onChange={(event) => chooseDailyStatus(event.target.value)}
                  options={DAY_STATUS_OPTIONS}
                  disabled={savingDay}
                  className="h-9 text-xs"
                />
              </div>
              {renderTimingFields(
                dayDrawer,
                (field, value) =>
                  setDayDrawer((previous) => (previous ? { ...previous, [field]: value, timingError: '' } : previous)),
                savingDay
              )}
              <p className="text-xs text-muted-foreground">
                Choose “Not marked” to remove the attendance record for this date.
              </p>
            </div>
          )}
        </div>
      </Drawer>
    </div>
  );
}

export default ReportsPage;
