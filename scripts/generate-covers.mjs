#!/usr/bin/env node
/**
 * Generate cohesive 16:9 (640x360) Japanese editorial watercolor WebP covers
 * for all scenarios using Vertex AI (`gemini-2.5-flash-image` via GCP Free Credit).
 *
 * Flags:
 *   --limit=<n>            Only generate up to n missing covers
 *   --only=<id1,id2,...>   Only process specific scenario IDs
 *   --concurrency=<1..6>   Worker concurrency (default 4)
 *   --force                Regenerate even if public/covers/<id>.webp exists
 */
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, statSync, unlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { vertexGenerateContent } from './lib/vertex.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const ENV_LOCAL = join(ROOT, '.env.local');
if (existsSync(ENV_LOCAL)) {
  process.loadEnvFile(ENV_LOCAL);
}

const FFMPEG = '/opt/homebrew/bin/ffmpeg';
const CWEBP = '/opt/homebrew/bin/cwebp';
const IMAGE_MODEL = 'gemini-2.5-flash-image';
const COVERS_DIR = join(ROOT, 'public', 'covers');
mkdirSync(COVERS_DIR, { recursive: true });

function parseArgs(argv) {
  const opts = { limit: Infinity, only: null, concurrency: 1, delay: 4000, force: false };
  for (const arg of argv) {
    if (arg === '--force') opts.force = true;
    else if (arg.startsWith('--limit=')) opts.limit = Math.max(1, Number(arg.slice(8)) || 1);
    else if (arg.startsWith('--delay=')) opts.delay = Math.max(0, Number(arg.slice(8)) || 0);
    else if (arg.startsWith('--only=')) {
      opts.only = new Set(arg.slice(7).split(',').map((s) => s.trim()).filter(Boolean));
    } else if (arg.startsWith('--concurrency=')) {
      opts.concurrency = Math.max(1, Math.min(6, Number(arg.slice(14)) || 1));
    }
  }
  return opts;
}

const CATEGORY_HINTS = {
  work: 'modern Japanese office interior, warm desk lamp, laptop, notebooks, coffee mug, clean architectural lines',
  shopping: 'charming Japanese retail shop or supermarket aisle, neatly arranged goods, warm indoor lighting',
  medical: 'calm sunlit Japanese clinic reception or pharmacy counter, soft pastel tones, clean serene mood',
  food: 'warm atmospheric Japanese restaurant, izakaya counter, or cafe table with appetizing ceramics and soft steam',
  transport: 'clean Japanese train station platform or shinkansen window view, soft daylight, directional signage shapes without letters',
  home: 'cozy sunlit Japanese apartment living room, tatami or warm oak floor, plants by the window',
  admin: 'bright tidy Japanese city hall counter, wooden desk, tidy folders and indoor plants',
  study: 'peaceful Japanese university library, wooden bookshelves, study desk bathed in afternoon sun',
  social: 'warm casual Japanese street cafe terrace or neighborhood park in golden hour',
  travel: 'scenic Japanese ryokan entrance, hot spring lantern glow, cedar wood and misty garden',
  service: 'welcoming boutique Japanese salon, bank counter, or post office service desk with warm wood accents',
  opinion: 'thoughtful contemporary Japanese cityscape seen from a quiet window cafe, soft morning mist and warm light',
};

function buildPrompt(scene) {
  const settingHint = CATEGORY_HINTS[scene.category] || 'everyday scenic Japanese location with warm light';
  const moodHint =
    scene.kind === 'jlpt'
      ? 'focused calm listening studio or realistic everyday exam setting'
      : scene.kind === 'passage'
        ? 'editorial essay atmosphere, poetic still life or scenic vista'
        : 'inviting slice-of-life vignette';

  return [
    'Create a warm Japanese editorial watercolor and subtle gouache illustration in 16:9 widescreen landscape composition.',
    `Scene subject: "${scene.titleZh}".`,
    `Visual environment guidance: ${settingHint}; mood: ${moodHint}.`,
    'Art style: soft cream paper texture, warm ochre, muted indigo, sage green, and terracotta watercolor washes, delicate ink linework in modern Tokyo travel magazine illustration style.',
    'STRICT NEGATIVE REQUIREMENTS: DO NOT include any text, words, letters, numbers, Japanese kanji, hiragana, katakana, labels, speech bubbles, logos, UI icons, signatures, or watermarks anywhere in the image.',
  ].join(' ');
}

