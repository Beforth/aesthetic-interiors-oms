import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { apiClient } from '../../services/apiClient';
import { isDebug } from '../../config/env';
import { usePermission } from '../../hooks/usePermission';
import { dateDaysAgo } from '../../data/dsr';
import { formatDate } from '../../utils/formatters';
import { formatDuration, formatShortDate } from '../../utils/dsr';
import Button from '../ui/Button';
import IconButton from '../ui/IconButton';
import Modal from '../ui/Modal';
import Table from '../ui/Table';
import { Avatar } from '../ui/avatar';
import Select from '../ui/Select';
import MobileFilters from '../ui/MobileFilters';
import Input from '../ui/Input';
import Spinner from '../ui/Spinner';
import EmptyState from '../ui/EmptyState';
import { DsrPhotoLightboxModal } from '../dsr/DsrPhotoLightboxModal';
import DsrPhotoActionMenu from '../dsr/DsrPhotoActionMenu';
import DsrStatusPill from '../dsr/DsrStatusPill';

/**
 * A project's Daily Reports tab: only the reports logged against this project, by whoever on the team wrote them,
 * newest day first. Filter by person, status or words. People without `dsr.viewAll` see only their own reports,
 * the same rule as the Daily Reports page. Laid out like the Daily Reports page: a table with the day on the left
 * (phones: day by day, each day a compact table), the eye opens the whole entry.
 */

function titleCase(value) {
  return String(value || '').replace(/\b\w/g, (letter) => letter.toUpperCase());
}

const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;
const photosOf = (entry) => (entry.attachments || []).filter((a) => a.isImage !== false && a.url);

/** Debug mode keeps reports in the browser; read the ones of this project from there. */
function localEntries(projectName) {
  try {
    const rows = JSON.parse(localStorage.getItem('osm_dsr_entries_v2') || '[]');
    return rows
      .filter((row) => row.project === projectName)
      .map((row) => ({
        id: String(row.id),
        date: row.date,
        authorName: row.authorName || 'Team member',
        authorRole: row.authorRole || '',
        task: row.task,
        category: row.category,
        minutes: row.minutes,
        status: row.status || 'completed',
        note: row.note || '',
        attachments: (row.attachments || []).map((a) => ({ ...a, id: String(a.id), isImage: true })),
      }));
  } catch {
    return [];
  }
}

