import React, { useMemo, useState } from 'react';
import { cn } from '../../lib/utils';
import { portalService } from '../../services/portalService';
import { openDataUrl } from '../../utils/openDataUrl';
import { useToast } from '../../context/ToastContext';
import { formatCurrency, formatDate } from '../../utils/formatters';
import EmptyState from '../ui/EmptyState';
import Input from '../ui/Input';
import Button from '../ui/Button';
import SearchInput from '../ui/SearchInput';
import SelectField from '../ui/SelectField';
import MobileFilters from '../ui/MobileFilters';
import Pagination from '../ui/Pagination';
import { usePagedRows } from '../../hooks/usePagedRows';
import {
  EyeIcon,
  EyeOffIcon,
  HistoryIcon,
  EditIcon,
  LayersIcon,
  PackageIcon,
  UsersIcon,
  ReceiptIcon,
  ChevronDownIcon,
} from '../ui/icons';

/**
 * A project's expense bill: what has been spent on it so far, in real amounts.
 * Live: it is rebuilt from the payments, stages and expenses every time it is loaded, so a changed amount shows at once,
 * with the old amount, the date and the reason underneath.
 *
 * Kept light on purpose: one summary card (spent, paid, still to pay, and where the money went), then one table,
 * newest first, that can be searched, sorted and narrowed to one kind of cost: agency work, vendors, labour or other
 * expenses. Each kind has its own colour so they never blur together.
 *
 * `renderActions(item)` (owner only) adds buttons to a line, such as "Pay" or "Edit". Receipts of other expenses
 * open with "Receipt" (not on the public share link: `receipts={false}`).
 *
 * The client sees it read-only (signed-in project page, the Expenses tab and the shared link). The owner sees it on
 * the project's "Client Expense Bill" tab with `editable`: every item can be hidden from the client, and every change
 * can be given a reason. Who was paid is never part of the data, only the work.
 */

const STATUS = {
  paid: { label: 'Paid', className: 'bg-success/10 text-success ring-success/20' },
  part_paid: { label: 'Part paid', className: 'bg-warning/10 text-warning ring-warning/20' },
  due: { label: 'To be paid', className: 'bg-muted text-muted-foreground ring-border' },
};

// One look per kind of cost: its name, icon and chart colour (theme tokens --chart-1..4, colour-blind checked).
// The colour marks the slice, the dot and the chip; the words always stay in the normal text colour.
const PARTIES = {
  agency: { label: 'Agency work', icon: LayersIcon, color: 'var(--chart-1)' },
  vendor: { label: 'Vendors', icon: PackageIcon, color: 'var(--chart-2)' },
  labour: { label: 'Labour', icon: UsersIcon, color: 'var(--chart-3)' },
  other: { label: 'Other expenses', icon: ReceiptIcon, color: 'var(--chart-4)' },
};
const PARTY_ORDER = ['agency', 'vendor', 'labour', 'other'];

// older data has no `party`: work it out from where the line came from
function partyOf(item) {
  if (item.party && PARTIES[item.party]) return item.party;
  if (item.source === 'labour') return 'labour';
  if (item.source === 'expense' || item.source === 'other' || item.party === 'site') return 'other';
  if (item.source === 'agency_bill' && /vendor/i.test(item.detail || '')) return 'vendor';
  return 'agency';
}

const SORTS = [
  { value: 'newest', label: 'Newest first' },
  { value: 'oldest', label: 'Oldest first' },
  { value: 'high', label: 'Amount: high to low' },
  { value: 'low', label: 'Amount: low to high' },
];

