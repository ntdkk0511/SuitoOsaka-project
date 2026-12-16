const SPOTS_BASE_DATA = [
  {id: 'central-hall',name: '中央公会堂',englishName: 'Central Public Hall',lngLat: [135.50403026, 34.69352882],desc: '大正時代の美しい建築。現地では過去の姿がARで蘇ります。',quiz: {q: '中央公会堂の建築資金を寄付した、当時の大阪の相場師は誰でしょう？',choices: ['岩本栄之助', '五代友厚', '鴻池善右衛門'],ans: 0}},
  {id: 'nakanishima-park',name: '中之島公園 (バラ園)',englishName: 'Nakanoshima Park',lngLat: [135.5080964, 34.69230774],desc: '水辺に広がる大阪市内で最も古い公園。美しいバラと川の対比が見所です。',quiz: {q: '中之島公園が開園したのは、西暦何年でしょう？',choices: ['1889年 (明治22年)', '1912年 (明治45年)', '1930年 (昭和5年)'],ans: 0}},
  {id: 'osaka-castle-pier',name: '大阪城港 (水上バス乗り場)',englishName: 'Osaka Castle Pier',lngLat: [135.5327933, 34.68971791],desc: 'アクアライナー（水上バス）の発着拠点。ここから水の回廊を大冒険できます！',quiz: {q: '水上バス「アクアライナー」が、低い橋をくげる際が行う特殊な変形はどれ？',choices: ['船の屋根が下がる', '船体が左右に縮む', '船底が沈み込む'],ans: 0}},
  {id: 'oit-hirakata',name: '大阪工業大学 枚方キャンパス',englishName: 'OIT Hirakata Campus',lngLat: [135.7050764, 34.84130318],desc: '最新の情報技術やAI・データサイエンスを学ぶ情報科学部が集まるキャンパス。',quiz: {q: '大阪工業大学枚方キャンパスに設置されている専門学部はどれ？',choices: ['情報科学部', '薬学部', '文学部', '医学部'],ans: 0}},
  {id: 'cosmos-kitayama',name: 'ディスカウントドラッグ コスモス北山店',englishName: 'Cosmos Kitayama',lngLat: [135.70319963, 34.84109702],desc: 'キャンパスからすぐ近く、学生や地域住民の生活を支える大型ドラッグストア。',quiz: {q: 'ディスカウントドラッグコスモスの看板でお馴染みのシンボルカラーは何色？',choices: ['ピンク（桃色）', 'グリーン（緑色）', 'ブルー（青色）', 'イエロー（黄色）'],ans: 0}},
  {id: 'oni-park',name: '王仁公園（おにこうえん）',englishName: 'Oni Park',lngLat: [135.70689959, 34.81798706],desc: 'テニスコートやプール、広大な緑地を備えた枚方市東部の総合公園。',quiz: {q: '王仁公園の名前の由来となった「王仁（わに）」は、歴史上何をもたらしたとされる人物？',choices: ['論語や千字文（漢字・学問）', '米づくり技術', '鉄器の製法', '仏教の経典'],ans: 0}},
  {id: 'nagao-station',name: 'JR学研都市線 長尾駅',englishName: 'Nagao Station',lngLat: [135.71338092, 34.82614819],desc: '枚方キャンパスへのアクセス拠点となる学研都市線の主要駅。',quiz: {q: 'JR長尾駅が属する「学研都市線」の正式名称は次のうちどれ？',choices: ['片町線', '東西線', '関西本線', '奈良線'],ans: 0}},
  {id: 'kitayama-park',name: '北山公園',englishName: 'Kitayama Park',lngLat: [135.70288823, 34.84491044],desc: '北山住宅地に隣接し、緑豊かで休憩や散歩にぴったりの憩いの公園。',quiz: {q: '枚方市が発祥・名物として推進している「枚方市のお花」は次のうちどれ？',choices: ['菊（キク）', '桜（サクラ）', 'チューリップ', '梅（ウメ）'],ans: 0}},
  {id: 'zouheikyoku',name: '造幣局',englishName: 'zouheikyoku',lngLat: [135.52109882, 34.69657722],desc: '旧淀川沿いに位置し、「桜の通り抜け」や貨幣博物館で有名な歴史ある施設。',quiz: {q: '造幣局で毎年春に開催される、約140品種の桜が鑑賞できる有名なイベントは？',choices: ['桜の通り抜け', '花見大祭', '春の貨幣市'],ans: 0}},
  {id: 'fujita-museum',name: '藤田美術館',englishName: 'Fujita Museum',lngLat: [135.52523504, 34.69488582],desc: '明治の実業家・藤田伝三郎らのコレクションを収蔵。国宝・曜変天目茶碗などを所蔵する歴史ある美術館。',quiz: {q: '藤田美術館が所蔵する、世界に数点しか現存しない国宝の茶碗はどれ？',choices: ['曜変天目茶碗', '油滴天目茶碗', '井戸茶碗', '志野茶碗'],ans: 0}},
  {id: 'osaka-castle',name: '大阪城',englishName: 'Osaka Castle',lngLat: [135.52585207, 34.68724701],desc: '豊臣秀吉によって築城された大阪のシンボル。天守閣からは大阪の街並みを一望できます。',quiz: {q: '大阪城を最初に築城した戦国武将は誰でしょう？',choices: ['豊臣秀吉', '徳川家康', '織田信長'],ans: 0}},
  {id: 'hachikenya-pier',name: '八軒家浜船着場(川の駅はちけんや)',englishName: 'Hachikenya Pier',lngLat: [135.51458163, 34.69054421],desc: '平安時代から水運の拠点として栄えた歴史ある港。現在は水上バスの発着場やレストスペースが整備されています。',quiz: {q: '八軒家浜船着場が、かつて熊野詣（熊野古道）の陸路への乗り換え拠点として最も賑わった時代はいつでしょう？',choices: ['平安時代', '室町時代', '明治時代'],ans: 0}},
  {id: 'tenjinbashi-bridge',name: '天神橋',englishName: 'Tenjinbashi Bridge',lngLat: [135.51177559, 34.6913756],desc: '浪華三大橋の一つ。中之島公園の東端を横断し、旧淀川（大川）に架かる歴史ある橋です。',quiz: {q: '天神橋・難波橋と共に「浪華三大橋（なにわさんだいきょう）」に数えられる、残るもう一つの橋はどれでしょう？',choices: ['天満橋', '淀屋橋', '日本橋', '心斎橋'],ans: 0}},
  {id: 'oie-bridge',name: '大江橋',englishName: 'Oie Bridge',lngLat: [135.50110245, 34.69389403],desc: '御堂筋に架かる堂島川の橋。対となる淀屋橋と共に、美しいデザインで国の重要文化財に指定されています。',quiz: {q: '大江橋とデザインが対（ツイン）になっており、共に国の重要文化財に指定されている土佐堀川の橋はどれ？',choices: ['淀屋橋', '天神橋', '難波橋', '肥後橋'],ans: 0}},
  {id: 'oriental-ceramics-museum',name: '大阪市立東洋陶磁美術館',englishName: 'Museum of Oriental Ceramics, Osaka',lngLat: [135.50548299, 34.69340973],desc: '中之島公園内に位置し、安宅コレクョンをはじめとする世界最高峰の東洋陶磁器を収蔵する美術館。',quiz: {q: '大阪市立東洋陶磁美術館に収蔵されている、中国・宋時代の国宝の茶碗はどれでしょう？',choices: ['油滴天目茶碗', '曜変天目茶碗', '井戸茶碗', '黒楽茶碗'],ans: 0}},
  {id: 'dx-field',name: 'DXフィールド',englishName: 'DX Field',lngLat: [135.705002, 34.840312],desc: '行く機会がない',quiz: {q: '大阪市立東洋陶磁美術館に収蔵されている、中国・宋時代の国宝の茶碗はどれでしょう？',choices: ['油滴天目茶碗', '曜変天目茶碗', '井戸茶碗', '黒楽茶碗'],ans: 0}},
  {id: 'gym',name: '体育館',englishName: 'gym',lngLat: [135.707470, 34.841615],desc: '中之島公園内に位置し、安宅コレクョンをはじめとする世界最高峰の東洋陶磁器を収蔵する美術館。',quiz: {q: '大阪市立東洋陶磁美術館に収蔵されている、中国・宋時代の国宝の茶碗はどれでしょう？',choices: ['油滴天目茶碗', '曜変天目茶碗', '井戸茶碗', '黒楽茶碗'],ans: 0}},
  {id: 'soccer-field',name: 'サッカーコート',englishName: 'Soccer field',lngLat: [135.706151, 34.842087],desc: '大工大のサッカーコート',quiz: {q: '基礎スポーツ科学bの外科目は？',choices: ['野球', 'サッカー', 'テニス', '卓球'],ans: 1}},
  {id: 'sasatani-park',name: '笹谷公園',englishName: 'Sasatani Park',lngLat: [135.708704, 34.841171],desc: 'よく見かけるけど行かない',quiz: {q: '近くにある施設は？',choices: ['警察署', '病院', '消防署', '交番'],ans: 3}},
  {id: 'baseball-stadium',name: '野球場',englishName: 'Baseball Stadium',lngLat: [135.704836, 34.843100],desc: '野球部が活動している',quiz: {q: '大阪工業大学からプロ野球ドラフト会議で指名された人は？',choices: ['岡田啓吾', '馬場拓海', '岡田光平', '石井康輝'],ans: 2}},
];

