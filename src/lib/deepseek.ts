const KEY_STORAGE = 'scene-lab:deepseek-key:v1';
const MODEL_STORAGE = 'scene-lab:deepseek-model:v1';
const MODELS_CACHE_STORAGE = 'scene-lab:deepseek-models-cache:v1';
const MODELS_CACHE_TTL_MS = 12 * 60 * 60 * 1000;

export const DEEPSEEK_API_BASE = 'https://api.deepseek.com';

export interface ModelOption {
  id: string;
  label: string;
}

export const DEEPSEEK_MODELS: ModelOption[] = [
  { id: 'deepseek-chat', label: 'DeepSeek-V3（deepseek-chat · 快速推荐）' },
  { id: 'deepseek-reasoner', label: 'DeepSeek-R1（deepseek-reasoner · 深度推理）' },
];

export interface ChatMessage {
  role: 'user' | 'assistant';
  text: string;
}

export interface ApiMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

export interface DeepSeekError extends Error {
  status?: number;
  detail?: string;
  isTimeout?: boolean;
}

export const SYSTEM_INSTRUCTION = [
  '你是一位耐心的日语学习助手，正在配合用户的日语情景对话/短文练习工具解答问题。',
  '请使用简洁清晰的简体中文回答，必要时附上日语例句与假名读音。',
  '回答紧扣用户提供的场景与当前句：讲清含义、语法助词、语气礼貌度或更自然的说法，避免冗长套话。',
  '只要当前词或句子中涉及「て形」（包括动词て形、形容词くて/なくて、名词/な形容词で中顿，以及〜ていく/〜てくる/〜てしまう/〜てみる/〜ておく/〜てあげる・くれる・もらう/〜ている/〜てある/〜ても/〜ては/〜ないで等），必须明确讲清「て形」在该句中的具体作用，严禁只贴「这是持续体て形/表中顿」等空泛标签：必须点明句内具体逻辑（如先A后B的先后继起、因A致B的原因、背景铺垫引出后文、并列累加、方式/伴随状态、句尾て形留白委婉求助/省略ください表请求，或连接后方具体补助动词）；遇到「〜ていて/〜ておいて/〜てしまって/〜てくれて」等双层叠加て形时，必须分两层分别讲清里层「〜て+补助动词」与外层末尾「て形」各自的作用。',
].join('\n');

function keyFingerprint(key: string): string {
  const trimmed = key.trim();
  if (!trimmed) return '';
  return `${trimmed.slice(0, 6)}:${trimmed.slice(-4)}:${trimmed.length}`;
}

export function loadKey(): string {
  try {
    return (localStorage.getItem(KEY_STORAGE) ?? '').trim();
  } catch {
    return '';
  }
}

export function saveKey(key: string): void {
  const trimmed = key.trim();
  try {
    if (trimmed) {
      localStorage.setItem(KEY_STORAGE, trimmed);
    } else {
      localStorage.removeItem(KEY_STORAGE);
    }
    localStorage.removeItem(MODELS_CACHE_STORAGE);
  } catch {
    // 隐私模式禁用 localStorage 时静默忽略。
  }
}

export function clearKey(): void {
  try {
    localStorage.removeItem(KEY_STORAGE);
    localStorage.removeItem(MODELS_CACHE_STORAGE);
  } catch {
    // 同上。
  }
}

export function loadModel(): string {
  try {
    const saved = localStorage.getItem(MODEL_STORAGE)?.trim();
    if (saved) return saved;
  } catch {
    // 忽略。
  }
  return 'deepseek-chat';
}

export function saveModel(model: string): void {
  try {
    localStorage.setItem(MODEL_STORAGE, model.trim() || 'deepseek-chat');
  } catch {
    // 忽略。
  }
}

