import React from 'react';
import Select from '../ui/Select';
import { agenciesForStage } from '../../utils/agencyTrades';

/**
 * Dropdown selector for subcontractor agencies with trade scope indicators.
 *
 * @param {Object} props
 * @param {string} [props.label='Select Agency']
 * @param {Array<Object>} props.agencies
 * @param {string} props.value - Selected agencyId
 * @param {function(string): void} props.onChange
 * @param {string} [props.stageName] - Only agencies that do this stage's work are offered
 * @param {string} [props.placeholder='Choose agency...']
 * @param {string} [props.error]
 * @param {string} [props.helperText]
 * @param {boolean} [props.includeInternal=true] - Allows 'Internal Site Crew' option
 */
export function AgencySelect({
  label = 'Select Agency',
  agencies = [],
  value = '',
  onChange,
  stageName,
  placeholder = 'Choose agency...',
  error,
  helperText,
  includeInternal = true,
}) {
  const filteredAgencies = agenciesForStage(agencies, stageName, value);

  const options = [
    ...(includeInternal
      ? [{ value: 'internal', label: 'Internal Site Crew (In-house)' }]
      : []),
    ...filteredAgencies.map((a) => ({
      value: a.id,
      label: `${a.name} (${a.trade})`,
    })),
  ];

  return (
    <Select
      label={label}
      options={options}
      value={value}
      onChange={(e) => onChange && onChange(e.target.value)}
      placeholder={placeholder}
      error={error}
      helperText={helperText || (filteredAgencies.length === 0 ? 'No agency has this trade yet' : undefined)}
    />
  );
}

export default AgencySelect;
