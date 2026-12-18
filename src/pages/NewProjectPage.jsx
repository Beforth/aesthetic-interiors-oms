import React, { useState, useEffect } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { projectService } from '../services/projectService';
import { clientService } from '../services/clientService';
import { userService } from '../services/userService';
import { agencyService } from '../services/agencyService';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { ROLE_LABELS } from '../config/roles';
import { cn } from '../lib/utils';
import { validateRequired, validatePhone, sanitizePhone } from '../utils/validators';

import Card from '../components/ui/Card';
import Button from '../components/ui/Button';
import Badge from '../components/ui/badge';
import Avatar from '../components/ui/avatar';
import Input from '../components/ui/Input';
import Select from '../components/ui/Select';
import Textarea from '../components/ui/Textarea';
import Modal from '../components/ui/Modal';
import {
  ArrowLeftIcon,
  CalendarIcon,
  CheckIcon,
  EyeIcon,
  TrashIcon,
  PlusIcon,
  ChevronDownIcon,
  PaperclipIcon,
} from '../components/ui/icons';
import DateInput from '../components/ui/DateInput';
import MoneyInput from '../components/ui/MoneyInput';
import ProjectContactsFields, { cleanContacts, validateContacts, hasContactErrors } from '../components/domain/ProjectContactsFields';
import FormDraft, { clearDraft } from '../components/domain/FormDraft';
import SelectField from '../components/ui/SelectField';
import StageAgencyDetails from '../components/domain/StageAgencyDetails';
import StageDocuments from '../components/domain/StageDocuments';
import StageOrderModal from '../components/domain/StageOrderModal';
import { agenciesForStage } from '../utils/agencyTrades';

// 12 SRS Interior Fit-Out Stages in strict sequential order (number prefixes removed per request)
const INITIAL_SRS_PHASES = [
  { id: 'stg_1', name: 'Cleaning', startDate: '', endDate: '' },
  { id: 'stg_2', name: 'Ceiling', startDate: '', endDate: '' },
  { id: 'stg_3', name: 'Carpenter', startDate: '', endDate: '' },
  { id: 'stg_4', name: 'Tiles', startDate: '', endDate: '' },
  { id: 'stg_5', name: 'Plumbing', startDate: '', endDate: '' },
  { id: 'stg_6', name: 'Electrical', startDate: '', endDate: '' },
  { id: 'stg_7', name: 'Glass Agencies', startDate: '', endDate: '' },
  { id: 'stg_8', name: 'Finishing (Wallpaper & Soft)', startDate: '', endDate: '' },
  { id: 'stg_9', name: 'Fabrication', startDate: '', endDate: '' },
  { id: 'stg_10', name: 'Civil Work', startDate: '', endDate: '' },
  { id: 'stg_11', name: 'Artistic Work', startDate: '', endDate: '' },
  { id: 'stg_12', name: 'Painter', startDate: '', endDate: '' },
];

