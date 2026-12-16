import React, { useState, useEffect, useRef } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { authService } from '../services/authService';
import Icon from '../components/ui/Icon';
import Alert from '../components/ui/Alert';
import Checkbox from '../components/ui/Checkbox';
import Spinner from '../components/ui/Spinner';
import { validateEmail } from '../utils/validators';
import Input from '../components/ui/Input';
import { InstallAppButton } from '../components/common/InstallApp';

export function LoginPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const { login, isAuthenticated } = useAuth();
  const toast = useToast();

  const [usernameOrEmail, setUsernameOrEmail] = useState('');
  const [password, setPassword] = useState('');
  const [rememberMe, setRememberMe] = useState(false);
  const [loading, setLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');
  const [validationErrors, setValidationErrors] = useState({});

  // If already authenticated, redirect appropriately
  useEffect(() => {
    if (isAuthenticated) {
      navigate('/', { replace: true });
    }
  }, [isAuthenticated, navigate]);

  // Load remembered username/email if saved previously
  useEffect(() => {
    const saved = authService.getRememberedEmail();
    if (saved) {
      setUsernameOrEmail(saved);
      setRememberMe(true);
    }
  }, []);

  const validate = () => {
    const errors = {};
    const identifier = usernameOrEmail.trim();
    if (!identifier) {
      errors.usernameOrEmail = 'Please enter your full name or email';
    } else if (identifier.includes('@')) {
      const emailErr = validateEmail(identifier);
      if (emailErr) {
        errors.usernameOrEmail = emailErr;
      }
    }
    if (!password) {
      errors.password = 'Please enter your password';
    } else if (password.length < 3) {
      errors.password = 'Password must be at least 3 characters';
    }
    setValidationErrors(errors);
    return Object.keys(errors).length === 0;
  };

  const handleLoginSuccess = (user) => {
    toast.success(`Welcome back, ${user.name}`);
    const destination = location.state?.from?.pathname || '/';
    navigate(destination, { replace: true });
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setErrorMessage('');

    if (!validate()) {
      return;
    }

    setLoading(true);

    try {
      const user = await login(usernameOrEmail, password, rememberMe);
      handleLoginSuccess(user);
    } catch (err) {
      setErrorMessage(
        err.message || 'Authentication failed. Please verify your credentials.'
      );
    } finally {
      setLoading(false);
    }
  };

  const hour = new Date().getHours();
  const greeting = hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening';

  return (
    <div className="app-wash min-h-screen w-full bg-background text-foreground antialiased selection:bg-primary selection:text-primary-foreground lg:grid lg:grid-cols-[1.05fr_1fr]">
      {/* Studio side: a drawn living room on the brand blue */}
      <aside className="surface-brand relative hidden overflow-hidden text-primary-foreground lg:flex lg:flex-col lg:justify-between lg:p-10 xl:p-14">
        <div className="pointer-events-none absolute inset-0 opacity-[0.12]" aria-hidden="true" style={{ backgroundImage: 'linear-gradient(rgb(255 255 255 / .6) 1px, transparent 1px), linear-gradient(90deg, rgb(255 255 255 / .6) 1px, transparent 1px)', backgroundSize: '44px 44px', maskImage: 'radial-gradient(ellipse at 50% 40%, #000 30%, transparent 75%)', WebkitMaskImage: 'radial-gradient(ellipse at 50% 40%, #000 30%, transparent 75%)' }} />
        <div className="login-drift-a pointer-events-none absolute -right-24 -top-24 size-96 rounded-full bg-sky-300/25 blur-3xl" aria-hidden="true" />
        <div className="login-drift-b pointer-events-none absolute -bottom-32 -left-20 size-[26rem] rounded-full bg-indigo-300/20 blur-3xl" aria-hidden="true" />
        <div className="pointer-events-none absolute -right-24 -top-24 size-80 rounded-full bg-white/10" aria-hidden="true" />
        {[['12%', '22%', '0s'], ['84%', '18%', '1s'], ['72%', '58%', '2s'], ['8%', '66%', '.5s'], ['90%', '80%', '1.5s']].map(([l, t, d]) => (
          <span key={l + t} className="login-twinkle pointer-events-none absolute size-1.5 rounded-full bg-white" style={{ left: l, top: t, animationDelay: d }} aria-hidden="true" />
        ))}

        <div className="relative flex items-center gap-2.5">
          <span className="grid size-10 place-items-center rounded-xl bg-white/15 ring-1 ring-white/25">
            <Icon name="paintbrush" size={20} className="text-primary-foreground" />
          </span>
          <div className="leading-tight">
            <div className="text-sm font-semibold">Aesthetic Interiors</div>
            <div className="text-[11px] text-primary-foreground/70">Operations Management</div>
          </div>
        </div>

        <div className="relative">
          <LoginScene />
          <h2 className="mt-5 max-w-md text-3xl font-semibold leading-tight tracking-tight xl:text-4xl">
            Every room starts with a plan.
          </h2>
          <p className="mt-3 max-w-md text-sm leading-relaxed text-primary-foreground/80">
            Sites, teams, estimates and payments for each project, kept together from the first sketch to the final handover.
          </p>
          <ul className="mt-6 grid grid-cols-2 gap-2.5 xl:grid-cols-4">
            {[['hammer', 'Site updates'], ['wallet', 'Budget & payments'], ['clipboard', 'Daily reports'], ['users', 'Client handover']].map(([icon, label]) => (
              <li key={label} className="flex items-center gap-2 rounded-xl bg-white/12 px-3 py-2.5 text-[11px] font-medium ring-1 ring-white/20 backdrop-blur-sm transition-colors hover:bg-white/20">
                <Icon name={icon} size={15} className="shrink-0 text-white" />
                <span className="leading-tight">{label}</span>
              </li>
            ))}
          </ul>
        </div>
      </aside>

      {/* Sign-in side */}
      <main className="relative flex min-h-screen flex-col overflow-hidden bg-gradient-to-br from-background via-background to-brand-50/70">
        {/* blueprint backdrop: fine grid, faint floor plan and soft blue glows */}
        <div className="pointer-events-none absolute inset-0" aria-hidden="true" style={{ backgroundImage: 'linear-gradient(rgb(37 99 235 / .06) 1px, transparent 1px), linear-gradient(90deg, rgb(37 99 235 / .06) 1px, transparent 1px)', backgroundSize: '32px 32px', maskImage: 'radial-gradient(ellipse at 50% 45%, #000 25%, transparent 80%)', WebkitMaskImage: 'radial-gradient(ellipse at 50% 45%, #000 25%, transparent 80%)' }} />
        {/* the same living-room drawing as inside the app (index.css → .room-backdrop), along the bottom */}
        <div className="room-backdrop room-panel pointer-events-none fixed inset-y-0 right-0 w-full lg:w-[calc(100%/2.05)]" aria-hidden="true" />
        <FloorPlanSketch className="pointer-events-none absolute -left-24 -top-16 w-[26rem] rotate-180 text-primary/[0.08]" />
        <div className="login-drift-a pointer-events-none absolute -right-20 -top-20 size-96 rounded-full bg-primary/15 blur-3xl" aria-hidden="true" />
        <div className="login-drift-b pointer-events-none absolute -bottom-24 -left-16 size-80 rounded-full bg-sky-300/30 blur-3xl" aria-hidden="true" />

        <div className="relative z-10 flex flex-1 items-center justify-center p-4 sm:p-8">
        <div className="relative w-full max-w-[420px]">
          <div className="mb-6 flex items-center gap-2.5 lg:hidden">
            <span className="surface-brand grid size-10 place-items-center rounded-xl text-primary-foreground shadow-sm">
              <Icon name="paintbrush" size={20} className="text-primary-foreground" />
            </span>
            <div className="leading-tight">
              <div className="text-sm font-semibold text-foreground">Aesthetic Interiors</div>
              <div className="text-[11px] text-muted-foreground">Operations Management</div>
            </div>
          </div>

          {/* soft blue halo behind the card */}
          <div className="login-glow pointer-events-none absolute -inset-6 rounded-[2rem] bg-gradient-to-br from-primary/20 via-sky-300/15 to-transparent blur-2xl" aria-hidden="true" />
          <div className="soft-card login-rise relative overflow-hidden rounded-2xl border border-border bg-card/95 p-7 shadow-[0_30px_60px_-30px_rgb(37_99_235/0.35)] backdrop-blur sm:p-8">
            <div className="mb-6">
              <div className="mb-4 flex items-center justify-between">
                <span className="surface-brand grid size-11 place-items-center rounded-xl text-primary-foreground shadow-[0_10px_20px_-8px_rgb(37_99_235/0.6)]">
                  <Icon name="paintbrush" size={20} />
                </span>
                <span className="inline-flex items-center gap-1.5 rounded-full bg-brand-50 px-2.5 py-1 text-[11px] font-semibold text-primary ring-1 ring-primary/10">
                  <Icon name="sparkles" size={12} />
                  {greeting}
                </span>
              </div>
              <h1 className="text-2xl font-semibold tracking-tight text-foreground">Welcome back</h1>
              <p className="mt-1 text-xs text-muted-foreground">
                Sign in to your studio workspace: projects, sites and team in one place.
              </p>
            </div>

            {errorMessage && (
              <Alert type="danger" className="mb-4 text-xs">
                {errorMessage}
              </Alert>
            )}

            <form onSubmit={handleSubmit} className="space-y-4" noValidate>
              <Input
                label="Full Name or Email"
                required
                leadingIcon="user"
                autoComplete="username"
                value={usernameOrEmail}
                onChange={(e) => {
                  setUsernameOrEmail(e.target.value);
                  if (validationErrors.usernameOrEmail) {
                    setValidationErrors((prev) => ({ ...prev, usernameOrEmail: '' }));
                  }
                }}
                placeholder="Enter your full name or email"
                disabled={loading}
                error={validationErrors.usernameOrEmail}
                className="h-10"
              />

              <Input
                label="Password"
                required
                leadingIcon="lock"
                type="password"
                autoComplete="current-password"
                value={password}
                onChange={(e) => {
                  setPassword(e.target.value);
                  if (validationErrors.password) {
                    setValidationErrors((prev) => ({ ...prev, password: '' }));
                  }
                }}
                placeholder="Enter password"
                disabled={loading}
                error={validationErrors.password}
                className="h-10"
              />

              <div className="flex items-center justify-between pt-0.5">
                <Checkbox
                  label={<span className="text-xs font-normal text-muted-foreground">Remember me on this device</span>}
                  checked={rememberMe}
                  onChange={(e) => setRememberMe(e.target.checked)}
                  disabled={loading}
                />
                <button
                  type="button"
                  onClick={() => toast.info('Ask your studio admin to reset your password.')}
                  className="cursor-pointer text-xs font-medium text-primary transition-colors hover:text-brand-700 hover:underline"
                >
                  Forgot password?
                </button>
              </div>

              <button
                type="submit"
                disabled={loading}
                className="login-btn surface-brand group relative mt-2 flex h-10 overflow-hidden w-full cursor-pointer items-center justify-center gap-2 rounded-xl text-sm font-medium text-primary-foreground shadow-sm transition-opacity hover:opacity-95 active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-70"
              >
                {loading ? (
                  <>
                    <Spinner className="mr-2" />
                    <span>Signing In...</span>
                  </>
                ) : (
                  <>
                    <span>Sign In</span>
                    <Icon name="arrow-right" size={15} className="transition-transform duration-200 group-hover:translate-x-1" />
                  </>
                )}
              </button>
            </form>

            <InstallAppButton className="mt-3 h-10 w-full rounded-xl" />

          </div>

        </div>
        </div>

      </main>
    </div>
  );
}

