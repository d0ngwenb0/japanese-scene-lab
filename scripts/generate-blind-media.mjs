#!/usr/bin/env node
/**
 * Generate blind-listening storyboard WebP frames (960x540) via Vertex AI
 * `gemini-2.5-flash-image` and seamless 16:9 per-frame ambient loop MP4s
 * via Vertex AI `veo-3.1-fast-generate-001` (100% GCP Free Credit).
 *
 * Flags:
 *   --only=<id1,id2,...>   Only process specific scenario IDs
 *   --skip-frames          Skip storyboard frame WebP generation
 *   --skip-video           Skip per-frame Veo ambient video generation
 *   --force                Regenerate even if target outputs already exist
 */
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, statSync, unlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { getAccessToken, getVertexConfig, vertexGenerateContent } from './lib/vertex.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const ENV_LOCAL = join(ROOT, '.env.local');
if (existsSync(ENV_LOCAL)) {
  process.loadEnvFile(ENV_LOCAL);
}

const FFMPEG = existsSync('/opt/homebrew/bin/ffmpeg') ? '/opt/homebrew/bin/ffmpeg' : 'ffmpeg';
const FFPROBE = existsSync('/opt/homebrew/bin/ffprobe') ? '/opt/homebrew/bin/ffprobe' : 'ffprobe';
const CWEBP = existsSync('/opt/homebrew/bin/cwebp') ? '/opt/homebrew/bin/cwebp' : 'cwebp';

const IMAGE_MODEL = 'gemini-2.5-flash-image';
const VEO_MODEL = 'veo-3.1-fast-generate-001';
const VEO_LOCATION = 'us-central1';
const MEDIA_ROOT = join(ROOT, 'public', 'media');

const STYLE_BASE =
  'Full-bleed edge-to-edge warm Japanese editorial watercolor and subtle gouache illustration filling the entire 16:9 widescreen canvas with no border or frame margin. Soft watercolor paper texture, warm ochre, muted indigo, sage green, and terracotta washes, delicate ink linework in modern Tokyo travel magazine illustration style.';
const NEGATIVE_PROMPT =
  'STRICT NEGATIVE REQUIREMENTS: DO NOT include any text, words, letters, numbers, Japanese kanji, hiragana, katakana, hanging shop lanterns, signboards, banners, labels, speech bubbles, logos, UI icons, signatures, or watermarks anywhere in the image. Avoid surfaces that normally carry writing.';

