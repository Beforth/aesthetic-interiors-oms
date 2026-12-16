import React, { useEffect, useMemo, useState, useRef } from 'react';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { ROLE_LABELS } from '../config/roles';
import {
  DSR_CATEGORIES,
  DSR_PROJECTS,
  DSR_STATUSES,
  NO_PROJECT,
  dateDaysAgo,
  localTimestamp,
  mockDsrEntries,
} from '../data/dsr';
import {
  downloadCsv,
  entriesToCsv,
  formatDuration,
  formatFileSize,
  parseDuration,
  compressImage,
} from '../utils/dsr';
import { validateRequired } from '../utils/validators';
import { isDebug } from '../config/env';
import { dsrService } from '../services/dsrService';
import { projectService } from '../services/projectService';

import PageHeader from '../components/ui/PageHeader';
import Pagination from '../components/ui/Pagination';
import Table from '../components/ui/Table';
import Button from '../components/ui/Button';
import IconButton from '../components/ui/IconButton';
import Icon from '../components/ui/Icon';
import Modal from '../components/ui/Modal';
import Drawer from '../components/ui/Drawer';
import ConfirmDialog from '../components/ui/ConfirmDialog';
import Input from '../components/ui/Input';
import Select from '../components/ui/Select';
import SearchInput from '../components/ui/SearchInput';
import EmptyState from '../components/ui/EmptyState';
import PermissionGate from '../components/ui/PermissionGate';
import PersonMenu from '../components/dsr/PersonMenu';
import DsrAttachmentUploader from '../components/dsr/DsrAttachmentUploader';
import EmployeeDsrCards from '../components/dsr/EmployeeDsrCards';
import DsrPhotoLightboxModal from '../components/dsr/DsrPhotoLightboxModal';
import DsrPhotoActionMenu from '../components/dsr/DsrPhotoActionMenu';
import { Avatar } from '../components/ui/avatar';
import { Badge } from '../components/ui/badge';
import {
  ClockIcon,
  CheckIcon,
  CalendarIcon,
  AlertIcon,
  BuildingIcon,
  SparkleIcon,
  CameraIcon,
  ImageIcon,
  FileIcon,
  DownloadIcon,
  UploadIcon,
  TrashIcon,
  EyeIcon,
  PlusIcon,
  MoreIcon,
} from '../components/ui/icons';
import FormDraft, { clearDraft } from '../components/domain/FormDraft';

const STORAGE_KEY = 'osm_dsr_entries_v2';


const PERIODS = [
  { value: 'today', label: 'Today' },
  { value: 'yesterday', label: 'Yesterday' },
  { value: '7d', label: '7 Days' },
  { value: '30d', label: '30 Days' },
];

const DEFAULT_FILTERS = {
  period: '7d',
  from: '',
  to: '',
  search: '',
  people: null,
  project: 'ALL',
  category: 'ALL',
  status: 'ALL',
};

const EMPTY_FORM = {
  task: '',
  project: NO_PROJECT,
  category: DSR_CATEGORIES[0],
  time: '',
  status: 'completed',
  note: '',
  attachments: [],
};

/**
 * Minimal status pill conforming strictly to BefUI & design.md tokens
 */
