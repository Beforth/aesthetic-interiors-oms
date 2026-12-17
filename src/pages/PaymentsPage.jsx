'use client';

import React, { useState, useMemo, useEffect, useRef } from 'react';
import { useLocation } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { ROLES } from '../config/roles';
import { formatCurrency, formatDate } from '../utils/formatters';
import { numericOnChange } from '../utils/numberInput';
import { isDebug } from '../config/env';
import { agencyService } from '../services/agencyService';
import paymentService, { initialPaymentSettings } from '../services/paymentService';
import { cn } from '../lib/utils';

// BefUI Components strictly adhering to design.md tokens
import PageHeader from '../components/ui/PageHeader';
import Avatar from '../components/ui/Avatar';
import Input from '../components/ui/Input';
import Button from '../components/ui/Button';
import Modal from '../components/ui/Modal';
import Drawer from '../components/ui/Drawer';
import ConfirmDialog from '../components/ui/ConfirmDialog';
import DataToolbar from '../components/ui/DataToolbar';
import StatCard from '../components/ui/StatCard';
import Table from '../components/ui/Table';
import Select from '../components/ui/Select';
import { Badge } from '../components/ui/Badge';

// BefUI Icons strictly from '@/components/ui/icons'
import {
  Building2Icon,
  ReceiptIcon,
  SaveIcon,
  PlusIcon,
  SearchIcon,
  CheckIcon,
  EyeIcon,
  EditIcon,
  CameraIcon,
  TrashIcon,
  DownloadIcon,
  XIcon,
  ArrowLeftIcon,
  PrinterIcon,
} from '../components/ui/icons';
import DateInput from '../components/ui/DateInput';
import MoneyInput from '../components/ui/MoneyInput';
import NumberInput from '../components/ui/NumberInput';
import SelectField from '../components/ui/SelectField';
import StepperInput from '../components/ui/StepperInput';
import FileDrop from '../components/ui/FileDrop';
import { BillFormModal, LabourFormModal } from '../components/domain/PayoutForms';
import ClientPaymentDrawer, { ClientStatusBadge, PaymentLines } from '../components/domain/ClientPaymentDrawer';
import LabourPayoutsPanel from '../components/domain/LabourPayoutsPanel';
import Tabs from '../components/ui/Tabs';
import { projectService } from '../services/projectService';
import FormDraft, { clearDraft, useDraftOpener } from '../components/domain/FormDraft';

