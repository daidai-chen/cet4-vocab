import type { UserSettings } from '../types/vocab';

const PREFERRED_VOICE_NAMES: Record<'en-US' | 'en-GB', string[]> = {
  'en-US': [
    'Samantha',
    'Aaron',
    'Ava',
    'Nicky',
    'Alex',
    'Allison',
    'Google US English',
  ],
  'en-GB': [
    'Daniel',
    'Martha',
    'Arthur',
    'Serena',
    'Oliver',
    'Kate',
    'Google UK English Female',
    'Google UK English Male',
  ],
};

export type SpeechOptions = Pick<
  UserSettings,
  'speechRate' | 'preferredAccent'
> & {
  /** 为 true 时跳过在线有道音频，直接在同步点击手势中走系统 Web Speech（用于英文例句） */
  preferNative?: boolean;
  onEnd?: () => void;
};

let cachedVoices: SpeechSynthesisVoice[] = [];
let listenerAttached = false;
// 模块级复用同一个 HTMLAudioElement 单例（不设置 crossOrigin，避免触发跨域拦截）
let sharedAudio: HTMLAudioElement | null = null;
// 模块级持有当前朗读实例，防止 iOS Safari 提前 GC 导致长例句截断或偶发吞音
let activeUtterance: SpeechSynthesisUtterance | null = null;
// 递增播放序号：防止旧请求回调误复位新播放的高亮状态
let playbackSeq = 0;
let activeOnEnd: (() => void) | null = null;

function getSharedAudio(): HTMLAudioElement | null {
  if (typeof window === 'undefined' || typeof Audio === 'undefined') {
    return null;
  }
  if (!sharedAudio) {
    sharedAudio = new Audio();
    sharedAudio.preload = 'auto';
  }
  return sharedAudio;
}

function clampRate(rate: number): number {
  return Math.max(0.7, Math.min(1.3, rate));
}

function flushActiveOnEnd(): void {
  const cb = activeOnEnd;
  activeOnEnd = null;
  cb?.();
}

/**
 * 清洗待朗读英文文本：去除 HTML 实体、多余换行与非常规符号。
 */
export function sanitizeSpeechText(raw: string): string {
  if (!raw) return '';

  const decoded = raw
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&#(\d+);/g, (_, code: string) => {
      const num = Number(code);
      return Number.isFinite(num) && num >= 32 && num <= 126
        ? String.fromCharCode(num)
        : ' ';
    });

  return decoded
    .replace(/[\r\n\t]+/g, ' ')
    .replace(/[\u2018\u2019\u2032]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/[\u2013\u2014]/g, ', ')
    .replace(/\u2026/g, '...')
    .replace(/[^A-Za-z0-9\s.,!?;:'"()-]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function buildYoudaoVoiceUrl(
  text: string,
  accent: 'en-US' | 'en-GB',
): string {
  const type = accent === 'en-GB' ? 1 : 2;
  return `https://dict.youdao.com/dictvoice?audio=${encodeURIComponent(text)}&type=${type}&le=eng`;
}

function refreshVoices(): SpeechSynthesisVoice[] {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
    return [];
  }
  try {
    const voices = window.speechSynthesis.getVoices();
    if (voices && voices.length > 0) {
      cachedVoices = voices;
    }
  } catch {
    // 忽略部分受限浏览器环境的异常
  }
  return cachedVoices;
}

export function initSpeechVoices(): void {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
    return;
  }
  refreshVoices();
  if (!listenerAttached) {
    listenerAttached = true;
    try {
      window.speechSynthesis.addEventListener?.('voiceschanged', () => {
        refreshVoices();
      });
    } catch {
      if ('onvoiceschanged' in window.speechSynthesis) {
        window.speechSynthesis.onvoiceschanged = () => {
          refreshVoices();
        };
      }
    }
  }
}

function pickBestVoice(
  accent: 'en-US' | 'en-GB',
): SpeechSynthesisVoice | null {
  const voices = cachedVoices.length > 0 ? cachedVoices : refreshVoices();
  if (voices.length === 0) return null;

  const targetLang = accent.toLowerCase();
  const preferredNames = PREFERRED_VOICE_NAMES[accent];

  // 1. 优先匹配目标口音中的本地离线高清语音（如 Samantha / Aaron / Daniel）
  for (const name of preferredNames) {
    const exactLocal = voices.find(
      (v) =>
        v.lang.toLowerCase().replace('_', '-').startsWith(targetLang) &&
        v.name.toLowerCase().includes(name.toLowerCase()) &&
        v.localService,
    );
    if (exactLocal) return exactLocal;
  }

  // 2. 匹配目标口音任意本地离线语音
  const accentLocal = voices.find(
    (v) =>
      v.lang.toLowerCase().replace('_', '-').startsWith(targetLang) &&
      v.localService,
  );
  if (accentLocal) return accentLocal;

  // 3. 兜底匹配任意英文（en）本地离线语音
  const anyEnLocal = voices.find(
    (v) => v.lang.toLowerCase().startsWith('en') && v.localService,
  );
  if (anyEnLocal) return anyEnLocal;

  // 4. 再回退到非本地的目标口音或任意英文语音
  for (const name of preferredNames) {
    const exactAny = voices.find(
      (v) =>
        v.lang.toLowerCase().replace('_', '-').startsWith(targetLang) &&
        v.name.toLowerCase().includes(name.toLowerCase()),
    );
    if (exactAny) return exactAny;
  }

  const accentAny = voices.find((v) =>
    v.lang.toLowerCase().replace('_', '-').startsWith(targetLang),
  );
  if (accentAny) return accentAny;

  return voices.find((v) => v.lang.toLowerCase().startsWith('en')) ?? null;
}

