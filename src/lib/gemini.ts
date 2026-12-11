const KEY_STORAGE = 'scene-lab:gemini-key:v1';
const AI_MODE_STORAGE = 'scene-lab:ai-mode:v1';
const PROXY_URL_STORAGE = 'scene-lab:vertex-proxy-url:v1';
const PROXY_PASSCODE_STORAGE = 'scene-lab:vertex-proxy-passcode:v1';
const MODEL_STORAGE = 'scene-lab:gemini-model:v1';
const MODELS_CACHE_STORAGE = 'scene-lab:gemini-models-cache:v2';
const MODELS_CACHE_TTL_MS = 12 * 60 * 60 * 1000;

export const DEFAULT_VERTEX_PROXY_URL =
  ((import.meta as ImportMeta & { env?: Record<string, string | undefined> }).env?.VITE_VERTEX_PROXY_URL ?? '')
    .trim()
    .replace(/\/+$/, '') || 'https://jp-vertex-proxy-401057077550.asia-northeast1.run.app';

export const AUTO_MODEL_ID = 'auto';

export type AiProviderMode = 'vertex-proxy' | 'api-key';

export interface AiConnectionConfig {
  mode: AiProviderMode;
  apiKey: string;
  proxyUrl: string;
  proxyPasscode: string;
}

export type AiConnectionInput = AiConnectionConfig | string;

export type FallbackReason = 'timeout' | 'rate_limit' | 'unavailable' | 'server_error' | 'error';

export interface ModelOption {
  id: string;
  label: string;
}

export const GEMINI_MODELS: ModelOption[] = [
  { id: 'gemini-4-carbon', label: 'Gemini 4 Carbon（最高智力・旗舰推荐）' },
  { id: 'gemini-4-argon', label: 'Gemini 4 Argon（高阶推理）' },
  { id: 'gemini-4-hydrogen', label: 'Gemini 4 Hydrogen（均衡快）' },
  { id: 'gemini-3.8-flash', label: 'Gemini 3.8 Flash（极速稳定）' },
  { id: 'gemini-3.5-flash', label: 'Gemini 3.5 Flash' },
];

const NON_CHAT_MODEL_RE =
  /tts|image|imagen|veo|lyria|embedding|aqa|robotics|computer-use|native-audio|live|learnlm|vision|gemma|bison|gecko|dialog|transcribe|customtools/i;

/**
 * 为「自动模式」挑选最高智力优先的候选链：
 * Ultra -> Carbon -> Argon / Pro -> Hydrogen -> Flash（末位保留快速 Flash 兜底）。
 */
export function pickAutoCandidates(availableModels: ModelOption[]): string[] {
  const usable = availableModels
    .map((m) => m.id)
    .filter((id) => id && !NON_CHAT_MODEL_RE.test(id));

  const picked: string[] = [];
  const pushUnique = (id: string | undefined) => {
    if (id && !picked.includes(id)) picked.push(id);
  };

  pushUnique(usable.find((id) => /\bultra\b/i.test(id)));
  pushUnique(usable.find((id) => /\bcarbon\b/i.test(id)));
  pushUnique(usable.find((id) => /\bargon\b|\bpro\b/i.test(id)));
  pushUnique(usable.find((id) => /\bhydrogen\b/i.test(id)));
  const topFlash =
    usable.find((id) => /\bflash\b/i.test(id) && !/lite|mini|nano/i.test(id)) ??
    usable.find((id) => /\bflash\b/i.test(id));
  pushUnique(topFlash);

  for (const id of usable) {
    if (picked.length >= 4) break;
    pushUnique(id);
  }

  if (!picked.some((id) => /\bflash\b/i.test(id))) {
    if (picked.length >= 4) picked.pop();
    pushUnique('gemini-3.8-flash');
  }

  return picked.length
    ? picked.slice(0, 4)
    : ['gemini-4-carbon', 'gemini-4-argon', 'gemini-4-hydrogen', 'gemini-3.8-flash'];
}

function scoreGeminiModel(id: string): number {
  const lower = id.toLowerCase();
  const verMatch = lower.match(/^gemini-(\d+)(?:\.(\d+))?/);
  const major = verMatch ? Number(verMatch[1]) : 0;
  const minor = verMatch && verMatch[2] ? Number(verMatch[2]) / 10 : 0;
  const versionScore = (major + minor) * 1000;

  let tierScore = 40;
  if (/\bultra\b/.test(lower)) tierScore = 95;
  else if (/\bcarbon\b/.test(lower)) tierScore = 90;
  else if (/\bpro\b|\bargon\b/.test(lower)) tierScore = 80;
  else if (/\bhydrogen\b/.test(lower)) tierScore = 65;
  else if (/flash-lite|\blite\b|\bnano\b|\bmini\b/.test(lower)) tierScore = 25;
  else if (/\bflash\b/.test(lower)) tierScore = 50;

  let stabilityPenalty = 0;
  if (/preview|exp/.test(lower)) stabilityPenalty -= 5;
  if (/-\d{2}-\d{2}$|-\d{3}$|-\d{4}$/.test(lower)) stabilityPenalty -= 10;
  if (/latest$/.test(lower)) stabilityPenalty += 2;

  return versionScore + tierScore + stabilityPenalty;
}

function keyFingerprint(key: string): string {
  const trimmed = key.trim();
  if (!trimmed) return '';
  return `${trimmed.slice(0, 6)}:${trimmed.slice(-4)}:${trimmed.length}`;
}

function normalizeProxyUrl(url: string): string {
  const trimmed = url.trim().replace(/\/+$/, '');
  return trimmed || DEFAULT_VERTEX_PROXY_URL;
}

export function normalizeConnection(input: AiConnectionInput): AiConnectionConfig {
  if (typeof input === 'string') {
    return {
      mode: 'api-key',
      apiKey: input.trim(),
      proxyUrl: DEFAULT_VERTEX_PROXY_URL,
      proxyPasscode: '',
    };
  }
  return {
    mode: input.mode,
    apiKey: input.apiKey.trim(),
    proxyUrl: normalizeProxyUrl(input.proxyUrl),
    proxyPasscode: input.proxyPasscode.trim(),
  };
}

export function hasActiveConnection(input: AiConnectionInput): boolean {
  const conn = normalizeConnection(input);
  return conn.mode === 'vertex-proxy'
    ? Boolean(conn.proxyUrl && conn.proxyPasscode)
    : Boolean(conn.apiKey);
}

export function connectionFingerprint(input: AiConnectionInput): string {
  const conn = normalizeConnection(input);
  if (conn.mode === 'vertex-proxy') {
    if (!conn.proxyUrl || !conn.proxyPasscode) return '';
    return `proxy:${conn.proxyUrl}:${keyFingerprint(conn.proxyPasscode)}`;
  }
  return conn.apiKey ? `key:${keyFingerprint(conn.apiKey)}` : '';
}

