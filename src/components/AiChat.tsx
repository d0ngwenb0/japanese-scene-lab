import { useCallback, useEffect, useId, useRef, useState, type FormEvent, type KeyboardEvent as ReactKeyboardEvent } from 'react';
import type { Line, Scenario } from '../types';
import {
  AUTO_MODEL_ID,
  DEFAULT_VERTEX_PROXY_URL,
  GEMINI_MODELS,
  clearConnectionConfig,
  clearModelCooldowns,
  connectionFingerprint,
  deleteInteraction,
  evaluatePronunciation,
  fetchAvailableModels,
  generateRoleplayTurn,
  hasActiveConnection,
  loadCachedModels,
  loadConnectionConfig,
  loadModel,
  pickAutoCandidates,
  saveConnectionConfig,
  saveModel,
  streamChatWithFallback,
  synthesizeSpeechViaProxy,
  transcribeMixedAudio,
  type AiConnectionConfig,
  type AiProviderMode,
  type ChatMessage,
  type FallbackReason,
  type GeminiContent,
  type ModelOption,
  type PronunciationEval,
  type RoleplayHistoryItem,
} from '../lib/gemini';
import { copyText, stripFurigana } from '../lib/copy';
import { Furigana } from '../lib/furigana';
import { CloseIcon, CopyIcon, KeyIcon, MicIcon, PlayIcon, SendIcon, StopIcon, TrashIcon, VolumeIcon } from './Icons';
import { renderMarkdown } from '../lib/markdown';

const CHAT_PREFIX = 'scene-lab:ai-chat:v2:';
const LEGACY_PREFIX = 'scene-lab:ai-chat:v1:';
const MAX_MESSAGES = 40;

interface StoredChat {
  messages: ChatMessage[];
  interactionId?: string;
  lineId?: string;
  sceneHash?: string;
  keyHash?: string;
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
          interactionId: typeof data.interactionId === 'string' ? data.interactionId : undefined,
          lineId: typeof data.lineId === 'string' ? data.lineId : undefined,
          sceneHash: typeof data.sceneHash === 'string' ? data.sceneHash : undefined,
          keyHash: typeof data.keyHash === 'string' ? data.keyHash : undefined,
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
    if (!keep.length && !data.interactionId) {
      localStorage.removeItem(CHAT_PREFIX + sceneId);
      localStorage.removeItem(LEGACY_PREFIX + sceneId);
      return;
    }
    localStorage.setItem(
      CHAT_PREFIX + sceneId,
      JSON.stringify({ ...data, messages: keep }),
    );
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

function buildContents(
  scenario: Scenario,
  lineId: string,
  lastLineId: string | undefined,
  history: ChatMessage[],
  currentQuestion: string,
): GeminiContent[] {
  const contents: GeminiContent[] = [];
  // 仅保留已完成问答的成对历史，保证 role 严格交替且不夹带失败轮次的未回答提问。
  for (let i = 0; i < history.length; i += 1) {
    const msg = history[i];
    if (msg.role === 'user') {
      const next = history[i + 1];
      if (next && next.role === 'assistant' && next.text.trim()) {
        const userText =
          contents.length === 0 ? `${sceneContext(scenario, lineId)}\n\n${msg.text}` : msg.text;
        contents.push({ role: 'user', parts: [{ text: userText }] });
        contents.push({ role: 'model', parts: [{ text: next.text }] });
        i += 1;
      }
    }
  }
  const currentText =
    contents.length === 0
      ? `${sceneContext(scenario, lineId)}\n\n${currentQuestion}`
      : lastLineId !== lineId
        ? `${lineContext(scenario, lineId)}\n\n${currentQuestion}`
        : currentQuestion;
  contents.push({ role: 'user', parts: [{ text: currentText }] });
  return contents;
}

type AiTabId = 'qa' | 'pronunciation' | 'roleplay';

const AI_TABS: Array<{ id: AiTabId; label: string }> = [
  { id: 'qa', label: '问答' },
  { id: 'pronunciation', label: '跟读评测' },
  { id: 'roleplay', label: '角色扮演' },
];

interface RoleplayTurn {
  speaker: 'ai' | 'user';
  ja: string;
  zh?: string;
  correction?: string;
  ttsModel?: string;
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

  const [settingsOpen, setSettingsOpen] = useState(false);
  const [connection, setConnection] = useState<AiConnectionConfig>(() => loadConnectionConfig());
  const [modeDraft, setModeDraft] = useState<AiProviderMode>(() => connection.mode);
  const [proxyUrlDraft, setProxyUrlDraft] = useState(
    () => connection.proxyUrl || DEFAULT_VERTEX_PROXY_URL,
  );
  const [passcodeDraft, setPasscodeDraft] = useState('');
  const [showPasscode, setShowPasscode] = useState(false);
  const [showKey, setShowKey] = useState(false);
  const [model, setModel] = useState(() => loadModel());
  const [availableModels, setAvailableModels] = useState<ModelOption[]>(
    () => loadCachedModels(connection).models,
  );
  const [refreshingModels, setRefreshingModels] = useState(false);
  const [keyDraft, setKeyDraft] = useState('');
  const hasConnection = hasActiveConnection(connection);
  const passcodeInputRef = useRef<HTMLInputElement>(null);
  const [messages, setMessages] = useState<ChatMessage[]>(initial.current.messages);
  const [interactionId, setInteractionId] = useState<string | undefined>(
    initial.current.interactionId,
  );
  const [lastLineId, setLastLineId] = useState<string | undefined>(initial.current.lineId);
  const [draft, setDraft] = useState('');
  const [busy, setBusy] = useState(false);
  const [thinking, setThinking] = useState(false);
  const [thinkingStatus, setThinkingStatus] = useState('');
  const [thinkingElapsed, setThinkingElapsed] = useState(0);
  const [recording, setRecording] = useState(false);
  const [recordingTarget, setRecordingTarget] = useState<AiTabId | null>(null);
  const [transcribing, setTranscribing] = useState(false);
  const [activeTab, setActiveTab] = useState<AiTabId>('qa');
  const [pronEvaluating, setPronEvaluating] = useState(false);
  const [pronEval, setPronEval] = useState<PronunciationEval | null>(null);
  const [pronError, setPronError] = useState('');
  const [roleplayAiIdx, setRoleplayAiIdx] = useState(0);
  const [roleplayTurns, setRoleplayTurns] = useState<RoleplayTurn[]>([]);
  const [roleplayDraft, setRoleplayDraft] = useState('');
  const [roleplayBusy, setRoleplayBusy] = useState(false);
  const [roleplayError, setRoleplayError] = useState('');
  const [roleplayTtsLoadingIdx, setRoleplayTtsLoadingIdx] = useState<number | null>(null);
  const [roleplayPlayingIdx, setRoleplayPlayingIdx] = useState<number | null>(null);
  const [roleplaySuggestions, setRoleplaySuggestions] = useState<Array<{ ja: string; zh: string }>>([]);
  const [error, setError] = useState('');
  const [copiedIndex, setCopiedIndex] = useState(-1);
  const keyInputRef = useRef<HTMLInputElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const tabBaseId = useId();
  const tabRefs = useRef<Record<AiTabId, HTMLButtonElement | null>>({
    qa: null,
    pronunciation: null,
    roleplay: null,
  });
  const captureTargetRef = useRef<AiTabId>('qa');
  const pronAbortRef = useRef<AbortController | null>(null);
  const roleplayAbortRef = useRef<AbortController | null>(null);
  const roleplayTtsAbortRef = useRef<AbortController | null>(null);
  const roleplayAudioRef = useRef<HTMLAudioElement | null>(null);
  const roleplayBlobUrlRef = useRef<string | null>(null);
  const roleplayLogRef = useRef<HTMLDivElement>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const transcribeAbortRef = useRef<AbortController | null>(null);
  const logRef = useRef<HTMLDivElement>(null);
  const confirmDialogRef = useRef<HTMLDialogElement>(null);
  const pointerInsideAiRef = useRef(false);
  const wasOpenRef = useRef(open);
  const confirmTitleId = useId();
  const confirmDescId = useId();
  const stickRef = useRef(true);
  const abortRef = useRef<AbortController | null>(null);
  const copiedTimer = useRef<number | null>(null);
  const pendingRef = useRef('');
  const shownRef = useRef('');
  const endedRef = useRef(true);
  const tickerRef = useRef<number | null>(null);
  const loadedSceneRef = useRef(scenario.id);
  const skipSaveRef = useRef(false);
  const messagesRef = useRef(messages);
  const saveTimerRef = useRef<number | null>(null);
  const interactionRef = useRef(interactionId);
  const lastConsumedAskIdRef = useRef(0);
  const lastLineRef = useRef(lastLineId);
  const sceneHashRef = useRef(initial.current.sceneHash);
  const keyHashRef = useRef(initial.current.keyHash);
  const wavStopRef = useRef<((discard?: boolean) => void) | null>(null);

