import React, { useCallback, useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { portalService } from '../services/portalService';
import { projectService } from '../services/projectService';
import { useAuth } from '../context/AuthContext';
import { useLiveRefresh } from '../hooks/useLiveRefresh';
import ClientProjectSwitcher from '../components/domain/ClientProjectSwitcher';
import PageHeader from '../components/ui/PageHeader';
import Button from '../components/ui/Button';
import Spinner from '../components/ui/Spinner';
import EmptyState from '../components/ui/EmptyState';
import ClientProjectUpdate from '../components/domain/ClientProjectUpdate';

/**
 * A signed-in client's screen for their own project: how much work is done and the reports the site team submits.
 * Staff never land here by themselves; the route sends only people who see just their own project (clients).
 * A client with several projects switches between them from the cards at the top. The screen re-checks by itself
 * (on return to the tab and every minute), so payments and reports staff record show up without a reload.
 */
export function ClientProjectPage() {
  const { id } = useParams();
  const { currentUser } = useAuth();
  const [myProjects, setMyProjects] = useState([]);
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);

  const load = useCallback(
    async ({ quiet = false } = {}) => {
      if (!quiet) {
        setLoading(true);
        setError('');
      }
      try {
        setData(await portalService.getProjectUpdate(id));
        if (quiet) setError('');
      } catch (err) {
        // a failed background check keeps what is on screen
        if (!quiet) {
          setData(null);
          setError(err?.status === 404 ? 'We could not find this project.' : err?.message || 'We could not load this project.');
        }
      } finally {
        if (!quiet) setLoading(false);
      }
    },
    [id]
  );

  useEffect(() => {
    setData(null);
    load();
  }, [load]);

  useEffect(() => {
    Promise.resolve(projectService.getAllProjects(currentUser))
      .then((rows) => setMyProjects(Array.isArray(rows) ? rows : []))
      .catch(() => setMyProjects([]));
  }, [currentUser]);

  useLiveRefresh(() => load({ quiet: true }));
  const several = myProjects.length > 1;

  return (
    <div className="space-y-6">
      <PageHeader
        title={data?.project?.name || 'Your project'}
        subtitle={several ? 'Switch between your projects below.' : undefined}
      />

      <ClientProjectSwitcher projects={myProjects} activeId={id} />

      {loading && !data ? (
        <div className="flex justify-center py-16">
          <Spinner />
        </div>
      ) : error ? (
        <EmptyState
          icon="warning"
          title="Project unavailable"
          description={error}
          action={
            <Button variant="outline" size="sm" onClick={() => load()}>
              Try again
            </Button>
          }
        />
      ) : data ? (
        <ClientProjectUpdate data={data} showExpenses={false} showReports={false} />
      ) : null}
    </div>
  );
}

export default ClientProjectPage;
