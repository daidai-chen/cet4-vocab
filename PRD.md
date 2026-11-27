# 个人四级与兴趣双词库背词网站 — PRD 与技术方案

## 1. 产品定位与核心目标

面向个人日常高频使用的移动端优先（Mobile-First）背单词 PWA 网站，部署后通过 Safari「添加到主屏幕」在 iPhone 上原生化使用。

- **学习策略**：主抓「认读 + 听觉反应」（2 秒内反应出核心意思），不做拼写输入测试；采用动态间隔重复算法，避免固定艾宾浩斯复习表引发的复习雪崩。
    
- **每日三段式节奏**：
    
    1. **早间 / 通勤（约 15 分钟）**：清空所有到期的旧词复习队列。
        
    2. **午间 / 下午（约 15 分钟）**：学习每日新词（默认 40 词，拆分为每组 10 词，学完本组后对未熟练词立即巩固）。
        
    3. **睡前（5～10 分钟）**：极速回顾「今天新学的词 + 今天点过『忘了』的顽固词」。
        
- **存储策略**：纯本地存储（零登录、离线秒开）+ 一键 JSON 全量导出/导入备份，同时在代码架构上隔离存储层，便于未来平滑扩展至云端同步。
    

## 2. 技术栈与项目结构

### 2.1 推荐技术栈

- **前端框架**：React 18 + TypeScript + Vite
    
- **样式方案**：Tailwind CSS（支持自动适配深色模式，方便睡前护眼使用）
    
- **图标库**：`lucide-react`
    
- **PWA 离线支持**：`vite-plugin-pwa`（缓存应用外壳与静态词库 JSON，支持断网秒开）
    
- **部署目标**：纯静态托管（Vercel / Cloudflare Pages / GitHub Pages）
    

### 2.2 约定目录结构

Plaintext

```
project-root/
├── public/
│   ├── data/
│   │   └── cet4_words.json      # 外部已清洗好的四级词库文件（只读）
│   └── icons/                   # PWA 桌面图标 (192x192, 512x512, apple-touch-icon)
├── src/
│   ├── types/vocab.ts           # 词条、学习进度、设置、备份的类型定义
│   ├── core/srs.ts              # 4 档动态间隔重复算法（纯函数，无副作用）
│   ├── services/
│   │   ├── storage.ts           # 存储适配层（当前实现 localStorage，预留异步接口）
│   │   ├── speech.ts            # Web Speech API 封装（含 iOS Safari 音频解锁）
│   │   └── deckLoader.ts        # 静态四级词库加载与兴趣词库合并逻辑
│   ├── components/              # 卡片、评分栏、撤销条、添加兴趣词弹窗等
│   ├── pages/                   # 今日学习页、背词全屏页、词库管理页、设置备份页
│   └── App.tsx
└── PRD.md
```

## 3. 数据结构设计（静态词库与动态状态分离）

**核心原则**：静态词库内容与个人学习记录严格拆开存储，通过 `word.id` 关联。更新或增删词库内容时，不得覆盖或丢失已有学习进度。

### 3.1 词条通用结构（`WordItem`）

「四级主线（`cet4`）」与「兴趣支线（`interest`）」共用同一结构。`public/data/cet4_words.json` 已按此格式生成：

TypeScript

```
export type DeckType = 'cet4' | 'interest';

export interface WordMeaning {
  pos: string; // 词性，如 "vt"、"n"、"短语"，可为空
  cn: string;  // 核心中文释义
}

export interface WordExample {
  en: string;  // 英文例句
  cn: string;  // 中文翻译，可为空
}

export interface WordItem {
  id: string;             // 全局唯一 ID，如 "cet4_0001" 或 "interest_1732700000"
  deck: DeckType;         // "cet4" | "interest"
  word: string;           // 单词或短语（朗读目标）
  phonetic: string;       // 音标，为空时前端自动隐藏
  meanings: WordMeaning[];
  examples: WordExample[];
  source: string;         // 兴趣支线来源标签，如 "比赛采访"、"说唱歌词"、"文章生词"
  note: string;           // 语境笔记（可选）
}
```

