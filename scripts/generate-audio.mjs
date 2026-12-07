#!/usr/bin/env node
/**
 * 使用 Gemini Flash TTS 预生成每个场景每一句的 mp3，并维护 public/audio/manifest.json 哈希清单。
 *
 * 用法：
 *   npm run tts                               # 补齐缺失或台词/声线有变动的句子
 *   npm run tts:force                         # 全部重新生成（对话优先整场多角色合成，失败自动回退逐句）
 *   npm run tts:passages                      # 短文整篇重新生成并按停顿切段
 *   node scripts/generate-audio.mjs --only=konbini --force
 *   node scripts/generate-audio.mjs --line=konbini/l1 --force
 *   node scripts/generate-audio.mjs --per-line --force
 *
 * Key 只从本机环境读取（.env.local / .env / 环境变量），永远不会写进前端产物。
 */
import { spawn } from 'node:child_process';
import crypto from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { mkdir, readFile, rename, unlink, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { cloudTtsSynthesize, getVertexConfig, isVertexConfigured, vertexGenerateContent } from './lib/vertex.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const audioRoot = join(root, 'public', 'audio');
const manifestPath = join(audioRoot, 'manifest.json');

const force = process.argv.includes('--force');
const perLineMode = process.argv.includes('--per-line');
const ttsKanaMode = process.argv.includes('--tts-kana');
const passagesMode = process.argv.includes('--passages');

const onlyArg = process.argv.find((a) => a.startsWith('--only='));
const only = onlyArg ? onlyArg.slice('--only='.length) : null;
const onlySet = only ? new Set(only.split(',').map((s) => s.trim()).filter(Boolean)) : null;
const lineArg = process.argv.find((a) => a.startsWith('--line='));
const onlyLine = lineArg ? lineArg.slice('--line='.length) : null;
if (onlyLine && !/^[^/]+\/[^/]+$/.test(onlyLine)) {
  throw new Error('--line 格式应为 场景ID/句子ID，例如 --line=konbini/l1');
}

const skipArg = process.argv.find((a) => a.startsWith('--skip-list='));
const skipList = skipArg
  ? new Set(readFileSync(join(root, skipArg.slice('--skip-list='.length)), 'utf8').split(/\s+/).filter(Boolean))
  : null;
const limitArg = process.argv.find((a) => a.startsWith('--limit='));
const limit = limitArg ? Math.max(1, Number(limitArg.slice('--limit='.length)) || 1) : null;
const delayArg = process.argv.find((a) => a.startsWith('--delay='));
const delay = delayArg ? Math.max(0, Number(delayArg.slice('--delay='.length)) || 0) : 0;
const concurrencyArg = process.argv.find((a) => a.startsWith('--concurrency='));
const concurrency = concurrencyArg
  ? Math.max(1, Math.min(4, Number(concurrencyArg.slice('--concurrency='.length)) || 1))
  : 2;
const modelArg = process.argv.find((a) => a.startsWith('--model='));
const cliModel = modelArg ? modelArg.slice('--model='.length).trim() : null;

for (const file of ['.env.local', '.env']) {
  const envPath = join(root, file);
  if (existsSync(envPath)) {
    try {
      process.loadEnvFile(envPath);
    } catch {
      // 老版本 Node 或格式问题：忽略，继续用现有环境变量。
    }
  }
}

const geminiKeys = [...new Map(
  Object.entries(process.env)
    .filter(([name, value]) => /^GEMINI_API_KEY\d*$/.test(name) && value?.trim())
    .sort(([a], [b]) => a.localeCompare(b, undefined, { numeric: true }))
    .map(([name, value]) => [value.trim(), name]),
).entries()].map(([key, name]) => ({ name, key, disabled: false, cooldownUntil: 0 }));

const MODEL = cliModel || process.env.GEMINI_TTS_MODEL || 'gemini-3.8-flash-tts';
const useVertex = isVertexConfigured();
const vertexConfig = getVertexConfig();
const GCP_TTS_MODEL = cliModel || vertexConfig.ttsModel;
const useVertexGeminiTts = useVertex && (/^gemini-3\.8-/i.test(GCP_TTS_MODEL) || process.env.VERTEX_TTS_VIA_GEMINI === '1');
const ALLOWED_VOICES = new Set([
  'Zephyr', 'Puck', 'Charon', 'Kore', 'Fenrir',
  'Leda', 'Orus', 'Aoede', 'Callirrhoe', 'Autonoe',
  'Enceladus', 'Iapetus', 'Umbriel', 'Algieba', 'Despina',
  'Erinome', 'Algenib', 'Rasalgethi', 'Laomedeia', 'Achernar',
  'Alnilam', 'Schedar', 'Gacrux', 'Pulcherrima', 'Achird',
  'Zubenelgenubi', 'Vindemiatrix', 'Sadachbia', 'Sadaltager', 'Sulafat',
]);

// 数量词、日期、多音词及熟字训：直接展开为 {漢字|かんじ} 里的读音，避免 TTS 按常见音误读。
const FORCE_READING_SURFACES = new Set([
  '今日',
  '昨日',
  '明日',
  '今朝',
  '今夜',
  '今年',
  '去年',
  '来年',
  '一昨日',
  '明後日',
  '毎日',
  '毎週',
  '毎月',
  '毎年',
  '一日',
  '二日',
  '三日',
  '四日',
  '五日',
  '六日',
  '七日',
  '八日',
  '九日',
  '十日',
  '十一日',
  '十二日',
  '十三日',
  '十四日',
  '十五日',
  '十六日',
  '十七日',
  '十八日',
  '十九日',
  '二十日',
  '二十一日',
  '二十二日',
  '二十三日',
  '二十四日',
  '二十五日',
  '二十六日',
  '二十七日',
  '二十八日',
  '二十九日',
  '三十日',
  '三十一日',
  '一人',
  '二人',
  '三人',
  '四人',
  '二十歳',
  '日本',
  '私',
  '僕',
  '彼',
  '彼女',
  '大人',
  '人気',
  '上手',
  '下手',
  '田舎',
  '土産',
  '風邪',
  '時計',
  '部屋',
  '友達',
  '冗談',
  '真面目',
  '海老',
  '眼鏡',
  '角',
  '端',
  '頃',
  '方',
  '間',
  '中',
  '生ビール',
  '辛',
  '空',
  '開',
  '閉',
  '行',
  '行き',
  '行先',
  '通',
  '別',
  '重',
  '軽',
  '早',
  '速',
]);

// 首尾静音修剪 + 句尾自然余量 + 两遍线性 -16 LUFS 响度统一
const SILENCE_LEAD_AF =
  'highpass=f=80,silenceremove=start_periods=1:start_duration=0.04:start_threshold=-46dB:start_silence=0.03:detection=peak';
const LOUDNORM_TARGET = 'loudnorm=I=-16:TP=-1.5:LRA=11';

const COUNTER_OR_POLYPHONIC_RE =
  /^([0-9０-９一二三四五六七八九十百千万何幾]+[ヶか]?[階本枚円時分秒日月年人歳才番回個羽匹頭足通冊杯名台軒件週間度着]+|[階本枚円時分秒日月年人歳番回個羽匹頭足通])$/;

function countApproxMora(text) {
  const kana = text.replace(/\{([^{}|]+)\|([^{}|]+)\}/g, '$2');
  const cleaned = kana.replace(/[\s。、？！…「」『』（）・ー\-〜～,.\u3000]/g, '');
  return cleaned.replace(/[ゃゅょぁぃぅぇぉャュョァィゥェォ]/g, '').length;
}

function stripFurigana(text) {
  return text.replace(/\{([^{}|]+)\|([^{}|]+)\}/g, '$1').replace(/\s+/g, '');
}

/**
 * 保留 {漢字|かんじ} 的语境读音控制：
 * - --tts-kana 时全部展开为假名
 * - 默认情况下将易错多音词、日期与数量词展开为标注读音，其余保留自然汉字书写并去掉多余空格
 */
function toTtsScript(text) {
  const converted = text.replace(/\{([^{}|]+)\|([^{}|]+)\}/g, (_match, surface, reading) => {
    if (ttsKanaMode) return reading;
    if (
      FORCE_READING_SURFACES.has(surface) ||
      COUNTER_OR_POLYPHONIC_RE.test(surface) ||
      /[A-Za-zＡ-Ｚａ-ｚ]/.test(surface)
    ) {
      return reading;
    }
    return surface;
  });
  return converted.replace(/\s+/g, '');
}

function lineAudioHash(voice, ja) {
  return crypto.createHash('sha1').update(`${voice}|${stripFurigana(ja)}`).digest('hex').slice(0, 16);
}

function isValidMp3(filePath) {
  if (!existsSync(filePath)) return false;
  const buf = readFileSync(filePath);
  if (buf.length < 1024) return false;
  const hasId3 = buf[0] === 0x49 && buf[1] === 0x44 && buf[2] === 0x33;
  const hasSync = buf[0] === 0xff && (buf[1] & 0xe0) === 0xe0;
  return hasId3 || hasSync;
}

function voiceFor(scene, speaker) {
  if (!speaker) {
    throw new Error(`${scene.id}: 找不到说话人`);
  }
  if (!ALLOWED_VOICES.has(speaker.voice)) {
    throw new Error(`${scene.id}: speaker ${speaker.id} 缺少有效音色 voice（当前：${speaker.voice ?? '未设置'}）`);
  }
  return speaker.voice;
}

function baseSpeakerStyle(speaker) {
  if (speaker?.style) return speaker.style;
  return speaker?.self
    ? 'calm, steady, polite, natural everyday Japanese conversation'
    : 'friendly, clear, steady, natural everyday Japanese conversation';
}

function withNoSighing(style) {
  return /no sigh/i.test(style) ? style : `${style}, no sighing or gasping`;
}

function styleFor(speaker, line, { wholeScene = false } = {}) {
  const base = baseSpeakerStyle(speaker);
  if (wholeScene) {
    return withNoSighing(
      `${base}; keep voice timbre, pitch register, and natural conversational pace consistent throughout`,
    );
  }
  const combined = line?.style ? `${base}; ${line.style}` : base;
  return withNoSighing(combined);
}

let manifestSaveQueue = Promise.resolve();

async function loadManifest() {
  if (!existsSync(manifestPath)) return {};
  return JSON.parse(await readFile(manifestPath, 'utf8'));
}

async function saveManifest(manifest, scenarios) {
  manifestSaveQueue = manifestSaveQueue.then(async () => {
    const validKeys = new Set();
    for (const scene of scenarios) {
      for (const line of scene.lines) {
        validKeys.add(`${scene.id}/${line.id}`);
      }
    }
    const sorted = {};
    for (const key of Object.keys(manifest).sort()) {
      if (validKeys.has(key) && manifest[key]) {
        sorted[key] = manifest[key];
      }
    }
    if (Object.keys(sorted).length === 0) {
      if (existsSync(manifestPath)) await unlink(manifestPath).catch(() => {});
      return;
    }
    await mkdir(audioRoot, { recursive: true });
    await writeFile(manifestPath, `${JSON.stringify(sorted, null, 2)}\n`, 'utf8');
  });
  return manifestSaveQueue;
}

function run(cmd, args, input) {
  return new Promise((resolvePromise, reject) => {
    const child = spawn(cmd, args, { stdio: [input ? 'pipe' : 'ignore', 'pipe', 'pipe'] });
    let stdout = '';
    let stderr = '';
    child.stdout.on('data', (d) => (stdout += d));
    child.stderr.on('data', (d) => (stderr += d));
    child.on('error', reject);
    child.on('close', (code) => {
      if (code === 0) resolvePromise(stdout);
      else reject(new Error(`${cmd} exited ${code}: ${stderr.slice(-400)}`));
    });
    if (input) child.stdin.end(input);
  });
}

function runCapture(cmd, args, input) {
  return new Promise((resolvePromise, reject) => {
    const child = spawn(cmd, args, { stdio: [input ? 'pipe' : 'ignore', 'pipe', 'pipe'] });
    let stdout = '';
    let stderr = '';
    child.stdout.on('data', (d) => (stdout += d));
    child.stderr.on('data', (d) => (stderr += d));
    child.stdin?.on('error', () => {});
    child.on('error', reject);
    child.on('close', (code) => resolvePromise({ code, stdout, stderr }));
    if (input) child.stdin.end(input);
  });
}

function runCaptureBuffer(cmd, args, input) {
  return new Promise((resolvePromise, reject) => {
    const child = spawn(cmd, args, { stdio: [input ? 'pipe' : 'ignore', 'pipe', 'pipe'] });
    const chunks = [];
    let stderr = '';
    child.stdout.on('data', (d) => chunks.push(d));
    child.stderr.on('data', (d) => (stderr += d));
    child.stdin?.on('error', () => {});
    child.on('error', reject);
    child.on('close', (code) => resolvePromise({ code, stdout: Buffer.concat(chunks), stderr }));
    if (input) child.stdin.end(input);
  });
}

async function hasCommand(cmd) {
  try {
    await run('which', [cmd]);
    return true;
  } catch {
    return false;
  }
}

function pcmToWav(pcm, sampleRate) {
  const channels = 1;
  const bits = 16;
  const header = Buffer.alloc(44);
  header.write('RIFF', 0);
  header.writeUInt32LE(36 + pcm.length, 4);
  header.write('WAVE', 8);
  header.write('fmt ', 12);
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20);
  header.writeUInt16LE(channels, 22);
  header.writeUInt32LE(sampleRate, 24);
  header.writeUInt32LE((sampleRate * channels * bits) / 8, 28);
  header.writeUInt16LE((channels * bits) / 8, 32);
  header.writeUInt16LE(bits, 34);
  header.write('data', 36);
  header.writeUInt32LE(pcm.length, 40);
  return Buffer.concat([header, pcm]);
}

