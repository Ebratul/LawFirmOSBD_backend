/** Every key that exists in the `features` table. Add a key here and in a migration together. */
export const FEATURE_KEYS = [
  'CLIENTS',
  'CASES',
  'HEARINGS',
  'DOCUMENTS',
  'TASKS',
  'CALENDAR',
  'COMMUNICATION',
  'FEES',
  'REPORTS',
  'TEAM_MEMBERS',
  'STORAGE_MB',
  'SMS',
  'AI_REQUESTS',
  'AI_MESSAGE',
  'AI_NOTE',
  'AI_CASE_SUMMARY',
  'AI_DOCUMENT_SUMMARY',
  'AI_EXTRACTION',
  'AI_DOCUMENT_QA',
] as const;

export type FeatureKey = (typeof FEATURE_KEYS)[number];
export type MonthlyFeature = Extract<FeatureKey, 'SMS' | 'AI_REQUESTS'>;

export const TRIAL_DAYS = 14;
/** After a paid period ends, everything keeps working this long. */
export const GRACE_DAYS = 7;
