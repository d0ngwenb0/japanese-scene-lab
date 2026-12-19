# 场景日语 · Japanese Scene

在真实生活场景里练日语的 PWA：字幕高亮、假名注音、单句/整段循环、打印讲义、AI 口语对练。

- 线上：<https://d0ngwenb0.github.io/japanese-scene/>
- 技术栈：React 19 + TypeScript + Vite 7 + vite-plugin-pwa

## 开发

```bash
npm install
npm run dev        # 本地开发
npm run build      # 构建（tsc + vite + PWA + postbuild）
npm run preview    # 预览构建产物
```

Node 建议 ≥ 20。

## 自检脚本

```bash
npm run typecheck        # tsc --noEmit
npm run check            # 内容检查（160 场景 / 1105 句 / 音频存在性与哈希）
npm run corpus:check     # 语料巡检（错别字/格式/重复等）
npm run grammar:check    # 语法覆盖（848/848）
```

## 数据与资源

| 位置 | 说明 |
|---|---|
| `src/data/scenarios.json` | 160 个场景（对话/短文/JLPT 题），懒加载 |
| `src/data/glossary.json` | 词库（约 4MB，按需加载） |
| `src/data/grammar.json` | 打印用语法点（按需加载） |
| `public/audio/<sceneId>/<lineId>.mp3` | 逐句音频，清单见 `public/audio/manifest.json` |
| `public/covers/<sceneId>.webp` | 场景封面 |
| `public/media/` | 盲听等媒体素材 |

## 内容生成流水线

```bash
npm run scene:new      # 用 Gemini 生成新场景（需 .env.local 配置）
npm run tts            # 用 Gemini TTS(Vertex) 生成/更新音频
npm run glossary:gen   # 重建词库
npm run grammar:gen    # 重建打印语法点
```

`.env.local`（gitignored）需要配置 `VERTEX_PROXY_URL` / `VERTEX_PROXY_PASSCODE` 等，详见 `scripts/lib/vertex.mjs`。

## 部署

推送到 `main` 即由 `.github/workflows/deploy.yml` 自动构建并发布到 GitHub Pages。
