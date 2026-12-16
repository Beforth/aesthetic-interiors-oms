import React, { useEffect, useState } from 'react';
import Modal from '../ui/Modal';
import Button from '../ui/Button';
import MoneyInput from '../ui/MoneyInput';
import { formatCurrency } from '../../utils/formatters';
import { stageTotal } from '../../utils/stagePayments';

/**
 * The two small dialogs of a stage: "repeat it (and pay more?)" and "add amount".
 *
 * @param {Object} props
 * @param {Object|null} props.repeating - The stage being repeated
 * @param {Object|null} props.paying - The stage money is being added to
 * @param {boolean} props.canSeeMoney - Without it, repeating asks nothing about money
 * @param {function(Object, string=): void} props.onRepeat
 * @param {function(Object, string): void} props.onAddAmount
 * @param {function(): void} props.onClose
 */
export default function StageRepeatModals({ repeating, paying, canSeeMoney, onRepeat, onAddAmount, onClose }) {
  const [payMore, setPayMore] = useState(false);
  const [amount, setAmount] = useState('');

  useEffect(() => {
    setPayMore(false);
    setAmount('');
  }, [repeating, paying]);

  const stage = repeating || paying;
  const total = stage ? stageTotal(stage) : null;
  const askMoney = Boolean(repeating) && canSeeMoney;
  const needsAmount = Boolean(paying) || (askMoney && payMore);

  const submit = (e) => {
    e.preventDefault();
    if (needsAmount && !Number(amount)) return;
    if (repeating) onRepeat(repeating, needsAmount ? amount : undefined);
    else onAddAmount(paying, amount);
  };

  return (
    <Modal
      isOpen={Boolean(stage)}
      onClose={onClose}
      title={stage ? `${repeating ? 'Repeat' : 'Add amount'}: ${stage.name}` : ''}
      subtitle={repeating ? 'The stage goes back to In Progress.' : ''}
      footer={
        <>
          <Button type="button" variant="outline" size="sm" onClick={onClose}>
            Cancel
          </Button>
          {askMoney && !payMore ? (
            <>
              <Button type="button" variant="outline" size="sm" onClick={() => onRepeat(repeating)}>
                No, repeat only
              </Button>
              <Button type="button" variant="primary" size="sm" onClick={() => setPayMore(true)}>
                Yes, add amount
              </Button>
            </>
          ) : (
            <Button type="button" variant="primary" size="sm" disabled={needsAmount && !Number(amount)} onClick={submit}>
              {repeating ? 'Repeat stage' : 'Add amount'}
            </Button>
          )}
        </>
      }
    >
      <form onSubmit={submit} className="space-y-3">
        {askMoney && !payMore && (
          <p className="text-sm text-foreground">
            {total === null
              ? 'Do you want to give an amount for this repeat?'
              : `Do you want to give more than the total of ${formatCurrency(total)}?`}
          </p>
        )}
        {repeating && !canSeeMoney && <p className="text-sm text-foreground">Repeat this stage?</p>}
        {needsAmount && (
          <MoneyInput
            label={total === null && paying && !paying.repeats?.length ? 'Total amount (₹)' : 'Amount to add (₹)'}
            helperText={total === null ? undefined : `Current total ${formatCurrency(total)}`}
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
          />
        )}
      </form>
    </Modal>
  );
}
