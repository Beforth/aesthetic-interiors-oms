import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { apiClient } from '../../services/apiClient';
import { isDebug } from '../../config/env';
import { usePermission } from '../../hooks/usePermission';
import { cn } from '../../lib/utils';
import { formatDate } from '../../utils/formatters';
import Button from '../ui/Button';
import Select from '../ui/Select';
import MobileFilters from '../ui/MobileFilters';
import Input from '../ui/Input';
import Spinner from '../ui/Spinner';
import EmptyState from '../ui/EmptyState';
import { DsrPhotoLightboxModal } from '../dsr/DsrPhotoLightboxModal';

/**
 * A project's Daily Reports tab: only the reports logged against this project, by whoever on the team wrote them,
 * newest day first. Filter by person, status or words. People without `dsr.viewAll` see only their own reports,
 * the same rule as the Daily Reports page.
 */

const STATUS_TONE = {
  completed: 'bg-success/10 text-success border-success/20',
  'in progress': 'bg-warning/10 text-warning border-warning/20',
  blocked: 'bg-destructive/10 text-destructive border-destructive/20',
};

function titleCase(value) {
  return String(value || '').replace(/\b\w/g, (letter) => letter.toUpperCase());
}

function hours(minutes) {
  const m = Number(minutes) || 0;
  if (!m) return '';
  const h = Math.floor(m / 60);
  return h ? `${h}h${m % 60 ? ` ${m % 60}m` : ''}` : `${m}m`;
}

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
  const seesEveryone = usePermission('dsr.viewAll');
  const apiId = String(projectId).replace(/^P/i, '');
  const [entries, setEntries] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [person, setPerson] = useState('all');
  const [status, setStatus] = useState('all');
  const [search, setSearch] = useState('');
  const [lightbox, setLightbox] = useState({ photos: [], index: 0 });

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
      if (last && last.date === entry.date) last.entries.push(entry);
      else groups.push({ date: entry.date, entries: [entry] });
    });
    return groups;
  }, [shown]);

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
        days.map((day) => (
          <section key={day.date} className="rounded-xl border border-border bg-card">
            <div className="flex items-center justify-between border-b border-border px-4 py-2.5">
              <h3 className="text-sm font-semibold text-foreground">{formatDate(day.date)}</h3>
              <span className="text-[11px] text-muted-foreground">
                {day.entries.length} report{day.entries.length === 1 ? '' : 's'}
              </span>
            </div>
            <ul className="divide-y divide-border">
              {day.entries.map((entry) => {
                const photos = (entry.attachments || []).filter((a) => a.isImage !== false && a.url);
                return (
                  <li key={entry.id} className="space-y-1.5 px-4 py-3">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="text-sm font-medium text-foreground">{entry.task}</p>
                        <p className="text-[11px] text-muted-foreground">
                          {[entry.authorName, entry.authorRole, titleCase(entry.category), hours(entry.minutes)].filter(Boolean).join(' · ')}
                        </p>
                      </div>
                      <span
                        className={cn(
                          'inline-flex shrink-0 rounded-full border px-2 py-0.5 text-[10px] font-semibold',
                          STATUS_TONE[entry.status] || 'bg-muted text-muted-foreground border-border'
                        )}
                      >
                        {titleCase(entry.status)}
                      </span>
                    </div>
                    {entry.note && <p className="whitespace-pre-line text-xs text-foreground/90">{entry.note}</p>}
                    {photos.length > 0 && (
                      <div className="flex flex-wrap gap-2 pt-1">
                        {photos.map((photo, index) => (
                          <button
                            key={photo.id}
                            type="button"
                            onClick={() => setLightbox({ photos, index })}
                            className="size-16 cursor-pointer overflow-hidden rounded-lg border border-border"
                            title={photo.caption || 'Open photo'}
                          >
                            <img src={photo.url} alt={photo.caption || 'Site photo'} className="size-full object-cover" loading="lazy" />
                          </button>
                        ))}
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          </section>
        ))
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

export default ProjectDsrTab;