export function loadCachedModels(key: string): {
  models: ModelOption[];
  fresh: boolean;
  fromCache: boolean;
} {
  try {
    const fp = keyFingerprint(key);
    const raw = localStorage.getItem(MODELS_CACHE_STORAGE);
    if (!fp || !raw) return { models: DEEPSEEK_MODELS, fresh: false, fromCache: false };
    const parsed = JSON.parse(raw) as {
      keyFp?: string;
      fetchedAt?: number;
      models?: ModelOption[];
    };
    if (parsed.keyFp === fp && Array.isArray(parsed.models) && parsed.models.length > 0) {
      const fresh =
        typeof parsed.fetchedAt === 'number' && Date.now() - parsed.fetchedAt < MODELS_CACHE_TTL_MS;
      return { models: parsed.models, fresh, fromCache: true };
    }
  } catch {
    // 忽略缓存解析失败。
  }
  return { models: DEEPSEEK_MODELS, fresh: false, fromCache: false };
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

  return {
    signal: controller.signal,
    didTimeout: () => timedOut && !parentSignal?.aborted,
    extendToDeadline: (targetTimestamp: number) => {
      if (cleared || controller.signal.aborted) return;
      if (targetTimestamp > deadline) {
        armTimer(targetTimestamp - Date.now());
      }
    },
    clearTimer: () => {
      cleared = true;
      if (timer !== null) {
        globalThis.clearTimeout(timer);
        timer = null;
      }
    },
    cleanup: () => {
      cleared = true;
      if (timer !== null) {
        globalThis.clearTimeout(timer);
        timer = null;
      }
      parentSignal?.removeEventListener('abort', onParentAbort);
    },
  };
}

function errorMessage(status: number, detail: string): string {
  if (status === 401) {
    return 'API Key 无效或已过期，请在设置里重新填写 DeepSeek API Key。';
  }
  if (status === 402) {
    return 'DeepSeek 账户余额不足（402），请前往 platform.deepseek.com 充值后再试。';
  }
  if (status === 404) {
    return '所选模型当前不可用（404），请刷新模型列表或切换到 deepseek-chat。';
  }
  if (status === 429) {
    return '请求过于频繁或达到限流（429），请稍后再试。';
  }
  if (status >= 500) {
    return `DeepSeek 服务暂时繁忙（${status}），请稍后重试。`;
  }
  try {
    const parsed = JSON.parse(detail) as { error?: { message?: string } };
    if (parsed.error?.message) {
      return `请求失败（${status}）：${parsed.error.message}`;
    }
  } catch {
    // 非 JSON 错误体，走兜底提示。
  }
  return `请求失败（${status}），请稍后再试。`;
}

export async function fetchAvailableModels(
  key: string,
  options?: { force?: boolean; signal?: AbortSignal; timeoutMs?: number },
): Promise<ModelOption[]> {
  const trimmed = key.trim();
  if (!trimmed) return DEEPSEEK_MODELS;

  const cached = loadCachedModels(trimmed);
  if (!options?.force && cached.fresh) {
    return cached.models;
  }

  const timeoutGuard = createTimeoutSignal(options?.signal, options?.timeoutMs ?? 6000);
  let response: Response;
  try {
    response = await fetch(`${DEEPSEEK_API_BASE}/models`, {
      method: 'GET',
      headers: { Authorization: `Bearer ${trimmed}` },
      signal: timeoutGuard.signal,
    });
  } catch {
    return cached.models;
  } finally {
    timeoutGuard.cleanup();
  }

  if (!response.ok) return cached.models;

  const data = (await response.json()) as { data?: Array<{ id?: string }> };
  const rawList = Array.isArray(data.data) ? data.data : [];
  const models: ModelOption[] = [];
  const seen = new Set<string>();
  for (const item of rawList) {
    const id = item.id?.trim();
    if (!id || seen.has(id)) continue;
    seen.add(id);
    const known = DEEPSEEK_MODELS.find((m) => m.id === id);
    models.push({ id, label: known?.label ?? id });
  }

  if (!models.length) return cached.models;

  try {
    localStorage.setItem(
      MODELS_CACHE_STORAGE,
      JSON.stringify({
        keyFp: keyFingerprint(trimmed),
        fetchedAt: Date.now(),
        models,
      }),
    );
  } catch {
    // 忽略。
  }
  return models;
}