  const stopTicker = () => {
    if (tickerRef.current !== null) {
      window.clearInterval(tickerRef.current);
      tickerRef.current = null;
    }
  };

  const releaseMicrophone = useCallback(() => {
    if (wavStopRef.current) {
      try {
        wavStopRef.current(true);
      } catch {
        // 忽略。
      }
      wavStopRef.current = null;
    }
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      try {
        mediaRecorderRef.current.stop();
      } catch {
        // 忽略。
      }
    }
    mediaRecorderRef.current = null;
    mediaStreamRef.current?.getTracks().forEach((track) => track.stop());
    mediaStreamRef.current = null;
    setRecording(false);
    setRecordingTarget(null);
  }, []);

  const stopRoleplayAudio = useCallback(() => {
    roleplayTtsAbortRef.current?.abort();
    roleplayTtsAbortRef.current = null;
    if (roleplayAudioRef.current) {
      roleplayAudioRef.current.pause();
      roleplayAudioRef.current.src = '';
      roleplayAudioRef.current = null;
    }
    if (roleplayBlobUrlRef.current) {
      URL.revokeObjectURL(roleplayBlobUrlRef.current);
      roleplayBlobUrlRef.current = null;
    }
    setRoleplayTtsLoadingIdx(null);
    setRoleplayPlayingIdx(null);
  }, []);

  useEffect(() => {
    if (!open) {
      releaseMicrophone();
      stopRoleplayAudio();
      transcribeAbortRef.current?.abort();
      pronAbortRef.current?.abort();
      roleplayAbortRef.current?.abort();
    }
  }, [open, releaseMicrophone, stopRoleplayAudio]);

  useEffect(() => {
    return () => {
      releaseMicrophone();
      stopRoleplayAudio();
      transcribeAbortRef.current?.abort();
      pronAbortRef.current?.abort();
      roleplayAbortRef.current?.abort();
    };
  }, [releaseMicrophone, stopRoleplayAudio]);

