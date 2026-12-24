import React, { useState, useEffect, useMemo, useRef } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { apiClient } from '../services/apiClient';
import { userService } from '../services/userService';
import { roleService } from '../services/roleService';
import { ROLES, ROLE_LABELS } from '../config/roles';
import { SYSTEM_PERMISSIONS } from '../config/permissions';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { formatDate } from '../utils/formatters';
import { validatePhone, sanitizePhone, validateEmail, validateRequired, validatePassword } from '../utils/validators';
import { joinName, namesOf, usernameFromEmail, validateUsername } from '../utils/userNames';
import { usePagination } from '../hooks/usePagination';
import { useRememberedState } from '../hooks/useRememberedState';

export function formatDobToPassword(dob) {
  if (!dob) return '';
  const clean = String(dob).trim();
  const ymd = clean.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (ymd) {
    return `${ymd[3]}-${ymd[2]}-${ymd[1]}`;
  }
  return clean;
}

import PageHeader from '../components/ui/PageHeader';
import Card from '../components/ui/Card';
import Tabs from '../components/ui/Tabs';
import ShiftsSettings from '../components/domain/ShiftsSettings';
import { ResetPasswordModal } from '../components/domain/PasswordModals';
import { shiftService } from '../services/shiftService';
import payrollService from '../services/payrollService';
import { formatTo12HourTime } from '../components/ui/TimePicker';
import Table from '../components/ui/Table';
import Pagination from '../components/ui/Pagination';
import SearchInput from '../components/ui/SearchInput';
import Select from '../components/ui/Select';
import Button from '../components/ui/Button';
import IconButton from '../components/ui/IconButton';
import StatusBadge from '../components/ui/StatusBadge';
import Avatar from '../components/ui/Avatar';
import Modal from '../components/ui/Modal';
import Drawer from '../components/ui/Drawer';
import ConfirmDialog from '../components/ui/ConfirmDialog';
import Input from '../components/ui/Input';
import Icon from '../components/ui/Icon';
import Checkbox from '../components/ui/Checkbox';
import SalaryFields, { salaryToSend } from '../components/domain/SalaryFields';
import FormDraft, { clearDraft, useDraftOpener } from '../components/domain/FormDraft';

// The role editor's checkboxes come straight from the permission catalog in config/permissions.js, grouped by
// module. That catalog mirrors the backend's list (accounts/defaults.py), so a role can be given exactly the
// permissions the server knows about and nothing it would reject.
const PERMISSION_GROUPS = Object.values(
  SYSTEM_PERMISSIONS.reduce((groups, permission) => {
    const group = groups[permission.group] || { category: permission.group, items: [] };
    group.items.push(permission);
    groups[permission.group] = group;
    return groups;
  }, {})
);

/** Turns the server's field errors ({ email: ['...'] }) into { email: '...' } for the form inputs. */
function firstErrors(errors) {
  return Object.fromEntries(
    Object.entries(errors || {}).map(([field, messages]) => [field, Array.isArray(messages) ? messages[0] : String(messages)])
  );
}

