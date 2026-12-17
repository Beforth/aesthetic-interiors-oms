'use client';

import React, { useState, useEffect, useMemo, useRef } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { holidayService, WEEKDAYS } from '../services/holidayService';
import { useToast } from '../context/ToastContext';
import { cn } from '../lib/utils';
import Button from '../components/ui/Button';
import { Badge } from '../components/ui/badge';
import ConfirmDialog from '../components/ui/ConfirmDialog';
import Pagination from '../components/ui/Pagination';
import Table from '../components/ui/Table';
import { usePagination } from '../hooks/usePagination';
import {
  PlusIcon,
  ArrowLeftIcon,
  TrashIcon,
  EditIcon,
  BadgeCheckIcon,
  SaveIcon,
  BoxIcon,
  SearchIcon,
  CheckIcon,
  EyeIcon,
  XIcon,
} from '../components/ui/icons';
import DateInput from '../components/ui/DateInput';
import SelectField from '../components/ui/SelectField';
import SearchInput from '../components/ui/SearchInput';
import MobileFilters from '../components/ui/MobileFilters';
import Input from '../components/ui/Input';
import HolidayTable from '../components/domain/HolidayTable';
import FormDraft, { clearDraft, useDraftOpener } from '../components/domain/FormDraft';

function formatDateDisplay(isoStr) {
  if (!isoStr) return '—';
  try {
    const [y, m, d] = isoStr.split('-').map(Number);
    const date = new Date(y, m - 1, d);
    return date.toLocaleDateString('en-IN', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
    });
  } catch {
    return isoStr;
  }
}