/** A faint architect's floor plan, drawn in currentColor, used as a backdrop on the sign-in side. */
function FloorPlanSketch({ className }) {
  return (
    <svg viewBox="0 -30 400 330" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" className={className} aria-hidden="true">
      <rect x="10" y="10" width="380" height="280" strokeWidth="4" />
      <path d="M170 10v110M170 160v130M10 150h100M140 150h30M170 190h120M330 190h60M290 10v90M290 130v60" strokeWidth="3" />
      <path d="M110 150a30 30 0 0 1 30 -30M290 100a30 30 0 0 1 30 30M170 120a40 40 0 0 1 40 40" strokeDasharray="4 4" />
      <rect x="30" y="30" width="110" height="80" rx="6" />
      <rect x="40" y="40" width="40" height="60" rx="4" />
      <rect x="190" y="30" width="80" height="50" rx="4" />
      <circle cx="230" cy="130" r="22" />
      <path d="M200 220h70v50h-70zM205 225h25v40" />
      <rect x="310" y="30" width="60" height="40" rx="4" />
      <path d="M30 180h60v90H30zM30 200h60" />
      <path d="M310 220h60v50h-60z" />
      <circle cx="340" cy="245" r="10" />
      <path d="M10 -6v-8M390 -6v-8M10 -10h380" strokeWidth="1" />
      <text x="200" y="-16" fontSize="10" textAnchor="middle" fill="currentColor" stroke="none">12.4 m</text>
    </svg>
  );
}

