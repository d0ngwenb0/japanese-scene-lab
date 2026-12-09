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
