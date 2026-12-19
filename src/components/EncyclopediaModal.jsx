import React, { useEffect, useRef, useState } from 'react';
import { SPOTS_DATA } from '../constants/spots';
import { useTranslation } from '../contexts/LanguageContext.jsx';
import { UkiyoePlaceholder } from './CardPackModal';
import { getCardImageSources } from '../utils/cardImages';

const styles = `.ency-overlay{position:fixed;inset:calc(var(--header-height, 48px) + env(safe-area-inset-top)) 0 calc(82px + env(safe-area-inset-bottom));z-index:9990;background:#11424faa;backdrop-filter:blur(10px);display:flex;align-items:center;justify-content:center;padding:0 14px 14px}.ency-shell{width:min(100%,820px);height:min(94vh,900px);max-height:100%;display:flex;flex-direction:column;overflow:hidden;border-radius:22px;background:#f8f5ee;padding:8px 18px 18px;box-sizing:border-box}.ency-head{display:flex;align-items:center;justify-content:space-between;gap:8px;padding:8px}.ency-head h2{min-width:0;flex:1;font-size:clamp(15px,4vw,21px);line-height:1.25}.ency-head button{flex:none;white-space:nowrap;padding:10px 12px;border:1px solid #b6dce8;border-radius:12px;background:#fff;color:#174b5a;font-size:clamp(12px,3.2vw,14px);font-weight:700;line-height:1.2}.ency-head .ency-mode{background:#287f9b;color:white;border-color:#287f9b}.ency-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(min(100%,154px),1fr));grid-auto-rows:auto;align-content:start;gap:14px;overflow:auto;overscroll-behavior:contain;min-height:0;padding:2px 4px 10px}.ency-grid .ency-tile{position:relative;display:flex!important;flex-direction:column!important;align-items:stretch!important;justify-content:flex-start!important;width:100%!important;height:auto!important;aspect-ratio:3/4;min-width:0;min-height:0!important;padding:0!important;border:1px solid #d8e7e9!important;border-radius:16px!important;background:#fff!important;overflow:hidden!important;box-sizing:border-box!important;text-align:left;box-shadow:0 5px 14px #174b5a18;white-space:normal!important}.ency-grid .ency-tile:disabled{opacity:.72}.ency-grid .ency-art{position:relative;width:100%;height:auto!important;min-height:0;flex:1 1 auto!important;overflow:hidden;background:linear-gradient(145deg,#dbeafe,#effaff)}.ency-grid .ency-art>div{width:100%;height:100%}.ency-grid .ukiyoe-placeholder{width:100%;height:100%;border-radius:0;background:#effaff}.ency-grid .ukiyoe-photo{object-fit:contain}.ency-grid .ency-art>div>svg{width:100%;height:100%;object-fit:contain}.ency-grid .ency-title{display:flex;align-items:center;justify-content:center;flex:0 0 52px;width:100%;min-height:52px;padding:8px 9px!important;box-sizing:border-box;color:#174b5a!important;font-size:14px;line-height:1.3;text-align:center;overflow-wrap:anywhere}.ency-earned{position:absolute;right:7px;top:7px;z-index:2;padding:5px 8px;border-radius:999px;background:#0284c7;color:#fff!important;font-size:10px;font-weight:800;line-height:1;box-shadow:0 2px 8px #082f4940}.ency-detail{position:fixed;inset:0;z-index:19001;background:#11424fee;display:grid;place-items:center;padding:12px}.ency-detail-panel{width:min(100%,430px);height:min(92vh,760px);display:flex;flex-direction:column;align-items:center;gap:10px;color:white}.ency-detail-head{width:100%;display:flex;justify-content:space-between}.ency-card-row{display:flex;align-items:center;gap:8px;flex:1;min-height:0}.ency-card-perspective{perspective:1200px;width:min(280px,70vw,40vh);height:auto;aspect-ratio:2 / 3;touch-action:pan-y}.ency-card-inner{position:relative;width:100%;height:100%;transform-style:preserve-3d;transition:transform .6s}.ency-card-inner.flipped{transform:rotateY(180deg)}.ency-face{position:absolute;inset:0;backface-visibility:hidden;-webkit-backface-visibility:hidden;border-radius:16px;background:#f8f5ee;color:#174b5a;padding:14px;box-sizing:border-box;overflow:hidden}.ency-front{display:flex;flex-direction:column;padding:0}.ency-front .ency-art{position:relative;width:100%;height:auto;min-height:0;flex:1 1 0%;overflow:hidden;border-radius:16px}.ency-front .ency-art .ukiyoe-placeholder{width:100%;height:100%;border-radius:0}.ency-front h3{flex:none;width:100%;margin:0;padding:10px 8px;box-sizing:border-box;text-align:center}.ency-back{transform:rotateY(180deg);overflow-x:hidden;overflow-y:auto;scrollbar-width:none}.ency-back::-webkit-scrollbar{display:none}.ency-back p{line-height:1.7}.ency-nav button,.ency-detail-head button,.ency-actions button{padding:9px;border:0;border-radius:10px}.ency-actions{display:flex;gap:12px}.ency-mode{padding:10px;border:0;border-radius:20px;background:#287f9b;color:white}@media(max-width:480px){.ency-overlay{inset:calc(var(--header-height, 48px) + env(safe-area-inset-top)) 0 calc(76px + env(safe-area-inset-bottom));padding:0 8px 8px}.ency-shell{width:100%;height:100%;padding:0 12px 12px;border-radius:18px}.ency-head{display:flex;gap:6px;padding:4px 2px 10px}.ency-head h2{margin:0;font-size:19px;line-height:1.25}.ency-head button{padding:10px 12px;font-size:13px}.ency-grid{grid-template-columns:repeat(2,minmax(0,1fr));grid-auto-rows:auto;gap:10px}.ency-grid .ency-tile{height:auto!important;aspect-ratio:3/4}.ency-grid .ency-title{flex-basis:50px;min-height:50px;padding:7px 6px!important;font-size:13px;line-height:1.25}.ency-detail{padding:8px}.ency-detail-panel{height:100%;max-height:100%;gap:8px}.ency-card-row{width:100%;gap:4px}.ency-card-perspective{width:min(280px,72vw);height:auto;max-width:280px;max-height:min(46dvh,360px);aspect-ratio:3 / 4;flex:none}.ency-nav button,.ency-detail-head button,.ency-actions button{min-height:42px;padding:10px 12px}.ency-actions{padding-bottom:env(safe-area-inset-bottom)}}
`;

