import { describe, expect, it } from 'vitest';
import { validateBackupData } from './storage';

describe('validateBackupData customMeanings compatibility', () => {
  const baseBackup = {
    schemaVersion: 1,
    exportedAt: '2026-12-14T08:00:00.000Z',
    settings: {
      dailyNewLimit: 40,
      batchSize: 10,
      autoSpeak: true,
      speechRate: 1.0,
      preferredAccent: 'en-US',
    },
    interestWords: [],
    progressMap: {},
  };

  it('accepts legacy backups without customMeanings and defaults to empty object', () => {
    const result = validateBackupData(baseBackup);
    expect(result.valid).toBe(true);
    if (result.valid) {
      expect(result.data.customMeanings).toEqual({});
    }
  });

  it('preserves and normalizes customMeanings when present', () => {
    const result = validateBackupData({
      ...baseBackup,
      customMeanings: {
        cet4_0001: [
          { pos: ' vt ', cn: ' 放弃；抛弃 ' },
          { pos: 'n', cn: '   ' },
        ],
        cet4_empty: [{ pos: 'n', cn: '' }],
      },
    });
    expect(result.valid).toBe(true);
    if (result.valid) {
      expect(result.data.customMeanings).toEqual({
        cet4_0001: [{ pos: 'vt', cn: '放弃；抛弃' }],
      });
    }
  });

  it('rejects malformed customMeanings field', () => {
    const result = validateBackupData({
      ...baseBackup,
      customMeanings: ['invalid'],
    });
    expect(result.valid).toBe(false);
  });
});