### 3.2 单词学习进度结构（`WordProgress`）

以 `Record<string, WordProgress>` 字典形式存储，键为 `word.id`：

TypeScript

```
export type CardStatus = 'new' | 'learning' | 'review' | 'killed';

export interface WordProgress {
  wordId: string;
  status: CardStatus;
  reps: number;             // 连续记住次数
  interval: number;         // 当前间隔天数（整数，单位：天）
  ease: number;             // 简易度因子，默认 2.5，范围 [1.3, 3.0]
  lapses: number;           // 遗忘总次数
  nextReviewDate: string;   // 下次复习本地日期 "YYYY-MM-DD"（避免 24 小时跨时区漂移）
  learnedDate?: string;     // 首次学习日期 "YYYY-MM-DD"（用于统计今日新词额度与睡前扫词）
  lastForgotDate?: string;  // 最近一次点「忘了」的日期 "YYYY-MM-DD"（用于睡前扫词）
  updatedAt: number;        // 时间戳（ms）
}
```

### 3.3 全量本地存储与备份文件结构（`AppBackupData`）

TypeScript

```
export interface UserSettings {
  dailyNewLimit: number;    // 每日新词目标，默认 40
  batchSize: number;        // 每组新词数量，默认 10
  autoSpeak: boolean;       // 正面自动朗读开关，默认 true
  speechRate: number;       // 语速 0.7 ~ 1.3，默认 1.0
  preferredAccent: 'en-US' | 'en-GB'; // 默认 'en-US'
}

export interface AppBackupData {
  schemaVersion: 1;
  exportedAt: string;                      // ISO 时间戳
  settings: UserSettings;
  interestWords: WordItem[];               // 用户自定义的兴趣支线词条
  progressMap: Record<string, WordProgress>;
}
```

## 4. 核心算法规格：4 档动态间隔重复（`src/core/srs.ts`）

采用基于本地日期字符串（`YYYY-MM-DD`，凌晨 04:00 作为学习日切分点，熬夜刷词不会算错天数）的简化版 SM-2 算法，避免复习时间精确到分钟导致早晨看不到待复习词。

翻面后用户选择 4 档反馈（外加独立的「斩词」操作）：

|**反馈操作**|**本轮会话队列行为**|**reps 与 ease 变更**|**interval 与 nextReviewDate 计算**|
|---|---|---|---|
|**忘了 (`again`)**|**立即重插回本轮队列**（插在当前位置后 3～5 张处，若剩余不足则放末尾），直到本轮选出非「忘了」才结束|`reps = 0`；`lapses += 1`；`ease = max(1.3, ease - 0.2)`；记录 `lastForgotDate = today`|`interval = 1`，`nextReviewDate = today + 1 天`|
|**模糊 (`hard`)**|若为本轮新词，放回本轮末尾再确认一次；若为复习词则移出本轮|`ease = max(1.3, ease - 0.15)`；`reps` 保持不变（新词设为 1）|新词/首轮：`interval = 1`；复习词：`interval = max(1, round(interval * 1.2))`；`nextReviewDate = today + interval 天`|
|**认识 (`good`)**|移出本轮队列|`reps += 1`；`ease` 不变|`reps === 1` → `1` 天；`reps === 2` → `4` 天；`reps >= 3` → `round(interval * ease)` 天|
|**太简单 (`easy`)**|移出本轮队列|`reps += 1`；`ease = min(3.0, ease + 0.15)`|`reps === 1` → `4` 天；`reps >= 2` → `max(interval + 2, round(interval * ease * 1.3))` 天|
|**斩词 (`kill`)**|立即移出本轮；**若在新词模式中，立即从词库补抽 1 个未学新词填补空位**|`status = 'killed'`，永久退出所有复习与睡前队列|**绝不计入今日 40 词新词额度**；支持撤销与在词库页「取消斩词」|