const responsiveStyles = `
.ency-overlay { background-color: #FCFAF5 !important; background-image: radial-gradient(ellipse at 8% 10%, rgba(125,205,224,.23), transparent 32%), radial-gradient(ellipse at 92% 18%, rgba(165,220,194,.2), transparent 30%), url('/images/paper-texture.jpg') !important; background-size: auto, auto, 420px auto !important; background-repeat: no-repeat, no-repeat, repeat !important; }
.ency-shell { background: rgba(252,250,245,.9) !important; border: 1px solid rgba(255,255,255,.88) !important; box-shadow: 0 12px 32px rgba(73,103,103,.12), inset 0 1px 0 #fff !important; }
.ency-head { flex: 0 0 auto; min-height: 44px; box-sizing: border-box; border: 1px solid rgba(255,255,255,.9); border-radius: 18px; background-color: rgba(252,250,245,.76); background-image: radial-gradient(ellipse at 12% 20%,rgba(125,205,224,.24),transparent 48%),radial-gradient(ellipse at 88% 78%,rgba(165,220,194,.2),transparent 48%),linear-gradient(135deg,rgba(255,255,255,.68),rgba(188,228,224,.22)); -webkit-backdrop-filter: blur(12px) saturate(1.15); backdrop-filter: blur(12px) saturate(1.15); box-shadow: inset 0 1px 0 #fff, 0 5px 16px rgba(90,130,130,.08); }
.ency-grid .ency-tile { background: linear-gradient(145deg,#fff,#FCFAF5) !important; border-color: rgba(255,255,255,.94) !important; box-shadow: 0 7px 18px rgba(77,105,105,.14), inset 0 1px 0 #fff !important; }
.ency-detail { position: fixed; top: 0; left: 0; right: 0; bottom: 0; z-index: 19001; display: flex; align-items: stretch; justify-content: center; padding: 0 12px; box-sizing: border-box; overflow: hidden; background-color: #FCFAF5 !important; background-image: radial-gradient(ellipse at 5% 10%,rgba(125,205,224,.25),transparent 35%),radial-gradient(ellipse at 95% 16%,rgba(165,220,194,.22),transparent 32%),url('/images/paper-texture.jpg') !important; background-size: auto,auto,420px auto !important; background-repeat:no-repeat,no-repeat,repeat !important; border-radius: 0 !important; box-shadow: none !important; }
.ency-detail-panel { width: min(100%,430px); height: 100%; min-height: 0; max-height: 100%; padding-top: calc(var(--header-height, 56px) + 12px); padding-bottom: calc(var(--dock-height, 84px) + 12px); box-sizing: border-box; display:flex; flex-direction:column; justify-content:space-between; align-items:center; gap: clamp(4px,1.4vh,12px); color:#4A453E !important; }
.ency-detail-head { flex: 0 0 44px; align-items:center; }
.ency-card-row { width:100%; flex:1 1 auto; min-height:0; justify-content:center; gap:clamp(4px,2vw,12px); }
.ency-card-perspective { width:min(280px,70vw); height:auto; max-width:280px; max-height:min(46dvh,360px); aspect-ratio:3 / 4; flex:none; min-height:0; }
.ency-card-inner { height:100%; transform-style:preserve-3d; will-change:transform; }
.ency-card-inner.flipped { transform:rotateY(180deg); }
.ency-front .ency-art { position:relative; width:100%; height:0; min-height:0; flex:1 1 0%; overflow:hidden; }
.ency-front .ency-art > .ukiyoe-placeholder { position:absolute; inset:0; width:100%; height:100%; max-width:100%; max-height:100%; }
.ency-front .ency-art .ukiyoe-photo { display:block; width:100%; height:100%; max-width:100%; max-height:100%; object-fit:contain; object-position:center; }
.ency-front h3 { flex:0 0 auto; min-height:52px; }
.ency-face { background:#FFFDF9 !important; color:#4A453E !important; border:1px solid rgba(255,255,255,.96) !important; box-shadow:0 10px 28px rgba(80,121,126,.18), inset 0 1px 0 #fff !important; backface-visibility:hidden !important; -webkit-backface-visibility:hidden !important; transition:opacity .22s ease; }
.ency-front { opacity:1; }
.ency-back { transform:rotateY(180deg); opacity:0; pointer-events:none; padding:clamp(12px,3.5vw,18px) !important; font-size:clamp(12px,3.25vw,14px); overflow-x:hidden; overflow-y:auto; overscroll-behavior:contain; scrollbar-width:thin; }
.ency-card-inner.flipped .ency-front { opacity:0; pointer-events:none; }
.ency-card-inner.flipped .ency-back { opacity:1; pointer-events:auto; }
.ency-back h3 { margin:0 0 8px; font-size:clamp(15px,4vw,18px); line-height:1.3; }
.ency-back p { margin:0 0 10px; line-height:1.5; overflow-wrap:anywhere; }
.ency-nav button,.ency-detail-head button,.ency-actions button { width:44px; height:44px; min-width:44px; min-height:44px; padding:0 !important; display:grid; place-items:center; border-radius:50% !important; border:1px solid rgba(255,255,255,.98) !important; background:linear-gradient(145deg,rgba(255,255,255,.94),rgba(167,222,226,.5)) !important; color:#286477 !important; box-shadow:0 5px 16px rgba(67,126,142,.18),inset 0 1px 0 #fff !important; }
.ency-detail-head button { margin-right:auto; }
.ency-detail-head span { margin-left:auto; align-self:center; }
.ency-actions { flex:0 0 48px; display:flex; justify-content:center; gap:16px; padding:0 0 2px; }
.ency-actions button { width:48px; height:48px; }
.ency-detail-hint { flex:0 0 auto; margin:0; font-size:12px; line-height:1.3; text-align:center; }
.ency-head .ency-mode { background:linear-gradient(145deg,rgba(255,255,255,.92),rgba(167,222,226,.54)) !important; color:#286477 !important; border-color:rgba(255,255,255,.95) !important; }
.ency-grid { display:grid; grid-template-columns:repeat(auto-fill,minmax(145px,1fr)); gap:12px; align-items:start; }
.ency-grid .ency-tile { position:relative; width:100%; margin:0; transform:none; height:auto; min-height:0; max-height:none; aspect-ratio:auto; align-self:start; }
.ency-grid .ency-art { position:relative; width:100%; height:auto; aspect-ratio:3 / 4; flex:none; overflow:hidden; }
.ency-grid .ency-art .ukiyoe-placeholder { width:100%; height:100%; }
.ency-grid .ency-art .ukiyoe-photo { position:static; display:block; width:100%; height:100%; object-fit:cover; }
.ency-grid.card-style-illust .ency-title { display:none; }
.ency-grid.card-style-photo .ency-title { display:flex; flex:none; min-height:44px; }
.ency-overlay .ency-grid { display:grid!important; grid-template-columns:repeat(auto-fill,minmax(145px,1fr))!important; grid-auto-rows:max-content!important; align-content:start!important; align-items:start!important; gap:12px!important; overflow-y:auto!important; }
.ency-overlay .ency-grid > .ency-tile { position:relative!important; top:auto!important; margin:0!important; height:auto!important; min-height:0!important; transform:none!important; }
@media (max-height:650px) { .ency-detail-panel { gap:3px; } .ency-detail-head { flex-basis:40px; } .ency-nav button { width:40px; height:40px; min-width:40px; min-height:40px; } .ency-actions { flex-basis:40px; } .ency-actions button { width:42px; height:42px; min-width:42px; min-height:42px; } }
`;