export const CURATED_MEDIA_SPECS = {
  'rainy-day-kissaten': {
    frames: [
      {
        id: 'f1',
        fromLine: 0,
        caption: '雨中推门',
        prompt:
          'A young Japanese woman in a soft grey-blue coat standing on the dry doorstep under the eaves of a vintage wooden Tokyo kissaten coffee shop during gentle afternoon rain, holding only one neatly closed folded navy umbrella down by her side while reaching out to open the heavy timber-and-glass shop door glowing warmly from within.',
        motionPrompt:
          'Gentle seamless ambient animation of this exact watercolor Japanese kissaten entrance scene: delicate afternoon raindrops falling softly past the wooden eaves and rippling slightly on wet pavement, warm amber shop light glowing softly behind the glass door, subtle breathing stillness in the standing woman, completely locked static camera, no sudden movement or cuts, no text.',
      },
      {
        id: 'f2',
        fromLine: 1,
        caption: '暖灯咖啡香',
        prompt:
          'Full-bleed edge-to-edge view inside a cozy quiet Japanese kissaten cafe, warm amber pendant lamps casting golden light on polished dark oak counter and tables, gentle pour-over coffee steam curling upward, upright wooden piano silhouette in soft background shadow.',
        motionPrompt:
          'Gentle seamless ambient animation of this exact watercolor Japanese kissaten interior scene: delicate translucent wisps of pour-over coffee steam curling upward above the wooden counter, warm amber pendant lamps glowing softly, peaceful quiet stillness, completely locked static camera, no sudden movement or cuts, no text.',
      },
      {
        id: 'f3',
        fromLine: 2,
        caption: '窗边雨滴',
        prompt:
          'Quiet window seat inside a vintage Japanese cafe overlooking rain-streaked glass panes, a warm handmade ceramic cup of cafe au lait with delicate rising steam on an oak table beside a small closed paperback book, soft raindrops outside.',
        motionPrompt:
          'Gentle seamless ambient animation of this exact watercolor Japanese kissaten window scene: tiny raindrops slowly sliding down the glass window, delicate wisps of warm steam rising softly from the cafe au lait cup, subtle warm interior lamp glow, completely locked static camera, no sudden cuts, no people entering, no text.',
      },
      {
        id: 'f4',
        fromLine: 4,
        caption: '雨歇漫步',
        prompt:
          'Seen from behind, a young Japanese woman in a soft grey-blue coat walking peacefully away down a quiet damp stone-paved Tokyo residential alley just as afternoon rain clears into bright pastel dusk light, holding one closed umbrella down at her hand, shallow puddles reflecting soft amber window light from plain unlettered wooden houses, zero hanging lanterns or shop signs.',
        motionPrompt:
          'Gentle seamless ambient animation of this exact watercolor clearing rain backstreet scene: shallow puddles shimmering softly along the damp stone pavement, faint golden dusk light warming the clouds, alley foliage barely stirring in a quiet breeze while the figure walks peacefully in subtle serene pace, completely locked static camera, no sudden movement or cuts, no text.',
      },
    ],
  },
  'late-night-bookstore-life-choices': {
    frames: [
      {
        id: 'f1',
        fromLine: 0,
        caption: '深夜重逢',
        prompt:
          'Warmly lit independent Japanese bookshop at late night, tall cedar bookshelves packed with colorful blank book spines, two young Japanese friends in casual evening coats unexpectedly spotting each other in a cozy wooden aisle under soft pendant lights.',
        motionPrompt:
          'Gentle seamless ambient animation of this exact watercolor late-night Japanese bookshop scene: soft warm pendant lamp glow gently shimmering, tiny subtle dust motes drifting lazily in the warm light beams between tall wooden bookshelves, calm cozy late-night stillness, completely locked static camera, no sudden movement or cuts, no text.',
      },
      {
        id: 'f2',
        fromLine: 2,
        caption: '坦白抉择',
        prompt:
          'Two young Japanese friends standing near a warm wooden reading table surrounded by tall bookshelves at night, earnest calm conversation under glowing warm pendant lamps, thoughtful gestures, cozy bookstore shadows.',
        motionPrompt:
          'Gentle seamless ambient animation of this exact watercolor late-night bookshop conversation scene: spherical pendant lamps and small desk lamp glowing warmly with subtle ambient shimmer, fine dust motes floating lazily through the warm aisle light, calm earnest stillness between the two friends, completely locked static camera, no sudden movement or cuts, no text.',
      },
      {
        id: 'f3',
        fromLine: 5,
        caption: '灯下鼓劲',
        prompt:
          'Atmospheric medium-close view of glowing amber pendant lamps illuminating tall wooden bookshelves, neatly stacked blank-spine paperbacks, and a warm porcelain tea cup resting on a dark oak reading desk at late night.',
        motionPrompt:
          'Gentle seamless ambient animation of this exact watercolor late-night bookstore reading desk scene: delicate wisps of warm steam rising softly from the porcelain tea cup on the oak desk, subtle dust motes drifting under warm glowing amber pendant lamps, calm stillness, completely locked static camera, no sudden movement or cuts, no text.',
      },
      {
        id: 'f4',
        fromLine: 7,
        caption: '挑选新书',
        prompt:
          'Two friends standing side by side browsing a warmly lit tall wooden bookshelf together late at night, one gently reaching toward a plain blank-spine book on the shelf under soft golden lamp light, clean unadorned cedar wall panels behind the bookshelves with zero framed signs or plaques, peaceful hopeful mood.',
        motionPrompt:
          'Gentle seamless ambient animation of this exact watercolor late-night bookshop browsing scene: warm golden pendant lamp light softly shimmering across cedar bookshelves, subtle floating dust motes in the aisle air, peaceful hopeful stillness, completely locked static camera, no sudden movement or cuts, no text.',
      },
    ],
  },
  'onsen-ryokan-rules-checkin': {
    frames: [
      {
        id: 'f1',
        fromLine: 0,
        caption: '旅馆玄关',
        prompt:
          'Traditional Japanese onsen ryokan entrance hall with warm cedar wood pillars, glowing soft washi paper floor lanterns, neat tatami alcove with seasonal ikebana flowers, a traveler with a small overnight bag standing calmly at the welcoming reception counter.',
        motionPrompt:
          'Gentle seamless ambient animation of this exact watercolor Japanese ryokan entrance scene: warm washi floor lanterns softly glowing against cedar wood floor reflections, a faint breeze barely stirring the background indigo noren doorway curtain, tranquil unhurried stillness, completely locked static camera, no sudden movement or cuts, no text.',
      },
      {
        id: 'f2',
        fromLine: 1,
        caption: '前台说明',
        prompt:
          'Across a polished cedar ryokan reception counter, serene kimono-clad Japanese inn staff gently gesturing toward a minimal illustrated courtyard garden layout without any text on decorative washi paper, warm ambient lantern light.',
        motionPrompt:
          'Gentle seamless ambient animation of this exact watercolor ryokan reception scene: soft amber ceiling and floor lantern light shimmering gently across the polished cedar counter and wood floor, delicate tranquil stillness as the innkeeper speaks calmly, completely locked static camera, no sudden movement or cuts, no text.',
      },
      {
        id: 'f3',
        fromLine: 4,
        caption: '露天风吕意境',
        prompt:
          'Peaceful misty Japanese outdoor hot spring rotenburo bath surrounded by mossy volcanic stones, weathered bamboo privacy fence, soft red and green maple foliage, delicate white steam rising from calm turquoise water in quiet dusk light, completely empty serene bath.',
        motionPrompt:
          'Gentle seamless ambient animation of this exact watercolor Japanese outdoor hot spring scene: soft white thermal steam rising lazily from the warm turquoise-indigo water, delicate ripples shimmering across the water surface, gentle breeze barely rustling autumn maple leaves, completely locked static camera, serene tranquil mood, no people, no sudden cuts, no text.',
      },
      {
        id: 'f4',
        fromLine: 6,
        caption: '静谧和廊',
        prompt:
          'Quiet lantern-lit polished wooden corridor inside a traditional Japanese ryokan leading past sliding shoji paper doors that overlook a misty evening moss courtyard garden.',
        motionPrompt:
          'Gentle seamless ambient animation of this exact watercolor ryokan wooden corridor scene: thin evening mist drifting slowly across the mossy courtyard garden outside the open shoji doors, warm washi lanterns glowing softly along the polished wooden hallway, deep tranquil stillness, completely locked static camera, no sudden movement or cuts, no text.',
      },
    ],
  },
};