function clearAudioHandlers(audio: HTMLAudioElement): void {
  audio.onerror = null;
  audio.onended = null;
}

function stopSharedAudio(): void {
  if (!sharedAudio) return;
  try {
    clearAudioHandlers(sharedAudio);
    sharedAudio.pause();
  } catch {
    // ignore
  }
}

function stopWebSpeech(): void {
  activeUtterance = null;
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
    return;
  }
  try {
    const synth = window.speechSynthesis;
    if (synth.speaking || synth.pending) {
      synth.cancel();
    }
  } catch {
    // ignore
  }
}

function speakWithWebSpeech(
  text: string,
  options: SpeechOptions,
  seq: number,
): void {
  if (
    typeof window === 'undefined' ||
    !('speechSynthesis' in window) ||
    typeof SpeechSynthesisUtterance === 'undefined'
  ) {
    if (seq === playbackSeq) {
      flushActiveOnEnd();
    }
    return;
  }

  try {
    const synth = window.speechSynthesis;
    // 仅在正在播放或队列有待播任务时打断，避免无谓 cancel() 触发 iOS Safari 偶发吞音
    if (synth.speaking || synth.pending) {
      synth.cancel();
    }
    // 防止 iOS Safari 处于挂起/暂停态导致 speak 无声
    if (synth.paused) {
      synth.resume();
    }

    const utterance = new SpeechSynthesisUtterance(text);
    const voice = pickBestVoice(options.preferredAccent);
    if (voice) {
      utterance.voice = voice;
      utterance.lang = voice.lang;
    } else {
      utterance.lang = options.preferredAccent;
    }
    utterance.rate = clampRate(options.speechRate);

    const release = () => {
      if (activeUtterance === utterance) {
        activeUtterance = null;
      }
      if (seq === playbackSeq) {
        flushActiveOnEnd();
      }
    };
    utterance.onend = release;
    utterance.onerror = release;
    activeUtterance = utterance;

    synth.speak(utterance);
  } catch {
    if (seq === playbackSeq) {
      flushActiveOnEnd();
    }
  }
}

/**
 * 单词与例句分流朗读（均在用户 onClick 同步回调内直接触发，彻底避开 iOS 异步拦截）：
 * - 例句（preferNative: true）：直接同步走 Web Speech API 本地语音，点击即读。
 * - 单词/短语（在线）：复用单例 HTML5 Audio 播放有道发音，走媒体通道兼容 iPhone 物理静音键。
 * - 离线（navigator.onLine === false）或无 Audio 时：同步走 Web Speech API。
 */
export function speakText(text: string, options: SpeechOptions): void {
  const cleaned = sanitizeSpeechText(text);
  if (!cleaned) {
    options.onEnd?.();
    return;
  }

  const currentSeq = ++playbackSeq;
  flushActiveOnEnd();
  activeOnEnd = options.onEnd ?? null;

  const isOffline =
    typeof navigator !== 'undefined' && navigator.onLine === false;

  // 例句或离线场景：同步直走系统 Web Speech API
  if (options.preferNative || isOffline) {
    stopSharedAudio();
    speakWithWebSpeech(cleaned, options, currentSeq);
    return;
  }

  const audio = getSharedAudio();
  if (!audio) {
    speakWithWebSpeech(cleaned, options, currentSeq);
    return;
  }

  // 在线单词：停止可能残留的系统朗读，走单例 HTML5 Audio（绝不在异步失败回调中再调 speechSynthesis）
  stopWebSpeech();

  const finishAudio = () => {
    if (currentSeq !== playbackSeq) return;
    clearAudioHandlers(audio);
    flushActiveOnEnd();
  };

  try {
    const rate = clampRate(options.speechRate);
    const url = buildYoudaoVoiceUrl(cleaned, options.preferredAccent);

    clearAudioHandlers(audio);
    audio.pause();
    audio.src = url;
    audio.defaultPlaybackRate = rate;
    audio.playbackRate = rate;
    audio.onended = finishAudio;
    audio.onerror = finishAudio;

    const playPromise = audio.play();
    if (playPromise && typeof playPromise.catch === 'function') {
      playPromise.catch(() => {
        finishAudio();
      });
    }
  } catch {
    finishAudio();
  }
}

/**
 * 同时停止 HTML5 Audio 与 Web Speech API 朗读
 */
export function stopSpeech(): void {
  playbackSeq += 1;
  flushActiveOnEnd();
  stopSharedAudio();
  stopWebSpeech();
}

export function isSpeechSupported(): boolean {
  if (typeof window === 'undefined') return false;
  return typeof Audio !== 'undefined' || 'speechSynthesis' in window;
}

/** 仅供单元测试重置内部单例状态 */
export function __resetSpeechForTest(): void {
  activeOnEnd = null;
  playbackSeq = 0;
  sharedAudio = null;
  activeUtterance = null;
  cachedVoices = [];
  listenerAttached = false;
}