export function ProjectDsrTab({ projectId, projectName }) {
  // the owner and managers see everyone's reports; the project's own team (supervisors, employees) sees every report
  // logged on a project they are on
  const seesEveryone = usePermission('dsr.viewAll') || usePermission('projects.viewAssigned');
  const apiId = String(projectId).replace(/^P/i, '');
  const [entries, setEntries] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [person, setPerson] = useState('all');
  const [status, setStatus] = useState('all');
  const [search, setSearch] = useState('');
  const [lightbox, setLightbox] = useState({ photos: [], index: 0 });
  const [viewing, setViewing] = useState(null);
  const todayStr = dateDaysAgo(0);
  const yesterdayStr = dateDaysAgo(1);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const rows = isDebug()
        ? localEntries(projectName)
        : await apiClient.getAll('/dsr/entries/', { project: apiId, person: seesEveryone ? 'all' : 'me' });
      setEntries(Array.isArray(rows) ? rows : []);
    } catch (err) {
      setError(err?.message || 'Could not load the daily reports of this project.');
    } finally {
      setLoading(false);
    }
  }, [apiId, projectName, seesEveryone]);

  useEffect(() => {
    load();
  }, [load]);

  const people = useMemo(() => {
    const names = Array.from(new Set(entries.map((e) => e.authorName).filter(Boolean))).sort();
    return [{ value: 'all', label: 'Everyone' }, ...names.map((name) => ({ value: name, label: name }))];
  }, [entries]);

  const shown = useMemo(() => {
    const q = search.trim().toLowerCase();
    return entries
      .filter((e) => person === 'all' || e.authorName === person)
      .filter((e) => status === 'all' || e.status === status)
      .filter((e) => !q || `${e.task} ${e.note} ${e.authorName}`.toLowerCase().includes(q))
      .sort((a, b) => String(b.date).localeCompare(String(a.date)) || String(b.id).localeCompare(String(a.id)));
  }, [entries, person, status, search]);

  const days = useMemo(() => {
    const groups = [];
    shown.forEach((entry) => {
      const last = groups[groups.length - 1];
      if (last && last.date === entry.date) {
        last.entries.push(entry);
        last.minutes += Number(entry.minutes) || 0;
      } else groups.push({ date: entry.date, entries: [entry], minutes: Number(entry.minutes) || 0 });
    });
    return groups;
  }, [shown]);

  const dayTitle = (date, long = false) =>
    date === todayStr ? 'Today' : date === yesterdayStr ? 'Yesterday' : long ? formatDate(date) : formatShortDate(date);
  const daySummary = (day) => `${day.minutes > 0 ? `${formatDuration(day.minutes)} · ` : ''}${plural(day.entries.length, 'entry', 'entries')}`;
  const openPhotos = (entry, index = 0) => setLightbox({ photos: photosOf(entry), index });
  const photoCell = (entry) => {
    const photos = photosOf(entry);
    return <DsrPhotoActionMenu entry={entry} photo={photos[0] || null} allPhotos={photos} onViewPhoto={openPhotos} />;
  };
  const timeCell = (entry) => (entry.minutes > 0 ? formatDuration(entry.minutes) : '—');

  // phones: each day's entries as the shared compact table, the same as the Daily Reports page
  const phoneColumns = [
    { key: 'task', header: 'Task', render: (e) => e.task },
    { key: 'status', header: 'Status', render: (e) => <DsrStatusPill status={e.status} /> },
    ...(seesEveryone ? [{ key: 'authorName', header: 'Member' }] : []),
    { key: 'category', header: 'Category', render: (e) => titleCase(e.category) || '—' },
    { key: 'minutes', header: 'Time', render: timeCell },
    { key: 'note', header: 'Note', render: (e) => e.note || '—' },
    { key: 'photo', header: 'Site Photo', render: photoCell },
    {
      key: 'actions',
      header: 'Actions',
      render: (e) => <IconButton icon="eye" ariaLabel="View details" size="sm" onClick={() => setViewing(e)} />,
    },
  ];

  const lightboxItems = lightbox.photos.map((p) => ({ ...p, name: p.caption || p.name || 'Site photo', type: p.type || 'image/jpeg', isImage: true }));

  if (loading && entries.length === 0) {
    return (
      <div className="flex justify-center py-16">
        <Spinner />
      </div>
    );
  }
  if (error) {
    return (
      <EmptyState
        icon="warning"
        title="Daily reports unavailable"
        description={error}
        action={
          <Button variant="outline" size="sm" onClick={load}>
            Try again
          </Button>
        }
      />
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <div className="min-w-0 flex-1 lg:flex-none">
          <Input placeholder="Search task or note…" value={search} onChange={(e) => setSearch(e.target.value)} className="h-9 w-full text-xs lg:w-56" />
        </div>
        <MobileFilters active={(person !== 'all' ? 1 : 0) + (status !== 'all' ? 1 : 0)}>
        {seesEveryone && (
          <div className="w-44">
            <Select aria-label="Person" value={person} onChange={(e) => setPerson(e.target.value)} options={people} className="h-9 text-xs" />
          </div>
        )}
        <div className="w-40">
          <Select
            aria-label="Status"
            value={status}
            onChange={(e) => setStatus(e.target.value)}
            options={[
              { value: 'all', label: 'All statuses' },
              { value: 'completed', label: 'Completed' },
              { value: 'in progress', label: 'In progress' },
              { value: 'blocked', label: 'Blocked' },
            ]}
            className="h-9 text-xs"
          />
        </div>
        </MobileFilters>
        {/* phone: count and Refresh on their own line; laptop: at the row's right end as before */}
        <div className="flex w-full items-center justify-end gap-2 lg:contents">
          <span className="ml-auto text-xs text-muted-foreground">
            {shown.length} report{shown.length === 1 ? '' : 's'}
            {!seesEveryone && ' (yours)'}
          </span>
        </div>
      </div>


      {days.length === 0 ? (
        <EmptyState
          icon="clipboard-list"
          title="No daily reports yet"
          description="Reports the team logs against this project will appear here."
        />
      ) : (
        <>
          <div className="space-y-3 md:hidden">
            {days.map((day) => (
              <section key={day.date} className="space-y-1.5">
                <h3 className="flex items-baseline justify-between px-1 text-xs font-semibold text-foreground">
                  {dayTitle(day.date)}
                  <span className="text-[11px] font-normal text-muted-foreground tabular-nums">{daySummary(day)}</span>
                </h3>
                <Table variant="clean" columns={phoneColumns} data={day.entries} pagination={false} />
              </section>
            ))}
          </div>

          <div className="hidden overflow-hidden rounded-xl border border-border bg-card shadow-2xs md:block">
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-border bg-muted/40 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground sm:text-[11px]">
                    <th className="h-9 w-36 border-r border-border px-4 text-center sm:w-44">Date</th>
                    {seesEveryone && <th className="h-9 w-40 border-r border-border/60 px-4">Member</th>}
                    <th className="h-9 min-w-[220px] px-4">Task</th>
                    <th className="h-9 w-28 whitespace-nowrap px-4">Site Photo</th>
                    <th className="h-9 w-32 whitespace-nowrap px-4">Category</th>
                    <th className="h-9 w-20 whitespace-nowrap px-4 text-center">Time</th>
                    <th className="h-9 w-28 whitespace-nowrap px-4 text-center">Status</th>
                    <th className="h-9 w-20 whitespace-nowrap px-4 text-center">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {days.map((day, dayIdx) =>
                    day.entries.map((entry, rowIdx) => {
                      const lastOfDay = rowIdx === day.entries.length - 1;
                      const lastDay = dayIdx === days.length - 1;
                      return (
                        <tr
                          key={entry.id}
                          className={`group transition-colors hover:bg-muted/30 ${
                            lastOfDay && !lastDay ? 'border-b-2 border-border' : 'border-b border-border/60'
                          }`}
                        >
                          {rowIdx === 0 && (
                            <td
                              rowSpan={day.entries.length}
                              className="select-none border-r border-border bg-muted/10 px-4 py-3 text-center align-middle"
                            >
                              <div className="flex flex-col items-center justify-center">
                                <span className="text-xs font-bold leading-tight text-foreground sm:text-sm">{dayTitle(day.date)}</span>
                                <span className="mt-1 whitespace-nowrap text-[11px] text-muted-foreground tabular-nums">{daySummary(day)}</span>
                              </div>
                            </td>
                          )}

                          {seesEveryone && (
                            <td className="whitespace-nowrap border-r border-border/40 px-4 py-3">
                              <div className="flex items-center gap-2.5">
                                <Avatar name={entry.authorName} size="xs" />
                                <div className="min-w-0">
                                  <div className="truncate text-xs font-semibold text-foreground">{entry.authorName}</div>
                                  {entry.authorRole && <div className="text-[10px] text-muted-foreground">{entry.authorRole}</div>}
                                </div>
                              </div>
                            </td>
                          )}

                          <td className="min-w-0 px-4 py-3">
                            <span className="line-clamp-2 text-xs font-medium leading-snug text-foreground">{entry.task}</span>
                            {entry.note && (
                              <div className="mt-1 flex items-start gap-1.5 text-[11px] text-muted-foreground">
                                <span className="select-none text-muted-foreground/50">•</span>
                                <span className="line-clamp-1 italic">{entry.note}</span>
                              </div>
                            )}
                          </td>

                          <td className="whitespace-nowrap px-4 py-3">{photoCell(entry)}</td>

                          <td className="whitespace-nowrap px-4 py-3 text-xs">
                            {entry.category ? (
                              <span className="inline-block max-w-full truncate rounded-md border border-border/70 bg-muted/80 px-2 py-0.5 text-[11px] font-medium text-muted-foreground">
                                {titleCase(entry.category)}
                              </span>
                            ) : (
                              <span className="text-muted-foreground">—</span>
                            )}
                          </td>

                          <td className="whitespace-nowrap px-4 py-3 text-center text-xs">
                            <span className="inline-flex items-center justify-center rounded-md border border-border/80 bg-muted/90 px-2.5 py-0.5 font-mono text-xs font-bold text-foreground tabular-nums">
                              {timeCell(entry)}
                            </span>
                          </td>

                          <td className="whitespace-nowrap px-4 py-3 text-center">
                            <DsrStatusPill status={entry.status} />
                          </td>

                          <td className="whitespace-nowrap px-4 py-3 text-center">
                            <div className="flex items-center justify-center opacity-70 transition-opacity group-hover:opacity-100">
                              <IconButton icon="eye" ariaLabel="View details" size="sm" onClick={() => setViewing(entry)} />
                            </div>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}

      <Modal isOpen={Boolean(viewing)} onClose={() => setViewing(null)} title="Daily report" size="md">
        {viewing && (
          <div className="space-y-4 text-sm">
            <div>
              <p className="font-semibold text-foreground">{viewing.task}</p>
              <p className="mt-0.5 text-xs text-muted-foreground">
                {[dayTitle(viewing.date, true), viewing.authorName, viewing.authorRole].filter(Boolean).join(' · ')}
              </p>
            </div>
            <div className="grid grid-cols-3 gap-3 rounded-lg border border-border bg-muted/20 p-3 text-xs">
              <div>
                <p className="text-muted-foreground">Status</p>
                <div className="mt-1"><DsrStatusPill status={viewing.status} /></div>
              </div>
              <div>
                <p className="text-muted-foreground">Category</p>
                <p className="mt-1 font-medium text-foreground">{titleCase(viewing.category) || '—'}</p>
              </div>
              <div>
                <p className="text-muted-foreground">Time</p>
                <p className="mt-1 font-mono font-semibold text-foreground">{timeCell(viewing)}</p>
              </div>
            </div>
            {viewing.note && (
              <div>
                <p className="text-xs font-medium text-muted-foreground">Note</p>
                <p className="mt-1 whitespace-pre-line text-sm text-foreground">{viewing.note}</p>
              </div>
            )}
            {photosOf(viewing).length > 0 && (
              <div>
                <p className="text-xs font-medium text-muted-foreground">Site photos</p>
                <div className="mt-1.5 flex flex-wrap gap-2">
                  {photosOf(viewing).map((photo, index) => (
                    <button
                      key={photo.id}
                      type="button"
                      onClick={() => openPhotos(viewing, index)}
                      className="size-20 cursor-pointer overflow-hidden rounded-lg border border-border"
                      title={photo.caption || 'Open photo'}
                    >
                      <img src={photo.url} alt={photo.caption || 'Site photo'} className="size-full object-cover" loading="lazy" />
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
      </Modal>

      <DsrPhotoLightboxModal
        isOpen={lightboxItems.length > 0}
        onClose={() => setLightbox({ photos: [], index: 0 })}
        attachments={lightboxItems}
        initialIndex={lightbox.index}
      />
    </div>
  );
}

export default ProjectDsrTab;
