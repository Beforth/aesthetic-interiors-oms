import React, { useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import Tabs from '../ui/Tabs';
import Card from '../ui/Card';
import Table from '../ui/Table';
import StatusBadge from '../ui/StatusBadge';
import EmptyState from '../ui/EmptyState';
import Icon from '../ui/Icon';
import { Badge } from '../ui/badge';
import { DsrPhotoLightboxModal } from '../dsr/DsrPhotoLightboxModal';
import { formatDate } from '../../utils/formatters';
import ProjectExpenseBill from './ProjectExpenseBill';

/** 'review approval' -> 'Review & Approval' */
function categoryLabel(value) {
  const text = String(value || 'other').toLowerCase();
  if (text === 'review approval') return 'Review & Approval';
  return text.replace(/\b\w/g, (c) => c.toUpperCase());
}

function ReportCard({ report, onOpenPhoto }) {
  const photos = report.photos || [];
  return (
    <li className="rounded-xl border border-border bg-card p-4 space-y-3">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="text-sm font-semibold text-foreground">{report.task}</p>
          <p className="mt-0.5 text-xs text-muted-foreground">
            {formatDate(report.date)}
            {report.by ? ` · ${report.by}` : ''}
          </p>
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          <Badge variant="outline">{categoryLabel(report.category)}</Badge>
          <StatusBadge status={report.status} size="sm" />
        </div>
      </div>

      {report.note ? <p className="text-sm text-muted-foreground leading-relaxed">{report.note}</p> : null}

      {photos.length > 0 && (
        <div className="grid grid-cols-3 gap-2 sm:grid-cols-4 md:grid-cols-5">
          {photos.map((photo, index) => (
            <button
              key={photo.id}
              type="button"
              onClick={() => onOpenPhoto(photos, index)}
              className="group relative aspect-square overflow-hidden rounded-lg border border-border bg-muted focus:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              aria-label={photo.caption ? `Open photo: ${photo.caption}` : 'Open site photo'}
            >
              <img
                src={photo.url}
                alt={photo.caption || 'Site photo'}
                loading="lazy"
                className="size-full object-cover transition-transform duration-200 group-hover:scale-105"
              />
            </button>
          ))}
        </div>
      )}
    </li>
  );
}

const STAGE_STATUS = {
  done: 'Done',
  'in progress': 'In progress',
  'not started': 'Not started',
};

/** Whole days from today to `iso` (negative once it has passed), or null. */
function daysUntil(iso) {
  if (!iso) return null;
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const target = new Date(`${String(iso).slice(0, 10)}T00:00:00`);
  if (Number.isNaN(target.getTime())) return null;
  return Math.round((target - today) / 86400000);
}

/** Every stage of the work, in order, with how far it has got. */
function StagesTable({ stages }) {
  const rows = [...stages].sort((a, b) => (a.order || 0) - (b.order || 0));
  // phone list: "number. stage" is the line, its status beside it, the dates open on a tap
  const phoneColumns = [
    { key: 'name', header: 'Stage', render: (stage) => `${stage.order || rows.indexOf(stage) + 1}. ${stage.name}` },
    {
      key: 'status',
      header: 'Status',
      render: (stage) => <StatusBadge status={stage.status} label={STAGE_STATUS[stage.status] || stage.status} size="sm" />,
    },
    { key: 'startDate', header: 'Start', render: (stage) => (stage.startDate ? formatDate(stage.startDate) : '—') },
    { key: 'endDate', header: 'Finish', render: (stage) => (stage.endDate ? formatDate(stage.endDate) : '—') },
  ];
  return (
    <div className="overflow-hidden rounded-xl border border-border bg-card">
      <div className="flex items-center justify-between border-b border-border px-4 py-3">
        <div>
          <h3 className="text-sm font-semibold text-foreground">Work stages</h3>
          <p className="text-[11px] text-muted-foreground">Each stage of the work on your site, in order</p>
        </div>
        <span className="text-[11px] text-muted-foreground">
          {rows.filter((s) => s.status === 'done').length} of {rows.length} done
        </span>
      </div>
      {rows.length === 0 ? (
        <p className="px-4 py-8 text-center text-xs text-muted-foreground">The stages of the work will appear here once they are planned.</p>
      ) : (
        <>
        {/* phones: the shared compact list (tap a stage for its dates) */}
        <Table className="md:hidden" variant="clean" columns={phoneColumns} data={rows} pagination={false} />
        <div className="hidden overflow-x-auto md:block">
          <table className="w-full border-collapse">
            <thead>
              <tr className="border-b border-border bg-muted/40 text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
                <th className="h-9 w-12 px-4 text-left font-medium">#</th>
                <th className="h-9 px-4 text-left font-medium">Stage</th>
                <th className="h-9 w-36 px-4 text-left font-medium">Status</th>
                <th className="h-9 w-32 px-4 text-left font-medium">Start</th>
                <th className="h-9 w-32 px-4 text-left font-medium">Finish</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((stage, index) => (
                <tr key={stage.id} className="border-b border-border last:border-b-0 transition-colors hover:bg-muted/30">
                  <td className="px-4 py-3 align-middle">
                    <span
                      className={
                        stage.status === 'done'
                          ? 'grid size-6 place-items-center rounded-full bg-success/10 text-[11px] font-semibold text-success'
                          : stage.status === 'in progress'
                          ? 'grid size-6 place-items-center rounded-full bg-primary/10 text-[11px] font-semibold text-primary'
                          : 'grid size-6 place-items-center rounded-full bg-muted text-[11px] font-semibold text-muted-foreground'
                      }
                    >
                      {stage.status === 'done' ? <Icon name="check" size={12} /> : stage.order || index + 1}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-[13px] font-medium text-foreground">{stage.name}</td>
                  <td className="whitespace-nowrap px-4 py-3">
                    <StatusBadge status={stage.status} label={STAGE_STATUS[stage.status] || stage.status} size="sm" />
                  </td>
                  <td className="whitespace-nowrap px-4 py-3 text-xs text-muted-foreground">{stage.startDate ? formatDate(stage.startDate) : '—'}</td>
                  <td className="whitespace-nowrap px-4 py-3 text-xs text-muted-foreground">{stage.endDate ? formatDate(stage.endDate) : '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        </>
      )}
    </div>
  );
}

const TABS = ['details', 'reports', 'expenses'];

/**
 * The client's view of one project, in three tabs: Project details (how much work is done), Site reports (the DSRs
 * staff submit) and Expenses (what has been spent). The open tab is kept in the address (?tab=), so it stays put
 * when the client switches project or the page refreshes.
 * Used both on the signed-in client screen and on the public share link, so it only draws what it is given
 * (the shape of `portalService` updates) and never fetches anything itself.
 */
export function ClientProjectUpdate({ data, showExpenses = true, showReports = true }) {
  const [lightbox, setLightbox] = useState({ photos: [], index: 0 });
  const [params, setParams] = useSearchParams();
  const allowed = TABS.filter((t) => (t !== 'expenses' || showExpenses) && (t !== 'reports' || showReports));
  const tab = allowed.includes(params.get('tab')) ? params.get('tab') : 'details';
  const openTab = (next) =>
    setParams(
      (prev) => {
        const out = new URLSearchParams(prev);
        if (next === 'details') out.delete('tab');
        else out.set('tab', next);
        return out;
      },
      { replace: true }
    );
  const { project, progress, stages = [], updates = [], updateCount = 0, lastUpdateDate } = data;
  const daysLeft = daysUntil(project.targetDate);

  const lightboxItems = useMemo(
    () =>
      lightbox.photos.map((p) => ({
        id: p.id,
        url: p.url,
        name: p.caption || 'Site photo',
        caption: p.caption,
        type: 'image/jpeg',
        isImage: true,
      })),
    [lightbox.photos]
  );

  return (
    <div className="space-y-4">
      {/* Only when there is more than the details to choose from (the shared link); signed-in clients have their
          own Site updates and Expenses pages in the sidebar. */}
      {(showReports || (showExpenses && data.costBill)) && (
        <Tabs
          tabs={[
            { id: 'details', label: 'Project details' },
            ...(showReports ? [{ id: 'reports', label: 'Site reports', count: updateCount }] : []),
            ...(showExpenses && data.costBill ? [{ id: 'expenses', label: 'Expenses' }] : []),
          ]}
          activeTab={tab}
          onChange={openTab}
        />
      )}

      {tab === 'details' && (
      <>
      {/* The project at a glance: name, site and dates on the left, how much is done on the right */}
      <div className="overflow-hidden rounded-xl border border-border bg-card">
        <div className="grid gap-5 p-4 sm:p-5 md:grid-cols-[minmax(0,1fr)_18rem] md:items-center">
          <div className="min-w-0 space-y-3">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="truncate text-lg font-semibold tracking-tight text-foreground">{project.name}</h2>
              <StatusBadge status={project.status} />
            </div>
            {project.siteAddress ? (
              <p className="flex items-start gap-1.5 text-xs text-muted-foreground">
                <Icon name="map-pin" size={13} className="mt-0.5 shrink-0" />
                {project.siteAddress}
              </p>
            ) : null}
            <dl className="grid grid-cols-2 gap-x-4 gap-y-3 sm:grid-cols-4">
              <div>
                <dt className="text-[11px] text-muted-foreground">Started</dt>
                <dd className="mt-0.5 text-[13px] font-medium text-foreground">{project.startDate ? formatDate(project.startDate) : '—'}</dd>
              </div>
              <div>
                <dt className="text-[11px] text-muted-foreground">Target handover</dt>
                <dd className="mt-0.5 text-[13px] font-medium text-foreground">{project.targetDate ? formatDate(project.targetDate) : '—'}</dd>
              </div>
              <div>
                <dt className="text-[11px] text-muted-foreground">Time left</dt>
                <dd className={`mt-0.5 text-[13px] font-medium ${daysLeft !== null && daysLeft < 0 && progress.percent < 100 ? 'text-warning' : 'text-foreground'}`}>
                  {daysLeft === null ? '—' : progress.percent >= 100 ? 'Handed over' : daysLeft >= 0 ? `${daysLeft} day${daysLeft === 1 ? '' : 's'}` : `${-daysLeft} days past`}
                </dd>
              </div>
              <div>
                <dt className="text-[11px] text-muted-foreground">Last site update</dt>
                <dd className="mt-0.5 text-[13px] font-medium text-foreground">{lastUpdateDate ? formatDate(lastUpdateDate) : 'None yet'}</dd>
              </div>
            </dl>
          </div>

          <div className="rounded-xl border border-border bg-muted/30 p-4">
            <div className="flex items-end justify-between">
              <p className="text-[11px] font-medium text-muted-foreground">Work completed</p>
              <p className="font-mono text-2xl font-semibold tabular-nums text-foreground">{progress.percent}%</p>
            </div>
            <div className="mt-2 h-2.5 overflow-hidden rounded-full bg-muted">
              <div className="surface-brand h-full rounded-full transition-all" style={{ width: `${progress.percent}%` }} />
            </div>
            <div className="mt-3 grid grid-cols-3 gap-2 text-center">
              <div className="rounded-lg bg-card px-2 py-1.5 ring-1 ring-border">
                <p className="font-mono text-sm font-semibold text-success">{progress.done}</p>
                <p className="text-[10px] text-muted-foreground">Done</p>
              </div>
              <div className="rounded-lg bg-card px-2 py-1.5 ring-1 ring-border">
                <p className="font-mono text-sm font-semibold text-primary">{progress.inProgress}</p>
                <p className="text-[10px] text-muted-foreground">In progress</p>
              </div>
              <div className="rounded-lg bg-card px-2 py-1.5 ring-1 ring-border">
                <p className="font-mono text-sm font-semibold text-muted-foreground">{Math.max(0, progress.total - progress.done - progress.inProgress)}</p>
                <p className="text-[10px] text-muted-foreground">To start</p>
              </div>
            </div>
          </div>
        </div>
      </div>

      <StagesTable stages={stages} />
      </>
      )}

      {/* What has been spent so far, live */}
      {tab === 'expenses' && showExpenses && data.costBill ? <ProjectExpenseBill bill={data.costBill} receipts={false} /> : null}

      {/* Site reports from the team */}
      {tab === 'reports' && (
      <Card
        title="Site updates"
        subtitle="Daily reports from the team on site"
        headerAction={updateCount > 0 ? <span className="text-xs text-muted-foreground">{updateCount} total</span> : null}
      >
        {updates.length === 0 ? (
          <EmptyState
            icon="clipboard-list"
            title="No site updates yet"
            description="Reports will appear here as soon as the team submits them for your site."
            variant="bare"
          />
        ) : (
          <ul className="space-y-3">
            {updates.map((report) => (
              <ReportCard key={report.id} report={report} onOpenPhoto={(photos, index) => setLightbox({ photos, index })} />
            ))}
          </ul>
        )}
        {updateCount > updates.length ? (
          <p className="mt-3 flex items-center gap-1.5 text-xs text-muted-foreground">
            <Icon name="info" size={13} />
            Showing the {updates.length} most recent updates.
          </p>
        ) : null}
      </Card>
      )}

      <DsrPhotoLightboxModal
        isOpen={lightboxItems.length > 0}
        onClose={() => setLightbox({ photos: [], index: 0 })}
        attachments={lightboxItems}
        initialIndex={lightbox.index}
      />
    </div>
  );
}

export default ClientProjectUpdate;
