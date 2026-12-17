import React, { useEffect, useState } from 'react';
import { useToast } from '../../context/ToastContext';
import { attendanceService, to24h } from '../../services/attendanceService';
import { formatDate } from '../../utils/formatters';
import Alert from '../ui/Alert';
import Button from '../ui/Button';
import Input from '../ui/Input';
import Modal from '../ui/Modal';
import Select from '../ui/Select';
import Spinner from '../ui/Spinner';
import TimePicker from '../ui/TimePicker';
import FormDraft, { clearDraft } from './FormDraft';

const labelClass = 'block text-[11px] font-semibold text-muted-foreground uppercase tracking-wider';
const time = (value) => (value && value !== '—' && value !== '-' ? value : '');
const isUndo = (request) => request?.kind === 'undo checkout' || /undo/i.test(request?.type || '');

/**
 * "Approve" on an attendance request: Mark attendance for staff, filled in from the request. The approver checks the
 * day, the times and the place, changes what is wrong, and saves: the day is recorded as present and the request is
 * approved together. `request` may be just `{ id }` (Approvals page); the rest is then loaded.
 */
export function ApproveAttendanceModal({ request, onClose, onApproved }) {
  const toast = useToast();
  const [asked, setAsked] = useState(null);
  const [form, setForm] = useState(null); // null while the request and the day are being loaded
  const [places, setPlaces] = useState([]);
  const [errors, setErrors] = useState({});
  const [problem, setProblem] = useState('');
  const [saving, setSaving] = useState(false);
  const requestId = request?.id;

  useEffect(() => {
    if (!requestId) return undefined;
    let alive = true;
    setAsked(null);
    setForm(null);
    setPlaces([]);
    setErrors({});
    setProblem('');
    (async () => {
      const full = request.userId
        ? request
        : (await attendanceService.getRequests()).find((row) => String(row.id) === String(requestId));
      if (!full) throw new Error('This request could not be found. It may already be decided.');
      // what is already recorded for that day fills in what the person did not ask about
      const [placeRows, dayRows] = await Promise.all([
        attendanceService.getPlaces(full.userId).catch(() => []),
        attendanceService.getAttendanceForDate(full.date).catch(() => []),
      ]);
      if (!alive) return;
      const record = (dayRows || []).find((row) => String(row.userId) === String(full.userId));
      const rows = Array.isArray(placeRows) ? placeRows : [];
      const place =
        rows.find((row) => String(row.id) === String(full.place)) ||
        rows.find((row) => record && row.name === (record.site || record.punchLocation));
      setAsked(full);
      setPlaces(rows);
      setForm({
        date: full.date,
        checkInTime: time(full.requestedCheckIn) || time(record?.checkInTime),
        checkOutTime: time(full.requestedCheckOut) || time(record?.checkOutTime),
        place: place ? String(place.id) : '',
        note: '',
      });
    })().catch((cause) => alive && setProblem(cause?.message || 'Could not load this request.'));
    return () => {
      alive = false;
    };
    // only when another request is opened: a list reload behind the pop-up must not wipe what is being changed
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [requestId]);

  const set = (patch) => {
    setForm((prev) => ({ ...prev, ...patch }));
    setErrors((prev) => ({ ...prev, ...Object.fromEntries(Object.keys(patch).map((key) => [key, null])) }));
    setProblem('');
  };

  const undo = isUndo(asked);
  const name = asked?.employeeName || asked?.userName || 'Staff member';
  // a common slip in requests: 06:30 AM where 06:30 PM was meant
  const endsFirst = Boolean(form?.checkInTime && form?.checkOutTime && to24h(form.checkOutTime) <= to24h(form.checkInTime));
  const draftKey = `approve-attendance-${requestId}`;

  const save = async (event) => {
    event.preventDefault();
    if (!form) return;
    const found = {};
    if (!undo) {
      if (!form.date) found.date = 'Choose the date';
      if (!form.checkInTime) found.checkInTime = 'Choose the check-in time';
      if (places.length > 0 && !form.place) found.place = 'Choose where this person worked';
    }
    setErrors(found);
    if (Object.keys(found).length > 0) return;
    setSaving(true);
    try {
      await attendanceService.decideRequest(
        requestId,
        'approve',
        undo
          ? undefined
          : {
              date: form.date,
              checkInTime: form.checkInTime,
              checkOutTime: form.checkOutTime || null,
              ...(form.place ? { place: form.place } : {}),
              ...(form.note.trim() ? { note: form.note.trim() } : {}),
            }
      );
      clearDraft(draftKey);
      toast.success(undo ? `Check-out undone for ${name}` : `${name} is marked present for ${formatDate(form.date)}`);
      onApproved?.();
    } catch (cause) {
      const server = Object.fromEntries(Object.entries(cause?.errors || {}).map(([key, value]) => [key, [].concat(value)[0]]));
      setErrors(server);
      setProblem(cause?.message || 'Could not approve this request.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      isOpen={Boolean(requestId)}
      onClose={() => !saving && onClose()}
      title={undo ? 'Undo check-out' : 'Mark attendance for staff'}
      subtitle={undo ? undefined : 'Filled in from the request. Check it, change what is wrong, then save.'}
      size="lg"
      footer={
        <>
          <Button type="button" variant="ghost" size="sm" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button type="submit" form="approve-attendance-form" variant="primary" size="sm" leadingIcon="check" loading={saving} disabled={!form}>
            {undo ? 'Approve' : 'Save and approve'}
          </Button>
        </>
      }
    >
      <form id="approve-attendance-form" onSubmit={save} noValidate className="space-y-4">
        {problem && (
          <Alert type="danger" title="Could not approve">
            {problem}
          </Alert>
        )}
        {!form && !problem && (
          <div className="grid h-40 place-items-center">
            <Spinner />
          </div>
        )}
        {form && (
          <>
            {!undo && <FormDraft formKey={draftKey} data={form} onRestore={(saved) => set(saved)} />}
            <div className="rounded-lg border border-border bg-muted/40 px-3.5 py-3">
              <p className="text-sm font-semibold text-foreground">{name}</p>
              <p className="mt-0.5 text-xs text-muted-foreground">
                {asked.type} for {formatDate(asked.date)}
                {!undo && (asked.requestedCheckIn || asked.requestedCheckOut)
                  ? ` · asked for ${[asked.requestedCheckIn, asked.requestedCheckOut].filter(Boolean).join(' to ')}`
                  : ''}
                {asked.placeName ? ` · ${asked.placeName}` : ''}
              </p>
              {asked.reason && <p className="mt-1.5 text-xs text-foreground">“{asked.reason}”</p>}
            </div>
            {undo ? (
              <p className="text-xs text-muted-foreground">
                The check-out of that day{form.checkOutTime ? ` (${form.checkOutTime})` : ''} is removed, so the person can check out again.
              </p>
            ) : (
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div className="space-y-1.5 sm:col-span-2">
                  <label className={labelClass}>Attendance date</label>
                  <Input type="date" value={form.date} error={errors.date} onChange={(e) => set({ date: e.target.value })} />
                </div>
                <TimePicker label="Check-in time" required value={form.checkInTime} error={errors.checkInTime} onChange={(value) => set({ checkInTime: value })} />
                <TimePicker label="Check-out time" value={form.checkOutTime} error={errors.checkOutTime} onChange={(value) => set({ checkOutTime: value })} />
                {endsFirst && (
                  <p className="text-xs font-medium text-warning sm:col-span-2">
                    Check-out is earlier than check-in. Please check AM and PM.
                  </p>
                )}
                {places.length > 0 && (
                  <div className="space-y-1.5 sm:col-span-2">
                    <label className={labelClass}>Location</label>
                    <Select
                      value={form.place || undefined}
                      error={errors.place}
                      placeholder="Choose the office or a project..."
                      onChange={(e) => set({ place: e.target.value })}
                      options={places.map((row) => ({ value: String(row.id), label: row.type === 'office' ? `${row.name} (office)` : row.name }))}
                    />
                  </div>
                )}
                <div className="sm:col-span-2">
                  <Input label="Note (optional)" value={form.note} maxLength={300} onChange={(e) => set({ note: e.target.value })} />
                </div>
              </div>
            )}
          </>
        )}
      </form>
    </Modal>
  );
}

export default ApproveAttendanceModal;
