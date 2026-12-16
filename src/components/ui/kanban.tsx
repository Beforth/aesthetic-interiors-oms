'use client';

import * as React from 'react';
import { cn } from '../../lib/utils';
import { ArrowLeftIcon, ArrowRightIcon } from './icons';

export interface KanbanColumn {
  id: string;
  title: string;
  /** Dot color next to the title. */
  tone?: 'default' | 'info' | 'warning' | 'success' | 'danger';
  /** Custom text to display when the column has no items */
  emptyText?: string;
}

/** Second argument of `renderCard`: where the card is and where it may be moved in one step. */
export interface KanbanCardContext {
  column: KanbanColumn;
  /** Column to the left, only when `canMove` allows the move. */
  prev?: KanbanColumn;
  /** Column to the right, only when `canMove` allows the move. */
  next?: KanbanColumn;
  /** Moves the card to the top of another column (same path as a drag). */
  moveTo: (columnId: string) => void;
}

const dot = { default: 'bg-muted-foreground', info: 'bg-info', warning: 'bg-warning', success: 'bg-success', danger: 'bg-destructive' };

/** Elements inside a card that must keep their own tap and never start a touch drag. */
const NO_DRAG = 'button, a, input, textarea, select, label, [data-no-drag]';
/** How long a finger must rest on a card before it lifts (a quicker swipe scrolls the board). */
const HOLD_MS = 250;
/** Finger movement allowed during the hold before it counts as a scroll. */
const SLOP_PX = 10;

type TouchDrag = {
  id: string;
  card: HTMLElement;
  x: number;
  y: number;
  offX: number;
  offY: number;
  active: boolean;
  timer: number;
  raf: number;
  ghost: HTMLElement | null;
  scroller: HTMLElement | null;
  over: { col: string; index: number } | null;
};

/** Nearest element (from `el` up) that scrolls sideways. */
function sideScroller(el: HTMLElement): HTMLElement {
  for (let n: HTMLElement | null = el; n; n = n.parentElement) {
    const ox = getComputedStyle(n).overflowX;
    if ((ox === 'auto' || ox === 'scroll') && n.scrollWidth > n.clientWidth) return n;
  }
  return el;
}

/** Speed (px per frame) for auto-scroll when `pos` is within `edge` px of `start` or `end`. */
function edgeSpeed(pos: number, start: number, end: number, edge: number) {
  const max = 14;
  if (pos < start + edge) return -max * Math.min(1, (start + edge - pos) / edge);
  if (pos > end - edge) return max * Math.min(1, (pos - (end - edge)) / edge);
  return 0;
}

/**
 * Board of columns with draggable cards. Controlled: `value` maps column id to its cards, `onChange` gets the new map.
 * Mouse drag uses native HTML drag and drop. Touch drag: hold a card for a moment, then drag it; the board scrolls
 * sideways when the finger nears an edge. Keyboard: focus a card, then Alt + arrows moves it.
 * Cards need a unique `id`. `renderCard` draws what is inside the card; its second argument can feed `KanbanMoveButtons`.
 * `canMove` (optional) decides which one-step moves the card context offers.
 */
