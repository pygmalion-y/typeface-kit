/**
 * Optional host CSS class hooks so apps can integrate `@pygmalion-y/typeface-kit`
 * with existing design-system selectors or E2E contracts without leaking host
 * naming into the package.
 */
export interface KitControlClassNames {
  dropdownRoot?: string;
  dropdownTrigger?: string;
  dropdownPanel?: string;
  dropdownOption?: string;
  dropdownOptionItalic?: string;
  dropdownGroup?: string;
  dropdownColumns?: string;
  dropdownGroupTitle?: string;
  toggleRoot?: string;
  toggleButton?: string;
  toggleLabel?: string;
}
