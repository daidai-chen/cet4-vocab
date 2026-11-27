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

const MAX_CACHE_ENTRIES = 40;
const MAX_CHUNK_LENGTH = 80;
const PLAYBACK_TIMEOUT_MS = 3000;

export type SpeechOptions = Pick<
  UserSettings,
  'speechRate' | 'preferredAccent'
> & {
  onEnd?: () => void;
};

let cachedVoices: SpeechSynthesisVoice[] = [];
let listenerAttached = false;
// 模块级复用同一个 HTMLAudioElement 单例（不设置 crossOrigin，避免触发跨域拦截）
let sharedAudio: HTMLAudioElement | null = null;
// 模块级持有当前朗读实例，防止 iOS Safari 提前 GC 导致长例句截断或偶发吞音
let activeUtterance: SpeechSynthesisUtterance | null = null;
// 递增播放序号：防止快速切卡或 stopSpeech() 导致旧请求的中断报错误触发兜底
let playbackSeq = 0;
let activeTimeoutId: ReturnType<typeof setTimeout> | null = null;
let activeOnEnd: (() => void) | null = null;

// LRU Blob URL 缓存（最多保留 40 条，超出时 revokeObjectURL 释放内存）
const blobUrlCache = new Map<string, string>();
// 当 fetch 跨域受限时的 Audio 预热缓存（同样限制最多 40 条）
const fallbackAudioCache = new Map<string, HTMLAudioElement>();
const inFlightPreloads = new Set<string>();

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

function clearPlaybackTimeout(): void {
  if (activeTimeoutId !== null) {
    clearTimeout(activeTimeoutId);
    activeTimeoutId = null;
  }
}

function flushActiveOnEnd(): void {
  const cb = activeOnEnd;
  activeOnEnd = null;
  cb?.();
}

/**
 * 清洗待朗读英文文本：去除 HTML 实体、多余换行与非常规符号，提升有道接口识别率。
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
    // 清理括号内词典注释中可能含有的 `=` 等非常规符号，保留英文常用字符与标点
    .replace(/[^A-Za-z0-9\s.,!?;:'"()-]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * 长句自动分段：超过 80 字符时按句末标点与逗号拆分成短分句队列，避开有道长句限制。
 */
export function splitIntoSpeechChunks(
  rawText: string,
  maxLen: number = MAX_CHUNK_LENGTH,
): string[] {
  const cleaned = sanitizeSpeechText(rawText);
  if (!cleaned) return [];
  if (cleaned.length <= maxLen) return [cleaned];

  const rawPieces: string[] = [];

  // 第一步：按句号/问号/感叹号/分号拆句
  const sentences = cleaned.match(/[^.!?;]+[.!?;]?/g) ?? [cleaned];

  for (const sentence of sentences) {
    const s = sentence.trim();
    if (!s) continue;
    if (s.length <= maxLen) {
      rawPieces.push(s);
      continue;
    }

    // 第二步：超长单句按逗号/冒号再拆分
    const clauses = s.match(/[^,:]+[,:]?/g) ?? [s];
    for (const clause of clauses) {
      const c = clause.trim();
      if (!c) continue;
      if (c.length <= maxLen) {
        rawPieces.push(c);
        continue;
      }

      // 第三步：单个子句仍超过 maxLen 时按空格词边界拆分
      const words = c.split(/\s+/);
      let current = '';
      for (const word of words) {
        if (!current) {
          current = word;
        } else if (current.length + 1 + word.length <= maxLen) {
          current = `${current} ${word}`;
        } else {
          rawPieces.push(current);
          current = word;
        }
      }
      if (current) {
        rawPieces.push(current);
      }
    }
  }

  // 合并相邻的极短分句（保证合并后仍 <= maxLen），减少不必要的连续请求次数
  const merged: string[] = [];
  for (const piece of rawPieces) {
    if (merged.length === 0) {
      merged.push(piece);
    } else {
      const last = merged[merged.length - 1];
      if (last.length + 1 + piece.length <= maxLen) {
        merged[merged.length - 1] = `${last} ${piece}`;
      } else {
        merged.push(piece);
      }
    }
  }

  return merged;
}

export function buildYoudaoVoiceUrl(
  chunk: string,
  accent: 'en-US' | 'en-GB',
): string {
  const type = accent === 'en-GB' ? 1 : 2;
  return `https://dict.youdao.com/dictvoice?audio=${encodeURIComponent(chunk)}&type=${type}&le=eng`;
}

