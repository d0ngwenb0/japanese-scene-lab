import {
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
  type FormEvent,
  type KeyboardEvent as ReactKeyboardEvent,
} from 'react';
import type { Line, Scenario } from '../types';
import {
  DEEPSEEK_MODELS,
  clearKey,
  fetchAvailableModels,
  generateRoleplayTurn,
  loadCachedModels,
  loadKey,
  loadModel,
  saveKey,
  saveModel,
  streamChat,
  type ApiMessage,
  type ChatMessage,
  type ModelOption,
  type RoleplayHistoryItem,
} from '../lib/deepseek';
import { copyText, stripFurigana } from '../lib/copy';
import { CloseIcon, CopyIcon, KeyIcon, PlayIcon, SendIcon, StopIcon, TrashIcon, VolumeIcon } from './Icons';
import { renderMarkdown } from '../lib/markdown';

const CHAT_PREFIX = 'scene-lab:ai-chat:v2:';
const LEGACY_PREFIX = 'scene-lab:ai-chat:v1:';
const MAX_MESSAGES = 40;

interface StoredChat {
  messages: ChatMessage[];
  lineId?: string;
  sceneHash?: string;
}

function hashString(value: string): string {
  let hash = 2166136261;
  for (let i = 0; i < value.length; i += 1) {
    hash ^= value.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0).toString(36);
}

function sceneSignature(scenario: Scenario): string {
  return hashString(
    [
      scenario.id,
      scenario.title,
      scenario.speakers.map((item) => `${item.id}:${item.label}`).join(','),
      scenario.lines.map((item) => `${item.id}|${item.speaker}|${stripFurigana(item.ja)}`).join('\n'),
    ].join('#'),
  );
}

const isMessage = (item: unknown): item is ChatMessage => {
  const value = item as ChatMessage | null;
  return Boolean(
    value &&
      (value.role === 'user' || value.role === 'assistant') &&
      typeof value.text === 'string',
  );
};

function loadChat(sceneId: string): StoredChat {
  try {
    const raw = localStorage.getItem(CHAT_PREFIX + sceneId);
    if (raw) {
      const data = JSON.parse(raw) as StoredChat;
      if (data && Array.isArray(data.messages)) {
        return {
          messages: data.messages.filter(isMessage).slice(-MAX_MESSAGES),
          lineId: typeof data.lineId === 'string' ? data.lineId : undefined,
          sceneHash: typeof data.sceneHash === 'string' ? data.sceneHash : undefined,
        };
      }
    }
    const legacy = localStorage.getItem(LEGACY_PREFIX + sceneId);
    if (legacy) {
      const data = JSON.parse(legacy);
      if (Array.isArray(data)) return { messages: data.filter(isMessage).slice(-MAX_MESSAGES) };
    }
  } catch {
    // 解析失败就当没有记录。
  }
  return { messages: [] };
}

function saveChat(sceneId: string, data: StoredChat): void {
  try {
    const keep = data.messages
      .filter((message) => message.role === 'user' || message.text.trim())
      .slice(-MAX_MESSAGES);
    if (!keep.length) {
      localStorage.removeItem(CHAT_PREFIX + sceneId);
      localStorage.removeItem(LEGACY_PREFIX + sceneId);
      return;
    }
    localStorage.setItem(CHAT_PREFIX + sceneId, JSON.stringify({ ...data, messages: keep }));
  } catch {
    // 隐私模式写入失败时忽略。
  }
}

const speakerLabel = (scenario: Scenario, line: Line) =>
  scenario.speakers.find((item) => item.id === line.speaker)?.label ?? line.speaker;

function sceneContext(scenario: Scenario, lineId?: string): string {
  const lines = scenario.lines
    .map((item, index) => `${index + 1}. ${speakerLabel(scenario, item)}：${stripFurigana(item.ja)}`)
    .join('\n');
  const index = scenario.lines.findIndex((item) => item.id === lineId);
  const current =
    index >= 0
      ? `${index + 1}. ${speakerLabel(scenario, scenario.lines[index])}：${stripFurigana(scenario.lines[index].ja)}`
      : '';
  return [
    `【场景】${stripFurigana(scenario.title)}（${scenario.kind === 'passage' ? '短文' : scenario.kind === 'jlpt' ? 'JLPT听力' : '对话'}）`,
    `【人物】${scenario.speakers.map((item) => item.label).join('、')}`,
    '【台词】',
    lines,
    '',
    `【当前句】${current}`,
  ].join('\n');
}

function lineContext(scenario: Scenario, lineId?: string): string {
  const index = scenario.lines.findIndex((item) => item.id === lineId);
  if (index < 0) return '';
  const item = scenario.lines[index];
  return `【当前句】${index + 1}. ${speakerLabel(scenario, item)}：${stripFurigana(item.ja)}`;
}

