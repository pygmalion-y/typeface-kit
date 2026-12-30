import { parseVariableFontStyleToken } from './font-weight-token';

export interface WeightOption {
  label: string;
  value: string;
}

export interface ResolvedWeightSet<T extends WeightOption = WeightOption> {
  options: T[];
  romanOptions: T[];
  italicOptions: T[];
  hasPairedStyles: boolean;
}

/**
 * Partitions a flat weight list (`400`, `400-italic`, …) into Roman and Italic groups while retaining
 * all static options so dual-style families can render a paired 2-column listbox inside one picker.
 */
export function resolveWeightSet<T extends WeightOption>(options: readonly T[]): ResolvedWeightSet<T> {
  const romanOptions: T[] = [];
  const italicOptions: T[] = [];
  for (const opt of options) {
    const { italic } = parseVariableFontStyleToken(opt.value, { fallbackNumericWeight: '400' });
    if (italic) italicOptions.push(opt);
    else romanOptions.push(opt);
  }
  return {
    options: [...options],
    romanOptions,
    italicOptions,
    hasPairedStyles: romanOptions.length > 0 && italicOptions.length > 0,
  };
}