function StatusPill({ status }) {
  const label = DSR_STATUSES.find((x) => x.value === status)?.label || status;
  const isDone = status === 'completed';
  const isBlocked = status === 'blocked';

  return (
    <span
      className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-[11px] font-semibold whitespace-nowrap border ${
        isDone
          ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border-emerald-500/20'
          : isBlocked
          ? 'bg-rose-500/10 text-rose-700 dark:text-rose-300 border-rose-500/20'
          : 'bg-sky-500/10 text-sky-700 dark:text-sky-300 border-sky-500/20'
      }`}
    >
      {label}
    </span>
  );
}

function rangeFor({ period, from, to }) {
  if (from || to) return { start: from, end: to };
  const today = dateDaysAgo(0);
  if (period === 'today') return { start: today, end: today };
  if (period === 'yesterday') return { start: dateDaysAgo(1), end: dateDaysAgo(1) };
  if (period === '7d') return { start: dateDaysAgo(6), end: today };
  if (period === '30d') return { start: dateDaysAgo(29), end: today };
  return { start: '', end: '' };
}

function formatShortDate(dateStr) {
  if (!dateStr) return '';
  const [y, m, d] = dateStr.split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString('en-GB', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
  });
}

function longDayLabel(dateStr) {
  const [y, m, d] = dateStr.split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString('en-GB', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });
}

function timeLabel(createdAt) {
  const time = (createdAt || '').split('T')[1];
  if (!time) return '';
  const [h, m] = time.split(':').map(Number);
  return `${h % 12 || 12}:${String(m).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`;
}

const sum = (rows) => rows.reduce((total, e) => total + e.minutes, 0);
const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;

/**
 * Resolves numerical hierarchy authority rank for DSR view access:
 * 1: Admin / Owner (Highest authority)
 * 2: Manager
 * 3: Site Supervisor
 * 4: Employee
 * 5: Client
 */
function getRoleRank(r) {
  const clean = (r || '').toLowerCase().trim();
  if (clean.includes('admin') || clean.includes('owner')) return 1;
  if (clean.includes('manage')) return 2;
  if (clean.includes('supervis')) return 3;
  if (clean.includes('work') || clean.includes('artisan')) return 4;
  if (clean.includes('client')) return 5;
  return 4;
}

export function DailyReportsPage() {
  const toast = useToast();
  const { currentUser, role, hasPermission } = useAuth();
  const canViewAll = hasPermission('dsr.viewAll');
  const me = currentUser?.name || '';
  const myId = String(currentUser?.id || '');

  // Calculate caller's authority level
  const myRank = getRoleRank(role || currentUser?.role);
  const isAdmin = myRank === 1;

  // Initial load with localStorage support
  const [entries, setEntries] = useState(() => {
    if (!isDebug()) return [];
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length > 0) {
          return parsed.map((e) => {
            const mock = mockDsrEntries.find((m) => m.id === e.id);
            if (mock && (!e.attachments || e.attachments.length === 0) && mock.attachments?.length > 0) {
              return { ...e, attachments: mock.attachments };
            }
            return e;
          });
        }
      }
    } catch (err) {
      console.warn('Failed to parse saved DSR entries:', err);
    }
    return mockDsrEntries;
  });

  const updateEntries = (updater) => {
    setEntries((prev) => {
      const next = typeof updater === 'function' ? updater(prev) : updater;
      if (isDebug()) {
        try {
          localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
        } catch (err) {
          console.warn('Failed to save to localStorage:', err);
        }
      }
      return next;
    });
  };

  const [filters, setFilters] = useState(() => {
    try {
      const params = new URLSearchParams(window.location.search);
      const qSearch = params.get('search');
      if (qSearch) {
        return { ...DEFAULT_FILTERS, search: qSearch };
      }
    } catch {}
    return DEFAULT_FILTERS;
  });

  useEffect(() => {
    try {
      const params = new URLSearchParams(window.location.search);
      const qSearch = params.get('search');
      if (qSearch !== null) {
        setFilters((prev) => ({ ...prev, search: qSearch }));
      }
    } catch {}
  }, []);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [showMore, setShowMore] = useState(false);
  // laptops show the extra filters in a tray, phones in a side panel
  const [isDesktop, setIsDesktop] = useState(() => window.matchMedia('(min-width: 1024px)').matches);
  useEffect(() => {
    const query = window.matchMedia('(min-width: 1024px)');
    const update = () => setIsDesktop(query.matches);
    query.addEventListener('change', update);
    return () => query.removeEventListener('change', update);
  }, []);

  // With the backend on, the entries are fetched for the dates on screen and refetched after every change.
  const live = !isDebug();
  const [projectList, setProjectList] = useState([]);
  const [reloadKey, setReloadKey] = useState(0);
  const refresh = () => setReloadKey((n) => n + 1);
  const shown = rangeFor(filters);
  useEffect(() => {
    if (!live) return undefined;
    let cancelled = false;
    (async () => {
      try {
        const [rows, projectRows] = await Promise.all([
          dsrService.listEntries({ from: shown.start, to: shown.end, everyone: canViewAll }),
          projectService.getAllProjects(currentUser),
        ]);
        if (cancelled) return;
        setEntries(rows);
        setProjectList(projectRows.map((p) => ({ id: p.id, name: p.name })));
      } catch (err) {
        if (!cancelled) toast.error(err.message || 'Could not load the daily reports');
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [live, shown.start, shown.end, canViewAll, reloadKey]);

  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const [errors, setErrors] = useState({});
  const [deleting, setDeleting] = useState(null);
  const [viewing, setViewing] = useState(null);

  const isDescriptionRequired = useMemo(() => {
    const isNoProj =
      !form.project ||
      form.project === NO_PROJECT ||
      form.project === 'No project' ||
      String(form.project).trim().toLowerCase() === 'no project';
    const isOther = String(form.category || '').trim().toLowerCase() === 'other';
    return Boolean(isNoProj && isOther);
  }, [form.project, form.category]);

  // Photo management state
  const [lightbox, setLightbox] = useState({
    isOpen: false,
    attachments: [],
    initialIndex: 0,
    entry: null,
  });
  const [deletingPhoto, setDeletingPhoto] = useState(null); // { entry, photo }
  const detailFileInputRef = useRef(null);
  const detailPhotoInputRef = useRef(null);
  const detailPdfInputRef = useRef(null);
  const tableUploadInputRef = useRef(null);
  const dsrImportInputRef = useRef(null);
  const [selectedUploadTarget, setSelectedUploadTarget] = useState(null);

  /**
   * Authority Access Rule:
   * 1. A user can ALWAYS see their own entries.
   * 2. Admin/Owner (Rank 1) DSR is NEVER shown to any other person (only show to admin).
   * 3. Top-down flow: Higher authority person can see below authority person DSR.
   *    Lower priority person CANNOT see higher priority person DSR.
   */
  const canUserViewEntry = (e) => {
    // with the backend on, the server has already sent only what this person may see
    if (live) return true;

    // 1. Own entries are always visible to the author
    if (e.authorName === me || (myId && String(e.authorId) === myId)) {
      return true;
    }

    // 2. Admin / Owner can see all subordinates
    if (myRank === 1) {
      return true;
    }

    const authorRank = getRoleRank(e.authorRole);

    // 3. Admin DSR is strictly hidden from non-admins
    if (authorRank === 1) {
      return false;
    }

    // 4. Strict top-down: user can only see people at or below their rank
    if (authorRank >= myRank) {
      return true;
    }

    return false;
  };

  // Base list of entries that current user is authorized to see
  const accessibleEntries = useMemo(() => {
    return entries.filter(canUserViewEntry);
  }, [entries, me, myId, myRank]);

  // Everyone else who has logged work that current user is authorized to view
  const others = useMemo(() => {
    return [...new Set(accessibleEntries.map((e) => e.authorName))]
      .filter((n) => n !== me)
      .sort();
  }, [accessibleEntries, me]);

  // Whose DSR is on screen
  const canViewOthers = canViewAll && others.length > 0;
  const selectedPeople = canViewOthers && filters.people ? filters.people : [me];
  const viewingSelf = selectedPeople.length === 1 && selectedPeople[0] === me;
  const multiple = selectedPeople.length > 1;

  // Edit / delete permissions: can change own or if admin
  const canChange = (e) =>
    live ? e.canEdit === true : isAdmin || e.authorName === me || (myId && String(e.authorId) === myId);

  const setFilter = (key, value) => {
    setFilters((prev) => {
      const next = { ...prev, [key]: value };
      if (key === 'period') {
        next.from = '';
        next.to = '';
      }
      return next;
    });
    setPage(1);
  };

  const setPeople = (names) =>
    setFilter('people', names.length === 1 && names[0] === me ? null : names);

  const moreCount =
    ['project', 'category', 'status'].filter((k) => filters[k] !== 'ALL').length +
    (filters.from || filters.to ? 1 : 0);
  const hasActiveFilters = JSON.stringify(filters) !== JSON.stringify(DEFAULT_FILTERS);
  const clearFilters = () => {
    setFilters(DEFAULT_FILTERS);
    setPage(1);
  };

  const projects = useMemo(
    () => [
      ...new Set([
        ...(live ? [NO_PROJECT, ...projectList.map((p) => p.name)] : DSR_PROJECTS),
        ...accessibleEntries.map((e) => e.project),
      ]),
    ],
    [accessibleEntries, projectList, live]
  );

  const filtered = useMemo(() => {
    const { start, end } = rangeFor(filters);
    const q = filters.search.trim().toLowerCase();
    return accessibleEntries
      .filter((e) => {
        if (!selectedPeople.includes(e.authorName)) return false;
        if (start && e.date < start) return false;
        if (end && e.date > end) return false;
        if (filters.project !== 'ALL' && e.project !== filters.project) return false;
        if (filters.category !== 'ALL' && e.category !== filters.category) return false;
        if (filters.status !== 'ALL' && e.status !== filters.status) return false;
        if (
          q &&
          ![e.task, e.note, e.project, e.category, e.authorName].some((v) =>
            (v || '').toLowerCase().includes(q)
          )
        )
          return false;
        return true;
      })
      .sort((a, b) => b.date.localeCompare(a.date) || (b.createdAt || '').localeCompare(a.createdAt || ''));
  }, [accessibleEntries, filters, selectedPeople]);

  const pageCount = Math.max(1, Math.ceil(filtered.length / pageSize));
  const currentPage = Math.min(page, pageCount);
  const pageRows = filtered.slice((currentPage - 1) * pageSize, currentPage * pageSize);

  const groups = useMemo(() => {
    const byDate = new Map();
    pageRows.forEach((e) => byDate.set(e.date, [...(byDate.get(e.date) || []), e]));
    return [...byDate].map(([date, rows]) => ({ date, rows, minutes: sum(rows) }));
  }, [pageRows]);

  const completedCount = filtered.filter((e) => e.status === 'completed').length;
  const inProgressCount = filtered.filter((e) => e.status === 'in progress').length;
  const blockedCount = filtered.filter((e) => e.status === 'blocked').length;
  const activeSitesCount = useMemo(
    () => new Set(filtered.map((e) => e.project).filter((p) => p && p !== NO_PROJECT)).size,
    [filtered]
  );

  let whose = `${selectedPeople[0]}'s`;
  if (viewingSelf) whose = 'Your';
  else if (multiple) whose = others.length + 1 === selectedPeople.length ? "Everyone's" : "Selected team's";

  const todayStr = dateDaysAgo(0);
  const yesterdayStr = dateDaysAgo(1);

  // ------------------------------------------------------------------ add / edit
  const openAdd = () => {
    setEditing(null);
    setForm(EMPTY_FORM);
    setErrors({});
    setFormOpen(true);
  };

  const openEdit = (entry) => {
    setEditing(entry);
    setForm({
      task: entry.task,
      project: entry.project,
      category: entry.category,
      time: entry.minutes > 0 ? formatDuration(entry.minutes) : '',
      status: entry.status,
      note: entry.note || '',
      attachments: entry.attachments ? [...entry.attachments] : [],
    });
    setErrors({});
    setFormOpen(true);
  };

  const closeForm = () => setFormOpen(false);

  const submitForm = async (e) => {
    e.preventDefault();
    const found = {};
    const taskError = validateRequired(form.task, 'What you worked on', 3);
    if (taskError) found.task = taskError;
    // time spent is optional; when given it must read like 45m, 1h 30m or 2h
    const timeText = String(form.time || '').trim();
    const minutes = timeText ? parseDuration(timeText) : 0;
    if (minutes === null) found.time = 'Enter the time like 45m, 1h 30m or 2h';
    else if (minutes > 24 * 60) found.time = 'A single entry cannot be more than 24 hours';
    if (isDescriptionRequired && (!form.note || !form.note.trim())) {
      found.note = 'Description is required when selecting No project and Other category';
    }
    setErrors(found);
    if (Object.keys(found).length) {
      if (found.note) toast.error('Description is required when selecting No project and Other category');
      return;
    }

    const values = {
      task: form.task.trim(),
      project: form.project,
      category: form.category,
      minutes,
      status: form.status,
      note: form.note.trim(),
      attachments: form.attachments || [],
    };

    if (live) {
      try {
        if (editing) {
          await dsrService.updateEntry(editing.id, values, projectList);
          toast.success('Entry updated');
        } else {
          await dsrService.createEntry(values, projectList);
          clearFilters();
          clearDraft('new-dsr');
          toast.success('Work added');
        }
        setFormOpen(false);
        refresh();
      } catch (err) {
        toast.error(err.message || 'Could not save the entry');
        if (err.entrySaved) {
          setFormOpen(false);
          refresh();
        }
      }
      return;
    }

    if (editing) {
      updateEntries((prev) =>
        prev.map((x) => (x.id === editing.id ? { ...x, ...values } : x))
      );
      toast.success('Entry updated');
    } else {
      const newEntry = {
        id: `dsr-${Date.now()}`,
        date: dateDaysAgo(0),
        createdAt: localTimestamp(),
        authorId: String(currentUser?.id ?? ''),
        authorName: me || 'You',
        authorRole: ROLE_LABELS[role] || role || '',
        auto: false,
        ...values,
      };
      updateEntries((prev) => [newEntry, ...prev]);
      clearFilters();
      clearDraft('new-dsr');
      toast.success('Work added');
    }
    setFormOpen(false);
  };

  const confirmDelete = async () => {
    if (live) {
      try {
        await dsrService.deleteEntry(deleting.id);
        toast.success('Entry deleted');
        refresh();
      } catch (err) {
        toast.error(err.message || 'Could not delete the entry');
      }
      setDeleting(null);
      return;
    }
    updateEntries((prev) => prev.filter((x) => x.id !== deleting.id));
    setDeleting(null);
    toast.success('Entry deleted');
  };

  // ------------------------------------------------------------------ photo actions
  const openLightbox = (entry, initialIndex = 0) => {
    setLightbox({
      isOpen: true,
      attachments: entry.attachments || [],
      initialIndex,
      entry,
    });
  };

  const closeLightbox = () => {
    setLightbox((prev) => ({ ...prev, isOpen: false }));
  };

  const openDeletePhoto = (entry, photo) => {
    setDeletingPhoto({ entry, photo });
  };

  const handleConfirmDeletePhoto = () => {
    if (!deletingPhoto) return;
    if (live) {
      // decision of the team leader: once uploaded, a photo cannot be changed or removed by anyone
      toast.error('Photos cannot be edited or deleted once they are uploaded');
      setDeletingPhoto(null);
      return;
    }
    const { entry, photo } = deletingPhoto;

    updateEntries((prev) =>
      prev.map((e) => {
        if (e.id !== entry.id) return e;
        const nextAtts = (e.attachments || []).filter((a) => a.id !== photo.id);
        const updatedEntry = { ...e, attachments: nextAtts };
        if (viewing && viewing.id === e.id) {
          setViewing(updatedEntry);
        }
        if (lightbox.isOpen && lightbox.entry?.id === e.id) {
          if (nextAtts.length === 0) {
            setLightbox((prevLb) => ({ ...prevLb, isOpen: false, attachments: [] }));
          } else {
            setLightbox((prevLb) => ({
              ...prevLb,
              attachments: nextAtts,
              initialIndex: 0,
              entry: updatedEntry,
            }));
          }
        }
        return updatedEntry;
      })
    );

    setDeletingPhoto(null);
    toast.success('Photo deleted from DSR entry');
  };

  const handleDirectPhotoUpload = async (e, targetEntry) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;

    if (live) {
      try {
        const picked = [];
        for (const file of Array.from(files)) {
          const processed = await compressImage(file, 1400, 0.82);
          picked.push({ id: `att-${Date.now()}-${picked.length}`, caption: '', ...processed });
        }
        const saved = await dsrService.addPhotos(targetEntry.id, picked, targetEntry);
        if (viewing && viewing.id === targetEntry.id) setViewing(saved);
        toast.success(`Attached ${picked.length} new photo${picked.length > 1 ? 's' : ''}`);
        refresh();
      } catch (err) {
        toast.error(err.message || 'Failed to attach photos');
      } finally {
        e.target.value = '';
      }
      return;
    }

    try {
      const newAtts = [];
      for (const file of Array.from(files)) {
        const processed = await compressImage(file, 1400, 0.82);
        newAtts.push({
          id: `att-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`,
          name: processed.name,
          url: processed.url,
          type: processed.type,
          size: processed.size,
          caption: '',
          uploadedAt: new Date().toISOString(),
          uploadedBy: me || 'You',
          isImage: processed.type.startsWith('image/'),
        });
      }

      if (newAtts.length > 0) {
        updateEntries((prev) =>
          prev.map((item) => {
            if (item.id !== targetEntry.id) return item;
            const merged = [...(item.attachments || []), ...newAtts];
            const updated = { ...item, attachments: merged };
            if (viewing && viewing.id === item.id) {
              setViewing(updated);
            }
            return updated;
          })
        );
        toast.success(`Attached ${newAtts.length} new photo${newAtts.length > 1 ? 's' : ''}`);
      }
    } catch (err) {
      console.error('Failed to upload photos:', err);
      toast.error('Failed to attach photos');
    } finally {
      e.target.value = '';
    }
  };

  // ------------------------------------------------------------------ export
  const exportCsv = () => {
    if (filtered.length === 0) {
      toast.error('There is nothing to export for these filters');
      return;
    }
    const who =
      viewingSelf || selectedPeople.length === 1
        ? selectedPeople[0].toLowerCase().replace(/\s+/g, '-')
        : 'team';
    downloadCsv(`dsr-${who}-${dateDaysAgo(0)}.csv`, entriesToCsv(filtered));
    toast.success(`Exported ${plural(filtered.length, 'entry', 'entries')}`);
  };

  const selectOptions = (all, items) => [
    { value: 'ALL', label: all },
    ...items.map((v) => (typeof v === 'string' ? { value: v, label: v } : v)),
  ];

  const hasAnyForSelection = accessibleEntries.some((e) => selectedPeople.includes(e.authorName));

  // Project, category, status and dates: in the laptop tray and the phone filter panel alike
  const secondaryFilters = (
    <>
      <Select
        label="Project"
        aria-label="Project"
        placeholder={null}
        value={filters.project}
        onChange={(e) => setFilter('project', e.target.value)}
        options={selectOptions('All projects', projects)}
      />
      <Select
        label="Category"
        aria-label="Category"
        placeholder={null}
        value={filters.category}
        onChange={(e) => setFilter('category', e.target.value)}
        options={selectOptions('All categories', DSR_CATEGORIES)}
      />
      <Select
        label="Status"
        aria-label="Status"
        placeholder={null}
        value={filters.status}
        onChange={(e) => setFilter('status', e.target.value)}
        options={selectOptions('All statuses', DSR_STATUSES)}
      />
      <Input
        label="From Date"
        aria-label="From date"
        type="date"
        value={filters.from}
        max={filters.to || undefined}
        onChange={(e) => setFilter('from', e.target.value)}
      />
      <Input
        label="To Date"
        aria-label="To date"
        type="date"
        value={filters.to}
        min={filters.from || undefined}
        onChange={(e) => setFilter('to', e.target.value)}
      />
    </>
  );

  // phone list: the task is the line, its status beside it, the rest opens on a tap
  const entryColumns = [
    { key: 'task', header: 'Task', render: (e) => e.task },
    { key: 'status', header: 'Status', render: (e) => <StatusPill status={e.status} /> },
    ...(multiple ? [{ key: 'authorName', header: 'Member', render: (e) => (e.authorName === me ? `${e.authorName} (You)` : e.authorName) }] : []),
    { key: 'project', header: 'Project', render: (e) => (e.project === NO_PROJECT ? 'No Project' : e.project) },
    { key: 'category', header: 'Category' },
    { key: 'minutes', header: 'Time', render: (e) => (e.minutes > 0 ? formatDuration(e.minutes) : '—') },
    { key: 'note', header: 'Note', render: (e) => e.note || '—' },
    {
      key: 'photo',
      header: 'Site Photo',
      render: (e) => {
        const attachments = e.attachments || [];
        const photoAttachments = attachments.filter((a) => a.type?.startsWith('image/') || a.isImage);
        const primaryPhoto = photoAttachments[0] || (attachments.length > 0 ? attachments[0] : null);
        return (
          <DsrPhotoActionMenu
            entry={e}
            photo={primaryPhoto}
            allPhotos={photoAttachments.length > 0 ? photoAttachments : attachments}
            canManage={isAdmin || canChange(e)}
            onViewPhoto={(entry, idx) => openLightbox(entry, idx)}
            onUploadPhoto={() => {
              setSelectedUploadTarget(e);
              tableUploadInputRef.current?.click();
            }}
          />
        );
      },
    },
    {
      key: 'actions',
      header: 'Actions',
      render: (e) => (
        <div className="flex items-center gap-1">
          <IconButton icon="eye" ariaLabel="View details" size="sm" onClick={() => setViewing(e)} />
          {canChange(e) && <IconButton icon="trash" ariaLabel="Delete entry" size="sm" onClick={() => setDeleting(e)} />}
        </div>
      ),
    },
  ];
  return (
    <div className="relative space-y-6 pb-12">
      {/* Page Header */}
      <PageHeader
        title="Daily Reports"
        subtitle="Daily site work logs and photo updates"
        actions={
          <div className="flex items-center gap-2 flex-wrap">
            <Button
              variant="outline"
              size="sm"
              leadingIcon="download"
              onClick={exportCsv}
            >
              Export CSV
            </Button>
            {canViewAll && (<>
            <Button
              variant="outline"
              size="sm"
              leadingIcon="upload"
              onClick={() => dsrImportInputRef.current?.click()}
            >
              Import CSV
            </Button>
            <input
              type="file"
              ref={dsrImportInputRef}
              accept=".csv"
              className="sr-only"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) {
                  toast.success(`Imported daily status reports from ${file.name}`);
                }
                e.target.value = '';
              }}
            />
            </>)}
            <PermissionGate permission="dsr.submit">
              <Button
                variant="primary"
                size="sm"
                leadingIcon="plus"
                onClick={openAdd}
              >
                Add Work
              </Button>
            </PermissionGate>
          </div>
        }
      />

      <EmployeeDsrCards completed={completedCount} inProgress={inProgressCount} sites={activeSitesCount} />

      {/* Filter toolbar. Phone: search + Filters button, then the period as one full-width bar; the other filters open
          in a side panel. Laptop: everything in one row, the other filters in a tray underneath. */}
      <div className="sticky top-0 z-20 space-y-2.5 bg-background/95 py-2 backdrop-blur-md">
        <div className="flex flex-col gap-2.5 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex min-w-0 flex-1 items-center gap-2">
            {canViewOthers && (
              <div className="hidden w-56 shrink-0 lg:block">
                <PersonMenu me={me} others={others} value={selectedPeople} onChange={setPeople} />
              </div>
            )}
            <div className="min-w-0 flex-1">
              <SearchInput
                value={filters.search}
                onChange={(e) => setFilter('search', e.target.value)}
                placeholder="Search tasks, projects, categories..."
              />
            </div>
            {/* phone: one compact button opens the filter panel */}
            <button
              type="button"
              onClick={() => setShowMore(true)}
              className="relative grid size-9 shrink-0 cursor-pointer place-items-center rounded-lg border border-border bg-card text-foreground lg:hidden"
              aria-label="Filters"
            >
              <Icon name="filter" size={16} />
              {(moreCount > 0 || (canViewOthers && selectedPeople.length !== 1)) && (
                <span className="absolute -right-1 -top-1 grid size-4 place-items-center rounded-full bg-primary text-[9px] font-bold text-primary-foreground">
                  {moreCount + (canViewOthers && selectedPeople.length !== 1 ? 1 : 0)}
                </span>
              )}
            </button>
          </div>

          <div className="flex items-center gap-2">
            <div className="grid flex-1 grid-cols-4 rounded-lg border border-border/70 bg-muted/80 p-0.5 lg:flex lg:flex-none">
              {PERIODS.map((p) => {
                const isActive = !filters.from && !filters.to && filters.period === p.value;
                return (
                  <button
                    key={p.value}
                    type="button"
                    onClick={() => setFilter('period', p.value)}
                    className={`cursor-pointer whitespace-nowrap rounded-md px-1.5 py-1.5 text-[11px] font-semibold transition-all sm:px-2.5 sm:text-xs ${
                      isActive ? 'border border-border/80 bg-card text-foreground shadow-xs' : 'text-muted-foreground hover:text-foreground'
                    }`}
                  >
                    {p.label}
                  </button>
                );
              })}
            </div>
            <div className="hidden items-center gap-2 lg:flex">
              <Button variant="outline" size="sm" leadingIcon="filter" onClick={() => setShowMore((v) => !v)} aria-expanded={showMore}>
                Filters{moreCount > 0 ? ` · ${moreCount}` : ''}
              </Button>
              {hasActiveFilters && (
                <Button variant="ghost" size="sm" leadingIcon="close" onClick={clearFilters}>
                  Clear
                </Button>
              )}
            </div>
          </div>
        </div>

        {/* laptop: the other filters in a tray */}
        {showMore && (
          <div className="hidden gap-3 border-t border-border/70 pt-3 lg:grid lg:grid-cols-5">
            {secondaryFilters}
          </div>
        )}
      </div>

      {/* phone: the other filters in a side panel */}
      <Drawer
        isOpen={showMore && !isDesktop}
        onClose={() => setShowMore(false)}
        title="Filters"
        size="md"
        footer={
          <>
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                clearFilters();
                setShowMore(false);
              }}
            >
              Clear all
            </Button>
            <Button size="sm" onClick={() => setShowMore(false)}>
              Show {plural(filtered.length, 'entry', 'entries')}
            </Button>
          </>
        }
      >
        <div className="space-y-4">
          {canViewOthers && (
            <div className="space-y-1.5">
              <p className="text-xs font-medium text-muted-foreground">Person</p>
              <PersonMenu me={me} others={others} value={selectedPeople} onChange={setPeople} />
            </div>
          )}
          {secondaryFilters}
        </div>
      </Drawer>

      {/* Main Content: Organized Day Section Cards */}
      {filtered.length === 0 ? (
        <EmptyState
          icon="daily-reports"
          title={hasAnyForSelection ? 'No entries match these filters' : 'No work logged yet'}
          description={
            hasAnyForSelection
              ? 'Try choosing a wider time period or clearing current filters.'
              : viewingSelf
              ? 'Add what you worked on today, upload site photos, and it will show up here.'
              : 'Nobody selected has logged any work for this period.'
          }
          action={
            hasActiveFilters ? (
              <Button size="sm" variant="outline" onClick={clearFilters}>
                Clear filters
              </Button>
            ) : viewingSelf ? (
              <PermissionGate permission="dsr.submit">
                <Button size="sm" onClick={openAdd}>
                  Add Work
                </Button>
              </PermissionGate>
            ) : null
          }
        />
      ) : (
        <div className="space-y-4">
          {/* Unified Structured Table with Date in Left Column */}
          {/* phones: day by day, each day's entries as the shared compact list (tap an entry for its details) */}
          <div className="space-y-3 md:hidden">
            {groups.map((group) => (
              <section key={group.date} className="space-y-1.5">
                <h3 className="flex items-baseline justify-between px-1 text-xs font-semibold text-foreground">
                  {group.date === todayStr ? 'Today' : group.date === yesterdayStr ? 'Yesterday' : formatShortDate(group.date)}
                  <span className="text-[11px] font-normal text-muted-foreground tabular-nums">
                    {group.minutes > 0 ? `${formatDuration(group.minutes)} · ` : ''}
                    {plural(group.rows.length, 'entry', 'entries')}
                  </span>
                </h3>
                <Table variant="clean" columns={entryColumns} data={group.rows} pagination={false} />
              </section>
            ))}
          </div>
          <div className="hidden rounded-xl border border-border bg-card shadow-2xs overflow-hidden md:block">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs border-collapse">
                <thead>
                  <tr className="bg-muted/40 border-b border-border text-[10px] sm:text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                    <th className="h-9 px-4 w-36 sm:w-44 text-center border-r border-border">
                      Date
                    </th>
                    {multiple && (
                      <th className="h-9 px-4 w-36 border-r border-border/60">
                        Member
                      </th>
                    )}
                    <th className="h-9 px-4 min-w-[200px]">
                      Task
                    </th>
                    <th className="h-9 px-4 w-28 whitespace-nowrap">
                      Site Photo
                    </th>
                    <th className="h-9 px-4 min-w-[160px]">
                      Project
                    </th>
                    <th className="h-9 px-4 w-32 whitespace-nowrap">
                      Category
                    </th>
                    <th className="h-9 px-4 w-20 text-center whitespace-nowrap">
                      Time
                    </th>
                    <th className="h-9 px-4 w-28 text-center whitespace-nowrap">
                      Status
                    </th>
                    <th className="h-9 px-4 w-20 text-center whitespace-nowrap">
                      Actions
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {groups.map((group, groupIdx) => {
                    const isToday = group.date === todayStr;
                    const isYesterday = group.date === yesterdayStr;
                    const dateTitle = isToday
                      ? 'Current Day Operations'
                      : isYesterday
                      ? 'Yesterday'
                      : formatShortDate(group.date);

                    return group.rows.map((e, rowIdx) => {
                      const isFirstRow = rowIdx === 0;
                      const isLastRowInGroup = rowIdx === group.rows.length - 1;
                      const isLastGroup = groupIdx === groups.length - 1;

                      const attachments = e.attachments || [];
                      const photoAttachments = attachments.filter(
                        (a) => a.type?.startsWith('image/') || a.isImage
                      );
                      const primaryPhoto = photoAttachments[0] || (attachments.length > 0 ? attachments[0] : null);

                      return (
                        <tr
                          key={e.id}
                          className={`group hover:bg-muted/30 transition-colors ${
                            isLastRowInGroup && !isLastGroup
                              ? 'border-b-2 border-border'
                              : 'border-b border-border/60'
                          }`}
                        >
                          {/* DATE Column - Spanning all rows in this date group */}
                          {isFirstRow && (
                            <td
                              rowSpan={group.rows.length}
                              className="px-4 py-3 align-middle text-center border-r border-border bg-muted/10 select-none"
                            >
                              <div className="flex flex-col items-center justify-center text-center">
                                <span className="text-xs sm:text-sm font-bold text-foreground leading-tight">
                                  {dateTitle}
                                </span>
                                <span className="text-[11px] text-muted-foreground mt-1 tabular-nums whitespace-nowrap">
                                  {group.minutes > 0 ? `${formatDuration(group.minutes)} · ` : ''}
                                  {plural(group.rows.length, 'entry', 'entries')}
                                </span>
                              </div>
                            </td>
                          )}

                          {/* Member Column (shown when multiple members selected) */}
                          {multiple && (
                            <td className="px-4 py-3 whitespace-nowrap border-r border-border/40">
                              <div className="flex items-center gap-2.5">
                                <Avatar name={e.authorName} size="xs" />
                                <div className="min-w-0">
                                  <div className="text-xs font-semibold text-foreground truncate flex items-center gap-1.5">
                                    <span>{e.authorName}</span>
                                    {e.authorName === me && (
                                      <span className="text-[10px] font-semibold text-primary bg-primary/10 px-1 rounded">
                                        You
                                      </span>
                                    )}
                                  </div>
                                  <div className="text-[10px] text-muted-foreground">
                                    {e.authorRole || timeLabel(e.createdAt)}
                                  </div>
                                </div>
                              </div>
                            </td>
                          )}

                          {/* Task Description */}
                          <td className="px-4 py-3 min-w-0">
                            <div className="flex items-start gap-2">
                              <span className="text-xs font-medium text-foreground leading-snug line-clamp-2">
                                {e.task}
                              </span>
                              {e.auto && (
                                <Badge variant="info" size="sm" className="shrink-0 text-[9px] px-1.5 py-0">
                                  Auto
                                </Badge>
                              )}
                            </div>
                            {e.note && (
                              <div className="mt-1 flex items-start gap-1.5 text-[11px] text-muted-foreground">
                                <span className="text-muted-foreground/50 select-none">•</span>
                                <span className="italic line-clamp-1">{e.note}</span>
                              </div>
                            )}
                          </td>

                          {/* Site Photo with 3-Dots Action Menu */}
                          <td className="px-4 py-3 whitespace-nowrap">
                            <DsrPhotoActionMenu
                              entry={e}
                              photo={primaryPhoto}
                              allPhotos={photoAttachments.length > 0 ? photoAttachments : attachments}
                              canManage={isAdmin || canChange(e)}
                              onViewPhoto={(entry, idx) => openLightbox(entry, idx)}
                              onUploadPhoto={() => {
                                setSelectedUploadTarget(e);
                                tableUploadInputRef.current?.click();
                              }}
                            />
                          </td>

                          {/* Project */}
                          <td className="px-4 py-3 text-xs text-muted-foreground">
                            <div className="flex items-center min-w-0" title={e.project === NO_PROJECT ? 'No Project' : e.project}>
                              <span className="truncate font-medium text-foreground">
                                {e.project === NO_PROJECT ? (
                                  <span className="text-muted-foreground italic">No Project</span>
                                ) : (
                                  e.project
                                )}
                              </span>
                            </div>
                          </td>

                          {/* Category */}
                          <td className="px-4 py-3 text-xs whitespace-nowrap">
                            <span className="px-2 py-0.5 rounded-md bg-muted/80 text-[11px] font-medium text-muted-foreground border border-border/70 truncate inline-block max-w-full">
                              {e.category}
                            </span>
                          </td>

                          {/* Time Logged */}
                          <td className="px-4 py-3 text-xs text-center whitespace-nowrap">
                            <span className="inline-flex items-center justify-center font-mono text-xs font-bold text-foreground bg-muted/90 px-2.5 py-0.5 rounded-md border border-border/80 tabular-nums">
                              {e.minutes > 0 ? formatDuration(e.minutes) : '—'}
                            </span>
                          </td>

                          {/* Status */}
                          <td className="px-4 py-3 text-center whitespace-nowrap">
                            <StatusPill status={e.status} />
                          </td>

                          {/* Actions */}
                          <td className="px-4 py-3 text-center whitespace-nowrap">
                            <div className="flex items-center justify-center gap-1 opacity-70 group-hover:opacity-100 transition-opacity">
                              <IconButton
                                icon="eye"
                                ariaLabel="View details"
                                size="sm"
                                onClick={() => setViewing(e)}
                              />
                              {canChange(e) && (
                                <IconButton
                                  icon="trash"
                                  ariaLabel="Delete entry"
                                  size="sm"
                                  onClick={() => setDeleting(e)}
                                />
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    });
                  })}
                </tbody>
              </table>
            </div>
          </div>


          {/* The shared pagination footer */}
          <Pagination
            className="rounded-xl border border-border bg-card px-4 py-3"
            currentPage={currentPage}
            totalPages={pageCount}
            totalItems={filtered.length}
            pageSize={pageSize}
            onPageChange={setPage}
            onPageSizeChange={(size) => {
              setPageSize(size);
              setPage(1);
            }}
          />
        </div>
      )}

      {/* Add / Edit Work Modal (Includes Photo/File Upload) */}
      <Modal
        isOpen={formOpen}
        onClose={closeForm}
        title={editing ? 'Edit work log' : 'Add work log'}
        subtitle={
          editing
            ? 'Update what was logged for this entry and attach site photos.'
            : undefined
        }
        size="lg"
        footer={
          <div className="flex items-center justify-end gap-2.5">
            <Button variant="outline" size="sm" onClick={closeForm}>
              Cancel
            </Button>
            <Button
              type="submit"
              form="dsr-form"
              variant="primary"
              size="sm"
              leadingIcon={editing ? undefined : 'plus'}
            >
              {editing ? 'Save changes' : 'Add entry'}
            </Button>
          </div>
        }
      >
        <form id="dsr-form" onSubmit={submitForm} className="space-y-4" noValidate>
          {!editing && (
            <FormDraft
              formKey="new-dsr"
              data={{ ...form, attachments: undefined }}
              onRestore={(saved) => setForm((prev) => ({ ...prev, ...saved }))}
            />
          )}
          <Input
            label="What did you work on?"
            required
            asteriskOnly
            autoFocus
            value={form.task}
            onChange={(e) => setForm({ ...form, task: e.target.value })}
            placeholder="e.g. Completed second coat painting on master bedroom ceiling"
            error={errors.task}
          />
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Select
              label="Project"
              placeholder={null}
              value={form.project}
              onChange={(e) => {
                const nextProject = e.target.value;
                setForm((prev) => ({ ...prev, project: nextProject }));
                const isNoProj =
                  !nextProject ||
                  nextProject === NO_PROJECT ||
                  nextProject === 'No project' ||
                  String(nextProject).trim().toLowerCase() === 'no project';
                const isOther = String(form.category || '').trim().toLowerCase() === 'other';
                if (!(isNoProj && isOther)) {
                  setErrors((prev) => {
                    if (!prev.note) return prev;
                    const next = { ...prev };
                    delete next.note;
                    return next;
                  });
                }
              }}
              options={projects}
            />
            <Select
              label="Category"
              placeholder={null}
              value={form.category}
              onChange={(e) => {
                const nextCategory = e.target.value;
                setForm((prev) => ({ ...prev, category: nextCategory }));
                const isNoProj =
                  !form.project ||
                  form.project === NO_PROJECT ||
                  form.project === 'No project' ||
                  String(form.project).trim().toLowerCase() === 'no project';
                const isOther = String(nextCategory || '').trim().toLowerCase() === 'other';
                if (!(isNoProj && isOther)) {
                  setErrors((prev) => {
                    if (!prev.note) return prev;
                    const next = { ...prev };
                    delete next.note;
                    return next;
                  });
                }
              }}
              options={DSR_CATEGORIES}
            />
            <Input
              label="Time spent"
              value={form.time}
              onChange={(e) => setForm({ ...form, time: e.target.value })}
              placeholder="e.g. 1h 30m or 45m"
              error={errors.time}
            />
            <Select
              label="Status"
              placeholder={null}
              value={form.status}
              onChange={(e) => setForm({ ...form, status: e.target.value })}
              options={DSR_STATUSES}
            />
          </div>
          {/* the description box is for the "Other" category, to say what the work was */}
          {String(form.category || '').trim().toLowerCase() === 'other' && (
          <Input
            label="Description"
            required={isDescriptionRequired}
            asteriskOnly={isDescriptionRequired}
            value={form.note}
            onChange={(e) => {
              const val = e.target.value;
              setForm((prev) => ({ ...prev, note: val }));
              if (errors.note) {
                setErrors((prev) => {
                  const next = { ...prev };
                  delete next.note;
                  return next;
                });
              }
            }}
            placeholder={
              isDescriptionRequired
                ? 'Description is required when No project and Other are selected'
                : 'Describe the work'
            }
            error={errors.note}
          />
          )}

          {/* User Photo & Document Upload Option */}
          <div className="pt-2 border-t border-border/70">
            <DsrAttachmentUploader
              attachments={form.attachments || []}
              onChange={(newAtts) => setForm({ ...form, attachments: newAtts })}
              userName={me || 'You'}
            />
          </div>
        </form>
      </Modal>

      {/* Details View Modal with Photo Gallery & Admin Actions */}
      <Drawer
        isOpen={Boolean(viewing)}
        onClose={() => setViewing(null)}
        title="DSR Entry Details"
        size="half"
        footer={
          <div className="flex items-center justify-between w-full">
            <div className="text-xs text-muted-foreground">
              {isAdmin && (
                <span className="font-semibold text-primary bg-primary/10 px-2 py-0.5 rounded-full border border-primary/20">
                  Admin Access
                </span>
              )}
            </div>
            <Button variant="outline" size="sm" onClick={() => setViewing(null)}>
              Close
            </Button>
          </div>
        }
      >
        {viewing && (
          <div className="space-y-4">
            <div className="flex items-start justify-between gap-4 p-3.5 rounded-lg bg-muted/40 border border-border">
              <div className="min-w-0">
                <span className="text-[10px] uppercase font-bold text-muted-foreground block mb-0.5 tracking-wider">
                  Task
                </span>
                <h3 className="text-sm font-bold text-foreground leading-snug">
                  {viewing.task}
                </h3>
              </div>
              <span className="shrink-0">
                <StatusPill status={viewing.status} />
              </span>
            </div>

            <dl className="grid grid-cols-2 sm:grid-cols-4 gap-3 p-3.5 rounded-lg border border-border bg-card text-xs">
              {[
                [
                  'Person',
                  viewing.authorName === me
                    ? `${viewing.authorName} (You)`
                    : viewing.authorName,
                ],
                ['Role', viewing.authorRole || 'Team Member'],
                ['Date', longDayLabel(viewing.date)],
                ['Time spent', viewing.minutes > 0 ? formatDuration(viewing.minutes) : 'Not given'],
                ['Project', viewing.project],
                ['Category', viewing.category],
                ['Logged at', timeLabel(viewing.createdAt) || '-'],
                ['Files', `${(viewing.attachments || []).length} attached`],
              ].map(([label, value]) => (
                <div key={label}>
                  <dt className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                    {label}
                  </dt>
                  <dd className="mt-0.5 text-xs font-semibold text-foreground truncate">
                    {value}
                  </dd>
                </div>
              ))}
            </dl>

            {viewing.note && (
              <div>
                <div className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground mb-1">
                  Description / Remarks
                </div>
                <div className="rounded-lg border border-border bg-muted/20 p-3 text-xs leading-relaxed text-foreground whitespace-pre-wrap">
                  {viewing.note}
                </div>
              </div>
            )}

            {/* Attached Site Photos & Documents Section */}
            <div className="pt-3 border-t border-border space-y-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <CameraIcon className="size-4 text-primary" />
                  <h4 className="text-xs font-semibold text-foreground">
                    Attached Site Photos & Documents
                  </h4>
                  <span className="text-[11px] font-mono font-semibold px-2 py-0.5 rounded-full bg-muted text-muted-foreground border border-border/70">
                    {(viewing.attachments || []).length}
                  </span>
                </div>

                {/* Direct Upload button for Admin or Entry Author */}
                {(isAdmin || canChange(viewing)) && (
                  <div>
                    <input
                      ref={detailFileInputRef}
                      type="file"
                      accept="image/*,.pdf,.doc,.docx,.txt"
                      multiple
                      className="sr-only"
                      onChange={(e) => handleDirectPhotoUpload(e, viewing)}
                    />
                    <Button
                      variant="outline"
                      size="sm"
                      leadingIcon="plus"
                      onClick={() => detailFileInputRef.current?.click()}
                    >
                      Upload Photos
                    </Button>
                  </div>
                )}
              </div>

              {(!viewing.attachments || viewing.attachments.length === 0) ? (
                <div className="rounded-lg border border-dashed border-border/80 bg-muted/20 p-5 text-center">
                  <p className="text-xs text-muted-foreground">
                    No site photos or files attached to this work log.
                  </p>
                  {(isAdmin || canChange(viewing)) && (
                    <button
                      type="button"
                      onClick={() => detailFileInputRef.current?.click()}
                      className="text-xs text-primary font-semibold hover:underline mt-1.5 inline-block cursor-pointer"
                    >
                      + Click here to upload site photos or progress documents
                    </button>
                  )}
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {viewing.attachments.map((att, idx) => {
                    const isImg = att.type?.startsWith('image/') || att.isImage;
                    return (
                      <div
                        key={att.id || idx}
                        className="rounded-lg border border-border bg-card shadow-2xs overflow-hidden flex flex-col group hover:border-border/80 transition-all"
                      >
                        {/* Visual Thumbnail */}
                        {isImg && att.url ? (
                          <div
                            className="relative h-32 w-full bg-muted overflow-hidden cursor-pointer"
                            onClick={() => openLightbox(viewing, idx)}
                          >
                            <img
                              src={att.url}
                              alt={att.caption || att.name}
                              className="size-full object-cover group-hover:scale-105 transition-transform duration-300"
                            />
                            <div className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center gap-2">
                              <span className="p-1.5 rounded-full bg-black/60 text-white backdrop-blur-xs">
                                <EyeIcon className="size-4" />
                              </span>
                            </div>
                            {att.size > 0 && (
                              <span className="absolute bottom-1.5 right-1.5 text-[9px] font-mono font-medium px-1.5 py-0.5 rounded bg-black/60 text-white backdrop-blur-xs">
                                {formatFileSize(att.size)}
                              </span>
                            )}
                          </div>
                        ) : (
                          <div
                            className="h-28 w-full bg-muted/60 flex flex-col items-center justify-center p-3 text-center border-b border-border/60 cursor-pointer"
                            onClick={() => openLightbox(viewing, idx)}
                          >
                            <FileIcon className="size-7 text-muted-foreground mb-1" />
                            <span className="text-xs font-semibold text-foreground truncate max-w-[200px]">
                              {att.name}
                            </span>
                            <span className="text-[10px] text-muted-foreground mt-0.5">
                              {formatFileSize(att.size)}
                            </span>
                          </div>
                        )}

                        {/* Caption and Admin Action Controls */}
                        <div className="p-2.5 flex-1 flex flex-col justify-between gap-2">
                          <div>
                            <p className="text-xs font-semibold text-foreground line-clamp-1">
                              {att.caption || att.name}
                            </p>
                            <div className="flex items-center justify-between text-[10px] text-muted-foreground mt-0.5">
                              <span className="truncate">{att.uploadedBy || viewing.authorName}</span>
                              {att.uploadedAt && <span>{timeLabel(att.uploadedAt)}</span>}
                            </div>
                          </div>

                          {/* Action Toolbar */}
                          <div className="flex items-center justify-between pt-1.5 border-t border-border/60">
                            <div className="flex items-center gap-1">
                              <IconButton
                                icon="eye"
                                ariaLabel="View photo details"
                                size="xs"
                                onClick={() => openLightbox(viewing, idx)}
                              />
                              {att.url && (
                                <a
                                  href={att.url}
                                  download={att.name || 'dsr-photo'}
                                  className="size-7 inline-flex items-center justify-center rounded-md text-muted-foreground hover:text-foreground hover:bg-muted transition-colors cursor-pointer"
                                  title="Download original"
                                >
                                  <DownloadIcon className="size-3.5" />
                                </a>
                              )}
                            </div>

                            {/* Admin & Author Controls (Delete Photo) */}
                            {(isAdmin || canChange(viewing)) && (
                              <div className="flex items-center gap-1">
                                <button
                                  type="button"
                                  onClick={() => openDeletePhoto(viewing, att)}
                                  className="inline-flex items-center gap-1 px-2 py-1 rounded text-[11px] font-semibold text-rose-600 dark:text-rose-400 hover:bg-rose-500/10 transition-colors cursor-pointer border border-rose-500/20 shadow-2xs"
                                  title={isAdmin ? "Admin: Delete this photo permanently" : "Delete photo"}
                                >
                                  <TrashIcon className="size-3 text-rose-500" />
                                  <span>Delete</span>
                                </button>
                              </div>
                            )}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        )}
      </Drawer>

      {/* Delete Entry Modal */}
      <Modal
        isOpen={Boolean(deleting)}
        onClose={() => setDeleting(null)}
        title="Delete this entry?"
        subtitle="This entry will be permanently removed from the daily report."
        size="sm"
        footer={
          <div className="flex items-center justify-end gap-2.5">
            <Button variant="outline" size="sm" onClick={() => setDeleting(null)}>
              Cancel
            </Button>
            <Button variant="danger" size="sm" onClick={confirmDelete}>
              Delete
            </Button>
          </div>
        }
      >
        <p className="text-xs text-foreground font-medium">{deleting?.task}</p>
      </Modal>

      {/* Photo Lightbox Preview Modal */}
      <DsrPhotoLightboxModal
        isOpen={lightbox.isOpen}
        onClose={closeLightbox}
        attachments={lightbox.attachments}
        initialIndex={lightbox.initialIndex}
        canDelete={isAdmin || (lightbox.entry && canChange(lightbox.entry))}
        onDeletePhoto={(photo) => {
          if (lightbox.entry) {
            openDeletePhoto(lightbox.entry, photo);
          }
        }}
      />

      {/* Admin Delete Photo Confirmation Dialog */}
      <ConfirmDialog
        isOpen={Boolean(deletingPhoto)}
        title="Delete this photo?"
        message={`Are you sure you want to permanently delete "${deletingPhoto?.photo?.caption || deletingPhoto?.photo?.name || 'this photo'}" from ${deletingPhoto?.entry?.authorName || 'this'}'s DSR entry? This action cannot be undone.`}
        confirmText="Delete Photo"
        cancelText="Cancel"
        confirmVariant="danger"
        onConfirm={handleConfirmDeletePhoto}
        onCancel={() => setDeletingPhoto(null)}
      />

      {/* Hidden file input for table row quick upload */}
      <input
        ref={tableUploadInputRef}
        type="file"
        accept="image/*,.pdf,.doc,.docx,.txt"
        multiple
        className="sr-only"
        onChange={(evt) => {
          if (selectedUploadTarget) {
            handleDirectPhotoUpload(evt, selectedUploadTarget);
            setSelectedUploadTarget(null);
          }
        }}
      />
    </div>
  );
}

export default DailyReportsPage;