function getCachedBlobUrl(url: string): string | undefined {
  const cached = blobUrlCache.get(url);
  if (!cached) return undefined;
  // 刷新 LRU 顺序
  blobUrlCache.delete(url);
  blobUrlCache.set(url, cached);
  return cached;
}

function setCachedBlobUrl(url: string, blobUrl: string): void {
  if (blobUrlCache.has(url)) {
    const existing = blobUrlCache.get(url);
    blobUrlCache.delete(url);
    if (existing && existing !== blobUrl) {
      try {
        URL.revokeObjectURL(existing);
      } catch {
        // ignore
      }
    }
  } else if (blobUrlCache.size >= MAX_CACHE_ENTRIES) {
    const oldestKey = blobUrlCache.keys().next().value;
    if (oldestKey !== undefined) {
      const oldestBlobUrl = blobUrlCache.get(oldestKey);
      blobUrlCache.delete(oldestKey);
      if (oldestBlobUrl) {
        try {
          URL.revokeObjectURL(oldestBlobUrl);
        } catch {
          // ignore
        }
      }
    }
  }
  blobUrlCache.set(url, blobUrl);
}

function warmAudioElement(url: string): void {
  if (typeof window === 'undefined' || typeof Audio === 'undefined') return;
  if (fallbackAudioCache.has(url)) {
    const existing = fallbackAudioCache.get(url)!;
    fallbackAudioCache.delete(url);
    fallbackAudioCache.set(url, existing);
    return;
  }
  if (fallbackAudioCache.size >= MAX_CACHE_ENTRIES) {
    const oldestKey = fallbackAudioCache.keys().next().value;
    if (oldestKey !== undefined) {
      const oldest = fallbackAudioCache.get(oldestKey);
      fallbackAudioCache.delete(oldestKey);
      if (oldest) {
        try {
          oldest.pause();
          oldest.src = '';
        } catch {
          // ignore
        }
      }
    }
  }
  try {
    const audio = new Audio(url);
    audio.preload = 'auto';
    audio.load?.();
    fallbackAudioCache.set(url, audio);
  } catch {
    // ignore
  }
}

async function preloadSingleUrl(url: string): Promise<void> {
  if (blobUrlCache.has(url) || fallbackAudioCache.has(url) || inFlightPreloads.has(url)) {
    return;
  }
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return;
  }

  inFlightPreloads.add(url);
  try {
    if (
      typeof fetch === 'function' &&
      typeof URL !== 'undefined' &&
      typeof URL.createObjectURL === 'function'
    ) {
      const response = await fetch(url);
      if (response.ok) {
        const blob = await response.blob();
        if (blob && blob.size > 0) {
          const objectUrl = URL.createObjectURL(blob);
          setCachedBlobUrl(url, objectUrl);
          return;
        }
      }
    }
    // 响应异常或环境不支持 Blob URL 时回退到隐藏 Audio 预热
    warmAudioElement(url);
  } catch {
    // fetch 触发 CORS 跨域拦截或网络异常时，回退为隐藏 new Audio(url) 预加载浏览器缓存
    warmAudioElement(url);
  } finally {
    inFlightPreloads.delete(url);
  }
}

/**
 * 后台悄悄预加载单词与例句音频：
 * 优先 fetch 缓存为内存 Blob URL（LRU 40 条），若跨域受限则回退为隐藏 Audio 预热浏览器缓存。
 */
