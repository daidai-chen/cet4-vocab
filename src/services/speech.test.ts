import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  __getSpeechCacheStatsForTest,
  __resetSpeechForTest,
  buildYoudaoVoiceUrl,
  preloadTexts,
  sanitizeSpeechText,
  speakText,
  splitIntoSpeechChunks,
  stopSpeech,
} from './speech';

class MockAudio {
  static instances: MockAudio[] = [];
  src = '';
  preload = '';
  crossOrigin: string | null = null;
  defaultPlaybackRate = 1;
  playbackRate = 1;
  onerror: ((ev?: unknown) => void) | null = null;
  onended: ((ev?: unknown) => void) | null = null;
  onplaying: ((ev?: unknown) => void) | null = null;
  pause = vi.fn();
  load = vi.fn();
  play = vi.fn<() => Promise<void>>(() => Promise.resolve());

  constructor(initialSrc?: string) {
    if (initialSrc) this.src = initialSrc;
    MockAudio.instances.push(this);
  }
}

class MockUtterance {
  text: string;
  lang = '';
  rate = 1;
  voice: SpeechSynthesisVoice | null = null;
  onend: (() => void) | null = null;
  onerror: (() => void) | null = null;

  constructor(text: string) {
    this.text = text;
  }
}

describe('dual-engine speech service', () => {
  const synthMock = {
    speaking: false,
    pending: false,
    cancel: vi.fn(),
    speak: vi.fn(),
    getVoices: vi.fn<() => SpeechSynthesisVoice[]>(() => [
      {
        name: 'Cloud US',
        lang: 'en-US',
        localService: false,
        default: false,
        voiceURI: 'cloud',
      },
      {
        name: 'Samantha',
        lang: 'en-US',
        localService: true,
        default: true,
        voiceURI: 'samantha',
      },
    ]),
    addEventListener: vi.fn(),
  };

  let online = true;
  let blobCounter = 0;
  const revokeSpy = vi.fn();

  beforeEach(() => {
    vi.useFakeTimers();
    __resetSpeechForTest();
    MockAudio.instances = [];
    synthMock.speaking = false;
    synthMock.pending = false;
    synthMock.cancel.mockClear();
    synthMock.speak.mockClear();
    revokeSpy.mockClear();
    online = true;
    blobCounter = 0;

    vi.stubGlobal('window', { speechSynthesis: synthMock });
    vi.stubGlobal('Audio', MockAudio);
    vi.stubGlobal('SpeechSynthesisUtterance', MockUtterance);
    vi.stubGlobal('navigator', {
      get onLine() {
        return online;
      },
    });
    vi.stubGlobal('URL', {
      createObjectURL: vi.fn(() => `blob:mock-${++blobCounter}`),
      revokeObjectURL: revokeSpy,
    });
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('sanitizes HTML entities, newlines, and odd symbols and includes le=eng in URL', () => {
    const cleaned = sanitizeSpeechText(
      'When he offered &quot;money&quot;,\nI could hardly refuse (= could not refuse )!',
    );
    expect(cleaned).toBe(
      'When he offered "money", I could hardly refuse ( could not refuse )!',
    );

    expect(buildYoudaoVoiceUrl('refuse', 'en-GB')).toBe(
      'https://dict.youdao.com/dictvoice?audio=refuse&type=1&le=eng',
    );
    expect(buildYoudaoVoiceUrl('lock in', 'en-US')).toBe(
      'https://dict.youdao.com/dictvoice?audio=lock%20in&type=2&le=eng',
    );
  });

  it('splits sentences longer than 80 chars into sequential chunks', () => {
    const longSentence =
      'When he offered all that money for the old house, I could hardly refuse the deal, could I? Everyone in the town was surprised.';
    const chunks = splitIntoSpeechChunks(longSentence, 80);
    expect(chunks.length).toBeGreaterThan(1);
    for (const chunk of chunks) {
      expect(chunk.length).toBeLessThanOrEqual(80);
    }
  });

  it('uses singleton HTML5 Audio with Youdao URL and chains long chunks via onended', () => {
    const longSentence =
      'She worked through the night to finish the report, because the deadline was early tomorrow morning, and everyone counted on her.';
    const expectedChunks = splitIntoSpeechChunks(longSentence, 80);
    const onEnd = vi.fn();

    speakText(longSentence, {
      speechRate: 1.1,
      preferredAccent: 'en-US',
      onEnd,
    });

    expect(MockAudio.instances).toHaveLength(1);
    const audio = MockAudio.instances[0];
    expect(audio.crossOrigin).toBeNull();
    expect(audio.playbackRate).toBe(1.1);
    expect(audio.src).toBe(buildYoudaoVoiceUrl(expectedChunks[0], 'en-US'));

    // Simulate playing & completing chunk 0 -> should advance to chunk 1
    audio.onplaying?.();
    audio.onended?.();
    expect(audio.src).toBe(buildYoudaoVoiceUrl(expectedChunks[1], 'en-US'));
    expect(onEnd).not.toHaveBeenCalled();

    // Complete remaining chunks
    for (let i = 1; i < expectedChunks.length; i += 1) {
      audio.onplaying?.();
      audio.onended?.();
    }
    expect(onEnd).toHaveBeenCalledTimes(1);
    expect(synthMock.speak).not.toHaveBeenCalled();
  });

  it('preloads via fetch into LRU Blob URL cache (max 40) and hits cache on play', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => ({
        ok: true,
        blob: async () => ({ size: 128 }),
      })),
    );

    const words = Array.from({ length: 42 }, (_, i) => `word${i}`);
    preloadTexts(words, 'en-US');
    await vi.runAllTimersAsync();

    const stats = __getSpeechCacheStatsForTest();
    expect(stats.blobCount).toBe(40);
    expect(revokeSpy).toHaveBeenCalledTimes(2);

    // word41 should be in Blob URL cache and play with blob: URL directly
    speakText('word41', { speechRate: 1.0, preferredAccent: 'en-US' });
    const audio = MockAudio.instances[0];
    expect(audio.src).toMatch(/^blob:mock-/);
  });

  it('falls back to hidden Audio preloading when fetch is blocked by CORS', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => {
        throw new TypeError('Failed to fetch (CORS)');
      }),
    );

    preloadTexts(['abandon'], 'en-US');
    await vi.runAllTimersAsync();

    const stats = __getSpeechCacheStatsForTest();
    expect(stats.blobCount).toBe(0);
    expect(stats.fallbackAudioCount).toBe(1);
    expect(MockAudio.instances[0].preload).toBe('auto');
    expect(MockAudio.instances[0].src).toBe(
      'https://dict.youdao.com/dictvoice?audio=abandon&type=2&le=eng',
    );
  });

  it('falls back to Web Speech API after 3s timeout if audio never starts playing', () => {
    speakText('capacity', { speechRate: 1.0, preferredAccent: 'en-US' });
    expect(synthMock.speak).not.toHaveBeenCalled();

    vi.advanceTimersByTime(3000);
    expect(synthMock.speak).toHaveBeenCalledTimes(1);
    const utt = synthMock.speak.mock.calls[0][0] as MockUtterance;
    expect(utt.text).toBe('capacity');
    expect(utt.voice?.name).toBe('Samantha');
  });

  it('falls back immediately when offline and stops both engines on stopSpeech()', () => {
    online = false;
    speakText('abandon', { speechRate: 1.0, preferredAccent: 'en-US' });
    expect(MockAudio.instances).toHaveLength(0);
    expect(synthMock.speak).toHaveBeenCalledTimes(1);

    online = true;
    speakText('hello', { speechRate: 1.0, preferredAccent: 'en-US' });
    synthMock.speaking = true;

    stopSpeech();

    expect(MockAudio.instances[0].pause).toHaveBeenCalledTimes(2);
    expect(synthMock.cancel).toHaveBeenCalledTimes(1);

    // Advancing timers after stopSpeech should NOT trigger stale timeout fallback
    vi.advanceTimersByTime(5000);
    expect(synthMock.speak).toHaveBeenCalledTimes(1);
  });
});