/* ---------- live isometric spaces that restyle themselves: living room, bedroom, kitchen, dining, study, 1 BHK flat ---------- */

const STYLES = [
  { name: 'Scandinavian', wall: '#f1ece4', floor: '#d8b78e', sofa: '#9fb6a6', rug: '#e9e4da', curtain: '#f6f1e7', accent: '#e2a76f', wood: '#c99a68', art: ['#9fb6a6', '#e2a76f', '#f6f1e7'], names: { wall: 'Cream', floor: 'Oak', main: 'Sage', curtain: 'Linen', accent: 'Amber', wood: 'Pine', rug: 'Ivory' }, open: true, lamp: false },
  { name: 'Coastal Blue', wall: '#cfe0f7', floor: '#e4cfa8', sofa: '#3b6fd8', rug: '#f3f1ea', curtain: '#ffffff', accent: '#fbbf24', wood: '#b88a5a', art: ['#2563eb', '#fbbf24', '#ffffff'], names: { wall: 'Sky', floor: 'Sand', main: 'Cobalt', curtain: 'White', accent: 'Gold', wood: 'Teak', rug: 'Pearl' }, open: false, lamp: false },
  { name: 'Warm Terracotta', wall: '#e9c3a7', floor: '#8a5a3b', sofa: '#c26a4a', rug: '#f2e4cf', curtain: '#f0d9bf', accent: '#355e5b', wood: '#7a4b2d', art: ['#c26a4a', '#355e5b', '#f2e4cf'], names: { wall: 'Clay', floor: 'Walnut', main: 'Rust', curtain: 'Sand', accent: 'Teal', wood: 'Mahogany', rug: 'Cream' }, open: true, lamp: false },
  { name: 'Midnight Luxe', wall: '#33415f', floor: '#5b4636', sofa: '#c9a24a', rug: '#4b5b7d', curtain: '#94a3b8', accent: '#f59e0b', wood: '#3b2d22', art: ['#c9a24a', '#94a3b8', '#1f2937'], names: { wall: 'Navy', floor: 'Walnut', main: 'Gold', curtain: 'Steel', accent: 'Amber', wood: 'Ebony', rug: 'Slate' }, open: false, lamp: true },
  { name: 'Sage Calm', wall: '#dfe9dc', floor: '#cdb48a', sofa: '#f3efe6', rug: '#b7cbb8', curtain: '#7f9e87', accent: '#d98f5a', wood: '#b8946a', art: ['#7f9e87', '#d98f5a', '#f3efe6'], names: { wall: 'Mist', floor: 'Birch', main: 'Ivory', curtain: 'Sage', accent: 'Peach', wood: 'Ash', rug: 'Moss' }, open: true, lamp: false },
];

const KX = 19.05;
const KY = 11;
const KZ = 22;
// the footprint and height of the space being drawn (set by <Space> before it draws): changes the room's shape
const GEO = { ax: 1, ay: 1, az: 1 };
const px = (x, y, z) => [240 + (GEO.ax * x - GEO.ay * y) * KX, 150 + (GEO.ax * x + GEO.ay * y) * KY - z * KZ * GEO.az];
const poly = (corners) => corners.map(([x, y, z]) => px(x, y, z).join(',')).join(' ');
const fade = { transition: 'fill 900ms ease, opacity 900ms ease' };
const wallMatrix = (wall) => (wall === 'R'
  ? `matrix(${GEO.ax * KX} ${GEO.ax * KY} 0 ${-KZ * GEO.az} 240 150)`
  : `matrix(${-GEO.ay * KX} ${GEO.ay * KY} 0 ${-KZ * GEO.az} 240 150)`);
const FRAME = { fill: 'none', stroke: 'rgb(15 23 42 / .35)', strokeWidth: 1, vectorEffect: 'non-scaling-stroke' };

function shade(hex, k) {
  const n = parseInt(hex.slice(1), 16);
  const c = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => Math.max(0, Math.min(255, Math.round(v * k))));
  return `#${c.map((v) => v.toString(16).padStart(2, '0')).join('')}`;
}

/** A box: top, the face towards the lower left (+y) and the face towards the lower right (+x). */
function Box({ x, y, z = 0, dx, dy, dz, color }) {
  const x2 = x + dx;
  const y2 = y + dy;
  const z2 = z + dz;
  return (
    <g>
      <polygon points={poly([[x, y2, z], [x2, y2, z], [x2, y2, z2], [x, y2, z2]])} style={{ ...fade, fill: shade(color, 0.96) }} />
      <polygon points={poly([[x2, y, z], [x2, y2, z], [x2, y2, z2], [x2, y, z2]])} style={{ ...fade, fill: shade(color, 0.8) }} />
      <polygon points={poly([[x, y, z2], [x2, y, z2], [x2, y2, z2], [x, y2, z2]])} style={{ ...fade, fill: shade(color, 1.1) }} />
    </g>
  );
}

