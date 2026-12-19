import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  __resetSpeechForTest,
  applyAudioSession,
  buildBaiduVoiceUrl,
  buildYoudaoVoiceUrl,
  sanitizeSpeechText,
  speakText,
  splitSpeechChunks,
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
  pause = vi.fn();
  play = vi.fn<() => Promise<void>>(() => Promise.resolve());

  constructor() {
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

describe('speech service (word HTML5 Audio + example native Web Speech)', () => {
  const synthMock = {
    speaking: false,
    pending: false,
    paused: false,
    cancel: vi.fn(),
    resume: vi.fn(),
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

  beforeEach(() => {
    __resetSpeechForTest();
    MockAudio.instances = [];
    synthMock.speaking = false;
    synthMock.pending = false;
    synthMock.paused = false;
    synthMock.cancel.mockClear();
    synthMock.resume.mockClear();
    synthMock.speak.mockClear();
    online = true;

    vi.stubGlobal('window', { speechSynthesis: synthMock });
    vi.stubGlobal('Audio', MockAudio);
    vi.stubGlobal('SpeechSynthesisUtterance', MockUtterance);
    vi.stubGlobal('navigator', {
      get onLine() {
        return online;
      },
    });
  });

  afterEach(() => {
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
    expect(buildBaiduVoiceUrl('Hello world.', 'en-US')).toBe(
      'https://fanyi.baidu.com/gettts?lan=en&text=Hello%20world.&spd=3&source=web',
    );
    expect(buildBaiduVoiceUrl('Hello world.', 'en-GB')).toBe(
      'https://fanyi.baidu.com/gettts?lan=uk&text=Hello%20world.&spd=3&source=web',
    );
  });

  it('uses singleton HTML5 Audio with Baidu TTS synchronously for online examples (iPhone silent mode)', () => {
    const onEnd = vi.fn();

    speakText('She asked him to leave, but he refused.', {
      speechRate: 1.05,
      preferredAccent: 'en-US',
      isExample: true,
      onEnd,
    });

    expect(MockAudio.instances).toHaveLength(1);
    const audio = MockAudio.instances[0];
    expect(audio.src).toBe(
      'https://fanyi.baidu.com/gettts?lan=en&text=She%20asked%20him%20to%20leave%2C%20but%20he%20refused.&spd=3&source=web',
    );
    expect(audio.playbackRate).toBe(1.05);
    expect(audio.play).toHaveBeenCalledTimes(1);
    expect(synthMock.speak).not.toHaveBeenCalled();

    audio.onended?.();
    expect(onEnd).toHaveBeenCalledTimes(1);
  });

  it('splits long example sentences into chunks and plays sequentially on singleton Audio', () => {
    const longSentence =
      'This is the first long sentence that explains the context clearly in detail. ' +
      'Here is a second long sentence that continues the explanation for students preparing for CET4. ' +
      'Finally we add a third sentence to exceed the chunk limit.';
    const chunks = splitSpeechChunks(longSentence, 120);
    expect(chunks.length).toBeGreaterThan(1);

    const onEnd = vi.fn();
    speakText(longSentence, {
      speechRate: 1.0,
      preferredAccent: 'en-GB',
      isExample: true,
      onEnd,
    });

    expect(MockAudio.instances).toHaveLength(1);
    const audio = MockAudio.instances[0];
    expect(audio.src).toContain('https://fanyi.baidu.com/gettts?lan=uk&text=');
    expect(audio.play).toHaveBeenCalledTimes(1);

    // Finish each chunk until onEnd fires
    let safety = 0;
    while (onEnd.mock.calls.length === 0 && safety < 10) {
      audio.onended?.();
      safety += 1;
    }
    expect(onEnd).toHaveBeenCalledTimes(1);
  });

  it('falls back synchronously to native Web Speech for examples when offline', () => {
    online = false;
    synthMock.paused = true;
    const onEnd = vi.fn();

    speakText('She asked him to leave, but he refused.', {
      speechRate: 1.05,
      preferredAccent: 'en-US',
      isExample: true,
      onEnd,
    });

    expect(MockAudio.instances).toHaveLength(0);
    expect(synthMock.resume).toHaveBeenCalledTimes(1);
    expect(synthMock.speak).toHaveBeenCalledTimes(1);

    const utt = synthMock.speak.mock.calls[0][0] as MockUtterance;
    expect(utt.text).toBe('She asked him to leave, but he refused.');
    expect(utt.voice?.name).toBe('Samantha');

    utt.onend?.();
    expect(onEnd).toHaveBeenCalledTimes(1);
  });

  it('uses native Web Speech synchronously when preferNative is true (examples) and resumes paused synth', () => {
    synthMock.paused = true;
    const onEnd = vi.fn();

    speakText('She asked him to leave, but he refused.', {
      speechRate: 1.05,
      preferredAccent: 'en-US',
      preferNative: true,
      onEnd,
    });

    expect(MockAudio.instances).toHaveLength(0);
    expect(synthMock.resume).toHaveBeenCalledTimes(1);
    expect(synthMock.cancel).not.toHaveBeenCalled();
    expect(synthMock.speak).toHaveBeenCalledTimes(1);

    const utt = synthMock.speak.mock.calls[0][0] as MockUtterance;
    expect(utt.text).toBe('She asked him to leave, but he refused.');
    expect(utt.voice?.name).toBe('Samantha');
    expect(utt.rate).toBe(1.05);

    utt.onend?.();
    expect(onEnd).toHaveBeenCalledTimes(1);
  });

  it('uses singleton HTML5 Audio for online words and never calls speechSynthesis asynchronously on error', async () => {
    const onEnd = vi.fn();
    speakText('refuse', {
      speechRate: 0.9,
      preferredAccent: 'en-GB',
      onEnd,
    });

    expect(MockAudio.instances).toHaveLength(1);
    const audio = MockAudio.instances[0];
    expect(audio.crossOrigin).toBeNull();
    expect(audio.src).toBe(
      'https://dict.youdao.com/dictvoice?audio=refuse&type=1&le=eng',
    );
    expect(audio.playbackRate).toBe(0.9);
    expect(audio.pause).toHaveBeenCalledTimes(1);
    expect(audio.play).toHaveBeenCalledTimes(1);

    // Triggering audio.onerror should reset UI via onEnd without invoking speechSynthesis
    audio.onerror?.();
    await Promise.resolve();
    expect(onEnd).toHaveBeenCalledTimes(1);
    expect(synthMock.speak).not.toHaveBeenCalled();
  });

  it('uses native Web Speech synchronously for words when offline', () => {
    online = false;
    const onEnd = vi.fn();

    speakText('abandon', {
      speechRate: 1.0,
      preferredAccent: 'en-US',
      onEnd,
    });

    expect(MockAudio.instances).toHaveLength(0);
    expect(synthMock.speak).toHaveBeenCalledTimes(1);
    const utt = synthMock.speak.mock.calls[0][0] as MockUtterance;
    expect(utt.text).toBe('abandon');
    expect(utt.voice?.name).toBe('Samantha');

    utt.onerror?.();
    expect(onEnd).toHaveBeenCalledTimes(1);
  });

  it('stops both HTML5 Audio and Web Speech API on stopSpeech()', () => {
    const onEnd = vi.fn();
    speakText('hello', { speechRate: 1.0, preferredAccent: 'en-US', onEnd });
    synthMock.speaking = true;

    stopSpeech();

    expect(MockAudio.instances[0].pause).toHaveBeenCalledTimes(2);
    expect(synthMock.cancel).toHaveBeenCalledTimes(1);
    expect(onEnd).toHaveBeenCalledTimes(1);
  });

  it('sets navigator.audioSession.type safely via applyAudioSession()', () => {
    const audioSession = { type: 'auto' };
    vi.stubGlobal('navigator', {
      onLine: true,
      audioSession,
    });

    applyAudioSession(true);
    expect(audioSession.type).toBe('ambient');

    applyAudioSession(false);
    expect(audioSession.type).toBe('playback');

    // Ignores setter errors in restricted environments
    const throwingSession = {
      set type(_value: string) {
        throw new Error('NotAllowedError');
      },
      get type() {
        return 'auto';
      },
    };
    vi.stubGlobal('navigator', {
      onLine: true,
      audioSession: throwingSession,
    });
    expect(() => applyAudioSession(true)).not.toThrow();

    // Safely no-ops when audioSession is absent
    vi.stubGlobal('navigator', { onLine: true });
    expect(() => applyAudioSession(false)).not.toThrow();
  });

  it('applies audioSession type immediately before every HTML5 Audio play() call', () => {
    const events: string[] = [];
    const audioSession = {
      _type: 'auto',
      get type() {
        return this._type;
      },
      set type(value: string) {
        this._type = value;
        events.push(`session:${value}`);
      },
    };
    vi.stubGlobal('navigator', {
      onLine: true,
      audioSession,
    });

    // First call defaults to ambient (mixWithBackgroundAudio omitted)
    speakText('hello', { speechRate: 1.0, preferredAccent: 'en-US' });
    const audio = MockAudio.instances[0];
    expect(events).toEqual(['session:ambient']);
    expect(audioSession.type).toBe('ambient');

    // Record order for play() vs session update on subsequent multi-chunk playback
    audio.play.mockImplementation(() => {
      events.push(`play:${audioSession.type}`);
      return Promise.resolve();
    });

    const onEnd = vi.fn();
    const longSentence =
      'This is the first long sentence that explains the context clearly in detail. ' +
      'Here is a second long sentence that continues the explanation for students preparing for CET4. ' +
      'Finally we add a third sentence to exceed the chunk limit.';
    events.length = 0;
    speakText(longSentence, {
      speechRate: 1.0,
      preferredAccent: 'en-US',
      mixWithBackgroundAudio: false,
      isExample: true,
      onEnd,
    });

    let safety = 0;
    while (onEnd.mock.calls.length === 0 && safety < 10) {
      audio.onended?.();
      safety += 1;
    }

    expect(events.length).toBeGreaterThanOrEqual(4);
    expect(events[0]).toBe('session:playback');
    expect(events[1]).toBe('play:playback');
    expect(events[2]).toBe('session:playback');
    expect(events[3]).toBe('play:playback');
  });
});