export function Kanban<T extends { id: string }>({
  columns,
  value,
  onChange,
  renderCard,
  getCardClassName,
  canMove,
  onAdd,
  className,
  columnClassName,
  listClassName,
  density = 'compact',
  showCount = true,
}: {
  columns: KanbanColumn[];
  value: Record<string, T[]>;
  onChange: (next: Record<string, T[]>) => void;
  renderCard: (item: T, context: KanbanCardContext) => React.ReactNode;
  getCardClassName?: (item: T) => string | undefined;
  canMove?: (item: T, fromColumnId: string, toColumnId: string) => boolean;
  onAdd?: (columnId: string) => void;
  className?: string;
  columnClassName?: string;
  listClassName?: string;
  density?: 'compact' | 'comfortable';
  showCount?: boolean;
}) {
  const [dragId, setDragId] = React.useState<string | null>(null);
  const [over, setOver] = React.useState<{ col: string; index: number } | null>(null);
  const [refocus, setRefocus] = React.useState<string | null>(null);
  // Native drag on a touch screen fights the touch drag below, so only fine pointers (mouse, trackpad) get it.
  const [nativeDrag] = React.useState(
    () => typeof window === 'undefined' || !window.matchMedia || window.matchMedia('(pointer: fine)').matches
  );
  const root = React.useRef<HTMLDivElement>(null);
  const touch = React.useRef<TouchDrag | null>(null);

  React.useEffect(() => {
    if (!refocus) return;
    root.current?.querySelector<HTMLElement>(`[data-card="${CSS.escape(refocus)}"]`)?.focus();
    setRefocus(null);
  }, [refocus]);

  /** Moves a card; `index` counts cards in the target column without the moving one. */
  const move = (id: string, col: string, index: number) => {
    let item: T | undefined;
    const next: Record<string, T[]> = {};
    for (const c of columns) {
      const list = value[c.id] ?? [];
      item ??= list.find((i) => i.id === id);
      next[c.id] = list.filter((i) => i.id !== id);
    }
    if (!item) return;
    next[col] = [...next[col].slice(0, index), item, ...next[col].slice(index)];
    onChange(next);
  };
  const moveRef = React.useRef(move);
  moveRef.current = move;

  const dropIndex = (col: HTMLElement, y: number) => {
    const cards = [...col.querySelectorAll<HTMLElement>('[data-card]:not([data-dragging])')];
    const i = cards.findIndex((el) => y < el.getBoundingClientRect().top + el.offsetHeight / 2);
    return i === -1 ? cards.length : i;
  };

  // Touch drag. Native listeners because the move handler has to be non-passive to stop the page scrolling.
  React.useEffect(() => {
    const el = root.current;
    if (!el) return;

    const stop = () => {
      const s = touch.current;
      if (!s) return;
      window.clearTimeout(s.timer);
      cancelAnimationFrame(s.raf);
      s.ghost?.remove();
      touch.current = null;
      if (s.active) {
        setDragId(null);
        setOver(null);
      }
    };

    /** Finds the column and slot under the finger. Keeps the last target over a gap between columns. */
    const track = (s: TouchDrag) => {
      const box = el.getBoundingClientRect();
      const px = Math.min(Math.max(s.x, box.left + 1), box.right - 1);
      const col = document.elementFromPoint(px, s.y)?.closest<HTMLElement>('[data-col]');
      if (!col || !el.contains(col)) return;
      const next = { col: col.dataset.col as string, index: dropIndex(col, s.y) };
      if (s.over?.col === next.col && s.over.index === next.index) return;
      s.over = next;
      setOver(next);
    };

    const place = (s: TouchDrag) => {
      if (s.ghost) s.ghost.style.transform = `translate(${s.x - s.offX}px, ${s.y - s.offY}px) rotate(2deg)`;
    };

    /** Scrolls the board (sideways) and the column list (up/down) while the finger rests near an edge. */
    const tick = () => {
      const s = touch.current;
      if (!s?.active) return;
      let moved = false;
      if (s.scroller) {
        const r = s.scroller.getBoundingClientRect();
        const left = Math.max(r.left, 0);
        const right = Math.min(r.right, window.innerWidth);
        const v = edgeSpeed(s.x, left, right, Math.min(56, (right - left) / 5));
        if (v) {
          const before = s.scroller.scrollLeft;
          s.scroller.scrollLeft += v;
          moved ||= s.scroller.scrollLeft !== before;
        }
      }
      const list = s.over && el.querySelector<HTMLElement>(`[data-col="${CSS.escape(s.over.col)}"] [data-list]`);
      if (list && list.scrollHeight > list.clientHeight) {
        const r = list.getBoundingClientRect();
        const v = edgeSpeed(s.y, r.top, r.bottom, Math.min(48, r.height / 5));
        if (v && s.x >= r.left && s.x <= r.right) {
          const before = list.scrollTop;
          list.scrollTop += v;
          moved ||= list.scrollTop !== before;
        }
      }
      if (moved) track(s);
      s.raf = requestAnimationFrame(tick);
    };

    const lift = (s: TouchDrag) => {
      if (touch.current !== s) return;
      const r = s.card.getBoundingClientRect();
      s.active = true;
      s.offX = s.x - r.left;
      s.offY = s.y - r.top;
      const ghost = s.card.cloneNode(true) as HTMLElement;
      ghost.removeAttribute('data-card');
      ghost.removeAttribute('tabindex');
      ghost.setAttribute('aria-hidden', 'true');
      ghost.classList.add('pointer-events-none', 'fixed', 'left-0', 'top-0', 'z-50', 'm-0', 'shadow-lg', 'ring-2', 'ring-primary/40');
      ghost.style.width = `${r.width}px`;
      document.body.appendChild(ghost);
      s.ghost = ghost;
      s.scroller = sideScroller(el);
      place(s);
      navigator.vibrate?.(15);
      setDragId(s.id);
      track(s);
      s.raf = requestAnimationFrame(tick);
    };

    const onStart = (e: TouchEvent) => {
      stop();
      if (e.touches.length !== 1) return;
      const target = e.target as HTMLElement;
      if (target.closest(NO_DRAG)) return;
      const card = target.closest<HTMLElement>('[data-card]');
      if (!card || !el.contains(card)) return;
      const t = e.touches[0];
      const s: TouchDrag = {
        id: card.dataset.card as string,
        card,
        x: t.clientX,
        y: t.clientY,
        offX: 0,
        offY: 0,
        active: false,
        timer: 0,
        raf: 0,
        ghost: null,
        scroller: null,
        over: null,
      };
      s.timer = window.setTimeout(() => lift(s), HOLD_MS);
      touch.current = s;
    };

    const onMove = (e: TouchEvent) => {
      const s = touch.current;
      if (!s) return;
      const t = e.touches[0];
      if (!t) return;
      if (!s.active) {
        // Moved before the hold finished: it is a scroll, let the browser have it.
        if (Math.hypot(t.clientX - s.x, t.clientY - s.y) > SLOP_PX) stop();
        return;
      }
      if (e.cancelable) e.preventDefault();
      s.x = t.clientX;
      s.y = t.clientY;
      place(s);
      track(s);
    };

    const onEnd = (e: TouchEvent) => {
      const s = touch.current;
      if (!s) return;
      if (s.active) {
        if (e.cancelable) e.preventDefault(); // no click on the card after a drop
        const target = s.over;
        const id = s.id;
        stop();
        if (target) moveRef.current(id, target.col, target.index);
        return;
      }
      stop();
    };

    // A long press would otherwise open the text menu or the browser's own drag on some phones.
    const onMenu = (e: Event) => {
      if (touch.current) e.preventDefault();
    };

    el.addEventListener('touchstart', onStart, { passive: true });
    el.addEventListener('contextmenu', onMenu);
    document.addEventListener('touchmove', onMove, { passive: false });
    document.addEventListener('touchend', onEnd, { passive: false });
    document.addEventListener('touchcancel', stop);
    return () => {
      stop();
      el.removeEventListener('touchstart', onStart);
      el.removeEventListener('contextmenu', onMenu);
      document.removeEventListener('touchmove', onMove);
      document.removeEventListener('touchend', onEnd);
      document.removeEventListener('touchcancel', stop);
    };
  }, []);

  const onKey = (e: React.KeyboardEvent, id: string, col: number, row: number) => {
    if (!e.altKey) return;
    const dx = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
    const dy = e.key === 'ArrowDown' ? 1 : e.key === 'ArrowUp' ? -1 : 0;
    if (!dx && !dy) return;
    e.preventDefault();
    const to = columns[col + dx];
    if (dx && to) move(id, to.id, Math.min(row, (value[to.id] ?? []).length));
    else if (dy && row + dy >= 0 && row + dy < (value[columns[col].id] ?? []).length) move(id, columns[col].id, row + dy);
    else return;
    setRefocus(id);
  };

  return (
    <div ref={root} className={cn('flex w-full gap-3 overflow-x-auto pb-2', className)}>
      {columns.map((c, ci) => {
        const items = value[c.id] ?? [];
        const showAt = over?.col === c.id ? over.index : -1;
        let seen = 0;
        const line = <div key="drop" className="h-0.5 rounded-full bg-primary" />;
        const left = columns[ci - 1];
        const right = columns[ci + 1];
        return (
          <section
            key={c.id}
            data-col={c.id}
            aria-label={c.title}
            onDragOver={(e) => {
              if (!dragId) return;
              e.preventDefault();
              const index = dropIndex(e.currentTarget, e.clientY);
              if (over?.col !== c.id || over.index !== index) setOver({ col: c.id, index });
            }}
            onDrop={(e) => {
              e.preventDefault();
              if (dragId && over) move(dragId, over.col, over.index);
              setDragId(null);
              setOver(null);
            }}
            className={cn(
              'flex w-72 shrink-0 flex-col rounded-xl bg-muted/60 p-2 transition-colors',
              columns.length <= 4 && 'md:flex-1',
              over?.col === c.id && 'bg-accent/60',
              columnClassName
            )}
          >
            <header className="flex items-center gap-2 px-1.5 pb-2 pt-1 text-[13px] font-medium shrink-0">
              <span className={cn('size-2 rounded-full', dot[c.tone ?? 'default'])} />
              {c.title}
              {showCount && (
                <span className="rounded-full bg-background px-1.5 text-[11px] tabular-nums text-muted-foreground">{items.length}</span>
              )}
              {onAdd && <button type="button" aria-label={`Add to ${c.title}`} onClick={() => onAdd(c.id)} className="ml-auto grid size-5 place-items-center rounded text-muted-foreground transition-colors hover:bg-background hover:text-foreground cursor-pointer">+</button>}
            </header>
            <div
              data-list
              className={cn(
                'flex flex-1 flex-col overflow-y-auto pr-1',
                density === 'compact' ? 'gap-1.5 min-h-[300px]' : 'gap-2.5 min-h-[350px]',
                'max-h-[calc(100vh-270px)]',
                listClassName
              )}
            >
              {items.map((it, ri) => {
                const moving = it.id === dragId;
                const before = !moving && seen++ === showAt ? line : null;
                const context: KanbanCardContext = {
                  column: c,
                  prev: left && (canMove ? canMove(it, c.id, left.id) : true) ? left : undefined,
                  next: right && (canMove ? canMove(it, c.id, right.id) : true) ? right : undefined,
                  moveTo: (to) => move(it.id, to, 0),
                };
                return (
                  <React.Fragment key={it.id}>
                    {before}
                    <div
                      data-card={it.id}
                      data-dragging={moving ? '' : undefined}
                      draggable={nativeDrag}
                      tabIndex={0}
                      onDragStart={(e) => {
                        if (touch.current) { e.preventDefault(); return; }
                        e.dataTransfer.setData('text/plain', it.id); e.dataTransfer.effectAllowed = 'move'; setDragId(it.id);
                      }}
                      onDragEnd={() => { setDragId(null); setOver(null); }}
                      onKeyDown={(e) => onKey(e, it.id, ci, ri)}
                      className={cn(
                        'cursor-grab select-none rounded-lg border border-foreground/20 hover:border-foreground/35 bg-card text-[13px] shadow-2xs outline-none transition-[opacity,box-shadow,background-color,border-color] [-webkit-touch-callout:none] active:cursor-grabbing focus-visible:ring-2 focus-visible:ring-ring/40',
                        density === 'compact' ? 'p-2' : 'p-3',
                        getCardClassName?.(it),
                        moving && 'opacity-40'
                      )}
                    >
                      {renderCard(it, context)}
                    </div>
                  </React.Fragment>
                );
              })}
              {showAt >= 0 && seen === showAt && line}
              {items.length === 0 && showAt < 0 && (
                <div className="flex flex-1 flex-col items-center justify-center rounded-lg border border-dashed border-border/80 bg-card/40 py-5 px-3 text-xs text-muted-foreground text-center min-h-[96px]">
                  <span>{c.emptyText || 'Drop cards here'}</span>
                </div>
              )}
            </div>
          </section>
        );
      })}
    </div>
  );
}

