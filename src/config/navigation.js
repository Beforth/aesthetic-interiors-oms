import { ROLES } from './roles';
import { permissionMatrix } from './permissions';

/**
 * Single source of truth for navigation configuration.
 * Navigation visibility is driven by the central permissions matrix.
 */
export const navigationItems = [
  {
    id: 'dashboard',
    label: 'Dashboard',
    path: '/dashboard',
    icon: 'dashboard',
    permissions: ['tasks.updateOwn', 'attendance.markOwn', 'tasks.viewAll'],
    roles: [ROLES.ADMIN, ROLES.MANAGER, ROLES.SUPERVISOR, ROLES.EMPLOYEE],
    bottomNavPriority: 1,
  },
  {
    id: 'clients',
    label: 'Clients',
    path: '/clients',
    icon: 'clients',
    permission: 'clients.view',
    roles: permissionMatrix['clients.view'],
    bottomNavPriority: 3,
  },
  {
    id: 'projects',
    label: 'Projects',
    path: '/projects',
    icon: 'projects',
    permissions: ['projects.viewAll', 'projects.viewAssigned', 'projects.viewOwn'],
    roles: [ROLES.ADMIN, ROLES.MANAGER, ROLES.SUPERVISOR, ROLES.EMPLOYEE, ROLES.CLIENT],
    bottomNavPriority: 2,
  },
  {
    id: 'agencies',
    label: 'Agencies',
    path: '/agencies',
    icon: 'wrench',
    permission: 'agencies.manage',
    roles: permissionMatrix['agencies.manage'],
  },
  {
    id: 'attendance',
    label: 'Attendance',
    path: '/attendance',
    icon: 'attendance',
    permissions: ['attendance.markOwn', 'attendance.viewBoard'],
    roles: permissionMatrix['attendance.markOwn'],
    bottomNavPriority: 4,
  },
  {
    id: 'tasks',
    label: 'Tasks',
    path: '/tasks',
    icon: 'tasks',
    permissions: ['tasks.updateOwn', 'tasks.create', 'tasks.viewAll'],
    roles: permissionMatrix['tasks.updateOwn'],
    bottomNavPriority: 3,
  },
  {
    id: 'daily-reports',
    label: 'DSR',
    path: '/daily-reports',
    icon: 'daily-reports',
    permissions: ['dsr.submit', 'dsr.viewAll', 'feedback.submit'],
    roles: [ROLES.ADMIN, ROLES.MANAGER, ROLES.SUPERVISOR, ROLES.EMPLOYEE, ROLES.CLIENT],
    bottomNavPriority: 5,
  },
  {
    // a client's own page: pick a project, see what has been spent on it
    id: 'client-expenses',
    label: 'Expenses',
    path: '/project-expenses',
    icon: 'receipt',
    permission: 'payments.client.viewOwn',
    // staff see money under Payments and Expenses, so this client page stays out of their sidebar
    hiddenWith: ['payments.client.manage', 'payments.labour.manage'],
    roles: [ROLES.CLIENT],
    bottomNavPriority: 4,
  },
  {
    id: 'payments',
    label: 'Payments',
    path: '/payments/received',
    icon: 'payments',
    permission: 'payments.view', // the tab itself; its pages also need client billing or labour wages (below)
    alsoNeedsOneOf: ['payments.client.manage', 'payments.labour.manage'],
    roles: [ROLES.ADMIN, ROLES.MANAGER],
    bottomNavPriority: 4,
    items: [
      {
        label: 'Received',
        path: '/payments/received',
      },
      {
        label: 'Pay',
        path: '/payments/pay',
        permission: 'payments.labour.manage', // a client sees just their own payments page
      },
      {
        label: 'Settings',
        path: '/payments/settings',
        permission: 'payments.client.manage',
      },
    ],
  },
  {
    id: 'expenses',
    label: 'Expenses',
    path: '/expenses/claims',
    icon: 'receipt',
    permissions: ['payments.labour.manage', 'expenses.requestOwn'],
    roles: [ROLES.ADMIN, ROLES.MANAGER, ROLES.SUPERVISOR, ROLES.EMPLOYEE],
    items: [
      {
        label: 'Business Claims',
        path: '/expenses/claims',
      },
      {
        label: 'Salary Advances',
        path: '/expenses/advances',
      },
      {
        label: 'Wastage',
        path: '/expenses/wastage',
      },
    ],
  },
  {
    id: 'incentives',
    label: 'Incentives',
    path: '/incentives',
    icon: 'incentives',
    permissions: ['payments.labour.manage', 'tasks.viewAll', 'attendance.markOwn'],
    roles: [ROLES.ADMIN, ROLES.MANAGER, ROLES.SUPERVISOR, ROLES.EMPLOYEE],
  },
  {
    id: 'leave',
    label: 'Leave',
    path: '/leave/requests',
    icon: 'leave',
    permissions: ['leave.apply', 'leave.approve', 'attendance.viewBoard'],
    roles: [ROLES.ADMIN, ROLES.MANAGER, ROLES.SUPERVISOR, ROLES.EMPLOYEE],
    items: [
      {
        label: 'Requests',
        path: '/leave/requests',
      },
      {
        label: 'Type',
        path: '/leave/types',
        permission: 'leave.approve', // an employee's Leave tab shows only requests
      },
      {
        label: 'Holiday List',
        path: '/leave/holidays',
        permission: 'leave.approve',
      },
    ],
  },
  {
    id: 'payroll',
    label: 'Payroll',
    path: '/payroll',
    icon: 'leave-payslips',
    permissions: ['payslips.viewOwn', 'payroll.manage'],
    roles: [ROLES.ADMIN, ROLES.MANAGER, ROLES.SUPERVISOR, ROLES.EMPLOYEE],
    bottomNavPriority: 5,
  },
  {
    id: 'approvals',
    label: 'Approvals',
    path: '/approvals',
    icon: 'shield',
    permission: 'approvals.view',
    roles: permissionMatrix['approvals.view'],
  },
  {
    id: 'estimates',
    label: 'Estimates',
    path: '/estimates',
    icon: 'file-text',
    permission: 'estimates.manage',
    roles: permissionMatrix['estimates.manage'],
  },
  {
    id: 'reports',
    label: 'Reports',
    path: '/reports',
    icon: 'reports',
    permission: 'reports.view',
    roles: permissionMatrix['reports.view'],
  },
  {
    id: 'settings',
    label: 'Settings',
    path: '/settings/users',
    icon: 'settings',
    // Any one of these opens Settings; the page then shows only the tabs each permission allows.
    permissions: ['users.manage', 'roles.change'],
    roles: permissionMatrix['users.manage'],
  },
  {
    id: 'website-leads',
    label: 'Website & Leads',
    path: '/website-leads',
    icon: 'website-leads',
    permission: 'leads.manage',
    roles: permissionMatrix['leads.manage'],
  },
];