function RevisionLine({ revision, editable, onSaveReason }) {
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState(revision.reason || '');
  const [saving, setSaving] = useState(false);
  const up = revision.newAmount >= revision.oldAmount;

  const save = async () => {
    setSaving(true);
    try {
      await onSaveReason(revision.id, text.trim());
      setEditing(false);
    } finally {
      setSaving(false);
    }
  };

  return (
    <li className="flex gap-2 text-[11px] text-muted-foreground">
      <HistoryIcon className="mt-0.5 size-3 shrink-0" />
      <div className="min-w-0 flex-1 space-y-1">
        <p>
          Changed from <span className="font-mono line-through">{formatCurrency(revision.oldAmount)}</span> to{' '}
          <span className="font-mono font-semibold text-foreground">{formatCurrency(revision.newAmount)}</span>{' '}
          <span className={cn('font-mono', up ? 'text-warning' : 'text-success')}>
            ({up ? '+' : '−'}
            {formatCurrency(Math.abs(revision.newAmount - revision.oldAmount))})
          </span>{' '}
          on {formatDate(revision.date)}
          {revision.byName ? ` by ${revision.byName}` : ''}
        </p>
        {editing ? (
          <div className="flex items-center gap-2">
            <Input
              value={text}
              onChange={(event) => setText(event.target.value)}
              placeholder="Why did the amount change?"
              maxLength={255}
              className="h-8 text-xs"
              autoFocus
            />
            <Button size="sm" onClick={save} disabled={saving}>
              {saving ? 'Saving…' : 'Save'}
            </Button>
            <Button size="sm" variant="ghost" onClick={() => setEditing(false)} disabled={saving}>
              Cancel
            </Button>
          </div>
        ) : revision.reason ? (
          <p className="flex items-center gap-1.5 text-foreground">
            <span>Reason: {revision.reason}</span>
            {editable && (
              <button type="button" onClick={() => setEditing(true)} className="cursor-pointer text-muted-foreground hover:text-foreground" title="Edit reason">
                <EditIcon className="size-3" />
              </button>
            )}
          </p>
        ) : editable ? (
          <button type="button" onClick={() => setEditing(true)} className="cursor-pointer font-medium text-primary hover:underline">
            + Add a reason for the client
          </button>
        ) : null}
      </div>
    </li>
  );
}

function ReceiptButton({ item }) {
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const open = async () => {
    setBusy(true);
    try {
      const { receipt } = await portalService.getOtherExpenseReceipt(item.sourceId);
      openDataUrl(receipt);
    } catch (err) {
      toast.error(err?.message || 'Could not open the receipt.');
    } finally {
      setBusy(false);
    }
  };
  return (
    <button
      type="button"
      onClick={open}
      disabled={busy}
      className="inline-flex cursor-pointer items-center gap-1 rounded-full bg-muted px-2 py-0.5 text-[10px] font-semibold text-foreground ring-1 ring-border hover:bg-muted/70 disabled:opacity-60"
    >
      <ReceiptIcon className="size-3" />
      {busy ? 'Opening…' : 'Receipt'}
    </button>
  );
}

function PartyChip({ party }) {
  const look = PARTIES[party];
  return (
    <span className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-full bg-muted/60 px-2 py-0.5 text-[11px] font-medium text-foreground ring-1 ring-border">
      <span className="size-2 rounded-full" style={{ background: look.color }} />
      {look.label}
    </span>
  );
}

/**
 * Where the money went, as a donut: one slice per kind, a 2px gap between slices. Hovering or tapping a slice shows
 * its amount in the middle; clicking it shows only those lines below. The list beside it carries every figure, so
 * nothing depends on telling the colours apart.
 */
function CostDonut({ slices, total, active, hovered, onHover, onPick }) {
  const size = 200;
  const stroke = 26;
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const gap = slices.filter((s) => s.value > 0).length > 1 ? 2 : 0;
  let offset = 0;
  const focus = slices.find((s) => s.key === (hovered || (active !== 'all' ? active : null)));

  return (
    <div className="relative mx-auto size-[200px] shrink-0">
      <svg viewBox={`0 0 ${size} ${size}`} className="size-full -rotate-90" role="img" aria-label="Where the money went">
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--muted)" strokeWidth={stroke} />
        {total > 0 &&
          slices.map((slice) => {
            if (slice.value <= 0) return null;
            const length = (slice.value / total) * c;
            const dash = Math.max(0.5, length - gap);
            const el = (
              <circle
                key={slice.key}
                cx={size / 2}
                cy={size / 2}
                r={r}
                fill="none"
                stroke={slice.color}
                strokeWidth={focus && focus.key === slice.key ? stroke + 6 : stroke}
                strokeDasharray={`${dash} ${c - dash}`}
                strokeDashoffset={-offset}
                opacity={focus && focus.key !== slice.key ? 0.35 : 1}
                className="cursor-pointer transition-[opacity,stroke-width] duration-150"
                onMouseEnter={() => onHover(slice.key)}
                onMouseLeave={() => onHover(null)}
                onClick={() => onPick(slice.key)}
              >
                <title>{`${slice.label}: ${formatCurrency(slice.value)} (${slice.pct}%)`}</title>
              </circle>
            );
            offset += length;
            return el;
          })}
      </svg>
      {/* the middle: the total, or the slice being looked at */}
      <div className="pointer-events-none absolute inset-0 grid place-items-center text-center">
        <div className="max-w-[120px]">
          <p className="text-[11px] font-medium text-muted-foreground">{focus ? focus.label : 'Total cost'}</p>
          <p className="mt-0.5 font-mono text-lg font-semibold leading-tight tabular-nums text-foreground">
            {formatCurrency(focus ? focus.value : total)}
          </p>
          {focus && <p className="text-[11px] tabular-nums text-muted-foreground">{focus.pct}% of the total</p>}
        </div>
      </div>
    </div>
  );
}