function Floor({ x, y, dx, dy, color, border }) {
  return <polygon points={poly([[x, y, 0], [x + dx, y, 0], [x + dx, y + dy, 0], [x, y + dy, 0]])} style={{ ...fade, fill: color }} fill={color} stroke={border || 'none'} strokeWidth="1.5" />;
}

function WallG({ wall, children }) {
  return <g transform={wallMatrix(wall)}>{children}</g>;
}

function Win({ wall, a, b, s }) {
  const w = b - a;
  const panel = (side) => ({
    fill: s.curtain,
    style: { ...fade, transform: `scaleX(${s.open ? 0.3 : 1})`, transformBox: 'fill-box', transformOrigin: side, transition: 'transform 1100ms cubic-bezier(0.22,1,0.36,1), fill 900ms ease' },
  });
  return (
    <WallG wall={wall}>
      <rect x={a} y="1.9" width={w} height="3.2" fill="url(#lv-sky)" style={{ ...fade, opacity: s.lamp ? 0.55 : 1 }} />
      <rect x={a} y="1.9" width={w} height="3.2" {...FRAME} />
      <path d={`M${a + w / 2} 1.9V5.1M${a} 3.5H${b}`} {...FRAME} />
      <rect x={a - 0.8} y="5.5" width={w + 1.6} height="0.14" fill="#475569" />
      <rect x={a - 0.5} y="1.4" width={w * 0.42 + 0.5} height="4.1" {...panel('left')} />
      <rect x={b - w * 0.42} y="1.4" width={w * 0.42 + 0.5} height="4.1" {...panel('right')} />
    </WallG>
  );
}

function ArtFrame({ wall, x, z = 2.8, w = 2.6, h = 2.2, s, v = 0 }) {
  return (
    <WallG wall={wall}>
      <rect x={x} y={z} width={w} height={h} fill="#ffffff" />
      {v === 0 ? (
        <>
          <polygon points={`${x + 0.25},${z + 0.25} ${x + w * 0.5},${z + h * 0.62} ${x + w * 0.75},${z + h * 0.3} ${x + w - 0.25},${z + h * 0.7} ${x + w - 0.25},${z + 0.25}`} style={{ ...fade, fill: s.art[0] }} />
          <circle cx={x + w * 0.72} cy={z + h * 0.78} r={Math.min(w, h) * 0.12} style={{ ...fade, fill: s.art[1] }} />
        </>
      ) : (
        <>
          <rect x={x + 0.2} y={z + 0.2} width={w * 0.5} height={h - 0.4} style={{ ...fade, fill: s.art[1] }} />
          <rect x={x + w * 0.5} y={z + 0.2} width={w * 0.5 - 0.2} height={(h - 0.4) / 2} style={{ ...fade, fill: s.art[2] }} />
          <rect x={x + w * 0.5} y={z + h / 2} width={w * 0.5 - 0.2} height={(h - 0.4) / 2} style={{ ...fade, fill: s.art[0] }} />
        </>
      )}
      <rect x={x} y={z} width={w} height={h} {...FRAME} />
    </WallG>
  );
}

function Lamp({ x, y, s, h = 4.4 }) {
  const [lx, ly] = px(x, y, h);
  const base = px(x, y, 0)[1];
  return (
    <g>
      <ellipse cx={lx} cy={base} rx="9" ry="4" fill="#0f172a" fillOpacity="0.25" />
      <path d={`M${lx} ${base} V${ly}`} stroke="#cbd5e1" strokeWidth="2.5" strokeLinecap="round" />
      <ellipse cx={lx} cy={ly - 14} rx="62" ry="62" fill="url(#lv-glow)" style={{ ...fade, opacity: s.lamp ? 1 : 0 }} />
      <polygon points={`${lx - 17},${ly} ${lx + 17},${ly} ${lx + 11},${ly - 26} ${lx - 11},${ly - 26}`} style={{ ...fade, fill: s.lamp ? '#fde68a' : s.accent }} />
    </g>
  );
}

function Plant({ x, y }) {
  const [a, b] = px(x + 0.45, y + 0.45, 1.1);
  return (
    <g>
      <Box x={x} y={y} dx={0.9} dy={0.9} dz={1.1} color="#f8fafc" />
      <g fill="#7cc79a">
        <ellipse cx={a - 12} cy={b - 16} rx="6" ry="15" transform={`rotate(-28 ${a - 12} ${b - 16})`} />
        <ellipse cx={a + 12} cy={b - 16} rx="6" ry="15" transform={`rotate(28 ${a + 12} ${b - 16})`} />
        <ellipse cx={a} cy={b - 22} rx="6" ry="18" fill="#5fb683" />
      </g>
    </g>
  );
}

function Pendant({ x, y, s }) {
  const [a, b] = px(x, y, 4.3);
  return (
    <g>
      <path d={`M${a} 0V${b}`} stroke="#64748b" strokeWidth="1.5" />
      <ellipse cx={a} cy={b + 6} rx="46" ry="30" fill="url(#lv-glow)" style={{ ...fade, opacity: s.lamp ? 0.9 : 0.35 }} />
      <path d={`M${a - 16} ${b + 10}c0-14 7-20 16-20s16 6 16 20z`} style={{ ...fade, fill: s.lamp ? '#fde68a' : s.accent }} />
    </g>
  );
}

/* ----- furnishing for each space ----- */