// Requested Osaka riverfront collection. Existing records are overridden by id,
// while missing records are appended once so map and card ids stay stable.
const OSAKA_SPOT_COMPLETIONS = [
  { id: 'oie-bridge', name: '大江橋', englishName: 'Oe Bridge', lngLat: [135.501144, 34.694646], desc: '1935年完成。淀屋橋とともに公募デザインで建設され、国の重要文化財に指定された橋です。', trivia: '景観に配慮した鉄筋コンクリート造アーチ橋として設計され、重要文化財に指定されています。', quiz: { q: '1935年に完成した大江橋と淀屋橋は、デザインを公募し国の重要文化財にも指定されています。2つの橋に共通する建築様式はどれ？', choices: ['鉄筋コンクリート造のアーチ橋', '木造の太鼓橋', '鉄骨の吊り橋'], ans: 0 } },
  { id: 'yodoyabashi-bridge', name: '淀屋橋', englishName: 'Yodoyabashi Bridge', lngLat: [135.500990, 34.692967], desc: '土佐堀川に架かる、御堂筋を代表する歴史ある橋です。', trivia: '豪商・淀屋が私財を投じて架けたことが橋の名の由来です。', quiz: { q: '江戸時代、この橋を架けて米市を開き、大阪の商業発展に貢献した豪商の名前は？', choices: ['淀屋', '鴻池屋', '住友屋'], ans: 0 } },
  { id: 'suisho-bridge', name: '水晶橋', englishName: 'Suisho Bridge', lngLat: [135.502999, 34.694540], desc: '堂島川に架かる歩行者専用橋。夜景や水辺の散策で親しまれています。', trivia: '1929年に河川浄化用の可動堰として建設され、後に歩行者専用橋となりました。', quiz: { q: '水晶橋はもともと橋としてではなく、どのような目的で作られた施設でしょう？', choices: ['川の水質を浄化するための可動堰（せき）', '船の倉庫', '展望タワー'], ans: 0 } },
  { id: 'namba-bridge', name: '難波橋', englishName: 'Naniwa Bridge', lngLat: [135.507061, 34.692611], desc: '堺筋が通る中之島の歴史ある橋。橋の四隅にライオン像があります。', trivia: '親柱に鎮座する阿吽（あうん）のライオン像から「ライオン橋」と呼ばれています。', quiz: { q: '橋の四隅にライオンの像が置かれていることから、難波橋は何という愛称で親しまれている？', choices: ['ライオン橋', 'キング橋', '虎の橋'], ans: 0 } },
  { id: 'hokonagashi-bridge', name: '鉾流橋', englishName: 'Hokonagashi Bridge', lngLat: [135.504826, 34.694171], desc: '天神祭の鉾流神事が行われる堂島川の橋です。', trivia: '祭りの始まりを告げる「鉾流神事」で、ここから神鉾が流されます。', quiz: { q: '毎年7月の「天神祭」で、この橋から川へ流される神事に使われるものは何？', choices: ['神鉾（かみほこ）', '折り鶴', '灯籠'], ans: 0 } },
  { id: 'tenjinbashi-bridge', name: '天神橋', englishName: 'Tenjinbashi Bridge', lngLat: [135.511763, 34.691376], desc: '大川に架かる浪華三大橋のひとつ。江戸時代には幕府が管理する公儀橋でした。', trivia: '大川に架かる格式高い3つの橋は「浪華三大橋」と称えられました。', quiz: { q: '江戸時代、幕府が直接管理していた「公儀橋」として、難波橋・天満橋とともに何と呼ばれていた？', choices: ['浪華三大橋', '水都三兄弟', '大阪三名橋'], ans: 0 } },
  { id: 'le-pont-de-ciel', name: 'ルポンドシエル', englishName: 'Le Pont de Ciel', lngLat: [135.50233251632497, 34.69227802446234], desc: '旧大林組本店ビルにある、歴史あるフランス料理店です。', trivia: '1926年竣工のレトロビル「旧大林組本店ビル」の1階に位置しています。', quiz: { q: 'フランス語で「天に架かる橋」を意味する名を持つこの老舗フレンチは、どの橋のたもとの歴史的建築（旧大林組本店）にある？', choices: ['天神橋のたもと', '淀屋橋のたもと', '肥後橋のたもと'], ans: 0 } },
  { id: 'kitahama-terrace', name: '北浜テラス', englishName: 'Kitahama Terrace', lngLat: [135.5055, 34.6912], desc: '土佐堀川沿いの川床テラスから、中之島の景色を楽しめます。', trivia: '水辺の風を感じながら、対岸の中央公会堂や中之島の緑を一望できます。', quiz: { q: '土佐堀川に張り出した川床「北浜テラス」から正面に見える、中之島のシンボル的な赤レンガ建築は何？', choices: ['大阪市中央公会堂', '大阪城天守閣', '通天閣'], ans: 0 } },
  { id: 'kitahama-retro', name: '北浜レトロ', englishName: 'Kitahama Retro', lngLat: [135.5063, 34.6913], desc: '1912年築の英国風洋館。北浜の歴史を伝える登録有形文化財です。', trivia: '金融街・北浜の歴史を伝える国の登録有形文化財の洋館です。', quiz: { q: '1912年（明治45年）に建てられた英国風の純洋館「北浜レトロ」は、もともと何の会社として建てられた？', choices: ['株の仲買商（証券会社）', '郵便局', '紅茶の輸入商社'], ans: 0 } },
  { id: 'central-hall', name: '大阪市中央公会堂', englishName: 'Osaka City Central Public Hall', lngLat: [135.50403026, 34.69352882], desc: '中之島に建つネオ・ルネサンス様式の歴史的建築。1918年に完成しました。', trivia: '市民の文化・芸術の殿堂として岩本栄之助の寄付により1918年に完成しました。', quiz: { q: '大阪市中央公会堂の建設費100万円（当時）を全額寄付した、大阪の株式仲買人は誰？', choices: ['岩本栄之助', '五代友厚', '渋沢栄一'], ans: 0 } },
  { id: 'nakanishima-park', name: '中之島公園', englishName: 'Nakanoshima Park', lngLat: [135.5080964, 34.69230774], desc: '堂島川と土佐堀川に挟まれた、大阪市最初の公園です。', trivia: '水辺のオアシスで、約310品種・3,700株のバラが咲き誇ります。', quiz: { q: '1891年に大阪市で最初の公園として誕生した中之島公園。春と秋に見頃を迎える名所は何園？', choices: ['バラ園', 'チューリップ園', 'あじさい園'], ans: 0 } },
  { id: 'oriental-ceramics-museum', name: '大阪市立東洋陶磁美術館', englishName: 'The Museum of Oriental Ceramics, Osaka', lngLat: [135.5056, 34.6929], desc: '中之島公園内にある、東洋陶磁を専門とする美術館です。', trivia: '国宝2件・重要文化財13件を含む世界的な東洋陶磁コレクションを所蔵しています。', quiz: { q: '東洋陶磁美術館が誇る世界屈指のコレクションの中心となっている、旧財閥グループが寄贈した陶磁器コレクションの名前は？', choices: ['安宅コレクション', '三井コレクション', '岩崎コレクション'], ans: 0 } },
  { id: 'osaka-castle', name: '大阪城', englishName: 'Osaka Castle', lngLat: [135.52585207, 34.68724701], desc: '大阪を代表する城郭で、現在の天守閣は市民の寄付によって復興されました。', trivia: '外濠・内濠の水辺に囲まれた水都大阪の象徴で、1931年に市民の寄付で復興されました。', quiz: { q: '現在の大阪城天守閣（3代目）が市民の寄付によって復興されたのは西暦何年？', choices: ['1931年（昭和6年）', '1615年', '1970年'], ans: 0 } },
  { id: 'fujita-museum', name: '藤田美術館', englishName: 'Fujita Museum', lngLat: [135.52523504, 34.69488582], desc: '大川沿いにある、藤田伝三郎ゆかりの美術館です。', trivia: '曜変天目茶碗をはじめとする9件の国宝を所蔵する日本有数の美術館です。', quiz: { q: '大川沿いにある藤田美術館を創設した明治期の実業家・藤田伝三郎が収集した美術品には、国宝が何件含まれている？', choices: ['9件', '1件', '25件'], ans: 0 } },
  { id: 'zouheikyoku', name: '造幣局', englishName: 'Japan Mint', lngLat: [135.52109882, 34.69657722], desc: '大川沿いにある造幣局。春には桜の通り抜けで知られます。', trivia: '明治16年から続く伝統行事で、約140品種の八重桜が大川沿いを彩ります。', quiz: { q: '毎年4月中旬の1週間だけ一般開放される、大川沿いの造幣局の春の風物詩といえば何？', choices: ['桜の通り抜け', '藤棚のライトアップ', '菊人形展'], ans: 0 } },
].map(spot => ({ ...spot, category: '観光スポット', image: '', ukiyoeImage: '' }));

