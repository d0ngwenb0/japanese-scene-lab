#!/usr/bin/env node
/**
 * 校验磁盘中已完成静态 `.webp` + 动态 `.mp4` 资产的场景，并将其同步注册到 `src/data/blindMedia.ts`
 * 的 `// === AUTO-GENERATED ENTRIES START ===` 与 `// === AUTO-GENERATED ENTRIES END ===` 之间。
 *
 * 用法：
 *   node scripts/sync-blind-media-manifest.mjs
 *   node scripts/sync-blind-media-manifest.mjs --verify-ffprobe
 */

import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const SCENARIOS_PATH = join(ROOT, 'src/data/scenarios.json');
const SPECS_PATH = join(ROOT, 'scripts/data/blind-media-specs.json');
const BLIND_MEDIA_TS_PATH = join(ROOT, 'src/data/blindMedia.ts');
const MEDIA_ROOT = join(ROOT, 'public/media');
const FFPROBE = existsSync('/opt/homebrew/bin/ffprobe') ? '/opt/homebrew/bin/ffprobe' : 'ffprobe';

const VERIFY_FFPROBE = process.argv.includes('--verify-ffprobe');
const START_MARKER = '  // === AUTO-GENERATED ENTRIES START ===';
const END_MARKER = '  // === AUTO-GENERATED ENTRIES END ===';

function isValidFile(path, minBytes) {
  try {
    return existsSync(path) && statSync(path).size >= minBytes;
  } catch {
    return false;
  }
}

function verifyMp4(path) {
  const raw = execFileSync(
    FFPROBE,
    [
      '-v',
      'error',
      '-select_streams',
      'v:0',
      '-show_entries',
      'stream=codec_name,width,height',
      '-show_entries',
      'format=duration',
      '-of',
      'json',
      path,
    ],
    { encoding: 'utf8' },
  );
  const parsed = JSON.parse(raw);
  const st = parsed?.streams?.[0];
  const dur = Number(parsed?.format?.duration);
  if (
    !st ||
    st.codec_name !== 'h264' ||
    st.width !== 960 ||
    st.height !== 540 ||
    !Number.isFinite(dur) ||
    dur < 4.5
  ) {
    throw new Error(
      `Invalid MP4 ${path}: codec=${st?.codec_name}, ${st?.width}x${st?.height}, duration=${dur}`,
    );
  }
}

function escapeTsString(str) {
  return String(str).replace(/\\/g, '\\\\').replace(/'/g, "\\'");
}

function formatSceneBlock(sceneId, frames) {
  const frameBlocks = frames
    .map((f) => {
      const alt = escapeTsString(f.alt);
      const lines = [
        '      {',
        `        id: '${f.id}',`,
        ...(f.hasVideo ? [`        video: '${f.id}.mp4',`] : []),
        `        poster: '${f.id}.webp',`,
        `        fromLine: ${f.fromLine},`,
        `        alt: '${alt}',`,
        '      },',
      ];
      return lines.join('\n');
    })
    .join('\n');

  return [
    `  '${sceneId}': {`,
    '    frames: [',
    frameBlocks,
    '    ],',
    '  },',
  ].join('\n');
}

function main() {
  const scenarios = JSON.parse(readFileSync(SCENARIOS_PATH, 'utf8'));
  const specs = existsSync(SPECS_PATH) ? JSON.parse(readFileSync(SPECS_PATH, 'utf8')) : {};
  const tsContent = readFileSync(BLIND_MEDIA_TS_PATH, 'utf8');

  const startIdx = tsContent.indexOf(START_MARKER);
  const endIdx = tsContent.indexOf(END_MARKER);
  if (startIdx < 0 || endIdx < 0 || endIdx <= startIdx) {
    throw new Error(`Missing AUTO-GENERATED markers in ${BLIND_MEDIA_TS_PATH}`);
  }

  const headPart = tsContent.slice(0, startIdx + START_MARKER.length);
  const tailPart = tsContent.slice(endIdx);
  const manualIds = new Set([...headPart.matchAll(/'([a-z0-9-]+)':\s*\{/g)].map((m) => m[1]));

  const readyBlocks = [];
  let autoRegisteredCount = 0;
  let fullVideoCount = 0;
  let posterFallbackCount = 0;
  let ffprobeChecked = 0;

  for (const sc of scenarios) {
    if (manualIds.has(sc.id)) continue;
    const spec = specs[sc.id];
    if (!spec || !Array.isArray(spec.frames) || spec.frames.length !== 4) continue;

    const dir = join(MEDIA_ROOT, sc.id);
    const allWebpOk = spec.frames.every((f) => isValidFile(join(dir, `${f.id}.webp`), 3072));
    if (!allWebpOk) continue;

    const framesWithAvailability = spec.frames.map((f) => {
      const mp4Path = join(dir, `${f.id}.mp4`);
      const hasVideo = isValidFile(mp4Path, 50_000);
      if (hasVideo && VERIFY_FFPROBE) {
        verifyMp4(mp4Path);
        ffprobeChecked++;
      }
      return { ...f, hasVideo };
    });

    if (framesWithAvailability.every((f) => f.hasVideo)) {
      fullVideoCount++;
    } else {
      posterFallbackCount++;
    }

    readyBlocks.push(formatSceneBlock(sc.id, framesWithAvailability));
    autoRegisteredCount++;
  }

  const middle = readyBlocks.length ? `\n${readyBlocks.join('\n')}\n` : '\n';
  const nextContent = `${headPart}${middle}${tailPart}`;
  writeFileSync(BLIND_MEDIA_TS_PATH, nextContent, 'utf8');

  const totalCount = manualIds.size + autoRegisteredCount;
  console.log(
    `已同步 src/data/blindMedia.ts：内置精选 ${manualIds.size} + 自动注册 ${autoRegisteredCount}（全视频 ${fullVideoCount}，静态/混合兜底 ${posterFallbackCount}）= 共 ${totalCount} / ${scenarios.length} 个场景` +
      (VERIFY_FFPROBE ? `（ffprobe 校验 ${ffprobeChecked} 段视频全部通过）` : ''),
  );
}

main();