function Living({ s }) {
  return (
    <>
      <Floor x={2} y={3} dx={6.2} dy={5.6} color={s.rug} />
      <Box x={0} y={2.2} dx={0.9} dy={5.6} dz={1.4} color={s.wood} />
      <Box x={2.4} y={0.35} dx={5.2} dy={2} dz={0.9} color={s.sofa} />
      <Box x={2.4} y={0.35} dx={5.2} dy={0.65} z={0.9} dz={1.3} color={s.sofa} />
      <Box x={2.4} y={0.35} dx={0.6} dy={2} z={0.9} dz={0.6} color={s.sofa} />
      <Box x={7} y={0.35} dx={0.6} dy={2} z={0.9} dz={0.6} color={s.sofa} />
      <Box x={3.2} y={0.95} dx={1.7} dy={1.4} z={0.9} dz={0.3} color={shade(s.sofa, 1.08)} />
      <Box x={5.1} y={0.95} dx={1.7} dy={1.4} z={0.9} dz={0.3} color={shade(s.sofa, 1.08)} />
      <Box x={3.3} y={0.75} dx={0.9} dy={0.5} z={1.2} dz={0.8} color={s.accent} />
      <Box x={6} y={0.75} dx={0.9} dy={0.5} z={1.2} dz={0.8} color={s.accent} />
      <Lamp x={1} y={8.6} s={s} />
      <Plant x={8.6} y={0.5} />
      <Box x={4.2} y={4.4} dx={1.9} dy={1.5} dz={0.6} color={s.wood} />
      <Box x={4.5} y={4.7} dx={0.5} dy={0.5} z={0.6} dz={0.35} color={s.accent} />
      <Box x={7.8} y={3.9} dx={1.7} dy={1.9} dz={0.8} color={shade(s.sofa, 0.95)} />
      <Box x={9} y={3.9} dx={0.5} dy={1.9} z={0.8} dz={1.2} color={shade(s.sofa, 0.95)} />
    </>
  );
}

function Bedroom({ s }) {
  return (
    <>
      <Floor x={2.2} y={2.2} dx={5.8} dy={5.4} color={s.rug} />
      <Box x={2} y={0.3} dx={0.8} dy={0.9} dz={0.75} color={s.wood} />
      <Box x={3} y={0.5} dx={4} dy={3.4} dz={0.35} color={s.wood} />
      <Box x={3} y={0.15} dx={4} dy={0.4} dz={2.1} color={s.wood} />
      <Box x={3} y={0.5} dx={4} dy={3.4} z={0.35} dz={0.6} color="#f8fafc" />
      <Box x={3} y={1.8} dx={4} dy={2.1} z={0.95} dz={0.14} color={s.sofa} />
      <Box x={3.4} y={0.65} dx={1.5} dy={0.8} z={0.95} dz={0.3} color={shade(s.accent, 1.1)} />
      <Box x={5.1} y={0.65} dx={1.5} dy={0.8} z={0.95} dz={0.3} color="#ffffff" />
      <Box x={7.2} y={0.3} dx={0.8} dy={0.9} dz={0.75} color={s.wood} />
      <Lamp x={7.6} y={0.75} s={s} h={2.3} />
      <Box x={0} y={7.4} dx={1.1} dy={2.5} dz={4} color={s.wood} />
      <Box x={3.2} y={4.5} dx={3.6} dy={0.8} dz={0.5} color={s.accent} />
      <Plant x={8.8} y={0.4} />
    </>
  );
}

function Kitchen({ s }) {
  const stool = (x) => <Box key={x} x={x} y={6.6} dx={0.6} dy={0.6} dz={0.9} color={s.accent} />;
  return (
    <>
      <Box x={0.1} y={0.3} dx={1.1} dy={1.6} dz={4.2} color="#e5e7eb" />
      <Box x={1.2} y={0.2} dx={8.4} dy={1.3} dz={1.4} color={s.wood} />
      <Box x={1.2} y={0.2} dx={8.4} dy={1.3} z={1.4} dz={0.1} color="#f1ece4" />
      <polygon points={poly([[7.4, 0.5, 1.51], [8.8, 0.5, 1.51], [8.8, 1.2, 1.51], [7.4, 1.2, 1.51]])} fill="#1f2937" />
      <polygon points={poly([[3.2, 0.5, 1.51], [4.9, 0.5, 1.51], [4.9, 1.2, 1.51], [3.2, 1.2, 1.51]])} fill="#94a3b8" />
      <Box x={1.2} y={0.2} dx={5.3} dy={0.8} z={3.3} dz={1.7} color={s.sofa} />
      <Box x={7} y={0.2} dx={2} dy={1} z={3.6} dz={1.3} color="#cbd5e1" />
      <Box x={7.7} y={0.2} dx={0.6} dy={0.5} z={4.9} dz={1.1} color="#cbd5e1" />
      <Box x={3.6} y={4.6} dx={4} dy={1.6} dz={1.35} color={s.wood} />
      <Box x={3.4} y={4.5} dx={4.4} dy={1.8} z={1.35} dz={0.1} color="#f1ece4" />
      {[4.0, 5.4, 6.8].map(stool)}
      <Pendant x={4.8} y={5.4} s={s} />
      <Pendant x={6.4} y={5.4} s={s} />
    </>
  );
}

function Dining({ s }) {
  const leg = (x, y) => <Box key={`${x}${y}`} x={x} y={y} dx={0.2} dy={0.2} dz={0.75} color={s.wood} />;
  const chair = (x, y, back) => (
    <g key={`${x}${y}`}>
      <Box x={x} y={y} dx={0.75} dy={0.75} dz={0.55} color={s.sofa} />
      {back === 'back' && <Box x={x} y={y - 0.1} dx={0.75} dy={0.14} z={0.55} dz={0.85} color={s.sofa} />}
      {back === 'front' && <Box x={x} y={y + 0.72} dx={0.75} dy={0.14} z={0.55} dz={0.85} color={s.sofa} />}
      {back === 'left' && <Box x={x - 0.1} y={y} dx={0.14} dy={0.75} z={0.55} dz={0.85} color={s.sofa} />}
      {back === 'right' && <Box x={x + 0.72} y={y} dx={0.14} dy={0.75} z={0.55} dz={0.85} color={s.sofa} />}
    </g>
  );
  return (
    <>
      <Floor x={2.4} y={2.6} dx={5.8} dy={4.6} color={s.rug} />
      <Box x={0} y={2.4} dx={0.9} dy={5} dz={1.2} color={s.wood} />
      {chair(4.1, 2.8, 'back')}
      {chair(5.9, 2.8, 'back')}
      {chair(2.6, 4.7, 'left')}
      {leg(3.7, 3.8)}{leg(6.9, 3.8)}{leg(3.7, 6.0)}
      <Box x={3.5} y={3.6} dx={3.6} dy={2.6} z={0.75} dz={0.13} color={s.wood} />
      <Box x={4.8} y={4.6} dx={0.8} dy={0.6} z={0.88} dz={0.3} color={s.accent} />
      {leg(6.9, 6.0)}
      {chair(7.4, 4.7, 'right')}
      {chair(4.1, 6.5, 'front')}
      {chair(5.9, 6.5, 'front')}
      <Plant x={8.8} y={0.4} />
      <Pendant x={5.3} y={4.9} s={s} />
    </>
  );
}

