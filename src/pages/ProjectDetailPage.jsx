import { cn } from '../lib/utils';
import { TrashIcon, EyeIcon, RefreshIcon, PaperclipIcon } from '../components/ui/icons';
import React, { useState, useEffect } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { projectService } from '../services/projectService';
import { userService } from '../services/userService';
import { agencyService } from '../services/agencyService';
import { taskService } from '../services/taskService';
import { isDebug } from '../config/env';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { usePermission, useCanSeeStages } from '../hooks/usePermission';
import { ROLES, ROLE_LABELS } from '../config/roles';
import { formatCurrency, formatDate } from '../utils/formatters';
import { calculateProgress, isStageLate, TODAY_STR } from '../utils/progress';
import { stageTotal } from '../utils/stagePayments';

import PageHeader from '../components/ui/PageHeader';
import Card from '../components/ui/Card';
import Table from '../components/ui/Table';
import Tabs from '../components/ui/Tabs';
import Button from '../components/ui/Button';
import IconButton from '../components/ui/IconButton';
import StatusBadge from '../components/ui/StatusBadge';
import ProgressBar from '../components/ui/ProgressBar';
import DetailList from '../components/ui/DetailList';
import { Avatar } from '../components/ui/avatar';
import { Badge } from '../components/ui/badge';
import { Kanban } from '../components/ui/kanban';
import Modal from '../components/ui/Modal';
import Input from '../components/ui/Input';
import Select from '../components/ui/Select';
import EmptyState from '../components/ui/EmptyState';
import Icon from '../components/ui/Icon';
import TaskAllocationModal from '../components/common/TaskAllocationModal';
import StageTimeline from '../components/domain/StageTimeline';
import StageStatusControl from '../components/domain/StageStatusControl';
import AssigneePicker from '../components/domain/AssigneePicker';
import AgencySelect from '../components/domain/AgencySelect';
import PermissionGate from '../components/ui/PermissionGate';
import ConfirmDialog from '../components/ui/ConfirmDialog';
import ShareProjectLinkModal from '../components/domain/ShareProjectLinkModal';
import MoneyInput from '../components/ui/MoneyInput';
import ProjectContactsFields, { cleanContacts, validateContacts, hasContactErrors } from '../components/domain/ProjectContactsFields';
import SelectField from '../components/ui/SelectField';
import StageAgencyDetails from '../components/domain/StageAgencyDetails';
import StageDocuments from '../components/domain/StageDocuments';
import StageOrderModal from '../components/domain/StageOrderModal';
import StageRepeatModals from '../components/domain/StageRepeatModals';
import ProjectExpenseBillTab from '../components/domain/ProjectExpenseBillTab';
import ProjectPaymentsTab from '../components/domain/ProjectPaymentsTab';
import ProjectDsrTab from '../components/domain/ProjectDsrTab';
import ProjectOtherExpensesTab from '../components/domain/ProjectOtherExpensesTab';
import FormDraft, { clearDraft, useDraftOpener } from '../components/domain/FormDraft';


