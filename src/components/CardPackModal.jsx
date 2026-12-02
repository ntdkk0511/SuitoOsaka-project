import React, { useEffect, useRef, useState } from 'react';

function UkiyoePlaceholder({ spot, className = '', containerStyle, photoStyle }) {
  const [imageFailed, setImageFailed] = useState(false);
  return <div className={`ukiyoe-placeholder ${className}`} style={containerStyle}>
    {!imageFailed && spot.ukiyoeImage && <img className="ukiyoe-photo" style={photoStyle} src={spot.ukiyoeImage} alt={`${spot.name}の浮世絵`} onError={() => setImageFailed(true)} />}
    <svg className={imageFailed || !spot.ukiyoeImage ? '' : 'ukiyoe-fallback'} viewBox="0 0 240 300" role="img" aria-label={`${spot.name}の水辺のイラスト`}><defs><linearGradient id="ukiyoe-sky" x2="0" y2="1"><stop stopColor="#dff4f5"/><stop offset="1" stopColor="#f7efe1"/></linearGradient></defs><rect width="240" height="300" fill="url(#ukiyoe-sky)"/><circle cx="179" cy="62" r="26" fill="#d99b72" opacity=".7"/><path d="M0 194 Q45 170 88 192 T174 188 T240 191 V300 H0Z" fill="#80cfe3"/><path d="M0 222 Q58 204 112 222 T240 220 V300 H0Z" fill="#287f9b"/><path d="M26 185 L44 115 62 185 M152 188 L174 102 198 188" fill="#f8f5ee" stroke="#795e51" strokeWidth="5"/><path d="M12 186 H80 M136 188 H215" stroke="#795e51" strokeWidth="7"/></svg>
  </div>;
}