/**
 * One-tap move buttons for a card: back arrow (when `prev` is set) and forward arrow with the next stage name
 * (when `next` is set). Renders nothing when neither move is allowed. Pass the context `renderCard` received.
 */
export function KanbanMoveButtons({ context, className }: { context: KanbanCardContext; className?: string }) {
  const { prev, next, moveTo } = context;
  if (!prev && !next) return null;
  const base =
    'inline-flex h-10 min-w-[40px] items-center justify-center gap-1.5 rounded-md border border-border text-xs font-semibold shadow-2xs transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/40';
  return (
    <div className={cn('flex items-center gap-1.5', className)} data-no-drag>
      {prev && (
        <button
          type="button"
          aria-label={`Move to ${prev.title}`}
          title={`Move to ${prev.title}`}
          onClick={(e) => { e.stopPropagation(); moveTo(prev.id); }}
          className={cn(base, 'bg-background text-muted-foreground hover:bg-secondary hover:text-foreground')}
        >
          <ArrowLeftIcon className="size-4 shrink-0" />
        </button>
      )}
      {next && (
        <button
          type="button"
          aria-label={`Move to ${next.title}`}
          title={`Move to ${next.title}`}
          onClick={(e) => { e.stopPropagation(); moveTo(next.id); }}
          className={cn(base, 'bg-secondary px-2.5 text-secondary-foreground hover:bg-accent hover:text-accent-foreground')}
        >
          <span className="truncate max-w-[96px]">{next.title}</span>
          <ArrowRightIcon className="size-4 shrink-0 text-primary" />
        </button>
      )}
    </div>
  );
}

export default Kanban;
