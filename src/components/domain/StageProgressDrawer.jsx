import React from 'react';
import Drawer from '../ui/Drawer';
import EmptyState from '../ui/EmptyState';
import { CheckIcon } from '../ui/icons';
import { cn } from '../../lib/utils';
import { formatDate } from '../../utils/formatters';

const stateOf = (stage) => {
  const status = String(stage.status || '').toLowerCase().replace(/[_-]/g, ' ');
  return status === 'done' || status === 'in progress' ? status : 'left';
};

// blue is completed; everything still left is red, lighter once the work has started
const GROUPS = [
  { state: 'done', title: 'Completed', fill: 'bg-primary', badge: 'bg-primary text-primary-foreground' },
  { state: 'in progress', title: 'In progress', fill: 'bg-destructive/50', badge: 'bg-destructive/10 text-destructive' },
  { state: 'left', title: 'Not started', fill: 'bg-destructive', badge: 'bg-destructive text-white' },
];

/** Reports > Project portfolio: the side panel behind a project's stage count. What is completed, and what is left. */
export function StageProgressDrawer({ project, onClose }) {
  const stages = [...(project?.stages || [])]
    .sort((a, b) => (a.order || 0) - (b.order || 0))
    .map((stage, i) => ({ ...stage, number: i + 1, state: stateOf(stage) }));
  const groups = GROUPS.map((group) => ({ ...group, stages: stages.filter((stage) => stage.state === group.state) }));
  const done = groups[0].stages.length;
  const left = stages.length - done;

  return (
    <Drawer
      isOpen={Boolean(project)}
      onClose={onClose}
      title={project?.name}
      subtitle={project ? `${project.clientName || '—'} · Stages` : ''}
      size="md"
    >
      {project && stages.length === 0 && (
        <EmptyState icon="folder" title="No stages" description="This project has no stages yet." />
      )}
      {project && stages.length > 0 && (
        <div className="space-y-5 py-1">
          <section className="rounded-xl border border-border bg-primary/5 p-4">
            <div className="grid grid-cols-2 divide-x divide-border">
              <div>
                <div className="text-2xl font-semibold tracking-tight text-primary">{done}</div>
                <div className="text-xs text-muted-foreground">Completed</div>
              </div>
              <div className="pl-4">
                <div className="text-2xl font-semibold tracking-tight text-destructive">{left}</div>
                <div className="text-xs text-muted-foreground">Left to complete</div>
              </div>
            </div>
            {/* one piece for each stage */}
            <div className="mt-4 flex gap-1" role="img" aria-label={`${done} of ${stages.length} stages completed`}>
              {groups.flatMap((group) =>
                group.stages.map((stage) => (
                  <span
                    key={stage.number}
                    title={`${stage.name}: ${group.title.toLowerCase()}`}
                    className={cn('h-2 max-w-6 flex-1 rounded-full', group.fill)}
                  />
                ))
              )}
            </div>
          </section>

          {groups
            .filter((group) => group.stages.length > 0)
            .map((group) => (
              <section key={group.state}>
                <h3 className="mb-2 flex items-center justify-between text-xs font-semibold text-foreground">
                  {group.title}
                  <span className="rounded-full bg-secondary px-2 py-0.5 tabular-nums text-foreground">{group.stages.length}</span>
                </h3>
                <ul className="divide-y divide-border rounded-xl border border-border bg-card px-3">
                  {group.stages.map((stage) => (
                    <li key={stage.number} className="flex items-center gap-3 py-2.5">
                      <span className={cn('grid size-6 shrink-0 place-items-center rounded-full text-[11px] font-semibold tabular-nums', group.badge)}>
                        {group.state === 'done' ? <CheckIcon className="size-3.5" /> : stage.number}
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-[13px] font-medium text-foreground">{stage.name}</span>
                        {stage.agencyName && stage.agencyName !== 'Unallocated' && (
                          <span className="block truncate text-[11px] text-muted-foreground">{stage.agencyName}</span>
                        )}
                      </span>
                      {stage.endDate && (
                        <span className="shrink-0 text-[11px] text-muted-foreground">Due {formatDate(stage.endDate)}</span>
                      )}
                    </li>
                  ))}
                </ul>
              </section>
            ))}
        </div>
      )}
    </Drawer>
  );
}

export default StageProgressDrawer;