export function loadCachedModels(connection: AiConnectionInput): {
  models: ModelOption[];
  fresh: boolean;
  fromCache: boolean;
} {
  try {
    const fp = connectionFingerprint(connection);
    const raw = localStorage.getItem(MODELS_CACHE_STORAGE);
    if (!fp || !raw) return { models: GEMINI_MODELS, fresh: false, fromCache: false };
    const parsed = JSON.parse(raw) as {
      keyFp?: string;
      fetchedAt?: number;
      models?: ModelOption[];
    };
    if (
      parsed.keyFp === fp &&
      Array.isArray(parsed.models) &&
      parsed.models.length > 0
    ) {
      const fresh = typeof parsed.fetchedAt === 'number' && Date.now() - parsed.fetchedAt < MODELS_CACHE_TTL_MS;
      return { models: parsed.models, fresh, fromCache: true };
    }
  } catch {
    // 忽略缓存解析失败。
  }
  return { models: GEMINI_MODELS, fresh: false, fromCache: false };
}

export async function fetchAvailableModels(
  connection: AiConnectionInput,
  options?: { force?: boolean; signal?: AbortSignal; timeoutMs?: number },
): Promise<ModelOption[]> {
  const conn = normalizeConnection(connection);
  if (!hasActiveConnection(conn)) return GEMINI_MODELS;

  const cached = loadCachedModels(conn);
  if (!options?.force && cached.fresh) {
    return cached.models;
  }

  const timeoutGuard = createTimeoutSignal(options?.signal, options?.timeoutMs ?? 6000);
  let response: Response;
  try {
    response =
      conn.mode === 'vertex-proxy'
        ? await fetch(`${conn.proxyUrl}/v1/models`, {
            method: 'GET',
            headers: { 'x-proxy-passcode': conn.proxyPasscode },
            signal: timeoutGuard.signal,
          })
        : await fetch(
            'https://generativelanguage.googleapis.com/v1beta/models?pageSize=200',
            {
              method: 'GET',
              headers: { 'x-goog-api-key': conn.apiKey },
              signal: timeoutGuard.signal,
            },
          );
  } catch {
    return cached.models;
  } finally {
    timeoutGuard.cleanup();
  }
  if (!response.ok) {
    return cached.models;
  }

  const data = (await response.json()) as {
    models?: Array<{
      id?: string;
      label?: string;
      name?: string;
      displayName?: string;
      supportedGenerationMethods?: string[];
    }>;
  };
  const rawList = Array.isArray(data.models) ? data.models : [];

  let models: ModelOption[];
  if (conn.mode === 'vertex-proxy') {
    models = rawList
      .map((item) => {
        const id = (item.id ?? item.name ?? '').replace(/^models\//, '').trim();
        if (!id || id === 'gemini-2.5-flash') return null;
        const known = GEMINI_MODELS.find((m) => m.id === id);
        return { id, label: known?.label ?? item.label?.trim() ?? id };
      })
      .filter((item): item is ModelOption => Boolean(item));
  } else {
    const filtered = rawList
      .filter((item) => {
        const id = (item.name ?? '').replace(/^models\//, '');
        if (!/^gemini-\d/i.test(id)) return false;
        if (NON_CHAT_MODEL_RE.test(id)) return false;
        const methods = item.supportedGenerationMethods ?? [];
        return methods.includes('generateContent');
      })
      .map((item) => {
        const id = (item.name ?? '').replace(/^models\//, '');
        const known = GEMINI_MODELS.find((m) => m.id === id);
        const label = known?.label ?? (item.displayName?.trim() || id);
        return { id, label, score: scoreGeminiModel(id) };
      })
      .sort((a, b) => b.score - a.score || a.id.localeCompare(b.id));

    // 去重并限制展示前 12 个主流候选，避免旧快照刷屏
    const seen = new Set<string>();
    models = [];
    for (const item of filtered) {
      if (seen.has(item.id)) continue;
      seen.add(item.id);
      models.push({ id: item.id, label: item.label });
      if (models.length >= 12) break;
    }
  }

  if (!models.length) return cached.models;

  try {
    localStorage.setItem(
      MODELS_CACHE_STORAGE,
      JSON.stringify({
        keyFp: connectionFingerprint(conn),
        fetchedAt: Date.now(),
        models,
      }),
    );
  } catch {
    // 隐私模式忽略。
  }
  return models;
}

export interface ChatMessage {
  role: 'user' | 'assistant';
  text: string;
}

export function loadKey(): string {
  try {
    return localStorage.getItem(KEY_STORAGE) ?? '';
  } catch {
    return '';
  }
}

export function loadConnectionConfig(): AiConnectionConfig {
  try {
    const apiKey = (localStorage.getItem(KEY_STORAGE) ?? '').trim();
    const proxyUrl = normalizeProxyUrl(localStorage.getItem(PROXY_URL_STORAGE) ?? '');
    const proxyPasscode = (localStorage.getItem(PROXY_PASSCODE_STORAGE) ?? '').trim();
    const savedMode = localStorage.getItem(AI_MODE_STORAGE);
    let mode: AiProviderMode;
    if (savedMode === 'vertex-proxy' || savedMode === 'api-key') {
      mode = savedMode;
    } else if (apiKey && !proxyPasscode) {
      mode = 'api-key';
    } else {
      mode = 'vertex-proxy';
    }
    return { mode, apiKey, proxyUrl, proxyPasscode };
  } catch {
    return {
      mode: 'vertex-proxy',
      apiKey: '',
      proxyUrl: DEFAULT_VERTEX_PROXY_URL,
      proxyPasscode: '',
    };
  }
}

export function saveConnectionConfig(config: AiConnectionConfig): void {
  const norm = normalizeConnection(config);
  try {
    localStorage.setItem(AI_MODE_STORAGE, norm.mode);
    if (norm.proxyUrl) {
      localStorage.setItem(PROXY_URL_STORAGE, norm.proxyUrl);
    } else {
      localStorage.removeItem(PROXY_URL_STORAGE);
    }
    if (norm.proxyPasscode) {
      localStorage.setItem(PROXY_PASSCODE_STORAGE, norm.proxyPasscode);
    } else {
      localStorage.removeItem(PROXY_PASSCODE_STORAGE);
    }
    if (norm.apiKey) {
      localStorage.setItem(KEY_STORAGE, norm.apiKey);
    } else {
      localStorage.removeItem(KEY_STORAGE);
    }
  } catch {
    // 隐私模式禁用 localStorage 时静默失败。
  }
  clearModelCooldowns();
}

export function clearConnectionConfig(mode?: AiProviderMode): AiConnectionConfig {
  const current = loadConnectionConfig();
  const targetMode = mode ?? current.mode;
  try {
    if (targetMode === 'vertex-proxy') {
      localStorage.removeItem(PROXY_PASSCODE_STORAGE);
    } else {
      localStorage.removeItem(KEY_STORAGE);
    }
    localStorage.removeItem(MODELS_CACHE_STORAGE);
  } catch {
    // 同上。
  }
  clearModelCooldowns();
  return loadConnectionConfig();
}

const modelCooldowns = new Map<string, number>();

const COOLDOWN_MS_BY_REASON: Record<FallbackReason, number> = {
  unavailable: 30 * 60 * 1000,
  rate_limit: 3 * 60 * 1000,
  server_error: 60 * 1000,
  timeout: 60 * 1000,
  error: 60 * 1000,
};

function cooldownKey(connection: AiConnectionInput, modelId: string): string {
  const fp = connectionFingerprint(connection);
  return fp ? `${fp}::${modelId}` : '';
}

function markModelCooldown(connection: AiConnectionInput, modelId: string, reason: FallbackReason): void {
  const k = cooldownKey(connection, modelId);
  if (!k) return;
  modelCooldowns.set(k, Date.now() + COOLDOWN_MS_BY_REASON[reason]);
}

/** 清空会话级模型冷却记录（更换凭据或手动刷新模型列表时调用）。 */
export function clearModelCooldowns(): void {
  modelCooldowns.clear();
}

function prioritizeCandidates(connection: AiConnectionInput, candidates: string[]): string[] {
  if (candidates.length <= 1) return candidates;
  const now = Date.now();
  const healthy: string[] = [];
  const cooling: Array<{ id: string; until: number }> = [];

  for (const id of candidates) {
    const k = cooldownKey(connection, id);
    const until = k ? modelCooldowns.get(k) : undefined;
    if (until !== undefined) {
      if (until <= now) {
        modelCooldowns.delete(k);
        healthy.push(id);
      } else {
        cooling.push({ id, until });
      }
    } else {
      healthy.push(id);
    }
  }

  cooling.sort((a, b) => a.until - b.until);
  return [...healthy, ...cooling.map((item) => item.id)];
}

export function saveKey(key: string): void {
  try {
    localStorage.setItem(KEY_STORAGE, key.trim());
  } catch {
    // 隐私模式禁用 localStorage 时静默失败。
  }
  clearModelCooldowns();
}

export function clearKey(): void {
  try {
    localStorage.removeItem(KEY_STORAGE);
    localStorage.removeItem(MODELS_CACHE_STORAGE);
  } catch {
    // 同上。
  }
  clearModelCooldowns();
}

export function loadModel(): string {
  try {
    const saved = localStorage.getItem(MODEL_STORAGE)?.trim();
    if (saved) return saved;
  } catch {
    // 忽略。
  }
  return AUTO_MODEL_ID;
}

export function saveModel(model: string): void {
  try {
    localStorage.setItem(MODEL_STORAGE, model);
  } catch {
    // 忽略。
  }
}

export interface InteractionError extends Error {
  status?: number;
  detail?: string;
  isTimeout?: boolean;
}

function createTimeoutSignal(
  parentSignal: AbortSignal | undefined,
  timeoutMs: number,
): {
  signal: AbortSignal;
  didTimeout: () => boolean;
  extendToDeadline: (targetTimestamp: number) => void;
  clearTimer: () => void;
  cleanup: () => void;
} {
  const controller = new AbortController();
  let timedOut = false;
  let cleared = false;
  let timer: ReturnType<typeof globalThis.setTimeout> | null = null;
  let deadline = 0;

  const armTimer = (ms: number) => {
    if (timer !== null) {
      globalThis.clearTimeout(timer);
      timer = null;
    }
    if (ms <= 0 || cleared || controller.signal.aborted) return;
    deadline = Date.now() + ms;
    timer = globalThis.setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, ms);
  };

  const onParentAbort = () => controller.abort();
  if (parentSignal) {
    if (parentSignal.aborted) {
      controller.abort();
    } else {
      parentSignal.addEventListener('abort', onParentAbort, { once: true });
    }
  }
  if (timeoutMs > 0) {
    armTimer(timeoutMs);
  }

  const extendToDeadline = (targetTimestamp: number) => {
    if (cleared || controller.signal.aborted) return;
    if (targetTimestamp > deadline) {
      armTimer(targetTimestamp - Date.now());
    }
  };

  const clearTimer = () => {
    cleared = true;
    if (timer !== null) {
      globalThis.clearTimeout(timer);
      timer = null;
    }
  };
  const cleanup = () => {
    clearTimer();
    parentSignal?.removeEventListener('abort', onParentAbort);
  };
  return {
    signal: controller.signal,
    didTimeout: () => timedOut && !parentSignal?.aborted,
    extendToDeadline,
    clearTimer,
    cleanup,
  };
}

function errorMessage(status: number, detail: string, mode: AiProviderMode = 'api-key'): string {
  if (status === 400 && /API key not valid|API_KEY_INVALID/i.test(detail)) {
    return 'Key 无效，请在设置里重新填写 Gemini API key。';
  }
  if (status === 401 || status === 403) {
    return mode === 'vertex-proxy'
      ? '访问口令无效或未授权，请在设置里重新填写访问口令。'
      : 'Key 没有权限或已失效，请检查后重填。';
  }
  if (mode === 'vertex-proxy' && status === 503) {
    return '代理服务未配置完成（503），请检查 Cloud Run PROXY_PASSCODE 配置。';
  }
  if (status === 404) {
    return '所选模型当前不可用或会话已失效，请切换模型或重试。';
  }
  if (status === 429) {
    return '请求过于频繁或额度达到上限（429），请稍后再试。';
  }
  if (/previous_interaction_id|interaction.*(not found|expired)/i.test(detail)) {
    return '之前的会话在服务端已失效，将开始新会话。';
  }
  return `请求失败（${status}），请稍后再试。`;
}

/** 服务端会话失效（过期/被删/ID 不对）时返回 true，调用方可以重开一个会话。 */
export function isStaleInteraction(error: unknown): boolean {
  const err = error as InteractionError | null;
  if (!err) return false;
  if (err.status === 404) return true;
  return /previous_interaction_id|interaction.*(not found|expired)|会话.*失效/i.test(
    `${err.message} ${err.detail ?? ''}`,
  );
}

const SYSTEM_INSTRUCTION = [
  '你是一位耐心的日语学习助手，正在配合用户的日语情景对话/短文练习工具解答问题。',
  '请使用简洁清晰的简体中文回答，必要时附上日语例句与假名读音。',
  '回答紧扣用户提供的场景与当前句：讲清含义、语法助词、语气礼貌度或更自然的说法，避免冗长套话。',
  '只要当前词或句子中涉及「て形」（包括动词て形、形容词くて/なくて、名词/な形容词で中顿，以及〜ていく/〜てくる/〜てしまう/〜てみる/〜ておく/〜てあげる・くれる・もらう/〜ている/〜てある/〜ても/〜ては/〜ないで等），必须明确讲清「て形」在该句中的具体作用，严禁只贴「这是持续体て形/表中顿」等空泛标签：必须点明句内具体逻辑（如先A后B的先后继起、因A致B的原因、背景铺垫引出后文、并列累加、方式/伴随状态、句尾て形留白委婉求助/省略ください表请求，或连接后方具体补助动词）；遇到「〜ていて/〜ておいて/〜てしまって/〜てくれて」等双层叠加て形时，必须分两层分别讲清里层「〜て+补助动词」与外层末尾「て形」各自的作用。',
].join('\n');

export interface GeminiContent {
  role: 'user' | 'model';
  parts: Array<{ text: string }>;
}

/**
 * 标准 Gemini 流式对话接口（models/:streamGenerateContent?alt=sse）。
 * 相比实验性的 interactions 端点，无服务端会话过期/隐式状态错位问题，响应更稳定。
 */
export async function streamChat(options: {
  connection?: AiConnectionInput;
  key?: string;
  model: string;
  contents: GeminiContent[];
  signal?: AbortSignal;
  firstTokenTimeoutMs?: number;
  maxThinkingWaitMs?: number;
  disableThinkingConfig?: boolean;
  onThinking?: () => void;
  onDelta: (text: string) => void;
}): Promise<{ text: string }> {
  const {
    connection,
    key = '',
    model,
    contents,
    signal,
    firstTokenTimeoutMs = 25000,
    maxThinkingWaitMs,
    disableThinkingConfig,
    onThinking,
    onDelta,
  } = options;
  const conn = normalizeConnection(connection ?? key);
  const generationConfig: Record<string, unknown> = {
    temperature: 0.4,
    maxOutputTokens: 8192,
  };
  if (!disableThinkingConfig) {
    const isFlagshipReasoning = /\b(?:carbon|ultra|argon|pro)\b/i.test(model);
    generationConfig.thinkingConfig = { thinkingLevel: isFlagshipReasoning ? 'high' : 'low' };
  }

  const startedAt = Date.now();
  const timeoutGuard = createTimeoutSignal(signal, firstTokenTimeoutMs);
  let clearedOnText = false;
  let notifiedThinking = false;

  const endpoint =
    conn.mode === 'vertex-proxy'
      ? `${conn.proxyUrl}/v1/models/${encodeURIComponent(model)}:streamGenerateContent?alt=sse`
      : `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:streamGenerateContent?alt=sse`;
  const authHeaders: Record<string, string> =
    conn.mode === 'vertex-proxy'
      ? { 'x-proxy-passcode': conn.proxyPasscode }
      : { 'x-goog-api-key': conn.apiKey };

  try {
    const response = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'text/event-stream',
        ...authHeaders,
      },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: SYSTEM_INSTRUCTION }] },
        contents,
        generationConfig,
      }),
      signal: timeoutGuard.signal,
    });

    if (!response.ok) {
      timeoutGuard.clearTimer();
      const detail = await response.text().catch(() => '');
      const error: InteractionError = new Error(errorMessage(response.status, detail, conn.mode));
      error.status = response.status;
      error.detail = detail;
      throw error;
    }
    if (!response.body) throw new Error('浏览器不支持流式读取，请换一个浏览器。');

    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    let text = '';
    let finishReason = '';
    let blockReason = '';

    const handleEvent = (raw: string) => {
      for (const line of raw.split(/\r?\n/)) {
        if (!line.startsWith('data:')) continue;
        const payload = line.slice(5).trim();
        if (!payload || payload === '[DONE]') continue;
        let chunk: {
          candidates?: Array<{
            content?: { parts?: Array<{ text?: string; thought?: boolean }> };
            finishReason?: string;
          }>;
          promptFeedback?: { blockReason?: string };
          error?: { message?: string; code?: number; status?: string };
        };
        try {
          chunk = JSON.parse(payload);
        } catch {
          continue;
        }
        if (chunk.error?.message) {
          const error: InteractionError = new Error(chunk.error.message);
          error.status = chunk.error.code;
          error.detail = chunk.error.status ?? '';
          throw error;
        }
        if (chunk.promptFeedback?.blockReason) {
          blockReason = chunk.promptFeedback.blockReason;
        }
        const candidate = chunk.candidates?.[0];
        if (candidate?.finishReason) {
          finishReason = candidate.finishReason;
        }
        const parts = candidate?.content?.parts;
        if (Array.isArray(parts)) {
          for (const part of parts) {
            if (part.thought) {
              if (!clearedOnText && !notifiedThinking) {
                notifiedThinking = true;
                onThinking?.();
                if (maxThinkingWaitMs && maxThinkingWaitMs > firstTokenTimeoutMs) {
                  timeoutGuard.extendToDeadline(startedAt + maxThinkingWaitMs);
                }
              }
              continue;
            }
            if (part.text) {
              if (!clearedOnText) {
                clearedOnText = true;
                timeoutGuard.clearTimer();
              }
              text += part.text;
              onDelta(part.text);
            }
          }
        }
      }
    };

    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true }).replace(/\r\n/g, '\n');
      let index = buffer.indexOf('\n\n');
      while (index >= 0) {
        handleEvent(buffer.slice(0, index));
        buffer = buffer.slice(index + 2);
        index = buffer.indexOf('\n\n');
      }
    }
    if (buffer.trim()) handleEvent(buffer);

    if (!text) {
      if (blockReason) {
        throw new Error(`请求被安全策略拦截（${blockReason}），请换个问法再试。`);
      }
      if (finishReason && finishReason !== 'STOP') {
        throw new Error(`生成中断（${finishReason}），请再试一次。`);
      }
    }

    return { text };
  } catch (err) {
    if (timeoutGuard.didTimeout()) {
      const timeoutError: InteractionError = new Error('模型响应超时，请稍后再试或切换更快的模型。');
      timeoutError.isTimeout = true;
      throw timeoutError;
    }
    throw err;
  } finally {
    timeoutGuard.cleanup();
  }
}

