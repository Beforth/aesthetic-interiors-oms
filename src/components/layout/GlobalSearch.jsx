import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { getNavigationForUser } from '../../config/navigation';
import { projectService } from '../../services/projectService';
import { clientService } from '../../services/clientService';
import { taskService } from '../../services/taskService';
import { userService } from '../../services/userService';
import Icon from '../ui/Icon';
import { cn } from '../../lib/utils';

/** The screens this person may open, one entry per page ("Payments · Received"), for "search anything". */
function useScreens(hasPermission) {
  return useMemo(
    () =>
      getNavigationForUser(hasPermission).flatMap((item) =>
        item.items?.length
          ? item.items.map((sub) => ({ id: `${item.id}:${sub.path}`, label: `${item.label} · ${sub.label}`, path: sub.path, icon: item.icon }))
          : [{ id: item.id, label: item.label, path: item.path, icon: item.icon }]
      ),
    [hasPermission]
  );
}

const has = (value, q) => String(value || '').toLowerCase().includes(q);

/** One group of results in the dropdown: a small heading, then rows. */
function ResultGroup({ icon, iconClass, title, children }) {
  return (
    <div className="p-2">
      <div className="flex items-center gap-1.5 px-2 py-1 text-[11px] font-bold uppercase text-muted-foreground">
        <Icon name={icon} size={13} className={iconClass} />
        <span>{title}</span>
      </div>
      {children}
    </div>
  );
}

function ResultRow({ onClick, main, sub, hint, hintClass = 'text-primary' }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="flex w-full cursor-pointer items-center justify-between rounded-lg px-2 py-2 text-left text-sm transition-colors hover:bg-muted"
    >
      <div className="min-w-0 truncate">
        <span className="font-semibold text-foreground">{main}</span>
        {sub ? <span className="ml-2 text-xs text-muted-foreground">{sub}</span> : null}
      </div>
      {hint ? <span className={cn('ml-2 shrink-0 text-[11px] font-medium', hintClass)}>{hint}</span> : null}
    </button>
  );
}

/**
 * The search box in the middle of the top bar, the same for every role. It finds the screens the person may open
 * and the records they are allowed to see (projects, clients, tasks, team), and Ctrl+K jumps to it.
 * Only data the person has permission for is loaded, so a client never asks for staff lists.
 */