function ActionIcon({ type }) {
  const common = { width: 22, height: 22, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true };
  const paths = {
    back: <><path d="M19 12H5" /><path d="m12 19-7-7 7-7" /></>,
    left: <path d="m15 18-6-6 6-6" />,
    right: <path d="m9 18 6-6-6-6" />,
    save: <><path d="M12 3v12" /><path d="m7 10 5 5 5-5" /><path d="M5 19h14" /></>,
    share: <><circle cx="18" cy="5" r="2.5" /><circle cx="6" cy="12" r="2.5" /><circle cx="18" cy="19" r="2.5" /><path d="m8.2 10.8 7.5-4.5M8.2 13.2l7.5 4.5" /></>,
  };
  return <svg {...common}>{paths[type]}</svg>;
}

export function EncyclopediaModal({ isOpen, onClose, obtainedCards = {} }) {
  const { t, cardStyle } = useTranslation();
  const [selectedId, setSelectedId] = useState(null);
  const [flipped, setFlipped] = useState(false);
  const touchStart = useRef(null);
  const suppress = useRef(false);

  useEffect(() => {
    if (!isOpen) {
      setSelectedId(null);
      setFlipped(false);
    }
  }, [isOpen]);

  if (!isOpen) return null;

  const waterBusCards = [
    { id: 'cruise-hachikenya-pier', name: '八軒家船着き場（水上バス）', englishName: 'Hachikenya Pier Water Bus Card', waterBusCardImage: '/images/water-bus/hachikenya_bus.jpeg', desc: '八軒家船着き場の水上バスクイズで獲得できる限定カードです。' },
    { id: 'cruise-osaka-castle', name: '大阪城（水上バス）', englishName: 'Osaka Castle Water Bus Card', waterBusCardImage: '/images/water-bus/osaka-castle_bus.jpeg', desc: '大阪城の水上バスクイズで獲得できる限定カードです。' },
    { id: 'cruise-zouheikyoku', name: '造幣局（水上バス）', englishName: 'Japan Mint Water Bus Card', waterBusCardImage: '/images/water-bus/zouhei-bus.jpeg', desc: '造幣局の水上バスクイズで獲得できる限定カードです。' },
  ];
  const cruiseCard = {
    id: 'suito-cruise-card',
    name: '水都クルーズ記念カード',
    englishName: 'Suito Cruise Memory',
    edoName: '水上バス限定',
    desc: '水上バスに乗船して大阪の水辺を巡った記念カードです。',
    trivia: 'クルーズ乗船完了時の特典として獲得しました。',
    waterBusCardImage: '/images/water-bus/congratulations.jpeg'
  };

  const allCards = [...SPOTS_DATA, ...waterBusCards, cruiseCard];
  const owned = allCards.filter((x) => obtainedCards[x.id]);
  const selected = owned.find((x) => x.id === selectedId);
  const index = owned.findIndex((x) => x.id === selectedId);

  const move = (dir) => {
    if (!owned.length) return;
    setSelectedId(owned[(index + dir + owned.length) % owned.length].id);
    setFlipped(false);
  };

  const localizedName = selected ? t(selected.name) : '';
  const localizedEdoName = selected ? t(selected.edoName || '') : '';
  const localizedDescription = selected ? t(selected.desc || '') : '';
  const localizedTrivia = selected ? t(selected.trivia || '') : '';
  const acquiredDate = obtainedCards[selected?.id]?.obtainedAt || t('記録なし');
  const text = `${localizedName}\n${localizedEdoName}\n${localizedDescription}\n${t('豆知識')}: ${localizedTrivia}\n${t('入手日')}: ${acquiredDate}\n${location.href}`;

  const makeImage = async () => {
    if (!selected) throw new Error('No card selected');
    const canvas = document.createElement('canvas');
    canvas.width = 900;
    canvas.height = 1200;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas is unavailable');

    for (const src of getCardImageSources(selected, cardStyle)) {
      try {
        const image = new Image();
        image.crossOrigin = 'anonymous';
        image.src = src;
        await new Promise((resolve, reject) => { image.onload = resolve; image.onerror = reject; });
        const scale = Math.min(canvas.width / image.naturalWidth, canvas.height / image.naturalHeight);
        const width = image.naturalWidth * scale;
        const height = image.naturalHeight * scale;
        ctx.drawImage(image, (canvas.width - width) / 2, (canvas.height - height) / 2, width, height);
        return await new Promise((resolve, reject) => canvas.toBlob(blob => blob ? resolve(blob) : reject(new Error('PNG encoding failed')), 'image/png'));
      } catch { /* Try the next source, including the configured photo fallback. */ }
    }
    throw new Error('Card image could not be loaded');
  };
  const save = async () => {
    let blob;
    try { blob = await makeImage(); }
    catch { alert(t('カード画像を読み込めませんでした')); return; }
    if (!blob) return;
    const u = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = u;
    a.download = `suito-card-${selected.id}.png`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(u), 1000);
  };

  const share = async () => {
    let blob;
    try { blob = await makeImage(); }
    catch { alert(t('カード画像を読み込めませんでした')); return; }
    const file = blob && new File([blob], `suito-card-${selected.id}.png`, { type: 'image/png' });
    try {
      if (file && navigator.share && navigator.canShare?.({ files: [file] })) {
        await navigator.share({ title: selected.name, text, files: [file] });
        return;
      }
      if (navigator.share) {
        await navigator.share({ title: selected.name, text, url: location.href });
        return;
      }
    } catch (e) {
      if (e.name === 'AbortError') return;
    }
    try {
      await navigator.clipboard.writeText(text);
      alert(t('カードの解説とURLをコピーしました。LINEなどに貼り付けて共有できます。'));
    } catch {
      window.prompt(t('LINEなどにコピーして共有してください'), text);
    }
  };

  const renderArt = (spot) => <UkiyoePlaceholder key={`${spot.id}-${cardStyle}`} spot={spot} className="ency-image" />;

  return (
    <>
      <style>{styles}</style>
      <style>{responsiveStyles}</style>
      <div className="ency-overlay" role="dialog" aria-modal="true" aria-label={t('歴史図鑑')}>
        <div className="ency-shell">
          <div className="ency-head">
            <h2>{t('水都・歴史図鑑')} {owned.length}/{allCards.length}</h2>
            <button className="ency-mode" onClick={() => owned.length && setSelectedId(owned[0].id)}>
              {t('カード閲覧')}
            </button>
          </div>
          <div className={`ency-grid card-style-${cardStyle}`}>
            {allCards.map((spot) => {
              const isOwned = Boolean(obtainedCards[spot.id]);
              return (
                <button
                  key={spot.id}
                  className="ency-tile"
                  disabled={!isOwned}
                  aria-label={`${t(isOwned ? '獲得済み' : '未獲得')}：${isOwned ? t(spot.name) : '???'}`}
                  onClick={() => {
                    setSelectedId(spot.id);
                    setFlipped(false);
                  }}
                >
                  <div className="ency-art">{isOwned && renderArt(spot)}</div>
                  {cardStyle === 'photo' && <strong className="ency-title">{isOwned ? t(spot.name) : '???'}</strong>}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {selected && (
        <div className="ency-detail">
          <div className="ency-detail-panel">
            <div className="ency-detail-head">
              <button type="button" aria-label={t('カード一覧に戻る')} title={t('カード一覧に戻る')} onClick={() => setSelectedId(null)}><ActionIcon type="back" /></button>
              <span>{index + 1} / {owned.length}</span>
            </div>
            <div className="ency-card-row">
              <div className="ency-nav">
                <button type="button" aria-label={t('前のカード')} title={t('前のカード')} onClick={() => move(-1)}><ActionIcon type="left" /></button>
              </div>
              <div
                className="ency-card-perspective"
                onTouchStart={(e) => {
                  touchStart.current = e.touches[0].clientX;
                  suppress.current = false;
                }}
                onTouchEnd={(e) => {
                  if (touchStart.current == null) return;
                  const dx = e.changedTouches[0].clientX - touchStart.current;
                  if (Math.abs(dx) >= 40) {
                    suppress.current = true;
                    move(dx < 0 ? 1 : -1);
                    setTimeout(() => {
                      suppress.current = false;
                    }, 350);
                  }
                  touchStart.current = null;
                }}
                onClick={() => {
                  if (!suppress.current) setFlipped((v) => !v);
                }}
              >
                <div key={selected.id} className={`ency-card-inner${flipped ? ' flipped' : ''} card-style-${cardStyle}`}>
                  <div className="ency-face ency-front">
                    <div className="ency-art">{renderArt(selected)}</div>
                    <h3>{t(selected.name)}</h3>
                  </div>
                  <div className="ency-face ency-back">
                    <h3>{t(selected.name)}</h3>
                    <p>
                      <strong>{t('江戸時代の呼び名')}</strong>
                      <br />
                      {t(selected.edoName || '—')}
                    </p>
                    <p>
                      <strong>{t('場所の解説')}</strong>
                      <br />
                      {t(selected.desc || '解説は準備中です。')}
                    </p>
                    <p>
                      <strong>{t('豆知識')}</strong>
                      <br />
                      {t(selected.trivia || '—')}
                    </p>
                  </div>
                </div>
              </div>
              <div className="ency-nav">
              <button type="button" aria-label={t('次のカード')} title={t('次のカード')} onClick={() => move(1)}><ActionIcon type="right" /></button>
              </div>
            </div>
            <p>{t('タップで裏返す')}<br/>{t('左右にスワイプしてカードを切り替える')}</p>
            <div className="ency-actions">
              <button type="button" aria-label={t('カード画像を保存')} title={t('カード画像を保存')} onClick={save}><ActionIcon type="save" /></button>
              <button type="button" aria-label={t('カードを共有')} title={t('カードを共有')} onClick={share}><ActionIcon type="share" /></button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