function Study({ s }) {
  const colors = [s.art[0], s.accent, s.art[2], s.sofa, s.art[1]];
  return (
    <>
      <Floor x={1.8} y={2.6} dx={6} dy={5} color={s.rug} />
      <Box x={0} y={1.2} dx={0.8} dy={6.4} dz={4.2} color={s.wood} />
      <WallG wall="L">
        {[1.0, 2.0, 3.0].map((z) => <rect key={z} x="1.2" y={z} width="6.4" height="0.07" fill="rgb(0 0 0 / .25)" />)}
        {[1.1, 2.1, 3.1].flatMap((z, row) => [0, 1, 2, 3, 4, 5, 6].map((i) => (
          <rect key={`${row}${i}`} x={1.35 + i * 0.85} y={z} width="0.55" height={0.62 + ((i + row) % 3) * 0.12} style={{ ...fade, fill: colors[(i + row) % 5] }} />
        )))}
      </WallG>
      <Box x={2.2} y={0.3} dx={1.2} dy={1.5} dz={1.2} color={s.wood} />
      <Box x={6} y={0.3} dx={0.4} dy={1.5} dz={1.2} color={s.wood} />
      <Box x={2.2} y={0.3} dx={4.2} dy={1.5} z={1.2} dz={0.1} color={shade(s.wood, 1.15)} />
      <Box x={3.9} y={0.55} dx={1.3} dy={0.15} z={1.3} dz={0.9} color="#1e293b" />
      <Box x={4.0} y={0.7} dx={1.1} dy={0.04} z={1.4} dz={0.7} color="#7fa6f2" />
      <Box x={3.9} y={1.0} dx={1.2} dy={0.45} z={1.3} dz={0.05} color="#cbd5e1" />
      <Lamp x={6} y={0.6} s={s} h={2.6} />
      <Box x={3.7} y={2.3} dx={1} dy={1} z={0.5} dz={0.14} color={s.sofa} />
      <Box x={4.1} y={2.3} dx={0.2} dy={0.2} dz={0.5} color="#94a3b8" />
      <Box x={3.7} y={3.2} dx={1} dy={0.14} z={0.64} dz={1} color={s.sofa} />
      <Box x={7.4} y={5.2} dx={1.5} dy={1.6} dz={0.8} color={s.accent} />
      <Box x={8.5} y={5.2} dx={0.4} dy={1.6} z={0.8} dz={1.0} color={s.accent} />
      <Plant x={8.8} y={0.4} />
    </>
  );
}

function Flat({ s }) {
  const part = (x, y, dx, dy) => <Box key={`${x}${y}`} x={x} y={y} dx={dx} dy={dy} dz={2.1} color={shade(s.wall, 0.96)} />;
  const text = (x, y, label) => {
    const [tx, ty] = px(x, y, 0);
    return <text key={label} x={tx} y={ty} textAnchor="middle" fontSize="9" fontWeight="600" fill="#0f172a" fillOpacity="0.45" fontFamily="Onest, sans-serif">{label}</text>;
  };
  return (
    <>
      <Floor x={0} y={0} dx={2.6} dy={3.4} color="#e7ebf0" />
      <Floor x={2.6} y={0} dx={2.2} dy={3.4} color="#cfe3f2" />
      <Floor x={6.2} y={0.2} dx={3.2} dy={2.9} color={s.rug} />
      <Floor x={1.6} y={5.8} dx={3.4} dy={3.2} color={s.rug} />
      {part(4.8, 0, 0.2, 2.6)}{part(4.8, 3.6, 0.2, 1.2)}{part(2.6, 0, 0.2, 3.4)}
      <Box x={0.3} y={0.2} dx={2.2} dy={0.8} dz={1} color={s.wood} />
      <Box x={0.1} y={1.5} dx={0.8} dy={0.8} dz={2.3} color="#e5e7eb" />
      <Box x={3} y={0.2} dx={1.7} dy={0.9} dz={0.6} color="#ffffff" />
      <Box x={3.3} y={2.3} dx={0.5} dy={0.6} dz={0.5} color="#ffffff" />
      {part(0, 3.4, 1.2, 0.2)}{part(2.2, 3.4, 1.2, 0.2)}{part(4.2, 3.4, 0.8, 0.2)}
      <Box x={5.4} y={0.3} dx={0.6} dy={0.6} dz={0.6} color={s.wood} />
      <Box x={6.2} y={0.3} dx={3} dy={2.6} dz={0.3} color={s.wood} />
      <Box x={6.2} y={0.3} dx={3} dy={2.6} z={0.3} dz={0.5} color="#f8fafc" />
      <Box x={6.2} y={1.2} dx={3} dy={1.7} z={0.8} dz={0.1} color={s.sofa} />
      <Box x={6.5} y={0.4} dx={1} dy={0.7} z={0.8} dz={0.2} color="#ffffff" />
      <Box x={7.9} y={0.4} dx={1} dy={0.7} z={0.8} dz={0.2} color="#ffffff" />
      <Box x={9.3} y={3.0} dx={0.7} dy={1.4} dz={2} color={s.wood} />
      {part(4.8, 4.6, 1.2, 0.2)}{part(7.4, 4.6, 2.6, 0.2)}
      <Box x={0.2} y={5.8} dx={1.1} dy={3} dz={0.8} color={s.sofa} />
      <Box x={0.2} y={5.8} dx={0.35} dy={3} z={0.8} dz={0.9} color={s.sofa} />
      <Box x={2.4} y={6.8} dx={1.3} dy={1.4} dz={0.5} color={s.wood} />
      <Box x={7} y={6.2} dx={1.7} dy={1.4} z={0.75} dz={0.1} color={s.wood} />
      <Box x={7.2} y={6.4} dx={0.2} dy={0.2} dz={0.75} color={s.wood} />
      <Box x={8.3} y={7.4} dx={0.2} dy={0.2} dz={0.75} color={s.wood} />
      <Box x={6.2} y={6.4} dx={0.7} dy={0.7} dz={0.55} color={s.accent} />
      <Box x={7.4} y={7.8} dx={0.7} dy={0.7} dz={0.55} color={s.accent} />
      <Lamp x={0.8} y={9.4} s={s} h={3.6} />
      <Plant x={9} y={9} />
      {text(1.3, 1.9, 'KITCHEN')}{text(3.7, 1.5, 'BATH')}{text(7.7, 3.7, 'BEDROOM')}{text(3.2, 9.3, 'HALL')}
    </>
  );
}

