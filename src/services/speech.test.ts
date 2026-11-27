import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  __resetSpeechForTest,
  speakText,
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

  beforeEach(() => {
    __resetSpeechForTest();
    MockAudio.instances = [];
    synthMock.speaking = false;
    synthMock.pending = false;
    synthMock.cancel.mockClear();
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

  it('uses singleton HTML5 Audio with Youdao URL when online (no crossOrigin)', () => {
    speakText('lock in', { speechRate: 1.1, preferredAccent: 'en-US' });
    speakText('refuse', { speechRate: 0.9, preferredAccent: 'en-GB' });

    expect(MockAudio.instances).toHaveLength(1);
    const audio = MockAudio.instances[0];
    expect(audio.crossOrigin).toBeNull();
    expect(audio.src).toBe('https://dict.youdao.com/dictvoice?audio=refuse&type=1');
    expect(audio.playbackRate).toBe(0.9);
    expect(audio.pause).toHaveBeenCalledTimes(2);
    expect(audio.play).toHaveBeenCalledTimes(2);
    expect(synthMock.speak).not.toHaveBeenCalled();
  });

  it('falls back to Web Speech API immediately when offline and prioritizes local voice', () => {
    online = false;
    speakText('abandon', { speechRate: 1.0, preferredAccent: 'en-US' });

    expect(MockAudio.instances).toHaveLength(0);
    expect(synthMock.cancel).not.toHaveBeenCalled();
    expect(synthMock.speak).toHaveBeenCalledTimes(1);
    const utt = synthMock.speak.mock.calls[0][0] as MockUtterance;
    expect(utt.text).toBe('abandon');
    expect(utt.voice?.name).toBe('Samantha');
  });

  it('falls back to Web Speech API once when audio.play() rejects or onerror fires', async () => {
    const audio = new MockAudio();
    MockAudio.instances = [audio];
    vi.stubGlobal(
      'Audio',
      vi.fn(() => audio),
    );
    audio.play.mockImplementationOnce(() => Promise.reject(new Error('network')));

    speakText('maintain', { speechRate: 1.0, preferredAccent: 'en-US' });
    audio.onerror?.();
    await Promise.resolve();

    expect(synthMock.speak).toHaveBeenCalledTimes(1);
    const utt = synthMock.speak.mock.calls[0][0] as MockUtterance;
    expect(utt.text).toBe('maintain');
  });

  it('stops both HTML5 Audio and Web Speech API on stopSpeech()', () => {
    speakText('hello', { speechRate: 1.0, preferredAccent: 'en-US' });
    synthMock.speaking = true;

    stopSpeech();

    expect(MockAudio.instances[0].pause).toHaveBeenCalledTimes(2);
    expect(synthMock.cancel).toHaveBeenCalledTimes(1);
  });
});
