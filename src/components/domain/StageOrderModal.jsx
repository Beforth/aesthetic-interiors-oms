import React, { useEffect, useState } from 'react';
import Modal from '../ui/Modal';
import Button from '../ui/Button';
import { Kanban } from '../ui/kanban';
import { GripVerticalIcon, PaperclipIcon } from '../ui/icons';
import { formatDate } from '../../utils/formatters';

const COLUMN = [{ id: 'stages', title: 'Drag a stage to its new place', emptyText: 'No stages yet' }];

/**
 * Put a project's stages (phases) in a new order by dragging them, like cards on a board (the shared Kanban, one
 * column). Each stage is numbered by where it sits; Save hands back the list in its new order with `order` 1, 2, 3...
 * Keyboard: focus a stage, then Alt + Up / Down moves it. Phones: hold a stage for a moment, then drag.
 *
 * `stages` need a unique `id`. `onSave(ordered)` may be async; the dialog closes after it resolves.
 */
export function StageOrderModal({ isOpen, onClose, stages = [], onSave, title = 'Reorder stages' }) {
  const [list, setList] = useState([]);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (isOpen) setList(stages.map((stage, index) => ({ ...stage, id: String(stage.id ?? `stage-${index}`), _source: stage })));
    // only when the dialog opens: dragging must not be reset by a parent re-render
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen]);

  const changed = list.some((item, index) => item._source !== stages[index]);

  const save = async () => {
    setSaving(true);
    try {
      await onSave(list.map((item, index) => ({ ...item._source, order: index + 1 })));
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={title}
      subtitle="Each stage is numbered by its position."
      footer={
        <>
          <Button variant="outline" size="sm" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button size="sm" onClick={save} loading={saving} disabled={saving || !changed}>
            Save order
          </Button>
        </>
      }
    >
      <Kanban
        columns={COLUMN}
        value={{ stages: list }}
        onChange={(next) => setList(next.stages)}
        showCount={false}
        className="overflow-x-visible"
        columnClassName="w-full flex-1 bg-transparent p-0"
        listClassName="min-h-0 max-h-[60vh] gap-1.5"
        renderCard={(item) => {
          const position = list.findIndex((row) => row.id === item.id) + 1;
          const documents = item.documents?.length || item.pendingDocuments?.length || 0;
          return (
            <div className="flex items-center gap-2.5">
              <GripVerticalIcon className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
              <span className="grid size-7 shrink-0 place-items-center rounded-full bg-secondary font-mono text-xs font-bold text-foreground">
                {position}
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-xs font-semibold text-foreground">{item.name || 'Untitled stage'}</span>
                {(item.startDate || item.endDate) && (
                  <span className="block truncate text-[11px] text-muted-foreground">
                    {item.startDate ? formatDate(item.startDate) : '…'} – {item.endDate ? formatDate(item.endDate) : '…'}
                  </span>
                )}
              </span>
              {documents > 0 && (
                <span className="inline-flex shrink-0 items-center gap-1 text-[11px] text-muted-foreground">
                  <PaperclipIcon className="size-3.5" />
                  {documents}
                </span>
              )}
            </div>
          );
        }}
      />
    </Modal>
  );
}

export default StageOrderModal;
