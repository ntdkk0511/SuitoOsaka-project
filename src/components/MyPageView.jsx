import React, { useEffect, useState } from 'react';
import './MyPageView.css';
import { LANGUAGES, useTranslation } from '../contexts/LanguageContext.jsx';

const buttonStyle = { minHeight: 46, padding: '11px 14px', border: 0, borderRadius: 12, background: '#0284c7', color: '#fff', fontSize: 14, fontWeight: 700, cursor: 'pointer' };
const inputStyle = { width: '100%', boxSizing: 'border-box', minHeight: 46, padding: '10px 12px', border: '1px solid #cbd5e1', borderRadius: 10, fontSize: 16 };
const cleanName = value => value.trim();
const validName = value => { const v = cleanName(value); return v.length >= 2 && v.length <= 15 && !/[<>&"'\u0000-\u001f\u007f]/.test(v) && !/\s{2,}/.test(v); };
const validId = value => /^[A-Za-z0-9_-]{3,20}$/.test(value.trim());

export default function MyPageView({ userName, setUserName, userScore, userPoints, steps, user, onLinkAccount, onLogin, onLogout, authMessage }) {
  const { language, setLanguage, cardStyle, setCardStyle, t } = useTranslation();
  const [showLink, setShowLink] = useState(false);
  const [showLogin, setShowLogin] = useState(false);
  const [editing, setEditing] = useState(false);
  const [showLogoutConfirm, setShowLogoutConfirm] = useState(false);
  const [nickname, setNickname] = useState(userName || '');
  const [userId, setUserId] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [notice, setNotice] = useState('');
  const linked = Boolean(user && !user.isAnonymous);
  useEffect(() => setNickname(userName || ''), [userName]);
  useEffect(() => { if (!notice) return; const timer = setTimeout(() => setNotice(''), 2600); return () => clearTimeout(timer); }, [notice]);
  const submitLink = event => { event.preventDefault(); if (!validName(nickname) || !validId(userId)) return; onLinkAccount({ nickname: cleanName(nickname), userId: userId.trim(), password }); };
  const submitLogin = event => { event.preventDefault(); if (!validId(userId)) return; onLogin(userId.trim(), password); };
  const saveNickname = async event => {
    event.preventDefault();
    if (isSaving || !validName(nickname) || cleanName(nickname) === userName) return;
    setIsSaving(true);
    try { await setUserName(cleanName(nickname)); setEditing(false); setNotice('ユーザー名を更新しました'); }
    catch { setNotice('更新に失敗しました。時間をおいて再度お試しください'); }
    finally { setIsSaving(false); }
  };

  return <section className="my-page-view" style={{ width: '100%', minHeight: '100%', margin: 0, padding: '20px 16px 100px', color: '#0c4a6e', boxSizing: 'border-box' }}>
    <h2 style={{ margin: '0 0 8px', fontSize: 22, color: '#075985' }}>{t('マイページ')}</h2>
    <p style={{ margin: '0 0 16px', color: '#475569', fontWeight: 600 }}>{userName}</p>
    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: 8, marginBottom: 18 }}>
      {[[t('スコア'), userScore, 'pt'], [t('ポイント'), userPoints, 'pt'], [t('歩数'), steps, '歩']].map(([label, value, unit]) => <div key={label} style={{ minWidth: 0, padding: '13px 8px', background: 'linear-gradient(145deg,#fff,#effaff)', border: '1px solid #bae6fd', borderRadius: 14, textAlign: 'center' }}><div style={{ color: '#64748b', fontSize: 11, fontWeight: 700 }}>{label}</div><div style={{ marginTop: 4, color: '#075985', fontSize: 20, fontWeight: 800 }}>{value}<small> {unit}</small></div></div>)}
    </div>
    <aside aria-label={t('スコアとポイントのルール')} style={{ padding: 16, marginBottom: 16, background: '#f0f9ff', border: '1px solid #bae6fd', borderRadius: 14, color: '#334155', fontSize: 13, lineHeight: 1.75 }}>
      <h3 style={{ margin: '0 0 6px', color: '#075985', fontSize: 15 }}>{t('スコア・ポイントのルール')}</h3>
      <p style={{ margin: 0 }}>{t('クイズに正解でスコアが通常100、')}<br/>{t('バディ状態では150加算(1日1回上限)')}<br/>{t('歩数は10歩ごとに通常1、バディ状態では5スコア加算')}</p>
      <p style={{ margin: '6px 0 0' }}>{t('スコアが100増えるごとに10ポイント獲得可能')}<br/>{t('ポイントはクーポンの交換に使えるよ！')}</p>
    </aside>
    <section aria-label={t('言語設定')} className="language-settings-card">
      <div className="language-settings-heading"><svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3a15 15 0 0 1 0 18M12 3a15 15 0 0 0 0 18M5.6 6.5c1.8 1.2 4 1.8 6.4 1.8s4.6-.6 6.4-1.8M5.6 17.5c1.8-1.2 4-1.8 6.4-1.8s4.6.6 6.4 1.8"/></svg><h3>{t('言語設定')} / Language</h3></div>
      <div className="language-settings-grid">{LANGUAGES.map(item => <button key={item.code} type="button" lang={item.code} aria-pressed={language === item.code} className={`language-settings-pill${language === item.code ? ' is-selected' : ''}`} onClick={() => setLanguage(item.code)}>{item.name}</button>)}</div>
    </section>
    <section aria-label={t('カード表示スタイル')} className="language-settings-card card-style-settings">
      <div className="language-settings-heading"><h3>{t('カード表示スタイル')}</h3></div>
      <div className="language-settings-grid" role="group" aria-label={t('カード表示スタイル')}>
        <button type="button" aria-pressed={cardStyle === 'illust'} className={`language-settings-pill${cardStyle === 'illust' ? ' is-selected' : ''}`} onClick={() => setCardStyle('illust')}>{t('イラスト版')} ({t('デフォルト')})</button>
        <button type="button" aria-pressed={cardStyle === 'photo'} className={`language-settings-pill${cardStyle === 'photo' ? ' is-selected' : ''}`} onClick={() => setCardStyle('photo')}>{t('写真版')}</button>
      </div>
      <p style={{ margin: '10px 0 0', color: '#475569', fontSize: 13, lineHeight: 1.6 }}>{t(cardStyle === 'illust' ? 'カードのイラスト版表示の説明' : 'カードの写真版表示の説明')}</p>
    </section>
    {user?.isAnonymous ? <div style={{ padding: 18, background: '#effaff', border: '1px solid #7dd3fc', borderRadius: 18, marginBottom: 16 }}>
      <strong style={{ color: '#075985', lineHeight: 1.7 }}>{t('ゲストプレイ中')}<br/>{t('IDとパスワードを設定しデータを引き継ごう')}</strong>
      <p style={{ color: '#475569', fontSize: 13, lineHeight: 1.6 }}>{t('今のデータをそのまま残して')}<br/>{t('いつでも続きから遊べるよ')}</p>
      <button style={{ ...buttonStyle, width: '100%' }} onClick={() => { setNickname(userName || ''); setShowLink(value => !value); setShowLogin(false); }}>{t('ID・パスワードを設定する')}</button>
      {showLink && <form onSubmit={submitLink} style={{ display: 'grid', gap: 12, marginTop: 16 }}>
        <label style={{ display: 'grid', gap: 6, fontSize: 13, fontWeight: 700 }}>{t('ユーザー名（2〜15文字）')}<input style={inputStyle} value={nickname} onChange={e => setNickname(e.target.value)} maxLength={30} required /></label>
        <label style={{ display: 'grid', gap: 6, fontSize: 13, fontWeight: 700 }}>{t('ログイン用ユーザーID（半角英数字・_・-、3〜20文字）')}<input style={inputStyle} value={userId} onChange={e => setUserId(e.target.value)} maxLength={30} pattern="[A-Za-z0-9_-]{3,20}" autoCapitalize="none" required /></label>
        {(!validName(nickname) || (userId && !validId(userId))) && <p role="alert" style={{ margin: 0, color: '#b91c1c', fontSize: 13 }}>{t('ユーザー名またはユーザーIDの形式を確認してください。')}</p>}
        <label style={{ display: 'grid', gap: 6, fontSize: 13, fontWeight: 700 }}>{t('パスワード（6文字以上）')}<span style={{ display: 'flex', gap: 6 }}><input style={inputStyle} type={showPassword ? 'text' : 'password'} value={password} onChange={e => setPassword(e.target.value)} minLength={6} required /><button type="button" aria-label={t('パスワード表示切り替え')} onClick={() => setShowPassword(v => !v)}>{showPassword ? t('隠す') : t('表示')}</button></span></label>
        {authMessage && <p role="alert" style={{ margin: 0, color: '#b91c1c', fontSize: 13 }}>{t(authMessage)}</p>}
        <button type="submit" disabled={!validName(nickname) || !validId(userId) || password.length < 6} style={{ ...buttonStyle, opacity: !validName(nickname) || !validId(userId) || password.length < 6 ? .5 : 1 }}>{t('このデータを引き継いで連携')}</button>
      </form>}
      {!showLink && <button type="button" onClick={() => { setShowLogin(true); setShowLink(false); }} style={{ marginTop: 14, border: 0, background: 'none', color: '#0369a1', textDecoration: 'underline', cursor: 'pointer' }}>{t('すでにIDをお持ちの方はこちら（ログイン）')}</button>}
      {showLogin && <form onSubmit={submitLogin} style={{ display: 'grid', gap: 12, marginTop: 14 }}><label style={{ display: 'grid', gap: 6, fontSize: 13, fontWeight: 700 }}>{t('ユーザーID')}<input style={inputStyle} value={userId} onChange={e => setUserId(e.target.value)} required /></label><label style={{ display: 'grid', gap: 6, fontSize: 13, fontWeight: 700 }}>{t('パスワード')}<input style={inputStyle} type="password" value={password} onChange={e => setPassword(e.target.value)} required /></label>{authMessage && <p role="alert" style={{ color: '#b91c1c' }}>{t(authMessage)}</p>}<button disabled={!validId(userId)} style={{ ...buttonStyle, opacity: validId(userId) ? 1 : .5 }}>{t('ログイン')}</button></form>}
    </div> : <div style={{ padding: 18, background: '#fff', border: '1px solid #dbeafe', borderRadius: 18 }}>
      <h3 style={{ margin: '0 0 8px', color: '#075985' }}>{t('アカウント')}</h3>
      {!editing ? <><div style={{ display: 'flex', alignItems: 'center', gap: 10 }}><p style={{ margin: 0, fontSize: 18, fontWeight: 800, color: '#0c4a6e' }}>{userName}</p><button type="button" aria-label={t('ユーザー名を編集')} title={t('編集')} onClick={() => { setNickname(userName); setEditing(true); }} style={{ border: '1px solid #dbeafe', borderRadius: 9, background: '#f8fafc', color: '#0369a1', padding: '7px 10px', cursor: 'pointer' }}><svg className="edit-pencil-icon" viewBox="0 0 20 20" aria-hidden="true"><path d="m13.8 3.2 3 3-9.7 9.7-4 .9.9-4zM12 5l3 3"/></svg>{t('編集')}</button></div><p style={{ color: '#047857', fontWeight: 700 }}>{t('連携済み')}（ID: {user?.userId || t('設定済み')}）</p></> : <form onSubmit={saveNickname} style={{ display: 'grid', gap: 10 }}><label style={{ display: 'grid', gap: 6, fontSize: 13, fontWeight: 700 }}>{t('ユーザー名（2〜15文字）')}<input autoFocus style={inputStyle} value={nickname} onChange={e => setNickname(e.target.value)} maxLength={30} /></label>{nickname && !validName(nickname) && <p role="alert" style={{ margin: 0, color: '#b91c1c', fontSize: 13 }}>{t('2〜15文字で入力してください。記号、制御文字、連続した空白は使用できません。')}</p>}<div style={{ display: 'flex', gap: 8 }}><button type="submit" disabled={isSaving || !validName(nickname) || cleanName(nickname) === userName} style={{ ...buttonStyle, opacity: isSaving || !validName(nickname) || cleanName(nickname) === userName ? .5 : 1 }}>{isSaving ? t('保存中…') : t('保存')}</button><button type="button" disabled={isSaving} onClick={() => { setNickname(userName); setEditing(false); }} style={{ ...buttonStyle, background: '#e2e8f0', color: '#334155' }}>{t('キャンセル')}</button></div></form>}
      {notice && <p role="status" style={{ margin: '12px 0 0', color: notice.includes('失敗') ? '#b91c1c' : '#047857', fontSize: 13, fontWeight: 700 }}>{t(notice)}</p>}
      <button type="button" style={{ ...buttonStyle, width: '100%', marginTop: 14, background: '#fff', color: '#b91c1c', border: '1px solid #fecaca' }} onClick={() => setShowLogoutConfirm(true)}>{t('ログアウト')}</button>
    </div>}
    {showLogoutConfirm && <div role="presentation" onMouseDown={e => { if (e.target === e.currentTarget) setShowLogoutConfirm(false); }} style={{ position: 'fixed', inset: 0, zIndex: 20000, display: 'grid', placeItems: 'center', padding: 20, background: 'rgba(15,23,42,.55)' }}><section role="alertdialog" aria-modal="true" aria-labelledby="logout-title" style={{ width: 'min(400px,100%)', boxSizing: 'border-box', padding: 24, borderRadius: 20, background: '#fff', boxShadow: '0 20px 60px #0f172a40' }}><h3 id="logout-title" style={{ margin: '0 0 10px', color: '#0f172a', fontSize: 20 }}>{t('ログアウトしますか？')}</h3><p style={{ margin: '0 0 20px', color: '#475569', fontSize: 14, lineHeight: 1.7 }}>{t('設定したユーザーID（{id} など）とパスワードを控えていない場合、再ログインできなくなります。').replace('{id}', user?.userId || 'test')}</p><div style={{ display: 'flex', gap: 10 }}><button type="button" onClick={() => setShowLogoutConfirm(false)} style={{ ...buttonStyle, flex: 1, background: '#e2e8f0', color: '#334155' }}>{t('キャンセル')}</button><button type="button" onClick={async () => { setShowLogoutConfirm(false); await onLogout(); }} style={{ ...buttonStyle, flex: 1, background: '#dc2626' }}>{t('ログアウトする')}</button></div></section></div>}
  </section>;
}