function isThinkingConfigError(error: unknown): boolean {
  const err = error as InteractionError | null;
  if (!err || err.status !== 400) return false;
  return /thinking|thinkingConfig|thinkingLevel/i.test(`${err.message} ${err.detail ?? ''}`);
}

function isFallbackableModelError(error: unknown): boolean {
  const err = error as InteractionError | null;
  if (!err) return false;
  if (err.status === 400 && /API key not valid|API_KEY_INVALID/i.test(`${err.message} ${err.detail ?? ''}`)) {
    return false;
  }
  if (err.isTimeout) return true;
  if (err.status && [403, 404, 429, 500, 502, 503, 504].includes(err.status)) return true;
  if (err.status === 400 && /model|not found|not supported|unsupported/i.test(`${err.message} ${err.detail ?? ''}`)) {
    return true;
  }
  return false;
}

function classifyFallbackReason(error: unknown): FallbackReason {
  const err = error as InteractionError | null;
  if (!err) return 'error';
  if (err.isTimeout) return 'timeout';
  if (err.status === 429) return 'rate_limit';
  if (
    err.status === 403 ||
    err.status === 404 ||
    (err.status === 400 && /model|not found|not supported|unsupported/i.test(`${err.message} ${err.detail ?? ''}`))
  ) {
    return 'unavailable';
  }
  if (err.status && [500, 502, 503, 504].includes(err.status)) return 'server_error';
  return 'error';
}

