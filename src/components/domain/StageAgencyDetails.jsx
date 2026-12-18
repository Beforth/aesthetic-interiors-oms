import React from 'react';
import Modal from '../ui/Modal';
import Button from '../ui/Button';
import DetailList from '../ui/DetailList';
import { TrashIcon } from '../ui/icons';
import { formatCurrency, formatDate } from '../../utils/formatters';

const heading = 'text-xs font-bold uppercase tracking-wider text-muted-foreground';

/**
 * Everything about one stage's agency: who they are, how to reach them, what they are paid and any repeats.
 *
 * @param {Object} props
 * @param {Object|null} props.stage - The stage; the panel is closed when null
 * @param {Array<Object>} props.agencies
 * @param {boolean} [props.canSeeMoney]
 * @param {function(string): void} [props.onRemoveExtra] - Takes the id of an extra amount entered by mistake
 * @param {function(): void} props.onClose
 * @param {React.ReactNode} [props.children] - Shown at the end, under its own heading (the stage's documents)
 */
export default function StageAgencyDetails({ stage, agencies = [], canSeeMoney = false, onRemoveExtra, onClose, children }) {
  // ids can arrive as 5, '5' or 'a5' depending on where the list came from
  const idOf = (value) => String(value ?? '').replace(/^a/i, '');
  const agency = stage?.agencyId ? agencies.find((a) => idOf(a.id) === idOf(stage.agencyId)) : null;
  const typedName = stage?.agencyName && stage.agencyName !== 'Unallocated' ? stage.agencyName : '';
  const isInternal = stage?.agencyId === 'internal' || /internal site crew/i.test(typedName);
  const agencyName = agency?.name || (isInternal ? 'Internal Site Crew' : typedName) || 'Not assigned';
  const extras = stage?.extraAmounts || [];
  const repeats = stage?.repeats || [];

  const agencyItems = agency
    ? [
        { label: 'Trade', value: agency.trade },
        { label: 'Owner', value: agency.ownerName },
        { label: 'Contact person', value: agency.contactPerson },
        { label: 'Phone', value: agency.phone },
        { label: 'Alternate phone', value: agency.alternatePhone },
        { label: 'Email', value: agency.email },
        { label: 'Address', value: [agency.address, agency.city, agency.pincode].filter(Boolean).join(', '), fullWidth: true },
        ...(canSeeMoney
          ? [
              { label: 'Payment terms', value: agency.paymentTerms },
              { label: 'GSTIN', value: agency.gstin },
              { label: 'Bank details', value: agency.bankDetails, fullWidth: true },
            ]
          : []),
      ].filter((item) => item.value)
    : [];

  return (
    <Modal
      isOpen={Boolean(stage)}
      onClose={onClose}
      title={stage ? `${stage.name}: stage details` : ''}
      subtitle={agencyName}
      footer={
        <Button type="button" variant="outline" size="sm" onClick={onClose}>
          Close
        </Button>
      }
    >
      {stage && (
        <div className="space-y-5">
          {agencyItems.length > 0 ? (
            <DetailList items={agencyItems} columns={2} />
          ) : (
            <div className="space-y-1 rounded-lg border border-border bg-muted/40 px-3 py-2.5 text-xs">
              {isInternal ? (
                <p className="text-foreground">This stage is done by the in-house <span className="font-semibold">Internal Site Crew</span>.</p>
              ) : typedName ? (
                <>
                  <p className="text-foreground">
                    Assigned to <span className="font-semibold">{typedName}</span>.
                  </p>
                  <p className="text-muted-foreground">
                    This name was typed in and is not linked to an agency in your Agencies list, so there are no contact or bank
                    details, and no agency bill is made for its payment. Use “Edit stage” and pick the agency from the list to link it.
                  </p>
                </>
              ) : stage.agencyId ? (
                <p className="text-muted-foreground">No further details are available for this agency.</p>
              ) : (
                <p className="text-muted-foreground">No agency is assigned to this stage yet. Use “Edit stage” to assign one.</p>
              )}
            </div>
          )}

          {canSeeMoney && (
            <div className="space-y-2 border-t border-border pt-4 text-xs">
              <p className={heading}>Payment</p>
              <div className="flex justify-between">
                <span className="text-muted-foreground">Decided amount</span>
                <span className="font-semibold text-foreground">
                  {stage.agencyAmount || stage.agencyAmount === 0 ? formatCurrency(stage.agencyAmount) : 'Not entered'}
                </span>
              </div>
              {extras.map((extra) => (
                <div key={extra.id} className="flex items-center justify-between gap-3">
                  <span className="text-muted-foreground">
                    Extra added on {formatDate(extra.date)}
                    {extra.byName ? ` by ${extra.byName}` : ''}
                  </span>
                  <span className="flex items-center gap-2 font-semibold text-foreground">
                    {formatCurrency(extra.amount)}
                    {onRemoveExtra && (
                      <button
                        type="button"
                        onClick={() => onRemoveExtra(extra.id)}
                        className="cursor-pointer rounded p-1 text-muted-foreground hover:text-destructive"
                        title="Remove this extra amount"
                        aria-label="Remove this extra amount"
                      >
                        <TrashIcon className="size-3.5" />
                      </button>
                    )}
                  </span>
                </div>
              ))}
              {extras.length > 0 && (
                <div className="flex justify-between border-t border-border pt-2">
                  <span className="font-semibold text-foreground">Total to pay</span>
                  <span className="font-bold text-primary">{formatCurrency(stage.totalAmount)}</span>
                </div>
              )}
            </div>
          )}

          {repeats.length > 0 && (
            <div className="space-y-2 border-t border-border pt-4 text-xs">
              <p className={heading}>Repeats</p>
              {repeats.map((repeat, index) => (
                <p key={index} className="text-muted-foreground">
                  Repeated on {formatDate(repeat.date)}
                  {repeat.byName ? ` by ${repeat.byName}` : ''}
                  {repeat.agencyName ? ` (earlier work by ${repeat.agencyName})` : ''}
                </p>
              ))}
            </div>
          )}

          {children && (
            <div className="space-y-2 border-t border-border pt-4 text-xs">
              <p className={heading}>Documents</p>
              {children}
            </div>
          )}
        </div>
      )}
    </Modal>
  );
}