function parseArgs(argv) {
  const opts = { only: null, skipFrames: false, skipVideo: false, force: false, concurrency: 3 };
  for (const arg of argv) {
    if (arg === '--force') opts.force = true;
    else if (arg === '--skip-frames') opts.skipFrames = true;
    else if (arg === '--skip-video') opts.skipVideo = true;
    else if (arg.startsWith('--only=')) {
      opts.only = new Set(arg.slice(7).split(',').map((s) => s.trim()).filter(Boolean));
    } else if (arg.startsWith('--concurrency=')) {
      opts.concurrency = Math.max(1, Math.min(4, Number(arg.slice(14)) || 3));
    }
  }
  return opts;
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function isValidAsset(filePath, minBytes = 4096) {
  try {
    return existsSync(filePath) && statSync(filePath).size >= minBytes;
  } catch {
    return false;
  }
}

async function getVertexBearerToken() {
  try {
    return await getAccessToken();
  } catch {
    return execFileSync('gcloud', ['auth', 'print-access-token'], { encoding: 'utf8' }).trim();
  }
}

function webpToPngBuffer(webpPath) {
  const tmpPng = join(tmpdir(), `ref-${process.pid}-${Date.now()}-${Math.random().toString(16).slice(2, 6)}.png`);
  try {
    execFileSync(FFMPEG, ['-y', '-loglevel', 'error', '-i', webpPath, '-frames:v', '1', tmpPng]);
    return readFileSync(tmpPng);
  } finally {
    try {
      if (existsSync(tmpPng)) unlinkSync(tmpPng);
    } catch {
      // ignore cleanup error
    }
  }
}

async function generateFrameWebp(scene, frame, outWebp, styleRefPath = null) {
  const tmpRaw = join(tmpdir(), `frame-raw-${process.pid}-${scene.id}-${frame.id}.bin`);
  const tmpPng = join(tmpdir(), `frame-fit-${process.pid}-${scene.id}-${frame.id}.png`);

  const parts = [];
  if (styleRefPath && existsSync(styleRefPath)) {
    const refPng = webpToPngBuffer(styleRefPath);
    parts.push({ inlineData: { mimeType: 'image/png', data: refPng.toString('base64') } });
    parts.push({
      text: [
        `Match the exact Japanese watercolor & gouache art style, warm paper grain, brush texture, and muted palette of the reference image above so this frame looks painted by the exact same illustrator for the scene "${scene.titleZh}".`,
        `New composition for this beat: ${frame.prompt}`,
        STYLE_BASE,
        NEGATIVE_PROMPT,
      ].join(' '),
    });
  } else {
    parts.push({
      text: `${STYLE_BASE} Scene: "${scene.titleZh}". Composition: ${frame.prompt} ${NEGATIVE_PROMPT}`,
    });
  }

  let lastErr;
  for (let attempt = 1; attempt <= 5; attempt++) {
    try {
      const res = await vertexGenerateContent({
        model: IMAGE_MODEL,
        body: {
          contents: [{ role: 'user', parts }],
          generationConfig: { responseModalities: ['IMAGE'] },
        },
        signal: AbortSignal.timeout(90_000),
      });

      if (!res.ok) {
        const detail = await res.text().catch(() => '');
        const retryable = res.status === 429 || res.status >= 500;
        const err = new Error(`HTTP ${res.status}: ${detail.slice(0, 220)}`);
        if (!retryable) throw err;
        lastErr = err;
        await sleep(attempt * 5000 + Math.random() * 1500);
        continue;
      }

      const data = await res.json();
      const imagePart = (data?.candidates?.[0]?.content?.parts ?? []).find((p) => p?.inlineData?.data);
      if (!imagePart?.inlineData?.data) {
        throw new Error('No inlineData image returned in response');
      }

      writeFileSync(tmpRaw, Buffer.from(imagePart.inlineData.data, 'base64'));
      execFileSync(FFMPEG, [
        '-y',
        '-loglevel',
        'error',
        '-i',
        tmpRaw,
        '-vf',
        'scale=960:540:force_original_aspect_ratio=increase,crop=960:540',
        tmpPng,
      ]);
      execFileSync(CWEBP, ['-quiet', '-q', '82', tmpPng, '-o', outWebp]);

      if (!isValidAsset(outWebp, 3072)) {
        throw new Error('Generated frame WebP is smaller than 3KB');
      }
      return;
    } catch (err) {
      lastErr = err;
      if (attempt < 5) await sleep(attempt * 4000);
    } finally {
      for (const f of [tmpRaw, tmpPng]) {
        try {
          if (existsSync(f)) unlinkSync(f);
        } catch {
          // ignore
        }
      }
    }
  }
  throw new Error(`Frame ${scene.id}/${frame.id} failed: ${lastErr?.message ?? lastErr}`);
}

function probeDuration(videoPath) {
  const out = execFileSync(
    FFPROBE,
    ['-v', 'error', '-show_entries', 'format=duration', '-of', 'default=noprint_wrappers=1:nokey=1', videoPath],
    { encoding: 'utf8' },
  ).trim();
  const dur = Number(out);
  if (!Number.isFinite(dur) || dur <= 2.2) {
    throw new Error(`Invalid raw Veo video duration (${out}) for ${videoPath}`);
  }
  return dur;
}

async function generateFrameLoop(sceneId, frame, heroWebpPath, outMp4) {
  const cfg = getVertexConfig();
  const projectId = cfg.projectId || 'gen-lang-client-0449214252';
  const baseEndpoint = `https://${VEO_LOCATION}-aiplatform.googleapis.com/v1/projects/${encodeURIComponent(projectId)}/locations/${VEO_LOCATION}/publishers/google/models/${VEO_MODEL}`;
  const token = await getVertexBearerToken();
  const heroPngB64 = webpToPngBuffer(heroWebpPath).toString('base64');

  const durationAttempts = [6, 8];
  let operationName = null;
  let lastStartErr = null;

  for (const durationSeconds of durationAttempts) {
    for (let retry = 0; retry < 3; retry++) {
      const res = await fetch(`${baseEndpoint}:predictLongRunning`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          instances: [
            {
              prompt: frame.motionPrompt,
              image: { bytesBase64Encoded: heroPngB64, mimeType: 'image/png' },
            },
          ],
          parameters: {
            aspectRatio: '16:9',
            durationSeconds,
            sampleCount: 1,
            generateAudio: false,
          },
        }),
        signal: AbortSignal.timeout(60_000),
      });

      if (res.ok) {
        const json = await res.json();
        if (!json?.name) {
          throw new Error(`Veo predictLongRunning missing operation name: ${JSON.stringify(json).slice(0, 240)}`);
        }
        operationName = json.name;
        console.log(`  ⏳ ${sceneId}/${frame.id}: Veo started (${durationSeconds}s) -> ${operationName.split('/').pop()}`);
        break;
      }

      const detail = (await res.text().catch(() => '')).slice(0, 350);
      lastStartErr = new Error(`Veo HTTP ${res.status}: ${detail}`);
      if (res.status === 429 || res.status >= 500) {
        await sleep((retry + 1) * 8000 + Math.random() * 2000);
        continue;
      }
      if (res.status === 400) break;
      throw lastStartErr;
    }
    if (operationName) break;
  }

  if (!operationName) {
    throw lastStartErr ?? new Error(`Failed to start Veo operation for ${sceneId}/${frame.id}`);
  }

  const deadline = Date.now() + 240_000;
  let opResult = null;
  while (Date.now() < deadline) {
    await sleep(6000);
    const freshToken = await getVertexBearerToken();
    const pollRes = await fetch(`${baseEndpoint}:fetchPredictOperation`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${freshToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ operationName }),
      signal: AbortSignal.timeout(30_000),
    });
    if (!pollRes.ok) {
      const detail = (await pollRes.text().catch(() => '')).slice(0, 200);
      if (pollRes.status === 429 || pollRes.status >= 500) continue;
      throw new Error(`Veo poll HTTP ${pollRes.status}: ${detail}`);
    }
    const pollJson = await pollRes.json();
    if (pollJson.done) {
      if (pollJson.error) {
        throw new Error(`Veo operation error: ${JSON.stringify(pollJson.error).slice(0, 300)}`);
      }
      opResult = pollJson;
      break;
    }
  }

  if (!opResult) {
    throw new Error(`Veo operation timed out after 240s (${sceneId}/${frame.id})`);
  }

  const videoEntry = opResult?.response?.videos?.[0];
  if (!videoEntry?.bytesBase64Encoded) {
    throw new Error(`Veo response did not return inline bytesBase64Encoded: ${JSON.stringify(opResult?.response).slice(0, 350)}`);
  }

  const tmpRawMp4 = join(tmpdir(), `veo-raw-${process.pid}-${sceneId}-${frame.id}.mp4`);
  try {
    writeFileSync(tmpRawMp4, Buffer.from(videoEntry.bytesBase64Encoded, 'base64'));
    const rawDur = probeDuration(tmpRawMp4);
    const fade = 1.0;
    const bodyEnd = (rawDur - fade).toFixed(3);
    const tailStart = (rawDur - fade).toFixed(3);

    const filterComplex = [
      '[0:v]scale=960:540:force_original_aspect_ratio=increase,crop=960:540,fps=24,setsar=1,split=3[h][b][t]',
      `[h]trim=start=0:duration=${fade.toFixed(3)},setpts=PTS-STARTPTS[head]`,
      `[b]trim=start=${fade.toFixed(3)}:end=${bodyEnd},setpts=PTS-STARTPTS[body]`,
      `[t]trim=start=${tailStart}:duration=${fade.toFixed(3)},setpts=PTS-STARTPTS[tail]`,
      `[tail][head]xfade=transition=fade:duration=${fade.toFixed(3)}:offset=0[seam]`,
      '[body][seam]concat=n=2:v=1:a=0[out]',
    ].join(';');

    execFileSync(FFMPEG, [
      '-y',
      '-loglevel',
      'error',
      '-i',
      tmpRawMp4,
      '-filter_complex',
      filterComplex,
      '-map',
      '[out]',
      '-c:v',
      'libx264',
      '-profile:v',
      'main',
      '-level',
      '3.1',
      '-pix_fmt',
      'yuv420p',
      '-crf',
      '25',
      '-preset',
      'slow',
      '-an',
      '-movflags',
      '+faststart',
      outMp4,
    ]);

    const loopDur = probeDuration(outMp4);
    console.log(
      `  ✓ ${sceneId}/${frame.id}.mp4 (${(statSync(outMp4).size / 1024).toFixed(0)} KB, ${loopDur.toFixed(2)}s seamless forward loop)`,
    );
  } finally {
    try {
      if (existsSync(tmpRawMp4)) unlinkSync(tmpRawMp4);
    } catch {
      // ignore
    }
  }
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  const scenarios = JSON.parse(readFileSync(join(ROOT, 'src/data/scenarios.json'), 'utf8'));
  const targetIds = Object.keys(CURATED_MEDIA_SPECS).filter((id) => !opts.only || opts.only.has(id));

  if (!targetIds.length) {
    console.log('没有匹配的媒体试点场景。');
    return;
  }

  const videoJobs = [];
  for (const sceneId of targetIds) {
    const scene = scenarios.find((s) => s.id === sceneId);
    if (!scene) throw new Error(`找不到场景：${sceneId}`);
    const spec = CURATED_MEDIA_SPECS[sceneId];
    const sceneDir = join(MEDIA_ROOT, sceneId);
    mkdirSync(sceneDir, { recursive: true });

    console.log(`\n=== 处理场景静态分镜：${sceneId} (${scene.titleZh}) ===`);
    const styleRefPath = join(sceneDir, `${spec.frames[0].id}.webp`);
    if (!opts.skipFrames) {
      for (let i = 0; i < spec.frames.length; i++) {
        const frame = spec.frames[i];
        const outWebp = join(sceneDir, `${frame.id}.webp`);
        if (!opts.force && isValidAsset(outWebp, 3072)) {
          console.log(`  ⏭ 跳过已存在分镜 ${frame.id}.webp`);
          continue;
        }
        await generateFrameWebp(scene, frame, outWebp, i === 0 ? null : styleRefPath);
        console.log(`  ✓ ${sceneId}/${frame.id}.webp (${(statSync(outWebp).size / 1024).toFixed(0)} KB)`);
      }
    }

    if (!opts.skipVideo) {
      for (const frame of spec.frames) {
        const heroWebpPath = join(sceneDir, `${frame.id}.webp`);
        const outMp4 = join(sceneDir, `${frame.id}.mp4`);
        if (!opts.force && isValidAsset(outMp4, 20_000)) {
          console.log(`  ⏭ 跳过已存在动态分镜 ${sceneId}/${frame.id}.mp4`);
          continue;
        }
        if (!isValidAsset(heroWebpPath, 3072)) {
          throw new Error(`缺少动态分镜起始帧 ${heroWebpPath}`);
        }
        videoJobs.push({ sceneId, frame, heroWebpPath, outMp4 });
      }
    }
  }

  if (videoJobs.length) {
    console.log(`\n开始并发生成 ${videoJobs.length} 段 Veo 3.1 动态分镜视频 (concurrency=${opts.concurrency})…`);
    let cursor = 0;
    const failures = [];
    const workers = Array.from({ length: Math.min(opts.concurrency, videoJobs.length) }, async () => {
      while (cursor < videoJobs.length) {
        const job = videoJobs[cursor++];
        try {
          await generateFrameLoop(job.sceneId, job.frame, job.heroWebpPath, job.outMp4);
        } catch (err) {
          console.error(`✗ ${job.sceneId}/${job.frame.id}:`, err?.message ?? err);
          failures.push(`${job.sceneId}/${job.frame.id}: ${err?.message ?? err}`);
        }
      }
    });
    await Promise.all(workers);
    if (failures.length) {
      throw new Error(`Veo 视频生成有 ${failures.length} 个失败:\n${failures.join('\n')}`);
    }
  }

  console.log('\n全部动态分镜资产处理完成。');
}

const isCli = process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isCli) {
  main().catch((err) => {
    console.error(err?.message ?? err);
    process.exit(1);
  });
}