/* a space: which windows and art its walls carry, the label of its main piece, and its furnishing */
const SPACES = [
  { name: 'Living Room', geo: { ax: 1, ay: 1, az: 1, zoom: 1 }, tags: [['Walls', 'wall', 'matt paint'], ['Floor', 'floor', 'planks'], ['Sofa', 'main', 'fabric'], ['Curtains', 'curtain', 'sheers']], item: 'Sofa', wins: [['R', 3, 7]], art: [['L', 2.1, 2.8, 2.6, 2.2, 0], ['L', 5.4, 3.2, 1.3, 1.7, 1]], Furn: Living },
  { name: 'Bedroom', geo: { ax: 0.86, ay: 1.12, az: 0.95, zoom: 0.94 }, tags: [['Walls', 'wall', 'paint'], ['Floor', 'floor', 'wood'], ['Bedding', 'main', 'cotton'], ['Curtains', 'curtain', 'drapes']], item: 'Bed', wins: [['L', 2.8, 6.8]], art: [['R', 3.8, 2.9, 2.4, 1.9, 1]], Furn: Bedroom },
  { name: 'Kitchen', geo: { ax: 1.22, ay: 0.76, az: 1, zoom: 0.98 }, tags: [['Walls', 'wall', 'paint'], ['Floor', 'floor', 'tiles'], ['Cabinets', 'main', 'laminate'], ['Base units', 'wood', 'veneer']], item: 'Cabinets', wins: [['L', 4.5, 8]], art: [], Furn: Kitchen },
  { name: 'Dining Room', geo: { ax: 1.1, ay: 0.9, az: 0.92, zoom: 1 }, tags: [['Walls', 'wall', 'paint'], ['Chairs', 'main', 'velvet'], ['Table', 'wood', 'top'], ['Rug', 'rug', 'weave']], item: 'Chairs', wins: [['R', 3, 7]], art: [['L', 3.6, 2.9, 2.4, 1.9, 0]], Furn: Dining },
  { name: 'Study', geo: { ax: 0.8, ay: 0.8, az: 1.02, zoom: 0.84 }, tags: [['Walls', 'wall', 'paint'], ['Shelves', 'wood', 'finish'], ['Armchair', 'accent', 'leather'], ['Rug', 'rug', 'weave']], item: 'Chair', wins: [['R', 6, 9]], art: [], Furn: Study },
  { name: '1 BHK Flat', geo: { ax: 1, ay: 1, az: 0.86, zoom: 1.04 }, tags: [['Walls', 'wall', 'paint'], ['Floor', 'floor', 'wood'], ['Hall sofa', 'main', 'fabric'], ['Bed', 'main', 'linen']], item: 'Sofa', wins: [['R', 6.4, 9.2], ['L', 6.2, 9]], art: [], Furn: Flat },
];

function Space({ s, space, className }) {
  const light = space.wins[0];
  Object.assign(GEO, { ax: space.geo.ax, ay: space.geo.ay, az: space.geo.az });
  const zoom = space.geo.zoom;
  return (
    <svg viewBox="0 0 480 390" className={className} aria-hidden="true">
      <defs>
        <linearGradient id="lv-sky" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#9fd0ff" /><stop offset="1" stopColor="#f3f9ff" />
        </linearGradient>
        <radialGradient id="lv-glow" cx="0.5" cy="0.5" r="0.5">
          <stop offset="0" stopColor="#fde68a" stopOpacity="0.9" /><stop offset="1" stopColor="#fde68a" stopOpacity="0" />
        </radialGradient>
      </defs>
      <g transform={`translate(240 372) scale(${zoom}) translate(-240 -372)`}>
      <ellipse cx="240" cy="372" rx={((GEO.ax + GEO.ay) / 2) * 196} ry="14" fill="#0f172a" fillOpacity="0.22" />

      <polygon points={poly([[0, 0, 0], [0, 10, 0], [0, 10, 6], [0, 0, 6]])} style={{ ...fade, fill: shade(s.wall, 0.9) }} />
      <polygon points={poly([[0, 0, 0], [10, 0, 0], [10, 0, 6], [0, 0, 6]])} style={{ ...fade, fill: s.wall }} />
      <polygon points={poly([[0, 0, 0], [0, 10, 0], [0, 10, 0.35], [0, 0, 0.35]])} style={{ ...fade, fill: shade(s.wall, 0.78) }} />
      <polygon points={poly([[0, 0, 0], [10, 0, 0], [10, 0, 0.35], [0, 0, 0.35]])} style={{ ...fade, fill: shade(s.wall, 0.85) }} />

      <polygon points={poly([[0, 0, 0], [10, 0, 0], [10, 10, 0], [0, 10, 0]])} style={{ ...fade, fill: s.floor }} />
      {[1, 2, 3, 4, 5, 6, 7, 8, 9].map((y) => <path key={y} d={`M${px(0, y, 0)} L${px(10, y, 0)}`} stroke="rgb(255 255 255 / .16)" strokeWidth="1" />)}
      {light && (
        <polygon
          points={light[0] === 'R' ? poly([[light[1], 0, 0], [light[2], 0, 0], [light[2] + 1.8, 3.4, 0], [light[1] + 1.8, 3.4, 0]]) : poly([[0, light[1], 0], [0, light[2], 0], [3.4, light[2] + 1.8, 0], [3.4, light[1] + 1.8, 0]])}
          fill="#ffffff" style={{ ...fade, opacity: s.lamp ? 0.05 : 0.2 }}
        />
      )}

      {space.wins.map(([wall, a, b]) => <Win key={wall + a} wall={wall} a={a} b={b} s={s} />)}
      {space.art.map(([wall, x, z, w, h, v]) => <ArtFrame key={wall + x} wall={wall} x={x} z={z} w={w} h={h} v={v} s={s} />)}
      <space.Furn s={s} />
      </g>
    </svg>
  );
}