function buildMessages(
  scenario: Scenario,
  lineId: string,
  lastLineId: string | undefined,
  history: ChatMessage[],
  currentQuestion: string,
): ApiMessage[] {
  const messages: ApiMessage[] = [];
  for (let i = 0; i < history.length; i += 1) {
    const msg = history[i];
    if (msg.role === 'user') {
      const next = history[i + 1];
      if (next && next.role === 'assistant' && next.text.trim()) {
        const userText =
          messages.length === 0 ? `${sceneContext(scenario, lineId)}\n\n${msg.text}` : msg.text;
        messages.push({ role: 'user', content: userText });
        messages.push({ role: 'assistant', content: next.text });
        i += 1;
      }
    }
  }
  const currentText =
    messages.length === 0
      ? `${sceneContext(scenario, lineId)}\n\n${currentQuestion}`
      : lastLineId !== lineId
        ? `${lineContext(scenario, lineId)}\n\n${currentQuestion}`
        : currentQuestion;
  messages.push({ role: 'user', content: currentText });
  return messages;
}

type AiTabId = 'qa' | 'roleplay';

const AI_TABS: Array<{ id: AiTabId; label: string }> = [
  { id: 'qa', label: '问答' },
  { id: 'roleplay', label: '角色扮演' },
];

interface RoleplayTurn {
  speaker: 'ai' | 'user';
  ja: string;
  zh?: string;
  correction?: string;
}

interface Props {
  scenario: Scenario;
  line: Line;
  open: boolean;
  onClose: () => void;
  pausedByAi?: boolean;
  onSessionStart?: () => void;
  onSessionEnd?: () => void;
  pendingAsk?: { id: number; text: string } | null;
  onConsumePendingAsk?: () => void;
}