/**
 * 按候选优先级调用流式对话：
 * - 单模型若因不支持 thinkingConfig 报 400，自动去掉 thinkingConfig 重试一次；
 * - 若首选模型超 20s（收到思考帧则宽限至 30s）未吐出正文，或在未输出前遇权限/下线/限流/5xx，自动顺延下一档候选模型并记入会话冷却。
 */
export async function streamChatWithFallback(options: {
  connection?: AiConnectionInput;
  key?: string;
  candidates: string[];
  contents: GeminiContent[];
  signal?: AbortSignal;
  onAttempt?: (info: {
    model: string;
    index: number;
    total: number;
    fallbackReason?: FallbackReason;
  }) => void;
  onThinking?: (info: { model: string; index: number; total: number }) => void;
  onDelta: (text: string) => void;
}): Promise<{ text: string; usedModel: string }> {
  const { connection, key = '', candidates, contents, signal, onAttempt, onThinking, onDelta } = options;
  const conn = normalizeConnection(connection ?? key);
  const rawList = candidates.length ? candidates : ['gemini-4-carbon', 'gemini-4-argon', 'gemini-3.8-flash'];
  const list = prioritizeCandidates(conn, rawList);
  let lastError: unknown;
  let lastFallbackReason: FallbackReason | undefined;

  for (let i = 0; i < list.length; i += 1) {
    const model = list[i];
    const isLast = i === list.length - 1;
    const firstTokenTimeoutMs = isLast ? 45000 : 35000;
    const maxThinkingWaitMs = isLast ? 110000 : 85000;
    onAttempt?.({
      model,
      index: i,
      total: list.length,
      fallbackReason: i > 0 ? lastFallbackReason : undefined,
    });
    let emitted = false;
    const wrappedOnDelta = (delta: string) => {
      emitted = true;
      onDelta(delta);
    };
    const handleThinking = () => {
      onThinking?.({ model, index: i, total: list.length });
    };

    try {
      const res = await streamChat({
        connection: conn,
        model,
        contents,
        signal,
        firstTokenTimeoutMs,
        maxThinkingWaitMs,
        onThinking: handleThinking,
        onDelta: wrappedOnDelta,
      });
      return { text: res.text, usedModel: model };
    } catch (err) {
      if (signal?.aborted || emitted) throw err;
      if (isThinkingConfigError(err)) {
        try {
          const retry = await streamChat({
            connection: conn,
            model,
            contents,
            signal,
            firstTokenTimeoutMs,
            maxThinkingWaitMs,
            disableThinkingConfig: true,
            onThinking: handleThinking,
            onDelta: wrappedOnDelta,
          });
          return { text: retry.text, usedModel: model };
        } catch (retryErr) {
          if (signal?.aborted || emitted) throw retryErr;
          lastError = retryErr;
          const reason = classifyFallbackReason(retryErr);
          if (isFallbackableModelError(retryErr)) {
            markModelCooldown(conn, model, reason);
          }
          lastFallbackReason = reason;
          if (!isLast && isFallbackableModelError(retryErr)) continue;
          throw retryErr;
        }
      }
      lastError = err;
      const reason = classifyFallbackReason(err);
      if (isFallbackableModelError(err)) {
        markModelCooldown(conn, model, reason);
      }
      lastFallbackReason = reason;
      if (!isLast && isFallbackableModelError(err)) continue;
      throw err;
    }
  }

  throw lastError ?? new Error('没有可用的 Gemini 模型，请检查配置。');
}