export function PaymentsPage({ mode }) {
  const { currentUser } = useAuth();
  const toast = useToast();
  const toastRef = useRef(toast);
  const location = useLocation();
  const [deleteTarget, setDeleteTarget] = useState(null);

  useEffect(() => {
    toastRef.current = toast;
  }, [toast]);

  // Determine view mode directly from route & prop: 'received' | 'pay' | 'settings'
  const currentView = useMemo(() => {
    if (mode === 'settings' || location.pathname.includes('/payments/settings')) return 'settings';
    if (mode === 'pay' || location.pathname.includes('/payments/pay')) return 'pay';
    return 'received';
  }, [mode, location.pathname]);

  // Payment Configuration Settings State (the service owns the local fallback)
  // Shown only once loaded: the sample bank details must never appear on a live receipt.
  const [paymentSettings, setPaymentSettings] = useState(() => (isDebug() ? initialPaymentSettings : {}));

  const handleSavePaymentSettings = async (e) => {
    e.preventDefault();
    try {
      const saved = await paymentService.saveSettings(paymentSettings);
      if (saved) setPaymentSettings(saved);
      toast.success('Payment settings saved successfully!');
    } catch (err) {
      toast.error(err?.message || 'Failed to save payment settings');
    }
  };

  const isManagerOrAdmin =
    currentUser?.role === ROLES.ADMIN ||
    currentUser?.role === 'owner' ||
    currentUser?.role === ROLES.MANAGER ||
    currentUser?.role === 'admin';

  // ---------------------------------------------------------------------------
  // 1. CLIENT PAYMENT SCHEDULES STATE (Received Mode)
  // ---------------------------------------------------------------------------
  const [schedules, setSchedules] = useState([]);

  const refreshSchedules = async () => {
    const rows = await paymentService.getSchedules();
    setSchedules(Array.isArray(rows) ? rows : []);
    return rows;
  };

  // Selected site filter ('all' or specific projectId)
  // Opened from a project (`?project=12`): start filtered to that project.
  const projectFromLink = useMemo(() => {
    const raw = new URLSearchParams(location.search).get('project');
    return raw && /^\d+$/.test(raw) ? `P${Number(raw)}` : 'all';
  }, [location.search]);
  const [selectedProjectId, setSelectedProjectId] = useState(projectFromLink);

  const currentSchedule = useMemo(() => {
    if (selectedProjectId === 'all') return schedules[0] || null;
    return schedules.find((s) => s.projectId === selectedProjectId) || schedules[0] || null;
  }, [schedules, selectedProjectId]);

  // Filters for Received Table
  const [clientSearch, setClientSearch] = useState('');
  const [clientStatusFilter, setClientStatusFilter] = useState('all');
  const [clientMethodFilter, setClientMethodFilter] = useState('all');
  const [clientSort, setClientSort] = useState('due_asc');
  const [clientPage, setClientPage] = useState(1);
  const [clientRowsPerPage, setClientRowsPerPage] = useState(10);

  // Flattened installments across all projects
  const allClientPayments = useMemo(() => {
    const list = [];
    schedules.forEach((s) => {
      (s.installments || []).forEach((inst, idx) => {
        list.push({
          ...inst,
          id: inst.id || `${s.projectId}-inst-${idx + 1}`,
          projectId: s.projectId,
          projectName: s.projectName,
          clientName: s.clientName,
          clientEmail: s.clientEmail,
          clientPhone: s.clientPhone,
          projectTotalCost: s.totalCost,
        });
      });
    });
    return list;
  }, [schedules]);

  // Overall statistics across all client projects
  const overallClientStats = useMemo(() => {
    let totalBudget = 0;
    let totalCollected = 0;
    schedules.forEach((s) => {
      totalBudget += s.totalCost || 0;
      // part payments count too: what is collected is what the client has actually paid
      (s.installments || []).forEach((inst) => {
        totalCollected += Number(inst.paidAmount || 0);
      });
    });
    return {
      totalBudget,
      totalCollected,
      totalPending: Math.max(0, totalBudget - totalCollected),
      projectsCount: schedules.length,
    };
  }, [schedules]);

  // Filtered client payments
  const filteredClientPayments = useMemo(() => {
    let list = allClientPayments.filter((item) => {
      if (selectedProjectId !== 'all' && item.projectId !== selectedProjectId) return false;
      if (clientStatusFilter !== 'all' && item.status !== clientStatusFilter) return false;
      if (clientMethodFilter !== 'all') {
        const mode = (item.paymentMode || '').toLowerCase();
        if (!mode.includes(clientMethodFilter.toLowerCase())) return false;
      }
      if (clientSearch.trim()) {
        const q = clientSearch.toLowerCase();
        const matchTitle = (item.title || '').toLowerCase().includes(q);
        const matchProj = (item.projectName || '').toLowerCase().includes(q);
        const matchClient = (item.clientName || '').toLowerCase().includes(q);
        const matchMode = (item.paymentMode || '').toLowerCase().includes(q);
        const matchReceipt = (item.receiptNumber || '').toLowerCase().includes(q);
        const matchAmount = String(item.amount || '').includes(q);
        if (!matchTitle && !matchProj && !matchClient && !matchMode && !matchReceipt && !matchAmount) {
          return false;
        }
      }
      return true;
    });

    list.sort((a, b) => {
      if (clientSort === 'due_desc') return (b.dueDate || '').localeCompare(a.dueDate || '');
      if (clientSort === 'amount_desc') return (b.amount || 0) - (a.amount || 0);
      if (clientSort === 'amount_asc') return (a.amount || 0) - (b.amount || 0);
      if (clientSort === 'client_asc') return (a.clientName || '').localeCompare(b.clientName || '');
      return (a.dueDate || '').localeCompare(b.dueDate || '');
    });

    return list;
  }, [allClientPayments, selectedProjectId, clientStatusFilter, clientMethodFilter, clientSearch, clientSort]);

  // Counts for status tabs
  const clientStatusCounts = useMemo(() => {
    const base = selectedProjectId === 'all'
      ? allClientPayments
      : allClientPayments.filter((item) => item.projectId === selectedProjectId);
    return {
      all: base.length,
      paid: base.filter((i) => i.status === 'paid').length,
      partially_paid: base.filter((i) => i.status === 'partially_paid').length,
      pending: base.filter((i) => i.status === 'pending').length,
      overdue: base.filter((i) => i.status === 'overdue').length,
    };
  }, [allClientPayments, selectedProjectId]);

  // Paginated client payments
  const paginatedClientPayments = useMemo(() => {
    const start = (clientPage - 1) * clientRowsPerPage;
    return filteredClientPayments.slice(start, start + clientRowsPerPage);
  }, [filteredClientPayments, clientPage, clientRowsPerPage]);

  const clientTotalPages = Math.ceil(filteredClientPayments.length / clientRowsPerPage) || 1;

  const handleExportClientCSV = () => {
    const headers = ['Project Name', 'Client Name', 'Installment', 'Amount', 'Paid Amount', 'Due Date', 'Status', 'Payment Mode', 'Receipt No'];
    const rows = filteredClientPayments.map((item) => [
      `"${item.projectName}"`,
      `"${item.clientName}"`,
      `"${item.title || ''}"`,
      item.amount || 0,
      item.paidAmount || 0,
      item.dueDate || '',
      item.status || '',
      `"${item.paymentMode || ''}"`,
      `"${item.receiptNumber || ''}"`,
    ]);
    const csvContent = 'data:text/csv;charset=utf-8,' + [headers.join(','), ...rows.map((e) => e.join(','))].join('\n');
    const encodedUri = encodeURI(csvContent);
    const link = document.createElement('a');
    link.setAttribute('href', encodedUri);
    link.setAttribute('download', `client_payments_${new Date().toISOString().split('T')[0]}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    toast.success(`Exported ${filteredClientPayments.length} client payment records`);
  };

  // ---------------------------------------------------------------------------
  // 2. AGENCY PAYOUTS STATE (Pay Mode)
  // ---------------------------------------------------------------------------
  const [agencyPayouts, setAgencyPayouts] = useState([]);
  const [agencyList, setAgencyList] = useState([]);
  const [allProjects, setAllProjects] = useState([]);
  // Pay is split by who is paid: agencies (stage work), vendors (material) and labour (employees)
  const [payTab, setPayTab] = useState(() => {
    const view = new URLSearchParams(location.search).get('view');
    return ['agency', 'vendor', 'labour'].includes(view) ? view : 'agency';
  });
  const tabPayouts = useMemo(
    () => agencyPayouts.filter((item) => (item.agencyKind || 'agency') === payTab),
    [agencyPayouts, payTab]
  );
  // The bill money is being paid against, and what is being paid
  const [payingBill, setPayingBill] = useState(null);
  const [billPayment, setBillPayment] = useState({ amount: '', paymentDate: '', paymentMode: 'Bank Transfer' });

  const refreshAgencyPayouts = async () => {
    const rows = await paymentService.getAgencyPayouts();
    setAgencyPayouts(Array.isArray(rows) ? rows : []);
    return rows;
  };

  // Load payment data once on mount: real records only in live mode (sample data is for debug mode).
  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const [settings, scheduleRows, payoutRows] = await Promise.all([
          paymentService.getSettings(),
          paymentService.getSchedules(),
          paymentService.getAgencyPayouts(),
        ]);
        if (!active) return;
        if (settings) setPaymentSettings(settings);
        if (Array.isArray(scheduleRows)) setSchedules(scheduleRows);
        if (Array.isArray(payoutRows)) setAgencyPayouts(payoutRows);
        const agencyRows = await agencyService.getAllAgencies().catch(() => []);
        if (active) setAgencyList(agencyRows || []);
        const projectRows = await Promise.resolve(projectService.getAllProjects()).catch(() => []);
        if (active) setAllProjects(Array.isArray(projectRows) ? projectRows : []);
      } catch (err) {
        if (active) toastRef.current.error(err?.message || 'Failed to load payment data');
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  // Agency Filters
  const [agencySearch, setAgencySearch] = useState('');
  const [agencyStatusFilter, setAgencyStatusFilter] = useState('all');
  const [agencyProjectFilter, setAgencyProjectFilter] = useState(projectFromLink);
  const [agencyMethodFilter, setAgencyMethodFilter] = useState('all');
  const [agencySort, setAgencySort] = useState('newest');
  const [agencyPage, setAgencyPage] = useState(1);
  const [agencyRowsPerPage, setAgencyRowsPerPage] = useState(10);

  const filteredAgencyPayouts = useMemo(() => {
    const list = tabPayouts.filter((item) => {
      if (agencyProjectFilter !== 'all' && item.projectId !== agencyProjectFilter) return false;
      if (agencyStatusFilter !== 'all' && item.status !== agencyStatusFilter) return false;
      if (agencyMethodFilter !== 'all') {
        const mode = (item.paymentMode || '').toLowerCase();
        if (!mode.includes(agencyMethodFilter.toLowerCase())) return false;
      }
      if (agencySearch.trim()) {
        const q = agencySearch.toLowerCase();
        const matchName = (item.agencyName || '').toLowerCase().includes(q);
        const matchTrade = (item.trade || '').toLowerCase().includes(q);
        const matchInv = (item.invoiceNumber || '').toLowerCase().includes(q);
        const matchProj = (item.projectName || '').toLowerCase().includes(q);
        if (!matchName && !matchTrade && !matchInv && !matchProj) return false;
      }
      return true;
    });

    list.sort((a, b) => {
      if (agencySort === 'bill_desc') return (b.billAmount || 0) - (a.billAmount || 0);
      if (agencySort === 'due_desc') return (b.pendingBalance || 0) - (a.pendingBalance || 0);
      if (agencySort === 'name_asc') return (a.agencyName || '').localeCompare(b.agencyName || '');
      if (agencySort === 'oldest') return (a.paymentDate || '').localeCompare(b.paymentDate || '');
      return (b.paymentDate || '').localeCompare(a.paymentDate || '');
    });

    return list;
  }, [tabPayouts, agencyProjectFilter, agencyStatusFilter, agencyMethodFilter, agencySearch, agencySort]);

  const agencyTotals = useMemo(() => {
    const totalBilled = tabPayouts.reduce((sum, item) => sum + (item.billAmount || 0), 0);
    const totalCleared = tabPayouts.reduce((sum, item) => sum + (item.paidAmount || 0), 0);
    const totalDue = Math.max(0, totalBilled - totalCleared);
    const activeAgencies = new Set(tabPayouts.map((a) => a.agencyName)).size;
    return { totalBilled, totalCleared, totalDue, activeAgencies };
  }, [tabPayouts]);

  const agencyStatusCounts = useMemo(() => ({
    all: tabPayouts.length,
    paid: tabPayouts.filter((a) => a.status === 'paid').length,
    partially_paid: tabPayouts.filter((a) => a.status === 'partially_paid').length,
    pending: tabPayouts.filter((a) => a.status === 'pending').length,
  }), [tabPayouts]);

  const paginatedAgencyPayouts = useMemo(() => {
    const start = (agencyPage - 1) * agencyRowsPerPage;
    return filteredAgencyPayouts.slice(start, start + agencyRowsPerPage);
  }, [filteredAgencyPayouts, agencyPage, agencyRowsPerPage]);

  const agencyTotalPages = Math.ceil(filteredAgencyPayouts.length / agencyRowsPerPage) || 1;

  const handleDeleteAgencyPayout = (id) => setDeleteTarget({ id });

  const confirmDeleteAgencyPayout = async () => {
    if (!deleteTarget) return;
    try {
      await paymentService.deleteAgencyPayout(deleteTarget.id);
      await refreshAgencyPayouts();
      toast.success('Agency bill record deleted');
    } catch (err) {
      toast.error(err?.message || 'Failed to delete agency bill record');
    }
    setDeleteTarget(null);
  };

  const openBillPayment = (bill) => {
    setPayingBill(bill);
    setBillPayment({
      amount: String(bill.pendingBalance),
      paymentDate: new Date().toLocaleDateString('en-CA'),
      paymentMode: 'Bank Transfer',
    });
  };

  const handlePayBill = async (e) => {
    e.preventDefault();
    if (!Number(billPayment.amount)) return;
    try {
      await paymentService.payAgencyPayout(payingBill.id, billPayment);
      await refreshAgencyPayouts();
      clearDraft(`pay-agency-bill-${payingBill.id}`);
      toast.success(`Payment to ${payingBill.agencyName} recorded`);
      setPayingBill(null);
    } catch (err) {
      toast.error(err?.message || 'Failed to record the payment');
    }
  };

  const handleOpenAgencyPayment = () => {
    if (payTab === 'labour') setLabourFormOpen(true);
    else setBillFormKind(payTab);
  };

  const handleExportAgencyCSV = () => {
    const headers = ['Agency Name', 'Trade', 'Project Site', 'Invoice No', 'Bill Amount', 'Paid Amount', 'Due Balance', 'Status', 'Date'];
    const rows = filteredAgencyPayouts.map((a) => [
      `"${a.agencyName}"`,
      `"${a.trade}"`,
      `"${a.projectName}"`,
      `"${a.invoiceNumber}"`,
      a.billAmount,
      a.paidAmount,
      a.pendingBalance,
      a.status,
      a.paymentDate,
    ]);
    const csvContent = 'data:text/csv;charset=utf-8,' + [headers.join(','), ...rows.map((e) => e.join(','))].join('\n');
    const encodedUri = encodeURI(csvContent);
    const link = document.createElement('a');
    link.setAttribute('href', encodedUri);
    link.setAttribute('download', `agency_bills_${new Date().toISOString().split('T')[0]}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    toast.success(`Exported ${filteredAgencyPayouts.length} agency records`);
  };

  // 3. CLIENT INSTALLMENT DETAILS, RECORDING PAYMENTS AND EDITING THE SCHEDULE (Received mode)
  // ---------------------------------------------------------------------------
  const [isPaymentModalOpen, setIsPaymentModalOpen] = useState(false);
  const [previewImageModal, setPreviewImageModal] = useState(null);
  const [viewingReceipt, setViewingReceipt] = useState(null);
  // The installment whose details are open (clicking a row), or 'pick' when "Record Payment" asks which one was paid
  const [detailId, setDetailId] = useState(null);
  const [savingPlan, setSavingPlan] = useState(false);

  const detailItem = detailId && detailId !== 'pick'
    ? allClientPayments.find((item) => item.id === detailId) || null
    : null;
  const detailSchedule = detailItem ? schedules.find((s) => s.projectId === detailItem.projectId) || null : null;
  const unpaidChoices = useMemo(
    () => allClientPayments
      .filter((item) => item.status !== 'paid')
      .filter((item) => selectedProjectId === 'all' || item.projectId === selectedProjectId),
    [allClientPayments, selectedProjectId]
  );

  const openClientReceipt = (item) => setViewingReceipt({ ...item, variant: 'receipt' });

  const [paymentForm, setPaymentForm] = useState({
    projectId: '',
    projectName: '',
    clientName: '',
    totalCost: '',
    advancePercentage: 10,
    installmentsCount: 1,
    hasPayments: false,
    installments: [],
  });

  const dueIn = (days) => new Date(Date.now() + days * 86400000).toLocaleDateString('en-CA');
  const rowKeyRef = useRef(0);
  const newKey = () => `new-${Date.now()}-${(rowKeyRef.current += 1)}`;

  /**
   * An advance (advance % of the contract) plus `count` equal installments for the rest; the amounts always add up to
   * the contract. Titles and dates already typed in are kept by position.
   */
  const splitSchedule = (cost, advPct, count, existing = []) => {
    const total = Math.max(0, Number(cost) || 0);
    const pct = Math.max(0, Math.min(100, Number(advPct) || 0));
    const advance = Math.round((total * pct) / 100);
    const rest = Math.max(0, total - advance);
    const n = Math.max(1, Math.min(12, parseInt(count, 10) || 1));
    const each = Math.floor(rest / n);
    const rows = [];
    if (pct > 0) {
      rows.push({ title: `Booking Advance (${pct}%)`, amount: advance, dueDate: dueIn(7) });
    }
    for (let i = 0; i < n; i += 1) {
      rows.push({
        title: `Installment ${i + 1}`,
        amount: i === n - 1 ? total - advance - each * (n - 1) : each,
        dueDate: dueIn((i + 1) * 20),
      });
    }
    return rows.map((row, i) => {
      const old = existing[i];
      const keepTitle = old && old.title && !/^(Installment \d+|Booking Advance \(.*\))$/.test(old.title);
      return {
        key: old?.key || newKey(),
        id: old?.id || null,
        title: keepTitle ? old.title : row.title,
        amount: row.amount,
        dueDate: old?.dueDate || row.dueDate,
        paidAmount: 0,
        status: 'pending',
        payments: [],
      };
    });
  };

  // Open the schedule editor for a project: its installments as they are, or a fresh split when it has none yet
  const handleOpenPaymentModal = (targetSchedule = null) => {
    const schedule = targetSchedule || currentSchedule || schedules[0];
    const totalCost = schedule?.totalCost || 0;
    const advPct = Number(paymentSettings?.defaultAdvancePercent) || 10;
    const existing = (schedule?.installments || []).map((inst) => ({
      key: String(inst.id),
      id: inst.id,
      title: inst.title,
      amount: inst.amount,
      dueDate: inst.dueDate,
      paidAmount: inst.paidAmount || 0,
      status: inst.status,
      payments: inst.payments || [],
    }));
    const installments = existing.length ? existing : splitSchedule(totalCost, advPct, 1);
    setPaymentForm({
      projectId: schedule?.projectId || '',
      projectName: schedule?.projectName || '',
      clientName: schedule?.clientName || '',
      totalCost,
      advancePercentage: advPct,
      installmentsCount: Math.max(1, installments.length - (advPct > 0 && !existing.length ? 1 : 0)),
      hasPayments: existing.some((inst) => inst.paidAmount > 0),
      installments,
    });
    setIsPaymentModalOpen(true);
  };

  const handleEditScheduleFor = (projectId) => {
    setDetailId(null);
    handleOpenPaymentModal(schedules.find((s) => s.projectId === projectId));
  };

  // Before any payment, the contract, advance % and count re-split the whole schedule
  const handleRecalculateBudget = (newCost, newAdvPct) => {
    setPaymentForm((prev) => ({
      ...prev,
      totalCost: newCost,
      advancePercentage: newAdvPct,
      installments: prev.hasPayments
        ? prev.installments
        : splitSchedule(newCost, newAdvPct, prev.installmentsCount, prev.installments),
    }));
  };

  const handleInstallmentsCountChange = (countVal) => {
    const count = Math.max(1, Math.min(12, parseInt(countVal, 10) || 1));
    setPaymentForm((prev) => ({
      ...prev,
      installmentsCount: count,
      installments: splitSchedule(prev.totalCost, prev.advancePercentage, count, prev.installments),
    }));
  };

  const updatePlanRow = (idx, changes) => {
    setPaymentForm((prev) => {
      const installments = [...prev.installments];
      installments[idx] = { ...installments[idx], ...changes };
      return { ...prev, installments };
    });
  };

  const handleAddInstallment = () => {
    if (!paymentForm.hasPayments) {
      handleInstallmentsCountChange(paymentForm.installmentsCount + 1);
      return;
    }
    setPaymentForm((prev) => ({
      ...prev,
      installments: [
        ...prev.installments,
        {
          key: newKey(),
          id: null,
          title: `Installment ${prev.installments.length + 1}`,
          amount: 0,
          dueDate: dueIn(30),
          paidAmount: 0,
          status: 'pending',
          payments: [],
        },
      ],
    }));
  };

  const handleRemoveInstallment = (removeIdx) => {
    const row = paymentForm.installments[removeIdx];
    if (!row || Number(row.paidAmount) > 0 || paymentForm.installments.length <= 1) return;
    if (!paymentForm.hasPayments) {
      const kept = paymentForm.installments.filter((_, i) => i !== removeIdx);
      const count = Math.max(1, kept.length - (Number(paymentForm.advancePercentage) > 0 ? 1 : 0));
      setPaymentForm((prev) => ({
        ...prev,
        installmentsCount: count,
        installments: splitSchedule(prev.totalCost, prev.advancePercentage, count, kept),
      }));
      return;
    }
    setPaymentForm((prev) => ({ ...prev, installments: prev.installments.filter((_, i) => i !== removeIdx) }));
  };

  // After payments: share what the paid-in-full installments do not cover equally over the others
  const handleSpreadBalance = () => {
    setPaymentForm((prev) => {
      const cost = Number(String(prev.totalCost).replace(/,/g, '')) || 0;
      const isLocked = (row) => Number(row.paidAmount) > 0 && Number(row.paidAmount) >= Number(row.amount);
      const lockedTotal = prev.installments.filter(isLocked).reduce((sum, row) => sum + Number(row.amount || 0), 0);
      const open = prev.installments.filter((row) => !isLocked(row));
      if (!open.length) return prev;
      const rest = Math.max(0, cost - lockedTotal);
      const each = Math.floor(rest / open.length);
      let seen = 0;
      return {
        ...prev,
        installments: prev.installments.map((row) => {
          if (isLocked(row)) return row;
          seen += 1;
          return { ...row, amount: seen === open.length ? rest - each * (open.length - 1) : each };
        }),
      };
    });
  };

  // Save the schedule. Recorded payments are always kept: paid installments stay as they are.
  const handleSavePaymentForm = async (e) => {
    e?.preventDefault?.();
    const totalCost = parseFloat(String(paymentForm.totalCost).replace(/,/g, '')) || 0;
    const planned = paymentForm.installments.reduce((sum, inst) => sum + (Number(inst.amount) || 0), 0);
    if (totalCost <= 0) {
      toast.error('Enter the contract value.');
      return;
    }
    if (Math.abs(planned - totalCost) > 0.005) {
      toast.error(
        `The installments add up to ${formatCurrency(planned)} but the contract value is ${formatCurrency(totalCost)}. Make them equal before saving.`
      );
      return;
    }
    if (paymentForm.installments.some((inst) => !(Number(inst.amount) > 0) || !inst.dueDate)) {
      toast.error('Every installment needs an amount above zero and a due date.');
      return;
    }
    setSavingPlan(true);
    try {
      const rows = await paymentService.savePaymentPlan(paymentForm.projectId, {
        totalCost,
        installments: paymentForm.installments,
      });
      if (Array.isArray(rows)) {
        setSchedules(rows);
      } else {
        await refreshSchedules();
      }
      clearDraft(`payment-plan-${paymentForm.projectId}`);
      toast.success('Payment schedule saved. Recorded payments were kept as they are.');
      setIsPaymentModalOpen(false);
    } catch (err) {
      toast.error(err?.message || 'Failed to save the payment schedule');
    } finally {
      setSavingPlan(false);
    }
  };

  // ---------------------------------------------------------------------------
  // 4. AGENCY RECORD PAYMENT MODAL (Simplified)
  // ---------------------------------------------------------------------------
  // New bills and labour payouts are recorded with the shared forms (PayoutForms), which start empty.
  const [billFormKind, setBillFormKind] = useState(null); // 'agency' | 'vendor' while the bill form is open
  const [editingBill, setEditingBill] = useState(null); // the bill being edited, or null when recording a new one
  const [labourFormOpen, setLabourFormOpen] = useState(false);
  const [labourReload, setLabourReload] = useState(0);
  useDraftOpener('new-bill-agency', 'Agency bill', () => { setEditingBill(null); setBillFormKind('agency'); });
  useDraftOpener('new-bill-vendor', 'Vendor bill', () => { setEditingBill(null); setBillFormKind('vendor'); });
  useDraftOpener('new-labour', 'Labour payout', () => setLabourFormOpen(true));

  // ---------------------------------------------------------------------------
  // FULL-SCREEN VIEW: RECORD / EDIT CLIENT PAYMENT PLAN (Received Mode)
  // ---------------------------------------------------------------------------
  if (currentView === 'received' && isPaymentModalOpen) {
    const contractValue = parseFloat(String(paymentForm.totalCost).replace(/,/g, '')) || 0;
    const plannedTotal = paymentForm.installments.reduce(
      (sum, inst) => sum + (Number(inst.amount) || 0),
      0
    );
    const paidTotal = paymentForm.installments.reduce((sum, inst) => sum + (Number(inst.paidAmount) || 0), 0);
    const difference = contractValue - plannedTotal;
    const isLocked = (inst) => Number(inst.paidAmount) > 0 && Number(inst.paidAmount) >= Number(inst.amount);

    return (
      <div className="space-y-6 pb-24 animate-in fade-in duration-200">
        {/* Top Navigation & Primary Actions */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-border">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setIsPaymentModalOpen(false)}
              className="p-2 rounded-lg border border-border hover:bg-muted text-muted-foreground hover:text-foreground transition-colors cursor-pointer"
              aria-label="Back to received payments"
              data-page-back
              data-no-tooltip
            >
              <ArrowLeftIcon className="size-4" />
            </button>
            <div>
              <h1 className="text-2xl font-semibold tracking-tight text-foreground">
                Payment Schedule
              </h1>
              <p className="text-xs text-muted-foreground mt-0.5">
                Set the contract value and the installments the client pays. To record money received, open the
                installment on the Received list.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 self-end sm:self-auto">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setIsPaymentModalOpen(false)}
            >
              Cancel
            </Button>
            <Button
              type="button"
              variant="primary"
              size="sm"
              onClick={handleSavePaymentForm}
              disabled={savingPlan}
              className="flex items-center gap-1.5 font-semibold"
            >
              <SaveIcon className="size-4" />
              <span>{savingPlan ? 'Saving...' : 'Save Schedule'}</span>
            </Button>
          </div>
        </div>

        <form onSubmit={handleSavePaymentForm} className="space-y-6">
          <FormDraft formKey={`payment-plan-${paymentForm.projectId}`} data={paymentForm} onRestore={(saved) => setPaymentForm((prev) => ({ ...prev, ...saved }))} />
          {/* Step 1: Payment Plan */}
          <div className="rounded-xl border border-border bg-card shadow-2xs overflow-hidden">
            <div className="flex items-center justify-between gap-3 px-5 py-3.5 border-b border-border bg-muted/10">
              <h2 className="text-sm font-semibold text-foreground">Payment Plan</h2>
              <span className="text-[11px] text-muted-foreground truncate max-w-[240px]">
                {paymentForm.clientName || 'Select a project'}
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 p-5">
              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-foreground mb-1.5">
                  Project & Client *
                </label>
                <SelectField
                  value={paymentForm.projectId}
                  onChange={(e) => {
                    const pid = e.target.value;
                    const prj = schedules.find((s) => s.projectId === pid);
                    handleOpenPaymentModal(prj);
                  }}
                  className="w-full"
                >
                  {schedules.map((s) => (
                    <option key={s.projectId} value={s.projectId}>
                      {s.projectName} (Client: {s.clientName})
                    </option>
                  ))}
                </SelectField>
              </div>

              <div>
                <label className="block text-xs font-medium text-foreground mb-1.5">
                  Contract Budget (₹) *
                </label>
                <MoneyInput
                  required
                  min="1"
                  value={paymentForm.totalCost}
                  onChange={(e) =>
                    handleRecalculateBudget(e.target.value, paymentForm.advancePercentage)
                  }
                  className="w-full"
                  placeholder="0"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-foreground mb-1.5">
                    Advance %
                  </label>
                  <div className="relative">
                    <NumberInput
                      min="0"
                      max="100"
                      disabled={paymentForm.hasPayments}
                      value={paymentForm.advancePercentage}
                      onChange={(e) =>
                        handleRecalculateBudget(paymentForm.totalCost, e.target.value)
                      }
                      placeholder="0"
                      className="w-full"
                    />
                    <span className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[11px] text-muted-foreground font-semibold">
                      %
                    </span>
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-medium text-foreground mb-1.5">
                    Count
                  </label>
                  <fieldset disabled={paymentForm.hasPayments} className="m-0 min-w-0 border-0 p-0 disabled:opacity-50">
                    <StepperInput
                      min="1"
                      max="12"
                      value={paymentForm.installmentsCount}
                      onChange={(e) => handleInstallmentsCountChange(e.target.value)}
                    />
                  </fieldset>
                </div>
              </div>
            </div>

            {paymentForm.hasPayments && (
              <div className="mx-5 mb-4 rounded-lg border border-info/30 bg-info/10 px-3 py-2.5 text-[11px] text-foreground">
                Payments have already been recorded for this project, so the schedule is not rebuilt. Installments
                paid in full are locked. An installment paid in part keeps at least what was paid and cannot be
                removed. You can change the amounts, names and dates of the unpaid installments, add new ones or
                remove unpaid ones, as long as they add up to the contract value.
              </div>
            )}

            <div className="grid grid-cols-2 lg:grid-cols-4 divide-x divide-border border-t border-border bg-muted/20">
              <div className="px-5 py-3">
                <span className="text-[10px] uppercase tracking-wider text-muted-foreground block">
                  Contract
                </span>
                <span className="text-sm font-bold font-mono text-foreground">
                  {formatCurrency(contractValue)}
                </span>
              </div>
              <div className="px-5 py-3">
                <span className="text-[10px] uppercase tracking-wider text-muted-foreground block">
                  Planned
                </span>
                <span className="text-sm font-bold font-mono text-foreground">
                  {formatCurrency(plannedTotal)}
                </span>
              </div>
              <div className="px-5 py-3 border-t lg:border-t-0 border-border">
                <span className="text-[10px] uppercase tracking-wider text-muted-foreground block">
                  Difference
                </span>
                <span className={cn('text-sm font-bold font-mono', difference === 0 ? 'text-foreground' : 'text-warning')}>
                  {formatCurrency(difference)}
                </span>
              </div>
              <div className="px-5 py-3 border-t lg:border-t-0 border-border">
                <span className="text-[10px] uppercase tracking-wider text-muted-foreground block">
                  Received
                </span>
                <span className="text-sm font-bold font-mono text-success">
                  {formatCurrency(paidTotal)}
                </span>
              </div>
            </div>
          </div>

          {/* Step 2: Installments */}
          <div className="rounded-xl border border-border bg-card shadow-2xs overflow-hidden">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1 px-5 py-3.5 border-b border-border bg-muted/10">
              <h2 className="text-sm font-semibold text-foreground">Installments</h2>
              <span className="text-[11px] text-muted-foreground">
                The status follows the money recorded against each installment.
              </span>
            </div>

            <div className="divide-y divide-border">
              {paymentForm.installments.map((inst, idx) => {
                const locked = isLocked(inst);
                const paid = Number(inst.paidAmount) || 0;
                const share = contractValue > 0 ? Math.round(((Number(inst.amount) || 0) / contractValue) * 1000) / 10 : 0;
                return (
                  <div key={inst.key || inst.id || idx} className="px-5 py-4 space-y-2">
                    <div className="flex flex-wrap items-center gap-x-4 gap-y-2.5">
                      <div className="flex items-center gap-2.5 min-w-[170px] flex-1">
                        <span className="size-6 rounded-full bg-primary/10 text-primary font-bold text-[11px] flex items-center justify-center shrink-0">
                          {idx + 1}
                        </span>
                        <div className="min-w-0 flex-1">
                          <input
                            type="text"
                            value={inst.title}
                            disabled={locked}
                            onChange={(e) => updatePlanRow(idx, { title: e.target.value })}
                            onBlur={() => {
                              if (!String(inst.title || '').trim()) updatePlanRow(idx, { title: `Installment ${idx + 1}` });
                            }}
                            placeholder={`Installment ${idx + 1}`}
                            aria-label={`Installment ${idx + 1} name`}
                            className="w-full max-w-[220px] -ml-1 px-1 py-0.5 text-xs font-semibold text-foreground bg-transparent border border-transparent hover:border-border focus:border-border rounded transition-colors focus:outline-none disabled:hover:border-transparent"
                          />
                          <span className="block text-[10px] text-muted-foreground mt-0.5">
                            {share}% of the contract
                          </span>
                        </div>
                      </div>

                      <div className="w-36">
                        {locked ? (
                          <span className="inline-block font-mono font-bold text-xs text-foreground px-2.5 py-1 rounded-md bg-muted border border-border">
                            {formatCurrency(inst.amount)}
                          </span>
                        ) : (
                          <MoneyInput
                            value={inst.amount}
                            min={paid > 0 ? String(paid) : '1'}
                            onChange={(e) => updatePlanRow(idx, { amount: e.target.value })}
                            aria-label={`Installment ${idx + 1} amount`}
                            className="w-full"
                          />
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-2 ml-auto">
                        <label className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
                          Due
                          <DateInput
                            value={inst.dueDate}
                            disabled={locked}
                            onChange={(e) => updatePlanRow(idx, { dueDate: e.target.value })}
                            className="w-auto min-w-[9.5rem]"
                          />
                        </label>

                        <ClientStatusBadge status={inst.status} />

                        {paymentForm.installments.length > 1 && paid <= 0 && (
                          <button
                            type="button"
                            onClick={() => handleRemoveInstallment(idx)}
                            className="size-8 inline-flex items-center justify-center text-muted-foreground hover:text-destructive hover:bg-destructive/10 rounded-md transition-colors cursor-pointer"
                            aria-label="Remove installment"
                            data-no-tooltip
                          >
                            <TrashIcon className="size-3.5" />
                          </button>
                        )}
                      </div>
                    </div>

                    {paid > 0 && (
                      <p className="pl-0 sm:pl-8 text-[11px] text-muted-foreground">
                        {locked
                          ? `Paid in full (${formatCurrency(paid)}), so it cannot be changed or removed.`
                          : `${formatCurrency(paid)} already paid, so the amount cannot go below that and it cannot be removed.`}
                      </p>
                    )}
                  </div>
                );
              })}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 px-5 py-3 border-t border-border">
              <div className="flex flex-wrap items-center gap-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={paymentForm.installments.length >= 12}
                  onClick={handleAddInstallment}
                  className="flex items-center gap-1.5"
                >
                  <PlusIcon className="size-3.5" />
                  <span>Add installment</span>
                </Button>
                {paymentForm.hasPayments && (
                  <Button type="button" variant="outline" size="sm" onClick={handleSpreadBalance}>
                    Spread the rest evenly
                  </Button>
                )}
              </div>
              <span className="text-[11px] text-muted-foreground">
                {paymentForm.installments.length} of 12
              </span>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 px-5 py-3.5 border-t border-border bg-muted/20 text-xs">
              <span className="text-muted-foreground">
                Planned{' '}
                <strong className="font-mono text-foreground">{formatCurrency(plannedTotal)}</strong>
                {' of '}
                <strong className="font-mono text-foreground">{formatCurrency(contractValue)}</strong>
                {difference !== 0 && (
                  <span className="text-warning font-medium">
                    {' '}({difference > 0 ? `${formatCurrency(difference)} not planned yet` : `${formatCurrency(-difference)} too much`})
                  </span>
                )}
              </span>
              <span className="text-muted-foreground">
                Received{' '}
                <strong className="font-mono text-success">{formatCurrency(paidTotal)}</strong>
              </span>
            </div>
          </div>
        </form>
      </div>
    );
  }

  return (
    <div className="space-y-4 pb-12 animate-in fade-in duration-200">
      {/* 1. Page Header */}
      <PageHeader
        title={
          currentView === 'received'
            ? 'Client Payments'
            : currentView === 'pay'
            ? 'Agency Payments'
            : 'Payment Settings'
        }
        subtitle={
          currentView === 'received'
            ? 'Client installments, receipts and pending balances.'
            : currentView === 'pay'
            ? 'Agency bills, clearances and payment history.'
            : 'Bank accounts and invoice defaults.'
        }
        actions={
          isManagerOrAdmin && (
            <>
              {currentView === 'received' && (
                <>
                  <Button variant="outline" size="sm" onClick={handleExportClientCSV} leadingIcon="download">
                    Export
                  </Button>
                  <Button variant="outline" size="sm" onClick={() => handleOpenPaymentModal()} leadingIcon="edit">
                    Edit Schedule
                  </Button>
                  <Button variant="primary" size="sm" onClick={() => setDetailId('pick')} leadingIcon="plus">
                    Record Payment
                  </Button>
                </>
              )}

              {currentView === 'pay' && (
                <>
                  <Button variant="outline" size="sm" onClick={handleExportAgencyCSV} leadingIcon="download">
                    Export
                  </Button>
                  <Button variant="primary" size="sm" onClick={handleOpenAgencyPayment} leadingIcon="plus">
                    {payTab === 'labour' ? 'Record Labour Payout' : payTab === 'vendor' ? 'Record Vendor Bill' : 'Record Agency Bill'}
                  </Button>
                </>
              )}
            </>
          )
        }
      />

      {/* ===================================================================== */}
      {/* VIEW: RECEIVED (CLIENT PAYMENTS - REDESIGNED PER REFERENCE FINTECH UI) */}
      {/* ===================================================================== */}
      {currentView === 'received' && (
        <div className="space-y-4">
          {/* Summary metrics */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <StatCard
              variant="inline"
              label="Total Contract Budget"
              value={formatCurrency(overallClientStats.totalBudget)}
            />
            <StatCard
              variant="inline"
              label="Total Collected"
              value={formatCurrency(overallClientStats.totalCollected)}
              valueClassName="text-success"
            />
            <StatCard
              variant="inline"
              label="Balance Pending"
              value={formatCurrency(overallClientStats.totalPending)}
              valueClassName="text-warning"
            />
            <StatCard
              variant="inline"
              label="Active Projects"
              value={overallClientStats.projectsCount}
            />
          </div>

          <DataToolbar
            variant="clean"
            layout="inline"
            searchValue={clientSearch}
            onSearchChange={(value) => {
              setClientSearch(value);
              setClientPage(1);
            }}
            searchPlaceholder="Search project or client..."
            filters={
              <>
                <Select
                  value={selectedProjectId}
                  onChange={(e) => {
                    setSelectedProjectId(e.target.value);
                    setClientPage(1);
                  }}
                  placeholder=""
                  className="h-9 w-44 text-xs"
                  options={[
                    { value: 'all', label: 'All Project Sites' },
                    ...schedules.map((s) => ({
                      value: s.projectId,
                      label: `${s.projectName} (${s.clientName})`,
                    })),
                  ]}
                />
                <Select
                  value={clientStatusFilter}
                  onChange={(e) => {
                    setClientStatusFilter(e.target.value);
                    setClientPage(1);
                  }}
                  placeholder=""
                  className="h-9 w-32 text-xs"
                  options={[
                    { value: 'all', label: `All (${clientStatusCounts.all})` },
                    { value: 'paid', label: `Paid (${clientStatusCounts.paid})` },
                    { value: 'partially_paid', label: `Partially paid (${clientStatusCounts.partially_paid})` },
                    { value: 'pending', label: `Pending (${clientStatusCounts.pending})` },
                    { value: 'overdue', label: `Overdue (${clientStatusCounts.overdue})` },
                  ]}
                />
              </>
            }
          />

          <Table
            variant="clean"
            columns={[
              {
                key: 'projectName',
                header: 'Project & Client',
                render: (item) => (
                  <div className="min-w-0">
                    <div className="font-semibold text-foreground truncate max-w-[260px]">
                      {item.projectName}
                    </div>
                    <div className="text-[11px] text-muted-foreground mt-0.5 truncate max-w-[260px]">
                      {item.title}{item.percentage !== undefined ? ` (${item.percentage}%)` : ''}
                      {' · '}{item.clientName}
                    </div>
                  </div>
                ),
              },
              {
                key: 'amount',
                header: 'Amount',
                cellClassName: 'font-mono font-medium text-foreground whitespace-nowrap',
                render: (item) => formatCurrency(item.amount),
              },
              {
                key: 'dueDate',
                header: 'Due Date',
                cellClassName: 'font-mono text-muted-foreground whitespace-nowrap',
                render: (item) => (item.dueDate ? formatDate(item.dueDate) : '-'),
              },
              {
                key: 'status',
                header: 'Status',
                render: (item) => (
                  <div>
                    <ClientStatusBadge status={item.status} />
                    {item.status !== 'paid' && Number(item.paidAmount) > 0 && (
                      <div className="text-[11px] text-muted-foreground mt-0.5 whitespace-nowrap">
                        {formatCurrency(item.paidAmount)} paid · {formatCurrency(Math.max(0, item.amount - item.paidAmount))} owed
                      </div>
                    )}
                  </div>
                ),
              },
              {
                key: 'actions',
                header: 'Actions',
                align: 'right',
                render: (item) => (
                  // the row opens the details; the buttons here must not open them as well
                  <div className="flex items-center justify-end gap-1" onClick={(e) => e.stopPropagation()}>
                    {(Number(item.paidAmount) > 0 || item.payments?.length > 0) && (
                      <button
                        type="button"
                        onClick={() => openClientReceipt(item)}
                        className="size-8 inline-flex items-center justify-center rounded-lg text-muted-foreground hover:bg-muted hover:text-foreground transition-colors cursor-pointer"
                        title="View receipt"
                      >
                        <EyeIcon className="size-4" />
                      </button>
                    )}
                    {isManagerOrAdmin && item.status !== 'paid' && (
                      <button
                        type="button"
                        onClick={() => setDetailId(item.id)}
                        className="size-8 inline-flex items-center justify-center rounded-lg text-muted-foreground hover:bg-muted hover:text-foreground transition-colors cursor-pointer"
                        title="Record payment"
                      >
                        <ReceiptIcon className="size-4" />
                      </button>
                    )}
                  </div>
                ),
              },
            ]}
            data={paginatedClientPayments}
            onRowClick={(item) => setDetailId(item.id)}
            keyField="id"
            emptyTitle="No payments found"
            emptyDescription="No client payment installments match the current filters."
            pagination={{
              currentPage: clientPage,
              totalPages: clientTotalPages,
              totalItems: filteredClientPayments.length,
              pageSize: clientRowsPerPage,
              onPageChange: setClientPage,
              onPageSizeChange: (size) => {
                setClientRowsPerPage(size);
                setClientPage(1);
              },
            }}
          />
        </div>
      )}

      {/* ===================================================================== */}
      {/* VIEW: PAY (AGENCY PAYOUTS ONLY - REDESIGNED PER REFERENCE FINTECH UI)  */}
      {/* ===================================================================== */}
      {currentView === 'pay' && (
        <div className="rounded-xl border border-border bg-card p-3 sm:p-4">
          <p className="mb-2 text-[11px] font-bold uppercase tracking-wider text-muted-foreground">Who are you paying?</p>
          <Tabs
            tabs={[
              { id: 'agency', label: 'Agencies', count: agencyPayouts.filter((x) => (x.agencyKind || 'agency') === 'agency').length },
              { id: 'vendor', label: 'Vendors', count: agencyPayouts.filter((x) => x.agencyKind === 'vendor').length },
              { id: 'labour', label: 'Labour' },
            ]}
            activeTab={payTab}
            onChange={(value) => {
              setPayTab(value);
              setAgencyPage(1);
            }}
          />
        </div>
      )}

      {currentView === 'pay' && payTab === 'labour' && (
        <LabourPayoutsPanel projects={allProjects} reloadKey={labourReload} initialProject={projectFromLink} />
      )}

      {currentView === 'pay' && payTab !== 'labour' && (
        <div className="space-y-4">
          {/* Summary metrics */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <StatCard
              variant="inline"
              label="Total Invoiced"
              value={formatCurrency(agencyTotals.totalBilled)}
            />
            <StatCard
              variant="inline"
              label="Total Cleared"
              value={formatCurrency(agencyTotals.totalCleared)}
              valueClassName="text-success"
            />
            <StatCard
              variant="inline"
              label="Balance Due"
              value={formatCurrency(agencyTotals.totalDue)}
              valueClassName="text-warning"
            />
            <StatCard
              variant="inline"
              label={payTab === 'vendor' ? 'Active Vendors' : 'Active Agencies'}
              value={agencyTotals.activeAgencies}
            />
          </div>

          <DataToolbar
            variant="clean"
            layout="inline"
            searchValue={agencySearch}
            onSearchChange={(value) => {
              setAgencySearch(value);
              setAgencyPage(1);
            }}
            searchPlaceholder={payTab === 'vendor' ? 'Search vendor or invoice...' : 'Search agency or invoice...'}
            filters={
              <>
                <Select
                  value={agencyProjectFilter}
                  onChange={(e) => {
                    setAgencyProjectFilter(e.target.value);
                    setAgencyPage(1);
                  }}
                  placeholder=""
                  className="h-9 w-44 text-xs"
                  options={[
                    { value: 'all', label: 'All Project Sites' },
                    ...schedules.map((s) => ({ value: s.projectId, label: s.projectName })),
                  ]}
                />
                <Select
                  value={agencyStatusFilter}
                  onChange={(e) => {
                    setAgencyStatusFilter(e.target.value);
                    setAgencyPage(1);
                  }}
                  placeholder=""
                  className="h-9 w-40 text-xs"
                  options={[
                    { value: 'all', label: `All (${agencyStatusCounts.all})` },
                    { value: 'paid', label: `Paid (${agencyStatusCounts.paid})` },
                    { value: 'partially_paid', label: `Partially Paid (${agencyStatusCounts.partially_paid})` },
                    { value: 'pending', label: `Pending (${agencyStatusCounts.pending})` },
                  ]}
                />
              </>
            }
          />

          <Table
            variant="clean"
            columns={[
              {
                key: 'agencyName',
                header: 'Agency & Project',
                render: (item) => (
                  <div className="flex items-center gap-2.5">
                    <Avatar name={item.agencyName} size="sm" className="shrink-0" />
                    <div className="min-w-0">
                      <div className="font-semibold text-foreground truncate max-w-[200px]">
                        {item.agencyName}
                      </div>
                      <div className="text-[11px] text-muted-foreground truncate max-w-[240px] mt-0.5">
                        {item.projectName}
                        {item.stageId ? ` · ${item.workStage}` : ''}
                        {item.invoiceNumber && (
                          <>
                            {' · '}
                            <span className="font-mono">{item.invoiceNumber}</span>
                          </>
                        )}
                      </div>
                    </div>
                  </div>
                ),
              },
              {
                key: 'billAmount',
                header: 'Amount',
                cellClassName: 'font-mono font-medium text-foreground whitespace-nowrap',
                render: (item) => (
                  <>
                    {formatCurrency(item.billAmount)}
                    {item.paidAmount > 0 && item.pendingBalance > 0 && (
                      <div className="text-[11px] text-muted-foreground">Due {formatCurrency(item.pendingBalance)}</div>
                    )}
                  </>
                ),
              },
              {
                key: 'paymentDate',
                header: 'Date',
                render: (item) => (
                  <div className="text-muted-foreground whitespace-nowrap">
                    {item.paymentDate ? formatDate(item.paymentDate) : '-'}
                  </div>
                ),
              },
              {
                key: 'status',
                header: 'Status',
                render: (item) => (
                  <Badge
                    variant={
                      item.status === 'paid'
                        ? 'success'
                        : item.status === 'partially_paid'
                        ? 'info'
                        : 'warning'
                    }
                  >
                    {item.status === 'partially_paid'
                      ? 'Partially Paid'
                      : item.status
                      ? item.status.charAt(0).toUpperCase() + item.status.slice(1)
                      : 'Pending'}
                  </Badge>
                ),
              },
              {
                key: 'actions',
                header: 'Actions',
                align: 'right',
                render: (item) => (
                  <div className="flex items-center justify-end gap-1">
                    <button
                      type="button"
                      onClick={() =>
                        setViewingReceipt({
                          title: item.workStage || '',
                          amount: item.billAmount,
                          paidAmount: item.paidAmount,
                          paymentMode: item.paymentMode,
                          // the number printed on the agency's bill; never made up when there is none
                          invoiceNumber: item.invoiceNumber || '',
                          dueDate: item.dueDate,
                          paidDate: item.paymentDate,
                          projectName: item.projectName,
                          clientName: item.agencyName,
                          trade: item.trade,
                          payments: item.payments || [],
                          variant: 'bill',
                          paymentProof: item.proof,
                        })
                      }
                      className="size-8 inline-flex items-center justify-center rounded-lg text-muted-foreground hover:bg-muted hover:text-foreground transition-colors cursor-pointer"
                      title="View receipt"
                    >
                      <EyeIcon className="size-4" />
                    </button>
                    {isManagerOrAdmin && item.pendingBalance > 0 && item.approvalStatus !== 'rejected' && (
                      <Button size="sm" onClick={() => openBillPayment(item)}>
                        Pay
                      </Button>
                    )}
                    {isManagerOrAdmin && (
                      <button
                        type="button"
                        onClick={() => {
                          setEditingBill(item);
                          setBillFormKind(item.agencyKind === 'vendor' ? 'vendor' : 'agency');
                        }}
                        className="size-8 inline-flex items-center justify-center rounded-lg text-muted-foreground hover:bg-muted hover:text-foreground transition-colors cursor-pointer"
                        title={item.invoiceNumber ? 'Edit bill' : 'Edit bill / add invoice number'}
                      >
                        <EditIcon className="size-4" />
                      </button>
                    )}
                    {isManagerOrAdmin && !item.stageId && (
                      <button
                        type="button"
                        onClick={() => handleDeleteAgencyPayout(item.id)}
                        className="size-8 inline-flex items-center justify-center rounded-lg text-muted-foreground hover:bg-destructive/10 hover:text-destructive transition-colors cursor-pointer"
                        title="Delete bill"
                      >
                        <TrashIcon className="size-4" />
                      </button>
                    )}
                  </div>
                ),
              },
            ]}
            data={paginatedAgencyPayouts}
            keyField="id"
            emptyTitle={payTab === 'vendor' ? 'No vendor bills found' : 'No agency bills found'}
            emptyDescription={
              payTab === 'vendor'
                ? 'Record a vendor bill, or mark an agency as a Vendor on the Agencies page.'
                : 'No agency payout records match the current filters.'
            }
            pagination={{
              currentPage: agencyPage,
              totalPages: agencyTotalPages,
              totalItems: filteredAgencyPayouts.length,
              pageSize: agencyRowsPerPage,
              onPageChange: setAgencyPage,
              onPageSizeChange: (size) => {
                setAgencyRowsPerPage(size);
                setAgencyPage(1);
              },
            }}
          />
        </div>
      )}

      {currentView === 'settings' && (
        <form onSubmit={handleSavePaymentSettings} className="space-y-5">
          <div className="rounded-xl border border-border bg-card shadow-2xs overflow-hidden">
            <div className="flex items-start gap-3 px-5 py-4 border-b border-border bg-muted/10">
              <div className="size-9 rounded-lg bg-primary/10 text-primary flex items-center justify-center shrink-0">
                <Building2Icon className="size-4" />
              </div>
              <div>
                <h2 className="text-sm font-semibold text-foreground">Receiving Bank Account</h2>
                <p className="text-[11px] text-muted-foreground mt-0.5">
                  Printed on client invoices and receipts for NEFT, RTGS and UPI transfers.
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 p-5">
              <div className="space-y-1.5">
                <label className="block text-xs font-medium text-foreground">Bank name</label>
                <Input
                  type="text"
                  required
                  value={paymentSettings.bankName}
                  onChange={(e) => setPaymentSettings({ ...paymentSettings, bankName: e.target.value })}
                  className="w-full"
                />
              </div>

              <div className="space-y-1.5">
                <label className="block text-xs font-medium text-foreground">Account name</label>
                <Input
                  type="text"
                  required
                  value={paymentSettings.accountName}
                  onChange={(e) => setPaymentSettings({ ...paymentSettings, accountName: e.target.value })}
                  className="w-full"
                />
              </div>

              <div className="space-y-1.5">
                <label className="block text-xs font-medium text-foreground">Account number</label>
                <Input
                  type="text"
                  required
                  value={paymentSettings.accountNumber}
                  onChange={(e) => setPaymentSettings({ ...paymentSettings, accountNumber: e.target.value })}
                  className="w-full font-mono"
                />
              </div>

              <div className="space-y-1.5">
                <label className="block text-xs font-medium text-foreground">IFSC code</label>
                <Input
                  type="text"
                  required
                  value={paymentSettings.ifscCode}
                  onChange={(e) => setPaymentSettings({ ...paymentSettings, ifscCode: e.target.value })}
                  className="w-full font-mono"
                />
              </div>

              <div className="space-y-1.5 sm:col-span-2">
                <label className="block text-xs font-medium text-foreground">UPI ID / VPA</label>
                <Input
                  type="text"
                  value={paymentSettings.upiId}
                  onChange={(e) => setPaymentSettings({ ...paymentSettings, upiId: e.target.value })}
                  className="w-full font-mono"
                  placeholder="e.g. business@bank"
                />
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            <div className="rounded-xl border border-border bg-card shadow-2xs overflow-hidden">
              <div className="px-5 py-4 border-b border-border bg-muted/10">
                <h2 className="text-sm font-semibold text-foreground">Contract Defaults</h2>
                <p className="text-[11px] text-muted-foreground mt-0.5">
                  Prefilled when creating a new client payment plan.
                </p>
              </div>

              <div className="grid grid-cols-2 gap-4 p-5">
                <div className="space-y-1.5">
                  <label className="block text-xs font-medium text-foreground">Advance (%)</label>
                  <NumberInput
                   
                    value={paymentSettings.defaultAdvancePercent}
                    onChange={(e) => setPaymentSettings({ ...paymentSettings, defaultAdvancePercent: numericOnChange(e.target.value, parseFloat) })}
                    className="w-full"
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="block text-xs font-medium text-foreground">Installments</label>
                  <StepperInput
                   
                    value={paymentSettings.defaultInstallmentsCount}
                    onChange={(e) => setPaymentSettings({ ...paymentSettings, defaultInstallmentsCount: numericOnChange(e.target.value, (v) => parseInt(v, 10)) })}
                   
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="block text-xs font-medium text-foreground">Grace period (days)</label>
                  <StepperInput
                   
                    value={paymentSettings.gracePeriodDays}
                    onChange={(e) => setPaymentSettings({ ...paymentSettings, gracePeriodDays: numericOnChange(e.target.value, (v) => parseInt(v, 10)) })}
                   
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="block text-xs font-medium text-foreground">GST (%)</label>
                  <NumberInput
                   
                    value={paymentSettings.defaultGstPercent}
                    onChange={(e) => setPaymentSettings({ ...paymentSettings, defaultGstPercent: numericOnChange(e.target.value, parseFloat) })}
                    className="w-full"
                  />
                </div>
              </div>
            </div>

            <div className="rounded-xl border border-border bg-card shadow-2xs overflow-hidden">
              <div className="px-5 py-4 border-b border-border bg-muted/10">
                <h2 className="text-sm font-semibold text-foreground">Agency Payout Rules</h2>
                <p className="text-[11px] text-muted-foreground mt-0.5">
                  Applied when clearing subcontractor invoices.
                </p>
              </div>

              <div className="grid grid-cols-2 gap-4 p-5">
                <div className="space-y-1.5">
                  <label className="block text-xs font-medium text-foreground">TDS on contracts (%)</label>
                  <NumberInput
                   
                    step="0.1"
                    value={paymentSettings.tdsRateOnContracts}
                    onChange={(e) => setPaymentSettings({ ...paymentSettings, tdsRateOnContracts: numericOnChange(e.target.value, parseFloat) })}
                    className="w-full"
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="block text-xs font-medium text-foreground">Retention hold (%)</label>
                  <NumberInput
                   
                    value={paymentSettings.retentionHoldPercent}
                    onChange={(e) => setPaymentSettings({ ...paymentSettings, retentionHoldPercent: numericOnChange(e.target.value, parseFloat) })}
                    className="w-full"
                  />
                </div>
              </div>
            </div>
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-xl border border-border bg-card px-5 py-4 shadow-2xs">
            <p className="text-[11px] text-muted-foreground">
              These defaults apply to new payment plans and invoices only. Existing records stay unchanged.
            </p>
            <Button type="submit" variant="primary" size="sm" className="flex items-center gap-1.5 self-end sm:self-auto">
              <SaveIcon className="size-4" />
              <span>Save Settings</span>
            </Button>
          </div>
        </form>
      )}

      <Modal
        isOpen={Boolean(payingBill)}
        onClose={() => setPayingBill(null)}
        title={payingBill ? `Pay ${payingBill.agencyName}` : ''}
        subtitle={payingBill ? `${payingBill.projectName} · ${formatCurrency(payingBill.pendingBalance)} still due` : ''}
        footer={
          <>
            <Button type="button" variant="outline" size="sm" onClick={() => setPayingBill(null)}>Cancel</Button>
            <Button type="button" variant="primary" size="sm" disabled={!Number(billPayment.amount)} onClick={handlePayBill}>
              Record payment
            </Button>
          </>
        }
      >
        <form onSubmit={handlePayBill} className="space-y-4">
          <FormDraft formKey={`pay-agency-bill-${payingBill?.id}`} data={billPayment} onRestore={(saved) => setBillPayment((prev) => ({ ...prev, ...saved }))} />
          <MoneyInput
            label="Amount paid (₹)"
            value={billPayment.amount}
            onChange={(e) => setBillPayment((prev) => ({ ...prev, amount: e.target.value }))}
          />
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Input
              label="Payment date"
              type="date"
              value={billPayment.paymentDate}
              onChange={(e) => setBillPayment((prev) => ({ ...prev, paymentDate: e.target.value }))}
            />
            <Select
              label="Payment mode"
              value={billPayment.paymentMode}
              onChange={(e) => setBillPayment((prev) => ({ ...prev, paymentMode: e.target.value }))}
              options={['Bank Transfer', 'UPI', 'Cheque', 'Cash'].map((mode) => ({ value: mode, label: mode }))}
            />
          </div>
        </form>
      </Modal>

      {/* A client installment's details, opened from its row, and recording a payment against it */}
      <ClientPaymentDrawer
        isOpen={currentView === 'received' && Boolean(detailId)}
        onClose={() => setDetailId(null)}
        installment={detailItem}
        schedule={detailSchedule}
        choices={detailId === 'pick' ? unpaidChoices : []}
        canManage={isManagerOrAdmin}
        onRecorded={async (saved) => {
          await refreshSchedules();
          if (saved?.id) setDetailId(String(saved.id));
        }}
        onViewReceipt={(item) => { setDetailId(null); openClientReceipt(item); }}
        onEditSchedule={handleEditScheduleFor}
      />

      {/* Recording a new bill (agency or vendor) or a labour payout */}
      <BillFormModal
        isOpen={Boolean(billFormKind)}
        kind={billFormKind || 'agency'}
        agencies={agencyList}
        projects={allProjects}
        bill={editingBill}
        onClose={() => { setBillFormKind(null); setEditingBill(null); }}
        onSaved={refreshAgencyPayouts}
      />
      <LabourFormModal
        isOpen={labourFormOpen}
        projects={allProjects}
        onClose={() => setLabourFormOpen(false)}
        onSaved={() => setLabourReload((n) => n + 1)}
      />

      {/* ===================================================================== */}
      {/* IMAGE PREVIEW MODAL                                                   */}
      {/* ===================================================================== */}
      {previewImageModal && (
        <Modal
          isOpen={!!previewImageModal}
          onClose={() => setPreviewImageModal(null)}
          title="Payment Attachment"
          subtitle="Uploaded payment proof"
          size="xl"
          bodyClassName="p-0"
          footer={
            <>
              <a
                href={previewImageModal}
                download="payment-proof"
                className="inline-flex items-center justify-center font-semibold rounded-lg transition-colors focus:outline-none focus:ring-2 focus:ring-ring/20 select-none shadow-2xs whitespace-nowrap text-xs px-3 py-2 gap-1.5 bg-card hover:bg-muted text-foreground border border-border"
              >
                <DownloadIcon className="size-3.5" />
                Download
              </a>
              <Button variant="primary" size="sm" onClick={() => setPreviewImageModal(null)}>
                Close Preview
              </Button>
            </>
          }
        >
          <div className="flex items-center justify-center bg-muted/40 p-4 sm:p-6 min-h-[40vh]">
            <img
              src={previewImageModal}
              alt="Payment proof full view"
              className="max-h-[70vh] w-auto max-w-full rounded-lg border border-border bg-card object-contain shadow-sm"
            />
          </div>
        </Modal>
      )}

      {/* ===================================================================== */}
      {/* RECEIPT / VOUCHER VIEWER MODAL                                        */}
      {/* ===================================================================== */}
      {viewingReceipt && (() => {
        const receipt = viewingReceipt;
        const isBill = receipt.variant === 'bill';
        const payments = receipt.payments || [];
        const totalAmount = Number(receipt.amount) || 0;
        const totalPaid = Number(receipt.paidAmount) || 0;
        const balanceDue = Math.max(0, totalAmount - totalPaid);
        const isPaid = totalAmount > 0 && totalPaid >= totalAmount;
        // one mode when every payment used it; otherwise each payment line shows its own
        const modes = [...new Set(payments.map((line) => line.paymentMode).filter(Boolean))];
        const paymentMode = modes.length > 1
          ? 'Differs by payment (see below)'
          : modes[0] || receipt.paymentMode || '—';

        const detailRows = isBill
          ? [
            { label: 'Invoice No.', value: receipt.invoiceNumber || '—', mono: true },
            { label: 'Paid To', value: receipt.clientName || '—' },
            { label: 'Project', value: receipt.projectName || '—' },
            { label: 'Trade', value: receipt.trade || '—' },
            { label: 'Work Stage', value: receipt.title || '—' },
            { label: 'Payment Mode', value: paymentMode },
            { label: 'Bill Amount', value: formatCurrency(totalAmount), mono: true },
            { label: 'Total Paid', value: formatCurrency(totalPaid), mono: true },
            { label: 'Balance', value: formatCurrency(balanceDue), mono: true },
            { label: 'Due Date', value: receipt.dueDate ? formatDate(receipt.dueDate) : '—' },
          ]
          : [
            { label: 'Receipt No.', value: receipt.receiptNumber || '—', mono: true },
            { label: 'Received From', value: receipt.clientName || '—' },
            { label: 'Project', value: receipt.projectName || '—' },
            { label: 'Against', value: receipt.title || '—' },
            { label: 'Payment Mode', value: paymentMode },
            { label: 'Installment Amount', value: formatCurrency(totalAmount), mono: true },
            { label: 'Total Paid', value: formatCurrency(totalPaid), mono: true },
            { label: 'Balance', value: formatCurrency(balanceDue), mono: true },
            { label: 'Due Date', value: receipt.dueDate ? formatDate(receipt.dueDate) : '—' },
          ];

        return (
          <Drawer
            isOpen={!!viewingReceipt}
            onClose={() => setViewingReceipt(null)}
            title={isBill ? 'Agency Payment Receipt' : 'Client Payment Receipt'}
            subtitle={isBill ? 'Subcontractor payment voucher' : 'Client payment voucher'}
            size="half"
            bodyClassName="p-0"
            footer={
              <>
                <Button variant="outline" size="sm" onClick={() => window.print()}>
                  <PrinterIcon className="size-3.5" />
                  Print Receipt
                </Button>
                <Button variant="primary" size="sm" onClick={() => setViewingReceipt(null)}>
                  <CheckIcon className="size-3.5" />
                  Done
                </Button>
              </>
            }
          >
            <div className="bg-muted/30 px-4 py-5 sm:px-5">
              <div className="relative mx-auto max-w-md rounded-xl border border-border bg-card shadow-sm overflow-hidden">
                {isPaid && (
                  <span className="absolute top-4 right-4 rotate-6 rounded border-2 border-success/30 px-2 py-0.5 text-[10px] font-extrabold uppercase tracking-[0.18em] text-success/50 select-none">
                    Paid
                  </span>
                )}

                <div className="px-6 pt-6 pb-4 text-center">
                  <div className="mx-auto mb-2.5 flex size-11 items-center justify-center rounded-xl bg-primary/10 text-primary">
                    <Building2Icon className="size-5" />
                  </div>
                  <p className="text-sm font-bold text-foreground leading-tight">
                    Aesthetic Interiors
                  </p>
                  <p className="mt-0.5 text-[10px] uppercase tracking-[0.18em] text-muted-foreground">
                    Payment Receipt
                  </p>
                </div>

                <div className="mx-6 border-t border-dashed border-border" />

                <div className="px-6 py-4 text-center">
                  <p className="text-[10px] uppercase tracking-wider text-muted-foreground">
                    Total Paid
                  </p>
                  <p className="text-2xl font-bold font-mono text-success leading-tight">
                    {formatCurrency(totalPaid)}
                  </p>
                  {balanceDue > 0 && (
                    <p className="mt-1 text-[10px] text-warning font-medium">
                      Balance due {formatCurrency(balanceDue)}
                    </p>
                  )}
                </div>

                <div className="mx-6 border-t border-dashed border-border" />

                <div className="px-6 py-2.5 text-xs">
                  {detailRows.map((row) => (
                    <div
                      key={row.label}
                      className="flex items-center justify-between gap-4 py-2 border-b border-dashed border-border/60 last:border-0"
                    >
                      <span className="text-[10px] uppercase tracking-wider text-muted-foreground shrink-0">
                        {row.label}
                      </span>
                      <span
                        className={cn(
                          'font-semibold text-foreground text-right truncate',
                          row.mono && 'font-mono'
                        )}
                      >
                        {row.value}
                      </span>
                    </div>
                  ))}
                </div>

                <div className="mx-6 border-t border-dashed border-border" />

                <div className="px-6 py-3">
                  <p className="mb-2 text-[10px] uppercase tracking-wider text-muted-foreground">
                    Payments made
                  </p>
                  <PaymentLines payments={payments} referenceLabel={isBill ? 'Ref.' : 'Receipt'} />
                </div>

                {receipt.paymentProof && (
                  <div className="px-6 pb-4">
                    <button
                      type="button"
                      onClick={() => setPreviewImageModal(receipt.paymentProof)}
                      className="w-full flex items-center gap-2.5 p-2 rounded-lg border border-border bg-muted/30 hover:bg-muted/60 transition-colors text-left cursor-pointer"
                    >
                      <img
                        src={receipt.paymentProof}
                        alt="Payment proof"
                        className="size-9 rounded-md object-cover border border-border shrink-0"
                      />
                      <span className="flex-1 min-w-0">
                        <span className="block text-[11px] font-semibold text-foreground">
                          Payment proof attached
                        </span>
                        <span className="block text-[10px] text-muted-foreground">
                          Click to view the slip
                        </span>
                      </span>
                      <EyeIcon className="size-4 text-muted-foreground shrink-0" />
                    </button>
                  </div>
                )}
              </div>
            </div>
          </Drawer>
        );
      })()}

      <ConfirmDialog
        isOpen={!!deleteTarget}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={confirmDeleteAgencyPayout}
        title="Delete agency bill?"
        message="Are you sure you want to delete this agency bill record? This action cannot be undone."
        confirmText="Delete"
      />
    </div>
  );
}

export default PaymentsPage;