function StatusChip({ item }) {
  const status = STATUS[item.status] || STATUS.due;
  return (
    <span className={cn('inline-flex whitespace-nowrap rounded-full px-2 py-0.5 text-[10px] font-semibold ring-1', status.className)}>
      {status.label}
    </span>
  );
}

function ItemRow({ item, editable, busy, onToggleHidden, onSaveReason, renderActions, receipts }) {
  const [open, setOpen] = useState(false);
  const revised = item.revisions?.length > 0;
  const balance = Math.max(0, (item.amount || 0) - (item.paid || 0));
  const cols = 6 + (editable ? 1 : 0) + (renderActions ? 1 : 0);

  return (
    <>
      <tr className={cn('border-b border-border transition-colors hover:bg-muted/30', item.hidden && 'opacity-60')}>
        <td className="whitespace-nowrap px-4 py-3 align-top text-xs text-muted-foreground">{item.date ? formatDate(item.date) : '—'}</td>
        <td className="px-4 py-3 align-top">
          <p className="flex flex-wrap items-center gap-1.5 text-[13px] font-medium text-foreground">
            {item.label}
            {revised && (
              <button
                type="button"
                onClick={() => setOpen((v) => !v)}
                className="inline-flex cursor-pointer items-center gap-0.5 rounded-full bg-primary/10 px-2 py-0.5 text-[10px] font-semibold text-primary ring-1 ring-primary/20 hover:bg-primary/15"
              >
                Revised
                <ChevronDownIcon className={cn('size-3 transition-transform', open && 'rotate-180')} />
              </button>
            )}
            {item.hidden && (
              <span className="rounded-full bg-muted px-2 py-0.5 text-[10px] font-semibold text-muted-foreground ring-1 ring-border">Hidden from client</span>
            )}
            {receipts && item.hasReceipt && <ReceiptButton item={item} />}
          </p>
          {item.detail ? <p className="mt-0.5 text-[11px] text-muted-foreground">{item.detail}</p> : null}
        </td>
        <td className="px-4 py-3 align-top">
          <PartyChip party={item.party} />
        </td>
        <td className="whitespace-nowrap px-4 py-3 text-right align-top font-mono text-sm font-semibold tabular-nums text-foreground">
          {formatCurrency(item.amount)}
        </td>
        <td className="whitespace-nowrap px-4 py-3 text-right align-top font-mono text-xs tabular-nums">
          <span className="text-success">{formatCurrency(item.paid)}</span>
          {balance > 0 && <p className="mt-0.5 text-[11px] text-muted-foreground">{formatCurrency(balance)} due</p>}
        </td>
        <td className="px-4 py-3 align-top">
          <StatusChip item={item} />
        </td>
        {renderActions && <td className="whitespace-nowrap px-4 py-3 text-right align-top">{renderActions(item)}</td>}
        {editable && (
          <td className="px-4 py-3 text-right align-top">
            <button
              type="button"
              onClick={() => onToggleHidden(item)}
              disabled={busy}
              title={item.hidden ? 'Show to client' : 'Hide from client'}
              aria-label={item.hidden ? `Show ${item.label} to client` : `Hide ${item.label} from client`}
              className="inline-flex size-8 cursor-pointer items-center justify-center rounded-lg border border-border text-muted-foreground transition-colors hover:bg-muted hover:text-foreground disabled:opacity-50"
            >
              {item.hidden ? <EyeOffIcon className="size-3.5" /> : <EyeIcon className="size-3.5" />}
            </button>
          </td>
        )}
      </tr>
      {revised && open && (
        <tr className="border-b border-border bg-muted/30">
          <td />
          <td colSpan={cols - 1} className="px-4 py-2.5">
            <ul className="space-y-1.5">
              {item.revisions.map((revision) => (
                <RevisionLine key={revision.id} revision={revision} editable={editable} onSaveReason={onSaveReason} />
              ))}
            </ul>
          </td>
        </tr>
      )}
    </>
  );
}

