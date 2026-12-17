import { useAuth } from '../context/AuthContext';

/**
 * Hook to evaluate whether the logged-in user possesses a specific permission.
 * Delegates directly to useAuth().hasPermission(permissionKey) per Standard 4.
 *
 * @param {string} permissionKey - e.g. 'clients.manage', 'projects.create'
 * @returns {boolean}
 */
export function usePermission(permissionKey) {
  const { hasPermission } = useAuth();
  return hasPermission(permissionKey);
}

/**
 * Whether to show a project's stages (the Stages & Timeline tab, stage figures, the stage a project is at). Stages are
 * run by the manager: staff need `stages.view`, so an employee does not see them. A client's own project pages are not
 * affected (a client holds no `projects.viewAssigned`).
 */
export function canSeeStages(hasPermission) {
  return hasPermission('stages.view') || !hasPermission('projects.viewAssigned');
}

export function useCanSeeStages() {
  const { hasPermission } = useAuth();
  return canSeeStages(hasPermission);
}

export default usePermission;