**按钮预览提示**：4 个反馈按钮下方用小号浅色字实时显示本次点击后的下次复习提示（例如：`忘了 · 本轮重现`、`模糊 · 1天后`、`认识 · 4天后`、`太简单 · 9天后`），提升反馈确定感。

## 5. 功能模块与页面设计

整体采用极简无干扰风格，底部固定 3 个主 Tab（进入背词页后隐藏底部 Tab，进入全屏专注态）。

### 5.1 「今日学习」首页（Home）

- **顶部词库切换胶囊**：一键切换 **`四级主线`** / **`兴趣支线`**（支持同时显示各词库剩余生词数）。
    
- **今日进度概览卡片**：展示今日已学新词（如 `10 / 40`）、已复习旧词数、已斩熟词总数。
    
- **三段式任务入口按钮**（直接对应每日学习节奏）：
    
    1. **早间清空复习**：显示当前到期词数（`nextReviewDate <= today && status !== 'killed'`），点击直接开始；若为 0 显示「今日复习已清空」。
        
    2. **学习新词（每组 10 词）**：显示今日新词进度条（默认上限 40 词，满额后仍允许点「再多学一组」加练）。
        
    3. **睡前极速扫词**：自动汇总 `learnedDate === today || lastForgotDate === today`（且非 `killed`）的词条。此模式采用轻量刷卡（仅展示「记住了 / 还是忘」，选「还是忘」则放回本轮末尾继续过，不打乱正式 SRS 间隔）。
        

### 5.2 全屏闪卡背词页（Study Session）

严格贯彻「**眼耳同步，先想后看**」交互：

- **顶部状态栏**：返回按钮、本轮进度条（如 `4 / 10`）、撤销上一步（Undo）按钮（防止手滑误点「斩词」或错按评分，点击可恢复上一张卡片及其之前的状态）。
    
- **卡片正面（未翻面）**：
    
    - 仅居中大字展示 **英文单词/短语**、**音标**（为空时隐藏）以及 **重新朗读喇叭按钮**。
        
    - 进入卡片自动朗读一遍单词（遵守第 6 节 iOS 音频解锁规则）。
        
    - 底部操作区：主按钮为大面积「**查看释义**」（同时支持点击卡片空白处翻面）；侧边或右上角提供清晰但防误触的「**斩词**」按钮（熟词直接跳过）。
        
- **卡片背面（已翻面）**：
    
    - 顶部保留单词、音标和朗读按钮。
        
    - **核心释义区**：逐行展示 `pos` 标签 + 中文释义。
        
    - **双语例句区**：最多展示 2 条例句，点击英文例句可触发单句朗读。
        
    - **来源与笔记区**（仅当 `source` 或 `note` 非空时显示）：以浅色标签展示来源（如 `比赛采访`）和语境笔记。
        
    - **底部固定 4 档评分栏**（位于单手拇指舒适区）：横排等宽放置 `忘了`（红）、`模糊`（橙）、`认识`（绿）、`太简单`（蓝），右上角仍保留「斩词」入口。
        

### 5.3 「词库与兴趣收录」页（Decks）

- **快速添加兴趣词（「+ 添加兴趣词」悬浮/顶部按钮）**：
    
    - 表单极简化，专为 Mac 复制 → iPhone 通用剪贴板粘贴优化：单词/短语（必填）、中文释义（必填）、英文例句（选填）、例句翻译（选填）、来源快捷标签胶囊（预设 `比赛采访` / `说唱歌词` / `文章生词` / `自定义`）、语境笔记（选填）。
        
    - 保存后立即写入 `interestWords` 并进入兴趣支线待学队列。
        
- **词表搜索与筛选**：
    
    - 支持按关键词搜索英文或中文。
        
    - 按状态筛选：`全部` / `未学` / `学习中` / `已斩词`。
        
    - 针对「已斩词」提供一键「**恢复学习**」按钮；针对兴趣词支持编辑和删除。
        

### 5.4 「设置与数据备份」页（Settings）

