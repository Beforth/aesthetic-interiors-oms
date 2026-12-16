import React, { useCallback, useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { portalService } from '../services/portalService';
import { projectService } from '../services/projectService';
import { useAuth } from '../context/AuthContext';
import { useLiveRefresh } from '../hooks/useLiveRefresh';
import PageHeader from '../components/ui/PageHeader';
import Button from '../components/ui/Button';
import Spinner from '../components/ui/Spinner';
import EmptyState from '../components/ui/EmptyState';
import SelectField from '../components/ui/SelectField';
import ProjectExpenseBill from '../components/domain/ProjectExpenseBill';
import { sortClientProjects } from '../components/domain/ClientProjectSwitcher';

/**
 * A client's Expenses tab: pick one of their projects, then see everything spent on it (the live expense bill).
 * The chosen project is kept in the address (?project=). It re-checks by itself, so new payments show up.
 */
export function ClientExpensesPage() {
  const { currentUser } = useAuth();
  const [params, setParams] = useSearchParams();
  const [projects, setProjects] = useState(null);
  const [bill, setBill] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    Promise.resolve(projectService.getAllProjects(currentUser))
      .then((rows) => setProjects(sortClientProjects(Array.isArray(rows) ? rows : [])))
      .catch(() => setProjects([]));
  }, [currentUser]);

  const wanted = params.get('project');
  const projectId = projects?.some((p) => String(p.id) === wanted) ? wanted : projects?.[0]?.id ? String(projects[0].id) : '';
  const project = projects?.find((p) => String(p.id) === projectId);

  const load = useCallback(
    async ({ quiet = false } = {}) => {
      if (!projectId) return;
      if (!quiet) {
        setLoading(true);
        setError('');
      }
      try {
        const data = await portalService.getProjectUpdate(projectId);
        setBill(data?.costBill || null);
        if (quiet) setError('');
      } catch (err) {
        if (!quiet) {
          setBill(null);
          setError(err?.message || 'We could not load the expenses of this project.');
        }
      } finally {
        if (!quiet) setLoading(false);
      }
    },
    [projectId]
  );

  useEffect(() => {
    setBill(null);
    load();
  }, [load]);

  useLiveRefresh(() => load({ quiet: true }));

  const pick = (id) => setParams({ project: id }, { replace: true });

  return (
    <div className="space-y-5">
      <PageHeader
        title="Expenses"
        subtitle="Choose a project to see everything spent on it so far."
      />

      {projects === null ? (
        <div className="flex justify-center py-16">
          <Spinner />
        </div>
      ) : projects.length === 0 ? (
        <EmptyState icon="folder" title="No projects yet" description="Your projects and their expenses will appear here." />
      ) : (
        <>
          <div className="flex flex-wrap items-end gap-3 rounded-xl border border-border bg-card p-4">
            <div className="w-full sm:w-80">
              <label htmlFor="expense-project" className="mb-1.5 block text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                Project
              </label>
              <SelectField id="expense-project" value={projectId} onChange={(e) => pick(e.target.value)} className="w-full">
                {projects.map((p) => (
                  <option key={p.id} value={String(p.id)}>
                    {p.name}
                  </option>
                ))}
              </SelectField>
            </div>
            {project?.siteAddress ? <p className="pb-2 text-xs text-muted-foreground">{project.siteAddress}</p> : null}
          </div>

          {loading && !bill ? (
            <div className="flex justify-center py-16">
              <Spinner />
            </div>
          ) : error ? (
            <EmptyState
              icon="warning"
              title="Expenses unavailable"
              description={error}
              action={
                <Button variant="outline" size="sm" onClick={() => load()}>
                  Try again
                </Button>
              }
            />
          ) : bill ? (
            <ProjectExpenseBill bill={bill} />
          ) : (
            <EmptyState icon="folder" title="No expenses yet" description="Costs will appear here as work on this project is paid for." />
          )}
        </>
      )}
    </div>
  );
}

export default ClientExpensesPage;