const EDO_NAMES = {
  'nakanishima-park': '中之島',
  'osaka-castle-pier': '大坂城',
  'zouheikyoku': '川崎村（造幣局周辺）',
  'osaka-castle': '大坂城',
  'hachikenya-pier': '八軒家浜',
  'tenjinbashi-bridge': '天神橋',
  'oie-bridge': '大江橋',
  'oriental-ceramics-museum': '中之島',
};

const SPOT_COMPLETION_BY_ID = new Map(OSAKA_SPOT_COMPLETIONS.map(spot => [spot.id, spot]));
const COMPLETED_SPOTS_BASE_DATA = SPOTS_BASE_DATA.map(spot => ({ ...spot, ...(SPOT_COMPLETION_BY_ID.get(spot.id) || {}) }));
const EXISTING_SPOT_IDS = new Set(SPOTS_BASE_DATA.map(spot => spot.id));
const PHOTO_IMAGE_FILES = {
  'oie-bridge': 'ooebashi.jpg', 'yodoyabashi-bridge': 'yodoyabashi.jpg', 'suisho-bridge': 'suisyoubashi.jpg',
  'namba-bridge': 'naniwabashi.jpg', 'tenjinbashi-bridge': 'tenjinbashi.jpg', 'le-pont-de-ciel': 'rupon.jpg',
  'kitahama-terrace': 'kitahamaterasu.jpg', 'kitahama-retro': 'kitahamaretoro.jpg', 'central-hall': 'centralhall.jpg',
  'cosmos-kitayama': 'cosmos-kitayama.jpg', 'fujita-museum': 'fujita.jpg', 'kitayama-park': 'kitayama-park.jpg',
  'nakanishima-park': 'nakanosimapark.jpg', 'oit-hirakata': 'oit-hirakata.jpg', 'osaka-castle-pier': 'osaka-castle-pier.jpg',
  zouheikyoku: 'zouheikyoku.jpg', 'baseball-stadium': 'baseball-stadium.jpg', 'dx-field': 'dx-field.jpg',
  'sasatani-park': 'sasatani-park.jpg', 'soccer-field': 'soccer-field.png', 'oriental-ceramics-museum': 'touyoutouji.jpg',
  'osaka-castle': 'osakacastle.jpg', 'hachikenya-pier': 'osaka-castle-pier.jpg', 'hokonagashi-bridge': 'tenjinbashi.jpg',
};
export const SPOTS_DATA = [...[...COMPLETED_SPOTS_BASE_DATA, ...OSAKA_SPOT_COMPLETIONS.filter(spot => !EXISTING_SPOT_IDS.has(spot.id))].map((spot, index) => ({
  ...spot,
  edoName: EDO_NAMES[spot.id] || '—',
  ukiyoeImage: ({
    'oie-bridge': 'ooebashi.webp', 'yodoyabashi-bridge': 'yodoyabashi.webp', 'suisho-bridge': 'suisyoubashi.webp',
    'namba-bridge': 'naniwabashi.webp', 'tenjinbashi-bridge': 'tenjinbashi.webp', 'le-pont-de-ciel': 'rupon.webp',
    'kitahama-terrace': 'kitahamaterasu.webp', 'kitahama-retro': 'kitahamaretro.webp', 'central-hall': 'osakacentralhall.webp',
    'cosmos-kitayama': 'cosmos.webp', 'fujita-museum': 'fujita.webp', 'kitayama-park': 'kitayama-park.webp',
    'nakanishima-park': 'nakanoshimapark.webp', 'oit-hirakata': 'oit-hirakata.webp', 'osaka-castle-pier': 'osaka-castle-pier.webp',
    zouheikyoku: 'zouheikyoku.webp', 'baseball-stadium': 'baseball.webp', 'dx-field': 'dxfield.webp',
    'sasatani-park': 'sasatani-park.webp', 'soccer-field': 'soccer-field.webp', 'oriental-ceramics-museum': 'touyoutouji.webp',
    'osaka-castle': 'osakacastle.webp', 'hachikenya-pier': 'osaka-castle-pier.webp', 'hokonagashi-bridge': 'tenjinbashi.webp',
  })[spot.id] ? `/images/spots-illust/${({
    'oie-bridge': 'ooebashi.webp', 'yodoyabashi-bridge': 'yodoyabashi.webp', 'suisho-bridge': 'suisyoubashi.webp',
    'namba-bridge': 'naniwabashi.webp', 'tenjinbashi-bridge': 'tenjinbashi.webp', 'le-pont-de-ciel': 'rupon.webp',
    'kitahama-terrace': 'kitahamaterasu.webp', 'kitahama-retro': 'kitahamaretro.webp', 'central-hall': 'osakacentralhall.webp',
    'cosmos-kitayama': 'cosmos.webp', 'fujita-museum': 'fujita.webp', 'kitayama-park': 'kitayama-park.webp',
    'nakanishima-park': 'nakanoshimapark.webp', 'oit-hirakata': 'oit-hirakata.webp', 'osaka-castle-pier': 'osaka-castle-pier.webp',
    zouheikyoku: 'zouheikyoku.webp', 'baseball-stadium': 'baseball.webp', 'dx-field': 'dxfield.webp',
    'sasatani-park': 'sasatani-park.webp', 'soccer-field': 'soccer-field.webp', 'oriental-ceramics-museum': 'touyoutouji.webp',
    'osaka-castle': 'osakacastle.webp', 'hachikenya-pier': 'osaka-castle-pier.webp', 'hokonagashi-bridge': 'tenjinbashi.webp',
  })[spot.id]}` : '',
  photoImage: PHOTO_IMAGE_FILES[spot.id] ? `/images/spots-photo/${PHOTO_IMAGE_FILES[spot.id]}` : '',
  image: PHOTO_IMAGE_FILES[spot.id] ? `/images/spots-photo/${PHOTO_IMAGE_FILES[spot.id]}` : '',
  trivia: spot.trivia || `${spot.name}は、大阪の水辺の歴史と人々の暮らしを今に伝える場所です。周辺の町並みや水運の記憶にも目を向けてみましょう。`,
  spotNumber: index + 1,
}))];