/**
 * Filter navigation items based on permission check function.
 * Conforms to Standard 4: permission-based access control.
 *
 * @param {function(string): boolean} hasPermission
 * @returns {Array}
 */
export function getNavigationForUser(hasPermission) {
  if (typeof hasPermission !== 'function') return [];
  return navigationItems
    .filter((item) => {
      if (item.hiddenWith && item.hiddenWith.some((p) => hasPermission(p))) return false;
      if (item.alsoNeedsOneOf && !item.alsoNeedsOneOf.some((p) => hasPermission(p))) return false;
      if (item.permission) {
        return hasPermission(item.permission);
      }
      if (item.permissions && Array.isArray(item.permissions)) {
        return item.permissions.some((p) => hasPermission(p));
      }
      return true;
    })
    .map((item) => {
      // a client reads the reports instead of writing them, so their DSR tab is called "Site updates"
      if (item.id === 'daily-reports' && !hasPermission('dsr.submit') && !hasPermission('dsr.viewAll')) {
        return { ...item, label: 'Site updates' };
      }
      if (!item.items) return item;
      // sub-items may carry their own permission (for example Leave > Type is only for people who approve leave)
      const visible = item.items.filter((sub) => !sub.permission || hasPermission(sub.permission));
      // a menu with a single page left is just a link to it (an employee's Leave tab is only requests)
      return visible.length > 1 ? { ...item, items: visible } : { ...item, items: undefined };
    });
}

/**
 * Get top 5 mobile bottom nav items based on user permissions.
 * @param {function(string): boolean} hasPermission
 * @returns {Array}
 */
export function getBottomNavForUser(hasPermission, limit = 5) {
  const allowed = getNavigationForUser(hasPermission);
  return allowed
    .filter((item) => item.bottomNavPriority !== undefined)
    .sort((a, b) => a.bottomNavPriority - b.bottomNavPriority)
    .slice(0, limit);
}

/**
 * Backwards-compatible filter by role name.
 * @param {string} role
 * @returns {Array}
 */
export function getNavigationForRole(role) {
  if (!role) return [];
  return navigationItems.filter((item) => (item.roles || []).includes(role));
}

/**
 * Backwards-compatible bottom nav by role name.
 * @param {string} role
 * @returns {Array}
 */
export function getBottomNavForRole(role) {
  const allowed = getNavigationForRole(role);
  return allowed
    .filter((item) => item.bottomNavPriority !== undefined)
    .sort((a, b) => a.bottomNavPriority - b.bottomNavPriority)
    .slice(0, 5);
}
