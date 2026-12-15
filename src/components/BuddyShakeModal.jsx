import React, { useCallback, useEffect, useRef, useState } from 'react';
import { arrayRemove, collection, deleteDoc, deleteField, doc, getDoc, getDocs, onSnapshot, query, runTransaction, setDoc, updateDoc, where } from 'firebase/firestore';
import { auth, db } from '../firebase';
import { getBuddyMemberColor } from '../hooks/useFogOverlay';
import { normalizeLocation, normalizeLocations, sanitizeBuddyData } from '../utils/buddyData';
import { useTranslation } from '../contexts/LanguageContext.jsx';

const codegen = () => Array.from({ length: 6 }, () => 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'[Math.floor(Math.random() * 32)]).join('');
const makeMember = value => sanitizeBuddyData({ uid: value.uid, nickname: value.nickname, location: normalizeLocation(value.location), visitedLocations: normalizeLocations(value.visitedLocations).slice(-400).map(point => ({ lat: Number(point.lat), lng: Number(point.lng) })), clearedSpotIds: value.clearedSpotIds || [], joinedAt: value.joinedAt || Date.now() });
const inviteLink = roomId => `${window.location.origin}${window.location.pathname}?joinRoom=${encodeURIComponent(roomId)}`;
const BUDDY_ERROR_KEYS = new Set([
  'ログイン状態を確認してください。',
  'グループが見つかりません。',
  'このグループは満員です（最大3人）。',
  'グループを作成できませんでした。もう一度お試しください。',
  '近くの人を検索できませんでした。',
  'モーションセンサーの利用が許可されていません。',
]);
const buddyErrorMessage = error => {
  const message = typeof error?.message === 'string' ? error.message : '';
  return BUDDY_ERROR_KEYS.has(message) ? message : '通信エラーが発生しました。電波の良い場所で再度お試しください。';
};

export default function BuddyShakeModal({ isOpen, uid, nickname, location, visitedLocations = [], clearedSpotIds = [], currentRoomId, initialJoinRoom, groupInfo, onClose, onPaired, onLeave }) {
  const { t } = useTranslation();
  const [status, setStatus] = useState('シェイクまたは招待コードで、最大3人のグループを作れます。');
  const [roomCode, setRoomCode] = useState('');
  const [myCode, setMyCode] = useState('');
  const [liveGroupInfo, setLiveGroupInfo] = useState(null);
  const [shake, setShake] = useState(false);
  const [copied, setCopied] = useState(false);
  const [confirmDissolve, setConfirmDissolve] = useState(false);
  const shakeTimes = useRef([]);
  const cooldownUntil = useRef(0);
  const busy = useRef(false);
  const onPairedRef = useRef(onPaired);
  const onLeaveRef = useRef(onLeave);
  const inviteHandled = useRef(false);
  onPairedRef.current = onPaired;
  onLeaveRef.current = onLeave;

  const join = useCallback(async target => {
    if (!uid || !target) throw new Error('ログイン状態を確認してください。');
    const roomRef = doc(db, 'buddies', target);
    let result;
    await runTransaction(db, async tx => {
      const snap = await tx.get(roomRef);
      if (!snap.exists()) throw new Error('グループが見つかりません。');
      const data = snap.data();
      const ids = data.participants || [];
      if (!ids.includes(uid) && ids.length >= 3) throw new Error('このグループは満員です（最大3人）。');
      const members = data.members || {};
      const nextIds = ids.includes(uid) ? ids : [...ids, uid];
      const self = makeMember({ uid, nickname, location, visitedLocations, clearedSpotIds });
      if (!ids.includes(uid)) tx.update(roomRef, { participants: nextIds, [`members.${uid}`]: { ...self, lastSeen: Date.now() }, shakeTimestamp: Date.now(), status: 'matched', updatedAt: Date.now() });
      result = { roomId: target, roomCode: data.roomCode || target, hostUid: data.hostUid || ids[0], participants: nextIds, members: { ...members, [uid]: self } };
    });
    localStorage.setItem('tw_active_room_id', target);
    onPairedRef.current(result);
    return result;
  }, [uid, nickname, location, visitedLocations, clearedSpotIds]);

  useEffect(() => {
    if (!isOpen || !initialJoinRoom || inviteHandled.current) return;
    inviteHandled.current = true;
    join(initialJoinRoom).catch(error => setStatus(buddyErrorMessage(error)));
  }, [isOpen, initialJoinRoom, join]);

  const create = useCallback(async mode => {
    if (!uid) throw new Error('ログイン状態を確認してください。');
    let roomId;
    for (let attempt = 0; attempt < 8; attempt += 1) {
      const candidate = codegen();
      const ref = doc(db, 'buddies', candidate);
      if ((await getDoc(ref)).exists()) continue;
      try {
        await setDoc(ref, sanitizeBuddyData({ roomId: candidate, roomCode: candidate, mode, status: 'waiting', hostUid: uid, shakeTimestamp: Date.now(), participants: [uid], members: { [uid]: makeMember({ uid, nickname, location, visitedLocations, clearedSpotIds }) }, createdAt: Date.now(), updatedAt: Date.now() }));
        roomId = candidate;
        break;
      } catch (error) {
        if (error.code !== 'already-exists') throw error;
      }
    }
    if (!roomId) throw new Error('グループを作成できませんでした。もう一度お試しください。');
    localStorage.setItem('tw_active_room_id', roomId);
    setMyCode(roomId);
    onPairedRef.current({ roomId, roomCode: roomId, hostUid: uid, participants: [uid], members: { [uid]: makeMember({ uid, nickname, location, visitedLocations, clearedSpotIds }) } });
    return roomId;
  }, [uid, nickname, location, visitedLocations, clearedSpotIds]);

  const searchNearby = useCallback(async () => {
    if (!uid || busy.current) return;
    busy.current = true;
    setStatus('近くの人を探しています…');
    try {
      const now = Date.now();
      const rooms = await getDocs(query(collection(db, 'buddies'), where('mode', '==', 'shake')));
      const candidates = rooms.docs.map(snap => ({ id: snap.id, ...snap.data() }))
        .filter(room => room.id !== currentRoomId && ['waiting', 'matched'].includes(room.status) && now - Number(room.shakeTimestamp || 0) <= 15000 && (room.participants || []).length < 3 && !(room.participants || []).includes(uid))
        .filter(room => {
          const point = normalizeLocation(Object.values(room.members || {}).find(m => m.uid === room.hostUid)?.location || Object.values(room.members || {})[0]?.location);
          const here = normalizeLocation(location);
          if (!point || !here) return false;
          const toRad = value => value * Math.PI / 180;
          const a = Math.sin(toRad(point.lat - here.lat) / 2) ** 2 + Math.cos(toRad(here.lat)) * Math.cos(toRad(point.lat)) * Math.sin(toRad(point.lng - here.lng) / 2) ** 2;
          return 6371000 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a)) <= 100;
        })
        .sort((a, b) => Number(a.createdAt || 0) - Number(b.createdAt || 0));
      if (candidates.length) { await join(candidates[0].id); setStatus('近くのグループに参加しました。'); return; }
      const id = await create('shake');
      setStatus('近くの人を待っています。招待URLからも参加できます。');
      setMyCode(id);
    } catch (error) { setStatus(error?.message ? buddyErrorMessage(error) : '近くの人を検索できませんでした。'); }
    finally { busy.current = false; }
  }, [uid, location, currentRoomId, join, create]);

  const requestMotion = useCallback(async () => {
    if (typeof DeviceMotionEvent !== 'undefined' && typeof DeviceMotionEvent.requestPermission === 'function') {
      const permission = await DeviceMotionEvent.requestPermission();
      if (permission !== 'granted') throw new Error('モーションセンサーの利用が許可されていません。');
    }
    setShake(true);
    setStatus('スマートフォンを2回振ってください。');
  }, []);

  useEffect(() => {
    if (!isOpen || !shake) return undefined;
    const listener = event => {
      const acceleration = event.acceleration;
      const gravity = event.accelerationIncludingGravity;
      const magnitude = source => source && [source.x, source.y, source.z].every(Number.isFinite) ? Math.hypot(source.x, source.y, source.z) : 0;
      const peak = Math.max(magnitude(acceleration), Math.abs(magnitude(gravity) - 9.81));
      const now = Date.now();
      if (peak < 14 || now < cooldownUntil.current) return;
      shakeTimes.current = [...shakeTimes.current.filter(time => now - time < 1200), now];
      if (shakeTimes.current.length >= 2) { shakeTimes.current = []; cooldownUntil.current = now + 1500; searchNearby(); }
    };
    window.addEventListener('devicemotion', listener);
    return () => window.removeEventListener('devicemotion', listener);
  }, [isOpen, shake, searchNearby]);

  useEffect(() => {
    setLiveGroupInfo(null);
    if (!isOpen || !currentRoomId || !uid || auth.currentUser?.uid !== uid) return undefined;
    return onSnapshot(doc(db, 'buddies', currentRoomId), snapshot => {
      if (!snapshot.exists()) { onLeaveRef.current({ roomId: currentRoomId, deleteRoom: false }); return; }
      const data = snapshot.data();
      if (!(data.participants || []).includes(uid)) { onLeaveRef.current({ roomId: currentRoomId, deleteRoom: false }); return; }
      const nextGroupInfo = { ...data, roomId: currentRoomId };
      setLiveGroupInfo(nextGroupInfo);
      onPairedRef.current(nextGroupInfo);
    }, error => { if (error.code !== 'permission-denied') console.error('Buddy room listener failed', error); });
  }, [isOpen, currentRoomId, uid]);

  const inviteRoom = currentRoomId || myCode;
  const shareInvite = async () => {
    try {
      const id = inviteRoom || await create('code');
      const url = inviteLink(id);
      const message = `${t('友達通信に参加して一緒に探索しよう！')}\n${url}`;
      window.open(`https://line.me/R/share?text=${encodeURIComponent(message)}`, '_blank', 'noopener,noreferrer');
    } catch (error) { setStatus(error?.message ? buddyErrorMessage(error) : '招待を共有できませんでした。'); }
  };

  const leave = async dissolve => {
    if (!currentRoomId || !uid) return;
    const roomRef = doc(db, 'buddies', currentRoomId);
    if (dissolve) {
      if (groupInfo?.hostUid !== uid) throw new Error('Only host can dissolve this room');
      await deleteDoc(roomRef);
      await onLeaveRef.current({ roomId: currentRoomId, deleteRoom: false });
      return;
    }
    const room = groupInfo;
    if (room?.hostUid !== uid) {
      await updateDoc(roomRef, { participants: arrayRemove(uid), [`members.${uid}`]: deleteField(), updatedAt: Date.now() });
      await onLeaveRef.current({ roomId: currentRoomId, deleteRoom: false });
      return;
    }
    await runTransaction(db, async tx => {
      const snap = await tx.get(roomRef);
      if (!snap.exists()) return;
      const data = snap.data();
      const ids = data.participants || [];
      const remaining = ids.filter(id => id !== uid);
      const members = { ...(data.members || {}) };
      delete members[uid];
      const nextHost = data.hostUid === uid ? remaining.slice().sort((a, b) => Number(members[a]?.joinedAt || 0) - Number(members[b]?.joinedAt || 0))[0] : data.hostUid;
      if (remaining.length) tx.update(roomRef, { participants: remaining, members, hostUid: nextHost || remaining[0], status: remaining.length > 1 ? 'matched' : 'waiting', updatedAt: Date.now() });
      else tx.delete(roomRef);
    });
    await onLeaveRef.current({ roomId: currentRoomId, deleteRoom: false });
  };

  if (!isOpen) return null;
  const effectiveGroupInfo = liveGroupInfo?.roomId === currentRoomId
    ? { ...(groupInfo || {}), ...liveGroupInfo }
    : (groupInfo || null);
  const members = (effectiveGroupInfo?.participants || []).map(id => effectiveGroupInfo?.members?.[id]).filter(Boolean);
  const isHost = effectiveGroupInfo?.hostUid === uid;
  const roomId = currentRoomId || myCode;
  const copyInvite = async () => {
    if (!roomId) return;
    try { await navigator.clipboard.writeText(inviteLink(roomId)); setCopied(true); setStatus('コピーしました！'); setTimeout(() => setCopied(false), 1600); }
    catch { setStatus('コピーできませんでした。'); }
  };

  return <div role="dialog" aria-modal="true" aria-label={t('友達通信モード')} style={{ position: 'fixed', inset: 0, zIndex: 15000, background: '#082f49aa', display: 'grid', placeItems: 'center', padding: 14 }}>
    <style>{`.buddy-modal{width:min(420px,100%);max-height:92vh;overflow:auto;border-radius:22px;padding:22px;background:linear-gradient(150deg,#f0f9ff,#dff3fc);text-align:center;color:#0c4a6e;box-sizing:border-box;box-shadow:0 20px 55px #082f4955}.buddy-modal p{line-height:1.55;color:#475569}.buddy-modal button{min-height:46px;padding:10px 14px;border:1.5px solid rgba(255,255,255,.92);border-radius:12px;background:radial-gradient(ellipse at 25% 10%,rgba(255,255,255,.88),transparent 52%),linear-gradient(135deg,rgba(219,245,248,.9),rgba(202,235,228,.84));color:#1b4d66;font-size:14px;font-weight:700;cursor:pointer;box-shadow:0 5px 14px rgba(65,144,158,.18),inset 0 1px 0 rgba(255,255,255,.95)}.buddy-modal .primary{width:100%;margin-top:10px;background:radial-gradient(ellipse at 25% 8%,rgba(255,255,255,.48),transparent 52%),linear-gradient(135deg,rgba(101,192,211,.9),rgba(116,190,174,.88));color:#164e62}.buddy-member{display:flex;align-items:center;gap:9px;padding:10px;margin:7px 0;background:#fff;border-radius:12px;text-align:left}`}</style>
    <section className="buddy-modal">
      <h2 style={{ margin: '2px 0 8px' }}>{t(currentRoomId ? '現在の探索グループ' : '友達通信モード')}</h2>
      {currentRoomId ? <>
        <p>{t('グループコード')}：<strong>{effectiveGroupInfo?.roomCode || currentRoomId}</strong></p>
        <p>{t('参加人数')}：<strong>{members.length}</strong> / 3</p>
        {members.map(member => { const colorIndex = member.uid === uid ? 0 : Math.max(1, members.filter(item => item.uid !== uid).findIndex(item => item.uid === member.uid) + 1); const color = getBuddyMemberColor(colorIndex).solid; return <div className="buddy-member" key={member.uid}><span aria-hidden="true" style={{ width: 14, height: 14, borderRadius: '50%', background: color }} /><span>{member.nickname || t('メンバー')}{member.uid === uid ? `（${t('自分')}）` : ''}{member.uid === effectiveGroupInfo?.hostUid ? ` ・${t('ホスト')}` : ''}</span></div>; })}
        <div style={{ display: 'flex', gap: 8, marginTop: 12 }}><button style={{ flex: 1 }} onClick={copyInvite}>{copied ? t('コピーしました！') : t('招待URLをコピー')}</button><button style={{ flex: 1 }} onClick={shareInvite}>{t('LINEで共有')}</button></div>
        {isHost ? confirmDissolve ? <><p>{t('全員の通信を終了してグループを削除しますか？')}</p><button className="primary" style={{ background: '#dc2626' }} onClick={() => leave(true).catch(e => setStatus(buddyErrorMessage(e)))}>{t('解散を確定')}</button></> : <button className="primary" style={{ background: '#dc2626' }} onClick={() => setConfirmDissolve(true)}>{t('グループを解散する')}</button> : <button className="primary" style={{ background: '#dc2626' }} onClick={() => leave(false).catch(e => setStatus(buddyErrorMessage(e)))}>{t('自分がグループから抜ける')}</button>}
      </> : myCode ? <>
        <p>{t('グループコード')}：<strong>{myCode}</strong></p>
        <p>{t('招待方法を選んでください。')}</p>
        <div style={{ display: 'flex', gap: 8 }}><button style={{ flex: 1 }} onClick={copyInvite}>{copied ? t('コピーしました！') : t('招待URLをコピー')}</button><button style={{ flex: 1 }} onClick={shareInvite}>{t('LINEで共有')}</button></div>
      </> : <>
        <button className="primary" onClick={() => requestMotion().catch(e => setStatus(buddyErrorMessage(e)))}>{shake ? t('シェイク待機中') : t('シェイクで通信する')}</button>
        <button className="primary" onClick={() => create('code').catch(e => setStatus(buddyErrorMessage(e)))}>{t('グループコードを発行')}</button>
        <div style={{ display: 'flex', gap: 8, marginTop: 18 }}><input maxLength={6} placeholder={t('6桁コード')} value={roomCode} onChange={event => setRoomCode(event.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''))} style={{ minWidth: 0, flex: 1, textAlign: 'center', fontSize: 16, padding: 10, borderRadius: 10, border: '1px solid #94a3b8' }} /><button onClick={() => join(roomCode).catch(e => setStatus(buddyErrorMessage(e)))}>{t('参加')}</button></div>
      </>}
      <div role="status" style={{ padding: 8, minHeight: 20 }}>{t(status)}</div>
      <button className="primary" style={{ background: '#fff', color: '#075985' }} onClick={onClose}>{t('閉じる')}</button>
    </section>
  </div>;
}