export function UsersPage() {
  const navigate = useNavigate();
  const toast = useToast();
  const { currentUser, hasPermission } = useAuth();
  const isOwner =
    currentUser?.role === 'owner' ||
    currentUser?.role === 'admin' ||
    currentUser?.role === ROLES.ADMIN;
  // What each part of Settings needs (mirrors the list at the top of backend accounts/defaults.py):
  const canManageUsers = isOwner || hasPermission('users.manage'); // Users tab: add, edit, activate, delete
  const canChangeRoles = isOwner || hasPermission('roles.change'); // create custom roles
  const canManageShifts = isOwner || hasPermission('geofence.manage'); // Shifts tab: named shifts and their timing
  const canManageSalary = hasPermission('payroll.manage'); // whoever runs payroll sets monthly salaries
  const isAdmin = isOwner || canManageUsers;

  // The open tab, search, filter and page are kept, so a reload or coming back from a role's page shows the same view.
  // The address decides the tab (?tab=roles); without it, the tab last used; else the first this person may use.
  const remember = (name) => `osm.settings.${currentUser?.id || 'me'}.${name}`;
  const [params, setParams] = useSearchParams();
  const [lastTab, setLastTab] = useRememberedState(remember('tab'), '');
  const allowedTabs = [
    canManageUsers && 'directory',
    (canManageUsers || canChangeRoles) && 'roles',
    canManageShifts && 'shifts',
  ].filter(Boolean);
  const activeTab = [params.get('tab'), lastTab].find((tab) => allowedTabs.includes(tab)) || allowedTabs[0] || 'directory';
  const switchTab = (tab) => {
    setLastTab(tab);
    setParams({ tab }, { replace: true });
  };
  const [users, setUsers] = useState([]);
  const [roles, setRoles] = useState([]); // every role from the server: { key, label, description, permissions, isSystem, userCount }
  const [loading, setLoading] = useState(true);

  // Filters
  const [searchTerm, setSearchTerm] = useRememberedState(remember('search'), '');
  const [roleFilter, setRoleFilter] = useRememberedState(remember('role'), 'ALL');

  // User Add/Edit Modal states
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingUser, setEditingUser] = useState(null);
  const [formData, setFormData] = useState({
    firstName: '',
    middleName: '',
    lastName: '',
    email: '',
    username: '',
    usernameTyped: false, // true once somebody typed their own, so the email no longer fills it
    phone: '',
    birthday: '',
    joinedOn: '',
    title: '',
    notes: '',
    role: ROLES.EMPLOYEE,
    password: '',
    status: 'active',
    shiftId: '',
  });
  const [formErrors, setFormErrors] = useState({});
  // Shifts a person can be put on (Settings > Shifts). Empty when none are set up or this admin cannot read them.
  const [shifts, setShifts] = useState([]);

  // The salary of the person in the form: { amount, structureId, saved }, '' = from the template. Null until read.
  const [salary, setSalary] = useState(null);
  const [salaryTemplates, setSalaryTemplates] = useState([]);
  const salaryRequest = useRef(0);

  // View User Modal State
  const [viewingUser, setViewingUser] = useState(null);

  // Delete User Confirmation State
  const [deleteUserTarget, setDeleteUserTarget] = useState(null);
  const [deleteUserLoading, setDeleteUserLoading] = useState(false);

  // Role Creation Modal states
  const [isRoleModalOpen, setIsRoleModalOpen] = useState(false);
  const [roleFormData, setRoleFormData] = useState({
    name: '',
    key: '',
    description: '',
    selectedPermissions: [
      'projects.viewAssigned',
      'tasks.updateOwn',
      'attendance.markOwn',
      'dsr.submit',
    ],
  });
  const [roleFormErrors, setRoleFormErrors] = useState({});
  const [editingRole, setEditingRole] = useState(null); // the role being edited, or null when creating
  const [deleteRoleTarget, setDeleteRoleTarget] = useState(null);
  const [resetTarget, setResetTarget] = useState(null);
  const [deleteRoleLoading, setDeleteRoleLoading] = useState(false);

  // Pagination State
  const [currentPage, setCurrentPage] = useRememberedState(remember('page'), 1);
  const [pageSize, setPageSize] = useRememberedState(remember('pageSize'), 10);

  // Confirm dialog state for deactivation
  const [confirmTarget, setConfirmTarget] = useState(null);
  const [confirmLoading, setConfirmLoading] = useState(false);

  const fetchUsers = async () => {
    setLoading(true);
    try {
      const data = await userService.listUsers();
      setUsers(data);
    } catch (err) {
      toast.error(err.message || 'Failed to load user directory');
    } finally {
      setLoading(false);
    }
  };

  const loadRoles = async () => {
    try {
      setRoles(await roleService.syncRoles());
    } catch (err) {
      toast.error(err.message || 'Failed to load roles');
    }
  };

  // Primary directory data: loads on mount if authorized
  useEffect(() => {
    if (canManageUsers) {
      fetchUsers();
    } else {
      setLoading(false);
    }
  }, [canManageUsers]);

  // Roles: for the Roles tab, the Users tab's role filter, and the user form
  useEffect(() => {
    if ((activeTab !== 'shifts' || isModalOpen) && (canManageUsers || canChangeRoles)) {
      loadRoles();
    }
  }, [activeTab, isModalOpen, canManageUsers, canChangeRoles]);

  // The role dropdown lists the roles the server has (built-in and custom), by their display names only
  const roleSelectOptions = useMemo(
    () => roles.map((role) => ({ value: role.key, label: role.label })),
    [roles]
  );

  const rolePager = usePagination(roles);
  const roleActions = (role) =>
    canChangeRoles && (
      <div className="grid grid-cols-2 gap-1 w-[68px] items-center justify-items-center ml-auto">
        <div className="w-8 h-8 flex items-center justify-center">
          <IconButton
            icon="edit"
            size="sm"
            ariaLabel={`Edit role ${role.label}`}
            title="Edit Role"
            onClick={() => navigate(`/settings/roles/new?edit=${role.key}`)}
            className="hover:bg-primary/10 text-primary"
          />
        </div>
        <div className="w-8 h-8 flex items-center justify-center">
          {!role.isSystem ? (
            <IconButton
              icon="trash"
              size="sm"
              ariaLabel={`Delete role ${role.label}`}
              title="Delete Role"
              onClick={() => setDeleteRoleTarget(role)}
              className="hover:bg-destructive/10 text-destructive"
            />
          ) : (
            <span className="w-8 h-8 block" aria-hidden="true" />
          )}
        </div>
      </div>
    );
  // phone list: the role's name is the line, the rest opens on a tap
  const roleColumns = [
    { key: 'label', header: 'Role' },
    { key: 'kind', header: 'Key', render: (role) => `${role.key} · ${role.isSystem ? 'Built-in' : 'Custom'}` },
    { key: 'description', header: 'Description' },
    { key: 'permissions', header: 'Permissions', render: (role) => role.permissions.length },
    { key: 'userCount', header: 'Users' },
    { key: 'actions', header: 'Actions', render: roleActions },
  ];

  const filteredUsers = useMemo(() => {
    return users.filter((u) => {
      const q = searchTerm.toLowerCase();
      const matchesSearch =
        searchTerm === '' ||
        u.name.toLowerCase().includes(q) ||
        u.email.toLowerCase().includes(q) ||
        (u.username || '').toLowerCase().includes(q) ||
        (u.phone && u.phone.includes(q)) ||
        (u.notes && u.notes.toLowerCase().includes(q));

      const matchesRole =
        roleFilter === 'ALL' ||
        u.role === roleFilter ||
        (roleFilter === ROLES.ADMIN && (u.role === 'admin' || u.role === 'owner'));

      return matchesSearch && matchesRole;
    });
  }, [users, searchTerm, roleFilter]);

  const totalPages = Math.max(1, Math.ceil(filteredUsers.length / pageSize));

  // Clamp current page if total pages decreases (not before the users have loaded: there is only one empty page then)
  useEffect(() => {
    if (!loading && currentPage > totalPages) {
      setCurrentPage(totalPages);
    }
  }, [loading, totalPages, currentPage]);

  const paginatedUsers = useMemo(() => {
    const start = (currentPage - 1) * pageSize;
    return filteredUsers.slice(start, start + pageSize);
  }, [filteredUsers, currentPage, pageSize]);

  const handleOpenAdd = () => {
    setEditingUser(null);
    loadSalary(null);
    setFormData({
      firstName: '',
      middleName: '',
      lastName: '',
      email: '',
      username: '',
      usernameTyped: false,
      phone: '',
      birthday: '',
      joinedOn: '',
      title: '',
      notes: '',
      role: ROLES.EMPLOYEE,
      password: '',
      status: 'active',
      shiftId: '',
    });
    setFormErrors({});
    loadShifts();
    setIsModalOpen(true);
  };

  useDraftOpener('new-user', 'Add user', handleOpenAdd);
  const draftKey = editingUser ? `edit-user-${editingUser.id}` : 'new-user';

  const handleOpenEdit = (user) => {
    setEditingUser(user);
    setFormData({
      ...namesOf(user),
      email: user.email,
      username: user.username || usernameFromEmail(user.email),
      usernameTyped: true, // a saved username never changes by itself
      phone: user.phone || '',
      birthday: user.birthday || user.birthdate || '',
      joinedOn: user.joinedOn || '',
      title: user.title || '',
      notes: user.notes || '',
      role: user.role === 'admin' ? ROLES.ADMIN : user.role,
      password: '',
      status: user.status || 'active',
      shiftId: user.shiftId ? String(user.shiftId) : '',
    });
    setFormErrors({});
    loadShifts();
    loadSalary(user);
    setIsModalOpen(true);
  };

  // `user` null = a new person, who starts on their role's template
  const loadSalary = async (user) => {
    const request = ++salaryRequest.current;
    setSalary(null);
    if (!canManageSalary) return;
    try {
      const [rows, templates] = await Promise.all([user ? payrollService.getSalaries() : [], payrollService.getStructures()]);
      const row = user && (rows || []).find((r) => String(r.userId) === String(user.id));
      // a slow reply for someone opened earlier must not show on the person open now
      if (request !== salaryRequest.current || (user && !row && user.role !== ROLES.CLIENT)) return;
      const saved = { amount: row?.ownSalary == null ? '' : String(row.ownSalary), structureId: row?.structureId || '' };
      setSalaryTemplates(templates || []);
      setSalary({ ...saved, saved });
    } catch (err) {
      if (request === salaryRequest.current) toast.error(err.message || 'Could not read the salary');
    }
  };

  const salaryShown = Boolean(salary && formData.role !== ROLES.CLIENT);
  const salaryChanged = salaryShown && (salary.amount !== salary.saved.amount || salary.structureId !== salary.saved.structureId);
  const saveSalary = (userId) => {
    const { amount, structureId } = salaryToSend(salary, salaryTemplates);
    return payrollService.setSalary(userId, amount, structureId);
  };

  // Read fresh each time the form opens, so a shift added in the Shifts tab is offered straight away.
  const loadShifts = async () => {
    try {
      setShifts((await shiftService.listShifts()) || []);
    } catch {
      setShifts([]);
    }
  };

  // Staff work a shift; a client does not. Required whenever there are shifts to choose from.
  const needsShift = formData.role !== ROLES.CLIENT && shifts.length > 0;

  const validateUserForm = () => {
    const errors = {};
    const firstErr = validateRequired(formData.firstName, 'First name');
    if (firstErr) errors.firstName = firstErr;
    const lastErr = validateRequired(formData.lastName, 'Last name');
    if (lastErr) errors.lastName = lastErr;

    const emailErr = validateEmail(formData.email, { required: true, fieldLabel: 'Email address' });
    if (emailErr) errors.email = emailErr;

    const usernameErr = validateUsername(formData.username);
    if (usernameErr) errors.username = usernameErr;

    const phoneErr = validatePhone(formData.phone, { required: true, fieldLabel: 'Phone number' });
    if (phoneErr) errors.phone = phoneErr;

    if (!formData.birthday || !String(formData.birthday).trim()) {
      errors.birthday = 'Birthdate is required';
    }

    // The server enforces the same rule (and rejects very common or all-number passwords)
    if (!editingUser || formData.password) {
      const pwdErr = validatePassword(formData.password, { minLength: 8, required: !editingUser });
      if (pwdErr) errors.password = pwdErr;
    }

    if (needsShift && !formData.shiftId) errors.shiftId = 'Choose the shift this person works';

    if (salaryShown && !(Number(salary.amount || 0) >= 0)) errors.salary = 'Enter an amount of 0 or more';

    setFormErrors(errors);
    return Object.keys(errors).length === 0;
  };

  // A client has no shift; for everyone else send the chosen one (and its name, which the local demo store shows).
  const shiftFields = () => {
    const chosen = formData.role === ROLES.CLIENT ? null : shifts.find((s) => String(s.id) === String(formData.shiftId));
    return { shiftId: chosen ? chosen.id : null, shiftName: chosen ? chosen.name : null };
  };

  const handleUserSubmit = async (e) => {
    e.preventDefault();
    if (!validateUserForm()) return;

    try {
      if (editingUser) {
        const payload = { ...formData, ...shiftFields() };
        if (!payload.password) delete payload.password;
        await userService.updateUser(editingUser.id, payload);
        if (salaryChanged) {
          try {
            await saveSalary(editingUser.id);
          } catch (err) {
            // the profile is saved; stay on the form so the salary can be tried again
            setFormErrors({ salary: err.errors?.monthlySalary?.[0] || err.message || 'Could not save the salary' });
            toast.error('User details saved, but the salary was not');
            fetchUsers();
            return;
          }
        }
        toast.success(`User ${joinName(formData)} updated successfully`);
      } else {
        const created = await userService.createUser({ ...formData, ...shiftFields() });
        if (salaryChanged) {
          await saveSalary(created.id).catch(() => toast.error('User created, but the salary was not saved. Edit the user to set it.'));
        }
        toast.success(`User ${joinName(formData)} created successfully`);
      }
      clearDraft(draftKey);
      setIsModalOpen(false);
      fetchUsers();
      loadRoles(); // role user counts changed
    } catch (err) {
      // Show the server's message next to the field it is about (for example "email already exists")
      setFormErrors(firstErrors(err.errors));
      toast.error(err.message || 'Failed to save user record');
    }
  };

  const handleConfirmDeleteUser = async () => {
    if (!deleteUserTarget) return;
    if (deleteUserTarget.role === ROLES.ADMIN) {
      toast.error('An Owner account cannot be deleted from here');
      setDeleteUserTarget(null);
      return;
    }
    setDeleteUserLoading(true);
    try {
      await userService.deleteUser(deleteUserTarget.id);
      toast.success(`User "${deleteUserTarget.name}" deleted successfully`);
      setDeleteUserTarget(null);
      fetchUsers();
      loadRoles();
    } catch (err) {
      toast.error(err.message || 'Failed to delete user');
    } finally {
      setDeleteUserLoading(false);
    }
  };

  // Role Creation Handlers
  const handleOpenEditRole = (role) => {
    setEditingRole(role);
    setRoleFormData({
      name: role.label,
      key: role.key,
      description: role.description || '',
      selectedPermissions: role.permissions || [],
    });
    setRoleFormErrors({});
    setIsRoleModalOpen(true);
  };

  const handleConfirmDeleteRole = async () => {
    if (!deleteRoleTarget) return;
    setDeleteRoleLoading(true);
    try {
      await roleService.deleteRole(deleteRoleTarget.key);
      toast.success(`Role "${deleteRoleTarget.label}" deleted`);
      setDeleteRoleTarget(null);
      loadRoles();
    } catch (err) {
      toast.error(err.message || 'Failed to delete the role');
    } finally {
      setDeleteRoleLoading(false);
    }
  };

  const handleOpenCreateRole = () => {
    setEditingRole(null);
    setRoleFormData({
      name: '',
      key: '',
      description: '',
      selectedPermissions: [
        'projects.viewAssigned',
        'tasks.updateOwn',
        'attendance.markOwn',
        'dsr.submit',
      ],
    });
    setRoleFormErrors({});
    setIsRoleModalOpen(true);
  };

  const handleTogglePermission = (permKey) => {
    if (editingRole?.key === ROLES.ADMIN) return; // the Owner always keeps every permission
    setRoleFormData((prev) => {
      const exists = prev.selectedPermissions.includes(permKey);
      const updated = exists
        ? prev.selectedPermissions.filter((p) => p !== permKey)
        : [...prev.selectedPermissions, permKey];
      return { ...prev, selectedPermissions: updated };
    });
  };

  const handleRoleSubmit = async (e) => {
    e.preventDefault();
    const errors = {};
    if (!roleFormData.name.trim()) errors.name = 'Role name is required';
    if (!roleFormData.key.trim()) errors.key = 'Role identifier key is required';

    if (Object.keys(errors).length > 0) {
      setRoleFormErrors(errors);
      return;
    }

    const label = roleFormData.name.trim();
    const description = roleFormData.description.trim() || 'Custom operational role';
    try {
      if (editingRole) {
        // The Owner's permission list cannot be changed, so it is not sent
        const changes = { label, description };
        if (editingRole.key !== ROLES.ADMIN) changes.permissions = roleFormData.selectedPermissions;
        await roleService.updateRole(editingRole.key, changes);
        toast.success(`Role "${label}" updated`);
      } else {
        await roleService.createRole({
          key: roleFormData.key.trim().toLowerCase(),
          label,
          description,
          permissions: roleFormData.selectedPermissions,
        });
        toast.success(`Role "${label}" successfully created!`);
      }
      await loadRoles();
      setIsRoleModalOpen(false);
    } catch (err) {
      // The server names the field: label (shown as the role name), key or permissions
      const serverErrors = firstErrors(err.errors);
      setRoleFormErrors({ ...serverErrors, name: serverErrors.label });
      toast.error(err.message || 'Failed to save the role');
    }
  };

  const handleToggleStatus = async () => {
    if (!confirmTarget) return;
    setConfirmLoading(true);
    try {
      const nextStatus = confirmTarget.status === 'active' ? 'inactive' : 'active';
      await userService.setUserStatus(confirmTarget.id, nextStatus);
      const actionName = nextStatus === 'inactive' ? 'deactivated' : 'reactivated';
      toast.success(`User ${confirmTarget.name} has been ${actionName}`);
      setConfirmTarget(null);
      fetchUsers();
    } catch (err) {
      toast.error(err.message || 'Failed to alter user status');
    } finally {
      setConfirmLoading(false);
    }
  };

  const columns = [
    {
      key: 'name',
      header: 'Personnel / Client',
      render: (u) => (
        <div className="flex items-center gap-3">
          <Avatar name={u.name} size="sm" />
          <div className="min-w-0">
            <div className="font-semibold text-text-main leading-tight truncate">
              {u.name}
            </div>
            <div className="text-xs text-text-muted truncate">
              {u.notes || u.title || (ROLE_LABELS[u.role] || u.role)}
            </div>
          </div>
        </div>
      ),
    },
    {
      key: 'contact',
      header: 'Contact Details',
      render: (u) => (
        <div className="text-xs">
          <div className="text-text-main font-mono">{u.email}</div>
          {u.username && <div className="text-text-muted mt-0.5">Username: {u.username}</div>}
          <div className="text-text-muted mt-0.5">{u.phone}</div>
        </div>
      ),
    },
    {
      key: 'role',
      header: 'Assigned Role',
      render: (u) => (
        <span className="inline-flex items-center px-2.5 py-0.5 rounded text-xs font-semibold bg-primary/10 text-primary border border-primary/20">
          {ROLE_LABELS[u.role] || u.role}
        </span>
      ),
    },
    {
      key: 'shift',
      header: 'Shift',
      render: (u) =>
        u.shiftName ? (
          <span className="text-sm text-foreground">{u.shiftName}</span>
        ) : (
          <span className="text-xs text-muted-foreground">{u.role === ROLES.CLIENT ? '—' : 'Not assigned'}</span>
        ),
    },
    {
      key: 'status',
      header: 'Status',
      render: (u) => <StatusBadge status={u.status} size="sm" />,
    },
    {
      key: 'joinedOn',
      header: 'Joined On',
      render: (u) => (
        <span className="text-xs text-muted-foreground">{formatDate(u.joinedOn || u.createdAt)}</span>
      ),
    },
    {
      key: 'actions',
      header: 'Actions',
      align: 'right',
      width: '150px',
      render: (u) => (
        <div
          className="grid grid-cols-4 gap-1 w-[136px] justify-items-center ml-auto"
          onClick={(e) => e.stopPropagation()}
        >
          {/* Slot 1: View */}
          <div className="w-8 h-8 flex items-center justify-center">
            <IconButton
              icon="eye"
              size="sm"
              ariaLabel={`View ${u.name}`}
              title="View User Details"
              onClick={() => setViewingUser(u)}
              className="hover:bg-muted text-muted-foreground hover:text-foreground"
            />
          </div>

          {/* Slot 2: Edit */}
          <div className="w-8 h-8 flex items-center justify-center">
            {isAdmin ? (
              <IconButton
                icon="edit"
                size="sm"
                ariaLabel={`Edit ${u.name}`}
                title="Edit User"
                onClick={() => handleOpenEdit(u)}
                className="hover:bg-muted text-muted-foreground hover:text-foreground"
              />
            ) : (
              <span className="w-8 h-8 block" aria-hidden="true" />
            )}
          </div>

          {/* Slot 3: Deactivate / Reactivate */}
          <div className="w-8 h-8 flex items-center justify-center">
            {isAdmin && u.id !== currentUser?.id ? (
              <IconButton
                icon={u.status === 'active' ? 'user-x' : 'user-check'}
                size="sm"
                ariaLabel={`${u.status === 'active' ? 'Deactivate' : 'Reactivate'} ${u.name}`}
                title={u.status === 'active' ? 'Deactivate User' : 'Reactivate User'}
                onClick={() => setConfirmTarget(u)}
                className="hover:bg-muted text-muted-foreground hover:text-foreground"
              />
            ) : (
              <span className="w-8 h-8 block" aria-hidden="true" />
            )}
          </div>

          {/* Slot 4: Delete */}
          <div className="w-8 h-8 flex items-center justify-center">
            {isAdmin && u.role !== ROLES.ADMIN && u.id !== currentUser?.id ? (
              <IconButton
                icon="trash"
                size="sm"
                ariaLabel={`Delete ${u.name}`}
                title="Delete User"
                onClick={() => setDeleteUserTarget(u)}
                className="hover:bg-danger-light text-danger"
              />
            ) : (
              <span className="w-8 h-8 block" aria-hidden="true" />
            )}
          </div>
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-4">
      <PageHeader
        title="Users & Roles"
        subtitle="Team members, roles, and system access"
        actions={
          activeTab !== 'shifts' && (canChangeRoles || canManageUsers) && (
            <div className="flex items-center gap-2">
              {canChangeRoles && (
                <Button
                  variant="outline"
                  size="sm"
                  leadingIcon="shield"
                  onClick={() => navigate('/settings/roles/new')}
                >
                  Create New Role
                </Button>
              )}
              {canManageUsers && (
                <Button
                  variant="primary"
                  size="sm"
                  leadingIcon="plus"
                  onClick={handleOpenAdd}
                >
                  Add New User
                </Button>
              )}
            </div>
          )
        }
      />

      {/* Tabs Switcher: Users Directory and Roles */}
      <Tabs
        tabs={[
          ...(canManageUsers
            ? [{ id: 'directory', label: 'Users Directory', icon: 'users', count: users.length }]
            : []),
          ...(canManageUsers || canChangeRoles
            ? [{ id: 'roles', label: 'Roles', icon: 'shield', count: roles.length }]
            : []),
          ...(canManageShifts ? [{ id: 'shifts', label: 'Shifts', icon: 'clock' }] : []),
        ]}
        activeTab={activeTab}
        onChange={switchTab}
      />

      {activeTab === 'directory' ? (
        <>
          {/* Filter and Search Bar */}
          <div className="py-2">
            <div className="flex flex-col sm:flex-row items-center gap-3">
              <div className="flex-1 w-full">
                <SearchInput
                  value={searchTerm}
                  onChange={(e) => {
                    setSearchTerm(e.target.value);
                    setCurrentPage(1);
                  }}
                  placeholder="Search by staff name, email, phone, or notes..."
                />
              </div>

              <div className="w-full sm:w-64 shrink-0">
                <Select
                  value={roleFilter}
                  onChange={(e) => {
                    setRoleFilter(e.target.value);
                    setCurrentPage(1);
                  }}
                  options={[
                    { value: 'ALL', label: 'All Roles' },
                    ...roleSelectOptions.map((opt) => ({
                      value: opt.value,
                      label: opt.label,
                    })),
                  ]}
                />
              </div>
            </div>
          </div>

          {/* Users Table */}
          <Table
            columns={columns}
            data={paginatedUsers}
            loading={loading}
            emptyTitle={searchTerm || roleFilter !== 'ALL' ? "No users match your criteria" : "No users found"}
            emptyDescription={searchTerm || roleFilter !== 'ALL' ? "Try modifying the search term or clear the role filter." : "Click 'Add New User' to add a personnel or client record."}
            pagination={{
              currentPage,
              totalPages,
              totalItems: filteredUsers.length,
              pageSize,
              onPageChange: setCurrentPage,
              onPageSizeChange: (size) => {
                setPageSize(size);
                setCurrentPage(1);
              },
            }}
          />
        </>
      ) : activeTab === 'roles' ? (
        /* Roles: every role from the server with what it holds and how many people use it */
        <Card>
          {/* phones: the shared compact list (tap a role for its details) */}
          <Table
            className="md:hidden"
            variant="clean"
            keyField="key"
            columns={roleColumns}
            data={rolePager.paginatedItems}
            pagination={false}
            emptyTitle="No roles to show."
            emptyDescription=""
          />
          <div className="hidden overflow-x-auto md:block">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-xs text-text-muted border-b border-border">
                  <th className="py-2 pr-4 font-semibold">Role</th>
                  <th className="py-2 pr-4 font-semibold">Description</th>
                  <th className="py-2 pr-4 font-semibold text-right">Permissions</th>
                  <th className="py-2 pr-4 font-semibold text-right">Users</th>
                  <th className="py-2 font-semibold text-right">Actions</th>
                </tr>
              </thead>
              <tbody>
                {rolePager.paginatedItems.map((role) => (
                  <tr key={role.key} className="border-b border-border last:border-0 align-top">
                    <td className="py-3 pr-4">
                      <div className="font-semibold text-text-main">{role.label}</div>
                      <div className="text-xs text-text-muted font-mono">
                        {role.key} · {role.isSystem ? 'Built-in' : 'Custom'}
                      </div>
                    </td>
                    <td className="py-3 pr-4 text-xs text-text-muted max-w-xs">{role.description}</td>
                    <td className="py-3 pr-4 text-right font-mono">{role.permissions.length}</td>
                    <td className="py-3 pr-4 text-right font-mono">{role.userCount}</td>
                    <td className="py-3 text-right">
                      {roleActions(role)}
                    </td>
                  </tr>
                ))}
                {roles.length === 0 && (
                  <tr>
                    <td colSpan={5} className="py-6 text-center text-xs text-text-muted">
                      No roles to show.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
          {Array.isArray(roles) && roles.length > 0 && (
            <div className="border-t border-border px-4 py-3">
              <Pagination {...rolePager.pagination} />
            </div>
          )}
        </Card>
      ) : activeTab === 'shifts' && canManageShifts ? (
        <ShiftsSettings canEdit={canManageShifts} />
      ) : null}

      {/* View User Modal */}
      <Drawer
        isOpen={Boolean(viewingUser)}
        onClose={() => setViewingUser(null)}
        title="Personnel & Client Profile"
        subtitle={`User ID: ${viewingUser?.id || ''}`}
        size="half"
        footer={
          <Button variant="outline" size="sm" onClick={() => setViewingUser(null)}>
            Close
          </Button>
        }
      >
        {viewingUser && (
          <div className="space-y-4">
            <div className="flex items-center gap-4 p-3 bg-muted/60 rounded-xl border border-border">
              <Avatar name={viewingUser.name} size="lg" />
              <div>
                <h3 className="text-base font-bold text-foreground">{viewingUser.name}</h3>
                <p className="text-xs text-muted-foreground mt-0.5">{viewingUser.title || 'Team Member'}</p>
                <div className="mt-1 flex items-center gap-2">
                  <span className="inline-flex items-center px-2 py-0.5 rounded text-xs font-semibold bg-primary/10 text-primary">
                    {ROLE_LABELS[viewingUser.role] || viewingUser.role}
                  </span>
                  <StatusBadge status={viewingUser.status} size="sm" />
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div className="p-3 bg-surface rounded-lg border border-border">
                <span className="text-text-muted block font-medium">Email Address</span>
                <span className="font-mono text-text-main font-semibold mt-0.5 block">{viewingUser.email}</span>
              </div>
              <div className="p-3 bg-surface rounded-lg border border-border">
                <span className="text-text-muted block font-medium">Username</span>
                <span className="font-mono text-text-main font-semibold mt-0.5 block">{viewingUser.username || '—'}</span>
              </div>
              <div className="p-3 bg-surface rounded-lg border border-border">
                <span className="text-text-muted block font-medium">Phone Number</span>
                <span className="text-text-main font-semibold mt-0.5 block">{viewingUser.phone}</span>
              </div>
              <div className="p-3 bg-surface rounded-lg border border-border">
                <span className="text-text-muted block font-medium">Onboarding Date</span>
                <span className="text-text-main font-semibold mt-0.5 block">{formatDate(viewingUser.joinedOn || viewingUser.createdAt)}</span>
              </div>
              <div className="p-3 bg-surface rounded-lg border border-border">
                <span className="text-text-muted block font-medium">Security Access</span>
                <span className="text-emerald-700 font-semibold mt-0.5 block">Configured & Protected</span>
              </div>
            </div>

            {viewingUser.notes && (
              <div className="p-3 bg-surface rounded-lg border border-border text-xs">
                <span className="text-text-muted block font-medium mb-1">Internal Notes & Scope</span>
                <p className="text-text-main leading-relaxed">{viewingUser.notes}</p>
              </div>
            )}
          </div>
        )}
      </Drawer>

      {/* Delete User Confirmation Dialog */}
      <ConfirmDialog
        isOpen={Boolean(deleteUserTarget)}
        onConfirm={handleConfirmDeleteUser}
        onCancel={() => setDeleteUserTarget(null)}
        title={`Delete User: ${deleteUserTarget?.name}`}
        message={`Are you sure you want to permanently delete user account "${deleteUserTarget?.name}" (${deleteUserTarget?.email})? This action cannot be undone.`}
        confirmText="Delete User"
        confirmVariant="danger"
        loading={deleteUserLoading}
      />

      {/* Add / edit user: a half-width panel from the right */}
      <Drawer
        isOpen={isModalOpen}
        onClose={() => setIsModalOpen(false)}
        title={editingUser ? `Edit User: ${editingUser.name}` : 'Add New User'}
        subtitle="Profile, role and sign-in details"
        size="half"
        footer={
          <>
            <Button variant="outline" size="sm" onClick={() => setIsModalOpen(false)}>
              Cancel
            </Button>
            <Button variant="primary" size="sm" onClick={handleUserSubmit}>
              {editingUser ? 'Save Changes' : 'Create User'}
            </Button>
          </>
        }
      >
        <form onSubmit={handleUserSubmit} className="grid grid-cols-1 items-start gap-x-4 gap-y-4 sm:grid-cols-2">
          <FormDraft
            formKey={draftKey} className="sm:col-span-2"
            data={formData}
            onRestore={(saved) => setFormData((prev) => ({ ...prev, ...saved }))}
          />
          <h4 className="text-sm font-semibold text-foreground sm:col-span-2">Personal details</h4>
          <div className="grid grid-cols-1 gap-4 sm:col-span-2 sm:grid-cols-3">
            {[
              ['firstName', 'First Name', true],
              ['middleName', 'Middle Name', false],
              ['lastName', 'Last Name', true],
            ].map(([field, label, required]) => (
              <Input
                key={field}
                label={label}
                required={required}
                leadingIcon="user"
                maxLength={150}
                value={formData[field]}
                onChange={(e) => {
                  setFormData({ ...formData, [field]: e.target.value });
                  if (formErrors[field]) setFormErrors((prev) => ({ ...prev, [field]: undefined }));
                }}
                error={formErrors[field]}
              />
            ))}
          </div>

          <Input
            label="Phone Number"
            required
            leadingIcon="phone"
            type="tel"
            maxLength={10}
            value={formData.phone}
            onChange={(e) => {
              const clean = sanitizePhone(e.target.value);
              setFormData({ ...formData, phone: clean });
              if (formErrors.phone) {
                setFormErrors((prev) => ({
                  ...prev,
                  phone: validatePhone(clean, { required: true, fieldLabel: 'Phone number' }),
                }));
              }
            }}
            error={formErrors.phone}
          />

          <Input
            label="Birthdate"
            required
            leadingIcon="cake"
            type="date"
            value={formData.birthday}
            onChange={(e) => {
              setFormData({ ...formData, birthday: e.target.value });
              if (formErrors.birthday) setFormErrors((prev) => ({ ...prev, birthday: undefined }));
            }}
            placeholder=" "
            error={formErrors.birthday}
          />

          <h4 className="mt-2 border-t border-border pt-5 text-sm font-semibold text-foreground sm:col-span-2">Sign-in</h4>
          <Input
            label="Email Address"
            required
            leadingIcon="mail"
            type="email"
            value={formData.email}
            onChange={(e) => {
              const val = e.target.value;
              setFormData({ ...formData, email: val, username: formData.usernameTyped ? formData.username : usernameFromEmail(val) });
              if (!formData.usernameTyped) setFormErrors((prev) => ({ ...prev, username: undefined }));
              if (formErrors.email) {
                setFormErrors((prev) => ({
                  ...prev,
                  email: validateEmail(val, { required: true, fieldLabel: 'Email address' }),
                }));
              }
            }}
            error={formErrors.email}
          />

          <Input
            label="Username"
            required
            leadingIcon="user"
            autoComplete="off"
            autoCapitalize="none"
            spellCheck={false}
            maxLength={150}
            value={formData.username}
            onChange={(e) => {
              const username = e.target.value.trim();
              setFormData({ ...formData, username, usernameTyped: Boolean(editingUser || username) });
              if (formErrors.username) setFormErrors((prev) => ({ ...prev, username: undefined }));
            }}
            helperText={editingUser ? undefined : 'Filled from the email; you can change it.'}
            error={formErrors.username}
          />

          <div className="sm:col-span-2">
          {editingUser ? (
            <div className="flex items-center justify-between gap-3 rounded-lg border border-border bg-muted/30 px-3 py-2.5">
              <div className="min-w-0">
                <p className="text-sm font-medium text-foreground">Password</p>
                <p className="text-xs text-muted-foreground">Forgot it? Set a new one for {editingUser.name}.</p>
              </div>
              <Button type="button" variant="outline" size="sm" leadingIcon="lock" onClick={() => setResetTarget(editingUser)}>
                Reset password
              </Button>
            </div>
          ) : (
            <Input
              label="Password"
              required
              leadingIcon="lock"
              type="password"
              autoComplete="new-password"
              value={formData.password}
              onChange={(e) => setFormData({ ...formData, password: e.target.value })}
              placeholder="Enter password (min 8 characters)"
              helperText="At least 8 characters; not too common and not only numbers"
              error={formErrors.password}
            />
          )}
          </div>

          <h4 className="mt-2 border-t border-border pt-5 text-sm font-semibold text-foreground sm:col-span-2">Work</h4>
          <Select
            label="Assigned System Role"
            leadingIcon="shield"
            value={formData.role}
            onChange={(e) => setFormData((prev) => ({ ...prev, role: e.target.value }))}
            options={roleSelectOptions}
            error={formErrors.role}
          />

          {formData.role !== ROLES.CLIENT && shifts.length > 0 && (
            <Select
              label="Shift"
              required
              leadingIcon="clock"
              value={formData.shiftId}
              onChange={(e) => setFormData((prev) => ({ ...prev, shiftId: e.target.value }))}
              options={[
                { value: '', label: 'Select a shift' },
                ...shifts
                  // a retired shift is listed only for the person who is still on it
                  .filter((s) => s.isActive || String(s.id) === String(formData.shiftId))
                  .map((s) => ({
                    value: String(s.id),
                    label: `${s.name} (${formatTo12HourTime(s.startTime)} – ${formatTo12HourTime(s.endTime)})${s.isActive ? '' : ' - inactive'}`,
                  })),
              ]}
              error={formErrors.shiftId}
            />
          )}

          <Input
            label="Job Title"
            leadingIcon="briefcase"
            value={formData.title}
            onChange={(e) => setFormData({ ...formData, title: e.target.value })}
          />

          <Input
            label="Joining date"
            leadingIcon="calendar"
            type="date"
            value={formData.joinedOn}
            onChange={(e) => setFormData({ ...formData, joinedOn: e.target.value })}
            placeholder=" "
            helperText="Salary is paid from this day."
          />

          {salaryShown && (
            <SalaryFields
              value={salary}
              onChange={(next) => {
                setSalary(next);
                if (formErrors.salary) setFormErrors((prev) => ({ ...prev, salary: undefined }));
              }}
              templates={salaryTemplates}
              roleKey={formData.role === 'admin' ? 'owner' : formData.role}
              roleLabel={roleSelectOptions.find((o) => o.value === formData.role)?.label}
              error={formErrors.salary}
            />
          )}

          <div className="sm:col-span-2">
          <Input
            label="Internal Notes"
            leadingIcon="file-text"
            value={formData.notes}
            onChange={(e) => setFormData({ ...formData, notes: e.target.value })}
          />
          </div>
        </form>
      </Drawer>

      {/* Reset a staff member's password (the admin confirms with their own password) */}
      <ResetPasswordModal isOpen={Boolean(resetTarget)} onClose={() => setResetTarget(null)} user={resetTarget} />

      {/* Deactivate/Reactivate Confirmation Dialog */}
      {/* Delete Role Confirmation Dialog */}
      <ConfirmDialog
        isOpen={Boolean(deleteRoleTarget)}
        onConfirm={handleConfirmDeleteRole}
        onCancel={() => setDeleteRoleTarget(null)}
        title={`Delete Role: ${deleteRoleTarget?.label}`}
        message={`Delete the custom role "${deleteRoleTarget?.label}"? Roles that are still assigned to users cannot be deleted.`}
        confirmText="Delete Role"
        confirmVariant="danger"
        loading={deleteRoleLoading}
      />

      <ConfirmDialog
        isOpen={Boolean(confirmTarget)}
        onCancel={() => setConfirmTarget(null)}
        onConfirm={handleToggleStatus}
        title={confirmTarget?.status === 'active' ? 'Deactivate User Account' : 'Reactivate User Account'}
        message={
          confirmTarget?.status === 'active'
            ? `Are you sure you want to deactivate ${confirmTarget?.name}? They will not be able to log into the mobile PWA or web portal.`
            : `Are you sure you want to reactivate ${confirmTarget?.name}? Their access will be restored immediately.`
        }
        confirmText={confirmTarget?.status === 'active' ? 'Deactivate' : 'Reactivate'}
        confirmVariant={confirmTarget?.status === 'active' ? 'danger' : 'primary'}
        loading={confirmLoading}
      />
    </div>
  );
}

export default UsersPage;