export function GlobalSearch({ className }) {
  const { hasPermission } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const screens = useScreens(hasPermission);
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState(false);
  const boxRef = useRef(null);
  const inputRef = useRef(null);
  const [data, setData] = useState({ projects: [], clients: [], tasks: [], users: [] });

  const canProjects = ['projects.viewAll', 'projects.viewAssigned', 'projects.viewOwn'].some((p) => hasPermission(p));
  const canClients = hasPermission('clients.view');
  const canTasks = ['tasks.viewAll', 'tasks.updateOwn', 'tasks.create'].some((p) => hasPermission(p));
  const canTeam = hasPermission('users.manage') || hasPermission('attendance.viewBoard');

  useEffect(() => {
    let alive = true;
    const load = (allowed, fn) => (allowed ? fn().catch(() => []) : Promise.resolve([]));
    Promise.all([
      load(canProjects, () => projectService.getAllProjects()),
      load(canClients, () => clientService.getAllClients()),
      load(canTasks, () => taskService.getAllTasks()),
      load(canTeam, () => userService.getAllUsers()),
    ]).then(([projects, clients, tasks, users]) => {
      if (alive) setData({ projects: projects || [], clients: clients || [], tasks: tasks || [], users: users || [] });
    });
    return () => {
      alive = false;
    };
  }, [location.pathname, canProjects, canClients, canTasks, canTeam]);

  useEffect(() => {
    const away = (e) => {
      if (boxRef.current && !boxRef.current.contains(e.target)) setOpen(false);
    };
    const keys = (e) => {
      if ((e.ctrlKey || e.metaKey) && (e.key === 'k' || e.key === 'K')) {
        e.preventDefault();
        inputRef.current?.focus();
        setOpen(true);
      } else if (e.key === 'Escape') {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', away);
    window.addEventListener('keydown', keys);
    return () => {
      document.removeEventListener('mousedown', away);
      window.removeEventListener('keydown', keys);
    };
  }, []);

  const results = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return null;
    const out = {
      screens: screens.filter((s) => has(s.label, q)).slice(0, 4),
      projects: data.projects.filter((p) => has(p.name, q) || has(p.clientName, q) || has(p.siteAddress, q)).slice(0, 4),
      clients: data.clients.filter((c) => has(c.name, q) || has(c.phone, q) || has(c.city, q)).slice(0, 3),
      tasks: data.tasks.filter((t) => has(t.title, q) || has(t.assignedToName, q) || has(t.projectName, q)).slice(0, 3),
      users: data.users.filter((u) => has(u.name, q) || has(u.role, q) || has(u.email, q)).slice(0, 3),
    };
    out.total = out.screens.length + out.projects.length + out.clients.length + out.tasks.length + out.users.length;
    return out;
  }, [query, data, screens]);

  const go = (path) => {
    setOpen(false);
    setQuery('');
    inputRef.current?.blur();
    navigate(path);
  };

  return (
    <div ref={boxRef} className={cn('relative w-full max-w-xl', className)}>
      <div className="relative flex items-center">
        <Icon name="search" size={18} className="pointer-events-none absolute left-4 text-muted-foreground" />
        <input
          ref={inputRef}
          type="search"
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setOpen(true);
          }}
          onFocus={() => setOpen(true)}
          placeholder="Search anything…"
          aria-label="Search"
          className="h-12 w-full rounded-full border border-border bg-card pl-12 pr-11 lg:pr-24 text-[15px] text-foreground shadow-sm transition-all placeholder:text-muted-foreground focus:border-primary/40 focus:outline-none focus:ring-2 focus:ring-ring/25 [&::-webkit-search-cancel-button]:hidden"
        />
        <div className="absolute right-3 flex items-center gap-1.5">
          {query ? (
            <button
              type="button"
              onClick={() => {
                setQuery('');
                inputRef.current?.focus();
              }}
              className="grid size-7 cursor-pointer place-items-center rounded-full text-muted-foreground hover:bg-muted hover:text-foreground"
              aria-label="Clear search"
            >
              <Icon name="close" size={15} />
            </button>
          ) : null}
          <kbd className="hidden select-none items-center gap-0.5 rounded-full border border-border bg-muted px-2.5 py-1 text-[11px] font-medium text-muted-foreground lg:inline-flex">
            Ctrl K
          </kbd>
        </div>
      </div>

      {open && (
        <div className="absolute left-0 right-0 top-full z-50 mt-2 max-h-[70vh] divide-y divide-border/50 overflow-y-auto rounded-xl border border-border bg-popover text-popover-foreground shadow-xl">
          {results ? (
            results.total === 0 ? (
              <div className="p-4 text-center text-sm text-muted-foreground">
                Nothing found for <span className="font-semibold text-foreground">“{query}”</span>
              </div>
            ) : (
              <>
                {results.screens.length > 0 && (
                  <ResultGroup icon="grid" iconClass="text-primary" title="Screens">
                    {results.screens.map((s) => (
                      <ResultRow key={s.id} onClick={() => go(s.path)} main={s.label} hint="Open →" />
                    ))}
                  </ResultGroup>
                )}
                {results.projects.length > 0 && (
                  <ResultGroup icon="briefcase" iconClass="text-primary" title="Projects">
                    {results.projects.map((p) => (
                      <ResultRow key={p.id} onClick={() => go(`/projects/${p.id}`)} main={p.name} sub={p.clientName} hint="View →" />
                    ))}
                  </ResultGroup>
                )}
                {results.tasks.length > 0 && (
                  <ResultGroup icon="clipboard-list" iconClass="text-warning" title="Tasks">
                    {results.tasks.map((t) => (
                      <ResultRow key={t.id} onClick={() => go('/tasks')} main={t.title} sub={t.assignedToName} hint="Tasks →" hintClass="text-warning" />
                    ))}
                  </ResultGroup>
                )}
                {results.clients.length > 0 && (
                  <ResultGroup icon="users" iconClass="text-info" title="Clients">
                    {results.clients.map((c) => (
                      <ResultRow key={c.id} onClick={() => go('/clients')} main={c.name} sub={c.city || c.phone} hint="Clients →" hintClass="text-info" />
                    ))}
                  </ResultGroup>
                )}
                {results.users.length > 0 && (
                  <ResultGroup icon="attendance" iconClass="text-primary" title="Team">
                    {results.users.map((u) => (
                      <ResultRow key={u.id} onClick={() => go('/attendance')} main={u.name} sub={u.role} hint="Attendance →" />
                    ))}
                  </ResultGroup>
                )}
              </>
            )
          ) : (
            /* nothing typed yet: the person's own screens, then their most recent projects */
            <div className="space-y-2.5 p-3">
              <div className="px-1 text-[11px] font-bold uppercase text-muted-foreground">Go to</div>
              <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-3">
                {screens.slice(0, 9).map((s) => (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => go(s.path)}
                    className="flex cursor-pointer items-center gap-2 rounded-lg border border-border/50 bg-secondary p-2 text-left text-sm text-foreground transition-colors hover:bg-muted"
                  >
                    <Icon name={s.icon} size={16} className="shrink-0 text-primary" />
                    <span className="truncate font-medium">{s.label}</span>
                  </button>
                ))}
              </div>
              {data.projects.length > 0 && (
                <div className="border-t border-border/60 pt-2">
                  <div className="px-1 pb-1.5 text-[11px] font-bold uppercase text-muted-foreground">Projects</div>
                  {data.projects.slice(0, 3).map((p) => (
                    <ResultRow key={p.id} onClick={() => go(`/projects/${p.id}`)} main={p.name} hint="Open →" />
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

export default GlobalSearch;