/**
 * Interactions API 流式请求。
 * 有 previousInteractionId 时由服务端带上历史，不需要再发一遍。
 */
export async function streamInteraction(options: {
  key: string;
  model: string;
  input: string;
  previousInteractionId?: string;
  signal?: AbortSignal;
  onDelta: (text: string) => void;
  onId: (id: string) => void;
}): Promise<{ id: string; text: string }> {
  const { key, model, input, previousInteractionId, signal, onDelta, onId } = options;
  const response = await fetch('https://generativelanguage.googleapis.com/v1beta/interactions', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
    body: JSON.stringify({
      model,
      input,
      stream: true,
      ...(previousInteractionId
        ? { previous_interaction_id: previousInteractionId }
        : { system_instruction: SYSTEM_INSTRUCTION }),
      generation_config: {
        temperature: 0.4,
        max_output_tokens: 8192,
        thinking_level: 'low',
      },
    }),
    signal,
  });

  if (!response.ok) {
    const detail = await response.text().catch(() => '');
    const error: InteractionError = new Error(errorMessage(response.status, detail));
    error.status = response.status;
    error.detail = detail;
    throw error;
  }
  if (!response.body) throw new Error('浏览器不支持流式读取，请换一个浏览器。');

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let text = '';
  let id = '';

  const handleEvent = (raw: string) => {
    for (const line of raw.split(/\r?\n/)) {
      if (!line.startsWith('data:')) continue;
      const payload = line.slice(5).trim();
      if (!payload || payload === '[DONE]') continue;
      let event: {
        event_type?: string;
        interaction?: {
          id?: string;
          status?: string;
          outputs?: Array<{ type?: string; text?: string }>;
        };
        delta?: { type?: string; text?: string };
        error?: { message?: string; code?: string };
      };
      try {
        event = JSON.parse(payload);
      } catch {
        continue;
      }
      if (event.event_type === 'interaction.created' || event.event_type === 'interaction.completed') {
        if (event.interaction?.id) {
          id = event.interaction.id;
          onId(id);
        }
        if (event.event_type === 'interaction.completed' && !text && Array.isArray(event.interaction?.outputs)) {
          const fallbackText = event.interaction.outputs
            .filter((item) => item.type === 'text' && item.text)
            .map((item) => item.text ?? '')
            .join('');
          if (fallbackText) {
            text = fallbackText;
            onDelta(fallbackText);
          }
        }
      } else if (event.event_type === 'step.delta') {
        if (event.delta?.type === 'text' && event.delta.text) {
          text += event.delta.text;
          onDelta(event.delta.text);
        }
      } else if (event.event_type === 'error') {
        const error: InteractionError = new Error(
          event.error?.message ?? '生成失败，请稍后再试。',
        );
        error.detail = event.error?.code ?? '';
        throw error;
      }
    }
  };

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true }).replace(/\r\n/g, '\n');
    let index = buffer.indexOf('\n\n');
    while (index >= 0) {
      handleEvent(buffer.slice(0, index));
      buffer = buffer.slice(index + 2);
      index = buffer.indexOf('\n\n');
    }
  }
  if (buffer.trim()) handleEvent(buffer);
  return { id, text };
}

/** 删除服务端保存的会话（仅 AI Studio 历史会话需要，失败可忽略）。 */
export async function deleteInteraction(id: string, connection: AiConnectionInput): Promise<void> {
  const conn = normalizeConnection(connection);
  if (!id || conn.mode === 'vertex-proxy' || !conn.apiKey) return;
  await fetch(`https://generativelanguage.googleapis.com/v1beta/interactions/${id}`, {
    method: 'DELETE',
    headers: { 'x-goog-api-key': conn.apiKey },
  }).catch(() => undefined);
}

/**
 * 使用 Gemini 多模态音频能力转写中日语混合语音。
 * 相比浏览器单语种 Web Speech API，可准确识别同一句话里的中文与日语词汇混说。
 */