async function encodeMasteredMp3({ inputPath, inputBuffer, start, length, outFile, padDur = 0.10 }) {
  const uid = `${Date.now()}-${Math.random().toString(16).slice(2, 8)}`;
  const preTrimWav = `${outFile}.__pre-${uid}.wav`;
  let trimmedWav = null;
  try {
    // Pass 0: 解码/切片并修剪句首静音，保留至少 0.03s 起音缓冲
    const preArgs = ['-y', '-loglevel', 'error'];
    if (inputPath) {
      if (typeof start === 'number' && typeof length === 'number') {
        preArgs.push('-ss', start.toFixed(3), '-t', length.toFixed(3));
      }
      preArgs.push('-i', inputPath);
    } else {
      preArgs.push('-f', 'wav', '-i', 'pipe:0');
    }
    preArgs.push('-af', SILENCE_LEAD_AF, '-ac', '1', '-ar', '24000', '-f', 'wav', preTrimWav);
    await run('ffmpeg', preArgs, inputBuffer);

    // 检测句尾静音并安全裁至保留 0.08s 自然余韵
    const dur = await probeDuration(preTrimWav);
    const silRes = await runCapture('ffmpeg', [
      '-hide_banner',
      '-i', preTrimWav,
      '-af', 'silencedetect=n=-46dB:d=0.08',
      '-f', 'null',
      '-',
    ]);
    const silStarts = [...silRes.stderr.matchAll(/silence_start:\s*([\d.]+)/g)].map((m) => Number(m[1]));
    const silEnds = [...silRes.stderr.matchAll(/silence_end:\s*([\d.]+)/g)].map((m) => Number(m[1]));
    let trimEnd = null;
    if (silStarts.length > 0) {
      const lastStart = silStarts[silStarts.length - 1];
      const reachesEnd =
        silEnds.length < silStarts.length || silEnds[silEnds.length - 1] >= dur - 0.03;
      if (reachesEnd && dur - lastStart > 0.08) {
        const candidate = Math.min(dur, lastStart + 0.08);
        if (candidate > 0.15) trimEnd = candidate;
      }
    }

    let workWav = preTrimWav;
    let effectiveDur = dur;
    if (trimEnd !== null) {
      trimmedWav = `${outFile}.__trim-${uid}.wav`;
      await run('ffmpeg', ['-y', '-loglevel', 'error', '-i', preTrimWav, '-t', trimEnd.toFixed(3), '-c', 'copy', trimmedWav]);
      workWav = trimmedWav;
      effectiveDur = trimEnd;
    }

    // Pass 1: 测量响度参数（<3.5s 短句先循环凑足 >=4s 再测量，避免 EBU R128 门限漏算）
    const measArgs = effectiveDur < 3.5
      ? ['-hide_banner', '-stream_loop', String(Math.ceil(4.0 / effectiveDur)), '-i', workWav]
      : ['-hide_banner', '-i', workWav];
    measArgs.push('-af', `${LOUDNORM_TARGET}:print_format=json`, '-f', 'null', '-');
    const measRes = await runCapture('ffmpeg', measArgs);
    const jsonMatch = measRes.stderr.match(/\{[\s\S]*"input_i"[\s\S]*\}/);
    let pass2Af = `${LOUDNORM_TARGET},apad=pad_dur=${padDur}`;
    let shortGainDb = null;
    if (jsonMatch) {
      try {
        const m = JSON.parse(jsonMatch[0]);
        const ii = Number(m.input_i);
        const itp = Number(m.input_tp);
        const ilra = Number(m.input_lra);
        const ith = Number(m.input_thresh);
        const off = Number(m.target_offset);
        if (effectiveDur < 3.5 && Number.isFinite(ii) && ii > -60) {
          shortGainDb = Math.max(-12, Math.min(14, -16.0 - ii));
          pass2Af = `volume=${shortGainDb.toFixed(2)}dB,alimiter=limit=0.841:attack=5:release=50:level=disabled,apad=pad_dur=${padDur}`;
        } else if (effectiveDur >= 3.5 && [ii, itp, ilra, ith, off].every(Number.isFinite) && ii > -60) {
          pass2Af = `${LOUDNORM_TARGET}:measured_I=${ii}:measured_TP=${itp}:measured_LRA=${ilra}:measured_thresh=${ith}:offset=${off}:linear=true,apad=pad_dur=${padDur}`;
        }
      } catch {
        // 忽略测量解析失败，回退默认 loudnorm
      }
    }

    // Pass 2: 线性响度统一 + 统一句尾静音填充 + MP3 编码
    await run('ffmpeg', [
      '-y', '-loglevel', 'error',
      '-i', workWav,
      '-af', pass2Af,
      '-ac', '1',
      '-ar', '24000',
      '-codec:a', 'libmp3lame',
      '-q:a', '4',
      outFile,
    ]);

    // 短句（<3.5s）编码后补测实际 LUFS，偏差 > 0.7 LU 时微调一次
    if (effectiveDur < 3.5 && shortGainDb !== null) {
      const checkRes = await runCapture('ffmpeg', [
        '-hide_banner',
        '-i', outFile,
        '-af', 'ebur128=framelog=quiet',
        '-f', 'null',
        '-',
      ]);
      const iMatch = checkRes.stderr.match(/Integrated loudness:\s*\n\s*I:\s*([-\d.]+)\s*LUFS/);
      const outI = iMatch ? Number(iMatch[1]) : NaN;
      if (Number.isFinite(outI) && outI > -60 && Math.abs(-16.0 - outI) > 0.7) {
        const adjustedGainDb = Math.max(-12, Math.min(16, shortGainDb + (-16.0 - outI)));
        await run('ffmpeg', [
          '-y', '-loglevel', 'error',
          '-i', workWav,
          '-af', `volume=${adjustedGainDb.toFixed(2)}dB,alimiter=limit=0.841:attack=5:release=50:level=disabled,apad=pad_dur=${padDur}`,
          '-ac', '1',
          '-ar', '24000',
          '-codec:a', 'libmp3lame',
          '-q:a', '4',
          outFile,
        ]);
      }
    }
  } finally {
    await unlink(preTrimWav).catch(() => {});
    if (trimmedWav) await unlink(trimmedWav).catch(() => {});
  }
}

