import { describe, expect, it } from 'vitest';
import { formatErrorMessage } from '../../src/utils/errors';

describe('formatErrorMessage', () => {
  it('returns Error message directly', () => {
    expect(formatErrorMessage(new Error('Network offline'), 'Fallback')).toBe('Network offline');
  });

  it('extracts PostgREST plain error objects and clarifies missing tables', () => {
    const msg = formatErrorMessage(
      {
        code: 'PGRST205',
        message: "Could not find the table 'public.task_occurrences' in the schema cache",
        details: null,
        hint: null,
      },
      'Unable to load tasks.'
    );
    expect(msg).toContain('PGRST205');
    expect(msg).toContain('migrations 0001–0008');
  });

  it('extracts generic Supabase errors instead of dropping them to fallback', () => {
    const msg = formatErrorMessage(
      {
        code: '42703',
        message: 'column tasks.reminders_enabled does not exist',
        hint: 'Check column names',
      },
      'Unable to load tasks.'
    );
    expect(msg).toBe('[42703] column tasks.reminders_enabled does not exist (Check column names)');
  });
});
