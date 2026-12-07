# Design System: Aesthetic Interiors OMS

How the Aesthetic Interiors Operations Management System looks, feels and is built. Read this before adding or editing any page, component or style, so every screen (owner, manager, supervisor, worker, client) stays the same.

Last updated: 2026-12-03. Where this file and the code disagree, the code (`src/index.css`, `tailwind.config.js`) wins; fix this file.

---

## 1. Project at a glance

| | |
|---|---|
| Product | Operations management for an interior design studio: clients, projects and stages, estimates, payments, agencies, tasks, daily site reports (DSR), attendance, leave, payroll, expenses, incentives, approvals, reports, website leads, client portal. |
| Frontend | React 18, Vite, Tailwind CSS 3.4, react-router-dom v6, PWA (installable). Folder `ae-oms-fe`. |
| Backend | Django 6, Django REST Framework, Simple JWT, PostgreSQL (Docker, port 5435). Folder `ae-oms-be`. |
| API | `/api/v1/...`, every response is `{ success, message, data, errors }`. Vite proxies `/api` to `127.0.0.1:8000`. |
| Roles | Owner (admin), Manager, Supervisor, Worker, Client, plus custom roles built from permissions. |
| UI library | BefUI (https://befui.vercel.app, spec: https://befui.vercel.app/llms.txt). No other component library. |

### Running it

```powershell
# backend
cd ae-oms-be ; .\venv\Scripts\python.exe manage.py runserver
# frontend (restart it after changing tailwind.config.js)
cd ae-oms-fe ; npm run dev
npm run build   # must exit 0 before anything is merged
```

`.env`: `VITE_DEBUG=false` talks to the real backend. `VITE_DEBUG=true` runs on mock data in `src/data/*` with no backend.

---

## 2. Principles

1. **Quiet by default.** White cards on a light grey page, hairline borders, soft shadows, one blue accent. Project data is the loudest thing on screen.
2. **One variable rebrands everything.** Colours are CSS variables in `src/index.css`, exposed through `tailwind.config.js`. Never write a hex value in a component.
3. **Compact.** Cards stay small; do not enlarge them. Dense tables, 13 px body text in tables, 36 px controls.
4. **Never remove a section** (birthdays, employees, leave, holidays, and so on) without asking.
5. **Same on every role.** A role only changes which menu items and actions appear, never the look.
6. **Motion explains.** Drawers slide, toasts fade, bars fill once. Everything respects `prefers-reduced-motion`.
7. **Real states.** Every list has loading (skeleton), empty and error states; every control has hover, focus, disabled and loading.
8. **Phones count.** Workers and supervisors use phones on site: 44 px touch targets, bottom navigation below 1024 px.

---

## 3. Colour

Tokens live under `:root, .light` and `.dark` in `src/index.css`. Use the Tailwind names (`bg-card`, `text-muted-foreground`, `border-border`, `bg-primary`, `ring-ring`, `bg-brand-50`, ...).

| Token | Light | Use |
|---|---|---|
| `--background` | `#f8f9fa` (grey) | Page background (with a faint blue glow, class `app-wash`) |
| `--card` | `#ffffff` | Cards, panels, drawers, modals |
| `--foreground` | `#0f172a` | Text |
| `--muted-foreground` | `#64748b` | Secondary text, labels |
| `--primary` | `#2563eb` | Buttons, active menu, links, progress |
| `--primary-bright` / `--primary-light` | `#2f6fee` / `#3b82f6` | Gradient ends, focus ring |
| `--accent` / `--tint` | `#eff6ff` | Selected rows, soft highlights |
| `--accent-foreground` | `#1d4ed8` | Text on accent |
| `--border` / `--input` | `#e2e8f0` | Borders |
| `--destructive` / `--success` / `--warning` / `--info` | `#e11d48` / `#059669` / `#d97706` / `#2563eb` | Status only |

- `brand-50 ... brand-900` is the Tailwind blue scale (`brand-600` = primary).
- Status colours (green, amber, red, blue, plus purple on a few chips) are for state, never decoration. Always pair colour with text or an icon.
- Dark mode uses slate tones (`#0a0c10`, `#0f1218`), never pure black.
- Tailwind opacity modifiers work on tokens (`bg-primary/10`) through the `tone()` helper in `tailwind.config.js`.

### Brand effects (in `src/index.css`)

| Class | What it does |
|---|---|
| `.surface-brand` | Blue gradient fill: the first stat card, primary buttons, brand squares |
| `.app-wash` | The grey page with a soft blue glow |
| `.soft-card` | Card with the soft blue shadow (`--shadow-soft`) |
| `.rise` | Children fade and rise in on page load |
| `[data-stat-card]` | Stat cards; the first in a group is filled blue |
| `.font-mono` | Tabular numbers (Onest, so no font switch) |

---

## 4. Typography

- **Font: Onest** everywhere, including monospace (same as befui.vercel.app). Fallback: system sans.
- Default text 14 px (`text-sm`); table cells 13 px; helper text 12 px; badges and tracked table headings 10-11 px.
- Page title `text-2xl font-semibold tracking-tight`; card title `text-base font-semibold`; drawer/modal title `text-base font-semibold`.
- Use `tabular-nums` for money, dates, hours and counts.
- Weights: 400 body, 500 labels and controls, 600 headings.

---

## 5. Shape, space, size

- Radius `8px` (`rounded-lg`) for controls; `rounded-xl`/`rounded-2xl` for cards, drawers, modals; `rounded-full` for avatars and pills.
- 4 px grid. Card padding `p-4`; page gutters `px-4` mobile, `px-6` desktop.
- Control height 36 px (`--control-h`), compact 32 px, mobile touch target 44 px.
- Money and number fields clamp digits (`maxDigits`) so large amounts never hide behind the box.

---

## 6. App shell and navigation

- `components/layout/AppShell.jsx`: floating rounded sidebar on `lg`, slide-over below; top bar with search (Ctrl+K), notifications, account menu; `BottomNav` on phones. Only the content pane scrolls.
- Menu comes from `config/navigation.js`, filtered by permission. Groups: Overview, Projects & Clients, Finance & HR, Settings.
- The page is keyed by its path, so leaving a page resets it. **Clicking the menu item you are already on does nothing** (no reload, no re-fetch).
- Permissions: `config/permissions.js`, `PermissionGate`, `usePermission`. The owner has every permission.

---

## 7. Components (`src/components/ui`)

Every component is a BefUI component (copied as `befui-*.tsx`) or a thin wrapper that keeps the project's older prop names. Import wrappers, not the raw `befui-*` files.

| Need | Use |
|---|---|
| Page heading | `PageHeader` |
| Figure card | `StatCard` (first of a group is blue) |
| Panel | `Card` |
| Table | `Table` (`columns`, `keyField`, `pagination`) with `Pagination` (BefUI) |
| Tabs | `Tabs` |
| Buttons | `Button` (`variant` primary/outline/ghost/destructive, `size` xs/sm/md, `leadingIcon`, `loading`), `IconButton` |
| Text, number, money, date, time | `Input`, `NumberInput`, `MoneyInput`, `StepperInput`, `DateInput`/`DatePicker`, `TimeInput`/`TimePicker`, `Textarea` |
| Choices | `Select`, `SelectField`, `MultiSelect`, `Checkbox`, `Radio`, `Switch`, `StarRating` |
| Label + error wrapper | `FormField` |
| Search | `SearchInput` |
| Upload | `FileDrop`, `FileInput` |
| Status | `Badge`, `StatusBadge`, `Tag`, `Alert`, `Toast` (`ToastContext`) |
| Loading / empty | `Skeleton`, `Spinner`, `EmptyState` |
| Overlays | `Modal`, `Drawer`, `ConfirmDialog`, `Dropdown`, `Tooltip` |
| People | `Avatar` |
| Charts | `charts.tsx`, `ProgressBar`, project capsule chart (`domain/dashboard/ProjectStems`) |
| Boards | `kanban.tsx` (the only board component) |
| Icons | `icons.tsx` only (24 px grid, 1.75 stroke, `currentColor`). Never install an icon package. |

Rules: merge classes with `cn()` from `lib/utils`; controlled inputs; no ad-hoc copies of an existing component; no raw hex.

---

## 8. Pop-ups: when to use which

| Use a **Drawer** (half page, from the right) | Use a **Modal** (centred) |
|---|---|
| Viewing details of a record: agency, approval, attendance record and request, DSR entry, expense claim, salary advance, leave request, user profile, lead, receipt, payslip | Add / edit forms, confirmations, image previews and galleries, short pickers (Work Stages, Active Projects, Associated Sites, Holidays, password dialogs) |

- `<Drawer size="half">`: 50 % of the screen on desktop (min 28 rem, max 44 rem), full width on phones; slides in from the right in about 0.3 s over a fading dark backdrop (`.drawer-panel-right`, `.drawer-backdrop` in `index.css`).
- It is drawn through a portal on `document.body`, so a parent's transform or overflow cannot shift it.
- Takes the same props as `Modal` (`title`, `subtitle`, `badge`, `footer`, `bodyClassName`). Footer holds Close plus the main action.
- Esc and a click on the backdrop close it.
- Sizes: `sm`, `md`, `lg`, `half`.

---

## 9. Screens and patterns

- **Dashboard** (`DashboardPage.jsx`, `domain/PersonalDashboard.jsx`): greeting, blue stat cards, project capsule chart, holiday spotlight, workforce overview, upcoming birthdays, leave. Locked: do not restructure without being asked.
- **List pages** (clients, projects, agencies, tasks, expenses, leads): `PageHeader` + stat cards + filter row (`SearchInput`, `Select`) + `Table` with pagination; row actions are icon buttons (view = drawer, edit = modal or form page).
- **Forms**: `FormField` + BefUI inputs, no placeholder text in the Add User form except the password field; money and numbers use the clamped inputs.
- **Roles page** (`NewRolePage.jsx`): the model for a clean page: details in one row, permission cards flowing in columns, sticky action bar, no hover text.
- **Client portal** (client role): own projects, payments, site updates feed with photos.
- **Login** (`LoginPage.jsx`): split screen. Left: blue brand panel with a tilting 3D scene (glass card with the sketched room, floating project and palette cards, turning material cube, blueprint grid), headline and chips. Right: sign-in card (name or email, password, remember me, gradient button). Phones show only the card.

---

## 10. Motion

| Context | Timing |
|---|---|
| Hover, focus, press | 150 ms ease |
| Dropdowns, popovers, toasts | 150-250 ms ease-out |
| Drawers | 320 ms `cubic-bezier(0.22, 1, 0.36, 1)` |
| Progress bars, chart reveals | 700 ms ease-out, once |
| Page load | `.rise` fade-up |
| Login scene | floating cards (6-8 s loop), cube (16 s), pointer tilt; all off under `prefers-reduced-motion` |

Keyframes that must work without restarting Vite go in `src/index.css`; ones in `tailwind.config.js` need a dev-server restart.

---

## 11. Code layout (frontend)

```
src/
  components/ui/       BefUI components and wrappers
  components/domain/   feature pieces (ProjectCard, StageTimeline, HolidaySpotlight, ...)
  components/layout/   AppShell, Sidebar, Topbar, BottomNav, CommandPalette
  pages/               one file per screen
  services/            one file per API area (apiClient.js adds the JWT and unwraps the envelope)
  context/             AuthContext, ToastContext
  hooks/               usePermission, usePagination, useQuery, ...
  config/              navigation, permissions, roles, env
  data/                mock data, used only when VITE_DEBUG=true
  index.css            tokens and shared classes
```

Backend apps (`ae-oms-be`): accounts, agencies, approvals, attendance, clients, core (soft-delete base), dashboard, dsr, estimates, expenses, holidays, incentives, leads, leave, notifications, payments, payroll, portal, projects, reports, tasks. Business tables soft-delete (`is_deleted`); `Model.all_objects` includes deleted rows.

---

## 12. Rules for anyone (or any AI) changing the UI

1. BefUI only; fetch missing components from `https://raw.githubusercontent.com/RandomKid24/befui/main/public/r/<name>.json`.
2. Tokens only, no hex; icons only from `icons.tsx`.
3. Keep cards compact and never delete a section without asking.
4. Apply every UI change to all roles.
5. Detail view = Drawer; form or confirm = Modal.
6. Reuse `StatCard`, `Card`, `PageHeader`, `Table`; do not make a second version of anything.
7. `npm run build` must exit 0.

---

## 13. Clean hand-over (removing demo data)

Demo accounts and sample records come from `seed_demo`, `seed_mock_data`, `seed_payslips`. To give the client an empty system run the backend command `clear_mock_data` (see `ae-oms-be/accounts/management/commands/clear_mock_data.py`): it is a dry run until `--yes` is added, keeps roles and settings, and needs an owner account to keep or create. Take a database backup first.
