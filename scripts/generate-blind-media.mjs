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
  'Full-bleed edge-to-edge warm Japanese editorial watercolor and subtle gouache illustration filling the entire 16:9 widescreen canvas with no border or frame margin. Soft watercolor paper texture, warm ochre, muted indigo, sage green, and terracotta washes, delicate ink linework in modern Tokyo travel magazine illustration style. Paint, sky, interiors, or foliage must extend continuously off all four edges with zero white paper margin, zero floating vignette, and zero postcard frame.';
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
  'evening-train-window-song': {
    frames: [
      {
        id: 'f1',
        fromLine: 0,
        caption: '暮风站台',
        prompt:
          'Quiet open-air Japanese suburban train platform bathed in soft golden sunset breeze, an empty commuter train gliding smoothly along silver rails toward pastel dusk hills, unadorned concrete platform roof and clean blank wall panels with zero station nameboards or signs.',
        motionPrompt:
          'Gentle seamless ambient animation of this exact watercolor Japanese sunset station scene: warm evening breeze barely swaying wispy twilight clouds and trackside grasses while golden dusk light shimmers softly along steel rails and train glass, completely locked static camera, serene nostalgic stillness, no sudden cuts, no text.',
      },
      {
        id: 'f2',
        fromLine: 1,
        caption: '夕映车窗',
        prompt:
          'Looking out wide clean glass windows inside a peaceful vintage commuter train carriage with empty olive-green plush seats, glowing tangerine and rose sunset sky reflecting warmly across the interior woodwork and windowpanes.',
        motionPrompt:
          'Gentle seamless ambient animation of this exact watercolor train interior sunset scene: warm tangerine-amber sunset sky glowing softly beyond the carriage glass while subtle golden reflections shimmer across interior armrests and dust motes drift slowly in warm twilight sunbeams, completely locked static camera, no sudden movement or cuts, no text.',
      },
      {
        id: 'f3',
        fromLine: 3,
        caption: '万家灯火',
        prompt:
          'Wide twilight train window view overlooking gentle rolling Japanese neighborhood rooftops at deepening blue hour, dozens of tiny warm amber household windows and quiet streetlamps flickering softly along hillside alleys beneath soft indigo clouds.',
        motionPrompt:
          'Gentle seamless ambient animation of this exact watercolor dusk townscape view: tiny warm golden neighborhood house windows shimmering gently across dark tiled rooftops in peaceful blue twilight mist, soft clouds drifting almost imperceptibly overhead, completely locked static camera, no sudden cuts, no text.',
      },
      {
        id: 'f4',
        fromLine: 4,
        caption: '暖灯归途',
        prompt:
          'Quiet stone-paved Japanese residential lane at calm indigo dusk leading toward a cozy timber home with warm amber light spilling gently from frosted glass entrance windows onto trimmed garden greenery, strictly zero address plates or signs.',
        motionPrompt:
          'Gentle seamless ambient animation of this exact watercolor evening homecoming lane: warm golden doorway light glowing softly against cool twilight indigo shadows, garden foliage stirring subtly in a calm night breeze, completely locked static camera, comforting tranquil mood, no sudden cuts, no text.',
      },
    ],
  },
  'traditional-artisan-masterwork-essay': {
    frames: [
      {
        id: 'f1',
        fromLine: 0,
        caption: '古坊晨风',
        prompt:
          'Crisp autumn sunlight slanting through high lattice windows into a century-old Noto timber lacquerware workshop, seasoned cedar workbenches, bamboo urushi brushes, and a silver-haired Japanese master artisan in an indigo samue working calmly.',
        motionPrompt:
          'Gentle seamless ambient animation of this exact watercolor Japanese lacquer workshop scene: soft autumn dust motes drifting slowly through diagonal morning sunbeams above the dark cedar workbench while leaves flicker lightly beyond the high lattice window, deep artisan stillness, completely locked static camera, no sudden cuts, no text.',
      },
      {
        id: 'f2',
        fromLine: 1,
        caption: '镜面生辉',
        prompt:
          'Atmospheric medium-close composition of lustrous hand-burnished black and vermilion urushi lacquer bowls resting on a dark seasoned cedar craft table, mirror-like glossy surfaces reflecting soft warm window light, completely unadorned vessels with zero signatures.',
        motionPrompt:
          'Gentle seamless ambient animation of this exact watercolor urushi lacquerware still life: soft natural daylight highlights shimmering gently across the mirror-smooth crimson and obsidian lacquer glaze while fine workshop air dust drifts softly, completely locked static camera, quiet meditative stillness, no text.',
      },
      {
        id: 'f3',
        fromLine: 2,
        caption: '师徒传承',
        prompt:
          'Inside the sunlit cedar lacquer studio, a young apprentice standing attentively beside the elderly Japanese master artisan, both leaning gently with quiet focus over delicate brush lacquer work on dark wooden tableware.',
        motionPrompt:
          'Gentle seamless ambient animation of this exact watercolor master-and-apprentice workshop scene: soft warm window sunbeams illuminating delicate floating dust motes between the two craftsmen in serene quiet focus, completely locked static camera, subtle natural breathing stillness, no sudden cuts, no text.',
      },
      {
        id: 'f4',
        fromLine: 4,
        caption: '器韵丰盈',
        prompt:
          'Warm evening Japanese dining table in dark walnut wood set with gleaming lightweight black and vermilion lacquer bowls holding colorful autumn seasonal dishes, gentle warm steam rising under soft overhead amber pendant light.',
        motionPrompt:
          'Gentle seamless ambient animation of this exact watercolor dining table scene: delicate translucent wisps of warm culinary steam rising gently from the glossy lacquer bowls under soft ambient amber lamp glow, peaceful serene mood, completely locked static camera, no sudden cuts, no text.',
      },
    ],
  },
  'regional-rail-revitalization': {
    frames: [
      {
        id: 'f1',
        fromLine: 0,
        caption: '寂静山线',
        prompt:
          'Quiet single-track rural Japanese countryside railway curving gently beside misty emerald rice fields and weathered timber sheds beneath soft pale overcast hills, melancholic unhurried solitude, zero railway signals or signboards.',
        motionPrompt:
          'Gentle seamless ambient animation of this exact watercolor rural railway landscape: thin morning valley mist drifting slowly over emerald rice terraces while tall trackside grasses sway lightly in a soft breeze, completely locked static camera, peaceful stillness, no sudden cuts, no text.',
      },
      {
        id: 'f2',
        fromLine: 1,
        caption: '观光列车',
        prompt:
          'Charming retro cream-and-crimson Japanese sightseeing train crossing a mossy stone arch bridge over a clear sparkling mountain stream, bright morning sunshine lighting lush valley pines and small distant silhouettes by open windows.',
        motionPrompt:
          'Gentle seamless ambient animation of this exact watercolor countryside sightseeing train scene: crystal river rapids sparkling and rippling beneath the stone bridge while gentle valley foliage stirs in bright morning sunlight, completely locked static camera, warm nostalgic motion, no sudden cuts, no text.',
      },
      {
        id: 'f3',
        fromLine: 2,
        caption: '无人站咖啡',
        prompt:
          'Renovated rustic wooden countryside unmanned station pavilion transformed into a welcoming open-air timber cafe with glass terrace doors, warm ceramic coffee cups steaming gently on cedar outdoor tables beside wildflowers, zero cafe signage or menus.',
        motionPrompt:
          'Gentle seamless ambient animation of this exact watercolor station cafe terrace scene: faint delicate coffee steam rising from porcelain cups on the wooden terrace table while warm tree leaf shadows sway softly across the timber deck, completely locked static camera, no sudden cuts, no text.',
      },
      {
        id: 'f4',
        fromLine: 5,
        caption: '展望新途',
        prompt:
          'Sleek warm-lit panoramic glass observation train carriage curving gently past blooming wildflower slopes and golden evening mountains at sunset, amber carriage lamps glowing brightly across scenic glass.',
        motionPrompt:
          'Gentle seamless ambient animation of this exact watercolor golden-hour observation train scene: warm sunset light shimmering across the panoramic curved glass windows while wildflowers along the embankment ripple softly in evening breeze, completely locked static camera, hopeful tranquil stillness, no sudden cuts, no text.',
      },
    ],
  },
  'local-festival-revival-story': {
    frames: [
      {
        id: 'f1',
        fromLine: 0,
        caption: '青年聚首',
        prompt:
          'Warmly lit wooden Japanese town community room at evening, young townsfolk gathered eagerly around a wide cedar table leaning over plain antique parchment diagrams with brush strokes and a small unpainted wooden taiko drum model, strictly no readable letters.',
        motionPrompt:
          'Gentle seamless ambient animation of this exact watercolor community planning room scene: warm pendant lamps glowing softly over the timber table as gentle shadows flicker calmly while the young neighbors deliberate quietly, completely locked static camera, no sudden cuts, no text.',
      },
      {
        id: 'f2',
        fromLine: 2,
        caption: '鼓舞排练',
        prompt:
          'Sunlit traditional timber courtyard pavilion draped only with crisp crimson-and-white twisted silk ropes and green cedar branches (zero banners, zero hanging lanterns, zero writing), townsfolk practicing taiko drumming together in dappled morning light.',
        motionPrompt:
          'Gentle seamless ambient animation of this exact watercolor summer festival rehearsal scene: crimson-and-white silk cords swaying very slightly in a warm breeze while dappled sunlit leaf shadows dance softly across the wooden courtyard floor, completely locked static camera, no sudden cuts, no text.',
      },
      {
        id: 'f3',
        fromLine: 3,
        caption: '暮色市集',
        prompt:
          'Lively twilight Japanese town garden beneath glowing plain spherical frosted amber string bulbs without any letters or banners, rustic cedar stalls serving steaming grilled local dishes and handmade ceramics to cheerful families and children.',
        motionPrompt:
          'Gentle seamless ambient animation of this exact watercolor evening market garden scene: wisps of savory cooking steam rising warmly into cool twilight air while plain amber string bulbs glow softly above the cedar stalls, completely locked static camera, joyful peaceful stillness, no sudden cuts, no text.',
      },
      {
        id: 'f4',
        fromLine: 5,
        caption: '全镇同欢',
        prompt:
          'Edge-to-edge full-bleed wide illustration filling every corner of the 16:9 canvas with zero white margins, zero border, and zero vignette: warm summer twilight town square packed edge to edge with glowing golden string lights, traditional wooden shop eaves framing the left and right edges, diverse neighbors and visitors in yukata gathering happily around a red-and-white draped wooden yagura festival tower beneath a deep amber-indigo sunset sky, zero paper lanterns or signage.',
        motionPrompt:
          'Gentle seamless ambient animation of this exact watercolor festival plaza scene: subtle warm string lights twinkling gently above the timber tower and twilight sky fading softly into indigo while striped cloth ruffles lightly in warm summer air, completely locked static camera, no sudden cuts, no text.',
      },
    ],
  },
  'heritage-town-revival-report': {
    frames: [
      {
        id: 'f1',
        fromLine: 0,
        caption: '静谧宿场',
        prompt:
          'Quiet misty Japanese mountain post-town lane lined with historic dark-timber machiya townhouses and curving slate roofs resting serenely against cedar mountain slopes in pale morning light, completely serene and unlettered facades.',
        motionPrompt:
          'Gentle seamless ambient animation of this exact watercolor historic mountain post-town scene: thin pale morning mist curling lazily over dark cedar mountain ridges and tiled machiya eaves in quiet timeless stillness, completely locked static camera, no sudden cuts, no text.',
      },
      {
        id: 'f2',
        fromLine: 1,
        caption: '古宅新生',
        prompt:
          'Restored vintage wooden machiya guesthouse courtyard with warm ochre plaster walls, open cedar lattice sliding doors glowing softly with warm amber interior sconces, stepping stones, and a mossy granite water basin.',
        motionPrompt:
          'Gentle seamless ambient animation of this exact watercolor machiya courtyard scene: tiny ripples shimmering softly inside the mossy granite water basin while warm amber interior glow flickers gently behind cedar lattice doors, completely locked static camera, no sudden cuts, no text.',
      },
      {
        id: 'f3',
        fromLine: 2,
        caption: '手织薪火',
        prompt:
          'Edge-to-edge full-bleed immersive interior view filling all four corners of the 16:9 frame with zero white paper margin and zero vignette: inside a sunlit rustic cedar craft workshop, warm rice-paper shoji walls and wooden floorboards extending completely to every border, an artisan seated calmly at a large antique wooden floor loom weaving softly patterned indigo and cream textiles.',
        motionPrompt:
          'Gentle seamless ambient animation of this exact watercolor handloom studio scene: soft morning light streaming through rice-paper shoji screens illuminating subtle floating cotton dust motes above indigo woven threads, tranquil rhythmic stillness, completely locked static camera, no sudden cuts, no text.',
      },
      {
        id: 'f4',
        fromLine: 3,
        caption: '灯笼夜韵',
        prompt:
          'Atmospheric blue-hour evening along the stone-paved mountain post-town alley, warm plain frosted-glass amber wall sconces illuminating damp stone flagstones and glowing unlettered cafe windows as cozy silhouettes stroll leisurely, zero paper lanterns or signboards.',
        motionPrompt:
          'Gentle seamless ambient animation of this exact watercolor evening heritage alley scene: warm golden wall sconce reflections shimmering softly across stone flagstones while evening twilight air drifts calmly past dark timber facades, completely locked static camera, no sudden cuts, no text.',
      },
    ],
  },
  'childhood-music-memories-essay': {
    frames: [
      {
        id: 'f1',
        fromLine: 0,
        caption: '晴窗琴房',
        prompt:
          'Warm sun-drenched vintage Japanese home music room with tall sheer cream curtains swaying softly, an upright mahogany piano with completely blank ivory sheet music pages resting on the music stand beside a small ceramic vase of daisies.',
        motionPrompt:
          'Gentle seamless ambient animation of this exact watercolor sunny piano room scene: translucent sheer window curtains billowing delicately in a gentle afternoon breeze while warm dust motes float lazily through sunbeams across polished piano wood, completely locked static camera, no sudden cuts, no text.',
      },
      {
        id: 'f2',
        fromLine: 2,
        caption: '雨晨赴会',
        prompt:
          'Cool overcast rainy morning outside stone steps of a classic neighborhood recital hall, a young Japanese mother holding a plain dark navy umbrella leaning tenderly down toward a young girl in a neat navy recital dress.',
        motionPrompt:
          'Gentle seamless ambient animation of this exact watercolor rainy recital morning scene: fine diagonal cool raindrops falling softly across damp granite steps and puddle ripples while gentle morning mist lingers around trees, completely locked static camera, tender stillness, no sudden cuts, no text.',
      },
      {
        id: 'f3',
        fromLine: 3,
        caption: '侧台守望',
        prompt:
          'Edge-to-edge full-bleed backstage view extending seamlessly into every corner with zero white border and zero vignette: moody heavy crimson velvet stage curtains framing the foreground edges, warm polished oak stage floorboards filling the bottom, warm golden spotlight rays illuminating a grand piano on the bright wooden concert stage while a gentle Japanese mother stands quietly in soft wing shadow.',
        motionPrompt:
          'Gentle seamless ambient animation of this exact watercolor backstage wings scene: warm golden stage spotlight beams drifting gently with tiny dust motes above the gleaming floorboards while burgundy velvet curtain folds hold calm stillness, completely locked static camera, no sudden cuts, no text.',
      },
      {
        id: 'f4',
        fromLine: 5,
        caption: '掌声余韵',
        prompt:
          'Warm golden overhead concert stage spotlights illuminating a glossy grand piano and a young Japanese pianist facing warm acoustic cedar panels, gentle blurred golden bokeh glow from an appreciative hall beyond.',
        motionPrompt:
          'Gentle seamless ambient animation of this exact watercolor recital hall triumph scene: soft warm stage spotlights glowing smoothly around the grand piano while gentle golden light motes float through warm cedar hall shadows, deep emotional stillness, completely locked static camera, no sudden cuts, no text.',
      },
    ],
  },
  'mountaineering-determination-chronicle': {
    frames: [
      {
        id: 'f1',
        fromLine: 0,
        caption: '暴雪进山',
        prompt:
          'Dramatic wintry Japanese Northern Alps snow ridge engulfed in pale slate-blue whiteout blizzard mist, three bundled alpine team members in bright terracotta and indigo winter parkas trudging resolutely single-file up a steep windswept ridge.',
        motionPrompt:
          'Gentle seamless ambient animation of this exact watercolor alpine blizzard scene: fine crystalline snow gusts sweeping diagonally across the icy ridge while blizzard mist swirls smoothly around the bundled climbers, completely locked static camera, tense majestic stillness, no sudden cuts, no text.',
      },
      {
        id: 'f2',
        fromLine: 2,
        caption: '冰封抢修',
        prompt:
          'Exposed mountain crest weather observation mast heavily encrusted with sculpted white rime ice in blowing snow, two snow-dusted alpine team members crouched beside an icy metallic tripod working patiently despite fierce cold.',
        motionPrompt:
          'Gentle seamless ambient animation of this exact watercolor frozen weather station scene: crisp spindrift snow blowing swiftly past rime-crusted steel struts and swirling pale grey storm clouds behind the exposed summit crest, completely locked static camera, no sudden cuts, no text.',
      },
      {
        id: 'f3',
        fromLine: 4,
        caption: '风雪校准',
        prompt:
          'Tense twilight blizzard around a snow-caked alpine weather instrument dome, close atmospheric composition of heavy winter-gloved hands carefully adjusting matte metallic dials lit solely by a focused warm amber headlamp cone amidst fierce blowing snow, zero labels or numbers.',
        motionPrompt:
          'Gentle seamless ambient animation of this exact watercolor twilight headlamp calibration scene: blowing snowflakes glittering sharply through the warm amber headlamp beam against deep twilight slate storm clouds while gloved hands remain steady, completely locked static camera, no sudden cuts, no text.',
      },
      {
        id: 'f4',
        fromLine: 5,
        caption: '破晓凯旋',
        prompt:
          'Breathtaking crisp rose-and-gold alpine sunrise breaking across jagged snow-blanketed Northern Alps peaks as storm clouds part smoothly below, snow-covered climbers standing calmly in warm first sunlight beside the cleared observation mast.',
        motionPrompt:
          'Gentle seamless ambient animation of this exact watercolor alpine sunrise triumph scene: warm rose-gold dawn sunlight glowing gently across snow-draped jagged ridges while soft valley clouds glide lazily far below in crisp mountain stillness, completely locked static camera, no sudden cuts, no text.',
      },
    ],
  },
  'sento-rules-ticket-towel': {
    frames: [
      {
        id: 'f1',
        fromLine: 0,
        caption: '暖帘玄关',
        prompt:
          'Warm inviting wooden entrance foyer of a traditional neighborhood Tokyo sento bathhouse, polished hinoki shoe cubbies with wooden pegs, clean solid indigo fabric noren doorway curtain with completely plain unpatterned dye and zero lettering or crests, warm welcoming amber glow.',
        motionPrompt:
          'Gentle seamless ambient animation of this exact watercolor sento foyer scene: the plain solid indigo fabric noren curtain swaying very lightly in a soft draft while warm interior amber light glows warmly across polished hinoki floors, completely locked static camera, no sudden cuts, no text.',
      },
      {
        id: 'f2',
        fromLine: 1,
        caption: '番台购票',
        prompt:
          'Cozy classic wooden sento reception counter inside a warm cedar entryway, smiling elderly bathhouse attendant sitting cheerfully beside neatly stacked folded white cotton towels and a small wooden lacquer tray with clean blank brass tokens.',
        motionPrompt:
          'Gentle seamless ambient animation of this exact watercolor sento reception scene: warm amber ceiling light shimmering softly across polished cedar woodwork and stacked white cotton towels while soft steam mist drifts faintly from the inner doorway, completely locked static camera, no sudden cuts, no text.',
      },
      {
        id: 'f3',
        fromLine: 3,
        caption: '富士浴池',
        prompt:
          'Serene completely empty vintage Japanese sento tiled bath hall featuring a hand-painted blue-and-white Mount Fuji mosaic mural across the far wall, clear turquoise hot water steaming gently in soft sunbeams, neat wooden washing stools and pale cypress buckets along white tiles.',
        motionPrompt:
          'Gentle seamless ambient animation of this exact watercolor sento Mount Fuji bath hall scene: soft white bath steam rising lazily from the calm turquoise pool across sunlit morning rays while gentle water ripples shimmer softly beneath the mosaic mural, completely locked static camera, serene empty stillness, no text.',
      },
      {
        id: 'f4',
        fromLine: 5,
        caption: '清爽更衣室',
        prompt:
          'Calm warmly lit natural cedar changing room corner inside a spotless neighborhood sento, rows of clean empty wood lockers with plain key bracelets, warm woven bamboo clothes baskets on tatami bench, diffused frosted window light, zero clocks or wall posters.',
        motionPrompt:
          'Gentle seamless ambient animation of this exact watercolor sento changing room scene: soft warm sunlight filtering calmly through high frosted glass onto polished tatami and natural cedar wood grain with faint relaxing steam haze, completely locked static camera, tranquil stillness, no sudden cuts, no text.',
      },
    ],
  },
  'flower-shop-bouquet-delivery': {
    frames: [
      {
        id: 'f1',
        fromLine: 0,
        caption: '晴光花房',
        prompt:
          'Sunlit neighborhood botanical corner flower shop in Tokyo, rustic timber shelves and zinc buckets overflowing with soft pastel seasonal blooms, blush roses, pink gerbera daisies, and silver-green eucalyptus leaves bathed in warm morning sunbeams.',
        motionPrompt:
          'Gentle seamless ambient animation of this exact watercolor botanical flower shop scene: warm morning sunbeams drifting subtly with golden air dust across lush buckets of pink gerberas, roses, and fresh eucalyptus leaves trembling lightly, completely locked static camera, serene joyful stillness, no sudden cuts, no text.',
      },
      {
        id: 'f2',
        fromLine: 1,
        caption: '选花搭配',
        prompt:
          'Across a warm sunlit oak florist workbench, a gentle smiling Japanese florist in a sage linen apron thoughtfully holding fresh soft pink gerbera daisies alongside pale peach garden roses with sheer cream wrapping paper.',
        motionPrompt:
          'Gentle seamless ambient animation of this exact watercolor florist workbench scene: dappled morning window sunlight shimmering gently across fresh dewy rose petals and soft sage apron linen while tiny dust motes float calmly in warm shop air, completely locked static camera, no sudden cuts, no text.',
      },
      {
        id: 'f3',
        fromLine: 4,
        caption: '温柔束就',
        prompt:
          'Atmospheric medium close-up of a freshly tied hand-wrapped bouquet of blush pink gerbera daisies, cream roses, and delicate baby’s breath cradled in textured kraft and sage linen paper with a trailing satin ribbon on a sunlit cedar table.',
        motionPrompt:
          'Gentle seamless ambient animation of this exact watercolor floral bouquet still life: warm dappled window sunlight drifting gently over soft pink gerbera petals and the satin ribbon tail barely trembling in soft shop breeze, completely locked static camera, tender stillness, no sudden cuts, no text.',
      },
      {
        id: 'f4',
        fromLine: 5,
        caption: '寄语配送',
        prompt:
          'Cozy oak florist wrapping desk featuring the wrapped pink-and-cream floral bouquet resting beside a pristine unblemished blank cream linen card envelope and a slender vintage brass pen in warm afternoon sunbeams, strictly zero handwriting or stamps.',
        motionPrompt:
          'Gentle seamless ambient animation of this exact watercolor gift card and bouquet desk scene: warm amber afternoon sunlight shifting softly across the blank cream envelope, brass pen gleam, and fresh flower petals with peaceful unhurried stillness, completely locked static camera, no sudden cuts, no text.',
      },
    ],
  },
  'spring-hanami-planning-chat': {
    frames: [
      {
        id: 'f1',
        fromLine: 0,
        caption: '初春暖意',
        prompt:
          'Bright crisp spring afternoon along a quiet Tokyo tree-lined street, two cheerful colleagues in light trench coats strolling joyfully beneath overhanging cherry blossom branches studded with swelling pale pink buds catching golden sunlight.',
        motionPrompt:
          'Gentle seamless ambient animation of this exact watercolor spring street scene: mild breeze lightly swaying cherry twigs studded with pink buds while warm afternoon sunbeams filter calmly across quiet pavement, completely locked static camera, hopeful buoyant stillness, no sudden cuts, no text.',
      },
      {
        id: 'f2',
        fromLine: 2,
        caption: '樱雪河岸',
        prompt:
          'Sweeping luminous view along a sparkling Japanese riverbank promenade framed by arching full-bloom pale pink sakura canopies, delicate cherry blossom petals drifting across sunny blue sky and shimmering turquoise river water like spring snow.',
        motionPrompt:
          'Gentle seamless ambient animation of this exact watercolor sakura riverbank scene: dozens of delicate pale pink cherry blossom petals drifting slowly downward over shimmering sunlit river ripples while blossoming boughs sway softly in spring wind, completely locked static camera, poetic peaceful motion, no sudden cuts, no text.',
      },
      {
        id: 'f3',
        fromLine: 4,
        caption: '花下占位',
        prompt:
          'Sunny green grassy riverside bank dappled beneath low arching pale pink cherry blossom boughs, an indigo-and-cream woven picnic mat neatly spread under a blossoming cherry trunk waiting peacefully in warm morning light.',
        motionPrompt:
          'Gentle seamless ambient animation of this exact watercolor riverside picnic spot scene: dappled sunlight shadows from sakura blossoms swaying softly across the woven mat and green grass while stray pink petals flutter quietly down, completely locked static camera, no sudden cuts, no text.',
      },
      {
        id: 'f4',
        fromLine: 6,
        caption: '春日野餐',
        prompt:
          'Cheerful sunlit woven picnic blanket spread under full-bloom pink sakura trees overlooking the gentle river, rustic wooden multi-tier bento box filled with colorful seasonal dishes, ceramic tea cups, and thermos resting in dappled petal light.',
        motionPrompt:
          'Gentle seamless ambient animation of this exact watercolor spring hanami picnic scene: delicate pink cherry petals drifting slowly onto sunlit grass beside warm tea cups with subtle rising wisps of steam while soft spring breeze sways background blossoms, completely locked static camera, no sudden cuts, no text.',
      },
    ],
  },
  'family-business-succession-talk': {
    frames: [
      {
        id: 'f1',
        fromLine: 0,
        caption: '晨光备料',
        prompt:
          'Quiet early dawn inside a weathered heritage Japanese wagashi sweet shop kitchen, soft pale morning mist through frosted sliding glass illuminating steaming bamboo baskets, copper bean-paste kettles, and an elderly father craftsman in an indigo apron working earnestly.',
        motionPrompt:
          'Gentle seamless ambient animation of this exact watercolor dawn wagashi kitchen scene: soft white steam rising smoothly from bamboo steaming baskets into crisp morning light rays filtering across copper pots while the elder artisan works calmly, completely locked static camera, reverent quiet stillness, no sudden cuts, no text.',
      },
      {
        id: 'f2',
        fromLine: 2,
        caption: '父子深谈',
        prompt:
          'Warm mid-morning sunlight slanting through lattice shoji doors into the back parlor of a traditional Japanese sweet shop, father in indigo workwear and adult child in neat casual coat standing in earnest heartfelt conversation near dark cedar shelves holding plain unadorned wooden sweet molds.',
        motionPrompt:
          'Gentle seamless ambient animation of this exact watercolor heartfelt family conversation scene: warm sunbeams drifting softly across polished wooden floorboards and fine floating dust motes between father and child in calm emotional stillness, completely locked static camera, no sudden cuts, no text.',
      },
      {
        id: 'f3',
        fromLine: 4,
        caption: '守艺焕新',
        prompt:
          'Edge-to-edge full-bleed tabletop photograph-style watercolor filling the entire 16:9 frame corner-to-corner with dark grained walnut table wood extending off all four edges (zero outer wall, zero white margin): graceful arrangement of contemporary matte ceramic stoneware dishes holding delicate pale pink sakura-shaped wagashi sweets and smooth matcha moss confections catching soft natural window light.',
        motionPrompt:
          'Gentle seamless ambient animation of this exact watercolor artisan wagashi display scene: soft warm window light glistening gently across delicate handcrafted sweet textures and matte ceramic stoneware glazes in serene minimalist stillness, completely locked static camera, no sudden cuts, no text.',
      },
      {
        id: 'f4',
        fromLine: 7,
        caption: '围桌团子茶',
        prompt:
          'Heartwarming late afternoon family scene around a low round cedar chabudai table in a cozy tatami room, warm steam curling up from freshly toasted glossy mitarashi dango skewers on a ceramic dish beside jade green tea cups in soft amber light.',
        motionPrompt:
          'Gentle seamless ambient animation of this exact watercolor cozy tatami tea scene: gentle translucent steam wisps rising softly from freshly toasted dango skewers and warm green tea cups in calm glowing amber late-afternoon light, completely locked static camera, warm reconciled stillness, no sudden cuts, no text.',
      },
    ],
  },
  'weekend-travel-chat-friend': {
    frames: [
      {
        id: 'f1',
        fromLine: 0,
        caption: '窗边叙游',
        prompt:
          'Sunlit cozy Tokyo corner cafe table beside open street-view window, two happy young friends smiling across glasses of iced coffee and pastry plates in warm weekend sunlight sharing lively travel stories.',
        motionPrompt:
          'Gentle seamless ambient animation of this exact watercolor weekend cafe chat scene: gentle outdoor tree-leaf shadows swaying softly across the oak cafe table and iced coffee glasses sparkling subtly in warm morning sunshine, completely locked static camera, cheerful relaxed stillness, no sudden cuts, no text.',
      },
      {
        id: 'f2',
        fromLine: 2,
        caption: '镰仓古寺',
        prompt:
          'Peaceful sun-dappled stone staircase ascending into a historic Kamakura Zen mountain temple, mossy stone lanterns, soaring cedar trunks, and graceful curving dark-tiled wooden temple gate roofs in fresh bright morning light, zero wooden plaques or inscriptions.',
        motionPrompt:
          'Gentle seamless ambient animation of this exact watercolor Kamakura temple stairway scene: dappled sunlight shadows from high cedar leaves dancing quietly along mossy stone steps and weathered lantern stone in serene morning stillness, completely locked static camera, no sudden cuts, no text.',
      },
      {
        id: 'f3',
        fromLine: 4,
        caption: '江之电看海',
        prompt:
          'Edge-to-edge full-bleed landscape painting reaching every corner of the 16:9 canvas with zero white margin, zero border, and zero postcard frame: a nostalgic forest-green-and-cream Enoden seaside tram gliding along a coastal cliffside track right beside sparkling turquoise Sagami Bay waves and distant Enoshima silhouette under bright pastel blue coastal sky and sunlit palms.',
        motionPrompt:
          'Gentle seamless ambient animation of this exact watercolor Shonan Enoden coastal view: gentle turquoise ocean waves twinkling and rolling steadily toward the shore beneath pale coastal clouds while roadside palms sway softly beside the retro tram, completely locked static camera, nostalgic calm motion, no sudden cuts, no text.',
      },
      {
        id: 'f4',
        fromLine: 5,
        caption: '湘南暮色',
        prompt:
          'Edge-to-edge full-bleed dusk view extending continuously to all four borders with zero white margin, zero border, and zero vignette: golden late-afternoon sunset clouds filling the upper sky, quiet dark-tiled Kamakura backstreet rooftops and glowing warm amber cafe windows flanking left and right edges along a gentle stone lane sloping down toward the shimmering Shonan sea horizon, strictly zero signs.',
        motionPrompt:
          'Gentle seamless ambient animation of this exact watercolor Kamakura golden dusk scene: warm amber sunset clouds softening across distant sea horizons while quiet cafe window glow shimmers gently along empty dusk rooftops, completely locked static camera, peaceful unhurried stillness, no sudden cuts, no text.',
      },
    ],
  },
  'seasonal-tourism-and-regional-economy': {
    frames: [
      {
        id: 'f1',
        fromLine: 0,
        caption: '高原初夏',
        prompt:
          'Edge-to-edge full-bleed landscape extending off all four borders with zero white margin: crisp pale cerulean morning sky filling top edge, emerald green wildflower meadow filling bottom edge completely, sunlit Japanese highland wooden hot spring inns nestled amidst cedar groves and drifting valley mist beneath tall distant mountains.',
        motionPrompt:
          'Gentle seamless ambient animation of this exact watercolor highland resort town scene: light early-summer valley mist drifting slowly above wooden lodge eaves while alpine meadow grasses sway softly beneath distant peaks, completely locked static camera, serene refreshing stillness, no sudden cuts, no text.',
      },
      {
        id: 'f2',
        fromLine: 1,
        caption: '细意款待',
        prompt:
          'Warm sunlit cedar porch of a welcoming highland inn overlooking emerald pine gardens, attentive smiling Japanese inn attendant placing fresh seasonal mountain vegetable dishes and porcelain tea cups on a polished timber tray.',
        motionPrompt:
          'Gentle seamless ambient animation of this exact watercolor highland inn hospitality scene: delicate translucent steam rising softly from warm tea cups on the polished cedar tray while pine garden shadows sway gently across veranda wood, completely locked static camera, no sudden cuts, no text.',
      },
      {
        id: 'f3',
        fromLine: 3,
        caption: '风土之旅',
        prompt:
          'Unhurried sunlit stone path winding past moss gardens and a quiet rural cedar folk workshop in the highland valley, two relaxed travelers pausing peacefully to admire traditional hand-carved timber eaves and mountain greenery.',
        motionPrompt:
          'Gentle seamless ambient animation of this exact watercolor highland cultural walk scene: dappled tree leaf shadows dancing lightly across mossy garden stones while mountain breeze stirs overhanging cedar branches in quiet harmony, completely locked static camera, no sudden cuts, no text.',
      },
      {
        id: 'f4',
        fromLine: 5,
        caption: '长青之景',
        prompt:
          'Distinctly new golden late-afternoon composition filling every corner edge-to-edge with zero white margin (different viewpoint from a scenic wooden hillside overlook): sparkling clear highland mountain river winding smoothly down a forested emerald valley floor bathed in warm amber sunset sunbeams beneath soft apricot clouds.',
        motionPrompt:
          'Gentle seamless ambient animation of this exact watercolor unspoiled highland vista: clear winding stream shimmering softly in warm late-afternoon light while distant hillside treetops sway gently beneath drifting pastel clouds, completely locked static camera, timeless tranquil mood, no sudden cuts, no text.',
      },
    ],
  },
  'city-cycling-commute-trend': {
    frames: [
      {
        id: 'f1',
        fromLine: 0,
        caption: '晨光骑行道',
        prompt:
          'Fresh bright morning along a tidy modern Japanese city avenue lined with ginkgo trees, clean riverside bike lane stretching into the distance with neat sheltered bicycle parking racks beside urban buildings in crisp morning sun, zero street signs.',
        motionPrompt:
          'Gentle seamless ambient animation of this exact watercolor morning city bike lane scene: bright morning sunbeams shimmering softly along smooth pavement and neat bike racks while ginkgo leaves tremble lightly in fresh morning air, completely locked static camera, energetic calm stillness, no sudden cuts, no text.',
      },
      {
        id: 'f2',
        fromLine: 2,
        caption: '迎坡而上',
        prompt:
          'Gentle sunlit residential slope in a leafy Tokyo neighborhood at morning, a young Japanese commuter in smart casual coat and clean helmet pedaling steadily uphill on a classic olive-green city bicycle with warm sunlight catching the trees.',
        motionPrompt:
          'Gentle seamless ambient animation of this exact watercolor sunlit uphill cycling scene: warm morning dappled sunlight filtering gently through leafy street trees while breeze ripples lightly through roadside greenery, completely locked static camera, steady uplifting stillness, no sudden cuts, no text.',
      },
      {
        id: 'f3',
        fromLine: 4,
        caption: '川风拂面',
        prompt:
          'Wide joyful perspective along a sunny Japanese riverside cycling trail bordered by soft green embankments, shimmering blue river water, gentle blooming riverside grasses, and distant city skyline under breezy morning sky as commuters ride peacefully.',
        motionPrompt:
          'Gentle seamless ambient animation of this exact watercolor riverside cycling path scene: sparkling turquoise river ripples flowing steadily beside swaying emerald embankment grasses and soft morning clouds drifting gently overhead, completely locked static camera, refreshing calm motion, no sudden cuts, no text.',
      },
      {
        id: 'f4',
        fromLine: 5,
        caption: '都市骑韵',
        prompt:
          'Harmonious late-afternoon golden sunbeams spilling across a wide clean boulevard shared gracefully by pedestrians on stone sidewalks and cyclists gliding cleanly along tree-shaded dedicated bike lanes toward glowing city roofs.',
        motionPrompt:
          'Gentle seamless ambient animation of this exact watercolor harmonious city boulevard scene: warm golden afternoon sunbeams glowing gently along tree-shaded bike lanes while golden street leaves sway subtly in calm urban breeze, completely locked static camera, no sudden cuts, no text.',
      },
    ],
  },
  'first-solo-living-lessons': {
    frames: [
      {
        id: 'f1',
        fromLine: 0,
        caption: '独居新居',
        prompt:
          'Bright sunlit small Japanese one-room apartment in spring morning light, fresh cedar flooring, unpacked cardboard moving boxes resting neatly beside wide balcony glass overlooking cherry trees outside, fresh hopeful feeling.',
        motionPrompt:
          'Gentle seamless ambient animation of this exact watercolor sunny first apartment scene: warm spring sunlight and faint cherry petal breezes drifting past wide open balcony glass across fresh timber floors, completely locked static camera, hopeful quiet stillness, no sudden cuts, no text.',
      },
      {
        id: 'f2',
        fromLine: 2,
        caption: '月底算账',
        prompt:
          'Evening inside the cozy compact Japanese studio desk illuminated by a warm amber desk lamp, neat dark wooden notebook, small silver calculator, folded blank cream paper receipts, and a steaming ceramic mug of barley tea, strictly zero readable text or numbers.',
        motionPrompt:
          'Gentle seamless ambient animation of this exact watercolor solo desk evening scene: delicate faint steam rising softly from the warm mug beside the glowing amber desk lamp while calm evening shadows hold cozy stillness, completely locked static camera, no sudden cuts, no text.',
      },
      {
        id: 'f3',
        fromLine: 3,
        caption: '晒衣晨风',
        prompt:
          'Edge-to-edge full-bleed view extending continuously to all four borders with zero white margin: looking across a bright sunlit Tokyo apartment veranda filled corner-to-corner with pale azure morning sky above, crisp swaying white cotton towels and light pastel shirts on a laundry pole, and warm sunlit neighborhood tiled rooftops extending to every edge.',
        motionPrompt:
          'Gentle seamless ambient animation of this exact watercolor sunny balcony laundry scene: crisp clean cotton towels and light shirts swaying smoothly in warm morning breeze above sunlit neighborhood rooftops, completely locked static camera, fresh comforting motion, no sudden cuts, no text.',
      },
      {
        id: 'f4',
        fromLine: 5,
        caption: '温暖晚炊',
        prompt:
          'Cozy tiny Japanese studio kitchen counter glowing warmly at twilight dusk, simmering earthenware pot of homemade curry on a clean stove beside freshly sliced colorful vegetables on a hinoki cutting board and a set dinner tray.',
        motionPrompt:
          'Gentle seamless ambient animation of this exact watercolor cozy studio dinner scene: delicate warm wisps of savory curry steam curling slowly up from the simmering pot beneath warm kitchen lamp glow, completely locked static camera, proud comforting stillness, no sudden cuts, no text.',
      },
    ],
  },
  'craft-coffee-brand-evolution': {
    frames: [
      {
        id: 'f1',
        fromLine: 0,
        caption: '四十年老店',
        prompt:
          'Timeless corner brick-and-cedar specialty coffee shop in front of a quiet Japanese town square bathed in warm morning sun, polished oak facade, glowing warm interior amber lights visible through wide glass panes, zero signs or logos.',
        motionPrompt:
          'Gentle seamless ambient animation of this exact watercolor heritage coffee shop exterior: warm morning sunlight shifting subtly across dark cedar paneling and reflecting softly in tall shop glass panes with unhurried stillness, completely locked static camera, no sudden cuts, no text.',
      },
      {
        id: 'f2',
        fromLine: 2,
        caption: '甄选封存',
        prompt:
          'Edge-to-edge full-bleed cozy coffee shop interior reaching every corner with zero white margin: rich dark oak bar tabletop filling the lower half, glowing warm timber display shelves and tall sunlit mullioned shop glass filling the entire background behind freshly roasted coffee beans in a wooden scoop and textured unprinted cream and terracotta craft pouches.',
        motionPrompt:
          'Gentle seamless ambient animation of this exact watercolor craft coffee bar still life: warm shop window sunbeams drifting gently across rich dark roasted coffee beans and textured blank linen pouches while fine air motes float calmly, completely locked static camera, no sudden cuts, no text.',
      },
      {
        id: 'f3',
        fromLine: 4,
        caption: '自家烘焙',
        prompt:
          'Rich atmospheric interior of the vintage coffee roastery room, a gleaming cast-iron and brass drum coffee roaster glowing softly amidst dark timber shelves of burlap sacks while an artisan roaster watches bean color patiently.',
        motionPrompt:
          'Gentle seamless ambient animation of this exact watercolor coffee roastery scene: subtle warm heat shimmer rising above the cast-iron brass roaster drum and fine golden dust motes drifting softly in warm amber studio light, completely locked static camera, focused stillness, no sudden cuts, no text.',
      },
      {
        id: 'f4',
        fromLine: 5,
        caption: '常客温度',
        prompt:
          'Cozy amber-lit mahogany coffee counter where regular local customers sit comfortably chatting quietly as the veteran barista pours silky steaming hand-drip coffee from a copper gooseneck kettle into thick porcelain cups.',
        motionPrompt:
          'Gentle seamless ambient animation of this exact watercolor coffee counter homecoming scene: delicate steaming hot pour-over coffee pouring smoothly under warm amber pendant lamps while regulars rest in quiet neighborhood warmth, completely locked static camera, no sudden cuts, no text.',
      },
    ],
  },
  'ramen-shop-custom-order': {
    frames: [
      {
        id: 'f1',
        fromLine: 0,
        caption: '暖气面馆',
        prompt:
          'Cozy authentic wooden Japanese ramen shop counter bathed in warm amber pendant light, towering clouds of fragrant kitchen steam curling over gleaming brass soup pots behind the dark cypress counter while a cheerful chef greets at the kitchen edge, strictly zero hanging banners or text menus.',
        motionPrompt:
          'Gentle seamless ambient animation of this exact watercolor ramen counter scene: fragrant translucent broth steam billowing softly behind the cypress bar beneath glowing warm amber lamps, completely locked static camera, appetizing cozy stillness, no sudden cuts, no text.',
      },
      {
        id: 'f2',
        fromLine: 1,
        caption: '定制面汤',
        prompt:
          'Atmospheric close-up over a polished wooden ramen counter showing a master ramen chef in crisp black apron pouring rich creamy golden broth cleanly into a hand-thrown stoneware bowl over firm wavy noodles, strictly no green onions or scallions anywhere nearby.',
        motionPrompt:
          'Gentle seamless ambient animation of this exact watercolor ramen kitchen craft scene: warm soup steam curling upward from the stoneware bowl under warm counter lamps while rich broth shimmers softly, completely locked static camera, no sudden cuts, no text.',
      },
      {
        id: 'f3',
        fromLine: 3,
        caption: '溏心好蛋',
        prompt:
          'Mouthwatering close editorial view filling the warm oak ramen counter corner-to-corner: steaming ceramic bowl of clear rich golden-brown tonkotsu soy broth topped ONLY with golden wheat noodles, thick seared pink-brown chashu pork slices, tan bamboo shoots, black nori seaweed sheet, and a halved jammy amber soft-boiled egg (clean amber broth and tan toppings only, zero vegetables or herbs on top).',
        motionPrompt:
          'Gentle seamless ambient animation of this exact watercolor ajitama ramen bowl scene: delicate wisps of hot savory broth steam rising smoothly above the steaming stoneware bowl while glossy amber soup shimmers softly under warm lamp glow, completely locked static camera, no sudden cuts, no text.',
      },
      {
        id: 'f4',
        fromLine: 5,
        caption: '贴心纸围裙',
        prompt:
          'Warm hospitable counter seat view at the wooden ramen shop extending to all four edges: steaming ceramic bowl filled solely with clear amber broth, wheat noodles, tan chashu pork slices, black nori sheet, and halved soft-boiled egg beside lacquered chopsticks, white porcelain spoon, cold water glass, and folded crisp white paper bib.',
        motionPrompt:
          'Gentle seamless ambient animation of this exact watercolor counter dining scene: gentle warm wisps of steam rising softly from the noodle bowl beside crisp paper bib and shimmering chilled water glass in cozy lamp light, completely locked static camera, no sudden cuts, no text.',
      },
    ],
  },
  'gourmet-critic-izakaya-tasting': {
    frames: [
      {
        id: 'f1',
        fromLine: 0,
        caption: '备前雅酌',
        prompt:
          'Intimate moody cypress counter inside a discreet back-alley traditional Tokyo izakaya, warm dark wood grain illuminated softly by amber sconces, rustic unglazed Bizen pottery sake carafe and matched cup beside a delicate seasonal ceramic appetizer dish on black lacquer, strictly zero menu slips or lanterns.',
        motionPrompt:
          'Gentle seamless ambient animation of this exact watercolor intimate izakaya counter scene: subtle warm amber lamp highlights shimmering gently on clear sake surface and glossy ceramic glazes in serene unhurried twilight quiet, completely locked static camera, no sudden cuts, no text.',
      },
      {
        id: 'f2',
        fromLine: 2,
        caption: '三十载刀工',
        prompt:
          'Across the softly lit hinoki wood counter, a dignified seasoned Japanese master chef in crisp dark samue silently slicing pristine seasonal silver fish sashimi with serene thirty-year precision while two appreciative guests watch in quiet admiration.',
        motionPrompt:
          'Gentle seamless ambient animation of this exact watercolor master itamae counter scene: warm ambient overhead pendant lighting casting steady peaceful highlights across pale hinoki counter grain and gleaming steel knife blade in reverent quiet focus, completely locked static camera, no sudden cuts, no text.',
      },
      {
        id: 'f3',
        fromLine: 5,
        caption: '砂锅收尾',
        prompt:
          'Luxurious rustic ceramic donabe earthen pot steaming gently on a dark wooden izakaya counter with its lid lifted beside glistening seasonal autumn rice topped with golden mushrooms, grilled fish fillets, and rustic stoneware bowls glowing in warm candlelight amber.',
        motionPrompt:
          'Gentle seamless ambient animation of this exact watercolor steaming claypot rice feast: rich wisps of savory steam rising softly from the open earthen donabe pot under warm intimate amber dining lights, completely locked static camera, cozy epicurean stillness, no sudden cuts, no text.',
      },
      {
        id: 'f4',
        fromLine: 7,
        caption: '秋酿再约',
        prompt:
          'Warm convivial night view across the dark cypress counter inside the traditional izakaya: two expressive smiling Japanese friends—a young man in charcoal jacket and a young woman in warm mustard sweater with clear cheerful eyes, smile, and facial features—gently clinking rustic pottery sake cups beside handmade stoneware plates and red autumn maple leaf garnish under glowing amber lights.',
        motionPrompt:
          'Gentle seamless ambient animation of this exact watercolor late-evening sake toast scene: warm amber lamp reflections flickering softly across clear sake ripples and rustic Bizen pottery textures in cozy quiet camaraderie, completely locked static camera, no sudden cuts, no text.',
      },
    ],
  },
  'glamping-holiday-chat-friend': {
    frames: [
      {
        id: 'f1',
        fromLine: 0,
        caption: '林间闲聊',
        prompt:
          'Bright sunny weekend neighborhood cafe patio under leafy green trees, two cheerful young Japanese friends chatting animatedly over wooden table coffees planning a holiday outdoor getaway, dappled noon sunshine.',
        motionPrompt:
          'Gentle seamless ambient animation of this exact watercolor sunny patio chat scene: dappled green tree-leaf shadows swaying softly across the oak patio table while sunlit dust motes drift in cheerful outdoor warmth, completely locked static camera, no sudden cuts, no text.',
      },
      {
        id: 'f2',
        fromLine: 1,
        caption: '溪畔营地',
        prompt:
          'Idyllic sunny cedar forest glamping sanctuary beside a clear sparkling mountain stream, cream canvas bell tents pitched neatly on raised timber decks framed by lush green pines and gentle morning mist drifting across clear creek shallows.',
        motionPrompt:
          'Gentle seamless ambient animation of this exact watercolor forest glamping sanctuary: crystal clear creek ripples sparkling peacefully beside tall pines while warm morning sunbeams drift across canvas tents and timber decks, completely locked static camera, serene vacation stillness, no sudden cuts, no text.',
      },
      {
        id: 'f3',
        fromLine: 3,
        caption: '奢享烧烤',
        prompt:
          'Inviting wooden glamping terrace deck bathed in warm golden afternoon light, ready-to-cook charcoal tabletop grill with glowing embers, fresh colorful vegetables and skewers on stoneware platters, canvas director chairs, and lantern glow with zero effort needed.',
        motionPrompt:
          'Gentle seamless ambient animation of this exact watercolor glamping barbecue terrace: faint aromatic wisps of warm charcoal smoke rising gracefully above glowing embers while soft dappled forest light shimmers over timber decking, completely locked static camera, no sudden cuts, no text.',
      },
      {
        id: 'f4',
        fromLine: 5,
        caption: '营火夜盼',
        prompt:
          'Magical indigo twilight around cozy glowing canvas glamping tents strung with warm bare Edison fairy bulbs beneath dark starry pines, glowing amber tent interiors and quiet riverside campfire embers promising an excited early-morning fishing trip.',
        motionPrompt:
          'Gentle seamless ambient animation of this exact watercolor twilight glamping camp: warm string bulbs and golden canvas tent interiors glowing gently while tiny warm campfire sparks drift softly upward into deep starry twilight air, completely locked static camera, no sudden cuts, no text.',
      },
    ],
  },
  'bakery-cafe-fresh-bread-order': {
    frames: [
      {
        id: 'f1',
        fromLine: 0,
        caption: '可颂出炉',
        prompt:
          'Warm sunlit artisan Japanese neighborhood bakery cafe counter at morning, friendly aproned baker carrying an iron baking tray heaped with gleaming golden flaky croissants steaming faintly out from warm brick ovens behind oak glass cases, strictly zero price cards or labels.',
        motionPrompt:
          'Gentle seamless ambient animation of this exact watercolor morning bakery croissant scene: delicate faint golden warmth and steam rising softly off freshly baked flaky croissants beneath warm shop morning rays, completely locked static camera, appetizing stillness, no sudden cuts, no text.',
      },
      {
        id: 'f2',
        fromLine: 2,
        caption: '咖啡配包',
        prompt:
          'Cozy sun-dappled oak cafe table inside the corner bakery overlooking street greenery through bright glass panes, a flaky golden croissant on a matte cream ceramic plate beside a steaming porcelain mug of black coffee.',
        motionPrompt:
          'Gentle seamless ambient animation of this exact watercolor bakery cafe breakfast scene: gentle warm wisps of coffee steam curling upward beside golden dappled sunlight shifting softly across flaky croissant layers, completely locked static camera, no sudden cuts, no text.',
      },
      {
        id: 'f3',
        fromLine: 5,
        caption: '烤箱复脆',
        prompt:
          'Warm cozy home morning kitchen counter scene bathed in gentle sunshine, a sleek retro cream-and-wood mini toaster oven glowing softly amber inside as a flaky golden croissant warms to crisp perfection on the wire rack beside a small linen cloth.',
        motionPrompt:
          'Gentle seamless ambient animation of this exact watercolor home toaster oven scene: warm amber heating element glow flickering gently inside the mini glass oven door while sunlit kitchen motes drift peacefully through morning light, completely locked static camera, no sudden cuts, no text.',
      },
      {
        id: 'f4',
        fromLine: 6,
        caption: '红豆包出炉',
        prompt:
          'Warm mid-morning sunlight flooding the bakery timber rack packed with plump round golden-glazed anpan sweet buns dusted delicately with black sesame on fresh linen parchment, unlettered plain kraft gift paper bag waiting beside oak tongs.',
        motionPrompt:
          'Gentle seamless ambient animation of this exact watercolor freshly baked anpan scene: faint gentle baking warmth rising softly off gleaming golden-crust sweet buns in sunlit oak rack shelves with tranquil morning calm, completely locked static camera, no sudden cuts, no text.',
      },
    ],
  },
  'stage-actor-backstage-rehearsal': {
    frames: [
      {
        id: 'f1',
        fromLine: 0,
        caption: '后台开嗓',
        prompt:
          'Intimate moody small-theater backstage dressing room glowing with warm round tungsten mirror bulbs, two young Japanese stage actors in period rehearsal attire beside hanging velvet costumes and wooden makeup shelves, one smiling warmly while the other practices vocal expressions.',
        motionPrompt:
          'Gentle seamless ambient animation of this exact watercolor theater dressing room scene: warm round dressing mirror bulbs glowing softly across dark timber shelves and hanging costumes while fine dust motes float calmly in backstage air, completely locked static camera, no sudden cuts, no text.',
      },
      {
        id: 'f2',
        fromLine: 2,
        caption: '对词凝神',
        prompt:
          'Compact quiet backstage wing corridor dimly lit in warm blue-and-amber work lights, both actors standing earnestly side by side holding plain blank cream paper scripts calmly rehearsing eye contact and final cues before curtain.',
        motionPrompt:
          'Gentle seamless ambient animation of this exact watercolor backstage cue rehearsal scene: subtle warm amber corridor lamp shimmer across blank cream script pages and dramatic deep theater wing shadows in tense focused stillness, completely locked static camera, no sudden cuts, no text.',
      },
      {
        id: 'f3',
        fromLine: 4,
        caption: '灯光亮起',
        prompt:
          'Edge-to-edge full-bleed theatrical stage perspective filling every pixel to all four borders with zero white outer margin: heavy deep crimson velvet stage curtains filling left, right, and top outer edges completely, warm golden oak stage planks extending off the bottom edge, and bright overhead spotlight beams glowing dramatically through dark smoky stage air.',
        motionPrompt:
          'Gentle seamless ambient animation of this exact watercolor theater stage lighting moment: ethereal dust motes swirling slowly inside glowing golden volumetric spotlight beams above dark oak floorboards beside heavy crimson curtains, completely locked static camera, breathtaking anticipation, no text.',
      },
      {
        id: 'f4',
        fromLine: 7,
        caption: '铃响登台',
        prompt:
          'Inspirational medium view at the glowing theater curtain threshold: two resolute actors exchanging an encouraging fist bump in warm amber wing glow as brilliant golden stage lights shine brightly ahead just as opening bell time arrives.',
        motionPrompt:
          'Gentle seamless ambient animation of this exact watercolor curtain call threshold scene: brilliant golden stage spotlights shimmering eagerly beyond the curtain edge while subtle dust motes drift across the determined silhouettes, completely locked static camera, inspiring stillness, no sudden cuts, no text.',
      },
    ],
  },
  'vet-clinic-dog-checkup-vaccine': {
    frames: [
      {
        id: 'f1',
        fromLine: 0,
        caption: '温柔接诊',
        prompt:
          'Bright airy sunlit neighborhood Japanese veterinary clinic examination room with pale wood paneling and soft sage walls, a smiling gentle veterinarian in clean sage scrubs greeting an owner holding a calm fluffy ginger-and-cream Shiba Inu dog perched neatly on the exam table, strictly zero wall charts or text.',
        motionPrompt:
          'Gentle seamless ambient animation of this exact watercolor vet clinic greeting scene: soft warm window sunlight streaming across pale timber walls while the adorable Shiba Inu blinks calmly and tiny sunlit dust motes drift gently, completely locked static camera, reassuring calm stillness, no text.',
      },
      {
        id: 'f2',
        fromLine: 2,
        caption: '细心查耳',
        prompt:
          'Tender close interaction at the sunlit veterinary exam table: compassionate veterinarian delicately examining a cooperative ginger Shiba Inu’s upright ear with a smooth chrome otoscope while the owner softly comforts the calm dog.',
        motionPrompt:
          'Gentle seamless ambient animation of this exact watercolor gentle dog ear checkup: soft dappled morning sunlight gleaming gently on smooth chrome instruments and warm Shiba coat fur with calm unhurried breathing stillness, completely locked static camera, no sudden cuts, no text.',
      },
      {
        id: 'f3',
        fromLine: 4,
        caption: '安心备药',
        prompt:
          'Warm tidy light-oak clinic counter bathed in morning sunbeams showing a small amber glass ear-drop dropper bottle with blank white collar, tiny pastel chew tablet blister tray without printing, and a warm wooden greeting dish beside softly potted greenery.',
        motionPrompt:
          'Gentle seamless ambient animation of this exact watercolor clinic pharmacy counter still life: gentle morning sunbeams shifting slowly across amber glass bottle reflections and trembling potted leaves in calm tidy light, completely locked static camera, no sudden cuts, no text.',
      },
      {
        id: 'f4',
        fromLine: 5,
        caption: '归家静休',
        prompt:
          'Cozy afternoon sunlit tatami-and-oak Japanese living room corner where the vaccinated ginger Shiba Inu curls up peacefully sleeping on a soft indigo woven cotton dog cushion bathed in warm golden afternoon sunbeams beside a clean water bowl.',
        motionPrompt:
          'Gentle seamless ambient animation of this exact watercolor peaceful Shiba nap scene: warm golden afternoon window shadows swaying gently across the tatami floor and sleeping Shiba Inu cushion in deep cozy tranquility, completely locked static camera, no sudden cuts, no text.',
      },
    ],
  },
  'cooking-class-trial-with-friend': {
    frames: [
      {
        id: 'f1',
        fromLine: 0,
        caption: '面粉趣事',
        prompt:
          'Cheerful sunlit neighborhood cooking studio kitchen with spacious light wood island, two smiling young Japanese friends wearing linen aprons dusted playfully with puffs of white flour around mixing bowls, whisks, and egg cartons in warm daylight.',
        motionPrompt:
          'Gentle seamless ambient animation of this exact watercolor cooking class studio scene: delicate puffs of sunlit flour dust drifting slowly through bright studio window rays above mixing bowls and linen aprons, completely locked static camera, joyful playful stillness, no sudden cuts, no text.',
      },
      {
        id: 'f2',
        fromLine: 2,
        caption: '试尝松饼',
        prompt:
          'Warm appetizing close-up across the wooden cooking island: two smiling friends leaning eagerly over a matte ceramic plate stacked with fluffy golden pan-fried soufflé pancakes dusted softly with powdered sugar, butter pat melting, and tiny fresh berries.',
        motionPrompt:
          'Gentle seamless ambient animation of this exact watercolor fluffy pancake tasting scene: soft warm culinary steam rising gently off golden pancakes as golden maple shine glistens warmly under sunlit kitchen rays, completely locked static camera, no sudden cuts, no text.',
      },
      {
        id: 'f3',
        fromLine: 5,
        caption: '利落身手',
        prompt:
          'Warmly lit wooden studio cooking counter showcasing neat effortless teamwork: skilled friend cleanly lifting a golden pancake with a wooden spatula from an iron skillet while tidy ceramic bowls, butter dish, and whisk gleam neatly beside sunlit herbs.',
        motionPrompt:
          'Gentle seamless ambient animation of this exact watercolor skilled cooking demo scene: faint savory skillet warmth rising smoothly in bright window sunbeams across gleaming utensils and fresh basil leaves, completely locked static camera, no sudden cuts, no text.',
      },
      {
        id: 'f4',
        fromLine: 7,
        caption: '相约下课',
        prompt:
          'Warm golden late-afternoon sunlight spilling across the tidy clean kitchen studio island beside two happy friends wiping down spotless indigo-and-cream linen aprons with rustic bundles of fresh dry pasta ribbons resting beside sunlit glass jars hinting at their next class.',
        motionPrompt:
          'Gentle seamless ambient animation of this exact watercolor late-afternoon studio wrap-up scene: warm amber sunlight glowing peacefully across spotless wood worktops, glass jars, and dry golden pasta strands swaying softly in calm air, completely locked static camera, no sudden cuts, no text.',
      },
    ],
  },
  'hotel-checkin-luggage': {
    frames: [
      {
        id: 'f1',
        fromLine: 0,
        caption: '旅店迎宾',
        prompt:
          'Bright welcoming boutique Japanese city hotel lobby with natural oak reception desk, warm indirect architectural lighting, seasonal ikebana branch arrangement in ceramic vessel, and a traveler pulling a neat navy rolling suitcase stepping calmly up to greet polite staff, strictly zero hotel logos or signs.',
        motionPrompt:
          'Gentle seamless ambient animation of this exact watercolor boutique hotel lobby scene: warm indirect amber lobby lighting shimmering gently across smooth stone floors and pale oak woodwork while sunlit lobby glass glows peacefully, completely locked static camera, no sudden cuts, no text.',
      },
      {
        id: 'f2',
        fromLine: 2,
        caption: '寄存行李',
        prompt:
          'Neat tranquil boutique hotel concierge corner beside the oak counter: polite hotel attendant attaching a crisp blank cream luggage tag onto a navy rolling hardshell suitcase set beside a tidy wooden luggage rack.',
        motionPrompt:
          'Gentle seamless ambient animation of this exact watercolor luggage check corner scene: soft daylight reflections glimmering gently across polished oak paneling and dark terrazzo floor tiles in calm unhurried hospitality stillness, completely locked static camera, no sudden cuts, no text.',
      },
      {
        id: 'f3',
        fromLine: 4,
        caption: '轻装漫游',
        prompt:
          'Edge-to-edge full-bleed sunny street scene filling every corner continuously to all four borders with zero white paper margin and zero rectangular card frame: sunny pastel sky filling the top edge, stone-paved promenade extending off bottom edge, quiet unadorned cedar townhouses without any fabric curtains or signs flanking left and right edges as cheerful hands-free travelers with light daypacks stroll through dappled afternoon light.',
        motionPrompt:
          'Gentle seamless ambient animation of this exact watercolor afternoon sightseeing stroll scene: gentle sunlit tree-leaf shadows dancing softly across stone pavers while crisp breeze rustles roadside greenery in cheerful vacation stillness, completely locked static camera, no sudden cuts, no text.',
      },
      {
        id: 'f4',
        fromLine: 5,
        caption: '二楼晨餐',
        prompt:
          'Bright serene morning inside the second-floor boutique hotel dining room filled with crisp early sunbeams through wide city-view windows, neatly set oak tables displaying warm croissants, steaming pour-over coffee, colorful fruit bowls, and Japanese breakfast trays.',
        motionPrompt:
          'Gentle seamless ambient animation of this exact watercolor morning hotel breakfast room: warm delicate wisps of coffee and soup steam curling softly into bright sunlit window rays overlooking misty city treetops, completely locked static camera, inviting peaceful stillness, no sudden cuts, no text.',
      },
    ],
  },
  'traditional-craft-workshop-story': {
    frames: [
      {
        id: 'f1',
        fromLine: 0,
        caption: '山间工艺町',
        prompt:
          'Misty green mountain valley Japanese craft town in soft morning sunlight, traditional dark timber lacquerware workshops with tiled roofs beside a gentle mountain stream, pine and cedar hills drifting into pale mist.',
        motionPrompt:
          'Gentle seamless ambient animation of this exact watercolor misty mountain Japanese craft town scene: soft morning valley mist drifting slowly across cedar hills and dark timber eaves while gentle stream water shimmers softly, completely locked static camera, serene stillness, no sudden cuts, no text.',
      },
      {
        id: 'f2',
        fromLine: 1,
        caption: '悉心旋坯',
        prompt:
          'Warm sunlit interior of a traditional Japanese woodworking workshop: master craftsman weathered hands delicately shaping a natural raw pale-cedar wooden bowl on a wooden workbench surrounded by fine wood shavings and hand chisels.',
        motionPrompt:
          'Gentle seamless ambient animation of this exact watercolor Japanese woodworking workshop scene: fine sunlit dust motes floating softly through warm window rays above the cedar bowl and carving bench in calm focused stillness, completely locked static camera, no sudden cuts, no text.',
      },
      {
        id: 'f3',
        fromLine: 2,
        caption: '生漆润磨',
        prompt:
          'Quiet Japanese lacquer craft table bathed in soft afternoon daylight, neatly resting raw dried cedar bowls beside fine horsehair urushi brushes, smooth dark polishing stones, and deep glossy crimson-and-black freshly lacquered wooden bowls.',
        motionPrompt:
          'Gentle seamless ambient animation of this exact watercolor Japanese lacquerware workshop table scene: soft warm window daylight gleaming subtly across freshly lacquered crimson-and-black wooden bowls in patient artisan stillness, completely locked static camera, no sudden cuts, no text.',
      },
      {
        id: 'f4',
        fromLine: 4,
        caption: '手作温度',
        prompt:
          'Sunlit contemporary wooden gallery display table showcasing finished glossy obsidian-black and warm vermilion handmade Japanese lacquer bowls admired calmly beside a sprig of autumn foliage in soft natural light.',
        motionPrompt:
          'Gentle seamless ambient animation of this exact watercolor handmade lacquerware gallery display scene: gentle natural window shadows swaying almost imperceptibly across warm wood grain and luminous glossy lacquer surfaces, completely locked static camera, no sudden cuts, no text.',
      },
    ],
  },
  'digital-reading-and-paper-books': {
    frames: [
      {
        id: 'f1',
        fromLine: 0,
        caption: '电车阅读',
        prompt:
          'Young Japanese commuter seated peacefully beside a bright morning train window holding a slim frameless dark matte e-reader tablet with a soft blank warm-cream illuminated screen as blurred pastel townscapes pass outside.',
        motionPrompt:
          'Gentle seamless ambient animation of this exact watercolor morning train reading scene: soft sunlit scenery gliding gently past the commuter train window while golden morning rays flicker softly across the cabin interior, completely locked static camera, no sudden cuts, no text.',
      },
      {
        id: 'f2',
        fromLine: 1,
        caption: '随手翻阅',
        prompt:
          'Cozy sunlit Japanese cafe oak table surface holding a warm ceramic coffee cup and a slim metallic tablet resting flat with a soft abstract warm beige background glow beside gentle leafy shadows from a street window.',
        motionPrompt:
          'Gentle seamless ambient animation of this exact watercolor cafe reading table scene: delicate wisps of coffee steam rising gently beside soft swaying leaf shadows across warm oak grain, completely locked static camera, no sudden cuts, no text.',
      },
      {
        id: 'f3',
        fromLine: 3,
        caption: '纸页触感',
        prompt:
          'Warm sunlit close-up of calm hands gently turning thick cream textured pages of a clothbound paperback book beside a wooden window sill bathed in late afternoon amber light and soft garden foliage shadows.',
        motionPrompt:
          'Gentle seamless ambient animation of this exact watercolor paper book reading scene: warm golden afternoon shadows of courtyard leaves swaying delicately across cream open book pages in quiet tactile peace, completely locked static camera, no sudden cuts, no text.',
      },
      {
        id: 'f4',
        fromLine: 5,
        caption: '和谐共存',
        prompt:
          'Peaceful sunlit home study corner desk in warm cedar wood: neatly arranged blank-spine paperbacks, a thick open paperback book lying beside a sleek slim digital tablet and a small stoneware mug of green tea.',
        motionPrompt:
          'Gentle seamless ambient animation of this exact watercolor home study desk scene: faint warm tea steam rising gently beside soft sunlit dust motes drifting calmly above open book and tablet, completely locked static camera, no sudden cuts, no text.',
      },
    ],
  },
  'morning-commute-train-etiquette': {
    frames: [
      {
        id: 'f1',
        fromLine: 0,
        caption: '井然候车',
        prompt:
          'Crisp early morning golden sunlight over a clean Tokyo outdoor commuter railway platform where neatly dressed office workers and students stand calmly in orderly parallel queues along subtle painted pavement lines as a sleek silver commuter train glides smoothly along the track.',
        motionPrompt:
          'Gentle seamless ambient animation of this exact watercolor morning train platform scene: warm early morning sunbeams shimmering softly along the railway track and crisp breeze stirring coats slightly while commuters wait calmly, completely locked static camera, no sudden cuts, no text.',
      },
      {
        id: 'f2',
        fromLine: 1,
        caption: '先下后上',
        prompt:
          'Open stainless doors of a sunlit morning Tokyo commuter train at the platform edge: polite waiting passengers stepping calmly to the side as riders exit smoothly, while a young commuter in a navy jacket comfortably hugs a dark backpack in front of his chest.',
        motionPrompt:
          'Gentle seamless ambient animation of this exact watercolor morning train boarding etiquette scene: soft sunlit shadows gliding gently near open carriage doors in calm unhurried morning rhythm, completely locked static camera, no sudden cuts, no text.',
      },
      {
        id: 'f3',
        fromLine: 2,
        caption: '静谧车厢',
        prompt:
          'Bright peaceful interior of a Japanese morning commuter train filled with warm amber sunrise light slanting across clean green moquette bench seats, seated riders peacefully resting or listening quietly with small wireless earphones.',
        motionPrompt:
          'Gentle seamless ambient animation of this exact watercolor morning commuter train interior scene: warm amber sunlight shifting subtly with gentle carriage sway as city rooftops pass softly outside wide windows, completely locked static camera, no sudden cuts, no text.',
      },
      {
        id: 'f4',
        fromLine: 3,
        caption: '暖心让座',
        prompt:
          'Edge-to-edge full-bleed commuter train cabin interior extending seamlessly to all four borders with golden morning light across green bench seats and warm cream cabin walls: a polite young commuter standing near the priority end seat smiling gently as he gestures toward the seat for a cheerful elderly woman in a beige coat holding a woven shopping bag, seated passengers calmly nearby.',
        motionPrompt:
          'Gentle seamless ambient animation of this exact watercolor warm train courtesy scene: gentle morning sunlight glowing warmly across the clean green seat and smiling figures in tender serene stillness, completely locked static camera, no sudden cuts, no text.',
      },
    ],
  },
  'new-museum-opening-announcement': {
    frames: [
      {
        id: 'f1',
        fromLine: 0,
        caption: '焕新开馆',
        prompt:
          'Bright crisp morning sunlight over a newly renovated contemporary Japanese municipal art museum plaza built of pale warm limestone, vertical cedar wood louvers, and soaring glass walls surrounded by neatly trimmed lush green trees and joyful arriving visitors.',
        motionPrompt:
          'Gentle seamless ambient animation of this exact watercolor newly opened art museum plaza scene: crisp morning breeze swaying green tree leaves softly while sunlight shimmers across limestone steps and tall glass facade, completely locked static camera, no sudden cuts, no text.',
      },
      {
        id: 'f2',
        fromLine: 1,
        caption: '明亮中庭',
        prompt:
          'Soaring airy double-height entrance atrium inside the renovated municipal art museum bathed in soft skylight over warm pale oak reception desks, pale travertine floor slabs, and peaceful visitors admiring spacious modern architecture.',
        motionPrompt:
          'Gentle seamless ambient animation of this exact watercolor art museum atrium scene: soft sunlit beams from the high glass skylight drifting gently across pale stone floor and oak reception counter, completely locked static camera, serene elegance, no sudden cuts, no text.',
      },
      {
        id: 'f3',
        fromLine: 2,
        caption: '静心观展',
        prompt:
          'Serene spacious contemporary exhibition gallery with soft spotlighted impressionist landscape paintings hung along clean plaster walls, visitors wearing cozy light cardigans pausing calmly before protective glass display cases.',
        motionPrompt:
          'Gentle seamless ambient animation of this exact watercolor museum exhibition gallery scene: soft warm gallery spotlights glowing gently across quiet plaster walls and framed landscape artworks in peaceful hushed stillness, completely locked static camera, no sudden cuts, no text.',
      },
      {
        id: 'f4',
        fromLine: 5,
        caption: '静谧时光',
        prompt:
          'Hushed minimalist municipal art museum gallery seating area with a sleek warm wooden bench bathed in soft clerestory daylight looking toward tranquil framed botanical and mountain paintings along clean gallery walls.',
        motionPrompt:
          'Gentle seamless ambient animation of this exact watercolor quiet museum gallery bench scene: soft diffused skylight shifting subtly across pale oak floorboards and serene framed artworks in meditative calm, completely locked static camera, no sudden cuts, no text.',
      },
    ],
  },
  'museum-farewell-retrospective-speech': {
    frames: [
      {
        id: 'f1',
        fromLine: 0,
        caption: '告别本馆',
        prompt:
          'Dignified historic red-brick and carved pale stone municipal art museum building bathed in nostalgic golden autumn afternoon sunlight, crimson Japanese maple leaves drifting softly past tall arched classical windows.',
        motionPrompt:
          'Gentle seamless ambient animation of this exact watercolor historic museum autumn farewell scene: delicate crimson maple leaves drifting slowly past sunlit stone arches and brick masonry in tender nostalgic stillness, completely locked static camera, no sudden cuts, no text.',
      },
      {
        id: 'f2',
        fromLine: 1,
        caption: '珍藏回忆',
        prompt:
          'Warm sunlit heritage art museum gallery hall with high coffered ceiling and dark polished parquet floor where quiet longtime visitors stand tenderly before classic oil paintings glowing under amber picture lights.',
        motionPrompt:
          'Gentle seamless ambient animation of this exact watercolor heritage museum hall memory scene: fine golden sunlit dust motes floating lazily through amber gallery sunbeams onto classic oil paintings in heartfelt quiet reverence, completely locked static camera, no sudden cuts, no text.',
      },
      {
        id: 'f3',
        fromLine: 2,
        caption: '志工守望',
        prompt:
          'Sunlit museum courtyard stone terrace surrounded by autumn gingko foliage where gentle museum volunteers sit beside happy young children holding wooden drawing boards and watercolor sketchbooks in cheerful afternoon warmth.',
        motionPrompt:
          'Gentle seamless ambient animation of this exact watercolor museum courtyard sketching workshop scene: warm autumn sunlight dappling stone terrace as golden ginkgo leaves flutter softly in gentle breeze, completely locked static camera, no sudden cuts, no text.',
      },
      {
        id: 'f4',
        fromLine: 5,
        caption: '期待重逢',
        prompt:
          'Deep indigo twilight dusk view from the museum front terrace looking slightly up toward the warmly lit grand stone-and-brick arched museum entrance doors glowing with rich amber interior chandelier light, dark silhouetted autumn maple branches framing the upper edges, warm candlelight reflections across wet stone steps extending completely to all four borders.',
        motionPrompt:
          'Gentle seamless ambient animation of this exact watercolor museum dusk farewell scene: warm amber light glowing steadily through arched entrance doors as evening indigo sky deepens calmly above autumn silhouettes, completely locked static camera, no sudden cuts, no text.',
      },
    ],
  },
  'urban-heat-and-lifestyle-shift': {
    frames: [
      {
        id: 'f1',
        fromLine: 0,
        caption: '盛夏酷暑',
        prompt:
          'Dazzling midsummer Tokyo wide avenue under a deep cobalt sky with towering white cumulonimbus clouds, bright shimmering afternoon heat haze hovering gently above sunlit asphalt and lush deep-green roadside zelkova trees.',
        motionPrompt:
          'Gentle seamless ambient animation of this exact watercolor midsummer Tokyo street scene: soft bright atmospheric summer heat haze shimmering subtly above sunlit pavement while lush green treetops sway slightly, completely locked static camera, no sudden cuts, no text.',
      },
      {
        id: 'f2',
        fromLine: 1,
        caption: '林荫防暑',
        prompt:
          'Edge-to-edge full-bleed eye-level pedestrian sidewalk scene filling 100% of the canvas to all four borders: cool indigo-and-emerald leafy shadows cast by overhead green zelkova branches cooling a wide stone-paved Tokyo walkway where two pedestrians with pale cream parasols stroll calmly beside bright sun-dappled foliage on the sunlit curb.',
        motionPrompt:
          'Gentle seamless ambient animation of this exact watercolor shaded summer street scene: cool leafy tree shadows trembling gently across sunlit sidewalk beside calmly held parasols in soft breeze, completely locked static camera, no sudden cuts, no text.',
      },
      {
        id: 'f3',
        fromLine: 4,
        caption: '错峰晨行',
        prompt:
          'Breezy cool pale-gold early morning Tokyo tree-lined sidewalk casting long fresh blue dawn shadows as lightly dressed commuters in crisp linen shirts stroll comfortably to work ahead of midday heat.',
        motionPrompt:
          'Gentle seamless ambient animation of this exact watercolor cool early morning commute scene: fresh dawn breeze stirring zelkova leaves and light summer shirts gently in crisp pastel morning light, completely locked static camera, no sudden cuts, no text.',
      },
      {
        id: 'f4',
        fromLine: 5,
        caption: '勤补水分',
        prompt:
          'Quiet deeply shaded wooden park bench beneath cool emerald summer canopy holding a sleek chilled stainless steel water flask beaded with cool condensation droplets beside a woven straw sun hat.',
        motionPrompt:
          'Gentle seamless ambient animation of this exact watercolor shaded park bench hydration scene: soft cool dappled leaves shimmering gently above the condensation-beaded water flask and woven sun hat in refreshing rest, completely locked static camera, no sudden cuts, no text.',
      },
    ],
  },
  'cafe-counter-order': {
    frames: [
      {
        id: 'f1',
        fromLine: 0,
        caption: '吧台点单',
        prompt:
          'Bright airy neighborhood Tokyo specialty coffee shop interior: clean pale oak service counter with gleaming brass espresso machine, glass pastry dome, plain plaster backdrop behind counter, and smiling barista in an olive linen apron greeting a customer.',
        motionPrompt:
          'Gentle seamless ambient animation of this exact watercolor specialty cafe counter scene: soft wisps of warm steam drifting gently from the espresso machine into bright morning sunbeams, completely locked static camera, friendly calm stillness, no sudden cuts, no text.',
      },
      {
        id: 'f2',
        fromLine: 1,
        caption: '少冰拿铁',
        prompt:
          'Edge-to-edge full-bleed warm wooden Tokyo cafe interior filling all four borders seamlessly: foreground close-up across rich pale-oak counter grain showing a crystal-clear iced coffee latte with marbled espresso swirls and just three small ice cubes beside a ceramic saucer, warm blurred sunlit espresso bar, green indoor plants, and timber shelving filling the entire background wall to wall with zero blank white margins.',
        motionPrompt:
          'Gentle seamless ambient animation of this exact watercolor iced latte close-up scene: dark espresso ribbons swirling lazily through cold milk around delicate ice cubes as cool morning sunlight glints softly on glass, completely locked static camera, no sudden cuts, no text.',
      },
      {
        id: 'f3',
        fromLine: 2,
        caption: '可颂外带',
        prompt:
          'Golden flaky freshly baked croissants arranged neatly on a warm matte ceramic tray on the oak cafe counter beside a clean unadorned kraft brown pastry bag ready for takeaway in warm morning sun.',
        motionPrompt:
          'Gentle seamless ambient animation of this exact watercolor bakery cafe croissants scene: warm delicate morning sunlight shimmering subtly across crisp golden pastry layers beside the clean kraft bag, completely locked static camera, no sudden cuts, no text.',
      },
      {
        id: 'f4',
        fromLine: 6,
        caption: '打包完成',
        prompt:
          'Warm sunlit wooden pickup counter inside the neighborhood cafe holding a takeaway iced latte cup fitted with a sleek lid and slender straw beside a neatly folded plain brown kraft pastry bag.',
        motionPrompt:
          'Gentle seamless ambient animation of this exact watercolor takeaway coffee and pastry pickup scene: warm morning sunbeams shifting gently across oak wood grain and glistening iced drink condensation, completely locked static camera, no sudden cuts, no text.',
      },
    ],
  },
  'izakaya-ordering-allergy': {
    frames: [
      {
        id: 'f1',
        fromLine: 0,
        caption: '暖帘迎客',
        prompt:
          'Cozy timber facade of a welcoming neighborhood Japanese izakaya along a quiet twilight stone alley, plain unadorned solid indigo cotton noren curtain gently parted at the cedar doorway spilling warm golden lantern light from inside onto damp stone pavers.',
        motionPrompt:
          'Gentle seamless ambient animation of this exact watercolor cozy izakaya entrance scene: solid indigo noren doorway curtain swaying subtly in a gentle evening breeze while warm golden light glows invitingly onto stone pavers, completely locked static camera, no sudden cuts, no text.',
      },
      {
        id: 'f2',
        fromLine: 2,
        caption: '冰爽生啤',
        prompt:
          'Tight intimate medium view inside the warm hinoki wood Japanese izakaya bar counter extending flush to all four edges with rich warm cedar wood grain: two frosted glass mugs filled with golden amber draft beer resting calmly side by side on dark wooden coasters in foreground beside two small ceramic plates of green edamame, warm blurry wood bottle shelves and glowing pendant lamps filling the top and sides completely.',
        motionPrompt:
          'Gentle seamless ambient animation of this exact watercolor izakaya draft beer counter scene: tiny fine bubbles gently rising inside amber beer mugs under soft warm overhead amber glow, completely locked static camera, lively cozy stillness, no sudden cuts, no text.',
      },
      {
        id: 'f3',
        fromLine: 4,
        caption: '鲜鱼刺身',
        prompt:
          'Warm rustic ceramic platter on the hinoki counter holding sizzling caramelized tare-glazed charcoal yakitori chicken skewers alongside a clean white stoneware sashimi plate displaying ONLY thick-cut ruby-red tuna slices and translucent pale sea-bream fish slices garnished with fresh green shiso leaf and fine white radish strands.',
        motionPrompt:
          'Gentle seamless ambient animation of this exact watercolor yakitori and fish sashimi scene: delicate savory heat haze and faint warm charcoal aroma wisps rising softly from glazed chicken skewers under intimate amber lighting, completely locked static camera, no sudden cuts, no text.',
      },
      {
        id: 'f4',
        fromLine: 6,
        caption: '安心畅饮',
        prompt:
          'Full-bleed warm amber evening interior of the neighborhood izakaya extending to all four edges: two happy friends seated across a warm cedar counter smiling warmly at each other, the left friend holding a single tall glass mug of frothy amber beer in one hand and the right friend holding a single glass mug in his hand with clear space between the two mugs above plates of yakitori skewers and red tuna sashimi, warm cedar wood paneling filling all edges.',
        motionPrompt:
          'Gentle seamless ambient animation of this exact watercolor happy izakaya dinner toast scene: warm golden izakaya light shimmering gently across cedar wood and frosty beer glasses as faint savory steam rises from warm dishes, completely locked static camera, no sudden cuts, no text.',
      },
    ],
  },
  'shinkansen-reserved-seat-ticket': {
    frames: [
      {
        id: 'f1',
        fromLine: 0,
        caption: '车站大厅',
        prompt:
          'Bright airy contemporary Japanese main railway station concourse flooded with crisp morning skylights over pale travertine stone floors and sweeping steel arches as polite travelers walk calmly toward ticket windows.',
        motionPrompt:
          'Gentle seamless ambient animation of this exact watercolor modern Japanese station concourse scene: soft morning skylight rays shimmering peacefully across spacious pale stone floor while distant traveler silhouettes move calmly, completely locked static camera, no sudden cuts, no text.',
      },
      {
        id: 'f2',
        fromLine: 2,
        caption: '窗口订座',
        prompt:
          'Full-bleed warm sunlit railway ticket counter close-up extending seamlessly off all four borders with zero white frame: smiling uniformed railway clerk behind a wide bright glass partition handing train tickets to a traveler wearing a forest-green coat with a dark navy rolling suitcase standing beside the counter, warm wood counter surface and travertine wall filling every corner cleanly.',
        motionPrompt:
          'Gentle seamless ambient animation of this exact watercolor railway ticket counter scene: bright morning reflections shimmering subtly across clear counter glass in courteous unhurried stillness, completely locked static camera, no sudden cuts, no text.',
      },
      {
        id: 'f3',
        fromLine: 4,
        caption: '新干线月台',
        prompt:
          'Sleek aerodynamic white-and-blue Japanese Shinkansen bullet train resting gracefully beside a crisp sunlit elevated concrete station platform beneath sweeping steel canopies and pale morning sky.',
        motionPrompt:
          'Gentle seamless ambient animation of this exact watercolor Shinkansen platform scene: crisp morning sunlight glinting softly along the streamlined white-and-blue nose of the waiting bullet train as faint clouds drift overhead, completely locked static camera, no sudden cuts, no text.',
      },
      {
        id: 'f4',
        fromLine: 5,
        caption: '富士山景',
        prompt:
          'Peaceful rear window seat inside a clean modern Japanese bullet train cabin with a large navy suitcase neatly stowed directly behind the reclined seat, framing majestic snow-capped Mount Fuji glowing in crisp morning sunlight through the oval train window.',
        motionPrompt:
          'Gentle seamless ambient animation of this exact watercolor Shinkansen Mount Fuji window view scene: sunlit foreground plains gliding smoothly past the wide oval carriage window while snow-capped Mount Fuji stands serenely in crystal distance, completely locked static camera, no sudden cuts, no text.',
      },
    ],
  },
  'hair-salon-cut-request': {
    frames: [
      {
        id: 'f1',
        fromLine: 0,
        caption: '柔和沙龙',
        prompt:
          'Airy sunlit contemporary Japanese neighborhood hair salon interior with tall pale oak framed mirrors, lush potted indoor ferns, soft sheer white linen curtains diffusing warm morning sunlight, and comfortable taupe leather styling chairs.',
        motionPrompt:
          'Gentle seamless ambient animation of this exact watercolor airy Japanese hair salon scene: sheer white linen window curtains billowing almost imperceptibly in calm breeze while soft sunlit leaf shadows dance quietly on pale oak walls, completely locked static camera, no sudden cuts, no text.',
      },
      {
        id: 'f2',
        fromLine: 1,
        caption: '细聊修剪',
        prompt:
          'Tight intimate over-the-shoulder close-up inside a warm Japanese hair salon with rich oak mirror woodwork and green plant leaves filling every edge: one friendly stylist in an olive apron gently combing and lifting the very ends of glossy dark bob-length hair by two centimeters using fine hair shears for a single seated client draped in a cream cape, soft warm mirror reflection behind them, nobody else in the room.',
        motionPrompt:
          'Gentle seamless ambient animation of this exact watercolor hair consultation scene: soft sunlit rays glowing gently across pale wood mirror frame and sheer curtains in calm attentive consultation, completely locked static camera, no sudden cuts, no text.',
      },
      {
        id: 'f3',
        fromLine: 3,
        caption: '匠具台面',
        prompt:
          'Sunlit close-up of a tidy pale oak hair salon console holding gleaming polished Japanese cutting shears, a fine handcrafted wooden comb, and a small matte ceramic styling balm jar bathed in dappled plant shadows.',
        motionPrompt:
          'Gentle seamless ambient animation of this exact watercolor hairstylist tools console scene: gentle leafy sunlight shadows swaying softly across polished steel shears, wooden comb, and warm oak surface, completely locked static camera, no sudden cuts, no text.',
      },
      {
        id: 'f4',
        fromLine: 5,
        caption: '清爽收尾',
        prompt:
          'Refreshed young customer with a natural light feather-trimmed hairstyle smiling contentedly near the bright sunlit salon window as warm afternoon breeze gently stirs sheer white linen curtains.',
        motionPrompt:
          'Gentle seamless ambient animation of this exact watercolor refreshed haircut portrait scene: warm afternoon sunlight gleaming softly on healthy light hair strands while sheer curtains stir in gentle breeze, completely locked static camera, no sudden cuts, no text.',
      },
    ],
  },
  'neighborhood-bakery-chat-friend': {
    frames: [
      {
        id: 'f1',
        fromLine: 0,
        caption: '街角面包屋',
        prompt:
          'Charming quiet Tokyo residential street corner wooden bakery in crisp morning sunshine, warm glass display windows glowing softly with golden baked loaves, potted rosemary and olive trees beside a clean plain cedar facade.',
        motionPrompt:
          'Gentle seamless ambient animation of this exact watercolor neighborhood bakery street scene: warm golden bakery glow meeting crisp morning sunshine while gentle breeze sways potted rosemary leaves beside the cedar doorway, completely locked static camera, no sudden cuts, no text.',
      },
      {
        id: 'f2',
        fromLine: 2,
        caption: '酥香出炉',
        prompt:
          'Warm rustic cedar bakery shelves inside the cozy shop brimming with flaky golden crescent croissants, crisp golden panko curry buns, and glossy round dark chocolate brioche pastries bathed in warm morning sunbeams.',
        motionPrompt:
          'Gentle seamless ambient animation of this exact watercolor freshly baked bread shelves scene: warm morning sunbeams shifting gently over crisp golden croissants and curry buns as faint warm bakery aroma shimmers softly, completely locked static camera, no sudden cuts, no text.',
      },
      {
        id: 'f3',
        fromLine: 4,
        caption: '拎袋漫步',
        prompt:
          'Edge-to-edge full-bleed warm morning Tokyo neighborhood residential street scene extending continuously to all four borders with zero white paper margin and zero vignette: pale pastel morning sky filling top edge, sunlit asphalt and stone garden walls extending off left, right, and bottom edges with lush green hedges, tiled roofs, and dappled sunlight as two cheerful young friends stroll side by side carrying plain kraft brown bakery bags.',
        motionPrompt:
          'Gentle seamless ambient animation of this exact watercolor sunny residential walk with bakery bags scene: crisp morning leaf shadows trembling softly across the calm lane in cheerful unhurried rhythm, completely locked static camera, no sudden cuts, no text.',
      },
      {
        id: 'f4',
        fromLine: 5,
        caption: '公园野餐',
        prompt:
          'Dappled morning sunshine falling across a quiet wooden neighborhood park bench beneath lush green trees, holding warm flaky croissants and chocolate buns on crisp wax paper beside two warm takeaway paper cups.',
        motionPrompt:
          'Gentle seamless ambient animation of this exact watercolor park bench warm pastry picnic scene: bright dappled leaf shadows dancing across wooden bench slats while faint warm steam rises from warm coffee cups, completely locked static camera, no sudden cuts, no text.',
      },
    ],
  },
  'japanese-study-habit-cafe-chat': {
    frames: [
      {
        id: 'f1',
        fromLine: 0,
        caption: '前辈叙旧',
        prompt:
          'Warm sunlit window booth inside a quiet cozy Japanese neighborhood cafe where an encouraging older senpai and smiling younger friend chat warmly over stoneware coffee mugs beside a closed clothbound study workbook on the oak table.',
        motionPrompt:
          'Gentle seamless ambient animation of this exact watercolor cafe study catch-up scene: delicate wisps of warm coffee steam curling slowly upward into bright morning window sunbeams while the two friends sit in warm conversation, completely locked static camera, no sudden cuts, no text.',
      },
      {
        id: 'f2',
        fromLine: 1,
        caption: '刷完题本',
        prompt:
          'Sunlit overhead view on an oak cafe table of an open unlettered study notebook marked along the page edges with colorful pastel sticky tabs, a warm cedar pencil, and a steaming stoneware coffee mug in soft morning light.',
        motionPrompt:
          'Gentle seamless ambient animation of this exact watercolor study notebook cafe table scene: gentle coffee steam curling past sunlit pastel page tabs and quiet leaf shadows drifting across warm wood grain, completely locked static camera, no sudden cuts, no text.',
      },
      {
        id: 'f3',
        fromLine: 4,
        caption: '通勤精听',
        prompt:
          'Peaceful young commuter seated calmly beside a warm golden late-afternoon train window wearing minimal cream wireless earphones, softly immersed in listening practice as blurred pastel sunset cityscapes glide past outside.',
        motionPrompt:
          'Gentle seamless ambient animation of this exact watercolor golden hour train listening scene: warm sunset city lights and sky hues gliding peacefully past the commuter train window in soft rhythmic calm, completely locked static camera, no sudden cuts, no text.',
      },
      {
        id: 'f4',
        fromLine: 5,
        caption: '睡前复盘',
        prompt:
          'Quiet cozy evening home study wooden desk illuminated by a warm glowing brass banker desk lamp holding an open unlettered blank-line notebook, wooden pencil, and a steaming ceramic mug of roasted hojicha tea in calm focus.',
        motionPrompt:
          'Gentle seamless ambient animation of this exact watercolor evening study desk scene: delicate wisps of hot hojicha tea steam curling slowly into the warm golden brass lamp pool in quiet serene determination, completely locked static camera, no sudden cuts, no text.',
      },
    ],
  },
};

