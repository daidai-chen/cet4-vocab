import { afterEach, describe, expect, it, vi } from 'vitest';
import { storage, validateBackupData } from './storage';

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

describe('mixWithBackgroundAudio compatibility', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  const legacyBackup = {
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

  it('defaults mixWithBackgroundAudio to true for legacy JSON backups', () => {
    const result = validateBackupData(legacyBackup);
    expect(result.valid).toBe(true);
    if (result.valid) {
      expect(result.data.settings.mixWithBackgroundAudio).toBe(true);
    }
  });

  it('preserves explicit mixWithBackgroundAudio boolean values and falls back on non-boolean values', () => {
    const disabled = validateBackupData({
      ...legacyBackup,
      settings: { ...legacyBackup.settings, mixWithBackgroundAudio: false },
    });
    expect(disabled.valid).toBe(true);
    if (disabled.valid) {
      expect(disabled.data.settings.mixWithBackgroundAudio).toBe(false);
    }

    const malformed = validateBackupData({
      ...legacyBackup,
      settings: {
        ...legacyBackup.settings,
        mixWithBackgroundAudio: 'yes',
      },
    });
    expect(malformed.valid).toBe(true);
    if (malformed.valid) {
      expect(malformed.data.settings.mixWithBackgroundAudio).toBe(true);
    }
  });

  it('defaults mixWithBackgroundAudio to true for legacy localStorage settings', async () => {
    const store = new Map<string, string>([
      ['cet4_app_v1_settings', JSON.stringify(legacyBackup.settings)],
      ['cet4_app_v1_meta', JSON.stringify({ initialized: true })],
    ]);
    vi.stubGlobal('window', {
      localStorage: {
        getItem: (key: string) => store.get(key) ?? null,
        setItem: (key: string, value: string) => {
          store.set(key, value);
        },
      },
    });

    const data = await storage.loadBackupData();
    expect(data.settings.mixWithBackgroundAudio).toBe(true);
  });
});