  const blobToBase64 = (blob: Blob): Promise<string> =>
    new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onloadend = () => {
        const result = typeof reader.result === 'string' ? reader.result : '';
        const comma = result.indexOf(',');
        resolve(comma >= 0 ? result.slice(comma + 1) : result);
      };
      reader.onerror = () => reject(new Error('读取录音数据失败。'));
      reader.readAsDataURL(blob);
    });

  const isSilentBlob = async (blob: Blob): Promise<boolean> => {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return false;
    const ctx = new AudioCtx();
    try {
      const arr = await blob.arrayBuffer();
      const decoded = await ctx.decodeAudioData(arr);
      const ch = decoded.getChannelData(0);
      let peak = 0;
      let sumSq = 0;
      for (let i = 0; i < ch.length; i += 1) {
        const v = Math.abs(ch[i]);
        if (v > peak) peak = v;
        sumSq += v * v;
      }
      const rms = Math.sqrt(sumSq / Math.max(ch.length, 1));
      return peak < 0.012 && rms < 0.0025;
    } catch {
      return false;
    } finally {
      ctx.close().catch(() => {});
    }
  };

  const encodeWav = (chunks: Float32Array[], sampleRate: number): Blob => {
    const length = chunks.reduce((sum, item) => sum + item.length, 0);
    const buffer = new ArrayBuffer(44 + length * 2);
    const view = new DataView(buffer);
    const writeString = (offset: number, str: string) => {
      for (let i = 0; i < str.length; i += 1) {
        view.setUint8(offset + i, str.charCodeAt(i));
      }
    };

    writeString(0, 'RIFF');
    view.setUint32(4, 36 + length * 2, true);
    writeString(8, 'WAVE');
    writeString(12, 'fmt ');
    view.setUint32(16, 16, true);
    view.setUint16(20, 1, true);
    view.setUint16(22, 1, true);
    view.setUint32(24, sampleRate, true);
    view.setUint32(28, sampleRate * 2, true);
    view.setUint16(32, 2, true);
    view.setUint16(34, 16, true);
    writeString(36, 'data');
    view.setUint32(40, length * 2, true);

    let offset = 44;
    for (const chunk of chunks) {
      for (let i = 0; i < chunk.length; i += 1) {
        const clamped = Math.max(-1, Math.min(1, chunk[i]));
        view.setInt16(offset, clamped < 0 ? clamped * 0x8000 : clamped * 0x7fff, true);
        offset += 2;
      }
    }
    return new Blob([buffer], { type: 'audio/wav' });
  };

  const roleplaySpeakers = scenario.speakers.length ? scenario.speakers : [{ id: 'ai', label: '对话伙伴', voice: 'Kore' as const }];
  const safeAiSpeakerIdx = roleplayAiIdx < roleplaySpeakers.length ? roleplayAiIdx : 0;
  const aiSpeaker = roleplaySpeakers[safeAiSpeakerIdx];
  const userSpeakerLabel =
    roleplaySpeakers.length > 1
      ? roleplaySpeakers.find((_, idx) => idx !== safeAiSpeakerIdx)?.label ?? '自己（学习者）'
      : '自己（学习者）';

  const playRoleplayTts = useCallback(
    async (turnIndex: number, textJa: string) => {
      if (connection.mode !== 'vertex-proxy' || !connection.proxyPasscode) return;
      stopRoleplayAudio();
      const controller = new AbortController();
      roleplayTtsAbortRef.current = controller;
      setRoleplayTtsLoadingIdx(turnIndex);
      try {
        const { audioBlob, modelUsed } = await synthesizeSpeechViaProxy({
          connection,
          text: textJa,
          voiceName: aiSpeaker.voice || 'Kore',
          signal: controller.signal,
        });
        if (controller.signal.aborted) return;
        const url = URL.createObjectURL(audioBlob);
        roleplayBlobUrlRef.current = url;
        const audio = new Audio(url);
        roleplayAudioRef.current = audio;
        setRoleplayTurns((prev) =>
          prev.map((item, idx) => (idx === turnIndex ? { ...item, ttsModel: modelUsed } : item)),
        );
        setRoleplayPlayingIdx(turnIndex);
        audio.onended = () => {
          if (roleplayAudioRef.current === audio) {
            setRoleplayPlayingIdx(null);
            roleplayAudioRef.current = null;
          }
          if (roleplayBlobUrlRef.current === url) {
            URL.revokeObjectURL(url);
            roleplayBlobUrlRef.current = null;
          }
        };
        audio.onerror = () => {
          setRoleplayPlayingIdx(null);
        };
        await audio.play().catch(() => {
          setRoleplayPlayingIdx(null);
        });
      } catch (err) {
        if ((err as { name?: string })?.name !== 'AbortError') {
          setRoleplayError(err instanceof Error ? err.message : 'AI 语音合成失败，请稍后重试。');
        }
      } finally {
        if (roleplayTtsAbortRef.current === controller) roleplayTtsAbortRef.current = null;
        setRoleplayTtsLoadingIdx((prev) => (prev === turnIndex ? null : prev));
      }
    },
    [aiSpeaker.voice, connection, stopRoleplayAudio],
  );

  const submitRoleplayTurn = useCallback(
    async (input: { text?: string; audio?: { mimeType: string; base64: string } }) => {
      if (roleplayBusy || !hasConnection) return;
      const cleanText = input.text?.trim() ?? '';
      if (!cleanText && !input.audio) return;

      roleplayAbortRef.current?.abort();
      const controller = new AbortController();
      roleplayAbortRef.current = controller;
      setRoleplayBusy(true);
      setRoleplayError('');

      const historySnapshot: RoleplayHistoryItem[] = roleplayTurns.map((t) => ({
        speaker: t.speaker,
        ja: t.ja,
        zh: t.zh,
      }));
      const pendingTurnIndex = roleplayTurns.length;
      if (cleanText) {
        setRoleplayDraft('');
        setRoleplayTurns((prev) => [...prev, { speaker: 'user', ja: cleanText }]);
      } else {
        setRoleplayTurns((prev) => [...prev, { speaker: 'user', ja: '（正在识别你的日语语音…）' }]);
      }

      try {
        const result = await generateRoleplayTurn({
          connection,
          model,
          scenarioTitle: stripFurigana(scenario.title),
          scenarioContext: sceneContext(scenario, line.id),
          aiRole: aiSpeaker.label,
          userRole: userSpeakerLabel,
          history: historySnapshot,
          userText: cleanText || undefined,
          userAudio: input.audio,
          signal: controller.signal,
        });

        const spokenText = cleanText || result.userTranscript || '（语音输入）';
        const aiTurnIndex = pendingTurnIndex + 1;
        setRoleplayTurns((prev) => {
          const next = prev.slice();
          next[pendingTurnIndex] = {
            speaker: 'user',
            ja: spokenText,
            correction: result.userCorrection,
          };
          next.push({
            speaker: 'ai',
            ja: result.aiReplyJa,
            zh: result.aiReplyZh,
          });
          return next;
        });
        setRoleplaySuggestions(result.suggestions);
        window.requestAnimationFrame(() => {
          const el = roleplayLogRef.current;
          if (el) el.scrollTop = el.scrollHeight;
        });
        if (connection.mode === 'vertex-proxy' && connection.proxyPasscode) {
          void playRoleplayTts(aiTurnIndex, result.aiReplyJa);
        }
      } catch (err) {
        if ((err as { name?: string })?.name !== 'AbortError') {
          setRoleplayTurns((prev) => prev.slice(0, pendingTurnIndex));
          setRoleplayError(err instanceof Error ? err.message : '角色扮演请求失败，请稍后重试。');
        }
      } finally {
        if (roleplayAbortRef.current === controller) roleplayAbortRef.current = null;
        setRoleplayBusy(false);
      }
    },
    [
      aiSpeaker.label,
      connection,
      hasConnection,
      line.id,
      model,
      playRoleplayTts,
      roleplayBusy,
      roleplayTurns,
      scenario,
      userSpeakerLabel,
    ],
  );

  const handleRecordedBlob = async (blob: Blob, mimeType: string) => {
    const target = captureTargetRef.current;
    if (blob.size < 400) return;
    if (await isSilentBlob(blob)) {
      const msg = '未检测到清晰人声，请靠近麦克风后再试一次。';
      if (target === 'pronunciation') setPronError(msg);
      else if (target === 'roleplay') setRoleplayError(msg);
      return;
    }

    const cleanMime = mimeType.split(';')[0];
    const controller = new AbortController();

    if (target === 'pronunciation') {
      pronAbortRef.current?.abort();
      pronAbortRef.current = controller;
      setPronEvaluating(true);
      setPronError('');
      try {
        const base64 = await blobToBase64(blob);
        const result = await evaluatePronunciation({
          connection,
          model,
          targetJa: stripFurigana(line.ja),
          targetZh: line.zh,
          mimeType: cleanMime,
          base64,
          signal: controller.signal,
        });
        setPronEval(result);
      } catch (err) {
        if ((err as { name?: string })?.name !== 'AbortError') {
          setPronError(err instanceof Error ? err.message : '发音评测失败，请稍后重试。');
        }
      } finally {
        if (pronAbortRef.current === controller) pronAbortRef.current = null;
        setPronEvaluating(false);
      }
      return;
    }

    if (target === 'roleplay') {
      try {
        const base64 = await blobToBase64(blob);
        await submitRoleplayTurn({ audio: { mimeType: cleanMime, base64 } });
      } catch (err) {
        setRoleplayError(err instanceof Error ? err.message : '读取录音失败，请重试。');
      }
      return;
    }

    setTranscribing(true);
    transcribeAbortRef.current = controller;
    try {
      const base64 = await blobToBase64(blob);
      const transcript = await transcribeMixedAudio({
        connection,
        model: 'gemini-3.8-flash',
        mimeType: cleanMime,
        base64,
        lineHint: stripFurigana(line.ja),
        signal: controller.signal,
      });
      if (transcript) {
        setDraft((prev) => (prev.trim() ? `${prev.trimEnd()} ${transcript}` : transcript));
        window.requestAnimationFrame(() => textareaRef.current?.focus());
      }
    } catch (err) {
      if ((err as { name?: string })?.name !== 'AbortError') {
        setError(err instanceof Error ? err.message : '语音识别失败，请稍后再试。');
      }
    } finally {
      if (transcribeAbortRef.current === controller) transcribeAbortRef.current = null;
      setTranscribing(false);
    }
  };

  const startWavFallbackRecording = (stream: MediaStream, prewarmedCtx?: AudioContext | null) => {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx && !prewarmedCtx) {
      throw new Error('当前浏览器不支持音频录制。');
    }

    const ctx = prewarmedCtx ?? new AudioCtx!();
    const source = ctx.createMediaStreamSource(stream);
    const processor = ctx.createScriptProcessor(4096, 1, 1);
    const silentGain = ctx.createGain();
    silentGain.gain.value = 0;

    const pcmChunks: Float32Array[] = [];
    let stopped = false;

    processor.onaudioprocess = (event) => {
      if (stopped) return;
      const input = event.inputBuffer.getChannelData(0);
      pcmChunks.push(new Float32Array(input));
    };

    source.connect(processor);
    processor.connect(silentGain);
    silentGain.connect(ctx.destination);
    if (ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }

    wavStopRef.current = (discard = false) => {
      if (stopped) return;
      stopped = true;
      wavStopRef.current = null;

      try {
        processor.disconnect();
        source.disconnect();
        silentGain.disconnect();
      } catch {
        // 忽略。
      }
      ctx.close().catch(() => {});
      stream.getTracks().forEach((track) => track.stop());
      if (mediaStreamRef.current === stream) mediaStreamRef.current = null;
      setRecording(false);
      setRecordingTarget(null);

      if (discard || pcmChunks.length === 0) return;
      const wavBlob = encodeWav(pcmChunks, ctx.sampleRate || 44100);
      void handleRecordedBlob(wavBlob, 'audio/wav');
    };

    setRecording(true);
    setRecordingTarget(captureTargetRef.current);
  };

  const toggleVoiceInput = async (target: AiTabId = 'qa') => {
    const busyForTarget =
      target === 'pronunciation'
        ? pronEvaluating
        : target === 'roleplay'
          ? roleplayBusy
          : transcribing || busy;
    if (busyForTarget && !recording) return;

    if (recording) {
      if (wavStopRef.current) {
        wavStopRef.current(false);
        return;
      }
      if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
        mediaRecorderRef.current.stop();
      }
      setRecording(false);
      setRecordingTarget(null);
      return;
    }

    const reportCaptureError = (msg: string) => {
      if (target === 'pronunciation') setPronError(msg);
      else if (target === 'roleplay') setRoleplayError(msg);
      else setError(msg);
    };

    if (!hasConnection) {
      setSettingsOpen(true);
      reportCaptureError('先在设置中填写 Vertex AI 访问口令或 Gemini API Key，才能使用语音功能。');
      return;
    }

    if (!window.isSecureContext) {
      reportCaptureError('语音输入需要 HTTPS 安全连接，请使用 HTTPS 地址访问。');
      return;
    }

    if (!navigator.mediaDevices?.getUserMedia) {
      reportCaptureError('当前浏览器不支持录音输入，请改用 Safari / Chrome 最新版。');
      return;
    }

    captureTargetRef.current = target;
    reportCaptureError('');
    // 在用户手势同步阶段先解锁 AudioContext，避免 iPadOS WebKit 在 await getUserMedia 后丢失手势权限
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    let prewarmedCtx: AudioContext | null = null;
    if (AudioCtx) {
      try {
        prewarmedCtx = new AudioCtx();
        if (prewarmedCtx.state === 'suspended') {
          prewarmedCtx.resume().catch(() => {});
        }
      } catch {
        prewarmedCtx = null;
      }
    }

    let stage = 'getUserMedia';
    try {
      let stream: MediaStream;
      try {
        stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      } catch (firstErr) {
        if ((firstErr as { name?: string })?.name === 'InvalidStateError') {
          await new Promise((r) => window.setTimeout(r, 120));
          stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        } else {
          throw firstErr;
        }
      }
      mediaStreamRef.current = stream;

      if (typeof MediaRecorder !== 'undefined') {
        const mimeTypes = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg;codecs=opus'];
        const chosenMime =
          typeof MediaRecorder.isTypeSupported === 'function'
            ? (mimeTypes.find((type) => MediaRecorder.isTypeSupported(type)) ?? '')
            : '';

        try {
          let recorder: MediaRecorder;
          try {
            recorder = chosenMime ? new MediaRecorder(stream, { mimeType: chosenMime }) : new MediaRecorder(stream);
          } catch {
            recorder = new MediaRecorder(stream);
          }
          audioChunksRef.current = [];
          mediaRecorderRef.current = recorder;

          recorder.ondataavailable = (event) => {
            if (event.data.size > 0) audioChunksRef.current.push(event.data);
          };

          recorder.onstop = async () => {
            stream.getTracks().forEach((track) => track.stop());
            if (mediaStreamRef.current === stream) mediaStreamRef.current = null;
            if (mediaRecorderRef.current === recorder) mediaRecorderRef.current = null;
            setRecording(false);
            setRecordingTarget(null);

            const chunks = audioChunksRef.current;
            audioChunksRef.current = [];
            if (chunks.length === 0) return;

            const mimeType = recorder.mimeType || chosenMime || 'audio/webm';
            const blob = new Blob(chunks, { type: mimeType });
            await handleRecordedBlob(blob, mimeType);
          };

          recorder.start();
          prewarmedCtx?.close().catch(() => {});
          setRecording(true);
          setRecordingTarget(captureTargetRef.current);
          return;
        } catch {
          // iPadOS Chrome 等 WebKit 环境可能对 MediaRecorder.start() 抛出 InvalidStateError，自动回退到 Web Audio WAV 录音。
          mediaRecorderRef.current = null;
        }
      }

      stage = 'wavFallback';
      startWavFallbackRecording(stream, prewarmedCtx);
    } catch (err) {
      prewarmedCtx?.close().catch(() => {});
      releaseMicrophone();
      const name = (err as { name?: string })?.name ?? '';
      let msg: string;
      if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
        msg = '麦克风权限被拒绝，请在浏览器及系统「设置 → Chrome → 麦克风」中允许访问。';
      } else if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
        msg = '未检测到可用麦克风设备，请检查设备音频输入后重试。';
      } else if (name === 'NotReadableError' || name === 'TrackStartError') {
        msg = '麦克风正被占用或音频会话冲突，请关闭其他占用麦克风的应用后重试。';
      } else if (name === 'SecurityError') {
        msg = '当前页面非安全上下文（HTTPS），无法调用麦克风。';
      } else if (name === 'InvalidStateError') {
        msg = `麦克风状态异常（InvalidStateError · ${stage}）。iPad Chrome 内核在切后台或全屏后偶发音频会话卡死，可关闭重开标签页或改用 Safari。`;
      } else {
        msg = `无法打开麦克风${name ? `（${name}）` : ''}，请检查设备与系统「设置 → Chrome → 麦克风」权限后重试。`;
      }
      reportCaptureError(msg);
    }
  };

  const flushPendingText = () => {
    const pending = pendingRef.current;
    if (!pending) return false;
    pendingRef.current = '';
    shownRef.current += pending;
    const copy = messagesRef.current.slice();
    if (copy.length && copy[copy.length - 1].role === 'assistant') {
      copy[copy.length - 1] = { role: 'assistant', text: shownRef.current };
      messagesRef.current = copy;
      return true;
    }
    return false;
  };

  // 服务端有时会把整段文本一次送达；用打字机效果逐字吐出，保持流式观感。
  const startTicker = () => {
    if (tickerRef.current !== null) return;
    tickerRef.current = window.setInterval(() => {
      const pending = pendingRef.current;
      if (!pending) {
        if (endedRef.current) {
          stopTicker();
          setBusy(false);
        }
        return;
      }
      const take =
        pending.length > 700 ? 16 : pending.length > 320 ? 10 : pending.length > 120 ? 6 : 3;
      const chunk = pending.slice(0, take);
      pendingRef.current = pending.slice(take);
      shownRef.current += chunk;
      setMessages((prev) => {
        const copy = prev.slice();
        if (!copy.length) return prev;
        copy[copy.length - 1] = { role: 'assistant', text: shownRef.current };
        return copy;
      });
    }, 24);
  };

  useEffect(() => {
    const prevSceneId = loadedSceneRef.current;
    if (prevSceneId && prevSceneId !== scenario.id) {
      flushPendingText();
      saveChat(prevSceneId, {
        messages: messagesRef.current,
        interactionId: interactionRef.current,
        lineId: lastLineRef.current,
        sceneHash: sceneHashRef.current,
        keyHash: keyHashRef.current,
      });
    }
    abortRef.current?.abort();
    abortRef.current = null;
    stopTicker();
    pendingRef.current = '';
    shownRef.current = '';
    loadedSceneRef.current = scenario.id;
    skipSaveRef.current = true;
    const loaded = loadChat(scenario.id);
    const sceneHash = sceneSignature(scenario);
    const keyHash = hashString(connectionFingerprint(connection));
    const stale = Boolean(
      loaded.interactionId &&
        ((loaded.sceneHash && loaded.sceneHash !== sceneHash) ||
          (loaded.keyHash && loaded.keyHash !== keyHash)),
    );
    stickRef.current = true;
    setMessages(loaded.messages);
    setInteractionId(stale ? undefined : loaded.interactionId);
    setLastLineId(loaded.lineId);
    messagesRef.current = loaded.messages;
    interactionRef.current = stale ? undefined : loaded.interactionId;
    lastLineRef.current = loaded.lineId;
    sceneHashRef.current = sceneHash;
    keyHashRef.current = keyHash;
    setError('');
    setDraft('');
    setBusy(false);
    setThinking(false);
    setThinkingStatus('');
    pronAbortRef.current?.abort();
    roleplayAbortRef.current?.abort();
    stopRoleplayAudio();
    setPronEval(null);
    setPronError('');
    setPronEvaluating(false);
    setRoleplayAiIdx(0);
    setRoleplayTurns([]);
    setRoleplayDraft('');
    setRoleplayBusy(false);
    setRoleplayError('');
    setRoleplaySuggestions([]);
  }, [scenario.id, stopRoleplayAudio]);

  useEffect(() => {
    pronAbortRef.current?.abort();
    setPronEval(null);
    setPronError('');
    setPronEvaluating(false);
  }, [line.id]);

  useEffect(() => {
    if (skipSaveRef.current) {
      skipSaveRef.current = false;
      return;
    }
    if (loadedSceneRef.current !== scenario.id) return;
    if (saveTimerRef.current !== null) window.clearTimeout(saveTimerRef.current);
    saveTimerRef.current = window.setTimeout(() => {
      saveChat(scenario.id, {
        messages: messagesRef.current,
        interactionId: interactionRef.current,
        lineId: lastLineRef.current,
        sceneHash: sceneHashRef.current,
        keyHash: keyHashRef.current,
      });
      saveTimerRef.current = null;
    }, 400);
    return () => {
      if (saveTimerRef.current !== null) {
        window.clearTimeout(saveTimerRef.current);
        saveTimerRef.current = null;
      }
    };
  }, [messages, interactionId, lastLineId, scenario.id]);

  messagesRef.current = messages;
  interactionRef.current = interactionId;
  lastLineRef.current = lastLineId;

  useEffect(() => {
    const flush = () => {
      flushPendingText();
      saveChat(scenario.id, {
        messages: messagesRef.current,
        interactionId: interactionRef.current,
        lineId: lastLineRef.current,
        sceneHash: sceneHashRef.current,
        keyHash: keyHashRef.current,
      });
    };
    window.addEventListener('pagehide', flush);
    return () => {
      window.removeEventListener('pagehide', flush);
      flush();
    };
  }, [scenario.id]);

  useEffect(() => {
    if (open && !wasOpenRef.current) {
      stickRef.current = true;
      onSessionStart?.();
    } else if (!open && wasOpenRef.current) {
      onSessionEnd?.();
    }
    wasOpenRef.current = open;
  }, [open, onSessionStart, onSessionEnd]);

  useEffect(() => {
    if (!open) return;
    if (hasConnection && !settingsOpen) {
      textareaRef.current?.focus();
    } else if (modeDraft === 'vertex-proxy') {
      passcodeInputRef.current?.focus();
    } else {
      keyInputRef.current?.focus();
    }
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        if (confirmDialogRef.current?.open) return;
        event.stopPropagation();
        onClose();
      }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open, hasConnection, settingsOpen, modeDraft, onClose]);

  useEffect(() => {
    const dialog = confirmDialogRef.current;
    if (!dialog || 'closedBy' in HTMLDialogElement.prototype) return;
    const outside = (event: PointerEvent) => {
      const rect = dialog.getBoundingClientRect();
      return (
        event.clientX < rect.left ||
        event.clientX > rect.right ||
        event.clientY < rect.top ||
        event.clientY > rect.bottom
      );
    };
    let pressedOutside = false;
    const onDown = (event: PointerEvent) => {
      pressedOutside = outside(event);
    };
    const onUp = (event: PointerEvent) => {
      if (pressedOutside && outside(event)) dialog.close();
    };
    dialog.addEventListener('pointerdown', onDown);
    dialog.addEventListener('pointerup', onUp);
    return () => {
      dialog.removeEventListener('pointerdown', onDown);
      dialog.removeEventListener('pointerup', onUp);
    };
  }, []);

  useEffect(() => {
    if (!open || !hasConnection || settingsOpen) return;
    const log = logRef.current;
    if (!log || !stickRef.current) return;
    log.scrollTop = log.scrollHeight;
    const raf = window.requestAnimationFrame(() => {
      if (stickRef.current) log.scrollTop = log.scrollHeight;
    });
    return () => window.cancelAnimationFrame(raf);
  }, [messages, thinking, error, open, hasConnection, settingsOpen]);

  useEffect(
    () => () => {
      abortRef.current?.abort();
      if (copiedTimer.current) window.clearTimeout(copiedTimer.current);
      if (tickerRef.current !== null) window.clearInterval(tickerRef.current);
    },
    [],
  );

  useEffect(() => {
    if (!thinking) {
      setThinkingElapsed(0);
      return;
    }
    setThinkingElapsed(0);
    const id = window.setInterval(() => {
      setThinkingElapsed((prev) => prev + 1);
    }, 1000);
    return () => window.clearInterval(id);
  }, [thinking]);

  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 116)}px`;
  }, [draft]);

  const send = useCallback(
    async (question?: string) => {
      const text = (question ?? draft).trim();
      if (!text || !hasConnection || busy) return;
      const contents = buildContents(scenario, line.id, lastLineRef.current, messages, text);
      sceneHashRef.current = sceneSignature(scenario);
      keyHashRef.current = hashString(connectionFingerprint(connection));

      setMessages((prev) => [
        ...prev,
        { role: 'user', text },
        { role: 'assistant', text: '' },
      ]);
      setDraft('');
      setError('');
      setBusy(true);
      setThinking(true);
      setThinkingStatus('');
      pendingRef.current = '';
      shownRef.current = '';
      endedRef.current = false;
      lastLineRef.current = line.id;
      setLastLineId(line.id);
      const controller = new AbortController();
      abortRef.current = controller;
      let received = false;

      let modelsForTurn = availableModels;
      const labelFor = (modelId: string) =>
        modelsForTurn.find((item) => item.id === modelId)?.label ??
        GEMINI_MODELS.find((item) => item.id === modelId)?.label ??
        modelId;

      try {
        if (model === AUTO_MODEL_ID && !loadCachedModels(connection).fromCache) {
          setThinkingStatus('正在获取可用模型…');
          try {
            const fetched = await fetchAvailableModels(connection, {
              signal: controller.signal,
              timeoutMs: 3000,
            });
            if (fetched.length) {
              modelsForTurn = fetched;
              setAvailableModels(fetched);
            }
          } catch {
            // 拉取失败或超时则继续使用当前候选列表。
          }
        }
        const candidates =
          model === AUTO_MODEL_ID ? pickAutoCandidates(modelsForTurn) : [model];
        const result = await streamChatWithFallback({
          connection,
          candidates,
          contents,
          signal: controller.signal,
          onAttempt: ({ model: attemptModel, fallbackReason }) => {
            setThinkingElapsed(0);
            const name = labelFor(attemptModel);
            const prefixByReason: Record<FallbackReason, string> = {
              timeout: '前序模型超 20 秒未回复',
              rate_limit: '前序模型限流（429）',
              unavailable: '前序模型不可用',
              server_error: '前序模型服务繁忙',
              error: '前序模型异常',
            };
            if (fallbackReason) {
              setThinkingStatus(`${prefixByReason[fallbackReason]}，已切换至 ${name}…`);
            } else {
              setThinkingStatus(`正在由 ${name} 解析…`);
            }
          },
          onThinking: ({ model: thinkingModel }) => {
            setThinkingStatus(`正在由 ${labelFor(thinkingModel)} 思考中…`);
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
    [availableModels, busy, connection, draft, hasConnection, line.id, messages, model, scenario],
  );

  useEffect(() => {
    if (!open || !pendingAsk || pendingAsk.id === lastConsumedAskIdRef.current) return;
    lastConsumedAskIdRef.current = pendingAsk.id;
    onConsumePendingAsk?.();
    setActiveTab('qa');
    if (hasConnection && !busy) {
      void send(pendingAsk.text);
    } else {
      setDraft(pendingAsk.text);
      if (!hasConnection) setSettingsOpen(true);
    }
  }, [open, pendingAsk, hasConnection, busy, send, onConsumePendingAsk]);

  useEffect(() => {
    if (!hasConnection) {
      setAvailableModels(GEMINI_MODELS);
      return;
    }
    const cached = loadCachedModels(connection);
    setAvailableModels(cached.models);
    if (!open || cached.fresh) return;
    const controller = new AbortController();
    fetchAvailableModels(connection, { signal: controller.signal })
      .then((list) => {
        if (!controller.signal.aborted && list.length) {
          setAvailableModels(list);
        }
      })
      .catch(() => {
        // 静默回退到缓存或默认列表。
      });
    return () => controller.abort();
  }, [connection, hasConnection, open]);

  const previewConnection: AiConnectionConfig = {
    mode: modeDraft,
    proxyUrl: proxyUrlDraft.trim() || connection.proxyUrl || DEFAULT_VERTEX_PROXY_URL,
    proxyPasscode: passcodeDraft.trim() || connection.proxyPasscode,
    apiKey: keyDraft.trim() || connection.apiKey,
  };
  const canRefreshModels = hasActiveConnection(previewConnection);

  const refreshModels = useCallback(async () => {
    if (!canRefreshModels || refreshingModels) return;
    clearModelCooldowns();
    setRefreshingModels(true);
    try {
      const list = await fetchAvailableModels(previewConnection, { force: true });
      if (list.length) setAvailableModels(list);
    } catch {
      // 忽略网络错误，保留当前列表。
    } finally {
      setRefreshingModels(false);
    }
  }, [canRefreshModels, previewConnection, refreshingModels]);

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

  const canSubmitSettings =
    modeDraft === 'vertex-proxy'
      ? Boolean(proxyUrlDraft.trim() && (passcodeDraft.trim() || connection.proxyPasscode))
      : Boolean(keyDraft.trim() || connection.apiKey);

  const submitSettings = (event: FormEvent) => {
    event.preventDefault();
    if (!canSubmitSettings) return;
    const next: AiConnectionConfig = {
      mode: modeDraft,
      proxyUrl: (proxyUrlDraft.trim() || DEFAULT_VERTEX_PROXY_URL).replace(/\/+$/, ''),
      proxyPasscode: passcodeDraft.trim() || connection.proxyPasscode,
      apiKey: keyDraft.trim() || connection.apiKey,
    };
    saveConnectionConfig(next);
    setConnection(next);
    setPasscodeDraft('');
    setKeyDraft('');
    setSettingsOpen(false);
    window.setTimeout(() => textareaRef.current?.focus(), 0);
  };

  const clear = () => {
    const updated = clearConnectionConfig(modeDraft);
    setConnection(updated);
    setPasscodeDraft('');
    setKeyDraft('');
    setMessages([]);
    setInteractionId(undefined);
    interactionRef.current = undefined;
    setError('');
    if (!hasActiveConnection(updated)) {
      setSettingsOpen(true);
    } else {
      setSettingsOpen(false);
    }
  };

  const clearChat = () => {
    abortRef.current?.abort();
    void deleteInteraction(interactionRef.current ?? '', connection);
    pendingRef.current = '';
    endedRef.current = true;
    stopTicker();
    setMessages([]);
    setInteractionId(undefined);
    setLastLineId(undefined);
    interactionRef.current = undefined;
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

  const switchTab = useCallback(
    (next: AiTabId) => {
      if (next === activeTab) return;
      if (recording) releaseMicrophone();
      stopRoleplayAudio();
      setActiveTab(next);
    },
    [activeTab, recording, releaseMicrophone, stopRoleplayAudio],
  );

  const onTabListKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    const order: AiTabId[] = ['qa', 'pronunciation', 'roleplay'];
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

  const resetRoleplay = () => {
    roleplayAbortRef.current?.abort();
    stopRoleplayAudio();
    setRoleplayTurns([]);
    setRoleplaySuggestions([]);
    setRoleplayDraft('');
    setRoleplayBusy(false);
    setRoleplayError('');
  };

  const starterSuggestions =
    roleplayTurns.length === 0 && roleplaySuggestions.length === 0
      ? scenario.lines.slice(0, 2).map((item) => ({
          ja: stripFurigana(item.ja),
          zh: item.zh,
        }))
      : roleplaySuggestions;

  const autoPrimaryId = pickAutoCandidates(availableModels)[0] ?? GEMINI_MODELS[0].id;
  const autoPrimaryLabel =
    availableModels.find((item) => item.id === autoPrimaryId)?.label ??
    GEMINI_MODELS.find((item) => item.id === autoPrimaryId)?.label ??
    autoPrimaryId;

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
            {hasConnection && connection.mode === 'vertex-proxy' ? (
              <span
                className="ai-provider-badge"
                title="已通过 Cloud Run 代理接入 Vertex AI（使用 GCP 赠金）"
              >
                Vertex
              </span>
            ) : null}
          </div>
          <div className="ai-pane-actions">
            <button
              type="button"
              className="ai-icon-btn"
              onClick={() => {
                if (!settingsOpen) {
                  setModeDraft(connection.mode);
                  setProxyUrlDraft(connection.proxyUrl || DEFAULT_VERTEX_PROXY_URL);
                }
                setSettingsOpen((value) => !value);
              }}
              aria-label="AI 接入与模型设置"
              title="AI 接入设置"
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

        {settingsOpen || !hasConnection || activeTab !== 'pronunciation' ? (
          <div className="ai-line" lang="ja">
            <span className="ai-line-speaker">{speakerLabel(scenario, line)}</span>
            <p>
              <Furigana text={line.ja} />
            </p>
          </div>
        ) : null}

        {settingsOpen || !hasConnection ? (
          <form className="ai-settings" onSubmit={submitSettings}>
            <div className="ai-field-head">
              <span className="ai-field-label">接入方式</span>
            </div>
            <div className="ai-mode-switch" role="group" aria-label="AI 接入方式">
              <button
                type="button"
                className={modeDraft === 'vertex-proxy' ? 'ai-mode-btn is-active' : 'ai-mode-btn'}
                aria-pressed={modeDraft === 'vertex-proxy'}
                onClick={() => setModeDraft('vertex-proxy')}
              >
                Vertex AI（GCP 赠金）
              </button>
              <button
                type="button"
                className={modeDraft === 'api-key' ? 'ai-mode-btn is-active' : 'ai-mode-btn'}
                aria-pressed={modeDraft === 'api-key'}
                onClick={() => setModeDraft('api-key')}
              >
                Gemini API Key
              </button>
            </div>

            {modeDraft === 'vertex-proxy' ? (
              <>
                <div className="ai-field-head">
                  <label htmlFor="ai-proxy-url">代理地址（Cloud Run）</label>
                </div>
                <input
                  id="ai-proxy-url"
                  type="url"
                  value={proxyUrlDraft}
                  onChange={(event) => setProxyUrlDraft(event.target.value)}
                  placeholder={DEFAULT_VERTEX_PROXY_URL}
                  autoComplete="off"
                  spellCheck={false}
                />

                <div className="ai-field-head">
                  <label htmlFor="ai-proxy-passcode">访问口令</label>
                </div>
                <div className="ai-key-row">
                  <input
                    ref={passcodeInputRef}
                    id="ai-proxy-passcode"
                    type={showPasscode ? 'text' : 'password'}
                    value={passcodeDraft}
                    onChange={(event) => setPasscodeDraft(event.target.value)}
                    placeholder={
                      connection.proxyPasscode
                        ? '已保存口令（输入新口令可替换）'
                        : '输入代理访问口令'
                    }
                    autoComplete="off"
                    spellCheck={false}
                  />
                  <button
                    type="button"
                    className="ai-key-toggle"
                    aria-label={showPasscode ? '隐藏访问口令' : '显示访问口令'}
                    onClick={() => setShowPasscode((value) => !value)}
                  >
                    {showPasscode ? '隐藏' : '显示'}
                  </button>
                </div>
              </>
            ) : (
              <>
                <div className="ai-field-head">
                  <label htmlFor="ai-key">Gemini API Key</label>
                  <a
                    className="ai-key-link"
                    href="https://aistudio.google.com/app/apikey"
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
                    placeholder={connection.apiKey ? '输入新 Key 以替换' : '粘贴 Gemini API Key'}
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
              </>
            )}

            <div className="ai-model-label-row">
              <label htmlFor="ai-model">模型</label>
              {canRefreshModels ? (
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
              <option value={AUTO_MODEL_ID}>
                ✨ 自动优先（首选：{autoPrimaryLabel}）
              </option>
              {availableModels.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.label}
                </option>
              ))}
              {model !== AUTO_MODEL_ID && !availableModels.some((item) => item.id === model) ? (
                <option value={model}>{model}</option>
              ) : null}
            </select>
            <div className="ai-settings-actions">
              <button type="submit" className="ai-primary" disabled={!canSubmitSettings}>
                保存
              </button>
              {hasConnection ? (
                <button type="button" className="ai-ghost" onClick={() => setSettingsOpen(false)}>
                  取消
                </button>
              ) : null}
              {(modeDraft === 'vertex-proxy' ? connection.proxyPasscode : connection.apiKey) ? (
                <button type="button" className="ai-ghost ai-danger" onClick={clear}>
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
                  className={transcribing ? 'ai-form is-transcribing' : 'ai-form'}
                  onSubmit={(event) => {
                    event.preventDefault();
                    void send();
                  }}
                >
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
                    rows={1}
                    placeholder={
                      recording && recordingTarget === 'qa'
                        ? '正在聆听（支持中日混说）… 再次点击结束'
                        : transcribing
                          ? '正在识别中日语语音…'
                          : '针对当前句或本场景提问…'
                    }
                    aria-label="输入问题"
                  />
                  <button
                    type="button"
                    className={
                      recording && recordingTarget === 'qa'
                        ? 'ai-mic is-recording'
                        : transcribing
                          ? 'ai-mic is-transcribing'
                          : 'ai-mic'
                    }
                    onClick={() => void toggleVoiceInput('qa')}
                    disabled={transcribing || busy || (recording && recordingTarget !== 'qa')}
                    aria-label={
                      recording && recordingTarget === 'qa'
                        ? '结束录音并识别'
                        : transcribing
                          ? '正在识别语音'
                          : '中日语语音输入'
                    }
                    title={
                      recording && recordingTarget === 'qa'
                        ? '点击结束录音'
                        : transcribing
                          ? '识别中…'
                          : '语音输入（支持中日混说）'
                    }
                  >
                    <MicIcon width={15} height={15} />
                  </button>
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
              aria-labelledby={`${tabBaseId}-tab-pronunciation`}
              hidden={activeTab !== 'pronunciation'}
              className="ai-tabpanel"
            >
              <div className="ai-coach-body">
                <div className="ai-coach-target">
                  <div className="ai-coach-kicker">跟读目标台词（点击下方按钮开始录音）</div>
                  <p className="ai-coach-ja" lang="ja">
                    <Furigana text={line.ja} />
                  </p>
                  <p className="ai-coach-zh">{line.zh}</p>
                </div>

                <div className="ai-coach-controls">
                  <button
                    type="button"
                    className={
                      recording && recordingTarget === 'pronunciation'
                        ? 'ai-record-btn is-recording'
                        : 'ai-record-btn'
                    }
                    onClick={() => void toggleVoiceInput('pronunciation')}
                    disabled={pronEvaluating || (recording && recordingTarget !== 'pronunciation')}
                  >
                    <MicIcon width={16} height={16} />
                    {recording && recordingTarget === 'pronunciation'
                      ? '录音中… 点击结束并评分'
                      : pronEvaluating
                        ? '正在声学评测与纠音…'
                        : pronEval
                          ? '再读一遍重新评分'
                          : '按住/点击跟读当前台词'}
                  </button>
                </div>

                {pronError ? (
                  <p className="ai-error" role="alert">
                    {pronError}
                  </p>
                ) : null}

                {pronEval ? (
                  <div className="ai-pron-result">
                    <div className="ai-pron-score-card">
                      <div className="ai-pron-total">
                        <span className="ai-pron-num">{pronEval.score}</span>
                        <span className="ai-pron-unit">分</span>
                      </div>
                      <div className="ai-pron-dims">
                        <div className="ai-pron-dim">
                          <span>假名准确度</span>
                          <div className="ai-pron-bar">
                            <div style={{ width: `${pronEval.accuracy}%` }} />
                          </div>
                          <strong>{pronEval.accuracy}</strong>
                        </div>
                        <div className="ai-pron-dim">
                          <span>语速流畅度</span>
                          <div className="ai-pron-bar">
                            <div style={{ width: `${pronEval.fluency}%` }} />
                          </div>
                          <strong>{pronEval.fluency}</strong>
                        </div>
                        <div className="ai-pron-dim">
                          <span>高低音调</span>
                          <div className="ai-pron-bar">
                            <div style={{ width: `${pronEval.intonation}%` }} />
                          </div>
                          <strong>{pronEval.intonation}</strong>
                        </div>
                      </div>
                    </div>

                    {pronEval.recognizedText ? (
                      <div className="ai-pron-heard">
                        <span>识别内容：</span>
                        <span lang="ja">{pronEval.recognizedText}</span>
                      </div>
                    ) : null}

                    <p className="ai-pron-feedback">{pronEval.overallFeedback}</p>

                    {pronEval.issues.length > 0 ? (
                      <ul className="ai-pron-issues">
                        {pronEval.issues.map((item, idx) => (
                          <li key={idx}>
                            <strong lang="ja">{item.segment}</strong>
                            <p>{item.issue}</p>
                            {item.tip ? <p className="ai-pron-tip">练习建议：{item.tip}</p> : null}
                          </li>
                        ))}
                      </ul>
                    ) : null}
                  </div>
                ) : (
                  <p className="ai-coach-hint">
                    Gemini 原生多模态将直接听取你的音频，识别促音、长音、拨音及东京式高低重音，给出 3 项细分打分与针对性纠音建议。
                  </p>
                )}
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
                      直接按麦克风用日语开口对话，或点下方推荐开场白，AI 会以【{aiSpeaker.label}】身份回复并用 Gemini TTS 真人发声。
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
                      {turn.speaker === 'ai' ? (
                        <div className="ai-rp-actions">
                          <button
                            type="button"
                            className="ai-copy"
                            onClick={() => void playRoleplayTts(idx, turn.ja)}
                            disabled={
                              roleplayTtsLoadingIdx === idx ||
                              connection.mode !== 'vertex-proxy' ||
                              !connection.proxyPasscode
                            }
                            title={
                              connection.mode === 'vertex-proxy'
                                ? '使用 Gemini TTS 朗读本句'
                                : '需启用 Vertex AI 代理以播放合成语音'
                            }
                          >
                            <VolumeIcon level={roleplayPlayingIdx === idx ? 'high' : 'low'} width={12} height={12} />
                            {roleplayTtsLoadingIdx === idx
                              ? '合成中…'
                              : roleplayPlayingIdx === idx
                                ? '播放中…'
                                : '朗读'}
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
                      disabled={roleplayBusy || recording}
                      onClick={() => void submitRoleplayTurn({ text: sug.ja })}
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
                    void submitRoleplayTurn({ text: roleplayDraft });
                  }}
                >
                  <textarea
                    value={roleplayDraft}
                    onChange={(event) => setRoleplayDraft(event.target.value)}
                    onKeyDown={(event) => {
                      if (event.key === 'Enter' && !event.shiftKey) {
                        if (event.nativeEvent.isComposing || event.keyCode === 229) return;
                        event.preventDefault();
                        void submitRoleplayTurn({ text: roleplayDraft });
                      }
                    }}
                    rows={1}
                    placeholder={
                      recording && recordingTarget === 'roleplay'
                        ? '正在聆听你的日语回复… 再次点击发送'
                        : `作为【${userSpeakerLabel}】用日语回复或点击上方推荐句…`
                    }
                    aria-label="输入角色扮演日语回复"
                  />
                  <button
                    type="button"
                    className={
                      recording && recordingTarget === 'roleplay' ? 'ai-mic is-recording' : 'ai-mic'
                    }
                    onClick={() => void toggleVoiceInput('roleplay')}
                    disabled={roleplayBusy || (recording && recordingTarget !== 'roleplay')}
                    aria-label={recording && recordingTarget === 'roleplay' ? '结束录音并发送' : '语音回复'}
                    title={recording && recordingTarget === 'roleplay' ? '点击结束并发送' : '按住/点击日语语音回复'}
                  >
                    <MicIcon width={15} height={15} />
                  </button>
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
