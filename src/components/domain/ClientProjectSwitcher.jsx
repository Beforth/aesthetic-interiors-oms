import React from 'react';
import { useNavigate } from 'react-router-dom';
import { cn } from '../../lib/utils';
import { formatDate } from '../../utils/formatters';

/**
 * For a client with more than one project: every project as a small card at the top of their screen, so they switch
 * between them in one click instead of going back to a list. The open project is highlighted.
 */

const isDone = (stage) => /complete|done/i.test(String(stage?.status || ''));

function progressOf(project) {
  const stages = Array.isArray(project?.stages) ? project.stages : [];
  if (stages.length) return Math.round((stages.filter(isDone).length / stages.length) * 100);
  return /complete/i.test(String(project?.status || '')) ? 100 : 0;
}

const statusLabel = (status) => String(status || 'In progress').replace(/\b\w/g, (c) => c.toUpperCase());

// Projects being worked on first, then the rest, newest first within each group.
export function sortClientProjects(projects = []) {
  const rank = (p) => (/progress|active/i.test(String(p.status || '')) ? 0 : /plan|not started/i.test(String(p.status || '')) ? 1 : 2);
  return [...projects].sort((a, b) => rank(a) - rank(b) || String(b.startDate || '').localeCompare(String(a.startDate || '')));
}

export function ClientProjectSwitcher({ projects = [], activeId }) {
  const navigate = useNavigate();
  if (projects.length < 2) return null;

  return (
    <nav aria-label="Your projects" className="space-y-2">
      <p className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">Your projects ({projects.length})</p>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {sortClientProjects(projects).map((project) => {
          const active = String(project.id) === String(activeId);
          const percent = progressOf(project);
          return (
            <button
              key={project.id}
              type="button"
              aria-current={active ? 'page' : undefined}
              onClick={() => !active && navigate(`/projects/${project.id}`)}
              className={cn(
                'min-w-0 cursor-pointer rounded-xl border bg-card p-3 text-left transition-colors',
                active ? 'border-primary ring-2 ring-primary/15' : 'border-border hover:border-primary/40'
              )}
            >
              <p className={cn('truncate text-sm font-semibold', active ? 'text-primary' : 'text-foreground')}>{project.name}</p>
              <p className="mt-0.5 truncate text-[11px] text-muted-foreground">
                {statusLabel(project.status)}
                {project.targetDate ? ` · due ${formatDate(project.targetDate)}` : ''}
              </p>
              <div className="mt-2 flex items-center gap-2">
                <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-muted">
                  <div className="h-full rounded-full bg-primary" style={{ width: `${percent}%` }} />
                </div>
                <span className="font-mono text-[11px] font-semibold text-foreground">{percent}%</span>
              </div>
            </button>
          );
        })}
      </div>
    </nav>
  );
}

export default ClientProjectSwitcher;