function isValidWebp(filePath) {
  try {
    return existsSync(filePath) && statSync(filePath).size > 2048;
  } catch {
    return false;
  }
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function generateCover(scene, index, total) {
  const outWebp = join(COVERS_DIR, `${scene.id}.webp`);
  const tmpRaw = join(tmpdir(), `cover-raw-${process.pid}-${scene.id}.bin`);
  const tmpPng = join(tmpdir(), `cover-fit-${process.pid}-${scene.id}.png`);
  const prompt = buildPrompt(scene);

  let lastErr;
  for (let attempt = 1; attempt <= 6; attempt++) {
    try {
      const res = await vertexGenerateContent({
        model: IMAGE_MODEL,
        body: {
          contents: [{ role: 'user', parts: [{ text: prompt }] }],
          generationConfig: {
            responseModalities: ['IMAGE'],
          },
        },
      });

      if (!res.ok) {
        const detail = await res.text().catch(() => '');
        const retryable = res.status === 429 || res.status >= 500;
        const err = new Error(`HTTP ${res.status}: ${detail.slice(0, 180)}`);
        if (!retryable) throw err;
        lastErr = err;
        const waitMs = res.status === 429 ? attempt * 10000 + Math.random() * 2000 : attempt * 3000;
        await sleep(waitMs);
        continue;
      }

      const data = await res.json();
      const parts = data?.candidates?.[0]?.content?.parts ?? [];
      const imagePart = parts.find((p) => p?.inlineData?.data);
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
        'scale=640:360:force_original_aspect_ratio=increase,crop=640:360',
        tmpPng,
      ]);
      execFileSync(CWEBP, ['-quiet', '-q', '78', tmpPng, '-o', outWebp]);

      if (!isValidWebp(outWebp)) {
        throw new Error('Converted WebP is missing or smaller than 2KB');
      }
      console.log(`✓ [${index + 1}/${total}] ${scene.id}.webp (${statSync(outWebp).size} B)`);
      if (opts.delay > 0) await sleep(opts.delay);
      return;
    } catch (err) {
      lastErr = err;
      if (attempt < 6) {
        await sleep(attempt * 5000 + Math.random() * 1500);
      }
    } finally {
      for (const f of [tmpRaw, tmpPng]) {
        try {
          if (existsSync(f)) unlinkSync(f);
        } catch {
          // ignore cleanup failure
        }
      }
    }
  }
  throw new Error(`Failed cover ${scene.id}: ${lastErr?.message ?? lastErr}`);
}

const opts = parseArgs(process.argv.slice(2));
const scenarios = JSON.parse(readFileSync(join(ROOT, 'src/data/scenarios.json'), 'utf8'));

let targets = scenarios.filter((s) => (opts.only ? opts.only.has(s.id) : true));
if (!opts.force) {
  targets = targets.filter((s) => !isValidWebp(join(COVERS_DIR, `${s.id}.webp`)));
}
if (Number.isFinite(opts.limit)) {
  targets = targets.slice(0, opts.limit);
}

console.log(
  `Cover generator (${IMAGE_MODEL} · Vertex AI): ${targets.length} to generate (${scenarios.length} total scenarios, concurrency=${opts.concurrency})`,
);

if (targets.length === 0) {
  console.log('All target covers already exist.');
  process.exit(0);
}

let cursor = 0;
const failures = [];
const workers = Array.from({ length: Math.min(opts.concurrency, targets.length) }, async () => {
  while (cursor < targets.length) {
    const idx = cursor++;
    const scene = targets[idx];
    try {
      await generateCover(scene, idx, targets.length);
    } catch (err) {
      console.error(`✗ ${scene.id}:`, err?.message ?? err);
      failures.push({ id: scene.id, error: err?.message ?? String(err) });
    }
  }
});

await Promise.all(workers);

console.log(`Done: ${targets.length - failures.length}/${targets.length} succeeded.`);
if (failures.length > 0) {
  console.error('Failures:', failures);
  process.exit(1);
}
