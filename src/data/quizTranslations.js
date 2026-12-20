// Quiz copy is keyed by stable spot id so wording can change without affecting scoring.
const rows = {
  'central-hall': [
    ['Who donated the construction funds for Osaka City Central Public Hall?', '谁捐资建造了大阪市中央公会堂？', '오사카시 중앙공회당의 건립 자금을 기부한 사람은 누구인가요?'],
    [['Einosuke Iwamoto','Tomoomi Godai','Zen’emon Kōnoike'], ['岩本荣之助','五代友厚','鸿池善右卫门'], ['이와모토 에이노스케','고다이 도모아쓰','고노이케 젠에몬']],
  ],
  'nakanishima-park': [
    ['In what year did Nakanoshima Park open?', '中之岛公园于哪一年开放？', '나카노시마 공원은 몇 년에 개원했나요?'],
    [['1889 (Meiji 22)','1912 (Meiji 45)','1930 (Showa 5)'], ['1889年（明治22年）','1912年（明治45年）','1930年（昭和5年）'], ['1889년(메이지 22년)','1912년(메이지 45년)','1930년(쇼와 5년)']],
  ],
  'osaka-castle-pier': [
    ['What does the Aqua-Liner do to pass under low bridges?', '水上巴士“Aqua-Liner”为通过低矮的桥梁会怎样变形？', '아쿠아라이너는 낮은 다리 밑을 지날 때 어떻게 변형되나요?'],
    [['The roof lowers','The hull narrows','The bottom sinks'], ['船顶会降低','船身会变窄','船底会下沉'], ['지붕이 내려간다','선체가 좌우로 좁아진다','선저가 가라앉는다']],
  ],
  'oit-hirakata': [
    ['Which specialist faculty is based at Osaka Institute of Technology’s Hirakata Campus?', '大阪工业大学枚方校区设有哪个专业学院？', '오사카 공업대학 히라카타 캠퍼스에 있는 전문 학부는 무엇인가요?'],
    [['Faculty of Information Science','Faculty of Pharmacy','Faculty of Letters','Faculty of Medicine'], ['信息科学部','药学部','文学部','医学部'], ['정보과학부','약학부','문학부','의학부']],
  ],
  'cosmos-kitayama': [
    ['What is the signature color of the Cosmos discount drugstore logo?', '药妆店Cosmos招牌的代表色是什么？', '할인 드럭스토어 코스모스 간판의 상징색은 무엇인가요?'],
    [['Pink','Green','Blue','Yellow'], ['粉色','绿色','蓝色','黄色'], ['분홍색','초록색','파란색','노란색']],
  ],
  'oni-park': [
    ['What is Wani, the figure behind Oni Park’s name, said to have brought to Japan?', '据说王仁为日本带来了什么？', '오니 공원 이름의 유래인 와니는 역사적으로 무엇을 전했다고 하나요?'],
    [['The Analects and the Thousand Character Classic','Rice cultivation','Ironworking','Buddhist scriptures'], ['《论语》和《千字文》（汉字与学问）','水稻种植技术','铁器制造技术','佛教经典'], ['논어와 천자문(한자와 학문)','벼농사 기술','철기 제조법','불교 경전']],
  ],
  'nagao-station': [
    ['What is the official name of the line known as the Gakkentoshi Line?', '“学研都市线”的正式名称是什么？', '가켄토시선의 정식 명칭은 무엇인가요?'],
    [['Katamachi Line','JR Tozai Line','Kansai Main Line','Nara Line'], ['片町线','东西线','关西本线','奈良线'], ['가타마치선','도자이선','간사이 본선','나라선']],
  ],
  'kitayama-park': [
    ['Which flower is especially associated with Hirakata City?', '枚方市的代表花是什么？', '히라카타시를 상징하는 꽃은 무엇인가요?'],
    [['Chrysanthemum','Cherry blossom','Tulip','Plum blossom'], ['菊花','樱花','郁金香','梅花'], ['국화','벚꽃','튤립','매화']],
  ],
  'zouheikyoku': [
    ['What is the famous spring event at the Japan Mint, where visitors view about 140 cherry varieties?', '造币局春季可欣赏约140个品种樱花的著名活动是什么？', '조폐국에서 약 140종의 벚꽃을 감상하는 유명한 봄 행사는 무엇인가요?'],
    [['Cherry Blossom Passage','Grand Flower Viewing','Spring Coin Fair'], ['樱花通道（樱花大道）','赏花大祭','春季钱币市集'], ['벚꽃 길 개방','꽃구경 대제','봄 화폐 장터']],
  ],
  'fujita-museum': [
    ['How many nationally designated treasures are in the Fujita Museum collection?', '藤田美术馆的藏品中有多少件国宝？', '후지타 미술관 소장품에는 국보가 몇 점 있나요?'],
    [['9','1','25'], ['9件','1件','25件'], ['9점','1점','25점']],
  ],
  'osaka-castle': [
    ['Which warlord first built Osaka Castle?', '最初建造大阪城的战国武将是谁？', '오사카성을 처음 축성한 무장은 누구인가요?'],
    [['Toyotomi Hideyoshi','Tokugawa Ieyasu','Oda Nobunaga'], ['丰臣秀吉','德川家康','织田信长'], ['도요토미 히데요시','도쿠가와 이에야스','오다 노부나가']],
  ],
  'hachikenya-pier': [
    ['In which era was Hachikenya Pier busiest as a transfer point for the Kumano pilgrimage route?', '八轩家滨船着场作为熊野参拜陆路换乘点，在哪个时代最为繁忙？', '하치켄야 선착장이 구마노 순례길 육로 환승 지점으로 가장 붐볐던 시대는 언제인가요?'],
    [['Heian period','Muromachi period','Meiji period'], ['平安时代','室町时代','明治时代'], ['헤이안 시대','무로마치 시대','메이지 시대']],
  ],
  'tenjinbashi-bridge': [
    ['In the Edo period, what were Tenjinbashi, Naniwabashi, and Temmabashi collectively called as government-managed bridges?', '江户时代，天神桥、难波桥和天满桥作为幕府管理的公仪桥合称什么？', '에도 시대에 덴진바시·나니와바시·덴마바시는 막부가 관리하는 다리로서 무엇이라 불렸나요?'],
    [['The Three Great Bridges of Naniwa','The Three Water City Brothers','Osaka’s Three Famous Bridges'], ['浪华三大桥','水都三兄弟','大阪三名桥'], ['나니와 3대 다리','물의 도시 삼형제','오사카 3대 명교']],
  ],
  'oie-bridge': [
    ['What architectural style do Oe and Yodoyabashi bridges share?', '大江桥与淀屋桥共有哪种建筑形式？', '오에바시와 요도야바시가 공통으로 지닌 건축 양식은 무엇인가요?'],
    [['Reinforced-concrete arch bridges','Wooden drum bridges','Steel suspension bridges'], ['钢筋混凝土拱桥','木制太鼓桥','钢结构吊桥'], ['철근 콘크리트 아치교','목조 북다리','철골 현수교']],
  ],
  'oriental-ceramics-museum': [
    ['Which collection donated by a former zaibatsu group forms the core of the Museum of Oriental Ceramics, Osaka collection?', '大阪市立东洋陶瓷美术馆的核心藏品是哪家旧财阀集团捐赠的？', '오사카시립동양도자미술관의 중심 소장품이 된 옛 재벌 그룹 기증 컬렉션은 무엇인가요?'],
    [['Ataka Collection','Mitsui Collection','Iwasaki Collection'], ['安宅收藏','三井收藏','岩崎收藏'], ['아타카 컬렉션','미쓰이 컬렉션','이와사키 컬렉션']],
  ],
  'dx-field': [
    ['Which nationally designated treasure bowl from China’s Song dynasty is held by the Museum of Oriental Ceramics, Osaka?', '大阪市立东洋陶瓷美术馆收藏的中国宋代国宝茶碗是哪一件？', '오사카시립동양도자미술관이 소장한 중국 송대 국보 찻사발은 무엇인가요?'],
    [['Yuteki Tenmoku','Yohen Tenmoku','Ido Chawan','Kuro-raku Chawan'], ['油滴天目茶碗','曜变天目茶碗','井户茶碗','黑乐茶碗'], ['유테키 텐모쿠 찻사발','요헨 텐모쿠 찻사발','이도 찻사발','구로라쿠 찻사발']],
  ],
  'gym': [
    ['Which nationally designated treasure bowl from China’s Song dynasty is held by the Museum of Oriental Ceramics, Osaka?', '大阪市立东洋陶瓷美术馆收藏的中国宋代国宝茶碗是哪一件？', '오사카시립동양도자미술관이 소장한 중국 송대 국보 찻사발은 무엇인가요?'],
    [['Yuteki Tenmoku','Yohen Tenmoku','Ido Chawan','Kuro-raku Chawan'], ['油滴天目茶碗','曜变天目茶碗','井户茶碗','黑乐茶碗'], ['유테키 텐모쿠 찻사발','요헨 텐모쿠 찻사발','이도 찻사발','구로라쿠 찻사발']],
  ],
  'soccer-field': [
    ['Which sport is covered in the practical component of Basic Sports Science B?', '基础体育科学B的实践项目是什么？', '기초 스포츠과학 B의 실기 종목은 무엇인가요?'],
    [['Baseball','Soccer','Tennis','Table tennis'], ['棒球','足球','网球','乒乓球'], ['야구','축구','테니스','탁구']],
  ],
  'sasatani-park': [
    ['Which facility is located near Sasatani Park?', '笹谷公园附近有什么设施？', '사사타니 공원 근처에 있는 시설은 무엇인가요?'],
    [['Police station','Hospital','Fire station','Police box'], ['警察署','医院','消防署','派出所'], ['경찰서','병원','소방서','파출소']],
  ],
  'baseball-stadium': [
    ['Which person from Osaka Institute of Technology was selected in the professional baseball draft?', '哪位大阪工业大学校友曾在职业棒球选秀中被指名？', '오사카 공업대학 출신으로 프로야구 신인 드래프트에서 지명된 사람은 누구인가요?'],
    [['Keigo Okada','Takumi Baba','Kohei Okada','Yasuki Ishii'], ['冈田启吾','马场拓海','冈田光平','石井康辉'], ['오카다 게이고','바바 다쿠미','오카다 고헤이','이시이 야스키']],
  ],
  'yodoyabashi-bridge': [
    ['Which wealthy merchant built this bridge and opened a rice market in the Edo period?', '江户时代，建造这座桥并开设米市、推动大阪商业发展的豪商是谁？', '에도 시대에 이 다리를 놓고 쌀시장을 열어 오사카 상업 발전에 기여한 상인은 누구인가요?'],
    [['Yodoya','Konoike','Sumitomo'], ['淀屋','鸿池屋','住友屋'], ['요도야','고노이케야','스미토모야']],
  ],
  'suisho-bridge': [
    ['What was Suisho Bridge originally built as?', '水晶桥最初并非桥梁，而是为了什么而建？', '스이쇼바시는 원래 어떤 목적으로 만들어졌나요?'],
    [['A movable weir to purify river water','A boat warehouse','An observation tower'], ['净化河水的活动堰','船只仓库','观景塔'], ['강물을 정화하는 가동식 보','선박 창고','전망탑']],
  ],
  'namba-bridge': [
    ['What nickname is Naniwa Bridge known by because of the lion statues at its four corners?', '难波桥四角设有狮子像，因此又被称为什么？', '네 모퉁이에 사자상이 있어 나니와바시는 어떤 별칭으로 불리나요?'],
    [['Lion Bridge','King Bridge','Tiger Bridge'], ['狮子桥','国王桥','老虎桥'], ['사자 다리','킹 다리','호랑이 다리']],
  ],
  'hokonagashi-bridge': [
    ['What sacred object is floated down the river from this bridge during Tenjin Matsuri?', '每年天神祭期间，会从这座桥放流什么神事用品？', '덴진 마쓰리 때 이 다리에서 강으로 흘려보내는 제구는 무엇인가요?'],
    [['A sacred halberd','A paper crane','A lantern'], ['神鉾','纸鹤','灯笼'], ['신창(호코)','종이학','등롱']],
  ],
  'le-pont-de-ciel': [
    ['At the foot of which bridge is the historic former Obayashi Corporation headquarters that houses Le Pont de Ciel?', '位于哪座桥畔的旧大林组总公司大楼内，有老牌法餐厅Le Pont de Ciel？', '르 퐁 드 시엘이 자리한 옛 오바야시구미 본사 건물은 어느 다리 근처에 있나요?'],
    [['Tenjinbashi','Yodoyabashi','Higobashi'], ['天神桥','淀屋桥','肥后桥'], ['덴진바시','요도야바시','히고바시']],
  ],
  'kitahama-terrace': [
    ['Which iconic red-brick building on Nakanoshima can be seen from Kitahama Terrace?', '从北滨露台正面可以看到中之岛哪座标志性的红砖建筑？', '기타하마 테라스에서 정면으로 보이는 나카노시마의 상징적인 붉은 벽돌 건물은 무엇인가요?'],
    [['Osaka City Central Public Hall','Osaka Castle keep','Tsutenkaku Tower'], ['大阪市中央公会堂','大阪城天守阁','通天阁'], ['오사카시 중앙공회당','오사카성 천수각','쓰텐카쿠']],
  ],
  'kitahama-retro': [
    ['What kind of company was Kitahama Retro originally built for in 1912?', '北滨复古洋馆于1912年最初是为哪类公司建造的？', '기타하마 레트로는 1912년에 어떤 회사 건물로 지어졌나요?'],
    [['A stock brokerage','A post office','A tea importer'], ['股票经纪商（证券公司）','邮局','红茶进口商'], ['주식 중개상(증권사)','우체국','홍차 수입상']],
  ],
};

const languages = ['en', 'zh', 'ko'];
const localizedRows = Object.fromEntries(Object.entries(rows).map(([id, [questions, choices]]) => [id, Object.fromEntries(['ja', ...languages].map((language, index) => [language, {
  q: index === 0 ? null : questions[index - 1],
  choices: index === 0 ? null : choices[index - 1],
}]))]));
export const QUIZ_TRANSLATIONS = {
  ...localizedRows,
  'cruise-osaka-castle': localizedRows['osaka-castle'],
  'cruise-hachikenya-pier': localizedRows['hachikenya-pier'],
  'cruise-nakanishima-park': localizedRows['nakanishima-park'],
  'cruise-central-hall': localizedRows['central-hall'],
  'cruise-zouheikyoku': localizedRows.zouheikyoku,
};