/** The same line as a card, for phones. */
function ItemCard({ item, editable, busy, onToggleHidden, onSaveReason, renderActions, receipts }) {
  const [open, setOpen] = useState(false);
  const revised = item.revisions?.length > 0;
  return (
    <li className={cn('space-y-2 px-4 py-3', item.hidden && 'opacity-60')}>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-[13px] font-medium text-foreground">{item.label}</p>
          <p className="mt-0.5 text-[11px] text-muted-foreground">
            {[item.detail, item.date ? formatDate(item.date) : null].filter(Boolean).join(' · ')}
          </p>
        </div>
        <p className="shrink-0 font-mono text-sm font-semibold tabular-nums text-foreground">{formatCurrency(item.amount)}</p>
      </div>
      <div className="flex flex-wrap items-center gap-1.5">
        <PartyChip party={item.party} />
        <StatusChip item={item} />
        {item.status === 'part_paid' && <span className="font-mono text-[11px] text-success">{formatCurrency(item.paid)} paid</span>}
        {receipts && item.hasReceipt && <ReceiptButton item={item} />}
        {revised && (
          <button type="button" onClick={() => setOpen((v) => !v)} className="cursor-pointer text-[11px] font-medium text-primary">
            {open ? 'Hide changes' : 'Revised: see changes'}
          </button>
        )}
        {editable && (
          <button
            type="button"
            onClick={() => onToggleHidden(item)}
            disabled={busy}
            className="ml-auto inline-flex cursor-pointer items-center gap-1 text-[11px] font-medium text-muted-foreground hover:text-foreground"
          >
            {item.hidden ? <EyeOffIcon className="size-3.5" /> : <EyeIcon className="size-3.5" />}
            {item.hidden ? 'Show to client' : 'Hide from client'}
          </button>
        )}
      </div>
      {renderActions && <div className="flex flex-wrap justify-end gap-2">{renderActions(item)}</div>}
      {revised && open && (
        <ul className="space-y-1.5 rounded-lg bg-muted/60 px-3 py-2">
          {item.revisions.map((revision) => (
            <RevisionLine key={revision.id} revision={revision} editable={editable} onSaveReason={onSaveReason} />
          ))}
        </ul>
      )}
    </li>
  );
}