const EXTRA_SPECS_PATH = join(ROOT, 'scripts/data/blind-media-specs.json');
const EXTRA_SPEC_IDS = new Set();
if (existsSync(EXTRA_SPECS_PATH)) {
  const extraSpecs = JSON.parse(readFileSync(EXTRA_SPECS_PATH, 'utf8'));
  for (const [sceneId, spec] of Object.entries(extraSpecs)) {
    if (!Object.hasOwn(CURATED_MEDIA_SPECS, sceneId)) {
      CURATED_MEDIA_SPECS[sceneId] = spec;
      EXTRA_SPEC_IDS.add(sceneId);
    }
  }
}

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

let cachedBearerToken = null;
let cachedBearerExpiresAt = 0;

async function getVertexBearerToken(forceRefresh = false) {
  if (!forceRefresh && cachedBearerToken && Date.now() < cachedBearerExpiresAt) {
    return cachedBearerToken;
  }
  let token = '';
  try {
    token = await getAccessToken();
  } catch {
    token = execFileSync('gcloud', ['auth', 'print-access-token'], {
      encoding: 'utf8',
      timeout: 15_000,
    }).trim();
  }
  cachedBearerToken = token;
  cachedBearerExpiresAt = Date.now() + 25 * 60_000;
  return token;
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
        `Match ONLY the Japanese watercolor & gouache paper grain, gentle brush texture, and warm muted color palette of the reference image above so this frame feels painted by the same magazine illustrator for "${scene.titleZh}".`,
        `Create a COMPLETELY NEW camera angle and full-bleed edge-to-edge composition for this beat where the painted environment, surfaces, or foliage extend continuously off all four canvas edges: ${frame.prompt}`,
        STYLE_BASE,
        NEGATIVE_PROMPT,
      ].join(' '),
    });
  } else {
    parts.push({
      text: `${STYLE_BASE} Scene: "${scene.titleZh}". Full-bleed edge-to-edge composition extending to all four canvas edges: ${frame.prompt} ${NEGATIVE_PROMPT}`,
    });
  }

  let lastErr;
  for (let attempt = 1; attempt <= 8; attempt++) {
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
        await sleep(Math.min(attempt * 8000, 35_000) + Math.random() * 2000);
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
      if (attempt < 8) await sleep(Math.min(attempt * 5000, 25_000));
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
  let token = await getVertexBearerToken();
  const heroPngB64 = webpToPngBuffer(heroWebpPath).toString('base64');

  const durationAttempts = [6, 8];
  let operationName = null;
  let lastStartErr = null;

  for (const durationSeconds of durationAttempts) {
    for (let retry = 0; retry < 5; retry++) {
      try {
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
        if (res.status === 401) {
          token = await getVertexBearerToken(true);
          continue;
        }
        if (res.status === 429 || res.status >= 500) {
          await sleep((retry + 1) * 8000 + Math.random() * 2000);
          continue;
        }
        if (res.status === 400) break;
        throw lastStartErr;
      } catch (err) {
        if (err === lastStartErr || !String(err?.message ?? err).match(/timeout|abort|fetch|network|reset|econn|etimedout/i)) {
          if (err === lastStartErr) throw err;
        }
        lastStartErr = err;
        await sleep((retry + 1) * 6000 + Math.random() * 2000);
      }
    }
    if (operationName) break;
  }

  if (!operationName) {
    throw lastStartErr ?? new Error(`Failed to start Veo operation for ${sceneId}/${frame.id}`);
  }

  const deadline = Date.now() + 360_000;
  let opResult = null;
  while (Date.now() < deadline) {
    await sleep(6000);
    try {
      const freshToken = await getVertexBearerToken();
      const pollRes = await fetch(`${baseEndpoint}:fetchPredictOperation`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${freshToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ operationName }),
        signal: AbortSignal.timeout(120_000),
      });
      if (!pollRes.ok) {
        const detail = (await pollRes.text().catch(() => '')).slice(0, 200);
        if (pollRes.status === 401) {
          await getVertexBearerToken(true);
          continue;
        }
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
    } catch (err) {
      if (String(err?.message ?? err).startsWith('Veo poll HTTP') || String(err?.message ?? err).startsWith('Veo operation error')) {
        throw err;
      }
      // 瞬时超时或网络波动时继续下一轮轮询，直到总截止时间
    }
  }

  if (!opResult) {
    throw new Error(`Veo operation timed out after 360s (${sceneId}/${frame.id})`);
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
        await generateFrameWebp(
          scene,
          frame,
          outWebp,
          i === 0 || EXTRA_SPEC_IDS.has(sceneId) ? null : styleRefPath,
        );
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