export async function streamChat(options: {
  key: string;
  model: string;
  messages: ApiMessage[];
  systemInstruction?: string;
  signal?: AbortSignal;
  firstTokenTimeoutMs?: number;
  maxThinkingWaitMs?: number;
  onThinking?: () => void;
  onDelta: (text: string) => void;
}): Promise<{ text: string }> {
  const {
    key,
    model,
    messages,
    systemInstruction = SYSTEM_INSTRUCTION,
    signal,
    firstTokenTimeoutMs = 30000,
    maxThinkingWaitMs = 90000,
    onThinking,
    onDelta,
  } = options;

  const trimmedKey = key.trim();
  const targetModel = model.trim() || 'deepseek-chat';
  const isReasoner = targetModel === 'deepseek-reasoner';

  const body: Record<string, unknown> = {
    model: targetModel,
    messages: [{ role: 'system', content: systemInstruction }, ...messages],
    stream: true,
    max_tokens: 4096,
  };
  if (!isReasoner) {
    body.temperature = 0.4;
  }

  const startedAt = Date.now();
  const timeoutGuard = createTimeoutSignal(signal, firstTokenTimeoutMs);
  let clearedOnText = false;
  let notifiedThinking = false;

  try {
    const response = await fetch(`${DEEPSEEK_API_BASE}/chat/completions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'text/event-stream',
        Authorization: `Bearer ${trimmedKey}`,
      },
      body: JSON.stringify(body),
      signal: timeoutGuard.signal,
    });

    if (!response.ok) {
      timeoutGuard.clearTimer();
      const detail = await response.text().catch(() => '');
      const error: DeepSeekError = new Error(errorMessage(response.status, detail));
      error.status = response.status;
      error.detail = detail;
      throw error;
    }
    if (!response.body) {
      throw new Error('浏览器不支持流式读取，请换一个浏览器。');
    }

    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    let text = '';
    let finishReason = '';

    const handleEvent = (raw: string) => {
      for (const line of raw.split(/\r?\n/)) {
        if (!line.startsWith('data:')) continue;
        const payload = line.slice(5).trim();
        if (!payload || payload === '[DONE]') continue;
        let chunk: {
          choices?: Array<{
            delta?: { content?: string | null; reasoning_content?: string | null };
            finish_reason?: string | null;
          }>;
          error?: { message?: string; code?: string | number };
        };
        try {
          chunk = JSON.parse(payload);
        } catch {
          continue;
        }
        if (chunk.error?.message) {
          const error: DeepSeekError = new Error(chunk.error.message);
          error.detail = String(chunk.error.code ?? '');
          throw error;
        }
        const choice = chunk.choices?.[0];
        if (choice?.finish_reason) {
          finishReason = choice.finish_reason;
        }
        const delta = choice?.delta;
        if (!delta) continue;
        if (delta.reasoning_content && !clearedOnText && !notifiedThinking) {
          notifiedThinking = true;
          onThinking?.();
          if (maxThinkingWaitMs > firstTokenTimeoutMs) {
            timeoutGuard.extendToDeadline(startedAt + maxThinkingWaitMs);
          }
        }
        if (delta.content) {
          if (!clearedOnText) {
            clearedOnText = true;
            timeoutGuard.clearTimer();
          }
          text += delta.content;
          onDelta(delta.content);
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

    if (!text && finishReason && finishReason !== 'stop') {
      throw new Error(`生成中断（${finishReason}），请再试一次。`);
    }

    return { text };
  } catch (err) {
    if (timeoutGuard.didTimeout()) {
      const timeoutError: DeepSeekError = new Error('模型响应超时，请稍后再试或切换为 deepseek-chat。');
      timeoutError.isTimeout = true;
      throw timeoutError;
    }
    throw err;
  } finally {
    timeoutGuard.cleanup();
  }
}
