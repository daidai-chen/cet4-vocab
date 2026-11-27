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

let cachedVoices: SpeechSynthesisVoice[] = [];
let listenerAttached = false;
// 模块级复用同一个 HTMLAudioElement 单例（不设置 crossOrigin，避免触发跨域拦截）
let sharedAudio: HTMLAudioElement | null = null;
// 模块级持有当前朗读实例，防止 iOS Safari 提前 GC 导致长例句截断或偶发吞音
let activeUtterance: SpeechSynthesisUtterance | null = null;
// 递增播放序号：防止快速切卡或 stopSpeech() 导致旧请求的中断报错误触发兜底
let playbackSeq = 0;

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

function buildYoudaoVoiceUrl(
  text: string,
  accent: 'en-US' | 'en-GB',
): string {
  const type = accent === 'en-GB' ? 1 : 2;
  return `https://dict.youdao.com/dictvoice?audio=${encodeURIComponent(text)}&type=${type}`;
}

function clampRate(rate: number): number {
  return Math.max(0.7, Math.min(1.3, rate));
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
      // 某些旧版 Safari 不支持 addEventListener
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
  options: Pick<UserSettings, 'speechRate' | 'preferredAccent'>,
): void {
  if (
    typeof window === 'undefined' ||
    !('speechSynthesis' in window) ||
    typeof SpeechSynthesisUtterance === 'undefined'
  ) {
    return;
  }

  try {
    const synth = window.speechSynthesis;
    // 仅在正在播放或队列有待播任务时打断，避免无谓 cancel() 触发 iOS Safari 偶发吞音
    if (synth.speaking || synth.pending) {
      synth.cancel();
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
    };
    utterance.onend = release;
    utterance.onerror = release;
    activeUtterance = utterance;

    synth.speak(utterance);
  } catch {
    // 静默兜底，避免影响刷词交互
  }
}

/**
 * 双引擎朗读英文文本：
 * 1. 主引擎（HTML5 Audio + 有道在线发音）：在 onClick 同步回调中走媒体通道播放，解决 iPhone 物理静音键下无声问题。
 * 2. 自动兜底（Web Speech API）：离线、Audio 不可用、play() 报错或 onerror 时自动回退到系统本地离线语音。
 */
export function speakText(
  text: string,
  options: Pick<UserSettings, 'speechRate' | 'preferredAccent'>,
): void {
  const trimmed = text.trim();
  if (!trimmed) return;

  const currentSeq = ++playbackSeq;
  // 先停止可能正在进行的 Web Speech 朗读
  stopWebSpeech();

  const isOffline =
    typeof navigator !== 'undefined' && navigator.onLine === false;
  const audio = isOffline ? null : getSharedAudio();

  if (!audio) {
    if (sharedAudio) {
      try {
        sharedAudio.onerror = null;
        sharedAudio.pause();
      } catch {
        // ignore
      }
    }
    speakWithWebSpeech(trimmed, options);
    return;
  }

  let hasFallenBack = false;
  const triggerFallback = () => {
    // 若已被新的朗读请求或 stopSpeech() 取代，不再误触发旧词兜底
    if (hasFallenBack || currentSeq !== playbackSeq) return;
    hasFallenBack = true;
    audio.onerror = null;
    speakWithWebSpeech(trimmed, options);
  };

  try {
    const rate = clampRate(options.speechRate);
    const url = buildYoudaoVoiceUrl(trimmed, options.preferredAccent);

    audio.onerror = null;
    audio.pause();
    audio.src = url;
    audio.defaultPlaybackRate = rate;
    audio.playbackRate = rate;
    audio.onerror = () => {
      triggerFallback();
    };

    const playPromise = audio.play();
    if (playPromise && typeof playPromise.catch === 'function') {
      playPromise.catch(() => {
        triggerFallback();
      });
    }
  } catch {
    triggerFallback();
  }
}

/**
 * 同时停止 HTML5 Audio 与 Web Speech API 朗读
 */
export function stopSpeech(): void {
  playbackSeq += 1;

  if (sharedAudio) {
    try {
      sharedAudio.onerror = null;
      sharedAudio.pause();
    } catch {
      // ignore
    }
  }

  stopWebSpeech();
}

export function isSpeechSupported(): boolean {
  if (typeof window === 'undefined') return false;
  return typeof Audio !== 'undefined' || 'speechSynthesis' in window;
}

/** 仅供单元测试重置内部单例状态 */
export function __resetSpeechForTest(): void {
  playbackSeq = 0;
  sharedAudio = null;
  activeUtterance = null;
  cachedVoices = [];
  listenerAttached = false;
}