/** The live scene: restyles itself every few seconds, changes to the next space when clicked, and tilts with the pointer. */
function LoginScene() {
  const ref = useRef(null);
  const [tilt, setTilt] = useState({ x: 0, y: 0 });
  const [styleIndex, setStyleIndex] = useState(0);
  const [spaceIndex, setSpaceIndex] = useState(0);
  const [auto, setAuto] = useState(true);

  useEffect(() => {
    if (!auto) return undefined;
    const timer = setInterval(() => setStyleIndex((i) => (i + 1) % STYLES.length), 4200);
    return () => clearInterval(timer);
  }, [auto, styleIndex]);

  // while nobody has touched it, move on to the next space every other style change
  useEffect(() => {
    if (auto && styleIndex % 2 === 1) setSpaceIndex((i) => (i + 1) % SPACES.length);
  }, [styleIndex, auto]);

  const handleMove = (e) => {
    const box = ref.current?.getBoundingClientRect();
    if (!box) return;
    setTilt({ x: -((e.clientY - box.top) / box.height - 0.5) * 8, y: ((e.clientX - box.left) / box.width - 0.5) * 12 });
  };

  const next = () => { setSpaceIndex((i) => (i + 1) % SPACES.length); setAuto(false); };
  const s = STYLES[styleIndex];
  const space = SPACES[spaceIndex];
  const colorOf = { wall: s.wall, floor: s.floor, main: s.sofa, curtain: s.curtain, accent: s.accent, wood: s.wood, rug: s.rug };
  const positions = ['left-0 top-[16%]', 'left-[1%] bottom-[20%]', 'right-0 bottom-[14%]', 'right-[1%] top-[24%]'];
  const tags = space.tags.map(([label, slot, finish], i) => [label, `${s.names[slot]} ${finish}`, colorOf[slot], positions[i]]);


  return (
    <div ref={ref} onMouseMove={handleMove} onMouseLeave={() => setTilt({ x: 0, y: 0 })} className="relative mx-auto w-full" style={{ perspective: '1300px', maxWidth: 'min(34rem, 56vh)' }}>
      <div className="relative transition-transform duration-200 ease-out" style={{ transformStyle: 'preserve-3d', transform: `rotateX(${tilt.x}deg) rotateY(${tilt.y}deg)` }}>
        <div
          role="button"
          tabIndex={0}
          data-no-tooltip
          aria-label={`${space.name}. Click to see the next space`}
          onClick={next}
          onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); next(); } }}
          className="login-sway relative cursor-pointer outline-none"
        >
          <div key={space.name} className="login-room-in">
            <Space s={s} space={space} className="w-full drop-shadow-[0_30px_30px_rgb(15_23_42/0.35)]" />
          </div>
        </div>

        {/* the space you are looking at */}
        <div key={space.name + 'n'} className="login-pop pointer-events-none absolute left-1/2 -top-3 -translate-x-1/2 rounded-full bg-white px-3.5 py-1.5 text-[12px] font-semibold tracking-tight text-foreground shadow-[0_14px_28px_-10px_rgb(15_23_42/0.5)]" style={{ transform: 'translate(-50%, 0) translateZ(80px)' }}>
          {space.name}
        </div>

        {tags.map(([label, value, color, pos], i) => (
          <div
            key={`${styleIndex}-${spaceIndex}-${label}`}
            className={`login-pop pointer-events-none absolute ${pos} flex items-center gap-1.5 rounded-full bg-white py-1 pl-1.5 pr-2.5 text-foreground shadow-[0_12px_24px_-8px_rgb(15_23_42/0.45)]`}
            style={{ animationDelay: `${i * 140}ms`, transform: 'translateZ(60px)' }}
          >
            <span className="size-4 rounded-full ring-1 ring-black/10" style={{ background: color }} />
            <span className="text-[10px] font-medium leading-none"><span className="text-muted-foreground">{label} </span>{value}</span>
          </div>
        ))}
      </div>

      <p className="mt-2 text-center text-[10px] text-white/70">Click the room to see another space</p>
      <div className="mt-2 flex flex-wrap items-center justify-center gap-1.5">
        {STYLES.map((st, i) => (
          <button
            key={st.name}
            type="button"
            data-no-tooltip
            onClick={() => { setStyleIndex(i); setAuto(false); }}
            className={`flex cursor-pointer items-center gap-1.5 rounded-full px-2.5 py-1 text-[10px] font-medium ring-1 transition-colors ${i === styleIndex ? 'bg-white text-foreground ring-white' : 'bg-white/10 text-white ring-white/25 hover:bg-white/20'}`}
          >
            <span className="size-2.5 rounded-full ring-1 ring-black/10" style={{ background: st.sofa }} />
            {st.name}
          </button>
        ))}
      </div>
    </div>
  );
}

export default LoginPage;