export default function CardPackModal({ spot, isBuddyClear = false, onComplete, onCollect }) {
  const [progress, setProgress] = useState(0);
  const [phase, setPhase] = useState('sealed');
  const [storing, setStoring] = useState(false);
  const [drag, setDrag] = useState(null);
  const [tilt, setTilt] = useState({ x: 0, y: 0, shineX: 50, shineY: 50 });
  const cardRef = useRef(null);
  const slotRef = useRef(null);
  const storingRef = useRef(false);
  const lastBuzz = useRef(0);
  const opened = phase !== 'sealed' && phase !== 'tearing';
  useEffect(() => { if (phase !== 'burst') return undefined; const timer = window.setTimeout(() => setPhase('reveal'), 1700); return () => window.clearTimeout(timer); }, [phase]);
  const beginTear = (event) => {
    if (phase !== 'sealed' && phase !== 'tearing') return;
    const rect = event.currentTarget.getBoundingClientRect();
    if (event.clientY < rect.top - 12 || event.clientY > rect.bottom + 18) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    setDrag({ pointerId: event.pointerId, startX: event.clientX, initial: Math.max(0, Math.min(1, (event.clientX - rect.left) / rect.width)), left: rect.left, width: rect.width }); setPhase('tearing');
  };
  const moveTear = (event) => {
    if (!drag || event.pointerId !== drag.pointerId) return;
    const amount = Math.max(0, Math.min(1, drag.initial + (event.clientX - drag.startX) / drag.width)); setProgress(amount);
    if (navigator.vibrate && Date.now() - lastBuzz.current > 85 && amount < .75) { navigator.vibrate(10); lastBuzz.current = Date.now(); }
    if (amount >= 1) { setDrag(null); setProgress(1); setPhase('burst'); if (navigator.vibrate) navigator.vibrate([10, 25, 14]); }
  };
  const endTear = (event) => { if (!drag || event.pointerId !== drag.pointerId) return; setDrag(null); if (progress >= .75) { setProgress(1); setPhase('burst'); if (navigator.vibrate) navigator.vibrate([10, 25, 14]); } else { setPhase('returning'); window.setTimeout(() => { setProgress(0); setPhase(current => current === 'returning' ? 'sealed' : current); }, 360); } };
  const moveCardPreview = (event) => {
    const rect = cardRef.current?.getBoundingClientRect();
    if (!rect || storing) return;
    const x = Math.max(0, Math.min(1, (event.clientX - rect.left) / rect.width));
    const y = Math.max(0, Math.min(1, (event.clientY - rect.top) / rect.height));
    setTilt({ x: (0.5 - y) * 18, y: (x - 0.5) * 20, shineX: x * 100, shineY: y * 100 });
  };
  const resetCardPreview = () => setTilt({ x: 0, y: 0, shineX: 50, shineY: 50 });
  const storeCard = async (event) => {
    event?.stopPropagation();
    if (storingRef.current || phase !== 'reveal') return;
    storingRef.current = true;
    const rect = cardRef.current?.getBoundingClientRect();
    const slotRect = slotRef.current?.getBoundingClientRect();
    const dx = rect && slotRect ? slotRect.left + slotRect.width / 2 - (rect.left + rect.width / 2) : 0;
    const dy = rect && slotRect ? slotRect.top + slotRect.height / 2 - (rect.top + rect.height / 2) : 0;
    try { await onCollect?.(); } catch (error) { console.error('Card collection save failed', error); }
    cardRef.current?.style.setProperty('--store-x', `${dx}px`);
    cardRef.current?.style.setProperty('--store-y', `${dy}px`);
    setStoring(true);
    window.setTimeout(() => onComplete?.(), 850);
  };
  const handleKey = (event) => { if ((event.key === 'Enter' || event.key === ' ') && phase === 'sealed') { setProgress(1); setPhase('burst'); } };
  return <div className="cardpack-overlay" role="dialog" aria-modal="true" aria-label="街の記憶を開く">
    <style>{`
      .cardpack-overlay{--paper:#f8f5ee;position:fixed;inset:0;z-index:12000;display:grid;place-items:center;padding:18px;background:radial-gradient(ellipse at 50% 45%,rgba(128,207,227,.28),transparent 46%),rgba(12,43,54,.86);backdrop-filter:blur(12px);overflow:hidden;color:#f2fbfa}
      .cardpack-scene{position:relative;width:min(92vw,390px);height:min(660px,88vh);display:grid;place-items:center;perspective:1100px;z-index:1;touch-action:pan-y}.cardpack-title{position:absolute;top:3%;margin:0;text-align:center;font-size:19px;letter-spacing:.12em;font-weight:650}.cardpack-subtitle{position:absolute;top:9%;margin:0;color:#c9e8ed;font-size:11px;letter-spacing:.18em}
      .collection-board{position:absolute;inset:18% 2% 15%;display:grid;grid-template-columns:repeat(3,1fr);gap:10px;opacity:0;transform:translateY(18px);transition:opacity .55s,transform .65s;pointer-events:none}.collection-board.visible{opacity:1;transform:none;pointer-events:none}.collection-slot{position:relative;border:1px solid #b5e6eb55;border-radius:10px;background:#d7f5f20c;display:grid;place-items:center;overflow:hidden}.collection-slot:before{content:'';position:absolute;inset:6px;border:1px dashed #d8f8f588;border-radius:6px}.collection-slot.current{border-color:#f8d99c;box-shadow:0 0 20px #f4d18a88;background:#fff1c01c}.slot-silhouette{width:72%;height:75%;border-radius:5px;background:linear-gradient(#e9f8f633,#e9f8f60a);clip-path:polygon(50% 0,90% 18%,86% 85%,50% 100%,14% 85%,10% 18%)}.slot-label{position:absolute;bottom:5px;font-size:8px;color:#d8f3f0;white-space:nowrap;max-width:90%;overflow:hidden;text-overflow:ellipsis}
      .pack-body{position:absolute;z-index:2;width:min(260px,68vw);height:340px;top:calc(50% - 139px);border:1px solid #e4f8f5;border-radius:0 0 18px 18px;background:linear-gradient(155deg,#80cfe3,#287f9b 75%);box-shadow:0 24px 65px #001e2c80,inset 0 1px 0 #fff9;display:grid;place-items:center;overflow:hidden;transition:transform .2s,opacity .45s}.pack-body.slide{transform:translateY(105px) rotate(-3deg);opacity:.35;pointer-events:none}.crimp{position:absolute;left:0;right:0;top:0;height:13px;background:linear-gradient(180deg,#d5fbf3,#55b8cc);clip-path:polygon(0 0,100% 0,100% 55%,97% 100%,94% 55%,91% 100%,88% 55%,85% 100%,82% 55%,79% 100%,76% 55%,73% 100%,70% 55%,67% 100%,64% 55%,61% 100%,58% 55%,55% 100%,52% 55%,49% 100%,46% 55%,43% 100%,40% 55%,37% 100%,34% 55%,31% 100%,28% 55%,25% 100%,22% 55%,19% 100%,16% 55%,13% 100%,10% 55%,7% 100%,4% 55%,0 100%)}.pack-seal{position:relative;z-index:1;text-align:center;line-height:1.8;letter-spacing:.16em;font-family:Georgia,serif;text-shadow:0 2px 9px #14566b}.pack-seal strong{display:block;font-size:25px}.pack-seal small{display:block;font-size:10px;letter-spacing:.2em}.river-mark{display:block;width:128px;height:74px;margin:14px auto 0}
      .tear-layer{position:absolute;z-index:5;top:calc(50% - 201px);width:min(260px,68vw);height:62px;touch-action:none;cursor:grab;transform-style:preserve-3d;user-select:none}.tear-layer:active{cursor:grabbing}.tear-base{position:absolute;inset:0;background:linear-gradient(135deg,#80cfe3,#287f9b 78%);border:1px solid #efffff;border-bottom:2px dashed #fff;border-radius:7px 7px 0 0;box-shadow:inset 0 1px 0 #fff9;overflow:hidden}.tear-base:after{content:'';position:absolute;inset:0;background:linear-gradient(110deg,transparent 35%,#fff5 49%,transparent 62%);background-size:220% 100%;animation:tear-shimmer 2.1s ease-in-out infinite;pointer-events:none}.tear-torn{position:absolute;left:0;top:0;width:var(--tear-progress,0%);height:100%;overflow:visible;clip-path:polygon(0 0,100% 0,100% 82%,96% 70%,92% 84%,88% 68%,84% 83%,80% 70%,76% 84%,72% 68%,68% 83%,64% 69%,60% 84%,56% 68%,52% 83%,48% 69%,44% 84%,40% 68%,36% 83%,32% 69%,28% 84%,24% 68%,20% 83%,16% 70%,12% 84%,8% 69%,4% 83%,0 75%);transform-origin:top left;transform:rotateX(calc(var(--tear-progress-num,0) * -115deg)) rotateZ(calc(var(--tear-progress-num,0) * 8deg)) translateY(calc(var(--tear-progress-num,0) * 28px));filter:drop-shadow(0 12px 8px #00202a88);background:linear-gradient(135deg,#80cfe3,#287f9b 78%);border:1px solid #efffff;border-bottom:0}.tear-line{position:absolute;left:0;right:0;bottom:0;border-bottom:2px dashed #fff;pointer-events:none}.tear-copy{position:absolute;left:0;right:0;top:15px;text-align:center;font-size:10px;letter-spacing:.13em;color:white;text-shadow:0 1px 5px #16647a;pointer-events:none}.tear-grip{position:absolute;left:8px;top:12px;width:42px;height:34px;border-radius:7px;background:#e8fbf033;border:1px solid #efffffcf;display:grid;place-items:center;font-size:16px;letter-spacing:-5px;color:#fff;z-index:2}.tear-edge{position:absolute;left:var(--tear-progress,0%);top:0;width:12px;height:100%;background:#fff;clip-path:polygon(50% 0,100% 12%,35% 24%,100% 36%,35% 48%,100% 60%,35% 72%,100% 84%,50% 100%,0 84%,65% 72%,0 60%,65% 48%,0 36%,65% 24%,0 12%);filter:drop-shadow(0 0 7px #fff)}.tear-particles{position:absolute;left:var(--tear-progress,0%);top:50%;font-size:18px;color:#fff;text-shadow:0 0 10px #fff;pointer-events:none}.tear-layer.burst .tear-base{animation:tear-away .65s cubic-bezier(.12,.74,.22,1) forwards}.tear-layer.burst .tear-torn{opacity:0}
      .pack-card{position:absolute;z-index:4;width:min(220px,58vw);height:315px;padding:10px;border-radius:12px;background:var(--paper);border:1px solid #fff;box-shadow:0 25px 65px #00121fb0,0 8px 20px #001e2c66;display:flex;flex-direction:column;opacity:0;pointer-events:none;transform:translateY(80px) scale(.72);transition:transform .8s cubic-bezier(.16,.84,.28,1),opacity .35s;transform-style:preserve-3d;will-change:transform}.pack-card.reveal{opacity:1;pointer-events:auto;transform:translateY(-24px) scale(1);animation:card-pop .8s cubic-bezier(.18,.9,.28,1.2)}.pack-card.preview{transform:perspective(900px) translateY(-24px) rotateX(var(--tilt-x,0deg)) rotateY(var(--tilt-y,0deg));transition:transform .16s ease-out,box-shadow .2s}.pack-card.preview:after{content:'';position:absolute;inset:0;border-radius:12px;background:radial-gradient(circle at var(--shine-x,50%) var(--shine-y,50%),#fff9,transparent 45%),linear-gradient(135deg,#9ffaff18,#d4a7ff1c 45%,#ffe3a31c);mix-blend-mode:screen;pointer-events:none}.pack-card.store{transform:translate(var(--store-x,110px),var(--store-y,130px)) scale(.08) rotate(8deg);opacity:.5;transition:transform .82s cubic-bezier(.2,.8,.2,1),opacity .7s}.pack-card h3{font-size:16px;margin:10px 4px 4px;color:#294b50;text-align:center}.pack-card small{color:#69898a;text-align:center;font-size:10px;letter-spacing:.15em}.ukiyoe-placeholder{height:250px;overflow:hidden;border-radius:7px;background:linear-gradient(150deg,#dff4f5,#f8f5ee);position:relative}.ukiyoe-placeholder svg{display:block;width:100%;height:100%}.ukiyoe-photo{position:absolute;inset:0;width:100%;height:100%;object-fit:cover}.ukiyoe-fallback{display:none}.buddy-badge{display:inline-flex;align-self:center;margin:4px auto;padding:5px 12px;border-radius:999px;background:#dff4f5;color:#287f9b;font-size:11px;font-weight:700}
      .cardpack-hint{position:absolute;bottom:7%;margin:0;color:#e9f8f8;font-size:12px;text-align:center;line-height:1.55}.pack-actions{position:relative;top:180px;display:flex;justify-content:center;z-index:50;pointer-events:auto}.pack-actions button{border:0;border-radius:999px;padding:13px 20px;font-weight:800;cursor:pointer;box-shadow:0 5px 18px #001a2c66}.store-button{background:#ffd84d;color:#294b50;cursor:pointer}.store-button:disabled{opacity:1;cursor:pointer}.close-button{background:#ffffff24;color:white;border:1px solid #ffffff70!important}
      @keyframes water-glint{0%,20%{transform:translateX(-65%)}70%,100%{transform:translateX(65%)}}@keyframes tear-shimmer{0%,20%{background-position:100% 0}70%,100%{background-position:-100% 0}}@keyframes card-pop{0%{filter:blur(5px) brightness(1.8);transform:translateY(45px) scale(.72) rotate(-7deg)}65%{filter:brightness(1.25);transform:translateY(-34px) scale(1.05) rotate(2deg)}100%{filter:none;transform:translateY(-24px) scale(1) rotate(0)}}@keyframes tear-away{0%{transform:translateX(0) rotateX(0)}100%{transform:translate(160px,150px) rotateX(145deg) rotateZ(28deg);opacity:0}}@media(max-height:650px){.pack-body{height:290px;top:calc(50% - 114px)}.tear-layer{top:calc(50% - 176px)}.pack-card{height:270px}.ukiyoe-placeholder{height:205px}.collection-board{inset:16% 2% 12%}}@media(prefers-reduced-motion:reduce){*,*:before,*:after{animation-duration:.01ms!important;transition-duration:.01ms!important}}
    `}</style>
    <div className="cardpack-scene" onKeyDown={handleKey} tabIndex={0}>
      <h2 className="cardpack-title">街の記憶が届きました</h2><p className="cardpack-subtitle">A MEMORY FROM OSAKA</p>
      <div className={`collection-board ${opened ? 'visible' : ''}`} aria-hidden="true">{Array.from({ length: 9 }, (_, i) => <div key={i} ref={i === 4 ? slotRef : null} className={`collection-slot ${i === 4 ? 'current' : ''}`}><span className="slot-silhouette"/><span className="slot-label">{i === 4 ? spot.name : '未獲得'}</span></div>)}</div>
      <div className={`pack-body ${phase === 'burst' || phase === 'reveal' ? 'slide' : ''}`}><div className="pack-seal"><strong>SUITO</strong><small>RIVER・CITY・MEMORY</small><svg className="river-mark" viewBox="0 0 128 74" aria-hidden="true"><path d="M4 54 Q28 33 54 53 T105 51 T128 48" fill="none" stroke="#d8f5ef" strokeWidth="5"/><path d="M10 64 Q37 44 63 63 T116 60" fill="none" stroke="#b4e7e7" strokeWidth="3"/><path d="M33 46 L45 17 57 46 M72 47 L84 8 98 47" fill="none" stroke="#f8f5ee" strokeWidth="4"/><path d="M26 47 H63 M66 48 H106" stroke="#f8f5ee" strokeWidth="3"/></svg></div></div>
      {(phase === 'sealed' || phase === 'tearing' || phase === 'returning' || phase === 'burst') && <div className={`tear-layer ${phase}`} onPointerDown={beginTear} onPointerMove={moveTear} onPointerUp={endTear} onPointerCancel={endTear} style={{ '--tear-progress': `${phase === 'burst' ? 100 : progress * 100}%`, '--tear-progress-num': phase === 'burst' ? 1 : progress }} role="button" tabIndex={0} aria-label="パック上部のつまみを左から右へなぞって開封"><div className="tear-base"><span className="crimp"/><div className="tear-copy">SUITO　·　TEAR HERE</div></div><div className="tear-torn"><span className="crimp"/><div className="tear-copy">SUITO　·　TEAR HERE</div></div><div className="tear-grip" aria-hidden="true">▶▶</div><div className="tear-edge"/><div className="tear-particles" aria-hidden="true">✦</div><div className="tear-line"/></div>}
      <div ref={cardRef} className={`pack-card ${phase === 'reveal' ? 'reveal preview' : ''} ${storing ? 'store' : ''}`} onPointerMove={moveCardPreview} onPointerLeave={resetCardPreview} style={{ '--tilt-x': `${tilt.x}deg`, '--tilt-y': `${tilt.y}deg`, '--shine-x': `${tilt.shineX}%`, '--shine-y': `${tilt.shineY}%` }}><UkiyoePlaceholder spot={spot}/><h3>{spot.name}</h3><small>{spot.englishName}</small>{isBuddyClear && <span className="buddy-badge">一緒に見つけた記憶</span>}</div>
      <p className="cardpack-hint">{phase === 'sealed' || phase === 'tearing' || phase === 'returning' ? <>横になぞって開封<br/><span>Swipe across the top to tear it open</span></> : phase === 'burst' ? 'ミシン目が開きました…' : storing ? '図鑑に記録しています…' : ''}</p>
      {phase === 'reveal' && <div className="pack-actions" style={{ position: 'relative', zIndex: 50, pointerEvents: 'auto' }}><button className="store-button" disabled={false} onPointerUp={storeCard} onClick={storeCard}>{storing ? '図鑑に記録中…' : 'コレクションに収める'}</button></div>}
    </div>
  </div>;
}
export { UkiyoePlaceholder };