const DETAIL_TASK_KANBAN_COLUMNS = [
  { id: 'todo', title: 'To Do', tone: 'default' },
  { id: 'in progress', title: 'In Progress', tone: 'info' },
  { id: 'done', title: 'Completed', tone: 'success' },
];
export function ProjectDetailPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { currentUser, role } = useAuth();
  const toast = useToast();

  // Permissions
  const canAssignPeople = usePermission('projects.assignPeople');
  const canEditDates = usePermission('stages.editDates');
  const canUpdateStatus = usePermission('stages.updateStatus');
  const canEditProjectStages = usePermission('stages.editProjectStages');
  const showStages = useCanSeeStages(); // an employee does not see the stages; the manager runs them
  const canManageTasks = usePermission('tasks.create');
  const canSeeMoney = usePermission('payments.labour.manage');
  const canClientPayments = usePermission('payments.client.manage');
  // the client's phone, other contacts and the contract value are for the owner, managers and the client themselves
  const canSeeClientDetails = usePermission('clients.view') || usePermission('projects.viewOwn');
  const canShareWithClient = usePermission('dsr.manageClientLink');
  const [isShareOpen, setIsShareOpen] = useState(false);
  const canCreateProject = usePermission('projects.create');
  const canManageProject =
    role === ROLES.MANAGER || role === ROLES.ADMIN || role === ROLES.OWNER ||
    role === 'manager' || role === 'admin' || role === 'owner' || canCreateProject;

  const [project, setProject] = useState(null);
  const [projectTasks, setProjectTasks] = useState([]);
  const [isTaskModalOpen, setIsTaskModalOpen] = useState(false);
  const [users, setUsers] = useState([]);
  const [agencies, setAgencies] = useState([]);
  const [loading, setLoading] = useState(true);
  const [stagePendingDelete, setStagePendingDelete] = useState(null);
  const [activeTab, setActiveTab] = useState('overview');
  const [isEditingProject, setIsEditingProject] = useState(false);
  const [isDeletingProject, setIsDeletingProject] = useState(false);
  const [projectForm, setProjectForm] = useState({ name: '', siteAddress: '', startDate: '', endDate: '', totalCost: '', status: 'in progress', contacts: [] });
  const [contactErrors, setContactErrors] = useState([]);

  // Stage Edit Modal State
  const [editingStage, setEditingStage] = useState(null);
  const [stageFormData, setStageFormData] = useState({
    name: '',
    startDate: '',
    endDate: '',
    agencyId: '',
    agencyAmount: '',
    status: 'not started',
  });

  // Stage details, repeat and extra payment
  const [viewingStageId, setViewingStageId] = useState(null);
  const [repeatingStage, setRepeatingStage] = useState(null);
  const [payingStage, setPayingStage] = useState(null);

  // Assign Team Modal State
  const [isTeamModalOpen, setIsTeamModalOpen] = useState(false);
  const [teamForm, setTeamForm] = useState({
    supervisors: [],
    employees: [],
  });

  // Add Custom Stage Modal State
  const [isAddStageOpen, setIsAddStageOpen] = useState(false);
  // drawings / photos / PDFs chosen for the new stage; uploaded once the stage exists
  const [newStageFiles, setNewStageFiles] = useState([]);
  const [isReorderOpen, setIsReorderOpen] = useState(false);
  const [newStageForm, setNewStageForm] = useState({
    name: '',
    startDate: '2026-10-20',
    endDate: '2026-10-30',
    agencyId: '',
    agencyAmount: '',
  });

  // BefUI Kanban Board Data for Project Trade Tasks (Hook called unconditionally)
  const taskKanbanBoard = React.useMemo(() => {
    const board = {
      todo: [],
      'in progress': [],
      done: [],
    };
    (projectTasks || []).forEach((t) => {
      const s = (t.status || 'todo').toLowerCase();
      if (s === 'todo' || s === 'pending' || s === 'to do') {
        board.todo.push(t);
      } else if (s === 'done' || s === 'completed') {
        board.done.push(t);
      } else {
        board['in progress'].push(t);
      }
    });
    return board;
  }, [projectTasks]);

  const [tasksLoading, setTasksLoading] = useState(false);
  const [tasksLoaded, setTasksLoaded] = useState(false);

  const fetchData = async () => {
    setLoading(true);
    try {
      const [proj, allUsers, allAgencies] = await Promise.all([
        projectService.getProjectById(id, currentUser),
        // extras for staff who manage the project; a supervisor may not read these lists, which must not stop the page
        Promise.resolve(userService.getAllUsers()).catch(() => []),
        Promise.resolve(agencyService.getAllAgencies()).catch(() => []),
      ]);

      if (!proj) {
        toast.error('Project not found or access restricted');
        navigate('/projects');
        return;
      }

      setProject(proj);
      setUsers(Array.isArray(allUsers) ? allUsers : []);
      setAgencies(Array.isArray(allAgencies) ? allAgencies : []);
      setTeamForm({
        supervisors: proj.supervisors || [],
        employees: proj.employees || [],
      });
    } catch (err) {
      toast.error('Failed to load project details');
    } finally {
      setLoading(false);
    }
  };

  const fetchProjectTasks = async () => {
    if (!project) return;
    setTasksLoading(true);
    try {
      const allTasks = await taskService.getAllTasks().catch(() => []);
      const matched = (allTasks || []).filter(
        (t) => String(t.projectId) === String(id) || t.projectName === project.name
      );
      // the sample tasks are only for the standalone mock mode: with a backend, no tasks means none yet
      if (matched.length > 0 || !isDebug()) {
        setProjectTasks(matched);
      } else {
        const stagesList = project.stages || [];
        setProjectTasks([
          {
            id: `tsk-${id}-01`,
            projectId: id,
            projectName: project.name,
            stageName: stagesList[0]?.name || 'Site Prep',
            title: `${stagesList[0]?.name || 'Site Prep'} inspection & layout verification`,
            assignedToName: project.supervisors?.[0]?.name || users[0]?.name || 'Supervisor',
            status: 'done',
            priority: 'high',
            dueDate: '2026-10-18',
          },
          {
            id: `tsk-${id}-02`,
            projectId: id,
            projectName: project.name,
            stageName: stagesList[1]?.name || 'False Ceiling',
            title: `${stagesList[1]?.name || 'False Ceiling'} materials dispatch and frame alignment`,
            assignedToName: project.employees?.[0]?.name || users[1]?.name || 'Employee',
            status: 'in progress',
            priority: 'high',
            dueDate: '2026-10-25',
          },
          {
            id: `tsk-${id}-03`,
            projectId: id,
            projectName: project.name,
            stageName: stagesList[2]?.name || 'Electrical & Wiring',
            title: `${stagesList[2]?.name || 'Electrical'} conduit checking and circuit load testing`,
            assignedToName: project.employees?.[1]?.name || users[2]?.name || 'Electrician',
            status: 'todo',
            priority: 'medium',
            dueDate: '2026-10-28',
          },
        ]);
      }
      setTasksLoaded(true);
    } catch (err) {
      console.warn('Failed to load project tasks:', err);
    } finally {
      setTasksLoading(false);
    }
  };

  // Secondary sub-tab data: load project tasks ONLY when the 'tasks' tab is opened
  useEffect(() => {
    if (activeTab === 'tasks' && !tasksLoaded && project) {
      fetchProjectTasks();
    }
  }, [activeTab, tasksLoaded, project]);

  useEffect(() => {
    fetchData();
  }, [id, currentUser]);

  useDraftOpener(`edit-project-details-${id}`, 'Edit project', openEditProject);
  useDraftOpener(`project-team-${id}`, 'Assign team', () => setIsTeamModalOpen(true));
  useDraftOpener(`new-stage-${id}`, 'Add stage', () => setIsAddStageOpen(true));

  if (loading || !project) {
    return (
      <div className="p-12 text-center text-xs text-text-muted">
        Loading project information...
      </div>
    );
  }

  const stages = project.stages || [];
  const progress = calculateProgress(stages);

  // Tabs config
  const projectTabs = [
    { id: 'overview', label: 'Overview' },
    ...(showStages ? [{ id: 'timeline', label: 'Stages & Timeline', count: stages.length }] : []),
    { id: 'dsr', label: 'Daily Reports' },
    // money in (from the client) and money out (the expense bill) are kept apart, so nothing shows twice
    ...(canClientPayments ? [{ id: 'payments', label: 'Payments' }] : []),
    ...(canSeeMoney ? [{ id: 'expense-bill', label: 'Client Expense Bill' }, { id: 'other-expenses', label: 'Other Expenses' }] : []),
  ];

  // Resolve team objects
  const assignedSupervisors = users.filter((u) =>
    (project.supervisors || []).includes(u.id)
  );
  const assignedEmployees = users.filter((u) =>
    (project.employees || []).includes(u.id)
  );



  const handleTaskBoardChange = async (nextBoard) => {
    if (!canManageTasks) {
      toast.error('Only authorized personnel (Admin, Manager, Supervisor) can update task progress');
      return;
    }
    for (const [targetColId, list] of Object.entries(nextBoard)) {
      for (const task of list) {
        const raw = (task.status || 'todo').toLowerCase();
        let prevCol = 'in progress';
        if (raw === 'todo' || raw === 'pending' || raw === 'to do') prevCol = 'todo';
        else if (raw === 'done' || raw === 'completed') prevCol = 'done';

        if (prevCol !== targetColId) {
          await handleTaskStatusChange(task.id, targetColId);
          return;
        }
      }
    }
  };
  // Handle task status progression for Kanban board
  const handleTaskStatusChange = async (taskId, newStatus) => {
    if (!canManageTasks) {
      toast.error('Only authorized personnel (Admin, Manager, Supervisor) can update task progress');
      return;
    }
    try {
      await taskService.updateTaskStatus(taskId, newStatus);
      setProjectTasks((prev) =>
        prev.map((t) => (t.id === taskId ? { ...t, status: newStatus } : t))
      );
      toast.success(`Task progress updated to "${newStatus}"`);
    } catch (err) {
      toast.error('Failed to update task status');
    }
  };

  // Handle stage status click for Supervisor / Employee
  const handleQuickStatusChange = async (stage, newStatus) => {
    // Optimistically update local project state immediately so the color reflects instantly!
    setProject((prev) => {
      if (!prev) return prev;
      const nextStages = (prev.stages || []).map((s) =>
        String(s.id) === String(stage.id) ? { ...s, status: newStatus } : s
      );
      return { ...prev, stages: nextStages };
    });

    try {
      const updated = await projectService.updateStageStatus(
        project.id,
        stage.id,
        newStatus
      );
      if (updated) {
        setProject({ ...updated });
      }
      toast.success(`${stage.name} status updated to "${newStatus === 'done' ? 'Complete' : newStatus === 'late' ? 'Late / Due' : newStatus === 'in progress' ? 'In Progress' : 'Not Started'}"`);
    } catch (err) {
      toast.error('Failed to update stage status');
    }
  };

  // Open Stage Modal
  const handleOpenEditStage = (stage) => {
    setEditingStage(stage);
    setStageFormData({
      name: stage.name,
      startDate: stage.startDate,
      endDate: stage.endDate,
      agencyId: stage.agencyId || 'internal',
      agencyAmount: stage.agencyAmount ?? '',
      status: stage.status || 'not started',
    });
  };

  // Save Stage Modal
  const handleSaveStage = async (e) => {
    e.preventDefault();
    if (!editingStage) return;

    try {
      const selectedAgency = agencies.find((a) => a.id === stageFormData.agencyId);
      const agencyName =
        stageFormData.agencyId === 'internal'
          ? 'Internal Site Crew'
          : selectedAgency?.name || 'Unallocated Agency';

      const { agencyAmount, ...fields } = stageFormData;
      const updated = await projectService.updateStageDetails(
        project.id,
        editingStage.id,
        {
          ...fields,
          ...(canSeeMoney ? { agencyAmount } : {}),
          agencyName,
          agencyId: stageFormData.agencyId === 'internal' ? null : stageFormData.agencyId,
        }
      );
      setProject({ ...updated });
      clearDraft(`edit-stage-${editingStage.id}`);
      setEditingStage(null);
      toast.success(`Stage ${stageFormData.name} updated successfully`);
    } catch (err) {
      toast.error(err.message || 'Failed to update stage');
    }
  };

  // Repeat a stage, add money to it or take an extra amount back
  const changeStage = async (stage, change, message) => {
    try {
      const updated = await projectService.updateStageDetails(project.id, stage.id, change);
      setProject({ ...updated });
      toast.success(message);
      return true;
    } catch (err) {
      toast.error(err.message || 'Failed to update stage');
      return false;
    }
  };

  // Save Team Assignees
  const handleSaveTeam = async (e) => {
    e.preventDefault();
    try {
      const updated = await projectService.updateProject(project.id, {
        supervisors: teamForm.supervisors,
        employees: teamForm.employees,
      });
      setProject({ ...updated });
      setIsTeamModalOpen(false);
      clearDraft(`project-team-${id}`);
      toast.success('Project team assignments updated');
    } catch (err) {
      toast.error('Failed to update project team');
    }
  };

  // Edit project details from the detail page
  function openEditProject() {
    if (!project) return;
    setProjectForm({
      name: project.name || '',
      siteAddress: project.siteAddress || '',
      startDate: project.startDate || '',
      endDate: project.endDate || project.dueDate || project.targetDate || '',
      totalCost: project.totalCost !== undefined && project.totalCost !== null ? String(project.totalCost) : '',
      status: ['planning', 'in progress', 'completed', 'on_hold'].includes(String(project.status || '').toLowerCase())
        ? String(project.status).toLowerCase()
        : 'in progress',
      contacts: project.contacts || [],
    });
    setContactErrors([]);
    setIsEditingProject(true);
  }

  const handleSaveProject = async (e) => {
    e.preventDefault();
    if (!project) return;
    const rowErrors = validateContacts(projectForm.contacts);
    setContactErrors(rowErrors);
    if (hasContactErrors(rowErrors)) return;
    try {
      const updated = await projectService.updateProject(project.id, {
        name: projectForm.name.trim(),
        contacts: cleanContacts(projectForm.contacts),
        siteAddress: projectForm.siteAddress.trim(),
        startDate: projectForm.startDate,
        endDate: projectForm.endDate,
        dueDate: projectForm.endDate,
        targetDate: projectForm.endDate,
        totalCost: Number(String(projectForm.totalCost).replace(/,/g, '')) || 0,
        status: projectForm.status,
      });
      setProject({ ...project, ...updated });
      setIsEditingProject(false);
      clearDraft(`edit-project-details-${id}`);
      toast.success('Project details updated');
    } catch (err) {
      toast.error('Failed to update project details');
    }
  };

  const handleDeleteProject = async () => {
    if (!project) return;
    try {
      await projectService.deleteProject(project.id);
      toast.success('Project deleted');
      navigate('/projects');
    } catch (err) {
      toast.error('Failed to delete project');
    }
  };

  // Add Stage for this project only
  const handleAddProjectStage = async (e) => {
    e.preventDefault();
    if (!newStageForm.name.trim()) return;

    const selectedAgency = agencies.find((a) => a.id === newStageForm.agencyId);
    const agencyName =
      newStageForm.agencyId === 'internal'
        ? 'Internal Site Crew'
        : selectedAgency?.name || 'Unallocated';

    const newStage = {
      id: `stg_${Date.now()}`,
      order: stages.length + 1,
      name: newStageForm.name.trim(),
      startDate: newStageForm.startDate,
      endDate: newStageForm.endDate,
      status: 'not started',
      agencyId: newStageForm.agencyId === 'internal' ? null : newStageForm.agencyId,
      agencyName,
      agencyAmount: canSeeMoney ? newStageForm.agencyAmount : '',
    };

    const newStagesList = [...stages, newStage];
    let saved = await projectService.updateProjectStages(project.id, newStagesList);
    setProject((prev) => ({ ...prev, stages: saved?.stages || newStagesList }));
    setIsAddStageOpen(false);
    clearDraft(`new-stage-${id}`);
    toast.success(`Added stage "${newStage.name}" to project!`);
    if (newStageFiles.length) {
      // the new stage is the one whose id was not on the project before
      const before = new Set(stages.map((s) => String(s.id)));
      const created = (saved?.stages || []).find((s) => !before.has(String(s.id)));
      const files = newStageFiles;
      setNewStageFiles([]);
      if (created) {
        try {
          saved = await projectService.addStageDocuments(project.id, created.id, files);
          if (saved?.stages) setProject((prev) => ({ ...prev, stages: saved.stages }));
        } catch (err) {
          toast.error(err?.message || 'The stage was added, but its documents did not upload. Open the stage to add them.');
        }
      }
    }
  };

  // Stage documents (drawings, photos, PDFs that explain the work)
  const handleUploadStageDocuments = async (stage, files) => {
    try {
      const saved = await projectService.addStageDocuments(project.id, stage.id, files);
      if (saved?.stages) setProject((prev) => ({ ...prev, stages: saved.stages }));
      toast.success(files.length === 1 ? 'Document added' : `${files.length} documents added`);
    } catch (err) {
      toast.error(err?.errors?.files?.[0] || err?.message || 'The documents could not be uploaded.');
    }
  };

  const handleRemoveStageDocument = async (stage, document) => {
    try {
      const saved = await projectService.deleteStageDocument(project.id, stage.id, document.id);
      if (saved?.stages) setProject((prev) => ({ ...prev, stages: saved.stages }));
      toast.success('Document removed');
    } catch (err) {
      toast.error(err?.message || 'The document could not be removed.');
    }
  };

  // the documents block of one stage; only people who set up stages add or remove files
  const stageDocumentsFor = (stage) => (
    <StageDocuments
      documents={stage.documents || []}
      onUpload={canEditDates || canEditProjectStages ? (files) => handleUploadStageDocuments(stage, files) : undefined}
      onRemove={canEditDates || canEditProjectStages ? (doc) => handleRemoveStageDocument(stage, doc) : undefined}
    />
  );

  // Delete Stage for this project only
  const handleDeleteStage = async () => {
    if (!stagePendingDelete) return;
    const { id: stageId, name: stageName } = stagePendingDelete;
    setStagePendingDelete(null);
    const filtered = stages.filter((s) => s.id !== stageId);
    const saved = await projectService.updateProjectStages(project.id, filtered);
    setProject((prev) => ({ ...prev, stages: saved?.stages || filtered }));
    toast.success(`Removed stage "${stageName}"`);
  };

  // Reorder stages by dragging (StageOrderModal): each stage is numbered by its new position
  const handleSaveStageOrder = async (ordered) => {
    try {
      const saved = await projectService.updateProjectStages(project.id, ordered);
      setProject((prev) => ({ ...prev, stages: saved?.stages || ordered }));
      toast.success('Stage order saved');
    } catch (err) {
      toast.error(err?.message || 'The new order could not be saved.');
      throw err;
    }
  };

  const overviewItems = [
    { label: 'Client Name', value: project.clientName, icon: 'user' },
    ...(canSeeClientDetails
      ? [
          { label: 'Client Phone', value: project.clientContact || 'None on record', icon: 'phone' },
          { label: 'Site Address', value: project.siteAddress, icon: 'mapPin' },
        ]
      : []),
    { label: 'Commencement Date', value: formatDate(project.startDate), icon: 'calendar' },
    { label: 'Target Handover', value: formatDate(project.targetDate), icon: 'clock' },
    ...(canSeeClientDetails
      ? [{ label: 'Estimated Cost (INR)', value: formatCurrency(project.totalCost), icon: 'payments' }]
      : []),
    {
      label: 'Execution Status',
      value: <StatusBadge status={project.status || 'in progress'} size="sm" />,
      icon: 'check-circle',
    },
  ];

  // one stage, cell by cell: the laptop table and the phone list both draw from this
  const stageView = (stage, idx) => {
    const rawStatus = (stage.status || 'not started').toLowerCase().trim();
    const isDone = rawStatus === 'done' || rawStatus === 'completed' || rawStatus === 'complete';
    const isExplicitLate = rawStatus === 'late' || rawStatus === 'due' || rawStatus === 'overdue' || rawStatus === 'late / due';
    const isOverdue = !isDone && isStageLate(stage, TODAY_STR);
    const isLate = isExplicitLate || isOverdue;
    const isInProgress = (rawStatus === 'in progress' || rawStatus === 'in-progress') && !isExplicitLate;

    const normalizedStatus = isDone
      ? 'done'
      : isExplicitLate
      ? 'late'
      : isInProgress
      ? 'in progress'
      : isOverdue
      ? 'late'
      : 'not started';
    return {
      num: (
        <>
          <span className="font-mono text-[11px] font-bold text-muted-foreground bg-muted px-2 py-0.5 rounded border border-border">
            #{stage.order || idx + 1}
          </span>
        </>
      ),
      name: (
        <>
          <div className="flex items-center gap-2">
            <span className="font-bold text-foreground text-xs">{stage.name}</span>
            {stage.documents?.length > 0 && (
              <button
                type="button"
                onClick={() => setViewingStageId(stage.id)}
                data-tooltip={`${stage.documents.length} ${stage.documents.length === 1 ? 'document' : 'documents'}`}
                aria-label={`Documents of ${stage.name}`}
                className="inline-flex shrink-0 items-center gap-0.5 rounded px-1 py-0.5 text-[11px] font-semibold text-primary hover:bg-muted cursor-pointer"
              >
                <PaperclipIcon className="size-3.5" />
                {stage.documents.length}
              </button>
            )}
            {stage.repeats?.length > 0 && (
              <Badge variant="warning" size="sm">Repeated ×{stage.repeats.length}</Badge>
            )}
            {isLate && (
              <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-destructive/10 text-destructive border border-destructive/20 shrink-0">
                Late
              </span>
            )}
          </div>
        </>
      ),
      agency: (
        <>
          <span className={cn('text-xs font-medium', isDone ? 'text-foreground' : 'text-muted-foreground')}>
            {stage.agencyName || 'Unallocated'}
          </span>
          {isDone && stage.agencyId && (
            <p className="text-[11px] text-success">Completed this stage</p>
          )}
        </>
      ),
      money: (
        <>
          {stageTotal(stage) !== null && (
            <p className="font-mono text-xs font-bold text-foreground">{formatCurrency(stageTotal(stage))}</p>
          )}
          {stage.paidAmount > 0 && (
            <p className="text-[11px] text-success">Paid {formatCurrency(stage.paidAmount)}</p>
          )}
          {stage.extraAmounts?.length > 0 && (
            <p className="text-[11px] text-muted-foreground">
              incl. {formatCurrency(stage.extraAmounts.reduce((sum, x) => sum + Number(x.amount), 0))} extra
            </p>
          )}
          {isDone || stage.repeats?.length > 0 ? (
            <button
              type="button"
              onClick={() => setPayingStage(stage)}
              className="cursor-pointer text-[11px] font-semibold text-primary hover:underline"
            >
              + Add amount
            </button>
          ) : (
            stageTotal(stage) === null && <span className="text-muted-foreground">-</span>
          )}
        </>
      ),
      start: (
        <>
          {formatDate(stage.startDate)}
        </>
      ),
      end: (
        <>
          <span className={isLate ? 'text-destructive font-bold' : 'text-foreground'}>
            {formatDate(stage.endDate)}
          </span>
        </>
      ),
      status: (
        <>
          {canUpdateStatus ? (
            <SelectField
              value={normalizedStatus}
              onChange={(e) => handleQuickStatusChange(stage, e.target.value)}
              className={cn(
                'text-xs font-semibold rounded-lg px-2.5 py-1.5 border transition-all cursor-pointer outline-none focus:ring-2 focus:ring-primary/20 shadow-2xs',
                normalizedStatus === 'done'
                  ? 'bg-success/15 text-success border-success/40 font-bold'
                  : normalizedStatus === 'late'
                  ? 'bg-destructive/15 text-destructive border-destructive/40 font-bold'
                  : normalizedStatus === 'in progress'
                  ? 'bg-primary text-primary-foreground border-primary font-bold shadow-xs'
                  : 'bg-muted/70 text-muted-foreground border-border'
              )}
            >
              <option value="not started" className="bg-card text-foreground">Not Started</option>
              <option value="in progress" className="bg-card text-foreground">In Progress</option>
              <option value="late" className="bg-card text-destructive font-semibold">Late / Due</option>
              <option value="done" className="bg-card text-foreground">Complete</option>
            </SelectField>
          ) : (
            <Badge
              variant={
                normalizedStatus === 'done'
                  ? 'success'
                  : normalizedStatus === 'late'
                  ? 'danger'
                  : normalizedStatus === 'in progress'
                  ? 'primary'
                  : 'neutral'
              }
              size="sm"
              dot
            >
              {normalizedStatus === 'done'
                ? 'COMPLETE'
                : normalizedStatus === 'late'
                ? 'LATE'
                : normalizedStatus === 'in progress'
                ? 'IN PROGRESS'
                : 'NOT STARTED'}
            </Badge>
          )}
        </>
      ),
      // read-only status, for places where a dropdown cannot go (the phone list's tappable line)
      statusBadge: (
        <Badge
          variant={
            normalizedStatus === 'done'
              ? 'success'
              : normalizedStatus === 'late'
              ? 'danger'
              : normalizedStatus === 'in progress'
              ? 'primary'
              : 'neutral'
          }
          size="sm"
          dot
        >
          {normalizedStatus === 'done'
            ? 'COMPLETE'
            : normalizedStatus === 'late'
            ? 'LATE'
            : normalizedStatus === 'in progress'
            ? 'IN PROGRESS'
            : 'NOT STARTED'}
        </Badge>
      ),
      actions: (
        <>
          <div className="flex items-center justify-end gap-1.5">
            <button
              type="button"
              title="Stage details and documents"
              aria-label={`Details and documents of ${stage.name}`}
              onClick={() => setViewingStageId(stage.id)}
              className="p-1.5 rounded text-muted-foreground hover:text-primary hover:bg-muted transition-colors cursor-pointer"
            >
              <EyeIcon className="size-4" />
            </button>
            {(canEditDates || canEditProjectStages) && (
              <button
                type="button"
                title="Edit stage"
                aria-label={`Edit ${stage.name}`}
                onClick={() => handleOpenEditStage(stage)}
                className="p-1.5 rounded text-muted-foreground hover:text-primary hover:bg-muted transition-colors cursor-pointer"
              >
                <Icon name="edit" size={14} />
              </button>
            )}
            {canUpdateStatus && isDone && (
              <button
                type="button"
                title="Repeat stage"
                aria-label={`Repeat ${stage.name}`}
                onClick={() => setRepeatingStage(stage)}
                className="p-1.5 rounded text-muted-foreground hover:text-primary hover:bg-muted transition-colors cursor-pointer"
              >
                <RefreshIcon className="size-3.5" />
              </button>
            )}
            {canEditProjectStages && stages.length > 1 && (
              <button
                type="button"
                title="Delete Stage"
                aria-label={`Remove ${stage.name}`}
                className="p-1.5 rounded text-muted-foreground hover:text-destructive hover:bg-destructive/10 transition-colors cursor-pointer"
                onClick={() => setStagePendingDelete({ id: stage.id, name: stage.name })}
              >
                <TrashIcon className="size-3.5" />
              </button>
            )}
          </div>
        </>
      ),
    };
  };
  // phone list: "#n stage" is the line, its status beside it, the rest opens on a tap
  const stageColumns = [
    { key: 'name', header: 'Stage', render: (stage) => `#${stage.order || stages.indexOf(stage) + 1} ${stage.name}` },
    { key: 'status', header: 'Status', render: (stage) => stageView(stage, stages.indexOf(stage)).statusBadge },
    ...(canUpdateStatus
      ? [{ key: 'changeStatus', header: 'Change status', render: (stage) => stageView(stage, stages.indexOf(stage)).status }]
      : []),
    { key: 'agency', header: 'Allocated Agency', render: (stage) => stageView(stage, stages.indexOf(stage)).agency },
    ...(canSeeMoney
      ? [{ key: 'money', header: 'Agency Payment', render: (stage) => stageView(stage, stages.indexOf(stage)).money }]
      : []),
    { key: 'startDate', header: 'Start Date', render: (stage) => stageView(stage, stages.indexOf(stage)).start },
    { key: 'endDate', header: 'Target End Date', render: (stage) => stageView(stage, stages.indexOf(stage)).end },
    { key: 'actions', header: 'Actions', render: (stage) => stageView(stage, stages.indexOf(stage)).actions },
  ];


  return (
    <div className="space-y-6">
      {/* Top Header */}
      <PageHeader
        title={project.name}
        breadcrumbs={[
          { label: 'Projects', path: '/projects' },
          { label: project.name },
        ]}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              leadingIcon="arrow-left"
              data-page-back
              onClick={() => navigate('/projects')}
            >
              All Projects
            </Button>
            {canShareWithClient && (
              <Button variant="outline" size="sm" leadingIcon="link" onClick={() => setIsShareOpen(true)}>
                Share with client
              </Button>
            )}
            {canManageProject && (
              <Button variant="outline" size="sm" leadingIcon="edit" onClick={openEditProject}>
                Edit
              </Button>
            )}
            {canManageProject && (
              <Button variant="danger" size="sm" leadingIcon="trash" onClick={() => setIsDeletingProject(true)}>
                Delete
              </Button>
            )}
          </div>
        }
      />

      {canShareWithClient && (
        <ShareProjectLinkModal isOpen={isShareOpen} onClose={() => setIsShareOpen(false)} project={project} />
      )}

      {/* Navigation Tabs */}
      <Tabs
        tabs={projectTabs}
        activeTab={activeTab}
        onChange={setActiveTab}
      />

      {/* TAB 1: OVERVIEW */}
      {activeTab === 'overview' && (
        <div className="space-y-6">
          {/* Progress Card */}
          <Card title="Project Overall Progress">
            <div className="space-y-3">
              <div className="flex items-center justify-between text-xs text-muted-foreground">
                <span className="font-semibold text-foreground">
                  {showStages ? 'Averaged Across 12 Stages' : 'Overall progress'}:{' '}
                  <strong className="text-primary font-bold">{progress}%</strong>
                </span>
              </div>
              <ProgressBar
                value={progress}
                showLabel={false}
                size="lg"
                color={progress > 70 ? 'success' : 'primary'}
              />
              {showStages && (
              <div className="flex flex-wrap items-center justify-between gap-3 text-xs text-text-muted pt-2 border-t border-border">
                <span>
                  Total Stages: <strong className="text-text-main">{stages.length}</strong>
                </span>
                <span>
                  Complete:{' '}
                  <strong className="text-success">
                    {stages.filter((s) => s.status === 'done' || s.status === 'completed' || s.status === 'complete').length}
                  </strong>
                </span>
                <span>
                  In Progress:{' '}
                  <strong className="text-primary">
                    {stages.filter((s) => s.status === 'in progress').length}
                  </strong>
                </span>
                <span>
                  Late / Attention Needed:{' '}
                  <strong className="text-danger">
                    {stages.filter((s) => isStageLate(s)).length}
                  </strong>
                </span>
              </div>
              )}
            </div>
          </Card>

          {/* Details List */}
          <Card title="Site Contract & Specification Details">
            <DetailList items={overviewItems} columns={3} />
          </Card>

          {canSeeClientDetails && project.contacts?.length > 0 && (
            <Card title="Other Contact Persons">
              <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {project.contacts.map((c, index) => (
                  <li key={index} className="flex items-center justify-between gap-3 rounded-lg border border-border p-3">
                    <div className="min-w-0">
                      <p className="truncate text-xs font-semibold text-foreground">{c.name || c.designation}</p>
                      {c.name && <p className="truncate text-[11px] text-muted-foreground">{c.designation}</p>}
                    </div>
                    <a href={`tel:${c.phone}`} className="shrink-0 text-xs font-semibold text-primary hover:underline">
                      {c.phone}
                    </a>
                  </li>
                ))}
              </ul>
            </Card>
          )}

          {/* Assigned Team & Subcontractors */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <Card
              title="Project Team Members"
              headerAction={
                canAssignPeople && (
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => setIsTeamModalOpen(true)}
                  >
                    Edit
                  </Button>
                )
              }
            >
              <div className="space-y-4">
                <div>
                  <h5 className="text-xs font-bold uppercase tracking-wider text-text-muted mb-2">
                    Supervisors ({assignedSupervisors.length})
                  </h5>
                  {assignedSupervisors.length === 0 ? (
                    <p className="text-xs text-text-muted italic">No supervisor assigned</p>
                  ) : (
                    <div className="space-y-2">
                      {assignedSupervisors.map((s) => (
                        <div
                          key={s.id}
                          className="flex items-center gap-3 p-2 rounded bg-secondary border border-border"
                        >
                          <Avatar name={s.name} size="sm" />
                          <div className="min-w-0">
                            <div className="text-xs font-bold text-foreground truncate">
                              {s.name}
                            </div>
                            <div className="text-[11px] text-muted-foreground">
                              {s.phone} • {s.title}
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <div className="pt-2 border-t border-border">
                  <h5 className="text-xs font-bold uppercase tracking-wider text-muted-foreground mb-2">
                    Employees ({assignedEmployees.length})
                  </h5>
                  {assignedEmployees.length === 0 ? (
                    <p className="text-xs text-muted-foreground italic">No employees assigned</p>
                  ) : (
                    <div className="space-y-2">
                      {assignedEmployees.map((w) => (
                        <div
                          key={w.id}
                          className="flex items-center gap-3 p-2 rounded bg-secondary border border-border"
                        >
                          <Avatar name={w.name} size="sm" />
                          <div className="min-w-0">
                            <div className="text-xs font-bold text-foreground truncate">
                              {w.name}
                            </div>
                            <div className="text-[11px] text-muted-foreground">
                              {w.phone} • {w.title}
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </Card>

            <Card title="Allocated Trade Subcontractors">
              <div className="space-y-2">
                {stages
                  .filter((s) => s.agencyName && s.agencyName !== 'Unallocated Agency')
                  .slice(0, 5)
                  .map((s) => (
                    <div
                      key={s.id}
                      className="flex items-center justify-between p-2 rounded bg-card border border-border text-xs"
                    >
                      <div>
                        <span className="font-semibold text-foreground">{s.name}</span>
                        <div className="text-[11px] text-primary">{s.agencyName}</div>
                      </div>
                      <StatusBadge status={s.status} size="sm" />
                    </div>
                  ))}
              </div>
            </Card>
          </div>
        </div>
      )}

      {/* TAB 2: STAGES & TIMELINE */}
      {activeTab === 'timeline' && showStages && (
        <div className="pt-4 sm:pt-6 space-y-6 sm:space-y-8">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-2 border-b border-border/40">
            <div>
              <h3 className="text-lg font-bold text-foreground">
                Stages Execution & Schedule
              </h3>
              
            </div>

            <div className="flex items-center gap-2">
              {canEditProjectStages && stages.length > 1 && (
                <Button variant="outline" size="sm" leadingIcon="list" onClick={() => setIsReorderOpen(true)}>
                  Reorder Stages
                </Button>
              )}
              {canEditProjectStages && (
                <Button
                  variant="primary"
                  size="sm"
                  leadingIcon="plus"
                  onClick={() => setIsAddStageOpen(true)}
                >
                  Add Custom Stage
                </Button>
              )}
            </div>
          </div>

          {/* 1. Stage Timeline Gantt View */}
          <StageTimeline
            stages={stages}
            today={TODAY_STR}
            onStageClick={(stg) => {
              if (canEditDates || canEditProjectStages) {
                handleOpenEditStage(stg);
              }
            }}
          />

          {/* 2. Detailed Stages Table View */}
          <Card
            title="Stage Execution Management Table"
            subtitle="Track progress, scheduled dates, and assigned trade subcontractors"
          >
            {/* phones: the shared compact list (tap a stage for its agency, dates and actions) */}
            <Table className="md:hidden" variant="clean" columns={stageColumns} data={stages} pagination={false} />
            <div className="hidden overflow-x-auto md:block">
              <table className="w-full text-left text-xs border-collapse">
                <colgroup>
                  <col className="w-12 sm:w-14" />
                  <col className="w-[22%]" />
                  <col className="w-[18%]" />
                  {canSeeMoney && <col className="w-[14%]" />}
                  <col className="w-[12%]" />
                  <col className="w-[12%]" />
                  <col className="w-[14%]" />
                  <col className="w-32" />
                </colgroup>
                <thead>
                  <tr className="border-b border-border bg-muted/40 text-[11px] font-bold text-muted-foreground uppercase tracking-wider">
                    <th className="py-3 pl-4 pr-2 text-center">#</th>
                    <th className="py-3 px-3">Stage Name</th>
                    <th className="py-3 px-3">Allocated Agency</th>
                    {canSeeMoney && <th className="py-3 px-3">Agency Payment</th>}
                    <th className="py-3 px-3">Start Date</th>
                    <th className="py-3 px-3">Target End Date</th>
                    <th className="py-3 px-3 text-center">Status</th>
                    <th className="py-3 pl-2 pr-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {stages.map((stage, idx) => {
                    const v = stageView(stage, idx);
                    return (
                      <tr key={stage.id || idx} className="hover:bg-muted/30 transition-colors">
                        <td className="py-3.5 pl-4 pr-2 text-center">{v.num}</td>
                        <td className="py-3.5 px-3">{v.name}</td>
                        <td className="py-3.5 px-3">{v.agency}</td>
                        {canSeeMoney && <td className="py-3.5 px-3 whitespace-nowrap">{v.money}</td>}
                        <td className="py-3.5 px-3 font-mono text-xs text-foreground whitespace-nowrap">{v.start}</td>
                        <td className="py-3.5 px-3 font-mono text-xs whitespace-nowrap">{v.end}</td>
                        <td className="py-3.5 px-3 text-center">{v.status}</td>
                        <td className="py-3.5 pl-2 pr-4 text-right">{v.actions}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </Card>
        </div>
      )}

      {/* TAB 4: DAILY REPORTS: this project's reports only, by the people on it */}
      {activeTab === 'dsr' && <ProjectDsrTab projectId={project.id} projectName={project.name} />}

      {/* TAB 5: PAYMENTS: only the money received from this project's client */}
      {activeTab === 'payments' &&
        (canClientPayments ? (
          <ProjectPaymentsTab projectId={project.id} />
        ) : (
          <EmptyState icon="lock" title="No access to payments" description="Ask the owner if you need to see this project's payments." />
        ))}

      {/* TAB 6: CLIENT EXPENSE BILL: agency, vendor and labour costs as the client sees them, paid and edited here */}
      {activeTab === 'expense-bill' && canSeeMoney && (
        <ProjectExpenseBillTab projectId={project.id} onOpenStages={() => setActiveTab('timeline')} />
      )}

      {/* TAB 7: OTHER EXPENSES: anything else spent on the project, recorded by hand; shown on the client's bill */}
      {activeTab === 'other-expenses' && canSeeMoney && <ProjectOtherExpensesTab projectId={project.id} />}

      {/* Edit Stage Modal */}
      <Modal
        isOpen={!!editingStage}
        onClose={() => setEditingStage(null)}
        title={`Edit Stage: ${editingStage?.name}`}
        subtitle="Manage start and end dates and allocate subcontractor agencies (affects this project only)"
        footer={
          <>
            <Button variant="outline" size="sm" onClick={() => setEditingStage(null)}>
              Cancel
            </Button>
            <Button variant="primary" size="sm" onClick={handleSaveStage}>
              Save Stage Details
            </Button>
          </>
        }
      >
        <form onSubmit={handleSaveStage} className="space-y-4">
          <FormDraft formKey={`edit-stage-${editingStage?.id}`} data={stageFormData} onRestore={(saved) => setStageFormData((prev) => ({ ...prev, ...saved }))} />
          <Input
            label="Stage Title"
            required
            value={stageFormData.name}
            onChange={(e) =>
              setStageFormData({ ...stageFormData, name: e.target.value })
            }
          />

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Input
              label="Start Date"
              type="date"
              required
              value={stageFormData.startDate}
              onChange={(e) =>
                setStageFormData({ ...stageFormData, startDate: e.target.value })
              }
            />
            <Input
              label="Target Completion Date"
              type="date"
              required
              value={stageFormData.endDate}
              onChange={(e) =>
                setStageFormData({ ...stageFormData, endDate: e.target.value })
              }
            />
          </div>

          <AgencySelect
            label="Subcontractor Agency"
            stageName={stageFormData.name}
            agencies={agencies}
            value={stageFormData.agencyId}
            onChange={(agencyId) =>
              setStageFormData({ ...stageFormData, agencyId })
            }
            includeInternal
          />

          {canSeeMoney && (
            <MoneyInput
              label="Agency Payment (₹, optional)"
              value={stageFormData.agencyAmount}
              onChange={(e) => setStageFormData({ ...stageFormData, agencyAmount: e.target.value })}
            />
          )}

          <div className="space-y-1">
            <label className="text-xs font-semibold text-text-main">
              Execution Status
            </label>
            <SelectField
              value={
                stageFormData.status === 'done' || stageFormData.status === 'completed'
                  ? 'done'
                  : stageFormData.status === 'in progress' || stageFormData.status === 'in-progress'
                  ? 'in progress'
                  : 'not started'
              }
              onChange={(e) => setStageFormData({ ...stageFormData, status: e.target.value })}
              className="w-full"
            >
              <option value="not started">Not Started</option>
              <option value="in progress">In Progress</option>
              <option value="late">Late / Due</option>
              <option value="done">Complete</option>
            </SelectField>
          </div>

          {editingStage && (
            <div className="space-y-1.5 border-t border-border pt-4">
              <p className="text-xs font-semibold text-foreground">Documents</p>
              {stageDocumentsFor(stages.find((s) => s.id === editingStage.id) || editingStage)}
            </div>
          )}
        </form>
      </Modal>

      {/* Assign Team Modal */}
      <Modal
        isOpen={isTeamModalOpen}
        onClose={() => setIsTeamModalOpen(false)}
        title="Assign Project Team"
        subtitle="Allocate site supervisors and employees to this project site"
        footer={
          <>
            <Button variant="outline" size="sm" onClick={() => setIsTeamModalOpen(false)}>
              Cancel
            </Button>
            <Button variant="primary" size="sm" onClick={handleSaveTeam}>
              Save Assignments
            </Button>
          </>
        }
      >
        <form onSubmit={handleSaveTeam} className="space-y-4">
          <FormDraft formKey={`project-team-${id}`} data={teamForm} onRestore={(saved) => setTeamForm((prev) => ({ ...prev, ...saved }))} />
          <AssigneePicker
            label="Site Supervisors"
            roleFilter={ROLES.SUPERVISOR}
            users={users}
            value={teamForm.supervisors}
            onChange={(selected) =>
              setTeamForm({ ...teamForm, supervisors: selected })
            }
          />

          <AssigneePicker
            label="Employees"
            roleFilter={ROLES.EMPLOYEE}
            users={users}
            value={teamForm.employees}
            onChange={(selected) =>
              setTeamForm({ ...teamForm, employees: selected })
            }
          />
        </form>
      </Modal>

      {/* Add Custom Stage Modal */}
      <Modal
        isOpen={isAddStageOpen}
        onClose={() => setIsAddStageOpen(false)}
        title="Add Custom Project Stage"
        subtitle="Appends an extra stage for THIS project only"
        footer={
          <>
            <Button variant="outline" size="sm" onClick={() => setIsAddStageOpen(false)}>
              Cancel
            </Button>
            <Button variant="primary" size="sm" onClick={handleAddProjectStage}>
              Add Stage to Project
            </Button>
          </>
        }
      >
        <form onSubmit={handleAddProjectStage} className="space-y-4">
          <FormDraft formKey={`new-stage-${id}`} data={newStageForm} onRestore={(saved) => setNewStageForm((prev) => ({ ...prev, ...saved }))} />
          <Input
            label="Stage Name"
            required
            placeholder="e.g. Bespoke Italian Granite Inlay"
            value={newStageForm.name}
            onChange={(e) =>
              setNewStageForm({ ...newStageForm, name: e.target.value })
            }
          />

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Input
              label="Start Date"
              type="date"
              required
              value={newStageForm.startDate}
              onChange={(e) =>
                setNewStageForm({ ...newStageForm, startDate: e.target.value })
              }
            />
            <Input
              label="End Date"
              type="date"
              required
              value={newStageForm.endDate}
              onChange={(e) =>
                setNewStageForm({ ...newStageForm, endDate: e.target.value })
              }
            />
          </div>

          <AgencySelect
            label="Allocate Agency"
            stageName={newStageForm.name}
            agencies={agencies}
            value={newStageForm.agencyId}
            onChange={(agencyId) =>
              setNewStageForm({ ...newStageForm, agencyId })
            }
            includeInternal
          />

          {canSeeMoney && (
            <MoneyInput
              label="Agency Payment (₹, optional)"
              value={newStageForm.agencyAmount}
              onChange={(e) => setNewStageForm({ ...newStageForm, agencyAmount: e.target.value })}
            />
          )}

          <div className="space-y-1.5">
            <p className="text-xs font-semibold text-foreground">Documents (optional)</p>
            <p className="text-[11px] text-muted-foreground">
              Drawings, photos or PDFs that show what this stage needs. They are shown on the stage to the team.
            </p>
            <StageDocuments pending={newStageFiles} onPendingChange={setNewStageFiles} />
          </div>
        </form>
      </Modal>

      <StageAgencyDetails
        stage={stages.find((s) => s.id === viewingStageId) || null}
        agencies={agencies}
        canSeeMoney={canSeeMoney}
        onRemoveExtra={
          canSeeMoney
            ? (extraId) => changeStage({ id: viewingStageId }, { removeExtraId: extraId }, 'Extra amount removed')
            : undefined
        }
        onClose={() => setViewingStageId(null)}
      >
        {viewingStageId && stageDocumentsFor(stages.find((s) => s.id === viewingStageId) || { id: viewingStageId })}
      </StageAgencyDetails>

      <StageOrderModal
        isOpen={isReorderOpen}
        onClose={() => setIsReorderOpen(false)}
        stages={stages}
        onSave={handleSaveStageOrder}
      />

      <StageRepeatModals
        repeating={repeatingStage}
        paying={payingStage}
        canSeeMoney={canSeeMoney}
        onRepeat={async (stage, amount) => {
          if (await changeStage(stage, { repeat: true, addAmount: amount }, `${stage.name} is open again`)) {
            setRepeatingStage(null);
          }
        }}
        onAddAmount={async (stage, amount) => {
          if (await changeStage(stage, { addAmount: amount }, 'Amount added')) setPayingStage(null);
        }}
        onClose={() => {
          setRepeatingStage(null);
          setPayingStage(null);
        }}
      />

      <ConfirmDialog
        isOpen={!!stagePendingDelete}
        title="Remove stage?"
        message={`Remove "${stagePendingDelete?.name}" from this project timeline?`}
        confirmText="Remove"
        onConfirm={handleDeleteStage}
        onCancel={() => setStagePendingDelete(null)}
      />

      <Modal
        isOpen={isEditingProject}
        onClose={() => setIsEditingProject(false)}
        title="Edit Project"
        subtitle={project ? `${project.id} · ${project.name}` : ''}
        size="lg"
        footer={
          <div className="flex justify-end gap-2">
            <Button variant="outline" size="sm" onClick={() => setIsEditingProject(false)}>Cancel</Button>
            <Button variant="primary" size="sm" onClick={handleSaveProject}>Save Changes</Button>
          </div>
        }
      >
        <form onSubmit={handleSaveProject} className="space-y-4 py-1">
          <FormDraft formKey={`edit-project-details-${id}`} data={projectForm} onRestore={(saved) => setProjectForm((prev) => ({ ...prev, ...saved }))} />
          <Input label="Project Name" value={projectForm.name} onChange={(e) => setProjectForm({ ...projectForm, name: e.target.value })} required />
          <Input label="Site Address" value={projectForm.siteAddress} onChange={(e) => setProjectForm({ ...projectForm, siteAddress: e.target.value })} />
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Input label="Start Date" type="date" value={projectForm.startDate} onChange={(e) => setProjectForm({ ...projectForm, startDate: e.target.value })} />
            <Input label="Due Date" type="date" value={projectForm.endDate} onChange={(e) => setProjectForm({ ...projectForm, endDate: e.target.value })} />
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <MoneyInput label="Total Cost Estimate (₹)" value={projectForm.totalCost} onChange={(e) => setProjectForm({ ...projectForm, totalCost: e.target.value })} />
            <Select
              label="Project Status"
              value={projectForm.status}
              onChange={(e) => setProjectForm({ ...projectForm, status: e.target.value })}
              options={[
                { value: 'planning', label: 'Planning / Not Started' },
                { value: 'in progress', label: 'In Progress' },
                { value: 'completed', label: 'Completed & Handed Over' },
                { value: 'on_hold', label: 'On Hold' },
              ]}
            />
          </div>
          <ProjectContactsFields
            contacts={projectForm.contacts}
            errors={contactErrors}
            onChange={(next) => {
              setProjectForm({ ...projectForm, contacts: next });
              if (hasContactErrors(contactErrors)) setContactErrors(validateContacts(next));
            }}
          />
        </form>
      </Modal>

      <ConfirmDialog
        isOpen={isDeletingProject}
        title="Delete project?"
        message={`Remove "${project?.name || 'this project'}" and all of its stages, progress and team links? This cannot be undone.`}
        confirmText="Delete Project"
        onConfirm={handleDeleteProject}
        onCancel={() => setIsDeletingProject(false)}
      />
    </div>
  );
}

export default ProjectDetailPage;