async function decodeAndSaveAudioPart(payload, outFile, rawWav) {
  const part = payload?.candidates?.[0]?.content?.parts?.find((p) => p.inlineData);
  if (!part) throw new Error('Gemini TTS 返回里没有音频数据');

  const mime = part.inlineData.mimeType || 'audio/L16;rate=24000';
  const pcm = Buffer.from(part.inlineData.data, 'base64');
  if (!/L16|pcm/i.test(mime)) {
    const raw = join(audioRoot, `.__tmp-${Date.now()}-${Math.random().toString(16).slice(2, 8)}`);
    await writeFile(raw, pcm);
    try {
      if (rawWav) {
        await run('ffmpeg', ['-y', '-loglevel', 'error', '-i', raw, '-ac', '1', '-ar', '24000', '-f', 'wav', outFile]);
      } else {
        await encodeMasteredMp3({ inputPath: raw, outFile });
      }
    } finally {
      await unlink(raw).catch(() => {});
    }
    return;
  }

  const rate = Number(/rate=(\d+)/.exec(mime)?.[1] ?? 24000);
  const wav = pcmToWav(pcm, rate);
  if (rawWav) {
    await writeFile(outFile, wav);
    return;
  }
  await encodeMasteredMp3({ inputBuffer: wav, outFile });
}