- **学习参数设置**：每日新词目标（默认 40）、每组新词数（默认 10）、正面自动朗读开关、朗读语速滑块（`0.8x`～`1.2x`）、美音/英音偏好。
    
- **数据防丢备份（核心功能）**：
    
    - **导出全量备份（JSON）**：一键触发下载 `vocab-backup-YYYY-MM-DD.json`（在 iOS Safari 中可直接存入「文件 / iCloud 云盘」），并展示上次导出时间提醒（若超过 7 天未备份显示温和提示条）。
        
    - **导入恢复备份（JSON）**：选择备份文件后先做格式校验并预览统计信息（含多少条学习记录、多少条兴趣词），经用户确认后覆盖恢复。
        
- **初始化示例数据**：首次打开且兴趣词库为空时，预置 3 条示例兴趣表达（如 `lock in`），方便立刻体验双词库切换，用户可随时删改。
    

## 6. 关键工程细节与避坑规范（必读）

### 6.1 iOS Safari `Web Speech API` 自动朗读避坑（核心）

iOS Safari 禁止在非用户直接手势上下文（例如 React 的 `useEffect` 异步渲染后）调用 `window.speechSynthesis.speak()`，直接写会导致手机上完全无声。开发时必须遵循以下实现：

1. **手势内同步触发**：
    
    - 点击首页「开始复习 / 开始学习」按钮进入背词页时，在 `onClick` 回调中**同步**调用 `speak(firstCard.word)` 解锁音频上下文并朗读第 1 张卡。
        
    - 点击底部 4 档评分按钮或「斩词」切换到下一张卡时，预先算出 `nextCard`，在同一个 `onClick` 事件回调中**同步**调用 `speak(nextCard.word)`，**不要**把自动朗读写在 `useEffect([currentCard])` 里。
        
2. **打断防排队**：每次 `speak()` 前必须先执行 `window.speechSynthesis.cancel()`，防止快速刷词时语音积压延迟。
    
3. **音色兜底**：优先匹配 `en-US`（如 `Samantha`、`Aaron` 等本地高清语音），监听 `voiceschanged` 事件异步缓存语音列表；若找不到对应口音则回退到任意 `en` 开头语音。
    

### 6.2 iPhone PWA 体验适配

- `index.html` 必须配置：
    
    - `<meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no, viewport-fit=cover" />`
        
    - `<meta name="apple-mobile-web-app-capable" content="yes" />`
        
    - `<meta name="apple-mobile-web-app-status-bar-style" content="black-translucent" />`
        
- 页面顶部与底部固定栏必须适配刘海屏与底部 Home Indicator 安全区（`pt-[env(safe-area-inset-top)]`、`pb-[env(safe-area-inset-bottom)]`）。
    
- 所有按钮与闪卡区域设置 `touch-action: manipulation` 与 `select-none`，杜绝快速连点触发页面缩放或误选文本。
    

### 6.3 存储层解耦设计（`src/services/storage.ts`）

将所有读写逻辑统一封装为 `StorageAdapter` 接口（如 `loadBackupData()`、`saveProgress()`、`saveInterestWords()`、`saveSettings()`）。当前默认实现基于 `localStorage`（命名空间前缀 `cet4_app_v1_`），并做 `try/catch` 容错。后续若接入 Supabase，仅需替换此文件实现即可，无需改动业务组件。

## 7. 验收清单（MVP 完成标准）

1. 将 `cet4_words.json` 放入 `public/data/` 后，应用可完整加载约 3700 个四级词且首页无卡顿。
    
2. 新词模式下点击「斩词」时，当前组自动补入新词，且今日新词计数不增加；点击「撤销」能准确回退。
    
3. 卡片选「忘了」后，该词必定在本轮会话中再次出现，且当日「睡前极速扫词」中能看到它。
    
4. 在 iPhone Safari 实机测试：翻切下一张卡能正常自动朗读单词，不静音、不卡顿。
    
5. 导出 JSON 备份后清空浏览器缓存，再重新导入该 JSON，四级学习进度与自定义兴趣词 100% 还原。