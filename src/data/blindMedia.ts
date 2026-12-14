export interface StoryboardFrame {
  id: string;
  video: string;
  poster: string;
  fromLine: number;
  alt: string;
}

export interface BlindSceneMedia {
  frames: StoryboardFrame[];
}

export function blindMediaUrl(sceneId: string, file: string): string {
  return `${import.meta.env.BASE_URL}media/${sceneId}/${file}`;
}

export const BLIND_SCENE_MEDIA: Record<string, BlindSceneMedia> = {
  'rainy-day-kissaten': {
    frames: [
      {
        id: 'f1',
        video: 'f1.mp4',
        poster: 'f1.webp',
        fromLine: 0,
        alt: '细雨中的老式咖啡馆门口，门前收起湿雨伞准备推开木门，暖色灯光透出窗外',
      },
      {
        id: 'f2',
        video: 'f2.mp4',
        poster: 'f2.webp',
        fromLine: 1,
        alt: '安静木质调咖啡馆室内，暖色吊灯映照手冲咖啡蒸汽与柔和光影中的立式钢琴',
      },
      {
        id: 'f3',
        video: 'f3.mp4',
        poster: 'f3.webp',
        fromLine: 2,
        alt: '靠窗橡木桌上的温热陶杯咖啡欧蕾与文库本，窗外雨滴顺着玻璃滑落',
      },
      {
        id: 'f4',
        video: 'f4.mp4',
        poster: 'f4.webp',
        fromLine: 4,
        alt: '雨势渐弱后踏出咖啡馆的安静东京小巷，微湿石板路倒映柔和暮色与暖灯',
      },
    ],
  },
  'late-night-bookstore-life-choices': {
    frames: [
      {
        id: 'f1',
        video: 'f1.mp4',
        poster: 'f1.webp',
        fromLine: 0,
        alt: '深夜灯光温暖的独立书店过道，两位年轻朋友在高大木质书架间惊喜重逢',
      },
      {
        id: 'f2',
        video: 'f2.mp4',
        poster: 'f2.webp',
        fromLine: 2,
        alt: '独立书店木桌旁，两位朋友在暖色吊灯下神情认真地轻声交谈职业与未来抉择',
      },
      {
        id: 'f3',
        video: 'f3.mp4',
        poster: 'f3.webp',
        fromLine: 5,
        alt: '深夜书店阅览木桌特写，暖色吊灯照亮堆叠书籍与一杯温热茶饮',
      },
      {
        id: 'f4',
        video: 'f4.mp4',
        poster: 'f4.webp',
        fromLine: 7,
        alt: '两位朋友并肩站在木质书架前，在温暖灯光下各自伸手挑选开启新阶段的一本书',
      },
    ],
  },
  'onsen-ryokan-rules-checkin': {
    frames: [
      {
        id: 'f1',
        video: 'f1.mp4',
        poster: 'f1.webp',
        fromLine: 0,
        alt: '温泉旅馆杉木玄关与和纸落地灯，办理入住的旅人站在木质接待台前',
      },
      {
        id: 'f2',
        video: 'f2.mp4',
        poster: 'f2.webp',
        fromLine: 1,
        alt: '身着和服的温泉旅馆店员在暖木前台轻声说明馆内导览与温泉使用礼仪',
      },
      {
        id: 'f3',
        video: 'f3.mp4',
        poster: 'f3.webp',
        fromLine: 4,
        alt: '青苔岩石、竹篱与红绿枫叶环绕的日式露天温泉池，暮色中冒着淡淡热气',
      },
      {
        id: 'f4',
        video: 'f4.mp4',
        poster: 'f4.webp',
        fromLine: 6,
        alt: '和纸灯笼照亮的旅馆木质走廊，纸拉门外是薄雾笼罩的日式青苔庭园',
      },
    ],
  },
  'evening-train-window-song': {
    frames: [
      {
        id: 'f1',
        video: 'f1.mp4',
        poster: 'f1.webp',
        fromLine: 0,
        alt: '暮风轻拂的郊外电车站台，归途电车在夕阳微光中缓缓驶来',
      },
      {
        id: 'f2',
        video: 'f2.mp4',
        poster: 'f2.webp',
        fromLine: 1,
        alt: '复古车厢宽大车窗映出橘红玫瑰色晚霞，柔暖光影落在绿色绒布座椅上',
      },
      {
        id: 'f3',
        video: 'f3.mp4',
        poster: 'f3.webp',
        fromLine: 3,
        alt: '蓝调暮色中摇晃的车窗外，街区屋檐下一盏盏亮起温暖的万家灯火',
      },
      {
        id: 'f4',
        video: 'f4.mp4',
        poster: 'f4.webp',
        fromLine: 4,
        alt: '宁静住宅小巷尽头的木屋亮起暖色玄关灯光，静候疲惫旅人回家',
      },
    ],
  },
  'traditional-artisan-masterwork-essay': {
    frames: [
      {
        id: 'f1',
        video: 'f1.mp4',
        poster: 'f1.webp',
        fromLine: 0,
        alt: '秋日晨光斜照进百年轮岛漆器老工坊，年逾七旬的名匠静心专注于漆作',
      },
      {
        id: 'f2',
        video: 'f2.mp4',
        poster: 'f2.webp',
        fromLine: 1,
        alt: '杉木作台上的玄黑与朱红漆碗如明镜般蓄满微光，呈现温润厚重的匠心质感',
      },
      {
        id: 'f3',
        video: 'f3.mp4',
        poster: 'f3.webp',
        fromLine: 2,
        alt: '阳光斜照的工作坊内，年轻弟子立于老匠人身旁凝神习艺、传承漆刷运笔',
      },
      {
        id: 'f4',
        video: 'f4.mp4',
        poster: 'f4.webp',
        fromLine: 4,
        alt: '暖灯映照的深色木餐桌上，黑朱漆碗盛着冒热气的时令佳肴，日常蕴含静谧丰盈',
      },
    ],
  },
  'regional-rail-revitalization': {
    frames: [
      {
        id: 'f1',
        video: 'f1.mp4',
        poster: 'f1.webp',
        fromLine: 0,
        alt: '薄雾笼罩的寂静乡间单线铁轨蜿蜒穿过翠绿稻田，诉说往昔客流稀疏的岁末山线',
      },
      {
        id: 'f2',
        video: 'f2.mp4',
        poster: 'f2.webp',
        fromLine: 1,
        alt: '奶油与深红相间的复古观光列车驶过清澈山溪石拱桥，重新载满游客笑语',
      },
      {
        id: 'f3',
        video: 'f3.mp4',
        poster: 'f3.webp',
        fromLine: 2,
        alt: '改建后的无人车站化作温暖木质露台咖啡馆，旅人在林荫阳光下小憩品咖',
      },
      {
        id: 'f4',
        video: 'f4.mp4',
        poster: 'f4.webp',
        fromLine: 5,
        alt: '全新玻璃全景展望车厢伴着金黄暮色与野花山坡缓缓驶过，承载地方铁道新希冀',
      },
    ],
  },
  'local-festival-revival-story': {
    frames: [
      {
        id: 'f1',
        video: 'f1.mp4',
        poster: 'f1.webp',
        fromLine: 0,
        alt: '镇民活动室暖灯下，年轻人们围坐木桌前仔细研读旧图谱与太鼓模型筹备祭典复兴',
      },
      {
        id: 'f2',
        video: 'f2.mp4',
        poster: 'f2.webp',
        fromLine: 2,
        alt: '饰以红白注连绳与青松枝的木质中庭舞台上，居民们顶着晨光一同排练传统太鼓舞步',
      },
      {
        id: 'f3',
        video: 'f3.mp4',
        poster: 'f3.webp',
        fromLine: 3,
        alt: '暖黄串灯下的黄昏市集摊位烟火氤氲，大人小孩欢笑着品尝当地料理与手工风味',
      },
      {
        id: 'f4',
        video: 'f4.mp4',
        poster: 'f4.webp',
        fromLine: 5,
        alt: '夏夜广场中央红白高台灯火璀璨，不同年龄与背景的人们相聚同乐重燃小镇骄傲',
      },
    ],
  },
  'heritage-town-revival-report': {
    frames: [
      {
        id: 'f1',
        video: 'f1.mp4',
        poster: 'f1.webp',
        fromLine: 0,
        alt: '薄雾山麓下静静矗立的深木瓦顶宿场町老街，保留着百年传统町家风貌',
      },
      {
        id: 'f2',
        video: 'f2.mp4',
        poster: 'f2.webp',
        fromLine: 1,
        alt: '修缮重生的古民居旅宿中庭，青苔石钵、飞石与木格门透出温润暖意迎客归来',
      },
      {
        id: 'f3',
        video: 'f3.mp4',
        poster: 'f3.webp',
        fromLine: 2,
        alt: '透亮障子纸窗边，匠人在古木织机前静心织就靛蓝传统布匹，展现地道手作魅力',
      },
      {
        id: 'f4',
        video: 'f4.mp4',
        poster: 'f4.webp',
        fromLine: 3,
        alt: '蓝调夜色下青石板街道泛起暖黄壁灯倒影，游人与年轻店主身影点亮复苏的老街',
      },
    ],
  },
  'childhood-music-memories-essay': {
    frames: [
      {
        id: 'f1',
        video: 'f1.mp4',
        poster: 'f1.webp',
        fromLine: 0,
        alt: '微风吹拂纱帘的晴朗钢琴教室，桃花心木立式钢琴静置日光中唤起童年练习记忆',
      },
      {
        id: 'f2',
        video: 'f2.mp4',
        poster: 'f2.webp',
        fromLine: 2,
        alt: '冷雨清晨的音乐厅石阶前，母亲撑着深蓝雨伞细心照料身着演出服的年幼女儿',
      },
      {
        id: 'f3',
        video: 'f3.mp4',
        poster: 'f3.webp',
        fromLine: 3,
        alt: '深红幕布后的舞台侧翼，母亲在温柔暗影中静静守望踏入金色追光的少女',
      },
      {
        id: 'f4',
        video: 'f4.mp4',
        poster: 'f4.webp',
        fromLine: 5,
        alt: '音乐厅温暖金色聚光灯洒向黑色三角钢琴，小演奏者在掌声余韵中收获终身力量',
      },
    ],
  },
  'mountaineering-determination-chronicle': {
    frames: [
      {
        id: 'f1',
        video: 'f1.mp4',
        poster: 'f1.webp',
        fromLine: 0,
        alt: '暴雪漫天的北阿尔卑斯冬山雪脊上，三名身穿橙蓝防寒服的观测队员迎风破雪攀登',
      },
      {
        id: 'f2',
        video: 'f2.mp4',
        poster: 'f2.webp',
        fromLine: 2,
        alt: '极寒山巅覆盖厚重雾凇冰层的观测铁塔旁，队员顶着吹雪抢修冻僵的传感器',
      },
      {
        id: 'f3',
        video: 'f3.mp4',
        poster: 'f3.webp',
        fromLine: 4,
        alt: '暮色暴雪之中，佩戴暖黄头灯的厚手套紧握冰封气象仪器完成关键手动校准',
      },
      {
        id: 'f4',
        video: 'f4.mp4',
        poster: 'f4.webp',
        fromLine: 5,
        alt: '风雪散尽后的粉金高山破晓，恢复信号的观测站旁队员们静静远眺壮阔雪峰',
      },
    ],
  },
  'sento-rules-ticket-towel': {
    frames: [
      {
        id: 'f1',
        video: 'f1.mp4',
        poster: 'f1.webp',
        fromLine: 0,
        alt: '温馨木质钱汤玄关与整洁木牌鞋柜，门前垂挂素雅深蓝暖帘透出融融暖光',
      },
      {
        id: 'f2',
        video: 'f2.mp4',
        poster: 'f2.webp',
        fromLine: 1,
        alt: '杉木接待番台后笑容和蔼的店家与叠放整齐的雪白棉毛巾',
      },
      {
        id: 'f3',
        video: 'f3.mp4',
        poster: 'f3.webp',
        fromLine: 3,
        alt: '净澈空无一人的传统钱汤大浴场，蓝白富士山壁画下热气袅袅升腾，木盆小凳井然排列',
      },
      {
        id: 'f4',
        video: 'f4.mp4',
        poster: 'f4.webp',
        fromLine: 5,
        alt: '高窗柔光洒满清爽的木质更衣室，榻榻米长凳上摆放竹篮与整齐木牌储物柜',
      },
    ],
  },
  'flower-shop-bouquet-delivery': {
    frames: [
      {
        id: 'f1',
        video: 'f1.mp4',
        poster: 'f1.webp',
        fromLine: 0,
        alt: '清晨阳光透进玻璃窗的街角花房，铁桶与木架盛满粉白鲜花与清翠尤加利叶',
      },
      {
        id: 'f2',
        video: 'f2.mp4',
        poster: 'f2.webp',
        fromLine: 1,
        alt: '身穿鼠尾草绿围裙的花艺师在橡木操作台前温柔搭配浅粉非洲菊与淡雅玫瑰',
      },
      {
        id: 'f3',
        video: 'f3.mp4',
        poster: 'f3.webp',
        fromLine: 4,
        alt: '以牛皮纸与丝带精心包扎好的粉白花束静卧暖阳木桌，传递感谢与体贴花语',
      },
      {
        id: 'f4',
        video: 'f4.mp4',
        poster: 'f4.webp',
        fromLine: 5,
        alt: '温暖午后柜台上的成品花束旁摆放素雅空白贺卡信封与黄铜钢笔，准备明日送达',
      },
    ],
  },
  'spring-hanami-planning-chat': {
    frames: [
      {
        id: 'f1',
        video: 'f1.mp4',
        poster: 'f1.webp',
        fromLine: 0,
        alt: '初春暖阳下的东京街巷，两位同事并肩漫步在含苞微绽的樱花树下憧憬周末赏樱',
      },
      {
        id: 'f2',
        video: 'f2.mp4',
        poster: 'f2.webp',
        fromLine: 2,
        alt: '盛放的粉嫩河岸樱花如电影画面般夹岸成拱，细碎花瓣如春雪飘落碧波水面',
      },
      {
        id: 'f3',
        video: 'f3.mp4',
        poster: 'f3.webp',
        fromLine: 4,
        alt: '春光斑驳的河畔草坡大樱树下，预先铺好的蓝白格野餐垫在花影中静候同伴到来',
      },
      {
        id: 'f4',
        video: 'f4.mp4',
        poster: 'f4.webp',
        fromLine: 6,
        alt: '满开樱花掩映下的河岸野餐垫，木质便当盒与茶杯点缀春日相聚的惬意时光',
      },
    ],
  },
  'family-business-succession-talk': {
    frames: [
      {
        id: 'f1',
        video: 'f1.mp4',
        poster: 'f1.webp',
        fromLine: 0,
        alt: '清晨微光里的老字号和菓子厨房，蒸笼蒸汽升腾，父亲一如既往清早备料揉制红豆馅',
      },
      {
        id: 'f2',
        video: 'f2.mp4',
        poster: 'f2.webp',
        fromLine: 2,
        alt: '格子障子门透入午晨阳光的店内雅座，父亲与回乡商谈的子女在木架前倾心交谈',
      },
      {
        id: 'f3',
        video: 'f3.mp4',
        poster: 'f3.webp',
        fromLine: 4,
        alt: '深木桌上当代素雅陶器盛放樱花形和菓子与抹茶点心，展现传统与现代的优雅交融',
      },
      {
        id: 'f4',
        video: 'f4.mp4',
        poster: 'f4.webp',
        fromLine: 7,
        alt: '暖意融融的塌塌米矮桌旁，父子伴着热气腾腾的酱油烤团子与绿茶相视释然',
      },
    ],
  },
  'weekend-travel-chat-friend': {
    frames: [
      {
        id: 'f1',
        video: 'f1.mp4',
        poster: 'f1.webp',
        fromLine: 0,
        alt: '阳光明媚的街角咖啡馆窗边，两位好友端着冰咖啡惬意叙旧分享周末镰仓之行',
      },
      {
        id: 'f2',
        video: 'f2.mp4',
        poster: 'f2.webp',
        fromLine: 2,
        alt: '绿杉掩映的镰仓古寺石阶与青苔石灯笼，晨光穿过参天林木照亮古典山门',
      },
      {
        id: 'f3',
        video: 'f3.mp4',
        poster: 'f3.webp',
        fromLine: 4,
        alt: '绿白相间的复古江之电电车沿着湘南海岸铁道驶过，碧海波光与远方江之岛清晰可见',
      },
      {
        id: 'f4',
        video: 'f4.mp4',
        poster: 'f4.webp',
        fromLine: 5,
        alt: '橘金暮色洒满宁静的镰仓瓦顶小巷与远方海平线，映衬惬意的湘南傍晚余晖',
      },
    ],
  },
  'seasonal-tourism-and-regional-economy': {
    frames: [
      {
        id: 'f1',
        video: 'f1.mp4',
        poster: 'f1.webp',
        fromLine: 0,
        alt: '初夏晴朗的高原草坡与木质温泉旅馆群落，远山环抱间薄雾轻拢',
      },
      {
        id: 'f2',
        video: 'f2.mp4',
        poster: 'f2.webp',
        fromLine: 1,
        alt: '面朝青松庭园的高原旅馆杉木回廊，和服店员细心端来应季料理与热茶',
      },
      {
        id: 'f3',
        video: 'f3.mp4',
        poster: 'f3.webp',
        fromLine: 3,
        alt: '阳光斑驳的山间石板小路与木作工坊，游人放慢脚步品味地方风土',
      },
      {
        id: 'f4',
        video: 'f4.mp4',
        poster: 'f4.webp',
        fromLine: 5,
        alt: '傍晚金色余晖映照高原溪流与翠绿森林山谷，展现永续传承的自然风光',
      },
    ],
  },
  'city-cycling-commute-trend': {
    frames: [
      {
        id: 'f1',
        video: 'f1.mp4',
        poster: 'f1.webp',
        fromLine: 0,
        alt: '秋日银杏大道旁整洁的都市骑行车道与自行车停放棚，朝气开启晨间通勤',
      },
      {
        id: 'f2',
        video: 'f2.mp4',
        poster: 'f2.webp',
        fromLine: 2,
        alt: '林荫斑驳的住宅坡道上，年轻通勤者稳步踩着单车迎坡而上锻炼体力',
      },
      {
        id: 'f3',
        video: 'f3.mp4',
        poster: 'f3.webp',
        fromLine: 4,
        alt: '阳光明媚的河畔骑行专用道，微风吹拂碧波与绿坡野花带来畅快转换心情体验',
      },
      {
        id: 'f4',
        video: 'f4.mp4',
        poster: 'f4.webp',
        fromLine: 5,
        alt: '午后暖阳下人行道与专用骑行道井然并行，勾勒和谐安全的城市骑行环境',
      },
    ],
  },
  'first-solo-living-lessons': {
    frames: [
      {
        id: 'f1',
        video: 'f1.mp4',
        poster: 'f1.webp',
        fromLine: 0,
        alt: '春光透进落地窗的独居小公寓，未拆完的搬家纸箱与窗外樱花预示崭新独立生活',
      },
      {
        id: 'f2',
        video: 'f2.mp4',
        poster: 'f2.webp',
        fromLine: 2,
        alt: '夜晚台灯下的木质书桌，记账笔记本、计算器、零散小票与温热大麦茶陪伴月初盘算',
      },
      {
        id: 'f3',
        video: 'f3.mp4',
        poster: 'f3.webp',
        fromLine: 3,
        alt: '晨风轻拂的阳台晾衣杆，洗净的白色毛巾与衬衫在城市屋顶之上飘动',
      },
      {
        id: 'f4',
        video: 'f4.mp4',
        poster: 'f4.webp',
        fromLine: 5,
        alt: '傍晚温馨的紧凑小厨房灶台，自制咖喱冒着热气搭配切好的鲜蔬见证成长成就感',
      },
    ],
  },
  'craft-coffee-brand-evolution': {
    frames: [
      {
        id: 'f1',
        video: 'f1.mp4',
        poster: 'f1.webp',
        fromLine: 0,
        alt: '晨光中的街角砖木四十年老字号咖啡馆，暖色橱窗透出历久弥新的温厚氛围',
      },
      {
        id: 'f2',
        video: 'f2.mp4',
        poster: 'f2.webp',
        fromLine: 2,
        alt: '橡木咖啡吧台上木勺盛着甄选烘焙豆，旁置质感朴素的牛皮纸与暖陶色豆袋',
      },
      {
        id: 'f3',
        video: 'f3.mp4',
        poster: 'f3.webp',
        fromLine: 4,
        alt: '麻袋环绕的咖啡烘焙室内，黄铜滚筒烘焙机旁职人凝神守候自烘焙火候',
      },
      {
        id: 'f4',
        video: 'f4.mp4',
        poster: 'f4.webp',
        fromLine: 5,
        alt: '暖灯映照的桃花心木吧台前，老咖啡师为围坐闲谈的邻里熟客细心手冲咖啡',
      },
    ],
  },
  'ramen-shop-custom-order': {
    frames: [
      {
        id: 'f1',
        video: 'f1.mp4',
        poster: 'f1.webp',
        fromLine: 0,
        alt: '木质吧台与滚烫汤锅白雾升腾的日式拉面馆，热情老板站在开放厨房前招呼迎客',
      },
      {
        id: 'f2',
        video: 'f2.mp4',
        poster: 'f2.webp',
        fromLine: 1,
        alt: '黑围裙拉面师傅专注将醇厚金色高汤注入瓷碗，为客人按偏好定制偏硬面条与免葱汤底',
      },
      {
        id: 'f3',
        video: 'f3.mp4',
        poster: 'f3.webp',
        fromLine: 3,
        alt: '温热木吧台上清澈金汤免葱拉面特写，铺着炙烤叉烧、笋干、海苔与流心溏心蛋',
      },
      {
        id: 'f4',
        video: 'f4.mp4',
        poster: 'f4.webp',
        fromLine: 5,
        alt: '吧台座位前热气袅袅的叉烧溏心蛋拉面旁，整齐摆放漆木筷、汤匙、冰水与折好的白色纸围裙',
      },
    ],
  },
  'gourmet-critic-izakaya-tasting': {
    frames: [
      {
        id: 'f1',
        video: 'f1.mp4',
        poster: 'f1.webp',
        fromLine: 0,
        alt: '巷弄老牌小酒馆昏暖静谧的桧木吧台，备前烧陶壶酒盏伴着精巧开胃小菜',
      },
      {
        id: 'f2',
        video: 'f2.mp4',
        poster: 'f2.webp',
        fromLine: 2,
        alt: '身穿深色作务衣的老派职人在桧木板台后凝神运刀片制刺身，沉淀三十载手艺气度',
      },
      {
        id: 'f3',
        video: 'f3.mp4',
        poster: 'f3.webp',
        fromLine: 5,
        alt: '烛光暖映下掀盖的土锅砂锅饭热气升腾，松茸秋菇与烤鱼点缀收尾奢华时刻',
      },
      {
        id: 'f4',
        video: 'f4.mp4',
        poster: 'f4.webp',
        fromLine: 7,
        alt: '夜色温润的小酒馆吧台一角，两位好友笑着举起陶制酒杯约定秋酿再聚',
      },
    ],
  },
  'glamping-holiday-chat-friend': {
    frames: [
      {
        id: 'f1',
        video: 'f1.mp4',
        poster: 'f1.webp',
        fromLine: 0,
        alt: '绿树掩映的周末露天咖啡座，两位年轻朋友看着手机开心盘算小长假出游方案',
      },
      {
        id: 'f2',
        video: 'f2.mp4',
        poster: 'f2.webp',
        fromLine: 1,
        alt: '清澈山溪旁架于木平台上的森林豪华露营白帆帐篷，松林与晨雾环抱营地',
      },
      {
        id: 'f3',
        video: 'f3.mp4',
        poster: 'f3.webp',
        fromLine: 3,
        alt: '木质露营平台备齐了炭火烤炉、鲜蔬串物拼盘与露营帆布椅，新手也能轻松奢享烧烤',
      },
      {
        id: 'f4',
        video: 'f4.mp4',
        poster: 'f4.webp',
        fromLine: 5,
        alt: '星空微光下的森林营地，温暖串灯与篝火映亮帐篷，满怀次日清晨垂钓的期待',
      },
    ],
  },
  'bakery-cafe-fresh-bread-order': {
    frames: [
      {
        id: 'f1',
        video: 'f1.mp4',
        poster: 'f1.webp',
        fromLine: 0,
        alt: '晨光透亮的社区烘焙咖啡馆，面包师从砖炉端出满盘金黄酥香的现烤可颂',
      },
      {
        id: 'f2',
        video: 'f2.mp4',
        poster: 'f2.webp',
        fromLine: 2,
        alt: '绿意透窗的橡木咖啡小桌，金黄可颂配着热气轻扬的黑咖啡尽享悠闲堂食',
      },
      {
        id: 'f3',
        video: 'f3.mp4',
        poster: 'f3.webp',
        fromLine: 5,
        alt: '居家厨房清晨阳光里，复古奶油色小烤箱亮起暖光将外带可颂复热至酥脆',
      },
      {
        id: 'f4',
        video: 'f4.mp4',
        poster: 'f4.webp',
        fromLine: 6,
        alt: '木架上刚出炉的黑芝麻红豆面包油润饱满，一旁牛皮纸袋静待打包作为伴手礼',
      },
    ],
  },
  'stage-actor-backstage-rehearsal': {
    frames: [
      {
        id: 'f1',
        video: 'f1.mp4',
        poster: 'f1.webp',
        fromLine: 0,
        alt: '挂满戏服的小剧场后台化妆间，暖黄镜前灯下两位演员正练声开嗓互相打趣',
      },
      {
        id: 'f2',
        video: 'f2.mp4',
        poster: 'f2.webp',
        fromLine: 2,
        alt: '后台侧廊幽暗工作灯下，两位演员手捧剧本凝神对词磨合最后一段对手戏',
      },
      {
        id: 'f3',
        video: 'f3.mp4',
        poster: 'f3.webp',
        fromLine: 4,
        alt: '深红天鹅绒幕布环绕的空旷舞台，金色顶光刺破暗影照亮深沉温润的橡木台板',
      },
      {
        id: 'f4',
        video: 'f4.mp4',
        poster: 'f4.webp',
        fromLine: 7,
        alt: '开演铃声响起之际，舞台入口金色追光前两位演员微笑碰拳彼此鼓励登台',
      },
    ],
  },
  'vet-clinic-dog-checkup-vaccine': {
    frames: [
      {
        id: 'f1',
        video: 'f1.mp4',
        poster: 'f1.webp',
        fromLine: 0,
        alt: '阳光柔和的社区宠物医院诊室，神情温柔的兽医迎向诊疗台上的乖巧赤柴犬',
      },
      {
        id: 'f2',
        video: 'f2.mp4',
        poster: 'f2.webp',
        fromLine: 2,
        alt: '主人轻声安抚下，兽医手持检耳镜细致检查柴犬微红的耳朵确认健康状态',
      },
      {
        id: 'f3',
        video: 'f3.mp4',
        poster: 'f3.webp',
        fromLine: 4,
        alt: '浅木诊台晨光中整齐摆放茶色滴耳药瓶与每月一次预防驱虫药板',
      },
      {
        id: 'f4',
        video: 'f4.mp4',
        poster: 'f4.webp',
        fromLine: 5,
        alt: '午后日式榻榻米客厅暖阳中，打完疫苗的柴犬蜷卧在靛蓝棉垫上安心甜睡',
      },
    ],
  },
  'cooking-class-trial-with-friend': {
    frames: [
      {
        id: 'f1',
        video: 'f1.mp4',
        poster: 'f1.webp',
        fromLine: 0,
        alt: '阳光充沛的料理教室木岛台旁，围裙沾着白面粉的两位好友开怀相视而笑',
      },
      {
        id: 'f2',
        video: 'f2.mp4',
        poster: 'f2.webp',
        fromLine: 2,
        alt: '融化黄油与鲜果点缀的松软金黄舒芙蕾松饼出锅，好友迫不及待俯身试尝一口',
      },
      {
        id: 'f3',
        video: 'f3.mp4',
        poster: 'f3.webp',
        fromLine: 5,
        alt: '动作利落的朋友稳稳用木铲翻煎平底锅里的松饼，身旁料理过程井井有条',
      },
      {
        id: 'f4',
        video: 'f4.mp4',
        poster: 'f4.webp',
        fromLine: 7,
        alt: '斜阳洒满整洁木台，两位好友拍净蓝白格围裙并相约下期意面体验课',
      },
    ],
  },
  'hotel-checkin-luggage': {
    frames: [
      {
        id: 'f1',
        video: 'f1.mp4',
        poster: 'f1.webp',
        fromLine: 0,
        alt: '浅木格调温暖敞亮的都市精品酒店大堂，拖着行李箱的旅人步向微笑迎候的前台',
      },
      {
        id: 'f2',
        video: 'f2.mp4',
        poster: 'f2.webp',
        fromLine: 2,
        alt: '接待台一侧行李寄放处，礼貌服务员为深蓝拉杆箱挂上素雅行李牌妥善寄存',
      },
      {
        id: 'f3',
        video: 'f3.mp4',
        poster: 'f3.webp',
        fromLine: 4,
        alt: '放下行李后的轻装旅人漫步于晴朗午后的日式木屋商店街，自在享受观光时光',
      },
      {
        id: 'f4',
        video: 'f4.mp4',
        poster: 'f4.webp',
        fromLine: 5,
        alt: '二楼餐厅落地窗洒满清晨日光，餐桌上备好热气可颂咖啡与丰盛和式晨餐',
      },
    ],
  },
  'traditional-craft-workshop-story': {
    frames: [
      {
        id: 'f1',
        video: 'f1.mp4',
        poster: 'f1.webp',
        fromLine: 0,
        alt: '晨雾缭绕的山间日本手工艺小镇，木造漆器老工坊与清澈山溪静静依偎',
      },
      {
        id: 'f2',
        video: 'f2.mp4',
        poster: 'f2.webp',
        fromLine: 1,
        alt: '阳光斜照的木作工坊里，匠人双手悉心将当地天然杉木旋削修整为素坯木碗',
      },
      {
        id: 'f3',
        video: 'f3.mp4',
        poster: 'f3.webp',
        fromLine: 2,
        alt: '木工桌前整齐摆放晾干的木碗坯、生漆刷、砥石与多次涂漆打磨的玄黑朱红漆器',
      },
      {
        id: 'f4',
        video: 'f4.mp4',
        poster: 'f4.webp',
        fromLine: 4,
        alt: '展厅木桌上光泽温润的黑红手工漆碗映衬秋叶，在柔和自然光中传递手作温度',
      },
    ],
  },
  'digital-reading-and-paper-books': {
    frames: [
      {
        id: 'f1',
        video: 'f1.mp4',
        poster: 'f1.webp',
        fromLine: 0,
        alt: '晴朗晨光中的电车窗边，年轻通勤族手捧轻薄电子阅读器安静阅读',
      },
      {
        id: 'f2',
        video: 'f2.mp4',
        poster: 'f2.webp',
        fromLine: 1,
        alt: '咖啡馆木桌上的暖茶陶杯与轻巧平板相伴，树影与日光柔和落在桌面上',
      },
      {
        id: 'f3',
        video: 'f3.mp4',
        poster: 'f3.webp',
        fromLine: 3,
        alt: '阳光柔和的窗台边，双手轻轻翻开厚实温暖的精装纸质书页享受纸张触感',
      },
      {
        id: 'f4',
        video: 'f4.mp4',
        poster: 'f4.webp',
        fromLine: 5,
        alt: '阳光照拂的书房木桌一角，纸质书与平板设备及热绿茶井然并置、和谐共存',
      },
    ],
  },
  'morning-commute-train-etiquette': {
    frames: [
      {
        id: 'f1',
        video: 'f1.mp4',
        poster: 'f1.webp',
        fromLine: 0,
        alt: '清晨朝阳洒满东京通勤电车站台，人们沿着地上候车线井然安静排队迎候列车进站',
      },
      {
        id: 'f2',
        video: 'f2.mp4',
        poster: 'f2.webp',
        fromLine: 1,
        alt: '晨间电车车门开启，候车乘客礼让下车人群，一名通勤者乖巧将深蓝双肩包抱在身前',
      },
      {
        id: 'f3',
        video: 'f3.mp4',
        poster: 'f3.webp',
        fromLine: 2,
        alt: '晨光温柔穿透明亮静谧的电车车厢，乘客安静落座或戴着耳机聆听音乐',
      },
      {
        id: 'f4',
        video: 'f4.mp4',
        poster: 'f4.webp',
        fromLine: 3,
        alt: '温暖朝晖里的优先席旁，年轻上班族微笑起身向年长女士友善让出座位',
      },
    ],
  },
  'new-museum-opening-announcement': {
    frames: [
      {
        id: 'f1',
        video: 'f1.mp4',
        poster: 'f1.webp',
        fromLine: 0,
        alt: '阳光明媚的市民美术馆新馆广场，浅色石材、杉木格栅与玻璃幕墙掩映在绿树中迎客重开',
      },
      {
        id: 'f2',
        video: 'f2.mp4',
        poster: 'f2.webp',
        fromLine: 1,
        alt: '挑高天窗采光的现代美术馆宽敞中庭与浅橡木前台，访客们从容漫步入馆',
      },
      {
        id: 'f3',
        video: 'f3.mp4',
        poster: 'f3.webp',
        fromLine: 2,
        alt: '静谧素雅的美术馆展厅内，观众在温暖射灯下与展柜和风景画保持适当距离静心赏画',
      },
      {
        id: 'f4',
        video: 'f4.mp4',
        poster: 'f4.webp',
        fromLine: 5,
        alt: '漫射天光照拂的极简展厅木质长椅，面对山林绘画静静守护馆内的清雅宁静氛围',
      },
    ],
  },
  'museum-farewell-retrospective-speech': {
    frames: [
      {
        id: 'f1',
        video: 'f1.mp4',
        poster: 'f1.webp',
        fromLine: 0,
        alt: '秋日金色斜阳与飘落红枫映衬着百年红砖石雕老美术馆建筑，诉说闭馆大修前的深厚依恋',
      },
      {
        id: 'f2',
        video: 'f2.mp4',
        poster: 'f2.webp',
        fromLine: 1,
        alt: '藻井高顶古典画廊大厅里金光微扬，常客们在经典油画前静静驻足重温往昔感动',
      },
      {
        id: 'f3',
        video: 'f3.mp4',
        poster: 'f3.webp',
        fromLine: 2,
        alt: '银杏金叶纷飞的秋日美术馆庭院，温和志愿者陪伴孩子们席地写生留下美育记忆',
      },
      {
        id: 'f4',
        video: 'f4.mp4',
        poster: 'f4.webp',
        fromLine: 5,
        alt: '深邃靛蓝暮色下的古雅石拱正门透出温暖金色灯光与湿石阶倒影，静候两年后安全重逢',
      },
    ],
  },
  'urban-heat-and-lifestyle-shift': {
    frames: [
      {
        id: 'f1',
        video: 'f1.mp4',
        poster: 'f1.webp',
        fromLine: 0,
        alt: '盛夏晴朗钴蓝天空与高耸积雨云下的都市林荫大道，强烈暑气与热浪在路面微微升腾',
      },
      {
        id: 'f2',
        video: 'f2.mp4',
        poster: 'f2.webp',
        fromLine: 1,
        alt: '高大榉树投下清凉树荫的宽阔石板人行道，行人撑起浅色遮阳伞借阴凉避暑漫步',
      },
      {
        id: 'f3',
        video: 'f3.mp4',
        poster: 'f3.webp',
        fromLine: 4,
        alt: '清晨凉爽微风拂过的城市林荫道，早出通勤的行人在淡金朝晖中舒适前行',
      },
      {
        id: 'f4',
        video: 'f4.mp4',
        poster: 'f4.webp',
        fromLine: 5,
        alt: '浓密夏日绿荫遮蔽的公园木长椅上，沁满清凉水珠的保温水壶与草编遮阳帽静候补水休憩',
      },
    ],
  },
  'cafe-counter-order': {
    frames: [
      {
        id: 'f1',
        video: 'f1.mp4',
        poster: 'f1.webp',
        fromLine: 0,
        alt: '明亮敞亮的浅橡木社区咖啡店吧台，穿橄榄绿围裙的咖啡师微笑迎候站在点单台前的顾客',
      },
      {
        id: 'f2',
        video: 'f2.mp4',
        poster: 'f2.webp',
        fromLine: 1,
        alt: '浅木吧台上一杯只加了寥寥几颗冰块的冰拿铁，浓缩咖啡在冷牛乳间如大理石纹路舒展交融',
      },
      {
        id: 'f3',
        video: 'f3.mp4',
        poster: 'f3.webp',
        fromLine: 2,
        alt: '陶盘里层层酥香的金黄可颂旁整齐备好干净的牛皮纸外带袋，透出清晨烘焙麦香',
      },
      {
        id: 'f4',
        video: 'f4.mp4',
        poster: 'f4.webp',
        fromLine: 6,
        alt: '晨光洒满取餐台面，配好吸管的外带冰拿铁与折妥的牛皮纸面包袋静候轻松带走',
      },
    ],
  },
  'izakaya-ordering-allergy': {
    frames: [
      {
        id: 'f1',
        video: 'f1.mp4',
        poster: 'f1.webp',
        fromLine: 0,
        alt: '暮色石板小巷里温暖木质居酒屋门面，深蓝纯棉暖帘微微掀起透出暖黄室内光影迎客',
      },
      {
        id: 'f2',
        video: 'f2.mp4',
        poster: 'f2.webp',
        fromLine: 2,
        alt: '温润桧木吧台上并排摆放两杯沫花绵密的冰爽金黄生啤与小碟翠绿毛豆下酒菜',
      },
      {
        id: 'f3',
        video: 'f3.mp4',
        poster: 'f3.webp',
        fromLine: 4,
        alt: '烤得油亮酱香的炭火烤鸡肉串拼盘旁，白色陶盘盛满无虾无蟹的红金枪鱼与鲷鱼鲜鱼刺身',
      },
      {
        id: 'f4',
        video: 'f4.mp4',
        poster: 'f4.webp',
        fromLine: 6,
        alt: '暖灯光晕下的居酒屋木吧台旁，两位好友欣然各举一杯冰啤配着串烧与鲜鱼刺身畅饮',
      },
    ],
  },
  'shinkansen-reserved-seat-ticket': {
    frames: [
      {
        id: 'f1',
        video: 'f1.mp4',
        poster: 'f1.webp',
        fromLine: 0,
        alt: '天窗洒满晨光的现代新干线大站换乘大厅，旅客穿行在宽敞的浅石材地面与拱形钢架下',
      },
      {
        id: 'f2',
        video: 'f2.mp4',
        poster: 'f2.webp',
        fromLine: 2,
        alt: '干净敞亮的车站售票玻璃窗台前，穿制服站员细心为推着深蓝大行李箱的旅人办理指定席出票',
      },
      {
        id: 'f3',
        video: 'f3.mp4',
        poster: 'f3.webp',
        fromLine: 4,
        alt: '阳光照耀的高架月台边，流线型蓝白涂装新干线列车静静停靠在宏阔站棚之下整装待发',
      },
      {
        id: 'f4',
        video: 'f4.mp4',
        poster: 'f4.webp',
        fromLine: 5,
        alt: '新干线末排靠窗席内大行李箱稳妥置于座后，宽大椭圆形车窗外皑皑白雪富士山清晰壮丽',
      },
    ],
  },
  'hair-salon-cut-request': {
    frames: [
      {
        id: 'f1',
        video: 'f1.mp4',
        poster: 'f1.webp',
        fromLine: 0,
        alt: '日光通透的日式社区美发沙龙，浅橡木大镜、室内蕨类绿植与轻柔白纱帘营造放松氛围',
      },
      {
        id: 'f2',
        video: 'f2.mp4',
        poster: 'f2.webp',
        fromLine: 1,
        alt: '橄榄绿围裙美发师站在披着淡米披肩的顾客身后，轻托齐肩黑发发梢商量修剪两厘米',
      },
      {
        id: 'f3',
        video: 'f3.mp4',
        poster: 'f3.webp',
        fromLine: 3,
        alt: '绿植树影摇曳的浅木沙龙镜台面，亮泽剪发剪刀、精致木梳与素雅陶瓷发蜡罐静置待用',
      },
      {
        id: 'f4',
        video: 'f4.mp4',
        poster: 'f4.webp',
        fromLine: 5,
        alt: '微风轻拂纱帘的明媚窗边，修剪出轻盈柔和发型的年轻顾客对着日光心满意足地微笑',
      },
    ],
  },
  'neighborhood-bakery-chat-friend': {
    frames: [
      {
        id: 'f1',
        video: 'f1.mp4',
        poster: 'f1.webp',
        fromLine: 0,
        alt: '清新晨光里的住宅区木造转角面包店，透明玻璃橱窗透出暖灯金面包与窗外迷迭香盆栽',
      },
      {
        id: 'f2',
        video: 'f2.mp4',
        poster: 'f2.webp',
        fromLine: 2,
        alt: '暖意木货架摆满金黄牛角可颂、香脆炸面包糠咖喱包与亮泽圆形巧克力面包引人垂涎',
      },
      {
        id: 'f3',
        video: 'f3.mp4',
        poster: 'f3.webp',
        fromLine: 4,
        alt: '阳光斑驳的东京宁静住宅小路上，两位好友拎着干净牛皮纸面包袋并肩轻松说笑回家',
      },
      {
        id: 'f4',
        video: 'f4.mp4',
        poster: 'f4.webp',
        fromLine: 5,
        alt: '绿树荫下的社区公园木长椅，油纸上的温热可颂甜包配着两杯热饮带来惬意晨间野餐',
      },
    ],
  },
  'japanese-study-habit-cafe-chat': {
    frames: [
      {
        id: 'f1',
        video: 'f1.mp4',
        poster: 'f1.webp',
        fromLine: 0,
        alt: '咖啡馆靠窗雅座里前辈与晚辈边喝热咖啡边畅谈学习进度，木桌上放着合拢的日文练习册',
      },
      {
        id: 'f2',
        video: 'f2.mp4',
        poster: 'f2.webp',
        fromLine: 1,
        alt: '暖阳下的橡木桌俯瞰，贴满粉彩便利贴标签的翻开笔记本、铅笔与热腾腾咖啡相映成趣',
      },
      {
        id: 'f3',
        video: 'f3.mp4',
        poster: 'f3.webp',
        fromLine: 4,
        alt: '傍晚金辉洒满车厢窗边，青年戴着无线耳机跟随暮色电车轻声沉浸在日语听力练习中',
      },
      {
        id: 'f4',
        video: 'f4.mp4',
        poster: 'f4.webp',
        fromLine: 5,
        alt: '深夜安静书桌上亮着柔和黄铜台灯，摊开笔记本、铅笔与冒热气的焙茶见证睡前十分钟坚持',
      },
    ],
  },
  // === AUTO-GENERATED ENTRIES START ===
  // === AUTO-GENERATED ENTRIES END ===
};