export function AiChat({
  scenario,
  line,
  open,
  onClose,
  pausedByAi = false,
  onSessionStart,
  onSessionEnd,
  pendingAsk,
  onConsumePendingAsk,
}: Props) {
  const initial = useRef<StoredChat | null>(null);
  if (!initial.current) initial.current = loadChat(scenario.id);

  const [apiKey, setApiKey] = useState<string>(() => loadKey());
  const [keyDraft, setKeyDraft] = useState('');
  const [showKey, setShowKey] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [model, setModel] = useState<string>(() => loadModel());
  const [availableModels, setAvailableModels] = useState<ModelOption[]>(
    () => loadCachedModels(apiKey).models,
  );
  const [refreshingModels, setRefreshingModels] = useState(false);

  const [activeTab, setActiveTab] = useState<AiTabId>('qa');
  const [messages, setMessages] = useState<ChatMessage[]>(() => initial.current!.messages);
  const [lastLineId, setLastLineId] = useState<string | undefined>(initial.current!.lineId);
  const [draft, setDraft] = useState('');
  const [busy, setBusy] = useState(false);
  const [thinking, setThinking] = useState(false);
  const [thinkingStatus, setThinkingStatus] = useState('');
  const [thinkingElapsed, setThinkingElapsed] = useState(0);
  const [error, setError] = useState('');
  const [copiedIndex, setCopiedIndex] = useState(-1);

  const roleplaySpeakers = scenario.speakers.length
    ? scenario.speakers
    : [{ id: 'ai', label: '对话伙伴', voice: 'Kore' as const }];
  const [roleplayAiIdx, setRoleplayAiIdx] = useState(0);
  const [roleplayTurns, setRoleplayTurns] = useState<RoleplayTurn[]>([]);
  const [roleplaySuggestions, setRoleplaySuggestions] = useState<Array<{ ja: string; zh: string }>>([]);
  const [roleplayDraft, setRoleplayDraft] = useState('');
  const [roleplayBusy, setRoleplayBusy] = useState(false);
  const [roleplayError, setRoleplayError] = useState('');
  const [speakingIdx, setSpeakingIdx] = useState<number | null>(null);

  const hasKey = Boolean(apiKey.trim());
  const speechSupported = typeof window !== 'undefined' && 'speechSynthesis' in window;

  const logRef = useRef<HTMLDivElement>(null);
  const roleplayLogRef = useRef<HTMLDivElement>(null);
  const stickRef = useRef(true);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const keyInputRef = useRef<HTMLInputElement>(null);
  const confirmDialogRef = useRef<HTMLDialogElement>(null);
  const tabRefs = useRef<Record<AiTabId, HTMLButtonElement | null>>({
    qa: null,
    roleplay: null,
  });
  const abortRef = useRef<AbortController | null>(null);
  const roleplayAbortRef = useRef<AbortController | null>(null);
  const lastConsumedAskIdRef = useRef<number | null>(null);
  const pointerInsideAiRef = useRef(false);
  const copiedTimer = useRef<number | null>(null);

  const messagesRef = useRef<ChatMessage[]>(messages);
  messagesRef.current = messages;
  const lastLineRef = useRef<string | undefined>(lastLineId);
  lastLineRef.current = lastLineId;

  const pendingRef = useRef('');
  const shownRef = useRef('');
  const endedRef = useRef(true);
  const tickerRef = useRef<number | null>(null);

  const tabBaseId = useId();
  const confirmTitleId = useId();
  const confirmDescId = useId();

  const stopBrowserSpeech = useCallback(() => {
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
    setSpeakingIdx(null);
  }, []);

  const stopTicker = useCallback(() => {
    if (tickerRef.current !== null) {
      window.clearInterval(tickerRef.current);
      tickerRef.current = null;
    }
  }, []);

  const flushPendingText = useCallback((): boolean => {
    if (!pendingRef.current) return false;
    shownRef.current += pendingRef.current;
    pendingRef.current = '';
    const updated = messagesRef.current.slice();
    const lastIdx = updated.length - 1;
    if (lastIdx >= 0 && updated[lastIdx].role === 'assistant') {
      updated[lastIdx] = { role: 'assistant', text: shownRef.current };
      messagesRef.current = updated;
    }
    return true;
  }, []);

  const startTicker = useCallback(() => {
    if (tickerRef.current !== null) return;
    tickerRef.current = window.setInterval(() => {
      if (!pendingRef.current) {
        if (endedRef.current) {
          stopTicker();
          setBusy(false);
        }
        return;
      }
      const chunkLen = pendingRef.current.length > 80 ? 8 : pendingRef.current.length > 30 ? 4 : 2;
      const piece = pendingRef.current.slice(0, chunkLen);
      pendingRef.current = pendingRef.current.slice(chunkLen);
      shownRef.current += piece;
      setMessages((prev) => {
        if (!prev.length || prev[prev.length - 1].role !== 'assistant') return prev;
        const next = prev.slice();
        next[next.length - 1] = { role: 'assistant', text: shownRef.current };
        return next;
      });
    }, 24);
  }, [stopTicker]);

  useEffect(() => {
    if (!thinking) {
      setThinkingElapsed(0);
      return;
    }
    const started = Date.now();
    const timer = window.setInterval(() => {
      setThinkingElapsed(Math.floor((Date.now() - started) / 1000));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [thinking]);

  useEffect(() => {
    if (open && stickRef.current && logRef.current) {
      logRef.current.scrollTop = logRef.current.scrollHeight;
    }
  }, [messages, thinking, error, open]);

  useEffect(() => {
    if (open && roleplayLogRef.current) {
      roleplayLogRef.current.scrollTop = roleplayLogRef.current.scrollHeight;
    }
  }, [roleplayTurns, roleplayBusy, open]);

  useEffect(() => {
    if (!open) {
      stopBrowserSpeech();
    }
  }, [open, stopBrowserSpeech]);

  useEffect(() => {
    saveChat(scenario.id, {
      messages,
      lineId: lastLineId,
      sceneHash: sceneSignature(scenario),
    });
  }, [messages, lastLineId, scenario]);

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
      roleplayAbortRef.current?.abort();
      stopTicker();
      stopBrowserSpeech();
      if (copiedTimer.current) window.clearTimeout(copiedTimer.current);
    };
  }, [stopBrowserSpeech, stopTicker]);

  useEffect(() => {
    if (!hasKey) {
      setAvailableModels(DEEPSEEK_MODELS);
      return;
    }
    const cached = loadCachedModels(apiKey);
    setAvailableModels(cached.models);
    if (!open || cached.fresh) return;
    const controller = new AbortController();
    fetchAvailableModels(apiKey, { signal: controller.signal })
      .then((list) => {
        if (!controller.signal.aborted && list.length) {
          setAvailableModels(list);
        }
      })
      .catch(() => {
        // 静默回退到默认或缓存列表。
      });
    return () => controller.abort();
  }, [apiKey, hasKey, open]);

  const send = useCallback(
    async (explicitText?: string) => {
      const question = (explicitText ?? draft).trim();
      if (!question || busy) return;
      if (!hasKey) {
        setSettingsOpen(true);
        return;
      }

      const historySnapshot = messagesRef.current;
      const prevLineId = lastLineRef.current;
      const apiMessages = buildMessages(scenario, line.id, prevLineId, historySnapshot, question);

      if (explicitText === undefined) setDraft('');
      setError('');
      setBusy(true);
      setThinking(true);
      setThinkingStatus(model === 'deepseek-reasoner' ? '正在由 DeepSeek-R1 深度思考中…' : '正在解析…');
      stickRef.current = true;
      pendingRef.current = '';
      shownRef.current = '';
      endedRef.current = false;

      setMessages((prev) => [
        ...prev,
        { role: 'user', text: question },
        { role: 'assistant', text: '' },
      ]);
      setLastLineId(line.id);

      const controller = new AbortController();
      abortRef.current = controller;
      let received = false;

      try {
        const result = await streamChat({
          key: apiKey,
          model,
          messages: apiMessages,
          signal: controller.signal,
          onThinking: () => {
            setThinkingStatus('正在由 DeepSeek-R1 深度思考中…');
          },
          onDelta: (delta) => {
            if (!received) {
              received = true;
              setThinking(false);
              setThinkingStatus('');
            }
            pendingRef.current += delta;
            startTicker();
          },
        });
        endedRef.current = true;
        if (!received && !result.text) {
          stopTicker();
          setMessages((prev) => prev.slice(0, -1));
          setError('模型没有返回内容，请换个问法或稍后再试。');
          setBusy(false);
          setThinking(false);
          setThinkingStatus('');
          return;
        }
        if (!pendingRef.current) {
          stopTicker();
          setBusy(false);
        }
      } catch (err) {
        endedRef.current = true;
        if (controller.signal.aborted) {
          pendingRef.current = '';
          stopTicker();
          setBusy(false);
          setThinking(false);
          setThinkingStatus('');
          if (!shownRef.current) {
            setMessages((prev) => prev.slice(0, -1));
          }
          return;
        }
        setError(err instanceof Error ? err.message : '请求失败，请稍后再试。');
        pendingRef.current = '';
        stopTicker();
        if (!shownRef.current) {
          setMessages((prev) => prev.slice(0, -1));
        }
        setBusy(false);
        setThinking(false);
        setThinkingStatus('');
      } finally {
        abortRef.current = null;
      }
    },
    [apiKey, busy, draft, hasKey, line.id, model, scenario, startTicker, stopTicker],
  );

  useEffect(() => {
    if (!open || !pendingAsk || pendingAsk.id === lastConsumedAskIdRef.current) return;
    lastConsumedAskIdRef.current = pendingAsk.id;
    onConsumePendingAsk?.();
    setActiveTab('qa');
    if (hasKey && !busy) {
      void send(pendingAsk.text);
    } else {
      setDraft(pendingAsk.text);
      if (!hasKey) setSettingsOpen(true);
    }
  }, [open, pendingAsk, hasKey, busy, send, onConsumePendingAsk]);

  const stop = () => {
    abortRef.current?.abort();
    if (flushPendingText()) {
      setMessages(messagesRef.current);
    }
    endedRef.current = true;
    stopTicker();
    setBusy(false);
    setThinking(false);
    setThinkingStatus('');
  };

  const previewKey = keyDraft.trim() || apiKey;
  const refreshModels = useCallback(async () => {
    if (!previewKey || refreshingModels) return;
    setRefreshingModels(true);
    try {
      const list = await fetchAvailableModels(previewKey, { force: true });
      if (list.length) setAvailableModels(list);
    } catch {
      // 忽略网络错误，保留当前列表。
    } finally {
      setRefreshingModels(false);
    }
  }, [previewKey, refreshingModels]);

  const canSubmitSettings = Boolean(keyDraft.trim() || apiKey.trim());

  const submitSettings = (event: FormEvent) => {
    event.preventDefault();
    if (!canSubmitSettings) return;
    const nextKey = (keyDraft.trim() || apiKey).trim();
    saveKey(nextKey);
    setApiKey(nextKey);
    setKeyDraft('');
    setSettingsOpen(false);
    window.setTimeout(() => textareaRef.current?.focus(), 0);
  };

  const clearApiKey = () => {
    clearKey();
    setApiKey('');
    setKeyDraft('');
    setMessages([]);
    setLastLineId(undefined);
    saveChat(scenario.id, { messages: [] });
    setError('');
    setSettingsOpen(true);
  };

  const clearChat = () => {
    abortRef.current?.abort();
    pendingRef.current = '';
    endedRef.current = true;
    stopTicker();
    setMessages([]);
    setLastLineId(undefined);
    lastLineRef.current = undefined;
    saveChat(scenario.id, { messages: [] });
    setError('');
    setBusy(false);
    setThinking(false);
    setThinkingStatus('');
  };

  const copyAnswer = async (text: string, index: number) => {
    const ok = await copyText(text);
    if (!ok) return;
    setCopiedIndex(index);
    if (copiedTimer.current) window.clearTimeout(copiedTimer.current);
    copiedTimer.current = window.setTimeout(() => setCopiedIndex(-1), 1500);
  };

  const aiSpeaker = roleplaySpeakers[roleplayAiIdx % roleplaySpeakers.length];
  const userSpeakerLabel =
    roleplaySpeakers.length > 1
      ? roleplaySpeakers[(roleplayAiIdx + 1) % roleplaySpeakers.length].label
      : '学习者';

  const submitRoleplayTurn = useCallback(
    async (textInput: string) => {
      const cleanText = textInput.trim();
      if (!cleanText || roleplayBusy) return;
      if (!hasKey) {
        setSettingsOpen(true);
        return;
      }

      roleplayAbortRef.current?.abort();
      const controller = new AbortController();
      roleplayAbortRef.current = controller;

      const historySnapshot: RoleplayHistoryItem[] = roleplayTurns.map((t) => ({
        speaker: t.speaker,
        ja: t.ja,
        zh: t.zh,
      }));

      setRoleplayDraft('');
      setRoleplayError('');
      setRoleplayBusy(true);
      setRoleplayTurns((prev) => [...prev, { speaker: 'user', ja: cleanText }]);

      try {
        const result = await generateRoleplayTurn({
          key: apiKey,
          model,
          scenarioTitle: stripFurigana(scenario.title),
          scenarioContext: scenario.lines
            .map((item) => `${speakerLabel(scenario, item)}：${stripFurigana(item.ja)}`)
            .join('\n'),
          aiRole: aiSpeaker.label,
          userRole: userSpeakerLabel,
          history: historySnapshot,
          userText: cleanText,
          signal: controller.signal,
        });

        setRoleplayTurns((prev) => {
          const next = prev.slice();
          if (next.length > 0 && next[next.length - 1].speaker === 'user' && result.userCorrection) {
            next[next.length - 1] = {
              ...next[next.length - 1],
              correction: result.userCorrection,
            };
          }
          next.push({
            speaker: 'ai',
            ja: result.aiReplyJa,
            zh: result.aiReplyZh,
          });
          return next;
        });
        setRoleplaySuggestions(result.suggestions);
      } catch (err) {
        if (!controller.signal.aborted) {
          setRoleplayError(err instanceof Error ? err.message : '角色扮演请求失败，请稍后再试。');
        }
      } finally {
        setRoleplayBusy(false);
        if (roleplayAbortRef.current === controller) roleplayAbortRef.current = null;
      }
    },
    [
      aiSpeaker.label,
      apiKey,
      hasKey,
      model,
      roleplayBusy,
      roleplayTurns,
      scenario,
      userSpeakerLabel,
    ],
  );

  const playRoleplaySpeech = (idx: number, text: string) => {
    if (!speechSupported) return;
    if (speakingIdx === idx) {
      stopBrowserSpeech();
      return;
    }
    stopBrowserSpeech();
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = 'ja-JP';
    utterance.rate = 0.95;
    utterance.onend = () => setSpeakingIdx(null);
    utterance.onerror = () => setSpeakingIdx(null);
    setSpeakingIdx(idx);
    window.speechSynthesis.speak(utterance);
  };

  const resetRoleplay = () => {
    roleplayAbortRef.current?.abort();
    stopBrowserSpeech();
    setRoleplayTurns([]);
    setRoleplaySuggestions([]);
    setRoleplayDraft('');
    setRoleplayBusy(false);
    setRoleplayError('');
  };

  const switchTab = useCallback(
    (next: AiTabId) => {
      if (next === activeTab) return;
      stopBrowserSpeech();
      setActiveTab(next);
    },
    [activeTab, stopBrowserSpeech],
  );

  const onTabListKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    const order: AiTabId[] = ['qa', 'roleplay'];
    const idx = order.indexOf(activeTab);
    let nextIdx = -1;
    if (event.key === 'ArrowRight') nextIdx = (idx + 1) % order.length;
    else if (event.key === 'ArrowLeft') nextIdx = (idx - 1 + order.length) % order.length;
    else if (event.key === 'Home') nextIdx = 0;
    else if (event.key === 'End') nextIdx = order.length - 1;
    if (nextIdx < 0) return;
    event.preventDefault();
    const targetTab = order[nextIdx];
    switchTab(targetTab);
    window.requestAnimationFrame(() => tabRefs.current[targetTab]?.focus());
  };

  const starterSuggestions =
    roleplayTurns.length === 0 && roleplaySuggestions.length === 0
      ? scenario.lines.slice(0, 2).map((item) => ({
          ja: stripFurigana(item.ja),
          zh: item.zh,
        }))
      : roleplaySuggestions;

  return (
    <>
      {open ? <div className="ai-backdrop" onClick={onClose} aria-hidden="true" /> : null}

      <aside
        className={open ? 'ai-pane is-open' : 'ai-pane'}
        aria-label="问 AI"
        tabIndex={-1}
        onPointerDownCapture={() => {
          pointerInsideAiRef.current = true;
          window.setTimeout(() => {
            pointerInsideAiRef.current = false;
          }, 0);
        }}
        onFocusCapture={() => {
          onSessionStart?.();
        }}
        onBlurCapture={(event) => {
          if (pointerInsideAiRef.current) return;
          if (confirmDialogRef.current?.open) return;
          if (busy) return;
          const next = event.relatedTarget as Node | null;
          if (next && event.currentTarget.contains(next)) return;
          onSessionEnd?.();
        }}
      >
        <header className="ai-pane-head">
          <div className="ai-pane-title-wrap">
            <strong className="ai-pane-title">问 AI</strong>
            {hasKey ? (
              <span className="ai-provider-badge" title="已接入 DeepSeek 官方 API">
                DeepSeek
              </span>
            ) : null}
          </div>
          <div className="ai-pane-actions">
            <button
              type="button"
              className="ai-icon-btn"
              onClick={() => setSettingsOpen((value) => !value)}
              aria-label="DeepSeek API 设置"
              title="DeepSeek API 设置"
            >
              <KeyIcon width={14} height={14} />
            </button>
            {messages.length > 0 ? (
              <button
                type="button"
                className="ai-icon-btn"
                onClick={() => confirmDialogRef.current?.showModal()}
                aria-label="清空当前场景的对话"
                title="清空对话"
              >
                <TrashIcon width={14} height={14} />
              </button>
            ) : null}
            <button type="button" className="ai-close icon-btn" onClick={onClose} aria-label="关闭问 AI">
              <CloseIcon width={15} height={15} />
            </button>
          </div>
        </header>

        {settingsOpen || !hasKey ? (
          <form className="ai-settings" onSubmit={submitSettings}>
            <div className="ai-field-head">
              <label htmlFor="ai-key">DeepSeek API Key</label>
              <a
                className="ai-key-link"
                href="https://platform.deepseek.com/api_keys"
                target="_blank"
                rel="noreferrer"
              >
                获取 Key ↗
              </a>
            </div>
            <div className="ai-key-row">
              <input
                ref={keyInputRef}
                id="ai-key"
                type={showKey ? 'text' : 'password'}
                value={keyDraft}
                onChange={(event) => setKeyDraft(event.target.value)}
                placeholder={apiKey ? '已保存 Key（输入新 Key 可替换）' : 'sk-...'}
                autoComplete="off"
                spellCheck={false}
              />
              <button
                type="button"
                className="ai-key-toggle"
                aria-label={showKey ? '隐藏 API Key' : '显示 API Key'}
                onClick={() => setShowKey((value) => !value)}
              >
                {showKey ? '隐藏' : '显示'}
              </button>
            </div>
            <p className="ai-key-hint">Key 仅保存在本地浏览器，直连 DeepSeek 官方 API。</p>

            <div className="ai-model-label-row">
              <label htmlFor="ai-model">模型</label>
              {previewKey ? (
                <button
                  type="button"
                  className="ai-key-toggle"
                  onClick={refreshModels}
                  disabled={refreshingModels}
                >
                  {refreshingModels ? '刷新中…' : '刷新列表'}
                </button>
              ) : null}
            </div>
            <select
              id="ai-model"
              value={model}
              onChange={(event) => {
                setModel(event.target.value);
                saveModel(event.target.value);
              }}
            >
              {availableModels.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.label}
                </option>
              ))}
              {!availableModels.some((item) => item.id === model) ? (
                <option value={model}>{model}</option>
              ) : null}
            </select>

            <div className="ai-settings-actions">
              <button type="submit" className="ai-primary" disabled={!canSubmitSettings}>
                保存
              </button>
              {hasKey ? (
                <button type="button" className="ai-ghost" onClick={() => setSettingsOpen(false)}>
                  取消
                </button>
              ) : null}
              {hasKey ? (
                <button type="button" className="ai-ghost ai-danger" onClick={clearApiKey}>
                  清除
                </button>
              ) : null}
            </div>
          </form>
        ) : (
          <>
            <div
              className="ai-tabs"
              role="tablist"
              aria-label="AI 练习模式"
              onKeyDown={onTabListKeyDown}
            >
              {AI_TABS.map((tab) => {
                const selected = activeTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    ref={(el) => {
                      tabRefs.current[tab.id] = el;
                    }}
                    type="button"
                    role="tab"
                    id={`${tabBaseId}-tab-${tab.id}`}
                    aria-selected={selected}
                    tabIndex={selected ? 0 : -1}
                    className="ai-tab"
                    onClick={() => switchTab(tab.id)}
                  >
                    {tab.label}
                  </button>
                );
              })}
            </div>

            <div
              role="tabpanel"
              aria-labelledby={`${tabBaseId}-tab-qa`}
              hidden={activeTab !== 'qa'}
              className="ai-tabpanel"
            >
              <div
                ref={logRef}
                className="ai-log"
                onScroll={() => {
                  const el = logRef.current;
                  if (!el) return;
                  stickRef.current = el.scrollHeight - el.scrollTop - el.clientHeight < 60;
                }}
              >
                {messages.map((message, index) => {
                  if (message.role === 'user') {
                    return (
                      <div key={`u-${index}`} className="ai-msg is-user">
                        <p>{message.text}</p>
                      </div>
                    );
                  }
                  const isLast = index === messages.length - 1;
                  const isLive = busy && isLast;
                  if (!message.text && isLive) return null;
                  return (
                    <div key={`a-${index}`} className={isLive ? 'ai-msg is-live' : 'ai-msg'}>
                      {renderMarkdown(message.text)}
                      {!isLive ? (
                        <button
                          type="button"
                          className="ai-copy"
                          onClick={() => void copyAnswer(message.text, index)}
                        >
                          <CopyIcon width={12} height={12} />
                          {copiedIndex === index ? '已复制' : '复制'}
                        </button>
                      ) : null}
                    </div>
                  );
                })}

                {thinking ? (
                  <div className="ai-thinking" role="status" aria-live="polite">
                    <span className="ai-dots" aria-hidden="true">
                      <i />
                      <i />
                      <i />
                    </span>
                    {thinkingStatus || '正在解析…'}
                    {thinkingElapsed >= 3 ? `（${thinkingElapsed}s）` : ''}
                  </div>
                ) : null}

                {error ? (
                  <p className="ai-error" role="alert">
                    {error}
                  </p>
                ) : null}
              </div>

              <div className="ai-composer">
                {pausedByAi ? (
                  <div className="ai-resume-row">
                    <button
                      type="button"
                      className="ai-resume-btn"
                      onClick={() => {
                        onSessionEnd?.();
                        onClose();
                      }}
                      title="收起问 AI 并继续播放"
                    >
                      <PlayIcon width={10} height={10} />
                      继续播放
                    </button>
                  </div>
                ) : null}
                <form
                  className="ai-form"
                  onSubmit={(event) => {
                    event.preventDefault();
                    void send();
                  }}
                >
                  <div className="ai-textarea-wrap" data-replicated-value={draft}>
                    <textarea
                      ref={textareaRef}
                      value={draft}
                      onChange={(event) => setDraft(event.target.value)}
                      onKeyDown={(event) => {
                        if (event.key === 'Enter' && !event.shiftKey) {
                          if (event.nativeEvent.isComposing || event.keyCode === 229) return;
                          event.preventDefault();
                          void send();
                        }
                      }}
                      rows={2}
                      placeholder="针对当前句或本场景提问…"
                      aria-label="输入问题"
                    />
                  </div>
                  {busy ? (
                    <button
                      type="button"
                      className="ai-send is-stop"
                      onClick={stop}
                      aria-label="停止生成"
                      title="停止"
                    >
                      <StopIcon width={14} height={14} />
                    </button>
                  ) : (
                    <button
                      type="submit"
                      className="ai-send"
                      disabled={!draft.trim()}
                      aria-label="发送"
                      title="发送"
                    >
                      <SendIcon width={15} height={15} />
                    </button>
                  )}
                </form>
              </div>
            </div>

            <div
              role="tabpanel"
              aria-labelledby={`${tabBaseId}-tab-roleplay`}
              hidden={activeTab !== 'roleplay'}
              className="ai-tabpanel"
            >
              <div className="ai-roleplay-head">
                <div className="ai-roleplay-roles">
                  <span>
                    AI：<strong>{aiSpeaker.label}</strong>
                  </span>
                  <span>·</span>
                  <span>
                    你：<strong>{userSpeakerLabel}</strong>
                  </span>
                </div>
                <div className="ai-roleplay-head-actions">
                  {roleplaySpeakers.length > 1 ? (
                    <button
                      type="button"
                      className="ai-roleplay-mini"
                      onClick={() => {
                        setRoleplayAiIdx((idx) => (idx + 1) % roleplaySpeakers.length);
                        resetRoleplay();
                      }}
                      disabled={roleplayBusy}
                    >
                      互换角色
                    </button>
                  ) : null}
                  {roleplayTurns.length > 0 ? (
                    <button
                      type="button"
                      className="ai-roleplay-mini"
                      onClick={resetRoleplay}
                      disabled={roleplayBusy}
                    >
                      重开
                    </button>
                  ) : null}
                </div>
              </div>

              <div ref={roleplayLogRef} className="ai-log">
                {roleplayTurns.length === 0 ? (
                  <div className="ai-roleplay-empty">
                    <p>
                      输入日语回复或点击下方推荐句，AI 会以【{aiSpeaker.label}】身份和你对练，并顺手润色你的表达。
                    </p>
                  </div>
                ) : (
                  roleplayTurns.map((turn, idx) => (
                    <div
                      key={`rp-${idx}`}
                      className={turn.speaker === 'user' ? 'ai-msg is-user' : 'ai-msg'}
                    >
                      <p className="ai-rp-ja" lang="ja">
                        {turn.ja}
                      </p>
                      {turn.zh ? <p className="ai-rp-zh">{turn.zh}</p> : null}
                      {turn.correction ? (
                        <p className="ai-rp-correction">润色建议：{turn.correction}</p>
                      ) : null}
                      {turn.speaker === 'ai' && speechSupported ? (
                        <div className="ai-rp-actions">
                          <button
                            type="button"
                            className="ai-copy"
                            onClick={() => playRoleplaySpeech(idx, turn.ja)}
                            title="使用浏览器日语语音朗读本句"
                          >
                            <VolumeIcon level={speakingIdx === idx ? 'high' : 'low'} width={12} height={12} />
                            {speakingIdx === idx ? '停止朗读' : '朗读'}
                          </button>
                        </div>
                      ) : null}
                    </div>
                  ))
                )}

                {roleplayBusy ? (
                  <div className="ai-thinking" role="status" aria-live="polite">
                    <span className="ai-dots" aria-hidden="true">
                      <i />
                      <i />
                      <i />
                    </span>
                    对方正在思考回复…
                  </div>
                ) : null}

                {roleplayError ? (
                  <p className="ai-error" role="alert">
                    {roleplayError}
                  </p>
                ) : null}
              </div>

              {starterSuggestions.length > 0 ? (
                <div className="ai-rp-suggestions" aria-label="推荐日语回复">
                  {starterSuggestions.map((sug, idx) => (
                    <button
                      key={idx}
                      type="button"
                      className="ai-rp-chip"
                      disabled={roleplayBusy}
                      onClick={() => void submitRoleplayTurn(sug.ja)}
                      title={sug.zh}
                    >
                      <span lang="ja">{sug.ja}</span>
                      {sug.zh ? <small>{sug.zh}</small> : null}
                    </button>
                  ))}
                </div>
              ) : null}

              <div className="ai-composer">
                <form
                  className="ai-form"
                  onSubmit={(event) => {
                    event.preventDefault();
                    void submitRoleplayTurn(roleplayDraft);
                  }}
                >
                  <div className="ai-textarea-wrap" data-replicated-value={roleplayDraft}>
                    <textarea
                      value={roleplayDraft}
                      onChange={(event) => setRoleplayDraft(event.target.value)}
                      onKeyDown={(event) => {
                        if (event.key === 'Enter' && !event.shiftKey) {
                          if (event.nativeEvent.isComposing || event.keyCode === 229) return;
                          event.preventDefault();
                          void submitRoleplayTurn(roleplayDraft);
                        }
                      }}
                      rows={2}
                      placeholder={`作为【${userSpeakerLabel}】用日语回复或点击上方推荐句…`}
                      aria-label="输入角色扮演日语回复"
                    />
                  </div>
                  <button
                    type="submit"
                    className="ai-send"
                    disabled={roleplayBusy || !roleplayDraft.trim()}
                    aria-label="发送角色扮演回复"
                    title="发送"
                  >
                    <SendIcon width={15} height={15} />
                  </button>
                </form>
              </div>
            </div>
          </>
        )}
      </aside>

      <dialog
        ref={confirmDialogRef}
        className="ai-confirm-dialog"
        aria-labelledby={confirmTitleId}
        aria-describedby={confirmDescId}
        {...({ closedby: 'any' } as Record<string, string>)}
        onClose={() => {
          const dialog = confirmDialogRef.current;
          if (!dialog) return;
          if (dialog.returnValue === 'confirm') {
            clearChat();
          }
          dialog.returnValue = '';
        }}
      >
        <h2 id={confirmTitleId} className="ai-confirm-title">
          清空当前场景的 AI 对话？
        </h2>
        <p id={confirmDescId} className="ai-confirm-desc">
          将删除本场景下的全部提问与回答记录，操作后无法恢复。
        </p>
        <form method="dialog" className="ai-confirm-actions">
          <button type="submit" value="cancel" className="ai-ghost" autoFocus>
            取消
          </button>
          <button type="submit" value="confirm" className="ai-confirm-danger">
            清空
          </button>
        </form>
      </dialog>
    </>
  );
}