export function preloadTexts(
  texts: string[],
  accent: 'en-US' | 'en-GB',
): void {
  if (typeof window === 'undefined') return;
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return;

  const urls = new Set<string>();
  for (const raw of texts) {
    const chunks = splitIntoSpeechChunks(raw);
    for (const chunk of chunks) {
      urls.add(buildYoudaoVoiceUrl(chunk, accent));
    }
  }

  for (const url of urls) {
    void preloadSingleUrl(url);
  }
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

function clearAudioHandlers(audio: HTMLAudioElement): void {
  audio.onerror = null;
  audio.onended = null;
  audio.onplaying = null;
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
 * 双引擎朗读英文文本（支持预加载缓存秒播、长句自动分段连播、3 秒超时兜底）：
 * 1. 主引擎（HTML5 Audio + 有道在线发音）：在 onClick 同步回调中走媒体通道播放，解决 iPhone 物理静音键下无声问题。
 * 2. 自动兜底（Web Speech API）：离线、Audio 不可用、play() 报错、onerror 或 3 秒超时未播时自动回退本地语音。
 */
export function speakText(text: string, options: SpeechOptions): void {
  const chunks = splitIntoSpeechChunks(text);
  if (chunks.length === 0) {
    options.onEnd?.();
    return;
  }

  const currentSeq = ++playbackSeq;
  clearPlaybackTimeout();
  flushActiveOnEnd();
  activeOnEnd = options.onEnd ?? null;

  // 先停止可能正在进行的 Web Speech 朗读
  stopWebSpeech();

  const isOffline =
    typeof navigator !== 'undefined' && navigator.onLine === false;
  const audio = isOffline ? null : getSharedAudio();

  if (!audio) {
    if (sharedAudio) {
      try {
        clearAudioHandlers(sharedAudio);
        sharedAudio.pause();
      } catch {
        // ignore
      }
    }
    speakWithWebSpeech(chunks.join(' '), options, currentSeq);
    return;
  }

  const rate = clampRate(options.speechRate);

  const playChunk = (index: number) => {
    if (currentSeq !== playbackSeq) return;
    if (index >= chunks.length) {
      clearPlaybackTimeout();
      clearAudioHandlers(audio);
      flushActiveOnEnd();
      return;
    }

    const chunk = chunks[index];
    const remoteUrl = buildYoudaoVoiceUrl(chunk, options.preferredAccent);
    const cachedBlobUrl = getCachedBlobUrl(remoteUrl);
    const srcToPlay = cachedBlobUrl ?? remoteUrl;

    let chunkSettled = false;
    const fallbackRemaining = () => {
      if (chunkSettled || currentSeq !== playbackSeq) return;
      chunkSettled = true;
      clearPlaybackTimeout();
      clearAudioHandlers(audio);
      try {
        audio.pause();
      } catch {
        // ignore
      }
      const remainingText = chunks.slice(index).join(' ');
      speakWithWebSpeech(remainingText, options, currentSeq);
    };

    try {
      clearAudioHandlers(audio);
      audio.pause();
      audio.src = srcToPlay;
      audio.defaultPlaybackRate = rate;
      audio.playbackRate = rate;

      // 3 秒超时兜底：若仍未触发开始播放则自动降级到 Web Speech API
      clearPlaybackTimeout();
      activeTimeoutId = setTimeout(() => {
        fallbackRemaining();
      }, PLAYBACK_TIMEOUT_MS);

      audio.onplaying = () => {
        if (currentSeq === playbackSeq) {
          clearPlaybackTimeout();
        }
      };

      audio.onended = () => {
        if (chunkSettled || currentSeq !== playbackSeq) return;
        chunkSettled = true;
        clearPlaybackTimeout();
        playChunk(index + 1);
      };

      audio.onerror = () => {
        fallbackRemaining();
      };

      const playPromise = audio.play();
      if (playPromise && typeof playPromise.catch === 'function') {
        playPromise.catch(() => {
          fallbackRemaining();
        });
      }
    } catch {
      fallbackRemaining();
    }
  };

  playChunk(0);
}

/**
 * 同时停止 HTML5 Audio、超时计时器与 Web Speech API 朗读
 */
export function stopSpeech(): void {
  playbackSeq += 1;
  clearPlaybackTimeout();
  flushActiveOnEnd();

  if (sharedAudio) {
    try {
      clearAudioHandlers(sharedAudio);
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

/** 仅供单元测试读取缓存大小与重置内部单例状态 */
export function __getSpeechCacheStatsForTest(): {
  blobCount: number;
  fallbackAudioCount: number;
} {
  return {
    blobCount: blobUrlCache.size,
    fallbackAudioCount: fallbackAudioCache.size,
  };
}

export function __resetSpeechForTest(): void {
  clearPlaybackTimeout();
  activeOnEnd = null;
  playbackSeq = 0;
  sharedAudio = null;
  activeUtterance = null;
  cachedVoices = [];
  listenerAttached = false;
  for (const blobUrl of blobUrlCache.values()) {
    try {
      URL.revokeObjectURL(blobUrl);
    } catch {
      // ignore
    }
  }
  blobUrlCache.clear();
  fallbackAudioCache.clear();
  inFlightPreloads.clear();
}