export default function NewProjectPage() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const editProjectId = searchParams.get('id') || searchParams.get('edit') || searchParams.get('projectId');
  const draftKey = editProjectId ? `edit-project-${editProjectId}` : 'new-project';

  const { user, role, hasPermission } = useAuth();
  const toast = useToast();

  const canSetPayment = Boolean(hasPermission && hasPermission('payments.labour.manage'));

  const isManagerOrAdmin =
    role === 'owner' ||
    role === 'admin' ||
    role === 'manager' ||
    (hasPermission && hasPermission('projects.create'));

  // Form State
  const [formData, setFormData] = useState({
    name: '',
    description: '',
    contact: '',
    siteAddress: '',
    totalCost: '',
    startDate: '',
    endDate: '',
    projectLead: '',
  });

  const [selectedMemberIds, setSelectedMemberIds] = useState([]);
  const [showAllMembers, setShowAllMembers] = useState(false);
  const [phases, setPhases] = useState(INITIAL_SRS_PHASES);
  const [errors, setErrors] = useState({});
  const [isSubmitting, setIsSubmitting] = useState(false);

  const [agencies, setAgencies] = useState([]);
  const [viewingPhase, setViewingPhase] = useState(null);
  // drawings / photos / PDFs chosen for each phase, by phase id; uploaded once the project (and its stages) exist.
  // Kept out of the form draft because files cannot be saved in the browser's storage.
  const [phaseFiles, setPhaseFiles] = useState({});
  const [documentsPhaseId, setDocumentsPhaseId] = useState(null);
  const [isReorderOpen, setIsReorderOpen] = useState(false);

  const [contacts, setContacts] = useState([]);
  const [contactErrors, setContactErrors] = useState([]);

  // Existing Project & Delete Modal States
  const [existingProject, setExistingProject] = useState(null);
  const [allProjects, setAllProjects] = useState([]);
  const [isDeleteModalOpen, setIsDeleteModalOpen] = useState(false);
  const [selectedProjectIdToDelete, setSelectedProjectIdToDelete] = useState('');
  const [isDeleting, setIsDeleting] = useState(false);

  // Data Options
  const [clients, setClients] = useState([]);
  const [users, setUsers] = useState([]);
  const [loadingInitial, setLoadingInitial] = useState(true);

  useEffect(() => {
    let isMounted = true;
    async function loadData() {
      try {
        const [loadedClients, loadedUsers, loadedProjects, loadedAgencies] = await Promise.all([
          clientService.getAllClients(user),
          userService.getAllUsers(user),
          projectService.getAllProjects(user),
          agencyService.getAllAgencies().catch(() => []),
        ]);
        if (!isMounted) return;
        setAgencies(loadedAgencies || []);
        setClients(loadedClients || []);
        setUsers(loadedUsers || []);
        setAllProjects(loadedProjects || []);

        if (editProjectId) {
          const found =
            (loadedProjects || []).find((p) => p.id === editProjectId) ||
            (await projectService.getProjectById(editProjectId));
          if (found) {
            setExistingProject(found);
            setFormData({
              name: found.name || '',
              description: found.description || '',
              contact: sanitizePhone(found.clientContact),
              siteAddress: found.siteAddress || '',
              totalCost: found.totalCost || found.budget || '',
              startDate: found.startDate || '',
              endDate: found.endDate || '',
              projectLead: found.projectLead || '',
            });
            setContacts(found.contacts || []);
            if (found.stages && found.stages.length > 0) {
              setPhases(
                found.stages.map((s, idx) => ({
                  id: s.id || `stg_${idx + 1}`,
                  name: s.name,
                  startDate: s.startDate || '',
                  endDate: s.endDate || '',
                }))
              );
            }
            const members = [...(found.supervisors || []), ...(found.employees || [])];
            setSelectedMemberIds(members);
          }
        }
      } catch (err) {
        console.error('Failed to load initial data for new project', err);
        toast.error('Could not load clients and team members.');
      } finally {
        if (isMounted) setLoadingInitial(false);
      }
    }
    loadData();
    return () => {
      isMounted = false;
    };
  }, [user, editProjectId]);

  const handleOpenDelete = () => {
    if (!isManagerOrAdmin) {
      toast.error('Only Managers and Admins have authority to delete projects.');
      return;
    }

    if (existingProject) {
      setSelectedProjectIdToDelete(existingProject.id);
    } else {
      const match = allProjects.find(
        (p) => p.name?.trim().toLowerCase() === formData.name?.trim().toLowerCase()
      );
      setSelectedProjectIdToDelete(match ? match.id : allProjects[0]?.id || '');
    }
    setIsDeleteModalOpen(true);
  };

  const handleConfirmDelete = async () => {
    const targetId = existingProject ? existingProject.id : selectedProjectIdToDelete;
    if (!targetId) {
      toast.error('Please select a project to delete.');
      return;
    }

    const target = allProjects.find((p) => p.id === targetId) || existingProject;
    const targetName = target?.name || 'Project';

    setIsDeleting(true);
    try {
      await projectService.deleteProject(targetId);
      toast.success(`Project "${targetName}" has been deleted from everywhere.`);
      setIsDeleteModalOpen(false);
      navigate('/projects?view=board');
    } catch (err) {
      console.error('Failed to delete project', err);
      toast.error(err.message || 'Failed to delete project.');
    } finally {
      setIsDeleting(false);
    }
  };

  // Clients are not staff: they can neither lead a project nor work on it
  const staff = users.filter((u) => u.role !== 'client');

  // Toggle Team Member selection
  const handleToggleMember = (uid) => {
    setSelectedMemberIds((prev) =>
      prev.includes(uid) ? prev.filter((id) => id !== uid) : [...prev, uid]
    );
  };

  // Update a single phase
  const handleUpdatePhase = (index, field, value) => {
    setPhases((prev) => {
      const copy = [...prev];
      copy[index] = { ...copy[index], [field]: value };
      return copy;
    });
  };

  // Add custom phase
  const handleAddPhase = () => {
    setPhases((prev) => [
      ...prev,
      {
        id: `stg_custom_${Date.now()}`,
        name: `Custom Phase ${prev.length + 1}`,
        startDate: '',
        endDate: '',
      },
    ]);
  };

  // Remove a phase
  const handleRemovePhase = (index) => {
    setPhases((prev) => prev.filter((_, idx) => idx !== index));
  };

  // Submit Handler
  const handleSubmit = async (e) => {
    e.preventDefault();
    const validationErrors = {};

    const nameErr = validateRequired(formData.name, 'Project Name');
    if (nameErr) validationErrors.name = nameErr;

    const contactErr = validatePhone(formData.contact, { required: true, fieldLabel: 'Contact phone' });
    if (contactErr) validationErrors.contact = contactErr;

    const addressErr = validateRequired(formData.siteAddress, 'Site Address');
    if (addressErr) validationErrors.siteAddress = addressErr;

    if (formData.startDate && formData.endDate && new Date(formData.endDate) < new Date(formData.startDate)) {
      validationErrors.endDate = 'End date cannot be earlier than start date';
    }

    const rowErrors = validateContacts(contacts);
    setContactErrors(rowErrors);
    if (hasContactErrors(rowErrors)) validationErrors.contacts = 'Check the other contact persons';

    if (Object.keys(validationErrors).length > 0) {
      setErrors(validationErrors);
      const firstErrorMsg = Object.values(validationErrors)[0];
      toast.error(`Please fix errors: ${firstErrorMsg}`);
      // Scroll to the first field that has an error
      const firstErrorKey = Object.keys(validationErrors)[0];
      const el =
        document.getElementById(firstErrorKey) ||
        document.querySelector(`[name="${firstErrorKey}"]`);
      if (el) {
        el.scrollIntoView({ behavior: 'smooth', block: 'center' });
        el.focus();
      }
      return;
    }

    setIsSubmitting(true);
    try {
      const selectedUsers = users.filter((u) => selectedMemberIds.includes(u.id));

      const supervisors = selectedUsers
        .filter((u) => u.role === 'supervisor' || u.role === 'manager' || u.role === 'owner')
        .map((u) => u.id);

      const employees = selectedUsers
        .filter((u) => u.role === 'employee')
        .map((u) => u.id);

      const formattedStages = phases.map((p, idx) => ({
        id: p.id || `stg_${Date.now()}_${idx + 1}`,
        order: idx + 1,
        name: p.name,
        startDate: p.startDate || formData.startDate || '',
        endDate: p.endDate || formData.endDate || '',
        status: existingProject?.stages?.[idx]?.status || 'not started',
        ...(existingProject
          ? {
              agencyId: existingProject.stages?.[idx]?.agencyId || null,
              agencyName: existingProject.stages?.[idx]?.agencyName || 'Unallocated',
            }
          : {
              agencyId: p.agencyId && p.agencyId !== 'internal' ? p.agencyId : null,
              agencyName:
                p.agencyId === 'internal'
                  ? 'Internal Site Crew'
                  : agencies.find((a) => String(a.id) === String(p.agencyId))?.name || 'Unallocated',
              agencyAmount: canSetPayment ? p.agencyAmount || '' : '',
            }),
      }));

      const payload = {
        name: formData.name.trim(),
        description: formData.description.trim(),
        // an unchanged number leaves the project's client as it is
        ...(existingProject && formData.contact === sanitizePhone(existingProject.clientContact)
          ? {}
          : {
              clientId: formData.contact.trim(),
              clientName: formData.contact.trim(),
              clientContact: formData.contact.trim(),
            }),
        contacts: cleanContacts(contacts),
        clientEmail: existingProject?.clientEmail || '',
        siteAddress: formData.siteAddress.trim(),
        startDate: formData.startDate || '2026-10-20',
        endDate: formData.endDate || formData.startDate || '2026-12-31',
        totalCost: Number(formData.totalCost) || 0,
        projectLead: formData.projectLead || null,
        supervisors,
        employees,
        stages: formattedStages,
      };

      if (existingProject) {
        await projectService.updateProject(existingProject.id, payload);
        toast.success(`Project "${formData.name.trim()}" updated successfully.`);
      } else {
        const created = await projectService.createProject(payload);
        toast.success(`Project "${formData.name.trim()}" has been created successfully.`);
        // the stages come back in the same order as the phases, so each phase's files go to the stage in its place
        const uploads = phases
          .map((phase, idx) => ({ files: phaseFiles[phase.id] || [], stage: created?.stages?.[idx] }))
          .filter((row) => row.files.length && row.stage);
        const failed = [];
        for (const row of uploads) {
          try {
            await projectService.addStageDocuments(created.id, row.stage.id, row.files);
          } catch {
            failed.push(row.stage.name);
          }
        }
        if (failed.length) {
          toast.error(`Documents did not upload for: ${failed.join(', ')}. Open the project's stages to add them.`);
        }
      }
      clearDraft(draftKey);
      navigate('/projects?view=board');
    } catch (err) {
      console.error('Failed to save project', err);
      toast.error(err.message || 'An error occurred while saving the project.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="space-y-6 animate-fadeIn pb-12">
      {/* Top Breadcrumb & Heading */}
      <div>
        <button
          type="button"
          data-page-back
          onClick={() => navigate('/projects?view=board')}
          className="inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground hover:text-foreground mb-2 transition-colors group cursor-pointer"
        >
          <ArrowLeftIcon className="size-3.5 transition-transform group-hover:-translate-x-0.5" />
          <span>Projects</span>
        </button>
        <h1 className="text-2xl font-semibold tracking-tight text-foreground">
          {existingProject ? `Edit Project: ${existingProject.name}` : 'Add Project'}
        </h1>
        <p className="text-sm text-muted-foreground mt-1">
          {existingProject
            ? 'Update project details, assign team members, and configure fit-out phases.'
            : 'Create a project to track work, manage time, and keep your pod aligned.'}
        </p>
      </div>

      <form onSubmit={handleSubmit} noValidate className="space-y-6">
        <FormDraft
          formKey={draftKey}
          data={{ formData, phases, selectedMemberIds, contacts }}
          onRestore={(saved) => {
            setFormData((prev) => ({ ...prev, ...saved.formData }));
            setPhases(saved.phases);
            setSelectedMemberIds(saved.selectedMemberIds);
            setContacts(saved.contacts);
          }}
        />
        {/* 1. Basics Card */}
        <Card
          title={<span className="text-sm font-semibold text-foreground">Basics</span>}
          subtitle="The core identity of the project."
        >
          <div className="space-y-4">
            <Input
              id="name"
              name="name"
              label="Project name"
              required
              placeholder="e.g. Billing Portal"
              value={formData.name}
              onChange={(e) => {
                setFormData((prev) => ({ ...prev, name: e.target.value }));
                if (errors.name) setErrors((prev) => ({ ...prev, name: undefined }));
              }}
              error={errors.name}
            />

            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label className="text-xs font-medium text-foreground">
                  Short description
                </label>
              </div>
              <Textarea
                placeholder="What's this project about? Keep it to 1-2 sentences."
                rows={2}
                value={formData.description}
                onChange={(e) =>
                  setFormData((prev) => ({ ...prev, description: e.target.value }))
                }
              />
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-1">
              <Input
                id="contact"
                name="contact"
                label="Contact Phone"
                type="tel"
                maxLength={10}
                inputMode="numeric"
                required
                value={formData.contact}
                onChange={(e) => {
                  const clean = sanitizePhone(e.target.value);
                  setFormData((prev) => ({ ...prev, contact: clean }));
                  if (errors.contact) {
                    setErrors((prev) => ({
                      ...prev,
                      contact: validatePhone(clean, { required: true, fieldLabel: 'Contact phone' }) || undefined,
                    }));
                  }
                }}
                error={errors.contact}
                helperText="Only 10 digits allowed, numbers only"
              />

              <MoneyInput
                label="Total Cost Estimate (INR)"
               
                placeholder="e.g. 1500000"
                value={formData.totalCost}
                onChange={(e) =>
                  setFormData((prev) => ({ ...prev, totalCost: e.target.value }))
                }
              />
            </div>

            <div id="contacts">
              <ProjectContactsFields
                contacts={contacts}
                errors={contactErrors}
                onChange={(next) => {
                  setContacts(next);
                  // once errors are showing, keep them in step with what is typed
                  if (hasContactErrors(contactErrors)) setContactErrors(validateContacts(next));
                }}
              />
            </div>

            <Input
              id="siteAddress"
              name="siteAddress"
              label="Site Address"
              required
              placeholder="e.g. Flat 402, Signature Towers, Indiranagar, Bengaluru"
              value={formData.siteAddress}
              onChange={(e) => {
                setFormData((prev) => ({ ...prev, siteAddress: e.target.value }));
                if (errors.siteAddress) setErrors((prev) => ({ ...prev, siteAddress: undefined }));
              }}
              error={errors.siteAddress}
            />
          </div>
        </Card>

        {/* 2. Duration Card */}
        <Card
          title={<span className="text-sm font-semibold text-foreground">Duration</span>}
          subtitle="Overall project timeline. Phases below can live within these bounds."
        >
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label htmlFor="startDate" className="block text-xs font-semibold text-foreground mb-1.5 select-none">
                Start date
              </label>
              <div className="relative">
                <DateInput
                  id="startDate"
                  name="startDate"
                 
                  value={formData.startDate}
                  onChange={(e) => {
                    setFormData((prev) => ({ ...prev, startDate: e.target.value }));
                    if (errors.startDate) setErrors((prev) => ({ ...prev, startDate: undefined }));
                  }}
                  className="w-full"
                />
              </div>
              {errors.startDate && (
                <p className="text-xs text-destructive font-medium flex items-center gap-1 mt-1" role="alert">
                  {errors.startDate}
                </p>
              )}
            </div>

            <div>
              <label htmlFor="endDate" className="block text-xs font-semibold text-foreground mb-1.5 select-none">
                End date
              </label>
              <div className="relative">
                <DateInput
                  id="endDate"
                  name="endDate"
                 
                  value={formData.endDate}
                  onChange={(e) => {
                    setFormData((prev) => ({ ...prev, endDate: e.target.value }));
                    if (errors.endDate) setErrors((prev) => ({ ...prev, endDate: undefined }));
                  }}
                  className="w-full"
                />
              </div>
              {errors.endDate && (
                <p className="text-xs text-destructive font-medium flex items-center gap-1 mt-1" role="alert">
                  {errors.endDate}
                </p>
              )}
            </div>
          </div>
        </Card>

        {/* 3. Team Assignment Card (Pod heading removed per request) */}
        <Card>
          <div className="space-y-6">
            {/* Project Lead */}
            <div>
              <Select
                label="Project lead"
                placeholder="No lead yet"
                options={[
                  { value: '', label: 'No lead yet' },
                  ...staff.map((u) => ({
                    value: u.id,
                    label: `${u.name} · ${ROLE_LABELS[u.role] || u.role}`,
                  })),
                ]}
                value={formData.projectLead}
                onChange={(e) =>
                  setFormData((prev) => ({ ...prev, projectLead: e.target.value }))
                }
              />
              <p className="text-xs text-muted-foreground mt-1.5">
                Main point of contact. Leaves will route here if enabled.
              </p>
            </div>

            {/* Who else works on it */}
            <div>
              <div className="flex items-center justify-between mb-2">
                <label className="text-xs font-medium text-foreground">
                  Who else works on it?
                </label>
                <span className="text-xs text-muted-foreground">
                  Tick everyone on the team. {selectedMemberIds.length} selected
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                {(showAllMembers ? staff : staff.slice(0, 6)).map((member) => {
                  const isSelected = selectedMemberIds.includes(member.id);
                  const username =
                    member.username ||
                    member.name?.toLowerCase().replace(/\s+/g, '') ||
                    'user';

                  return (
                    <div
                      key={member.id}
                      onClick={() => handleToggleMember(member.id)}
                      className={cn(
                        'flex items-center justify-between gap-2.5 px-3 py-2 rounded-lg border transition-all cursor-pointer select-none',
                        isSelected
                          ? 'border-primary bg-primary/5 ring-1 ring-primary/20 shadow-xs'
                          : 'border-border bg-card hover:border-muted-foreground/30 hover:bg-muted/20'
                      )}
                    >
                      <div className="min-w-0 pr-1">
                        <p className="text-xs font-semibold text-foreground truncate">
                          {member.name}
                        </p>
                        <p className="text-[11px] text-muted-foreground truncate">
                          @{username} · {ROLE_LABELS[member.role] || member.role}
                        </p>
                      </div>

                      <div
                        className={cn(
                          'size-[18px] rounded-full flex items-center justify-center shrink-0 transition-colors',
                          isSelected
                            ? 'bg-primary text-primary-foreground'
                            : 'border border-border bg-background'
                        )}
                      >
                        {isSelected && <CheckIcon className="size-3 stroke-[2.5]" />}
                      </div>
                    </div>
                  );
                })}
              </div>

              {staff.length > 6 && (
                <div className="mt-3 text-center">
                  <button
                    type="button"
                    onClick={() => setShowAllMembers((prev) => !prev)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold text-primary hover:bg-primary/10 transition-colors border border-primary/20 cursor-pointer"
                  >
                    <span>
                      {showAllMembers
                        ? 'Show Less'
                        : `Show More (${staff.length - 6} more)`}
                    </span>
                    <ChevronDownIcon
                      className={cn(
                        'size-3.5 transition-transform duration-200',
                        showAllMembers && 'rotate-180'
                      )}
                    />
                  </button>
                </div>
              )}
            </div>
          </div>
        </Card>

        {/* 4. Schedule Card */}
        <Card
          title={<span className="text-sm font-semibold text-foreground">Schedule</span>}
          subtitle={
            existingProject
              ? 'Break the project into phases and set their dates if you know them.'
              : 'Break the project into phases. Agency, payment and dates are optional.'
          }
        >
          <div className="space-y-4">
            <div className="rounded-lg border border-border overflow-hidden bg-card">
              <div className="overflow-x-auto">
                <table className={cn('w-full text-left border-collapse text-xs', !editProjectId && 'min-w-[860px]')}>
                  <colgroup>
                    <col />
                    {!editProjectId && <col className="w-56" />}
                    {!editProjectId && canSetPayment && <col className="w-36" />}
                    <col className="w-40" />
                    <col className="w-40" />
                    <col className="w-20" />
                  </colgroup>
                  <thead className="bg-muted/40 border-b border-border">
                    <tr>
                      <th className="py-2.5 px-3 font-semibold text-muted-foreground uppercase tracking-wider text-[11px]">
                        PHASE
                      </th>
                      {!editProjectId && (
                        <th className="py-2.5 px-3 font-semibold text-muted-foreground uppercase tracking-wider text-[11px]">AGENCY</th>
                      )}
                      {!editProjectId && canSetPayment && (
                        <th className="py-2.5 px-3 font-semibold text-muted-foreground uppercase tracking-wider text-[11px]">PAYMENT (₹)</th>
                      )}
                      <th className="py-2.5 px-3 font-semibold text-muted-foreground uppercase tracking-wider text-[11px]">
                        STARTS
                      </th>
                      <th className="py-2.5 px-3 font-semibold text-muted-foreground uppercase tracking-wider text-[11px]">
                        ENDS
                      </th>
                      <th className="py-2.5 px-2"></th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border/60">
                    {phases.map((phase, idx) => (
                      <tr key={phase.id || idx} className="hover:bg-muted/20 transition-colors">
                        <td className="py-2 px-3">
                          <div className="flex items-center gap-2">
                            {/* numbered by position: moving a phase renumbers it */}
                            <span className="grid size-6 shrink-0 place-items-center rounded-full bg-secondary font-mono text-[11px] font-bold text-foreground">
                              {idx + 1}
                            </span>
                            <input
                              type="text"
                              value={phase.name}
                              onChange={(e) =>
                                handleUpdatePhase(idx, 'name', e.target.value)
                              }
                              className="w-full bg-transparent border border-transparent hover:border-border/60 focus:border-border font-medium text-foreground text-xs focus:ring-0 focus:outline-none focus:bg-muted/40 px-2 py-1 rounded transition-colors"
                              placeholder="Phase name"
                            />
                          </div>
                        </td>
                        {!editProjectId && (
                          <td className="py-2 px-3">
                            <SelectField
                              aria-label={`Agency for ${phase.name}`}
                              value={phase.agencyId || ''}
                              onChange={(e) => handleUpdatePhase(idx, 'agencyId', e.target.value)}
                              className="w-full"
                            >
                              <option value="">Not assigned</option>
                              <option value="internal">Internal Site Crew</option>
                              {agenciesForStage(agencies, phase.name, phase.agencyId).map((a) => (
                                <option key={a.id} value={a.id}>{a.name}</option>
                              ))}
                              {agenciesForStage(agencies, phase.name, phase.agencyId).length === 0 && (
                                <option value="none" disabled>No agency has this trade yet</option>
                              )}
                            </SelectField>
                          </td>
                        )}
                        {!editProjectId && canSetPayment && (
                          <td className="py-2 px-3">
                            <MoneyInput
                              aria-label={`Payment for ${phase.name}`}
                              placeholder="Optional"
                              value={phase.agencyAmount || ''}
                              onChange={(e) => handleUpdatePhase(idx, 'agencyAmount', e.target.value)}
                            />
                          </td>
                        )}
                        <td className="py-2 px-3">
                          <DateInput
                           
                            value={phase.startDate}
                            onChange={(e) =>
                              handleUpdatePhase(idx, 'startDate', e.target.value)
                            }
                            className="w-full"
                          />
                        </td>
                        <td className="py-2 px-3">
                          <DateInput
                           
                            value={phase.endDate}
                            onChange={(e) =>
                              handleUpdatePhase(idx, 'endDate', e.target.value)
                            }
                            className="w-full"
                          />
                        </td>
                        <td className="py-2 px-2 text-right whitespace-nowrap">
                          {!editProjectId && (
                            <button
                              type="button"
                              onClick={() => setDocumentsPhaseId(phase.id)}
                              className={cn(
                                'inline-flex items-center gap-0.5 p-1 rounded transition-colors cursor-pointer text-[11px] font-semibold',
                                phaseFiles[phase.id]?.length ? 'text-primary' : 'text-muted-foreground hover:text-primary'
                              )}
                              data-tooltip="Documents for this phase"
                              aria-label={`Documents for ${phase.name}`}
                            >
                              <PaperclipIcon className="size-4" />
                              {phaseFiles[phase.id]?.length > 0 && phaseFiles[phase.id].length}
                            </button>
                          )}
                          {!editProjectId && (
                            <button
                              type="button"
                              onClick={() => setViewingPhase(phase)}
                              className="text-muted-foreground hover:text-primary p-1 rounded transition-colors cursor-pointer"
                              title="View agency details"
                              aria-label={`View agency details of ${phase.name}`}
                            >
                              <EyeIcon className="size-4" />
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => handleRemovePhase(idx)}
                            className="text-muted-foreground hover:text-destructive p-1 rounded transition-colors cursor-pointer"
                            title="Remove phase"
                          >
                            <TrashIcon className="size-3.5" />
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="p-3 border-t border-border bg-muted/10 flex items-center justify-between">
                <button
                  type="button"
                  onClick={handleAddPhase}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-border bg-card hover:bg-muted text-xs font-semibold text-foreground transition-colors cursor-pointer shadow-2xs whitespace-nowrap"
                >
                  <PlusIcon className="size-3.5 shrink-0" />
                  <span>Add Phase</span>
                </button>
                {phases.length > 1 && (
                  <Button type="button" variant="outline" size="sm" leadingIcon="list" onClick={() => setIsReorderOpen(true)}>
                    Reorder Phases
                  </Button>
                )}
              </div>
            </div>
          </div>
        </Card>

        {/* Bottom Actions Bar */}
        <div className="flex flex-wrap items-center justify-end gap-3 pt-6 border-t border-border">
          <Button
            type="button"
            variant="danger"
            onClick={handleOpenDelete}
            disabled={isSubmitting || isDeleting}
          >
            <TrashIcon className="size-4 mr-1.5" />
            Delete Project
          </Button>
          <Button
            type="button"
            variant="outline"
            onClick={() => navigate('/projects?view=board')}
            disabled={isSubmitting || isDeleting}
          >
            Cancel
          </Button>
          <Button
            type="submit"
            variant="primary"
            loading={isSubmitting}
            disabled={isSubmitting || isDeleting}
          >
            {existingProject ? 'Save Changes' : 'Add Project'}
          </Button>
        </div>
      </form>

      <StageAgencyDetails
        stage={
          viewingPhase && {
            ...viewingPhase,
            totalAmount: viewingPhase.agencyAmount ? Number(viewingPhase.agencyAmount) : null,
          }
        }
        agencies={agencies}
        canSeeMoney={canSetPayment}
        onClose={() => setViewingPhase(null)}
      />

      <StageOrderModal
        isOpen={isReorderOpen}
        onClose={() => setIsReorderOpen(false)}
        title="Reorder phases"
        stages={phases.map((phase) => ({ ...phase, pendingDocuments: phaseFiles[phase.id] || [] }))}
        onSave={(ordered) => setPhases(ordered.map(({ pendingDocuments, order, ...phase }) => phase))}
      />

      <Modal
        isOpen={Boolean(documentsPhaseId)}
        onClose={() => setDocumentsPhaseId(null)}
        title={`Documents: ${phases.find((p) => p.id === documentsPhaseId)?.name || 'phase'}`}
        subtitle="Drawings, photos or PDFs that show what this phase needs. They are uploaded when the project is added."
        footer={
          <Button size="sm" onClick={() => setDocumentsPhaseId(null)}>
            Done
          </Button>
        }
      >
        {documentsPhaseId && (
          <StageDocuments
            pending={phaseFiles[documentsPhaseId] || []}
            onPendingChange={(files) => setPhaseFiles((prev) => ({ ...prev, [documentsPhaseId]: files }))}
          />
        )}
      </Modal>

      {/* Delete Project Modal */}
      <Modal
        isOpen={isDeleteModalOpen}
        onClose={() => !isDeleting && setIsDeleteModalOpen(false)}
        title="Delete Project"
        subtitle="Permanent deletion from all stages, tasks, DSR, and reports"
        size="md"
        footer={
          <div className="flex items-center justify-end gap-2.5">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setIsDeleteModalOpen(false)}
              disabled={isDeleting}
            >
              Cancel
            </Button>
            <Button
              type="button"
              variant="danger"
              size="sm"
              loading={isDeleting}
              disabled={isDeleting || (!existingProject && !selectedProjectIdToDelete)}
              onClick={handleConfirmDelete}
            >
              <TrashIcon className="size-3.5 mr-1" />
              Delete Permanently
            </Button>
          </div>
        }
      >
        <div className="space-y-4 py-2">
          {existingProject ? (
            <div className="space-y-3">
              <p className="text-xs text-foreground leading-relaxed">
                Are you sure you want to permanently delete{' '}
                <strong className="text-foreground font-bold">{existingProject.name}</strong>?
              </p>
              <div className="p-3 rounded-lg bg-destructive/10 border border-destructive/20 text-xs text-destructive space-y-1">
                <p className="font-semibold">⚠️ Irreversible System Deletion</p>
                <p>
                  This project will be deleted from everywhere — including all {existingProject.stages?.length || 12} fit-out stages,
                  associated site tasks, employee punches, DSR daily reports, and client records.
                </p>
              </div>
            </div>
          ) : (
            <div className="space-y-3">
              {allProjects.length > 0 ? (
                <>
                  <p className="text-xs text-muted-foreground">
                    Select the project you wish to delete permanently from the system:
                  </p>
                  <Select
                    label="Project to Delete"
                    value={selectedProjectIdToDelete}
                    onChange={(e) => setSelectedProjectIdToDelete(e.target ? e.target.value : e)}
                    options={allProjects.map((p) => ({
                      value: p.id,
                      label: `${p.name} (${p.clientName || 'Private'})`,
                    }))}
                  />
                  <div className="p-3 rounded-lg bg-destructive/10 border border-destructive/20 text-xs text-destructive space-y-1">
                    <p className="font-semibold">⚠️ Irreversible System Deletion</p>
                    <p>
                      The selected project will be deleted from everywhere — including all fit-out stages, tasks,
                      attendance assignments, and daily site reports.
                    </p>
                  </div>
                </>
              ) : (
                <div className="space-y-3">
                  <p className="text-xs text-muted-foreground">
                    No saved projects currently exist in the system to delete.
                  </p>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => {
                      setIsDeleteModalOpen(false);
                      navigate('/projects?view=board');
                    }}
                  >
                    Discard Form Draft
                  </Button>
                </div>
              )}
            </div>
          )}
        </div>
      </Modal>
    </div>
  );
}
