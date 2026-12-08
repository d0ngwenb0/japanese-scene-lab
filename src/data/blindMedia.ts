export interface StoryboardFrame {
  id: string;
  file: string;
  fromLine: number;
  caption: string;
  alt: string;
}

export interface BlindSceneMedia {
  ambientVideo: string;
  ambientPoster: string;
  ambientLabel: string;
  ambientAlt: string;
  frames: StoryboardFrame[];
}

export function blindMediaUrl(sceneId: string, file: string): string {
  return `${import.meta.env.BASE_URL}media/${sceneId}/${file}`;
}

export const BLIND_SCENE_MEDIA: Record<string, BlindSceneMedia> = {
  'rainy-day-kissaten': {
    ambientVideo: 'ambient.mp4',
    ambientPoster: 'poster.webp',
    ambientLabel: '雨天的咖啡馆',
    ambientAlt: '雨天昭和风老咖啡馆窗边席的温暖氛围动画：细雨沿玻璃滑落，热咖啡欧蕾袅袅冒着蒸汽',
    frames: [
      {
        id: 'f1',
        file: 'f1.webp',
        fromLine: 0,
        caption: '雨中推门',
        alt: '细雨中的老式咖啡馆门口，门前收起湿雨伞准备推开木门，暖色灯光透出窗外',
      },
      {
        id: 'f2',
        file: 'f2.webp',
        fromLine: 1,
        caption: '暖灯咖啡香',
        alt: '安静木质调咖啡馆室内，暖色吊灯映照手冲咖啡蒸汽与柔和光影中的立式钢琴',
      },
      {
        id: 'f3',
        file: 'f3.webp',
        fromLine: 2,
        caption: '窗边雨滴',
        alt: '靠窗橡木桌上的温热陶杯咖啡欧蕾与文库本，窗外雨滴顺着玻璃滑落',
      },
      {
        id: 'f4',
        file: 'f4.webp',
        fromLine: 4,
        caption: '雨歇漫步',
        alt: '雨势渐弱后踏出咖啡馆的安静东京小巷，微湿石板路倒映柔和暮色与暖灯',
      },
    ],
  },
  'late-night-bookstore-life-choices': {
    ambientVideo: 'ambient.mp4',
    ambientPoster: 'poster.webp',
    ambientLabel: '深夜独立书店',
    ambientAlt: '深夜独立书店的暖灯氛围动画：高大木质书架间灯光温柔微闪，细微光尘缓缓漂浮',
    frames: [
      {
        id: 'f1',
        file: 'f1.webp',
        fromLine: 0,
        caption: '深夜重逢',
        alt: '深夜灯光温暖的独立书店过道，两位年轻朋友在高大木质书架间惊喜重逢',
      },
      {
        id: 'f2',
        file: 'f2.webp',
        fromLine: 2,
        caption: '坦白抉择',
        alt: '独立书店木桌旁，两位朋友在暖色吊灯下神情认真地轻声交谈职业与未来抉择',
      },
      {
        id: 'f3',
        file: 'f3.webp',
        fromLine: 5,
        caption: '灯下鼓劲',
        alt: '深夜书店阅览木桌特写，暖色吊灯照亮堆叠书籍与一杯温热茶饮',
      },
      {
        id: 'f4',
        file: 'f4.webp',
        fromLine: 7,
        caption: '挑选新书',
        alt: '两位朋友并肩站在木质书架前，在温暖灯光下各自伸手挑选开启新阶段的一本书',
      },
    ],
  },
  'onsen-ryokan-rules-checkin': {
    ambientVideo: 'ambient.mp4',
    ambientPoster: 'poster.webp',
    ambientLabel: '温泉旅馆庭园',
    ambientAlt: '日式露天温泉的静谧氛围动画：碧绿泉面上温暖白雾缓缓升腾，水波微漾，枫叶轻拂',
    frames: [
      {
        id: 'f1',
        file: 'f1.webp',
        fromLine: 0,
        caption: '旅馆玄关',
        alt: '温泉旅馆杉木玄关与和纸落地灯，办理入住的旅人站在木质接待台前',
      },
      {
        id: 'f2',
        file: 'f2.webp',
        fromLine: 1,
        caption: '前台说明',
        alt: '身着和服的温泉旅馆店员在暖木前台轻声说明馆内导览与温泉使用礼仪',
      },
      {
        id: 'f3',
        file: 'f3.webp',
        fromLine: 4,
        caption: '露天风吕意境',
        alt: '青苔岩石、竹篱与红绿枫叶环绕的日式露天温泉池，暮色中冒着淡淡热气',
      },
      {
        id: 'f4',
        file: 'f4.webp',
        fromLine: 6,
        caption: '静谧和廊',
        alt: '和纸灯笼照亮的旅馆木质走廊，纸拉门外是薄雾笼罩的日式青苔庭园',
      },
    ],
  },
};