export async function transcribeMixedAudio(options: {
  connection?: AiConnectionInput;
  key?: string;
  model?: string;
  mimeType: string;
  base64: string;
  lineHint?: string;
  signal?: AbortSignal;
}): Promise<string> {
  const { connection, key = '', model = 'gemini-3.8-flash', mimeType, base64, lineHint, signal } = options;
  const conn = normalizeConnection(connection ?? key);
  const prompt = [
    '请准确转写这段语音内容。',
    '说话者正在学习日语，可能会中日语混说（例如中文句子中夹杂日语单词、助词、语法或整句日语）。',
    '要求：',
    '1. 保留原本的中日文混排，中文使用简体中文，日语使用准确的假名或日文汉字；只输出转写后的纯文本，不要加引号、前缀或解释。',
    '2. 如果音频中没有清晰的人声说话（例如只是静音、环境噪音或微弱杂音），请严格输出空文本（什么都不要输出），绝对不要猜测，也绝对不要输出参考语境里的句子。',
    lineHint ? `参考词汇语境（仅用于修正同音词，切勿直接复述）：${lineHint}` : '',
  ]
    .filter(Boolean)
    .join('\n');

  const endpoint =
    conn.mode === 'vertex-proxy'
      ? `${conn.proxyUrl}/v1/models/${encodeURIComponent(model)}:generateContent`
      : `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;
  const authHeaders: Record<string, string> =
    conn.mode === 'vertex-proxy'
      ? { 'x-proxy-passcode': conn.proxyPasscode }
      : { 'x-goog-api-key': conn.apiKey };

  const timeoutGuard = createTimeoutSignal(signal, 20000);
  try {
    const response = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...authHeaders },
      body: JSON.stringify({
        contents: [
          {
            role: 'user',
            parts: [
              { inlineData: { mimeType, data: base64 } },
              { text: prompt },
            ],
          },
        ],
        generationConfig: {
          temperature: 0.1,
          maxOutputTokens: 512,
        },
      }),
      signal: timeoutGuard.signal,
    });

    if (!response.ok) {
      const detail = await response.text().catch(() => '');
      const error: InteractionError = new Error(errorMessage(response.status, detail, conn.mode));
      error.status = response.status;
      error.detail = detail;
      throw error;
    }

    const data = (await response.json()) as {
      candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
    };
    const text =
      data.candidates?.[0]?.content?.parts
        ?.map((part) => part.text ?? '')
        .join('')
        .trim() ?? '';
    if (!text || /^(?:无|静音|空白|none|silence|\(?silence\)?|\[?silence\]?|（静音）|（无语音）|（无内容）)$/i.test(text)) {
      return '';
    }
    return text;
  } catch (err) {
    if (timeoutGuard.didTimeout()) {
      const timeoutError: InteractionError = new Error('语音识别超时，请重试。');
      timeoutError.isTimeout = true;
      throw timeoutError;
    }
    throw err;
  } finally {
    timeoutGuard.cleanup();
  }
}

export interface PronunciationIssue {
  segment: string;
  issue: string;
  tip: string;
}

export interface PronunciationEval {
  score: number;
  accuracy: number;
  fluency: number;
  intonation: number;
  recognizedText: string;
  overallFeedback: string;
  issues: PronunciationIssue[];
}

export interface RoleplayHistoryItem {
  speaker: 'ai' | 'user';
  ja: string;
  zh?: string;
}

export interface RoleplayTurnResult {
  userTranscript?: string;
  userCorrection?: string;
  aiReplyJa: string;
  aiReplyZh: string;
  suggestions: Array<{ ja: string; zh: string }>;
}

function clampScore(value: unknown, fallback = 75): number {
  const num = Number(value);
  if (!Number.isFinite(num)) return fallback;
  return Math.max(0, Math.min(100, Math.round(num)));
}

function extractJsonObject(raw: string): Record<string, unknown> {
  const cleaned = raw
    .trim()
    .replace(/^```json\s*/i, '')
    .replace(/^```\s*/i, '')
    .replace(/```\s*$/i, '')
    .trim();
  const start = cleaned.indexOf('{');
  const end = cleaned.lastIndexOf('}');
  const slice = start >= 0 && end > start ? cleaned.slice(start, end + 1) : cleaned;
  return JSON.parse(slice) as Record<string, unknown>;
}