export function ProjectExpenseBill({ bill, editable = false, busyId = null, onToggleHidden, onSaveReason, renderActions, receipts = true }) {
  const [party, setParty] = useState('all');
  const [search, setSearch] = useState('');
  const [sort, setSort] = useState('newest');
  const [status, setStatus] = useState('all');
  const [hovered, setHovered] = useState(null);

  // every line of every section, tagged with who it went to
  const items = useMemo(
    () => (bill?.sections || []).flatMap((section) => section.items.map((item) => ({ ...item, party: partyOf(item) }))),
    [bill]
  );

  // totals per kind, counting only what the client sees
  const byParty = useMemo(() => {
    const totals = Object.fromEntries(PARTY_ORDER.map((key) => [key, { total: 0, paid: 0, count: 0 }]));
    items.forEach((item) => {
      const row = totals[item.party];
      row.count += 1;
      if (item.hidden) return;
      row.total += item.amount || 0;
      row.paid += item.paid || 0;
    });
    return totals;
  }, [items]);

  const rows = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = items.filter((item) => {
      if (party !== 'all' && item.party !== party) return false;
      if (status !== 'all' && item.status !== status) return false;
      if (!q) return true;
      return [item.label, item.detail, PARTIES[item.party].label, String(Math.round(item.amount || 0))]
        .filter(Boolean)
        .some((text) => String(text).toLowerCase().includes(q));
    });
    const time = (item) => (item.date ? new Date(item.date).getTime() : 0);
    const sorters = {
      newest: (a, b) => time(b) - time(a) || String(b.id).localeCompare(String(a.id), undefined, { numeric: true }),
      oldest: (a, b) => time(a) - time(b) || String(a.id).localeCompare(String(b.id), undefined, { numeric: true }),
      high: (a, b) => (b.amount || 0) - (a.amount || 0),
      low: (a, b) => (a.amount || 0) - (b.amount || 0),
    };
    return [...list].sort(sorters[sort]);
  }, [items, party, status, search, sort]);

  // 10 lines a page; back to page 1 whenever a search or filter changes the list
  const { pageRows: visibleRows, pagination, needed } = usePagedRows(rows);

  if (!bill) return null;
  const slices = PARTY_ORDER.map((key) => ({
    key,
    label: PARTIES[key].label,
    color: PARTIES[key].color,
    value: byParty[key].total,
    paid: byParty[key].paid,
    count: byParty[key].count,
    pct: bill.total > 0 ? Math.round((byParty[key].total / bill.total) * 100) : 0,
  }));
  const filtered = party !== 'all' || status !== 'all' || search.trim();
  const rowProps = { editable, onToggleHidden, onSaveReason, renderActions, receipts };

  const pickParty = (key) => {
    setParty((current) => (current === key ? 'all' : key));
  };

  return (
    <div className="space-y-4">
      {/* One card: the donut of where the money went, each kind with its figures, and how much of it is paid */}
      <section className="rounded-2xl border border-border bg-card p-5">
        <div className="flex flex-col items-center gap-6 md:flex-row md:items-center md:gap-10">
          <CostDonut
            slices={slices}
            total={bill.total}
            active={party}
            hovered={hovered}
            onHover={setHovered}
            onPick={pickParty}
          />

          <div className="w-full min-w-0 flex-1">
            <div className="mb-3 flex items-baseline justify-between gap-3">
              <h3 className="text-sm font-semibold text-foreground">Where the money went</h3>
              {party !== 'all' && (
                <button type="button" onClick={() => pickParty(party)} className="cursor-pointer text-xs font-medium text-primary hover:underline">
                  Show all
                </button>
              )}
            </div>
            <div className="flex justify-end px-3 pb-1 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">Total</div>
            <ul className="space-y-1">
              {slices.map((slice) => {
                const active = party === slice.key;
                return (
                  <li key={slice.key}>
                    <button
                      type="button"
                      onClick={() => pickParty(slice.key)}
                      onMouseEnter={() => setHovered(slice.key)}
                      onMouseLeave={() => setHovered(null)}
                      disabled={slice.count === 0}
                      aria-pressed={active}
                      className={cn(
                        'flex w-full cursor-pointer items-center gap-3 rounded-xl px-3 py-2.5 text-left transition-colors disabled:cursor-default disabled:opacity-45',
                        active ? 'bg-primary/10 ring-1 ring-primary/30' : 'hover:bg-muted/60'
                      )}
                    >
                      <span className="size-3 shrink-0 rounded-full" style={{ background: slice.color }} />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-[13px] font-medium text-foreground">{slice.label}</span>
                        <span className="block text-[11px] tabular-nums text-muted-foreground">
                          {slice.value > 0 ? (
                            <>
                              <span className="whitespace-nowrap">{formatCurrency(slice.paid)} paid</span>
                              {slice.value - slice.paid > 0 && (
                                <>
                                  {' · '}
                                  <span className="whitespace-nowrap font-medium text-destructive">{formatCurrency(slice.value - slice.paid)} to pay</span>
                                </>
                              )}
                            </>
                          ) : (
                            'Nothing yet'
                          )}
                        </span>
                      </span>
                      <span className="text-right">
                        <span className="block font-mono text-sm font-semibold tabular-nums text-foreground">{formatCurrency(slice.value)}</span>
                        <span className="block text-[11px] tabular-nums text-muted-foreground">{slice.pct}%</span>
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>

          </div>
        </div>
      </section>

      {items.length === 0 ? (
        <EmptyState
          icon="folder"
          title="No expenses yet"
          description="Costs will appear here as soon as stage work, bills, labour or other expenses are recorded for this project."
        />
      ) : (
        <div className="overflow-hidden rounded-xl border border-border bg-card">
          {/* search, kind, status and sort */}
          <div className="flex flex-wrap items-center gap-2 border-b border-border p-3 lg:flex-nowrap">
            <div className="min-w-0 flex-1 lg:w-72 lg:flex-none">
              <SearchInput
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                onClear={() => setSearch('')}
                placeholder="Search work, material or amount…"
              />
            </div>
            {/* phone: this box steps aside so the Filters button sits beside the search; laptop: the selects on the right */}
            <div className="contents lg:ml-auto lg:flex lg:flex-wrap lg:items-center lg:gap-2">
              <MobileFilters
                active={(party !== 'all' ? 1 : 0) + (status !== 'all' ? 1 : 0) + (sort !== 'newest' ? 1 : 0)}
              >
              <SelectField value={party} onChange={(e) => setParty(e.target.value)} className="h-9 w-40 text-xs" aria-label="Kind of cost">
                <option value="all">All kinds</option>
                {PARTY_ORDER.map((key) => (
                  <option key={key} value={key}>
                    {PARTIES[key].label}
                  </option>
                ))}
              </SelectField>
              <SelectField value={status} onChange={(e) => setStatus(e.target.value)} className="h-9 w-36 text-xs" aria-label="Payment status">
                <option value="all">Any status</option>
                <option value="paid">Paid</option>
                <option value="part_paid">Part paid</option>
                <option value="due">To be paid</option>
              </SelectField>
              <SelectField value={sort} onChange={(e) => setSort(e.target.value)} className="h-9 w-44 text-xs" aria-label="Sort">
                {SORTS.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </SelectField>
              </MobileFilters>
            </div>
          </div>


          {rows.length === 0 ? (
            <div className="px-4 py-10 text-center">
              <p className="text-sm font-medium text-foreground">Nothing matches</p>
              <p className="mt-1 text-xs text-muted-foreground">Try another search or clear the filters.</p>
              <Button
                variant="outline"
                size="sm"
                className="mt-3"
                onClick={() => {
                  setSearch('');
                  setParty('all');
                  setStatus('all');
                }}
              >
                Clear filters
              </Button>
            </div>
          ) : (
            <>
              {/* table on wider screens */}
              <div className="hidden overflow-x-auto md:block">
                <table className="w-full border-collapse">
                  <thead>
                    <tr className="border-b border-border bg-muted/40 text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
                      <th className="h-9 w-28 px-4 text-left font-medium">Date</th>
                      <th className="h-9 px-4 text-left font-medium">Item</th>
                      <th className="h-9 w-36 px-4 text-left font-medium">Kind</th>
                      <th className="h-9 w-32 px-4 text-right font-medium">Amount</th>
                      <th className="h-9 w-32 px-4 text-right font-medium">Paid</th>
                      <th className="h-9 w-28 px-4 text-left font-medium">Status</th>
                      {renderActions && <th className="h-9 px-4 text-right font-medium" />}
                      {editable && <th className="h-9 w-16 px-4 text-right font-medium">Client</th>}
                    </tr>
                  </thead>
                  <tbody>
                    {visibleRows.map((item) => (
                      <ItemRow key={item.id} item={item} busy={busyId === item.id} {...rowProps} />
                    ))}
                  </tbody>
                  {!filtered && (
                    <tfoot>
                      <tr className="bg-muted/40">
                        <td colSpan={3} className="px-4 py-3 text-xs font-semibold text-foreground">
                          Total
                        </td>
                        <td className="px-4 py-3 text-right font-mono text-sm font-bold tabular-nums text-foreground">{formatCurrency(bill.total)}</td>
                        <td className="px-4 py-3 text-right font-mono text-xs font-semibold tabular-nums text-success">{formatCurrency(bill.paid)}</td>
                        <td colSpan={1 + (editable ? 1 : 0) + (renderActions ? 1 : 0)} />
                      </tr>
                    </tfoot>
                  )}
                </table>
              </div>

              {/* cards on phones */}
              <ul className="divide-y divide-border md:hidden">
                {visibleRows.map((item) => (
                  <ItemCard key={item.id} item={item} busy={busyId === item.id} {...rowProps} />
                ))}
              </ul>

              {needed ? (
                <div className="border-t border-border p-3">
                  <Pagination {...pagination} />
                  {filtered && (
                    <p className="mt-2 text-center text-[11px] text-muted-foreground sm:text-left">Filtered from {items.length} items</p>
                  )}
                </div>
              ) : (
                <div className="border-t border-border px-4 py-2.5 text-[11px] text-muted-foreground">
                  Showing {rows.length} of {rows.length}
                  {filtered ? ` (filtered from ${items.length})` : ''}
                </div>
              )}
            </>
          )}
        </div>
      )}

      <p className="text-[11px] text-muted-foreground">
        Updated live as work is paid for · as of {formatDate(bill.asOf)}
        {bill.revisionCount > 0 ? ` · ${bill.revisionCount} amount${bill.revisionCount === 1 ? '' : 's'} revised (open “Revised” to see why)` : ''}
        {editable && bill.hiddenCount > 0 ? ` · ${bill.hiddenCount} item${bill.hiddenCount === 1 ? '' : 's'} hidden from the client (not in the totals)` : ''}
      </p>
    </div>
  );
}

export default ProjectExpenseBill;