async function synthGeminiRequest(input, speechConfig, outFile, keyState, { rawWav = false } = {}) {
  const parts = Array.isArray(input) ? input : [{ text: input }];
  const body = {
    contents: [{ role: 'user', parts }],
    generationConfig: {
      responseModalities: ['AUDIO'],
      speechConfig,
    },
  };

  const response = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/${MODEL}:generateContent`,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-goog-api-key': keyState.key,
      },
      body: JSON.stringify(body),
    },
  );

  if (!response.ok) {
    const detail = (await response.text()).slice(0, 500);
    throw new Error(`Gemini TTS ${response.status}: ${detail}`);
  }

  await decodeAndSaveAudioPart(await response.json(), outFile, rawWav);
}

async function synthVertexGeminiRequest(input, speechConfig, outFile, modelName, { rawWav = false } = {}) {
  const parts = Array.isArray(input) ? input : [{ text: input }];
  const body = {
    contents: [{ role: 'user', parts }],
    generationConfig: {
      responseModalities: ['AUDIO'],
      speechConfig,
    },
  };

  const response = await vertexGenerateContent({
    model: modelName,
    body,
    signal: AbortSignal.timeout(120_000),
  });

  if (!response.ok) {
    const detail = (await response.text()).slice(0, 500);
    throw new Error(`Vertex Gemini TTS ${response.status}: ${detail}`);
  }

  await decodeAndSaveAudioPart(await response.json(), outFile, rawWav);
}

async function synthVertexGeminiWithRetry(input, speechConfig, outFile, modelName, options = {}) {
  let lastError;
  for (let attempt = 0; attempt < 3; attempt += 1) {
    try {
      await synthVertexGeminiRequest(input, speechConfig, outFile, modelName, options);
      return;
    } catch (error) {
      lastError = error;
      const message = String(error?.message ?? '');
      if (attempt < 2 && /429|rate|quota|overload|500|502|503|504|timeout|fetch|ECONN/i.test(message)) {
        await new Promise((r) => setTimeout(r, 1500 * (attempt + 1)));
        continue;
      }
      throw error;
    }
  }
  throw lastError;
}

async function synthCloudTtsRequest(input, speechConfig, outFile, { rawWav = false } = {}) {
  const parts = Array.isArray(input) ? input : [{ text: String(input) }];
  const audioConfig = { audioEncoding: 'LINEAR16', sampleRateHertz: 24000 };
  let ttsInput;
  let voice;

  if (speechConfig?.multiSpeakerVoiceConfig?.speakerVoiceConfigs?.length) {
    const turns = parts.map((part) => ({
      speaker: part.speech_metadata?.speaker || 'Speaker1',
      text: String(part.text || '').replace(/\s*<short pause>\s*/gi, ' ').trim(),
    }));
    const uniqueStyles = [...new Set(parts.map((p) => p.speech_metadata?.style).filter(Boolean))];
    const prompt = uniqueStyles.length ? uniqueStyles.slice(0, 3).join('; ').slice(0, 240) : '';
    ttsInput = {
      ...(prompt ? { prompt } : {}),
      multiSpeakerMarkup: { turns },
    };
    voice = {
      languageCode: 'ja-JP',
      modelName: GCP_TTS_MODEL,
      multiSpeakerVoiceConfig: {
        speakerVoiceConfigs: speechConfig.multiSpeakerVoiceConfig.speakerVoiceConfigs.map((cfg) => ({
          speakerAlias: cfg.speaker,
          speakerId: cfg.voiceConfig?.prebuiltVoiceConfig?.voiceName || 'Kore',
        })),
      },
    };
  } else {
    const text = parts
      .map((part) => String(part.text || '').replace(/\s*<short pause>\s*/gi, ' ').trim())
      .filter(Boolean)
      .join('\n\n');
    const prompt = parts.find((p) => p.speech_metadata?.style)?.speech_metadata?.style || '';
    const voiceName = speechConfig?.voiceConfig?.prebuiltVoiceConfig?.voiceName || 'Kore';
    ttsInput = {
      ...(prompt ? { prompt } : {}),
      text,
    };
    voice = {
      languageCode: 'ja-JP',
      name: voiceName,
      modelName: GCP_TTS_MODEL,
    };
  }

  const wavBuffer = await cloudTtsSynthesize({
    input: ttsInput,
    voice,
    audioConfig,
    signal: AbortSignal.timeout(120_000),
  });

  if (rawWav) {
    await writeFile(outFile, wavBuffer);
    return;
  }
  await encodeMasteredMp3({ inputBuffer: wavBuffer, outFile });
}

async function synthCloudTtsWithRetry(input, speechConfig, outFile, options = {}) {
  let lastError;
  for (let attempt = 0; attempt < 3; attempt += 1) {
    try {
      await synthCloudTtsRequest(input, speechConfig, outFile, options);
      return;
    } catch (error) {
      lastError = error;
      const message = String(error?.message ?? '');
      if (attempt < 2 && /429|rate|quota|overload|500|502|503|504|timeout|fetch|ECONN/i.test(message)) {
        await new Promise((r) => setTimeout(r, 1500 * (attempt + 1)));
        continue;
      }
      throw error;
    }
  }
  throw lastError;
}

let keyCursor = 0;

async function synthGeminiWithKeys(text, speechConfig, outFile, options = {}) {
  if (useVertexGeminiTts) {
    return synthVertexGeminiWithRetry(text, speechConfig, outFile, GCP_TTS_MODEL, options);
  }
  if (useVertex) {
    return synthCloudTtsWithRetry(text, speechConfig, outFile, options);
  }
  if (!geminiKeys.length) {
    throw new Error('缺少 GEMINI_API_KEY。请在 .env.local 中配置后重试。');
  }
  let lastError;
  for (let attempt = 0; attempt < geminiKeys.length * 2; attempt += 1) {
    const now = Date.now();
    const available = geminiKeys.filter((k) => !k.disabled && k.cooldownUntil <= now);
    if (!available.length) {
      const wait = Math.max(1000, Math.min(...geminiKeys.map((k) => k.cooldownUntil - now).filter((n) => n > 0)));
      await new Promise((resolvePromise) => setTimeout(resolvePromise, Number.isFinite(wait) ? wait : 1500));
      continue;
    }
    const keyState = available[keyCursor % available.length];
    keyCursor += 1;
    try {
      await synthGeminiRequest(text, speechConfig, outFile, keyState, options);
      return;
    } catch (error) {
      lastError = error;
      const message = String(error?.message ?? '');
      if (/per.day|per_day|daily/i.test(message)) {
        keyState.disabled = true;
        continue;
      }
      if (/429|rate|quota|overload|500|502|503|504/i.test(message)) {
        keyState.cooldownUntil = Date.now() + 2500;
        continue;
      }
      throw error;
    }
  }
  throw lastError ?? new Error('所有 Gemini key 都不可用');
}

function singleVoiceConfig(voiceName) {
  return { voiceConfig: { prebuiltVoiceConfig: { voiceName } } };
}

function multiVoiceConfig(speakerConfigs) {
  return {
    multiSpeakerVoiceConfig: {
      speakerVoiceConfigs: speakerConfigs.map(({ tag, voice }) => ({
        speaker: tag,
        voiceConfig: { prebuiltVoiceConfig: { voiceName: voice } },
      })),
    },
  };
}

function parseSilences(stderr, duration) {
  const starts = [...stderr.matchAll(/silence_start:\s*([\d.]+)/g)].map((m) => Number(m[1]));
  const ends = [...stderr.matchAll(/silence_end:\s*([\d.]+)/g)].map((m) => Number(m[1]));
  const result = [];
  for (let i = 0; i < starts.length; i += 1) {
    const start = starts[i];
    const end = ends[i] ?? duration;
    const dur = end - start;
    if (dur >= 0.10 && start > 0.30 && end < duration - 0.30) {
      result.push({ start, end, dur, mid: (start + end) / 2 });
    }
  }
  return result;
}

function pickBoundaryIndicesMora(silences, duration, lineTexts) {
  const count = lineTexts.length;
  const m = count - 1;
  if (m < 1 || silences.length < m) return null;
  const moras = lineTexts.map((text) => Math.max(1, countApproxMora(text)));
  const totalMora = moras.reduce((sum, n) => sum + n, 0);
  if (!totalMora) return null;

  const expectedList = [];
  let cumulative = 0;
  for (let k = 0; k < m; k += 1) {
    cumulative += moras[k];
    expectedList.push(duration * (cumulative / totalMora));
  }

  // DP 选择 m 个单调递增的静音切分点：优先选跨轮次的 [long pause] 长静音，同时兼顾音拍占比位置
  const n = silences.length;
  const dp = Array.from({ length: m }, () => Array(n).fill(Infinity));
  const parent = Array.from({ length: m }, () => Array(n).fill(-1));

  const score = (silence, expected) => {
    const dist = Math.abs(silence.mid - expected) / duration;
    if (dist > 0.28) return Infinity;
    const longBonus = silence.dur >= 0.55 ? 1.5 : 0;
    return dist - 2.0 * Math.min(silence.dur, 2.0) - longBonus;
  };

  for (let j = 0; j < n; j += 1) {
    dp[0][j] = score(silences[j], expectedList[0]);
  }

  for (let k = 1; k < m; k += 1) {
    for (let j = k; j < n; j += 1) {
      const sCost = score(silences[j], expectedList[k]);
      if (!Number.isFinite(sCost)) continue;
      for (let prev = k - 1; prev < j; prev += 1) {
        if (!Number.isFinite(dp[k - 1][prev])) continue;
        if (silences[j].mid - silences[prev].mid < 0.40) continue;
        const total = dp[k - 1][prev] + sCost;
        if (total < dp[k][j]) {
          dp[k][j] = total;
          parent[k][j] = prev;
        }
      }
    }
  }

  let bestLast = -1;
  let bestTotal = Infinity;
  for (let j = m - 1; j < n; j += 1) {
    if (dp[m - 1][j] < bestTotal) {
      bestTotal = dp[m - 1][j];
      bestLast = j;
    }
  }
  if (bestLast < 0 || !Number.isFinite(bestTotal)) return null;

  const idxs = Array(m);
  let cur = bestLast;
  for (let k = m - 1; k >= 0; k -= 1) {
    idxs[k] = cur;
    cur = parent[k][cur];
  }
  return idxs;
}

const SILENCE_CANDIDATES = [
  'silencedetect=noise=-36dB:d=0.14',
  'silencedetect=noise=-32dB:d=0.12',
  'silencedetect=noise=-28dB:d=0.10',
];

function silenceCutPoint(silence) {
  return Math.max(silence.start + 0.04, silence.mid - 0.015);
}

async function verifySplitClipsWithGemini(fullFile, sceneId, targetLines, duration, silences, idxs) {
  if (!useVertex && !geminiKeys.length) {
    return { ok: true, spoken_tags: 'none', boundaries: [] };
  }
  const pts = [0, ...idxs.map((idx) => silenceCutPoint(silences[idx])), duration];
  const clipParts = [];
  for (let i = 0; i < targetLines.length; i += 1) {
    const start = pts[i];
    const len = pts[i + 1] - start;
    const mp3 = await runCaptureBuffer('ffmpeg', [
      '-hide_banner',
      '-ss', start.toFixed(3),
      '-t', len.toFixed(3),
      '-i', fullFile,
      '-ac', '1',
      '-ar', '24000',
      '-b:a', '32k',
      '-f', 'mp3',
      'pipe:1',
    ]);
    if (mp3.code !== 0 || !mp3.stdout.length) {
      return null;
    }
    clipParts.push({ text: `Clip ${i + 1} (expected: "${stripFurigana(targetLines[i].ja)}"):\n` });
    clipParts.push({ inlineData: { mimeType: 'audio/mpeg', data: mp3.stdout.toString('base64') } });
  }
  clipParts.push({
    text: [
      `Inspect EVERY Clip 1..${targetLines.length}. Check each boundary b between Clip b and Clip b+1 (b = 1..${targetLines.length - 1}):`,
      `- "ok": Clip b ends cleanly with expected line b AND Clip b+1 starts cleanly with expected line b+1.`,
      `- "earlier": Clip b includes opening words from line b+1 at its end (or Clip b+1 is missing its opening words) -> boundary b must move EARLIER.`,
      `- "later": Clip b is cut off early (or Clip b+1 starts with trailing words from line b) -> boundary b must move LATER.`,
      `Also check if any English tag like "long pause" was spoken aloud.`,
      `Return JSON: {"ok": true/false, "spoken_tags": "none or text", "boundaries": [{"b": 1, "status": "ok"|"earlier"|"later", "note": "short reason"}]}`,
    ].join('\n'),
  });

  const requestBody = {
    contents: [{ role: 'user', parts: clipParts }],
    generationConfig: {
      temperature: 0,
      responseMimeType: 'application/json',
    },
  };

  const tryParse = async (response) => {
    if (!response.ok) return null;
    const payload = await response.json();
    const rawText = payload?.candidates?.[0]?.content?.parts?.[0]?.text;
    if (!rawText) return null;
    const parsed = JSON.parse(rawText);
    if (typeof parsed?.ok !== 'boolean' || !Array.isArray(parsed?.boundaries)) return null;
    return parsed;
  };

  if (useVertex) {
    for (let attempt = 0; attempt < 2; attempt += 1) {
      try {
        const response = await vertexGenerateContent({
          model: 'gemini-3.8-flash',
          body: requestBody,
          signal: AbortSignal.timeout(60_000),
        });
        if (!response.ok) {
          const detail = (await response.text().catch(() => '')).slice(0, 200);
          console.warn(`  ⚠ ${sceneId}: 切片质检返回 HTTP ${response.status}: ${detail}`);
          continue;
        }
        const parsed = await tryParse(response);
        if (parsed) return parsed;
        console.warn(`  ⚠ ${sceneId}: 切片质检返回格式异常，重试`);
      } catch (err) {
        console.warn(`  ⚠ ${sceneId}: 切片质检请求异常（${err?.message || err}）`);
      }
    }
    return null;
  }

  for (const keyState of geminiKeys) {
    if (keyState.disabled) continue;
    try {
      const response = await fetch(
        'https://generativelanguage.googleapis.com/v1beta/models/gemini-3.8-flash:generateContent',
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-goog-api-key': keyState.key,
          },
          body: JSON.stringify(requestBody),
        },
      );
      const parsed = await tryParse(response);
      if (parsed) return parsed;
    } catch {
      // try next key
    }
  }
  return null;
}

async function splitAudioByLines(fullFile, scene, workDir, duration, options = {}) {
  const targetLines = options.lines ?? scene.lines;
  const isPassage = options.isPassage ?? (scene.kind === 'passage');

  let bestSilenceCount = 0;
  let chosenSilences = null;
  let idxs = null;

  for (const filter of SILENCE_CANDIDATES) {
    const result = await runCapture('ffmpeg', [
      '-hide_banner',
      '-i', fullFile,
      '-af', filter,
      '-f', 'null',
      '-',
    ]);
    const silences = parseSilences(result.stderr, duration);
    if (silences.length > bestSilenceCount) bestSilenceCount = silences.length;
    const foundIdxs = pickBoundaryIndicesMora(silences, duration, targetLines.map((line) => line.ja));
    if (foundIdxs) {
      chosenSilences = silences;
      idxs = foundIdxs;
      break;
    }
  }

  if (!chosenSilences || !idxs) {
    return {
      ok: false,
      silences: bestSilenceCount,
      reason: `停顿切分不足（${bestSilenceCount} 处）`,
    };
  }

  // 基于实际切出的片段音频做最多 6 轮 AI 边界纠偏，杜绝串句/漏字
  let verified = false;
  let failReason = '';
  const visited = new Set();
  for (let round = 0; round < 6; round += 1) {
    visited.add(idxs.join(','));
    const ver = await verifySplitClipsWithGemini(fullFile, scene.id, targetLines, duration, chosenSilences, idxs);
    if (!ver) {
      return {
        ok: false,
        silences: bestSilenceCount,
        reason: 'AI 切片质检请求失败',
      };
    }
    const tags = String(ver.spoken_tags ?? 'none').trim();
    if (tags && !/^none$/i.test(tags)) {
      return {
        ok: false,
        silences: bestSilenceCount,
        reason: `TTS 误读停顿标记 (${tags})`,
      };
    }
    const allOk = ver.ok && (ver.boundaries ?? []).every((b) => b.status === 'ok');
    if (allOk) {
      verified = true;
      break;
    }
    const badNotes = (ver.boundaries ?? [])
      .filter((b) => b.status !== 'ok')
      .map((b) => `b${b.b}:${b.status}${b.note ? `(${b.note})` : ''}`)
      .join('; ');
    failReason = badNotes || '边界质检未通过';

    let changed = false;
    const nextIdxs = [...idxs];
    for (const b of ver.boundaries ?? []) {
      const k = Number(b.b) - 1;
      if (!Number.isInteger(k) || k < 0 || k >= nextIdxs.length) continue;
      if (b.status === 'earlier') {
        const minAllowed = k > 0 ? nextIdxs[k - 1] + 1 : 0;
        if (nextIdxs[k] > minAllowed) {
          nextIdxs[k] -= 1;
          changed = true;
        }
      } else if (b.status === 'later') {
        const maxAllowed = k < nextIdxs.length - 1 ? nextIdxs[k + 1] - 1 : chosenSilences.length - 1;
        if (nextIdxs[k] < maxAllowed) {
          nextIdxs[k] += 1;
          changed = true;
        }
      }
    }
    const validOrder = nextIdxs.every((v, i) => i === 0 || v > nextIdxs[i - 1]);
    if (!changed || !validOrder || visited.has(nextIdxs.join(','))) {
      break;
    }
    idxs = nextIdxs;
  }

  if (!verified) {
    return {
      ok: false,
      silences: bestSilenceCount,
      reason: `边界纠偏未收敛（${failReason}）`,
    };
  }

  const points = [0, ...idxs.map((idx) => silenceCutPoint(chosenSilences[idx])), duration];
  const tempFiles = [];
  let committed = false;
  try {
    for (let i = 0; i < targetLines.length; i += 1) {
      const start = points[i];
      const length = points[i + 1] - start;
      if (length < 0.35) {
        return {
          ok: false,
          silences: bestSilenceCount,
          reason: `第 ${i + 1} 句原始片段过短 (${length.toFixed(2)}s)`,
        };
      }
      const temp = join(workDir, `.${targetLines[i].id}.${Math.random().toString(16).slice(2, 8)}.new.mp3`);
      tempFiles.push(temp);
      const padDur = isPassage ? (i < targetLines.length - 1 ? 0.32 : 0.12) : 0.10;
      await encodeMasteredMp3({ inputPath: fullFile, start, length, outFile: temp, padDur });
      if (!isValidMp3(temp)) {
        return {
          ok: false,
          silences: bestSilenceCount,
          reason: `第 ${i + 1} 句编码无效`,
        };
      }
      const segDuration = await probeDuration(temp);
      const moraLen = countApproxMora(targetLines[i].ja);
      const minDur = Math.max(0.45, moraLen / 11.0);
      const maxDur = Math.max(3.2, moraLen / 3.2 + 0.8);
      if (segDuration < minDur || segDuration > maxDur) {
        return {
          ok: false,
          silences: bestSilenceCount,
          reason: `第 ${i + 1} 句时长异常 (${segDuration.toFixed(2)}s / ${moraLen}拍)`,
        };
      }
    }
    for (let i = 0; i < targetLines.length; i += 1) {
      await rename(tempFiles[i], join(workDir, `${targetLines[i].id}.mp3`));
    }
    committed = true;
    return { ok: true, silences: bestSilenceCount };
  } finally {
    if (!committed) {
      for (const file of tempFiles) await unlink(file).catch(() => {});
    }
  }
}

async function probeDuration(file) {
  const probe = await run('ffprobe', [
    '-v', 'error',
    '-show_entries', 'format=duration',
    '-of', 'default=noprint_wrappers=1:nokey=1',
    file,
  ]);
  const duration = Number(probe.trim());
  if (!Number.isFinite(duration) || duration <= 0) {
    throw new Error(`无法读取音频时长：${file}`);
  }
  return duration;
}

function isLineFresh(scene, line, manifest) {
  const speaker = scene.speakers.find((s) => s.id === line.speaker);
  const voice = voiceFor(scene, speaker);
  const outFile = join(audioRoot, scene.id, `${line.id}.mp3`);
  const key = `${scene.id}/${line.id}`;
  return isValidMp3(outFile) && manifest[key] === lineAudioHash(voice, line.ja);
}

function recordSceneHashes(scene, manifest, targetLines = scene.lines) {
  for (const line of targetLines) {
    const speaker = scene.speakers.find((s) => s.id === line.speaker);
    const voice = voiceFor(scene, speaker);
    manifest[`${scene.id}/${line.id}`] = lineAudioHash(voice, line.ja);
  }
}

async function generatePassages(scenarios, manifest) {
  const targets = scenarios.filter(
    (scene) => scene.kind === 'passage' && !scene.seamless && (!onlySet || onlySet.has(scene.id)),
  );
  if (!targets.length) {
    console.log('没有匹配的短文场景。');
    return;
  }
  const pending = targets.filter(
    (scene) => force || !scene.lines.every((line) => isLineFresh(scene, line, manifest)),
  );
  if (!pending.length) {
    console.log('短文音频与哈希均已是最新，跳过。需要重生成请加 --force。');
    return;
  }
  if (!useVertex && !geminiKeys.length) {
    throw new Error('缺少 VERTEX_PROXY_URL/VERTEX_PROXY_PASSCODE（或 GEMINI_API_KEY）。请在 .env.local 中配置后再生成音频。');
  }

  let done = 0;
  const failures = [];
  const queue = [...pending];
  const joiners = [' [long pause]\n\n', ' [long pause]\n\n'];

  async function worker() {
    while (queue.length) {
      const scene = queue.shift();
      if (!scene) return;
      const dir = join(audioRoot, scene.id);
      await mkdir(dir, { recursive: true });
      const speaker = scene.speakers[0];
      const voice = voiceFor(scene, speaker);
      let ok = false;
      let lastReason = '';

      for (let attempt = 0; attempt < joiners.length; attempt += 1) {
        const fullText = scene.lines.map((line) => toTtsScript(line.ja)).join(joiners[attempt]);
        const parts = [{ text: fullText, speech_metadata: { style: styleFor(speaker, null, { wholeScene: true }) } }];
        const fullFile = join(dir, `.__full-${attempt}-${Math.random().toString(16).slice(2, 8)}.wav`);
        console.log(`生成短文 ${scene.id}（${scene.lines.length} 段，一次请求${attempt > 0 ? '，重试' : ''}）…`);
        try {
          await synthGeminiWithKeys(parts, singleVoiceConfig(voice), fullFile, { rawWav: true });
          const duration = await probeDuration(fullFile);
          const split = await splitAudioByLines(fullFile, scene, dir, duration, {
            lines: scene.lines,
            speakerCount: 1,
            isPassage: true,
          });
          if (split.ok) {
            recordSceneHashes(scene, manifest);
            await saveManifest(manifest, scenarios);
            done += 1;
            console.log(`  ✓ ${scene.id} 已切成 ${scene.lines.length} 段`);
            ok = true;
            break;
          }
          lastReason = split.reason ?? `没找到足够的段间停顿（检测到 ${split.silences} 个）`;
          console.warn(`  ⚠ ${scene.id}: ${lastReason}`);
        } catch (err) {
          lastReason = err?.message || String(err);
          console.warn(`  ⚠ ${scene.id}: ${lastReason}`);
        } finally {
          await unlink(fullFile).catch(() => {});
        }
      }

      if (!ok) {
        failures.push({ scene: scene.id, reason: lastReason });
      }
      if (delay) await new Promise((resolvePromise) => setTimeout(resolvePromise, delay));
    }
  }

  await Promise.all(Array.from({ length: Math.min(concurrency, pending.length) }, worker));
  console.log(`短文整篇生成完成：${done}/${pending.length}`);
  if (failures.length) {
    for (const f of failures) {
      console.error(`- ${f.scene}: ${f.reason}`);
    }
    throw new Error(`有 ${failures.length} 篇短文整篇生成失败`);
  }
}

async function synthLinesGroup(scene, targetLines, manifest, scenarios, { pauseCandidates = ['[long pause]', '[long pause]'] } = {}) {
  const dir = join(audioRoot, scene.id);
  await mkdir(dir, { recursive: true });

  const uniqueSpeakerIds = [...new Set(targetLines.map((line) => line.speaker))];
  if (uniqueSpeakerIds.length === 0 || uniqueSpeakerIds.length > 2) {
    return false;
  }

  if (targetLines.length === 1) {
    const line = targetLines[0];
    const speaker = scene.speakers.find((s) => s.id === line.speaker);
    const voice = voiceFor(scene, speaker);
    await synthGeminiWithKeys(
      [{ text: toTtsScript(line.ja), speech_metadata: { style: styleFor(speaker, line, { wholeScene: true }) } }],
      singleVoiceConfig(voice),
      join(dir, `${line.id}.mp3`),
    );
    recordSceneHashes(scene, manifest, targetLines);
    await saveManifest(manifest, scenarios);
    return true;
  }

  if (uniqueSpeakerIds.length === 1) {
    const speaker = scene.speakers.find((s) => s.id === uniqueSpeakerIds[0]);
    const voice = voiceFor(scene, speaker);
    const groupStyle = styleFor(speaker, null, { wholeScene: true });
    for (let attempt = 0; attempt < pauseCandidates.length; attempt += 1) {
      const pause = pauseCandidates[attempt];
      const fullText = targetLines.map((line) => toTtsScript(line.ja)).join(` ${pause} `);
      const fullFile = join(dir, `.__grp1-${attempt}-${Math.random().toString(16).slice(2, 8)}.wav`);
      try {
        await synthGeminiWithKeys(
          [{ text: fullText, speech_metadata: { style: groupStyle } }],
          singleVoiceConfig(voice),
          fullFile,
          { rawWav: true },
        );
        const duration = await probeDuration(fullFile);
        const split = await splitAudioByLines(fullFile, scene, dir, duration, {
          lines: targetLines,
          speakerCount: 1,
          isPassage: false,
        });
        if (split.ok) {
          recordSceneHashes(scene, manifest, targetLines);
          await saveManifest(manifest, scenarios);
          return true;
        }
        console.warn(`  ⚠ ${scene.id} [${speaker.id}]: ${split.reason ?? '停顿切分不足'}`);
      } catch (error) {
        console.warn(`  ⚠ ${scene.id} [${speaker.id}]: 合成失败（${error.message}）`);
      } finally {
        await unlink(fullFile).catch(() => {});
      }
    }
    return false;
  }

  const groupSpeakers = uniqueSpeakerIds.map((id) => scene.speakers.find((s) => s.id === id));
  const speakerTags = new Map();
  const speakerConfigs = groupSpeakers.map((speaker, idx) => {
    const tag = `Speaker${idx + 1}`;
    speakerTags.set(speaker.id, tag);
    return { tag, voice: voiceFor(scene, speaker) };
  });

  for (let attempt = 0; attempt < pauseCandidates.length; attempt += 1) {
    const pause = pauseCandidates[attempt];
    const parts = targetLines.map((line, idx) => {
      const speaker = scene.speakers.find((s) => s.id === line.speaker);
      const script = toTtsScript(line.ja);
      return {
        text: idx < targetLines.length - 1 ? `${script} ${pause}` : script,
        speech_metadata: {
          speaker: speakerTags.get(line.speaker),
          style: styleFor(speaker, line, { wholeScene: true }),
        },
      };
    });

    const fullFile = join(dir, `.__grp2-${attempt}-${Math.random().toString(16).slice(2, 8)}.wav`);
    try {
      await synthGeminiWithKeys(parts, multiVoiceConfig(speakerConfigs), fullFile, { rawWav: true });
      const duration = await probeDuration(fullFile);
      const split = await splitAudioByLines(fullFile, scene, dir, duration, {
        lines: targetLines,
        speakerCount: 2,
        isPassage: false,
      });
      if (split.ok) {
        recordSceneHashes(scene, manifest, targetLines);
        await saveManifest(manifest, scenarios);
        return true;
      }
      console.warn(`  ⚠ ${scene.id} (${targetLines.length} 句): ${split.reason ?? `停顿切分不足（${split.silences} 处）`}`);
    } catch (error) {
      console.warn(`  ⚠ ${scene.id} (${targetLines.length} 句): 整组多角色合成失败（${error.message}）`);
    } finally {
      await unlink(fullFile).catch(() => {});
    }
  }
  return false;
}

async function tryWholeDialogueScene(scene, manifest, scenarios) {
  if (scene.speakers.length !== 2) return false;
  console.log(`整场合成对话 ${scene.id}（${scene.lines.length} 句，多角色一次请求）…`);
  const ok = await synthLinesGroup(scene, scene.lines, manifest, scenarios);
  if (ok) {
    console.log(`  ✓ ${scene.id} 整场多角色合成并切分完成`);
  }
  return ok;
}

/**
 * 将 contiguous non-narrator 行划分为 <=2 说话人的分段，优先避免同一个说话人被拆分到两组。
 */
function partitionIntoMaxTwoSpeakerRuns(lines) {
  if (!lines.length) return [];
  const allSpeakers = new Set(lines.map((l) => l.speaker));
  if (allSpeakers.size <= 2) return [lines];

  // 搜索所有 2-段/多段切分，极短列表（<=10行）直接找最少拆分且无同声优裂开的方案
  const bestPartitions = [];
  function dfs(startIdx, acc) {
    if (startIdx >= lines.length) {
      const seenSpeakers = new Map();
      for (let g = 0; g < acc.length; g += 1) {
        for (const l of acc[g]) {
          if (!seenSpeakers.has(l.speaker)) seenSpeakers.set(l.speaker, new Set());
          seenSpeakers.get(l.speaker).add(g);
        }
      }
      let splitSpeakers = 0;
      for (const s of seenSpeakers.values()) {
        if (s.size > 1) splitSpeakers += 1;
      }
      bestPartitions.push({ groups: acc, count: acc.length, splitSpeakers });
      return;
    }
    const curSpeakers = new Set();
    for (let endIdx = startIdx + 1; endIdx <= lines.length; endIdx += 1) {
      curSpeakers.add(lines[endIdx - 1].speaker);
      if (curSpeakers.size > 2) break;
      if (acc.length < 4) {
        dfs(endIdx, [...acc, lines.slice(startIdx, endIdx)]);
      }
    }
  }
  dfs(0, []);
  bestPartitions.sort((a, b) => (a.count - b.count) || (a.splitSpeakers - b.splitSpeakers));
  return bestPartitions[0]?.groups ?? lines.map((l) => [l]);
}

async function tryGroupedScene(scene, manifest, scenarios) {
  const narratorSpeaker =
    scene.speakers.find((s) => s.id === 'narrator') ??
    (() => {
      for (const sp of scene.speakers) {
        const indices = scene.lines.map((l, i) => (l.speaker === sp.id ? i : -1)).filter((i) => i >= 0);
        if (indices.length >= 2 && indices[indices.length - 1] - indices[0] + 1 > indices.length) {
          return sp;
        }
      }
      return null;
    })();

  const narratorLines = narratorSpeaker
    ? scene.lines.filter((line) => line.speaker === narratorSpeaker.id)
    : [];
  const otherLines = narratorSpeaker
    ? scene.lines.filter((line) => line.speaker !== narratorSpeaker.id)
    : scene.lines;

  const groups = [];
  if (narratorLines.length) {
    groups.push({ lines: narratorLines, label: narratorSpeaker.id, pauseCandidates: ['[long pause]', '[long pause]'] });
  }
  const runs = partitionIntoMaxTwoSpeakerRuns(otherLines);
  for (let i = 0; i < runs.length; i += 1) {
    groups.push({ lines: runs[i], label: `对话段${i + 1}`, pauseCandidates: ['[long pause]', '[long pause]'] });
  }

  console.log(`分组合成多角色场景 ${scene.id}（${groups.map((g) => `${g.label}:${g.lines.length}句`).join(' + ')}）…`);
  const failedLines = [];
  for (const g of groups) {
    const ok = await synthLinesGroup(scene, g.lines, manifest, scenarios, {
      pauseCandidates: g.pauseCandidates,
    });
    if (!ok) {
      failedLines.push(...g.lines);
    }
  }
  if (!failedLines.length) {
    console.log(`  ✓ ${scene.id} 全部分组（${groups.length} 组）合成并切分完成`);
  }
  return failedLines;
}

async function generateLineJobs(jobs, manifest, scenarios) {
  if (!jobs.length) return;
  let done = 0;
  const failures = [];
  const queue = [...jobs];

  async function worker() {
    while (queue.length) {
      const job = queue.shift();
      if (!job) return;
      await mkdir(job.dir, { recursive: true });
      try {
        await synthGeminiWithKeys(
          [{ text: job.text, speech_metadata: { style: job.style } }],
          singleVoiceConfig(job.voice),
          job.outFile,
        );
        manifest[`${job.scene}/${job.line}`] = job.hash;
        done += 1;
        process.stdout.write(`\r  ${done}/${jobs.length}  ${job.scene}/${job.line}      `);
      } catch (error) {
        failures.push({ ...job, error });
      }
      if (delay) await new Promise((resolvePromise) => setTimeout(resolvePromise, delay));
    }
  }

  await Promise.all(Array.from({ length: concurrency }, worker));
  process.stdout.write('\n');
  await saveManifest(manifest, scenarios);

  if (failures.length) {
    console.error(`\n有 ${failures.length} 句失败：`);
    for (const failure of failures) {
      console.error(`- ${failure.scene}/${failure.line}: ${failure.error.message}`);
    }
    process.exitCode = 1;
  } else {
    console.log('逐句音频生成完成。');
  }
}

async function main() {
  const scenarios = JSON.parse(await readFile(join(root, 'src', 'data', 'scenarios.json'), 'utf8'));
  const manifest = await loadManifest();

  if (passagesMode) {
    if (!(await hasCommand('ffmpeg')) || !(await hasCommand('ffprobe'))) {
      throw new Error('短文整篇切分需要本机安装 ffmpeg 和 ffprobe。');
    }
    console.log(
      useVertexGeminiTts
        ? `TTS: Vertex AI Gemini (${GCP_TTS_MODEL}) [GCP Free Credit] · 短文整篇模式`
        : useVertex
          ? `TTS: Cloud Text-to-Speech (${GCP_TTS_MODEL}) · Vertex AI [GCP Free Credit] · 短文整篇模式`
          : `TTS: Gemini (${MODEL}) · ${geminiKeys.length} 个 key · 短文整篇模式`,
    );
    await generatePassages(scenarios, manifest);
    await saveManifest(manifest, scenarios);
    return;
  }

  const dialogueTargets = scenarios.filter(
    (scene) =>
      !scene.seamless &&
      (perLineMode && onlySet ? onlySet.has(scene.id) : scene.kind !== 'passage' && (!onlySet || onlySet.has(scene.id))),
  );

  // 决定哪些对话场景可以走整场/分组多角色合成，哪些走逐句补齐/回退
  const fallbackScenes = [];
  const wholeScenes = [];

  for (const scene of dialogueTargets) {
    const staleLines = scene.lines.filter((line) => {
      if (onlyLine && onlyLine !== `${scene.id}/${line.id}`) return false;
      if (skipList?.has(`${scene.id}/${line.id}`)) return false;
      return force || !isLineFresh(scene, line, manifest);
    });
    if (!staleLines.length) continue;

    const canWholeScene =
      !perLineMode &&
      !onlyLine &&
      !skipList &&
      !limit &&
      scene.speakers.length >= 2;

    if (canWholeScene) {
      wholeScenes.push(scene);
    } else {
      fallbackScenes.push({ scene, lines: staleLines });
    }
  }

  if (!wholeScenes.length && !fallbackScenes.length) {
    await saveManifest(manifest, scenarios);
    console.log('所有音频与哈希均已是最新，跳过。需要重生成请加 --force。');
    return;
  }

  if (!useVertex && !geminiKeys.length) {
    throw new Error('缺少 VERTEX_PROXY_URL/VERTEX_PROXY_PASSCODE（或 GEMINI_API_KEY）。请在 .env.local 中配置后再生成音频。');
  }
  if (!(await hasCommand('ffmpeg')) || !(await hasCommand('ffprobe'))) {
    throw new Error('Gemini TTS 需要本机安装 ffmpeg 和 ffprobe 才能转码与切分 mp3。');
  }
  console.log(
    useVertexGeminiTts
      ? `TTS: Vertex AI Gemini (${GCP_TTS_MODEL}) [GCP Free Credit]`
      : useVertex
        ? `TTS: Cloud Text-to-Speech (${GCP_TTS_MODEL}) · Vertex AI [GCP Free Credit]`
        : `TTS: Gemini (${MODEL}) · ${geminiKeys.length} 个 key`,
  );

  if (wholeScenes.length) {
    const sceneQueue = [...wholeScenes];
    async function wholeSceneWorker() {
      while (sceneQueue.length) {
        const scene = sceneQueue.shift();
        if (!scene) return;
        if (scene.speakers.length === 2) {
          const ok = await tryWholeDialogueScene(scene, manifest, scenarios);
          if (!ok) {
            console.warn(`  ↩ ${scene.id}: 整场多角色切分未成功，加入逐句回退列表`);
            fallbackScenes.push({ scene, lines: scene.lines });
          }
        } else {
          const failedLines = await tryGroupedScene(scene, manifest, scenarios);
          if (failedLines.length) {
            console.warn(`  ↩ ${scene.id}: ${failedLines.length} 句分组切分未成功，加入逐句回退列表`);
            fallbackScenes.push({ scene, lines: failedLines });
          }
        }
        if (delay) await new Promise((resolvePromise) => setTimeout(resolvePromise, delay));
      }
    }
    await Promise.all(Array.from({ length: Math.min(concurrency, wholeScenes.length) }, wholeSceneWorker));
  }

  const jobs = [];
  for (const { scene, lines } of fallbackScenes) {
    const dir = join(audioRoot, scene.id);
    for (const line of lines) {
      const speaker = scene.speakers.find((s) => s.id === line.speaker);
      const voice = voiceFor(scene, speaker);
      jobs.push({
        scene: scene.id,
        line: line.id,
        text: toTtsScript(line.ja),
        voice,
        style: styleFor(speaker, line),
        hash: lineAudioHash(voice, line.ja),
        dir,
        outFile: join(dir, `${line.id}.mp3`),
      });
    }
  }

  if (limit && jobs.length > limit) jobs.splice(limit);
  if (jobs.length) {
    console.log(`待逐句生成 ${jobs.length} 句…` + (limit ? `（本次上限 ${limit} 句）` : ''));
    await generateLineJobs(jobs, manifest, scenarios);
  }
}

main().catch((error) => {
  console.error(error.message);
  process.exit(1);
});