async function generateStructuredJson(options: {
  conn: AiConnectionConfig;
  model: string;
  parts: Array<{ text: string } | { inlineData: { mimeType: string; data: string } }>;
  timeoutMs: number;
  timeoutMessage: string;
  temperature?: number;
  maxOutputTokens?: number;
  signal?: AbortSignal;
}): Promise<Record<string, unknown>> {
  const {
    conn,
    model,
    parts,
    timeoutMs,
    timeoutMessage,
    temperature = 0.25,
    maxOutputTokens = 2048,
    signal,
  } = options;
  const endpoint =
    conn.mode === 'vertex-proxy'
      ? `${conn.proxyUrl}/v1/models/${encodeURIComponent(model)}:generateContent`
      : `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;
  const authHeaders: Record<string, string> =
    conn.mode === 'vertex-proxy'
      ? { 'x-proxy-passcode': conn.proxyPasscode }
      : { 'x-goog-api-key': conn.apiKey };

  const timeoutGuard = createTimeoutSignal(signal, timeoutMs);
  try {
    const generationConfig: Record<string, unknown> = {
      temperature,
      maxOutputTokens,
      responseMimeType: 'application/json',
    };
    if (model.includes('gemini-4')) {
      generationConfig.thinkingConfig = { thinkingLevel: 'low' };
    }

    const response = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...authHeaders },
      body: JSON.stringify({
        contents: [{ role: 'user', parts }],
        generationConfig,
      }),
      signal: timeoutGuard.signal,
    });

    if (!response.ok) {
      const detail = await response.text().catch(() => '');
      const error: InteractionError = new Error(errorMessage(response.status, detail, conn.mode));
      error.status = response.status;
      error.detail = detail;
      throw error;
    }

    const data = (await response.json()) as {
      candidates?: Array<{ content?: { parts?: Array<{ text?: string; thought?: boolean }> } }>;
    };
    const rawText =
      data.candidates?.[0]?.content?.parts
        ?.filter((part) => !part.thought)
        .map((part) => part.text ?? '')
        .join('')
        .trim() ?? '';
    if (!rawText) {
      throw new Error('模型未返回有效结果，请重试。');
    }
    return extractJsonObject(rawText);
  } catch (err) {
    if (timeoutGuard.didTimeout()) {
      const timeoutError: InteractionError = new Error(timeoutMessage);
      timeoutError.isTimeout = true;
      throw timeoutError;
    }
    throw err;
  } finally {
    timeoutGuard.cleanup();
  }
}

/**
 * 评测用户跟读当前台词的日语发音（声学准确度、流畅度、高低音调），返回结构化打分与纠音建议。
 */
export async function evaluatePronunciation(options: {
  connection?: AiConnectionInput;
  key?: string;
  model?: string;
  targetJa: string;
  targetZh?: string;
  mimeType: string;
  base64: string;
  signal?: AbortSignal;
}): Promise<PronunciationEval> {
  const {
    connection,
    key = '',
    model,
    targetJa,
    targetZh,
    mimeType,
    base64,
    signal,
  } = options;
  const conn = normalizeConnection(connection ?? key);
  const candidates =
    model && model !== AUTO_MODEL_ID
      ? [model, 'gemini-4-argon', 'gemini-3.8-flash']
      : ['gemini-4-argon', 'gemini-4-hydrogen', 'gemini-3.8-flash'];

  const prompt = [
    '你是一位严格但友善的日语语音教练，请根据用户朗读的真实音频，对比目标台词评测发音质量。',
    `目标日语台词：${targetJa}`,
    targetZh ? `中文句意参考：${targetZh}` : '',
    '',
    '请严格按照以下 JSON 结构输出（所有点评用简体中文，发音片段可保留日语假名）：',
    '{',
    '  "score": 0到100的整数（综合评分）,',
    '  "accuracy": 0到100的整数（假名清晰度、促音/长音/拨音/浊音准确度）,',
    '  "fluency": 0到100的整数（语速连贯度与停顿自然度）,',
    '  "intonation": 0到100的整数（日语高低重音 Pitch Accent 与句末语调）,',
    '  "recognizedText": "实际听到的日语转写文本",',
    '  "overallFeedback": "2句话以内的总评，指出做得好与最需改进之处",',
    '  "issues": [',
    '    { "segment": "有瑕疵的词或片段", "issue": "具体发音/声调问题", "tip": "可操作的口腔/高低音调练习建议" }',
    '  ]',
    '}',
    '要求：如果发音很好，issues 可以只给 1 条进阶细节或为空数组 []；最多返回 3 条最关键的 issues。',
  ]
    .filter(Boolean)
    .join('\n');

  let lastError: unknown;
  for (const candidate of candidates) {
    try {
      const parsed = await generateStructuredJson({
        conn,
        model: candidate,
        parts: [{ inlineData: { mimeType, data: base64 } }, { text: prompt }],
        timeoutMs: 35000,
        timeoutMessage: '发音评测超时，请缩短录音或稍后重试。',
        temperature: 0.2,
        maxOutputTokens: 2048,
        signal,
      });

      const accuracy = clampScore(parsed.accuracy, 75);
      const fluency = clampScore(parsed.fluency, 75);
      const intonation = clampScore(parsed.intonation, 75);
      const score = clampScore(parsed.score, Math.round((accuracy + fluency + intonation) / 3));
      const issuesRaw = Array.isArray(parsed.issues) ? parsed.issues : [];
      const issues: PronunciationIssue[] = issuesRaw
        .slice(0, 3)
        .map((item) => {
          const obj = (item ?? {}) as Record<string, unknown>;
          return {
            segment: String(obj.segment ?? '').trim(),
            issue: String(obj.issue ?? '').trim(),
            tip: String(obj.tip ?? '').trim(),
          };
        })
        .filter((item) => item.segment || item.issue || item.tip);

      return {
        score,
        accuracy,
        fluency,
        intonation,
        recognizedText: String(parsed.recognizedText ?? '').trim(),
        overallFeedback: String(parsed.overallFeedback ?? '已完成发音分析，继续保持跟读节奏。').trim(),
        issues,
      };
    } catch (err) {
      lastError = err;
      if ((err as { name?: string })?.name === 'AbortError') throw err;
    }
  }
  throw lastError instanceof Error ? lastError : new Error('发音评测失败，请稍后重试。');
}

/**
 * 场景角色扮演语音陪练：接收用户文字或真实语音音频，生成角色自然日语回复与地道润色建议。
 */
export async function generateRoleplayTurn(options: {
  connection?: AiConnectionInput;
  key?: string;
  model?: string;
  scenarioTitle: string;
  scenarioContext: string;
  aiRole: string;
  userRole: string;
  history: RoleplayHistoryItem[];
  userText?: string;
  userAudio?: { mimeType: string; base64: string };
  signal?: AbortSignal;
}): Promise<RoleplayTurnResult> {
  const {
    connection,
    key = '',
    model,
    scenarioTitle,
    scenarioContext,
    aiRole,
    userRole,
    history,
    userText,
    userAudio,
    signal,
  } = options;
  const conn = normalizeConnection(connection ?? key);
  const candidates =
    model && model !== AUTO_MODEL_ID
      ? [model, 'gemini-4-argon', 'gemini-3.8-flash']
      : ['gemini-4-argon', 'gemini-4-hydrogen', 'gemini-3.8-flash'];

  const historyBlock =
    history.length > 0
      ? history
          .slice(-10)
          .map((item) => `${item.speaker === 'ai' ? aiRole : userRole}：${item.ja}`)
          .join('\n')
      : '（对话刚刚开始）';

  const prompt = [
    `正在进行日语场景角色扮演练习：「${scenarioTitle}」。`,
    `你扮演【${aiRole}】，学习者扮演【${userRole}】。`,
    `参考场景原台词（保持同一语境与礼貌等级，但要根据用户真实发言灵活互动）：\n${scenarioContext}`,
    '',
    `当前已进行的角色对话：\n${historyBlock}`,
    userText ? `学习者刚才说（文字输入）：${userText}` : '学习者刚才发送了一段语音回复（见音频输入）。请先准确识别学习者的日语发言内容。',
    '',
    '请严格返回如下 JSON（不要包含代码块标记）：',
    '{',
    '  "userTranscript": "当有音频输入时填识别到的学习者日语（无音频则留空字符串）",',
    '  "userCorrection": "如果学习者表达有语法错误、敬语不当或更地道的日式说法，用简洁简体中文给出1句话点评与示范；若本身就很自然则留空字符串",',
    '  "aiReplyJa": "你作为角色在对话中的下一句自然日语回复（纯日语假名汉字，不加括号注音，长度1到2句）",',
    '  "aiReplyZh": "aiReplyJa 的自然简体中文翻译",',
    '  "suggestions": [',
    '    { "ja": "给学习者下一轮可用的参考日语回复1", "zh": "对应中文" },',
    '    { "ja": "给学习者下一轮可用的参考日语回复2", "zh": "对应中文" }',
    '  ]',
    '}',
  ].join('\n');

  const parts: Array<{ text: string } | { inlineData: { mimeType: string; data: string } }> = userAudio
    ? [{ inlineData: { mimeType: userAudio.mimeType, data: userAudio.base64 } }, { text: prompt }]
    : [{ text: prompt }];

  let lastError: unknown;
  for (const candidate of candidates) {
    try {
      const parsed = await generateStructuredJson({
        conn,
        model: candidate,
        parts,
        timeoutMs: 35000,
        timeoutMessage: '角色扮演生成超时，请稍后重试。',
        temperature: 0.45,
        maxOutputTokens: 2048,
        signal,
      });

      const suggestionsRaw = Array.isArray(parsed.suggestions) ? parsed.suggestions : [];
      const suggestions = suggestionsRaw
        .slice(0, 3)
        .map((item) => {
          const obj = (item ?? {}) as Record<string, unknown>;
          return {
            ja: String(obj.ja ?? '').trim(),
            zh: String(obj.zh ?? '').trim(),
          };
        })
        .filter((item) => item.ja);

      return {
        userTranscript: String(parsed.userTranscript ?? '').trim() || undefined,
        userCorrection: String(parsed.userCorrection ?? '').trim() || undefined,
        aiReplyJa: String(parsed.aiReplyJa ?? '').trim() || 'すみません、もう一度おっしゃっていただけますか？',
        aiReplyZh: String(parsed.aiReplyZh ?? '').trim() || '不好意思，可以请您再说一遍吗？',
        suggestions,
      };
    } catch (err) {
      lastError = err;
      if ((err as { name?: string })?.name === 'AbortError') throw err;
    }
  }
  throw lastError instanceof Error ? lastError : new Error('角色扮演请求失败，请稍后重试。');
}

function base64ToBlob(base64: string, mimeType: string): Blob {
  const binary = window.atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new Blob([bytes], { type: mimeType });
}

function base64ToBytes(base64: string): Uint8Array<ArrayBuffer> {
  const binary = window.atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

function pcmBytesToWavBlob(pcm: Uint8Array<ArrayBuffer>, sampleRate: number): Blob {
  const channels = 1;
  const bitsPerSample = 16;
  const byteRate = (sampleRate * channels * bitsPerSample) / 8;
  const blockAlign = (channels * bitsPerSample) / 8;
  const header = new ArrayBuffer(44);
  const view = new DataView(header);
  const writeStr = (offset: number, str: string) => {
    for (let i = 0; i < str.length; i += 1) view.setUint8(offset + i, str.charCodeAt(i));
  };
  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + pcm.length, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, channels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, byteRate, true);
  view.setUint16(32, blockAlign, true);
  view.setUint16(34, bitsPerSample, true);
  writeStr(36, 'data');
  view.setUint32(40, pcm.length, true);
  return new Blob([header, pcm], { type: 'audio/wav' });
}

type NormalizedAiConnection = ReturnType<typeof normalizeConnection>;

/**
 * 通过 Cloud Run 代理调用 Vertex Gemini TTS（gemini-3.8-flash-tts，与批量音频同一最优模型）。
 */
async function synthesizeViaVertexGeminiTts(options: {
  conn: NormalizedAiConnection;
  text: string;
  voiceName?: string;
  prompt?: string;
  signal?: AbortSignal;
}): Promise<{ audioBlob: Blob; modelUsed: string }> {
  const { conn, text, voiceName = 'Kore', prompt, signal } = options;
  const model = 'gemini-3.8-flash-tts';
  const timeoutGuard = createTimeoutSignal(signal, 25000);
  try {
    const parts = prompt ? [{ text, speech_metadata: { style: prompt } }] : [{ text }];
    const response = await fetch(`${conn.proxyUrl}/v1/models/${model}:generateContent`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-proxy-passcode': conn.proxyPasscode,
      },
      body: JSON.stringify({
        contents: [{ role: 'user', parts }],
        generationConfig: {
          responseModalities: ['AUDIO'],
          speechConfig: {
            voiceConfig: { prebuiltVoiceConfig: { voiceName: voiceName || 'Kore' } },
          },
        },
      }),
      signal: timeoutGuard.signal,
    });

    if (!response.ok) {
      const detail = await response.text().catch(() => '');
      const error: InteractionError = new Error(errorMessage(response.status, detail, 'vertex-proxy'));
      error.status = response.status;
      error.detail = detail;
      throw error;
    }

    const data = (await response.json()) as {
      candidates?: Array<{
        content?: { parts?: Array<{ inlineData?: { data?: string; mimeType?: string } }> };
      }>;
    };
    const inline = data.candidates?.[0]?.content?.parts?.find((part) => part.inlineData)?.inlineData;
    if (!inline?.data) throw new Error('Vertex Gemini TTS 未返回音频数据。');

    const mime = inline.mimeType || 'audio/L16;rate=24000';
    const bytes = base64ToBytes(inline.data);
    if (/wav|mpeg|mp3|ogg|webm|aac/i.test(mime)) {
      return { audioBlob: new Blob([bytes], { type: mime }), modelUsed: model };
    }
    const sampleRate = Number(/rate=(\d+)/.exec(mime)?.[1] ?? 24000);
    return { audioBlob: pcmBytesToWavBlob(bytes, sampleRate), modelUsed: model };
  } finally {
    timeoutGuard.cleanup();
  }
}

/**
 * 通过 Cloud Run Vertex 代理合成语音：优先 Vertex Gemini TTS（gemini-3.8-flash-tts），
 * 失败时兜底 Cloud TTS（gemini-2.5-pro-tts / flash-tts）。
 */
export async function synthesizeSpeechViaProxy(options: {
  connection?: AiConnectionInput;
  text: string;
  voiceName?: string;
  prompt?: string;
  signal?: AbortSignal;
}): Promise<{ audioBlob: Blob; modelUsed: string }> {
  const { connection, text, voiceName = 'Kore', prompt, signal } = options;
  const conn = normalizeConnection(connection ?? loadConnectionConfig());
  if (conn.mode !== 'vertex-proxy' || !conn.proxyPasscode) {
    throw new Error('AI 语音合成需要启用 Vertex AI（GCP 赠金）代理并填写访问口令。');
  }

  let lastError: unknown;

  // 1) 最优：Vertex Gemini TTS（gemini-3.8-flash-tts），与批量音频同一模型。
  try {
    return await synthesizeViaVertexGeminiTts({ conn, text, voiceName, prompt, signal });
  } catch (err) {
    lastError = err;
    if ((err as { name?: string })?.name === 'AbortError') throw err;
  }

  // 2) 兜底：Cloud TTS（gemini-2.5-pro-tts / flash-tts）。
  const endpoint = `${conn.proxyUrl}/v1/tts:synthesize`;
  const models = ['gemini-2.5-pro-tts', 'gemini-2.5-flash-tts'];

  for (const ttsModel of models) {
    const timeoutGuard = createTimeoutSignal(signal, 25000);
    try {
      const response = await fetch(endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-proxy-passcode': conn.proxyPasscode,
        },
        body: JSON.stringify({
          input: prompt ? { text, prompt } : { text },
          voice: {
            languageCode: 'ja-JP',
            name: voiceName || 'Kore',
            modelName: ttsModel,
          },
          audioConfig: {
            audioEncoding: 'MP3',
          },
        }),
        signal: timeoutGuard.signal,
      });

      if (!response.ok) {
        const detail = await response.text().catch(() => '');
        const error: InteractionError = new Error(errorMessage(response.status, detail, 'vertex-proxy'));
        error.status = response.status;
        error.detail = detail;
        throw error;
      }

      const data = (await response.json()) as { audioContent?: string };
      if (!data.audioContent) {
        throw new Error('TTS 代理未返回音频数据。');
      }
      return {
        audioBlob: base64ToBlob(data.audioContent, 'audio/mpeg'),
        modelUsed: ttsModel,
      };
    } catch (err) {
      lastError = err;
      if ((err as { name?: string })?.name === 'AbortError') throw err;
    } finally {
      timeoutGuard.cleanup();
    }
  }

  throw lastError instanceof Error ? lastError : new Error('AI 语音合成失败，请稍后重试。');
}