export function HolidayListsPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const toast = useToast();

  const [holidayLists, setHolidayLists] = useState([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL'); // 'ALL' | 'ACTIVE' | 'INACTIVE'
  const [isCreating, setIsCreating] = useState(
    () => location.pathname.includes('/new') || location.search.includes('new=true')
  );
  const [editingId, setEditingId] = useState(null);
  const [listPendingDelete, setListPendingDelete] = useState(null);

  // Form State for "New Holiday List"
  const [formName, setFormName] = useState('FY 2026–2027 Holidays');
  const [fromDate, setFromDate] = useState('2026-04-01');
  const [toDate, setToDate] = useState('2027-03-31');
  const [weeklyOffDay, setWeeklyOffDay] = useState('Sunday');
  const [builderHolidays, setBuilderHolidays] = useState([]);
  const [merged, setMerged] = useState(false); // one list by date, or weekly offs and holidays apart
  const [nameError, setNameError] = useState(false);
  const nameInputRef = useRef(null);

  // Quick single custom holiday adder
  const [customDate, setCustomDate] = useState('');
  const [customName, setCustomName] = useState('');
  const [editingRow, setEditingRow] = useState(null);
  const [editingRowName, setEditingRowName] = useState('');
  const [editingRowIsWorking, setEditingRowIsWorking] = useState(false);
  const [tableSearch, setTableSearch] = useState('');

  // Reload from the backend, with the local list as a fallback.
  const reloadLists = async () => {
    try {
      const rows = await holidayService.getHolidayLists();
      setHolidayLists(Array.isArray(rows) ? rows : []);
    } catch (error) {
      toast.error(error?.message || 'Failed to load holiday lists');
    }
  };

  useEffect(() => {
    reloadLists();
    window.addEventListener('osm_holidays_updated', reloadLists);
    return () => window.removeEventListener('osm_holidays_updated', reloadLists);
  }, []);

  // Filtered lists in directory
  const filteredLists = useMemo(() => {
    return holidayLists.filter((list) => {
      // 1. Status filter
      if (statusFilter === 'ACTIVE' && !list.isDefault) return false;
      if (statusFilter === 'INACTIVE' && list.isDefault) return false;

      // 2. Search query filter
      if (!searchQuery.trim()) return true;
      const q = searchQuery.toLowerCase().trim();
      const matchName = list.name.toLowerCase().includes(q);
      const matchDates =
        list.fromDate?.toLowerCase().includes(q) || list.toDate?.toLowerCase().includes(q);
      const matchWeekly = list.weeklyOffDay?.toLowerCase().includes(q);
      return matchName || matchDates || matchWeekly;
    });
  }, [holidayLists, searchQuery, statusFilter]);

  // Filtered Builder Holidays table
  const filteredTableHolidays = useMemo(() => {
    if (!tableSearch.trim()) return builderHolidays;
    const q = tableSearch.toLowerCase().trim();
    return builderHolidays.filter((h) => {
      return (
        h.name.toLowerCase().includes(q) ||
        h.date.toLowerCase().includes(q) ||
        h.dayOfWeek?.toLowerCase().includes(q) ||
        h.type?.toLowerCase().includes(q)
      );
    });
  }, [builderHolidays, tableSearch]);

  const byDate = useMemo(
    () => [...filteredTableHolidays].sort((a, b) => a.date.localeCompare(b.date)),
    [filteredTableHolidays]
  );
  const weeklyRows = byDate.filter((h) => h.type === 'weekly_off');
  const holidayRows = byDate.filter((h) => h.type !== 'weekly_off');

  // Client-side pagination (10 / 25 / 30 rows per page, default 10)
  const listPager = usePagination(filteredLists);
  const listActions = (list) => {
    const isDefault = list.isDefault;
    return (
      <div className="flex items-center justify-end gap-1.5 w-[96px] ml-auto">
        {/* Slot 1: Set as Active */}
        {!isDefault ? (
          <button
            type="button"
            onClick={() => handleSetDefault(list.id, list.name)}
            title="Set as Active"
            data-tooltip="Set as Active"
            className="size-7 rounded-md flex items-center justify-center text-primary hover:bg-primary/10 transition-colors cursor-pointer shrink-0"
          >
            <CheckIcon className="size-4" />
          </button>
        ) : (
          <div
            title="Current Active Schedule"
            data-tooltip="Active Schedule"
            className="size-7 rounded-md flex items-center justify-center text-success shrink-0"
          >
            <CheckIcon className="size-4" />
          </div>
        )}

        {/* Slot 2: View / Edit Schedule */}
        <button
          type="button"
          onClick={() => handleEditList(list)}
          title="View Schedule"
          data-tooltip="View Schedule"
          className="size-7 rounded-md flex items-center justify-center text-muted-foreground hover:text-primary hover:bg-primary/10 transition-colors cursor-pointer shrink-0"
        >
          <EyeIcon className="size-3.5" />
        </button>

        {/* Slot 3: Delete Schedule */}
        <button
          type="button"
          onClick={() => setListPendingDelete(list)}
          title="Delete"
          data-tooltip="Delete"
          className="size-7 rounded-md flex items-center justify-center text-muted-foreground hover:text-destructive hover:bg-destructive/10 transition-colors cursor-pointer shrink-0"
        >
          <TrashIcon className="size-3.5" />
        </button>
      </div>
    );
  };
  // phone list: the schedule's name is the line, its status beside it, the rest opens on a tap
  const listColumns = [
    { key: 'name', header: 'Schedule Name' },
    {
      key: 'status',
      header: 'Status',
      render: (list) => (list.isDefault ? <Badge variant="success">Active</Badge> : <Badge variant="neutral">Inactive</Badge>),
    },
    { key: 'period', header: 'Valid Period', render: (list) => `${formatDateDisplay(list.fromDate)} — ${formatDateDisplay(list.toDate)}` },
    { key: 'days', header: 'Total Days', render: (list) => `${list.totalHolidays || list.holidays?.length || 0} Days` },
    { key: 'weeklyOffDay', header: 'Weekly Off', render: (list) => list.weeklyOffDay || 'Sunday' },
    { key: 'actions', header: 'Actions', render: listActions },
  ];


  // Open Builder for New List
  const handleOpenBuilder = () => {
    setEditingId(null);
    setFormName('FY 2026–2027 Holidays');
    setFromDate('2026-04-01');
    setToDate('2027-03-31');
    setWeeklyOffDay('Sunday');
    setBuilderHolidays([]);
    setMerged(false);
    setCustomDate('');
    setCustomName('');
    setTableSearch('');
    setIsCreating(true);
  };

  useDraftOpener('new-holiday-list', 'New holiday list', handleOpenBuilder);
  const draftKey = editingId ? `edit-holiday-list-${editingId}` : 'new-holiday-list';

  // Open Builder to Edit an Existing List
  const handleEditList = (list) => {
    setEditingId(list.id);
    setFormName(list.name || '');
    setFromDate(list.fromDate || '2026-04-01');
    setToDate(list.toDate || '2027-03-31');
    setWeeklyOffDay(list.weeklyOffDay || 'Sunday');
    setBuilderHolidays(list.holidays || []);
    setMerged(Boolean(list.merged));
    setCustomDate('');
    setCustomName('');
    setTableSearch('');
    setIsCreating(true);
  };

  // Add Weekly Offs
  const handleAddWeeklyOffs = () => {
    if (!fromDate || !toDate) {
      toast.error('Please specify both From Date and To Date first.');
      return;
    }
    if (fromDate > toDate) {
      toast.error('From Date cannot be after To Date.');
      return;
    }

    const generated = holidayService.generateWeeklyOffs(fromDate, toDate, weeklyOffDay);
    if (generated.length === 0) {
      toast.error(`No ${weeklyOffDay}s found in the specified date range.`);
      return;
    }

    addRows(generated, `weekly offs (${weeklyOffDay})`);
  };

  // Add National Holidays
  const handleAddNationalHolidays = () => {
    if (!fromDate || !toDate) {
      toast.error('Please specify both From Date and To Date first.');
      return;
    }
    if (fromDate > toDate) {
      toast.error('From Date cannot be after To Date.');
      return;
    }

    const fixed = holidayService.getFixedIndianHolidays(fromDate, toDate);
    if (fixed.length === 0) {
      toast.error('No national holidays fall within this date range.');
      return;
    }

    addRows(fixed, 'national holidays');
  };

  // Adds the rows that are not there yet. A holiday and a weekly off may fall on the same date.
  const addRows = (rows, what) => {
    const key = (h) => `${h.date}-${h.type === 'weekly_off'}`;
    const have = new Set(builderHolidays.map(key));
    const fresh = rows.filter((row) => !have.has(key(row)));
    if (fresh.length === 0) {
      toast.info(`Those ${what} are already in the list.`);
      return;
    }
    setBuilderHolidays((prev) => [...prev, ...fresh]);
    toast.success(`Added ${fresh.length} ${what}.`);
  };

  const clearRows = (type) => setBuilderHolidays((prev) => prev.filter((h) => h.type !== type));

  // Add single custom holiday
  const handleAddCustomRow = (e) => {
    e.preventDefault();
    if (!customDate) {
      toast.error('Please select a date for the custom holiday.');
      return;
    }
    if (!customName.trim()) {
      toast.error('Please enter a holiday description/name.');
      return;
    }

    const dateObj = new Date(customDate + 'T00:00:00');
    const dayOfWeek = dateObj.toLocaleDateString('en-US', { weekday: 'long' });

    const newRow = {
      id: `custom-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
      date: customDate,
      name: customName.trim(),
      type: 'custom',
      dayOfWeek,
    };

    setBuilderHolidays((prev) => {
      const filtered = prev.filter((h) => h.date !== customDate || h.type === 'weekly_off');
      const merged = [...filtered, newRow].sort((a, b) => a.date.localeCompare(b.date));
      return merged;
    });

    toast.success(`Holiday "${customName.trim()}" added to list.`);
    setCustomDate('');
    setCustomName('');
  };

  // Toggle Work ON / Weekly Off for a specific day (e.g. employee works on Sunday)
  const handleToggleWorkDay = (id) => {
    setBuilderHolidays((prev) =>
      prev.map((item) => {
        if (item.id !== id) return item;
        const willBeWorking = !item.isWorkingDay;
        const currentName = item.name || '';
        let newName = currentName;
        if (willBeWorking) {
          if (!currentName.includes('Work ON')) {
            newName = currentName.replace(' (Weekly Off)', '') + ' (Work ON)';
          }
        } else {
          newName = currentName.replace(' (Work ON)', '').replace(' (Work ON - Overridden)', '') + ' (Weekly Off)';
        }
        return {
          ...item,
          isWorkingDay: willBeWorking,
          status: willBeWorking ? 'ON' : 'WEEKLY_OFF',
          name: newName,
        };
      })
    );

    const target = builderHolidays.find((h) => h.id === id);
    if (target) {
      if (!target.isWorkingDay) {
        toast.success(`${target.dayOfWeek || 'Day'} (${formatDateDisplay(target.date)}) marked as Work ON (Employees will work)`);
      } else {
        toast.info(`${target.dayOfWeek || 'Day'} (${formatDateDisplay(target.date)}) reverted to Weekly Off`);
      }
    }
  };

  // Open modal to edit single schedule row
  const handleOpenEditRowModal = (item) => {
    setEditingRow(item);
    setEditingRowName(item.name || '');
    setEditingRowIsWorking(!!item.isWorkingDay);
  };

  // Save row edit
  const handleSaveRowEdit = () => {
    if (!editingRow) return;
    setBuilderHolidays((prev) =>
      prev.map((item) => {
        if (item.id !== editingRow.id) return item;
        return {
          ...item,
          name: editingRowName.trim() || item.name,
          isWorkingDay: editingRowIsWorking,
          status: editingRowIsWorking ? 'ON' : (item.type === 'weekly_off' ? 'WEEKLY_OFF' : 'OFF'),
        };
      })
    );
    toast.success('Schedule entry updated successfully');
    setEditingRow(null);
  };

  // Remove single row from builder
  const handleRemoveBuilderRow = (id) => {
    setBuilderHolidays((prev) => prev.filter((h) => h.id !== id));
  };

  // Save new or updated Holiday List
  const handleSaveHolidayList = async () => {
    if (!formName.trim()) {
      setNameError(true);
      toast.error('Please enter a name for the Holiday List.');
      if (nameInputRef.current) {
        nameInputRef.current.scrollIntoView({ behavior: 'smooth', block: 'center' });
        nameInputRef.current.focus();
      }
      return;
    }
    if (!fromDate || !toDate) {
      toast.error('Please specify the date range (From Date and To Date).');
      return;
    }
    if (fromDate > toDate) {
      toast.error('From Date cannot be after To Date.');
      return;
    }

    try {
      if (editingId) {
        await holidayService.updateHolidayList(editingId, {
          name: formName.trim(),
          fromDate,
          toDate,
          weeklyOffDay,
          merged,
          holidays: builderHolidays,
        });
        toast.success(`Holiday Schedule "${formName.trim()}" updated successfully!`);
      } else {
        const created = await holidayService.createHolidayList({
          name: formName.trim(),
          fromDate,
          toDate,
          weeklyOffDay,
          merged,
          holidays: builderHolidays,
        });
        toast.success(`Holiday Schedule "${created?.name || formName.trim()}" created with ${created?.totalHolidays ?? builderHolidays.length} holidays!`);
      }
    } catch (error) {
      toast.error(error?.message || 'Failed to save holiday schedule');
      return;
    }

    clearDraft(draftKey);
    setIsCreating(false);
    setEditingId(null);
    await reloadLists();
  };

  // Set Default Schedule
  const handleSetDefault = async (id, name) => {
    try {
      await holidayService.setDefaultList(id);
      toast.success(`"${name}" is now the active company holiday schedule.`);
      await reloadLists();
    } catch {
      toast.error('Failed to set default holiday schedule');
    }
  };

  // Confirm Delete List
  const handleConfirmDelete = async () => {
    if (!listPendingDelete) return;
    try {
      await holidayService.deleteHolidayList(listPendingDelete.id);
      toast.success(`Holiday List "${listPendingDelete.name}" deleted.`);
      setListPendingDelete(null);
      await reloadLists();
    } catch {
      toast.error('Failed to delete holiday list');
    }
  };

  return (
    <div className="space-y-5 pb-12 animate-in fade-in duration-200">
      {/* ========================================================================= */}
      {/* 1. BUILDER VIEW: Clean 2-Card Layout (Aligned & BefUI Compliant)          */}
      {/* ========================================================================= */}
      {isCreating ? (
        <div className="space-y-5">
          {/* Header with Back button and Actions */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => {
                  setIsCreating(false);
                  setEditingId(null);
                }}
                className="size-9 rounded-lg flex items-center justify-center text-muted-foreground hover:text-foreground hover:bg-muted border border-border transition-colors cursor-pointer shrink-0"
                data-page-back
                title="Back to Holiday Lists"
                data-tooltip="Back to Holiday Lists"
                aria-label="Back"
              >
                <ArrowLeftIcon className="size-4" />
              </button>
              <div>
                <h1 className="text-2xl font-semibold tracking-tight text-foreground">
                  {editingId ? 'Edit Holiday Schedule' : 'New Holiday Schedule'}
                </h1>
                <p className="text-xs text-muted-foreground mt-0.5">
                  Configure company holiday calendar and generate weekly rest days
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2 self-start sm:self-auto">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => {
                  setIsCreating(false);
                  setEditingId(null);
                }}
              >
                Cancel
              </Button>
              <Button
                type="button"
                variant="primary"
                size="sm"
                onClick={handleSaveHolidayList}
                className="gap-1.5"
              >
                <SaveIcon className="size-4" />
                <span>{editingId ? 'Save Changes' : 'Create Holiday List'}</span>
              </Button>
            </div>
          </div>

          <FormDraft
            formKey={draftKey}
            data={{ formName, fromDate, toDate, weeklyOffDay, merged, builderHolidays, customDate, customName }}
            onRestore={(saved) => {
              setFormName(saved.formName);
              setFromDate(saved.fromDate);
              setToDate(saved.toDate);
              setWeeklyOffDay(saved.weeklyOffDay);
              setMerged(saved.merged);
              setBuilderHolidays(saved.builderHolidays);
              setCustomDate(saved.customDate);
              setCustomName(saved.customName);
            }}
          />
          {/* Card 1: Configuration Form & Generator Toolbar */}
          <div className="bg-card border border-border rounded-xl p-4 sm:p-5 shadow-2xs space-y-4">
            {/* Row 1: 4 Equal Grid Columns with clean vertical alignment */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
              <div className="space-y-1.5">
                <label className="text-[11px] font-bold text-muted-foreground uppercase tracking-wider block">
                  Holiday List Name <span className="text-destructive">*</span>
                </label>
                <Input
                  ref={nameInputRef}
                  type="text"
                  value={formName}
                  onChange={(e) => {
                    setFormName(e.target.value);
                    if (nameError) setNameError(false);
                  }}
                  placeholder="e.g. FY 2026–2027 Holidays"
                  className="w-full"
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-[11px] font-bold text-muted-foreground uppercase tracking-wider block">
                  From Date <span className="text-destructive">*</span>
                </label>
                <DateInput
                 
                  value={fromDate}
                  onChange={(e) => setFromDate(e.target.value)}
                  className="w-full"
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-[11px] font-bold text-muted-foreground uppercase tracking-wider block">
                  To Date <span className="text-destructive">*</span>
                </label>
                <DateInput
                 
                  value={toDate}
                  onChange={(e) => setToDate(e.target.value)}
                  className="w-full"
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-[11px] font-bold text-muted-foreground uppercase tracking-wider block">
                  Weekly Off Day
                </label>
                <SelectField
                  value={weeklyOffDay}
                  onChange={(e) => setWeeklyOffDay(e.target.value)}
                  className="w-full"
                >
                  {WEEKDAYS.map((day) => (
                    <option key={day} value={day}>
                      {day}
                    </option>
                  ))}
                </SelectField>
              </div>
            </div>

            {/* Row 2: add one holiday of your own */}
            <div className="pt-3.5 border-t border-border">
              {/* Inline Custom Holiday Adder */}
              <form
                onSubmit={handleAddCustomRow}
                className="flex items-center gap-2 flex-1 max-w-xl"
              >
                <DateInput
                 
                  value={customDate}
                  onChange={(e) => setCustomDate(e.target.value)}
                  className="w-auto min-w-[9.5rem]"
                  title="Pick custom holiday date"
                  data-tooltip="Pick holiday date"
                />
                <Input
                  type="text"
                  value={customName}
                  onChange={(e) => setCustomName(e.target.value)}
                  placeholder="e.g. Regional Festival, Annual Day"
                  className="flex-1"
                />
                <Button
                  type="submit"
                  variant="primary"
                  size="sm"
                  className="gap-1 text-xs shrink-0"
                >
                  <PlusIcon className="size-3.5" />
                  <span>Add</span>
                </Button>
              </form>
            </div>
          </div>

          {/* Search, and merge / separate */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="sm:w-72">
              <SearchInput
                value={tableSearch}
                onChange={(e) => setTableSearch(e.target.value)}
                placeholder="Search holidays..."
              />
            </div>
            <Button type="button" variant="outline" size="sm" onClick={() => setMerged((value) => !value)}>
              {merged ? 'Keep lists separate' : 'Merge into one list'}
            </Button>
          </div>

          {(() => {
            const weeklyActions = (
              <>
                <Button type="button" variant="outline" size="xs" onClick={handleAddWeeklyOffs}>
                  Add weekly offs ({weeklyOffDay}s)
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="xs"
                  disabled={!builderHolidays.some((h) => h.type === 'weekly_off')}
                  onClick={() => clearRows('weekly_off')}
                >
                  Clear weekly offs
                </Button>
              </>
            );
            const nationalActions = (
              <>
                <Button type="button" variant="outline" size="xs" onClick={handleAddNationalHolidays}>
                  Add national holidays
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="xs"
                  disabled={!builderHolidays.some((h) => h.type === 'national')}
                  onClick={() => clearRows('national')}
                >
                  Clear national
                </Button>
              </>
            );
            return merged ? (
              <HolidayTable
                key="merged"
                title="All holidays"
                rows={byDate}
                showType
                actions={<>{weeklyActions}{nationalActions}</>}
                emptyText="Nothing added yet."
                onRemove={handleRemoveBuilderRow}
              />
            ) : (
              <div className="grid grid-cols-1 xl:grid-cols-2 gap-4 items-start">
                <HolidayTable
                  key="weekly"
                  title="Weekly offs"
                  rows={weeklyRows}
                  actions={weeklyActions}
                  emptyText="No weekly offs added."
                  onRemove={handleRemoveBuilderRow}
                />
                <HolidayTable
                  key="holidays"
                  title="Holidays"
                  rows={holidayRows}
                  showType
                  actions={nationalActions}
                  emptyText="No holidays added. Add the national ones, or your own above."
                  onRemove={handleRemoveBuilderRow}
                />
              </div>
            );
          })()}
        </div>
      ) : (
        /* ========================================================================= */
        /* 2. DIRECTORY VIEW: BEFUI TABLE FORMAT (NO MORE CARDS)                     */
        /* ========================================================================= */
        <div className="space-y-4">
          {/* Header */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h1 className="text-2xl font-semibold tracking-tight text-foreground">
                Holiday Lists
              </h1>
              <p className="text-xs text-muted-foreground mt-0.5">
                Holidays in the active list are paid days off
              </p>
            </div>

            <Button
              type="button"
              variant="primary"
              size="sm"
              onClick={handleOpenBuilder}
              className="flex items-center gap-1.5 shrink-0 self-start sm:self-auto"
            >
              <PlusIcon className="size-4" />
              <span>New Holiday List</span>
            </Button>
          </div>

          {/* Single-Line Modern BefUI Filter Toolbar */}
          <div className="py-2">
            <div className="flex items-center justify-between gap-2.5 lg:overflow-x-auto">
              <div className="flex flex-wrap lg:flex-nowrap items-center gap-2.5 flex-1 min-w-0">
                {/* Search Bar */}
                <div className="min-w-0 flex-1 lg:min-w-[260px] lg:max-w-md">
                  <SearchInput
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Search holiday lists by name, dates..."
                  />
                </div>

                <MobileFilters active={statusFilter !== 'ALL' ? 1 : 0}>
                {/* Status Filter Dropdown */}
                <div className="relative">
                  <SelectField
                    value={statusFilter}
                    onChange={(e) => setStatusFilter(e.target.value)}
                    className="w-full lg:w-auto min-w-[7rem]"
                  >
                    <option value="ALL">All Schedules ({holidayLists.length})</option>
                    <option value="ACTIVE">Active Only</option>
                    <option value="INACTIVE">Inactive Only</option>
                  </SelectField>
                </div>

                {/* Clear Filter button */}
                {(searchQuery || statusFilter !== 'ALL') && (
                  <button
                    type="button"
                    onClick={() => {
                      setSearchQuery('');
                      setStatusFilter('ALL');
                    }}
                    className="h-10 px-3 text-sm font-semibold text-primary hover:bg-primary/10 rounded-lg transition-colors cursor-pointer flex items-center gap-1"
                  >
                    <XIcon className="size-3" />
                    <span>Clear Filter</span>
                  </button>
                )}
                </MobileFilters>
              </div>

            </div>
          </div>

          {/* Directory Table Format */}
          {filteredLists.length === 0 ? (
            <div className="p-16 text-center rounded-xl border border-border bg-card shadow-2xs space-y-3">
              <div className="size-12 rounded-full bg-muted/60 border border-border/80 flex items-center justify-center text-muted-foreground mx-auto">
                <BoxIcon className="size-6 text-muted-foreground" />
              </div>
              <h3 className="font-semibold text-base text-foreground">
                No holiday schedules found
              </h3>
              <p className="text-xs text-muted-foreground max-w-sm mx-auto">
                {searchQuery || statusFilter !== 'ALL'
                  ? 'No schedules match your search filters. Try clearing filters.'
                  : 'Click "New Holiday List" above to create your first company holiday schedule.'}
              </p>
            </div>
          ) : (
            <div className="rounded-xl border border-border bg-card overflow-hidden shadow-2xs">
              {/* phones: the shared compact list (tap a schedule for its details) */}
              <Table className="md:hidden" variant="clean" columns={listColumns} data={listPager.paginatedItems} pagination={false} />
              <div className="hidden overflow-x-auto md:block">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-border bg-muted/40 text-[11px] font-bold text-muted-foreground uppercase tracking-wider">
                      <th className="py-3 px-4">Schedule Name</th>
                      <th className="py-3 px-4">Valid Period</th>
                      <th className="py-3 px-4">Total Days</th>
                      <th className="py-3 px-4">Weekly Off</th>
                      <th className="py-3 px-4">Status</th>
                      <th className="py-3 px-4 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {listPager.paginatedItems.map((list) => {
                      const isDefault = list.isDefault;
                      return (
                        <tr
                          key={list.id}
                          className={cn(
                            'hover:bg-muted/30 transition-colors',
                            isDefault && 'bg-primary/5 font-medium'
                          )}
                        >
                          {/* Schedule Name */}
                          <td className="py-3 px-4">
                            <div className="flex items-center gap-2">
                              <span className="font-bold text-foreground text-sm">
                                {list.name}
                              </span>
                              {isDefault && (
                                <Badge variant="primary" className="text-[10px] uppercase font-bold">
                                  Active
                                </Badge>
                              )}
                            </div>
                          </td>

                          {/* Valid Period */}
                          <td className="py-3 px-4 font-medium text-muted-foreground whitespace-nowrap">
                            {formatDateDisplay(list.fromDate)} — {formatDateDisplay(list.toDate)}
                          </td>

                          {/* Total Holidays / Days */}
                          <td className="py-3 px-4 whitespace-nowrap">
                            <span className="font-semibold text-foreground inline-flex items-center gap-1">
                              {list.totalHolidays || list.holidays?.length || 0} Days
                            </span>
                          </td>

                          {/* Weekly Off Day */}
                          <td className="py-3 px-4 whitespace-nowrap">
                            <span className="text-foreground font-medium">
                              {list.weeklyOffDay || 'Sunday'}
                            </span>
                          </td>

                          {/* Status Badge */}
                          <td className="py-3 px-4 whitespace-nowrap">
                            {isDefault ? (
                              <Badge variant="success">Active Schedule</Badge>
                            ) : (
                              <Badge variant="neutral">Inactive</Badge>
                            )}
                          </td>

                          {/* Action Buttons (Aligned 3-slot column) */}
                          <td className="py-3 px-4 text-right whitespace-nowrap">
                            {listActions(list)}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
              <div className="px-4 py-3 border-t border-border">
                <Pagination {...listPager.pagination} />
              </div>
            </div>
          )}
        </div>
      )}

      {/* Delete Confirmation Dialog */}
      {listPendingDelete && (
        <ConfirmDialog
          isOpen={Boolean(listPendingDelete)}
          title="Delete Holiday Schedule"
          message={`Are you sure you want to delete "${listPendingDelete.name}"? This action cannot be undone.`}
          confirmLabel="Delete Schedule"
          confirmVariant="destructive"
          onConfirm={handleConfirmDelete}
          onCancel={() => setListPendingDelete(null)}
        />
      )}
    </div>
  );
}

export default HolidayListsPage;
