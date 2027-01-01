// Индикатор ожидания восстановления сохранённой Firebase-сессии.
function showStartupLoader() { const el = document.getElementById('globalLoader'); if (el) el.style.display = 'flex'; }
function hideStartupLoader() { const el = document.getElementById('globalLoader'); if (el) el.style.display = 'none'; }

// ========== FIREBASE ==========
let auth, db;
function _initFirebase() {
  if (window._fbAppInited || window._fbInitPending) return;
  // Firebase SDK scripts must be ready before initialization. A transient load race
  // must not permanently leave auth/db undefined (which disables login and reset).
  if (typeof firebase === 'undefined') {
    window._fbInitPending = true;
    let attempts = 0;
    const retry = () => {
      if (typeof firebase !== 'undefined') {
        window._fbInitPending = false;
        _initFirebase();
      } else if (++attempts < 80) {
        setTimeout(retry, 150);
      } else {
        window._fbInitPending = false;
        console.error('Firebase SDK did not load');
        authResolved = true; window.authUser = null; splashTimerDone = true; hideStartupLoader(); evaluateLaunch();
      }
    };
    retry();
    return;
  }
  window._fbAppInited = true;
  const firebaseConfig = {
    apiKey: "AIzaSyB15_LES6x8ZO6FvfkZ-uLdn6ytKO6ZTaM",
    authDomain: "my-credits-804ab.firebaseapp.com",
    projectId: "my-credits-804ab",
    storageBucket: "my-credits-804ab.firebasestorage.app",
    messagingSenderId: "602702013620",
    appId: "1:602702013620:web:1babc849f5ed8bcdaee3e1"
  };
  try {
    if (!firebase.apps.length) firebase.initializeApp(firebaseConfig);
    auth = firebase.auth(); db = firebase.firestore();
    db.enablePersistence({ synchronizeTabs: true }).catch(function (err) { console.log('Offline mode error:', err); });
  } catch (e) { authResolved = true; window.authUser = null; splashTimerDone = true; hideStartupLoader(); evaluateLaunch(); return; }
  // Не показываем форму входа по таймеру: Firebase должен сначала завершить
  // восстановление сохранённой сессии. Иначе экран авторизации мигает поверх профиля.
  if (sessionStorage.getItem('session_started') === '1') showStartupLoader();
  auth.onAuthStateChanged(user => {
    window.authUser = user || null; authResolved = true; splashTimerDone = true;
    hideStartupLoader();
    if (!user) {
      if (creditsUnsubscribe) { creditsUnsubscribe(); creditsUnsubscribe = null; }
      _loadedUid = null;
      // Не оставляем данные предыдущего сеанса в памяти после потери авторизации.
      credits = []; cards = []; allPaidShown = false;
    } else {
      bindLocalSecurityToUid(user.uid);
    }
    evaluateLaunch();
    if (user) { user.reload().catch(() => {}); db.collection('users').doc(user.uid).set({ email: user.email, displayName: user.displayName, emailVerified: user.emailVerified }, { merge: true }).catch(() => {}); }
  });
}

// ========== КОНСТАНТЫ ==========
const MONTH_K = 'crt_month_v4', THEME_K = 'crt_theme_v4', AMT_K = 'crt_amounts_v4', FONT_K = 'crt_font_v4';
const PIN_K = 'crt_pin_v5', PIN_LEN_K = 'crt_pin_len_v4', PIN_FAIL_K = 'crt_pin_fail_v1', PIN_UID_K = 'crt_security_uid_v1';
const PIN_HASH_PREFIX = 'pbkdf2-sha256', PIN_HASH_ITERATIONS = 310000, PIN_HASH_BITS = 256;
const COLLAPSE_K = 'crt_collapse_v1', HAPTIC_K = 'crt_haptic_v1', NOTIF_K = 'crt_notif_v1', NOTIF_DAYS_K = 'crt_notif_days_v1', OVERDUE_K = 'crt_overdue_v1', BIO_K = 'crt_biometric_v1';
const CATS = { mortgage: { emoji: '🏠', label: 'Ипотека' }, auto: { emoji: '🚗', label: 'Автокредит' }, consumer: { emoji: '💰', label: 'Потребительский' }, card: { emoji: '💳', label: 'Карта' }, other: { emoji: '📄', label: 'Прочее' } };

// ========== ВСТРОЕННЫЕ SVG-ЛОГОТИПЫ БАНКОВ (НЕ ТРЕБУЮТ СЕТИ) ==========
const BANK_SVGS = {
  sber: `<svg viewBox="0 0 32 32" xmlns="http://www.w3.org/2000/svg"><rect width="32" height="32" rx="8" fill="#21A038"/><path d="M8.5 16.8l4.9 4.9L23.5 10.8" fill="none" stroke="#fff" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"/></svg>`,
  tbank: `<svg viewBox="0 0 32 32" xmlns="http://www.w3.org/2000/svg"><rect width="32" height="32" rx="8" fill="#FFDD2D"/><path d="M7.5 8.5h17v4.6h-6.2v9.4L16 25.5l-2.3-3V13.1H7.5z" fill="#000"/></svg>`,
  vtb: `<svg viewBox="0 0 32 32" xmlns="http://www.w3.org/2000/svg"><rect width="32" height="32" rx="8" fill="#0A2896"/><text x="16" y="20.1" text-anchor="middle" font-family="Arial,Helvetica,sans-serif" font-weight="800" font-size="11.5" fill="#fff">ВТБ</text></svg>`,
  alfabank: `<svg viewBox="0 0 32 32" xmlns="http://www.w3.org/2000/svg"><rect width="32" height="32" rx="8" fill="#EF3124"/><path fill-rule="evenodd" d="M16 5L26 27h-4.4l-1.8-4.2h-7.6L10.4 27H6L16 5zm0 7.6L13.4 19h5.2L16 12.6z" fill="#fff"/></svg>`,
  rshb: `<svg viewBox="0 0 32 32" xmlns="http://www.w3.org/2000/svg"><rect width="32" height="32" rx="8" fill="#0B8A3C"/><path d="M16 28V11" stroke="#FFDD2D" stroke-width="1.8" stroke-linecap="round"/><ellipse cx="16" cy="7.5" rx="1.7" ry="3.3" fill="#FFDD2D"/><ellipse cx="12.4" cy="12.5" rx="1.6" ry="3.2" fill="#FFDD2D" transform="rotate(-38 12.4 12.5)"/><ellipse cx="19.6" cy="12.5" rx="1.6" ry="3.2" fill="#FFDD2D" transform="rotate(38 19.6 12.5)"/><ellipse cx="12.4" cy="17.5" rx="1.6" ry="3.2" fill="#FFDD2D" transform="rotate(-38 12.4 17.5)"/><ellipse cx="19.6" cy="17.5" rx="1.6" ry="3.2" fill="#FFDD2D" transform="rotate(38 19.6 17.5)"/><ellipse cx="12.4" cy="22.5" rx="1.6" ry="3.2" fill="#FFDD2D" transform="rotate(-38 12.4 22.5)"/><ellipse cx="19.6" cy="22.5" rx="1.6" ry="3.2" fill="#FFDD2D" transform="rotate(38 19.6 22.5)"/></svg>`,
  gazprom: `<svg viewBox="0 0 32 32" xmlns="http://www.w3.org/2000/svg"><rect width="32" height="32" rx="8" fill="#0079C1"/><path fill-rule="evenodd" d="M16 5.5l10.5 10.5L16 26.5 5.5 16 16 5.5zm0 5.2L10.7 16 16 21.3 21.3 16 16 10.7z" fill="#fff"/></svg>`,
  ozon: `<svg viewBox="0 0 32 32" xmlns="http://www.w3.org/2000/svg"><rect width="32" height="32" rx="8" fill="#005BFF"/><text x="16" y="19.4" text-anchor="middle" font-family="Arial,Helvetica,sans-serif" font-weight="800" font-size="9.5" fill="#fff">ozon</text></svg>`,
  sovcom: `<svg viewBox="0 0 32 32" xmlns="http://www.w3.org/2000/svg"><rect width="32" height="32" rx="8" fill="#E31E24"/><path d="M22.5 11.3A8 8 0 1 0 22.5 20.7" fill="none" stroke="#fff" stroke-width="3.6" stroke-linecap="round"/></svg>`,
  raiff: `<svg viewBox="0 0 32 32" xmlns="http://www.w3.org/2000/svg"><rect width="32" height="32" rx="8" fill="#FFE600"/><path d="M16 5L27 16 16 27 5 16z" fill="#000"/><path d="M16 11l5 5-5 5-5-5z" fill="#FFE600"/></svg>`,
  mts: `<svg viewBox="0 0 32 32" xmlns="http://www.w3.org/2000/svg"><rect width="32" height="32" rx="8" fill="#E30611"/><text x="16" y="20.0" text-anchor="middle" font-family="Arial,Helvetica,sans-serif" font-weight="800" font-size="11" fill="#fff">МТС</text></svg>`,
  pochta: `<svg viewBox="0 0 32 32" xmlns="http://www.w3.org/2000/svg"><rect width="32" height="32" rx="8" fill="#00529B"/><rect x="6.5" y="9.5" width="19" height="13" rx="2" fill="#fff"/><path d="M7.5 11l8.5 6.5L24.5 11" fill="none" stroke="#00529B" stroke-width="1.8" stroke-linejoin="round"/></svg>`
};

// Единый логотип банка: одинаково в списке кредитов и в выборе банка
function bankLogoHtml(key) {
  if (key && BANK_SVGS[key]) return '<span class="bank-logo">' + BANK_SVGS[key] + '</span>';
  return '<span class="bank-logo bank-logo-none">💳</span>';
}

const BANKS = {
  sber: { label: 'Сбербанк' },
  tbank: { label: 'Т-Банк' },
  vtb: { label: 'ВТБ' },
  alfabank: { label: 'Альфа-Банк' },
  rshb: { label: 'Россельхозбанк' },
  gazprom: { label: 'Газпромбанк' },
  ozon: { label: 'Ozon Банк' },
  sovcom: { label: 'Совкомбанк' },
  raiff: { label: 'Райффайзенбанк' },
  mts: { label: 'МТС Банк' },
  pochta: { label: 'Почта Банк' }
};

let credits = [], cards = [];
let editMode = false, editId = null;
let selectedCreditId = null, selectedCat = 'mortgage', dateMode = 'cal';
let theme = 'light', amountsVisible = true, fontSize = 'm';
let hapticEnabled = true, notifEnabled = false, notifDays = 1, overdueEnabled = true, biometricEnabled = false;
let searchQuery = '', sortBy = 'day';
let allPaidShown = sessionStorage.getItem('all_paid_shown') === '1';
let lockPanelOpen = false, backPressedOnce = false, _isSaving = false;
let pinSetBuf = '', pinSetStep = 0, pinSetFirst = '', pinSetLen = 4, pinSetVerifyMode = null;
let pinLockBuf = '', pinLockLen = 4;
let pinSetBusy = false, pinLockBusy = false;
let isLoginMode = true, authResolved = false;
window.authUser = null;
let splashTimerDone = false, creditsUnsubscribe = null, _loadedUid = null;
let monthResetDone = false, settingsSnapshot = null, _bioAutoTried = false;
let pendingAction = null;
const ls = { get: k => { try { return localStorage.getItem(k); } catch (e) { return null; } }, set: (k, v) => { try { localStorage.setItem(k, v); return true; } catch (e) { return false; } }, rm: k => { try { localStorage.removeItem(k); } catch (e) { } } };
// PIN и локальная биометрия привязываются к UID Firebase, чтобы защита одного
// пользователя не применялась к другому аккаунту на общем устройстве.
function clearLocalSecurityForAccountSwitch() {
  ls.rm(PIN_K); ls.rm(PIN_LEN_K); ls.rm(PIN_FAIL_K); ls.rm(BIO_K); ls.rm('crt_bio_cred_id');
  biometricEnabled = false;
}
function bindLocalSecurityToUid(uid) {
  if (!uid) return;
  const previousUid = ls.get(PIN_UID_K);
  if (previousUid && previousUid !== uid) clearLocalSecurityForAccountSwitch();
  ls.set(PIN_UID_K, uid);
}

// ========== АВТООПРЕДЕЛЕНИЕ БАНКА По НАЗВАНИЮ КРЕДИТА / КАРТЫ ==========
function detectBankKey(bankField, nameField) {
  if (bankField && BANK_SVGS[bankField]) return bankField;
  const text = (nameField || '').toLowerCase();
  if (text.includes('сбер')) return 'sber';
  if (text.includes('тиньк') || text.includes('т-банк') || text.includes('tinkoff') || text.includes('t-bank')) return 'tbank';
  if (text.includes('втб') || text.includes('vtb')) return 'vtb';
  if (text.includes('альфа') || text.includes('alfa')) return 'alfabank';
  if (text.includes('россельхоз') || text.includes('ршб') || text.includes('rshb')) return 'rshb';
  if (text.includes('газпром') || text.includes('гпб')) return 'gazprom';
  if (text.includes('озон') || text.includes('ozon')) return 'ozon';
  if (text.includes('совком') || text.includes('халва')) return 'sovcom';
  if (text.includes('райфф')) return 'raiff';
  if (text.includes('мтс')) return 'mts';
  if (text.includes('почта')) return 'pochta';
  return null;
}

function autoDetectBank(val) {
  const select = document.getElementById('bankSelect');
  if (!select) return;
  const key = detectBankKey(null, val);
  if (key) select.value = key;
}

function autoDetectCardBank(val) {
  const select = document.getElementById('cardBankSelect');
  if (!select) return;
  const key = detectBankKey(null, val);
  if (key) select.value = key;
}

// ========== ВИБРАЦИЯ ==========
let _userTapped = false, _vibeWarned = false;
document.addEventListener('touchstart', function () { _userTapped = true; }, { once: true, passive: true });
document.addEventListener('pointerdown', function () { _userTapped = true; }, { passive: true, capture: true });
document.addEventListener('mousedown', function () { _userTapped = true; }, { passive: true, capture: true });
function hasRealTap() {
  if (navigator.userActivation) return navigator.userActivation.hasBeenActive;
  return _userTapped;
}
function vibrateNow(pattern) {
  const p = pattern || 30;
  if (window.cordova && navigator.notification && typeof navigator.notification.vibrate === 'function') {
    try { navigator.notification.vibrate(Array.isArray(p) ? p.reduce((a, b) => a + b, 0) : p); return true; } catch (e) { }
  }
  if (window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.Haptics) {
    try { window.Capacitor.Plugins.Haptics.impact({ style: 'MEDIUM' }); return true; } catch (e) { }
  }
  if ('vibrate' in navigator) {
    if (!hasRealTap()) return false;
    try { return navigator.vibrate(p); } catch (e) { return false; }
  }
  return false;
}
function haptic(pattern) {
  if (!hapticEnabled || !_userTapped) return false;
  const ok = vibrateNow(pattern || 20);
  if (!ok && !_vibeWarned) { _vibeWarned = true; showToast('Вибрация недоступна: нужно открыть сайт в обычном браузере и коснуться экрана'); }
  return ok;
}
function testVibro() {
  _userTapped = true;
  if (!hapticEnabled) { showToast('Сначала включите виброотклик'); return; }
  if (!('vibrate' in navigator)) { showToast('⚠️ Браузер не поддерживает вибрацию'); return; }
  if (!hasRealTap()) { showToast('⚠️ Chrome не видит касаний. Откройте сайт в обычном Chrome и нажмите проверку там'); return; }
  const ok = vibrateNow(1000);
  if (!ok) { showToast('⚠️ Браузер отклонил вибрацию'); return; }
  showToast('📳 Вибрация работает');
}

// ========== ТАЙМАУТЫ / АНТИ-ОФЛАЙН ==========
let _netDisabled = false;
function guardNetwork(err) {
  if (err && err.code === 'unavailable' && db && !_netDisabled) {
    _netDisabled = true; try { db.disableNetwork().catch(() => { }); } catch (e) { }
    showToast('📴 Нет связи — офлайн-режим');
    setTimeout(() => { _netDisabled = false; try { if (db) db.enableNetwork().catch(() => { }); } catch (e) { } }, 60000);
  }
}
window.addEventListener('offline', () => { if (db && !_netDisabled) { _netDisabled = true; try { db.disableNetwork().catch(() => { }); } catch (e) { } showToast('📴 Офлайн-режим'); } });
window.addEventListener('online', () => { if (db) { _netDisabled = false; try { db.enableNetwork().catch(() => { }); } catch (e) { } showToast('🟢 Снова в сети'); } });

// ========== ВСПОМОГАТЕЛЬНЫЕ ==========
function formatDueLabel(due) { return due ? `до ${due.getDate()} ${MONTHS_GEN[due.getMonth()]}` : ''; }
function fmt(n) { return Math.round(n || 0).toLocaleString('ru-RU'); }
function esc(t) { const d = document.createElement('div'); d.textContent = t; return d.innerHTML; }
function showToast(msg) { document.querySelectorAll('.toast').forEach(t => t.remove()); const d = document.createElement('div'); d.className = 'toast'; d.textContent = msg; document.body.appendChild(d); setTimeout(() => d.remove(), 2600); }
function showGlobalLoader(show) { document.getElementById('globalLoader').style.display = show ? 'flex' : 'none'; }
// ========== ДАТЫ И РАСЧЁТНЫЕ ПЕРИОДЫ ==========
const MONTHS_GEN = ['января', 'февраля', 'марта', 'апреля', 'мая', 'июня', 'июля', 'августа', 'сентября', 'октября', 'ноября', 'декабря'];
function daysInMonth(y, m) { return new Date(y, m + 1, 0).getDate(); }
function clampedDate(y, m, d) { const b = new Date(y, m, 1); return new Date(b.getFullYear(), b.getMonth(), Math.min(d, daysInMonth(b.getFullYear(), b.getMonth()))); }
function todayStart() { const n = new Date(); return new Date(n.getFullYear(), n.getMonth(), n.getDate()); }
function diffDays(date) { return Math.round((date - todayStart()) / 86400000); }
// Карта с платежами закрыта только галочкой (paid): 5 из 5 — лишь выполненное условие.
// Карта без количества платежей закрывается просто галочкой, как раньше.
function isCardPaid(c) {
  const p = c.payments || 0;
  if (p <= 0) return (c.donePayments || 0) >= 1;
  return c.paid === true && (c.donePayments || 0) >= p;
}
// Кредиты сбрасываются 1-го числа. Карты — на следующий день ПОСЛЕ даты платежа (или в указанный вручную день сброса).
function getResetDayFor(c, isCard) {
  if (!isCard) return 1;
  if (c.resetDay) return c.resetDay;
  const d = c.day || 0;
  return (d > 0 && d < 28) ? d + 1 : 1;
}
function getPeriodStart(rd) {
  const t = todayStart(); const r = rd || 1;
  let s = clampedDate(t.getFullYear(), t.getMonth(), r);
  if (s > t) s = clampedDate(t.getFullYear(), t.getMonth() - 1, r);
  return s;
}
function getPeriodKeyForToday(rd) { const s = getPeriodStart(rd); return `${s.getMonth()}-${s.getFullYear()}`; }
function keyOrd(k) {
  if (!k) return -1;
  const p = String(k).split('-'); const m = parseInt(p[0]), y = parseInt(p[1]);
  return (isNaN(m) || isNaN(y)) ? -1 : y * 12 + m;
}
function getDueDate(c, isCard) {
  if (isCard && !c.day) return null;
  const day = c.day || 1;
  const s = getPeriodStart(getResetDayFor(c, isCard));
  let due = clampedDate(s.getFullYear(), s.getMonth(), day);
  if (due < s) due = clampedDate(s.getFullYear(), s.getMonth() + 1, day);
  return due;
}
function getCardPaymentDate(c) { return c.day ? formatDueLabel(getDueDate(c, true)) : ''; }
function getOverdueDays(c, isCard) {
  if (isCard) { if (!c.day || isCardPaid(c)) return 0; }
  else if (c.paid || c.completed) return 0;
  const due = getDueDate(c, !!isCard); if (!due) return 0;
  const d = -diffDays(due); return d > 0 ? d : 0;
}

function removeHistoryUI() {
  const ho = document.getElementById('historyOverlay'); if (ho) ho.remove();
  document.querySelectorAll('[onclick]').forEach(el => {
    if ((el.getAttribute('onclick') || '').includes('openHistory')) {
      const sec = el.closest('.settings-section') || el.parentElement;
      if (sec) sec.remove();
    }
  });
}

// ========== ЗАГРУЗКА ==========
function loadCredits() {
  if (!authUser || !db) return;
  if (creditsUnsubscribe && _loadedUid === authUser.uid) return;
  _loadedUid = authUser.uid;
  showGlobalLoader(true);
  if (creditsUnsubscribe) { creditsUnsubscribe(); creditsUnsubscribe = null; }
  creditsUnsubscribe = db.collection('credits').where('userId', '==', authUser.uid)
    .onSnapshot(snapshot => {
      credits = []; cards = [];
      snapshot.forEach(doc => { const d = doc.data(); if (d.type === 'creditcard') cards.push({ id: doc.id, ...d }); else credits.push({ id: doc.id, ...d }); });
      render(); renderCards(); updateAppBadge();
      if (!monthResetDone) { monthResetDone = true; checkMonthReset(); }
      showGlobalLoader(false);
      checkUpcomingNotifications(false, 120000);
    }, e => { showGlobalLoader(false); guardNetwork(e); });
}
async function deleteCredit(id) {
  if (!db || !authUser) { showToast('Нет подключения к базе данных'); return false; }
  try { await db.collection('credits').doc(id).delete(); return true; }
  catch (e) { console.error('deleteCredit:', e); guardNetwork(e); showToast('Не удалось удалить запись. Проверьте соединение и повторите попытку'); return false; }
}
async function updateCreditField(id, data) {
  if (!db || !authUser) { showToast('Нет подключения к базе данных'); return false; }
  try { await db.collection('credits').doc(id).update(data); return true; }
  catch (e) { console.error('updateCreditField:', e); guardNetwork(e); showToast('Не удалось сохранить изменения. Проверьте соединение'); return false; }
}
let _resetRunning = false;
async function checkMonthReset() {
  if (!authUser || !db || _resetRunning) return;
  _resetRunning = true;
  try {
    let updatedCount = 0;
    for (const c of credits.slice()) {
      if (c.completed) continue;
      const currentKey = getPeriodKeyForToday(1);
      const prev = keyOrd(c.lastResetMonth), cur = keyOrd(currentKey);
      if (prev >= cur) continue;
      const updates = { lastResetMonth: currentKey };
      if (prev >= 0) { updates.paid = false; updates.partial = 0; updatedCount++; }
      if (!await updateCreditField(c.id, updates)) throw new Error('MONTH_RESET_WRITE_FAILED');
    }
    for (const c of cards.slice()) {
      const currentKey = getPeriodKeyForToday(getResetDayFor(c, true));
      const prev = keyOrd(c.lastResetMonth), cur = keyOrd(currentKey);
      if (prev >= cur) continue;
      const updates = { lastResetMonth: currentKey };
      if (prev >= 0) { updates.donePayments = 0; updates.paid = false; updatedCount++; }
      if (!await updateCreditField(c.id, updates)) throw new Error('MONTH_RESET_WRITE_FAILED');
    }
    if (updatedCount > 0) { const m = document.getElementById('resetMsg'); m.style.display = 'block'; setTimeout(() => m.style.display = 'none', 5000); }
    ls.set(MONTH_K, `${new Date().getMonth()}-${new Date().getFullYear()}`);
  } catch (e) {
    console.error('checkMonthReset:', e);
    // Не отмечаем месяц обработанным: при следующей загрузке можно повторить.
  } finally { _resetRunning = false; }
}

// ========== УВЕДОМЛЕНИЯ ==========
async function requestNotificationPermission() {
  if (!('Notification' in window)) { showToast('Уведомления не поддерживаются в этом браузере'); return false; }
  if (Notification.permission === 'granted') return true;
  if (Notification.permission === 'denied') { showToast('Уведомления заблокированы в настройках браузера'); return false; }
  try { return (await Notification.requestPermission()) === 'granted'; } catch (e) { return false; }
}
async function showAppNotification(title, body, tag) {
  if (!('Notification' in window) || Notification.permission !== 'granted') return false;
  try {
    if ('serviceWorker' in navigator) {
      const reg = await Promise.race([navigator.serviceWorker.ready, new Promise(res => setTimeout(() => res(null), 1500))]);
      if (reg && reg.showNotification) {
        await reg.showNotification(title, { body: body, icon: './icon.png', badge: './icon.png', tag: tag || 'default' });
        return true;
      }
    }
  } catch (e) { console.warn('SW-уведомление не удалось:', e); }
  try { new Notification(title, { body: body, tag: tag || 'default' }); return true; } catch (e) { return false; }
}
function notifCooldownOk(key, minMs) {
  const last = parseInt(ls.get(key)) || 0;
  return (Date.now() - last) >= minMs;
}
function collectUpcoming() {
  const list = [];
  const add = (c, diff) => { if (diff >= 0 && diff <= notifDays) list.push({ name: c.name, amount: c.amount, when: diff === 0 ? 'сегодня' : `через ${diff} дн.` }); };
  credits.forEach(c => { if (c.completed || c.paid) return; add(c, diffDays(getDueDate(c, false))); });
  cards.forEach(c => { if (!c.day || isCardPaid(c)) return; add(c, diffDays(getDueDate(c, true))); });
  return list;
}
function collectOverdue() {
  const list = [];
  credits.forEach(c => { const d = getOverdueDays(c, false); if (d > 0) list.push({ name: c.name, d: d }); });
  cards.forEach(c => { const d = getOverdueDays(c, true); if (d > 0) list.push({ name: c.name, d: d }); });
  return list;
}
async function checkUpcomingNotifications(force, minInterval) {
  if (!notifEnabled || !('Notification' in window) || Notification.permission !== 'granted') return false;
  const minMs = (typeof minInterval === 'number') ? minInterval : 120000;
  let shown = false;
  if (force || notifCooldownOk('crt_last_notif_ts', minMs)) {
    const upcoming = collectUpcoming();
    if (upcoming.length) {
      const total = upcoming.reduce((s, u) => s + (u.amount || 0), 0);
      const names = upcoming.slice(0, 3).map(u => `${u.name} (${u.when})`).join(', ');
      const more = upcoming.length > 3 ? ` и ещё ${upcoming.length - 3}` : '';
      shown = await showAppNotification('💰 Напоминание о платежах', `${names}${more}${total ? `\nВсего: ${fmt(total)} ₽` : ''}`, 'daily-reminder');
      if (shown) ls.set('crt_last_notif_ts', String(Date.now()));
    }
  }
  if (overdueEnabled && (force || notifCooldownOk('crt_last_overdue_ts', minMs))) {
    const od = collectOverdue();
    if (od.length) {
      const ok2 = await showAppNotification('⚠️ Просрочка', od.slice(0, 3).map(x => `${x.name}: ${x.d} дн.`).join(', ') + (od.length > 3 ? ` и ещё ${od.length - 3}` : ''), 'overdue');
      if (ok2) { shown = true; ls.set('crt_last_overdue_ts', String(Date.now())); }
    }
  }
  return shown;
}
async function toggleNotifFromSettings() {
  if (!notifEnabled) {
    const ok = await requestNotificationPermission();
    if (!ok) { updateSettingsUI(); return; }
    notifEnabled = true; showToast('🔔 Напоминания включены');
  } else notifEnabled = false;
  ls.set(NOTIF_K, notifEnabled); updateSettingsUI(); haptic(10); saveNotifSnapshot(); updatePeriodicSync();
  if (notifEnabled) checkUpcomingNotifications(false, 0);
}
async function testNotification() {
  if (!('Notification' in window)) { showToast('Уведомления не поддерживаются'); return; }
  if (Notification.permission !== 'granted') { const ok = await requestNotificationPermission(); if (!ok) { showToast('Разрешение не выдано'); return; } }
  const ok = await showAppNotification('🔔 Проверка', 'Уведомления работают', 'test');
  showToast(ok ? 'Уведомление отправлено' : 'Не удалось показать уведомление');
}
// Снимок данных для сервис-воркера: он проверяет платежи в фоне, даже когда приложение закрыто
async function saveNotifSnapshot() {
  try {
    if (!('caches' in window)) return;
    const fd = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    const items = [];
    const t = getPeriodStart(1); const nextC = clampedDate(t.getFullYear(), t.getMonth() + 1, 1);
    credits.forEach(c => { if (c.completed || c.paid) return; items.push({ n: c.name, a: c.amount || 0, day: c.day || 1, card: false, due: fd(getDueDate(c, false)), reset: fd(nextC) }); });
    cards.forEach(c => {
      if (!c.day || isCardPaid(c)) return;
      const rd = getResetDayFor(c, true); const s = getPeriodStart(rd);
      items.push({ n: c.name, a: c.amount || 0, day: c.day, card: true, due: fd(getDueDate(c, true)), reset: fd(clampedDate(s.getFullYear(), s.getMonth() + 1, rd)) });
    });
    const cache = await caches.open('crt-notif-data');
    await cache.put(new URL('__notif.json', location.href).href, new Response(JSON.stringify({ on: notifEnabled, days: notifDays, overdue: overdueEnabled, items: items }), { headers: { 'Content-Type': 'application/json' } }));
    if (!window._psTried) { window._psTried = true; updatePeriodicSync(); }
  } catch (e) { }
}
async function updatePeriodicSync() {
  try {
    if (!('serviceWorker' in navigator)) return;
    const reg = await navigator.serviceWorker.ready;
    if (!reg.periodicSync) return;
    if (notifEnabled && Notification.permission === 'granted') await reg.periodicSync.register('crt-check', { minInterval: 6 * 3600 * 1000 });
    else await reg.periodicSync.unregister('crt-check');
  } catch (e) { }
}
function setNotifDays(n) { notifDays = n; ls.set(NOTIF_DAYS_K, n); updateSettingsUI(); updateAppBadge(); haptic(10); }
function toggleOverdueFromSettings() { overdueEnabled = !overdueEnabled; ls.set(OVERDUE_K, overdueEnabled); updateSettingsUI(); haptic(10); saveNotifSnapshot(); }
setInterval(() => checkUpcomingNotifications(false, 3 * 3600000), 900000);
function refreshOnResume() { if (!authUser || !db || !creditsUnsubscribe) return; checkMonthReset(); render(); renderCards(); updateAppBadge(); }
document.addEventListener('visibilitychange', () => { if (!document.hidden) { refreshOnResume(); checkUpcomingNotifications(false, 120000); } });
setInterval(() => { if (!document.hidden) checkMonthReset(); }, 300000);

// ========== ЦИФРА НА ЯРЛЫКЕ ==========
function updateAppBadge() {
  saveNotifSnapshot();
  if (!navigator.setAppBadge && !navigator.clearAppBadge) return;
  const n = collectUpcoming().length + collectOverdue().length;
  try {
    if (n > 0) { if (navigator.setAppBadge) navigator.setAppBadge(n); }
    else { if (navigator.clearAppBadge) navigator.clearAppBadge(); }
  } catch (e) { }
}

// ========== ПОИСК И СОРТИРОВКА ==========
function onSearch() { searchQuery = (document.getElementById('searchInput').value || '').toLowerCase().trim(); render(); renderCards(); }
function onSort() { sortBy = document.getElementById('sortSelect').value; render(); renderCards(); }
function sortList(arr, isPaidFn) {
  const a = arr.slice();
  const pf = isPaidFn || (x => !!x.paid);
  const paidLast = (x, y) => (pf(x) ? 1 : 0) - (pf(y) ? 1 : 0);
  if (sortBy === 'day') a.sort((x, y) => paidLast(x, y) || (x.day || 0) - (y.day || 0));
  else if (sortBy === 'amount') a.sort((x, y) => paidLast(x, y) || (y.amount || 0) - (x.amount || 0));
  else a.sort((x, y) => paidLast(x, y) || (x.name || '').localeCompare(y.name || '', 'ru'));
  return a;
}

// ========== РЕНДЕРИНГ ==========
function render() {
  const now = new Date(); const cm = now.getMonth(), cy = now.getFullYear();
  let active = credits.filter(c => !c.completed);
  if (searchQuery) active = active.filter(c => (c.name || '').toLowerCase().includes(searchQuery));
  active = sortList(active);
  const completed = credits.filter(c => c.completed);
  const list = document.getElementById('creditList'); list.innerHTML = '';
  if (!active.length) list.innerHTML = `<div class="empty-state"><div class="empty-icon">💳</div><div class="empty-title">${searchQuery ? 'Ничего не найдено' : 'Нет активных кредитов'}</div><div class="empty-sub">${searchQuery ? 'Попробуйте другой запрос' : 'Нажмите + чтобы добавить первый'}</div></div>`;
  else { const frag = document.createDocumentFragment(); active.forEach(c => frag.appendChild(buildCreditItem(c, cm, cy))); list.appendChild(frag); }
  const compSec = document.getElementById('completedSection');
  if (completed.length) { compSec.style.display = ''; document.getElementById('completedLabel').textContent = `Завершённые (${completed.length})`; const compList = document.getElementById('completedList'); if (compList.classList.contains('open')) { compList.innerHTML = ''; const cfrag = document.createDocumentFragment(); completed.forEach(c => cfrag.appendChild(buildCreditItem(c, cm, cy))); compList.appendChild(cfrag); } }
  else compSec.style.display = 'none';
  document.getElementById('activeCount').textContent = active.length ? `${active.length}` : '';
  updateSummary(credits.filter(c => !c.completed));
  if (!amountsVisible) setTimeout(startSpoilers, 30);
  applyCollapseUI(); attachSwipeHandlers();
}

function buildCreditItem(c, cm, cy) {
  const partial = c.partial || 0; const remain = Math.max(0, c.amount - partial);
  const percent = c.amount > 0 ? (partial / c.amount) * 100 : 0;
  let termHtml = '';
  if (c.endDate) { const ed = new Date(c.endDate); const ml = (ed.getFullYear() - cy) * 12 + (ed.getMonth() - cm); if (ml <= 0) termHtml = `<span class="credit-term-tag ending">Завершается</span>`; else if (ml <= 3) termHtml = `<span class="credit-term-tag soon">Ещё ${ml} мес.</span>`; else termHtml = `<span class="credit-term-tag ok">${ml} мес.</span>`; }
  else termHtml = `<span class="credit-term-tag infinite">Бессрочный</span>`;
  const od = getOverdueDays(c);
  if (od > 0) termHtml += `<span class="credit-term-tag ending">Просрочено ${od} дн.</span>`;
  
  const cat = CATS[c.category] || CATS.other;
  
  // ПРИОРИТЕТ 1: SVG-логотип банка (по явному выбору или автоопределению по имени)
  const bankKey = detectBankKey(c.bank, c.name);
  let iconHtml = cat.emoji;
  if (bankKey && BANK_SVGS[bankKey]) {
    iconHtml = BANK_SVGS[bankKey];
  }

  const wrap = document.createElement('div'); wrap.style.background = 'var(--surface)';
  const item = document.createElement('div');
  item.className = 'credit-item swipeable' + (c.completed ? ' completed' : c.paid ? ' paid' : '');
  item.dataset.creditId = c.id; item.dataset.creditType = 'credit';
  if (!c.paid && !c.completed && partial > 0) { if (partial >= c.amount) item.classList.add('partial-complete'); else { item.classList.add('partial-bg'); item.style.setProperty('--partial-width', percent + '%'); } }
  const displayAmount = c.paid ? fmt(c.amount) : (partial > 0 ? fmt(remain) : fmt(c.amount));
  item.innerHTML = `
<div class="swipe-hint hint-left">Редактировать</div>
<div class="swipe-hint hint-right">Удалить</div>
<div class="swipe-content">
<div class="credit-icon-wrap${bankKey ? ' has-logo' : ''}">${iconHtml}${bankKey ? '<span class="type-badge">' + cat.emoji + '</span>' : ''}</div>
<div class="credit-main"><div class="credit-name">${esc(c.name)}</div>
<div class="credit-meta"><span class="credit-date-tag">${formatDueLabel(getDueDate(c, false))}</span>${termHtml}</div></div>
<div class="credit-right"><span class="credit-amount">${displayAmount} ₽</span>
${c.paid ? '<span class="credit-paid-badge">Оплачено</span>' : (partial > 0 ? `<span style="font-size:0.68rem;color:var(--text-2);font-weight:500">из ${fmt(c.amount)} ₽</span>` : '')}</div>
<div class="check-wrap ${c.paid || c.completed ? 'checked' : ''}" data-id="${c.id}">
<svg viewBox="0 0 14 14" fill="none" stroke="white" stroke-width="2.5"><polyline points="2,7 6,11 12,3"/></svg>
</div>
</div>`;
  item.addEventListener('click', e => { if (item.dataset.suppressClick === '1') return; if (!c.completed && !e.target.closest('.check-wrap')) openAction(c.id); });
  item.querySelector('.check-wrap').addEventListener('click', async e => {
    e.stopPropagation();
    if (!c.completed) {
      const newPaid = !c.paid; haptic(20);
      if (await updateCreditField(c.id, { paid: newPaid, partial: newPaid ? c.amount : 0 })) haptic([30, 50, 30]);
    }
  });
  wrap.appendChild(item);
  return wrap;
}

function updateSummary(active) {
  const total = active.reduce((s, c) => s + c.amount, 0);
  const paidTotalSum = active.reduce((s, c) => s + (c.paid ? c.amount : (c.partial || 0)), 0);
  const cardsTotal = cards.reduce((s, c) => s + (c.amount || 0), 0);
  const cardsPaidCount = cards.filter(isCardPaid).length;
  const cardsPaidSum = cards.reduce((s, c) => s + (isCardPaid(c) ? (c.amount || 0) : 0), 0);
  const grandTotal = total + cardsTotal; const grandPaid = paidTotalSum + cardsPaidSum;
  const grandRemain = Math.max(0, grandTotal - grandPaid);
  const pct = grandTotal > 0 ? Math.floor((grandPaid / grandTotal) * 100) : 0;
  document.getElementById('summaryAmount').textContent = fmt(grandRemain) + ' ₽';
  document.getElementById('summaryPaid').textContent = `Внесено ${fmt(grandPaid)} ₽`;
  document.getElementById('summaryPercent').textContent = pct + '%';
  document.getElementById('summaryBarFill').style.width = pct + '%';
  document.getElementById('summaryCount').textContent = active.filter(c => c.paid).length + '/' + active.length;
  document.getElementById('summaryCardsPaid').textContent = cardsPaidCount + '/' + cards.length;
  document.getElementById('summaryTotal').textContent = fmt(grandTotal) + ' ₽';
  const allPaidAlreadyShown = sessionStorage.getItem('all_paid_shown') === '1';
  const creditsAllPaid = active.every(c => c.paid || (c.partial || 0) >= c.amount);
  const cardsAllPaid = cards.every(isCardPaid);
  const everythingPaid = (active.length + cards.length) > 0 && creditsAllPaid && cardsAllPaid;
  if (everythingPaid && !allPaidShown && !allPaidAlreadyShown) { allPaidShown = true; sessionStorage.setItem('all_paid_shown', '1'); haptic([50, 50, 50]); setTimeout(() => document.getElementById('allPaidOverlay').classList.add('active'), 400); }
  else if (!everythingPaid) allPaidShown = false;
}

// ========== СВАЙПЫ ==========
function attachSwipeHandlers() {
  document.querySelectorAll('.credit-item.swipeable').forEach(item => {
    if (item.dataset.swipeAttached === '1') return;
    item.dataset.swipeAttached = '1';
    const content = item.querySelector('.swipe-content');
    const hintL = item.querySelector('.hint-left'); const hintR = item.querySelector('.hint-right');
    if (!content) return;
    let startX = 0, startY = 0, currentX = 0, isSwiping = false, direction = null;
    item.addEventListener('touchstart', e => { const t = e.touches[0]; startX = t.clientX; startY = t.clientY; currentX = 0; isSwiping = false; direction = null; content.style.transition = 'none'; }, { passive: true });
    item.addEventListener('touchmove', e => {
      const t = e.touches[0]; const dx = t.clientX - startX; const dy = t.clientY - startY;
      if (!isSwiping) { if (Math.abs(dx) > Math.abs(dy) && Math.abs(dx) > 10) { isSwiping = true; direction = dx > 0 ? 'right' : 'left'; } else if (Math.abs(dy) > 10) return; }
      if (isSwiping) { currentX = dx; const clamped = Math.max(-140, Math.min(140, dx)); content.style.transform = `translateX(${clamped}px)`; const prog = Math.min(1, Math.abs(dx) / 90); if (dx > 0) { hintL.style.opacity = prog; hintR.style.opacity = 0; item.style.background = 'rgba(107,107,107,0.10)'; } else { hintR.style.opacity = prog; hintL.style.opacity = 0; item.style.background = 'rgba(230,57,70,0.10)'; } }
    }, { passive: true });
    item.addEventListener('touchcancel', () => { item.dispatchEvent(new Event('touchend')); });
    item.addEventListener('touchend', async () => {
      if (!isSwiping) { content.style.transition = ''; return; }
      content.style.transition = 'transform 0.2s ease'; isSwiping = false;
      const creditId = item.dataset.creditId; const creditType = item.dataset.creditType;
      let acted = false;
      if (direction === 'right' && currentX > 80) {
        if (creditType === 'card') { const c = cards.find(x => x.id === creditId); if (c) { acted = true; try { openEditCard(c); } catch (e) { console.error(e); } } }
        else { const c = credits.find(x => x.id === creditId); if (c) { acted = true; try { openEditCredit(c); } catch (e) { console.error(e); } } }
        if (acted) haptic(20);
      } else if (direction === 'left' && currentX < -80) {
        if (confirm('Удалить этот элемент?')) {
          const deleted = await deleteCredit(creditId);
          if (deleted) {
            haptic([15, 30, 15]);
            showToast('Удалено');
            acted = true;
          }
        }
      }
      if (acted) { item.dataset.suppressClick = '1'; setTimeout(() => { delete item.dataset.suppressClick; }, 500); }
      content.style.transform = ''; hintL.style.opacity = 0; hintR.style.opacity = 0; item.style.background = '';
      setTimeout(() => { content.style.transition = ''; }, 220);
    });
  });
}

// ========== ДЕЙСТВИЯ С КРЕДИТОМ ==========
function openAction(id) {
  const c = credits.find(x => x.id === id); if (!c) return;
  selectedCreditId = id;
  const cat = CATS[c.category] || CATS.other;
  document.getElementById('actionNameText').textContent = cat.emoji + ' ' + c.name;
  document.getElementById('actionSub').textContent = fmt(c.amount) + ' ₽ · ' + formatDueLabel(getDueDate(c, false));
  const noteBox = document.getElementById('actionNote');
  if (c.note) { noteBox.style.display = ''; noteBox.textContent = '📝 ' + c.note; } else noteBox.style.display = 'none';
  const partial = c.partial || 0;
  document.getElementById('partialPaidDisplay').textContent = fmt(partial) + ' ₽';
  document.getElementById('partialRemainDisplay').textContent = fmt(Math.max(0, c.amount - partial)) + ' ₽';
  document.getElementById('partialInput').value = '';
  const ps = document.getElementById('partialSection'); const rb = document.getElementById('resetPartialBtn');
  if (c.paid || c.completed) { ps.style.display = 'none'; rb.style.display = 'none'; } else { ps.style.display = ''; rb.style.display = partial > 0 ? '' : 'none'; }
  document.getElementById('actionOverlay').classList.add('active');
}
function addQuickAmount(a) { const i = document.getElementById('partialInput'); i.value = (parseFloat(i.value) || 0) + a; }
async function resetPartial() {
  const c = credits.find(x => x.id === selectedCreditId);
  if (c && !c.paid && !c.completed && await updateCreditField(c.id, { partial: 0 })) { closeAction(); showToast('Частичная оплата сброшена'); haptic(15); }
}
function closeAction() { document.getElementById('actionOverlay').classList.remove('active'); }
async function savePartial() {
  const c = credits.find(x => x.id === selectedCreditId); if (!c) return;
  const inp = parseFloat(document.getElementById('partialInput').value);
  if (!inp || inp <= 0) { showToast('Введите сумму'); return; }
  haptic(20);
  const newPartial = Math.min(c.amount, (c.partial || 0) + inp); const newPaid = newPartial >= c.amount;
  if (await updateCreditField(c.id, { partial: newPartial, paid: newPaid })) { closeAction(); haptic([30, 50, 30]); }
}
function openEditCredit(c) {
  editMode = true; editId = c.id;
  document.getElementById('nameInput').value = c.name;
  
  // При открытии редактирования подставляем банк из объекта или автоопределяем
  const detectedBank = detectBankKey(c.bank, c.name);
  document.getElementById('bankSelect').value = detectedBank || '';
  
  document.getElementById('amountInput').value = c.amount;
  document.getElementById('dayInput').value = c.day;
  document.getElementById('noteInput').value = c.note || '';
  selectCat(c.category);
  if (c.endDate) { setDateMode('cal'); document.getElementById('endDateCal').value = c.endDate; }
  document.getElementById('formTitleText').innerText = 'Редактировать';
  document.getElementById('formSaveBtn').innerText = 'Сохранить';
  const sheet = document.getElementById('creditSheet');
  if (sheet) sheet.scrollTop = 0;
  document.getElementById('formOverlay').classList.add('active'); updateFab(true);
}
function openEdit() { const c = credits.find(x => x.id === selectedCreditId); if (!c) return; closeAction(); openEditCredit(c); }
function showDeleteConfirm() { closeAction(); setTimeout(() => document.getElementById('deleteOverlay').classList.add('active'), 100); }
function closeDelete() { document.getElementById('deleteOverlay').classList.remove('active'); }
async function doDelete() { if (selectedCreditId) { const ok = await deleteCredit(selectedCreditId); if (ok) { showToast('Удалено'); haptic(15); closeDelete(); selectedCreditId = null; } } else closeDelete(); }

// ========== ФОРМА ==========
function toggleForm() {
  const ov = document.getElementById('formOverlay');
  if (!ov.classList.contains('active')) {
    const sheet = document.getElementById('creditSheet');
    if (sheet) sheet.scrollTop = 0;
    ov.classList.add('active'); updateFab(true);
  } else closeForm();
}
function closeForm() {
  const sheet = document.getElementById('creditSheet');
  if (sheet) sheet.scrollTop = 0;
  document.getElementById('formOverlay').classList.remove('active');
  updateFab(false); resetForm(); _isSaving = false;
}
function resetForm() {
  editMode = false; editId = null;
  document.getElementById('nameInput').value = ''; document.getElementById('bankSelect').value = ''; document.getElementById('amountInput').value = ''; document.getElementById('dayInput').value = ''; document.getElementById('noteInput').value = ''; document.getElementById('endDateCal').value = '';
  document.getElementById('formTitleText').innerText = 'Новый кредит'; document.getElementById('formSaveBtn').innerText = 'Добавить'; document.getElementById('formSaveBtn').disabled = false;
  selectCat('mortgage'); setDateMode('cal');
}
async function handleSave() {
  if (_isSaving) return;
  if (!db) { showToast('База данных недоступна'); return; }
  const name = document.getElementById('nameInput').value.trim();
  const bank = document.getElementById('bankSelect').value || detectBankKey(null, name) || null;
  const amount = parseFloat(document.getElementById('amountInput').value);
  const day = parseInt(document.getElementById('dayInput').value);
  const note = document.getElementById('noteInput').value.trim();
  if (!name) { showToast('Введите название'); return; }
  if (!amount || amount <= 0) { showToast('Введите сумму'); return; }
  if (!day || day < 1 || day > 31) { showToast('День оплаты: 1–31'); return; }
  const isEdit = editMode; const saveId = editId; const saveCat = selectedCat; const endDate = getEndDate();
  _isSaving = true; const saveBtn = document.getElementById('formSaveBtn'); saveBtn.disabled = true; saveBtn.textContent = 'Сохранение...';
  try {
    const currentMonthKey = getPeriodKeyForToday(1);
    const creditData = { name, bank, amount, day, category: saveCat, endDate, resetDay: null, note: note || null };
    if (isEdit && saveId) { creditData.userId = authUser.uid; await db.collection('credits').doc(saveId).update(creditData); showToast('Кредит обновлён'); }
    else { creditData.paid = false; creditData.completed = false; creditData.partial = 0; creditData.lastResetMonth = currentMonthKey; creditData.createdAt = new Date().toISOString(); creditData.userId = authUser.uid; await db.collection('credits').add(creditData); showToast('Кредит добавлен'); }
    haptic(20); closeForm(); resetForm();
  } catch (e) { console.error(e); showToast(e.code === 'timeout' ? 'Сервер не отвечает' : 'Ошибка сохранения'); }
  finally { _isSaving = false; saveBtn.disabled = false; saveBtn.textContent = isEdit ? 'Сохранить' : 'Добавить'; }
}
function selectCat(cat) { selectedCat = cat; document.querySelectorAll('.cat-item').forEach(el => el.classList.toggle('selected', el.dataset.cat === cat)); }
function setDateMode(m) { dateMode = m; document.getElementById('dtBtnCal').classList.toggle('active', m === 'cal'); document.getElementById('dtBtnMan').classList.toggle('active', m === 'man'); document.getElementById('calInput').classList.toggle('active', m === 'cal'); document.getElementById('manInput').classList.toggle('active', m === 'man'); }
function getEndDate() {
  if (dateMode === 'cal') return document.getElementById('endDateCal').value || null;
  const mo = document.getElementById('endMonth').value; const yr = document.getElementById('endYear').value;
  return (mo !== '' && yr) ? `${yr}-${String(parseInt(mo) + 1).padStart(2, '0')}-01` : null;
}
function fabClick(e) { e.stopPropagation(); const menu = document.getElementById('fabMenu'); if (menu.classList.contains('active')) { closeFabMenu(); return; } document.getElementById('fab').classList.add('active'); menu.classList.add('active'); document.getElementById('fabMenuBackdrop').classList.add('active'); haptic(10); }
function closeFabMenu() { document.getElementById('fab').classList.remove('active'); document.getElementById('fabMenu').classList.remove('active'); document.getElementById('fabMenuBackdrop').classList.remove('active'); }
function openCreditForm() { closeFabMenu(); toggleForm(); }
function updateFab(active) { document.getElementById('fab').classList.toggle('active', active); }

// ========== КАРТЫ ==========
let selectedCardId = null, cardEditMode = false, cardEditId = null, _isCardSaving = false;
function updateCardPaymentDots() {
  const n = parseInt(document.getElementById('cardPaymentsInput').value) || 0;
  const preview = document.getElementById('cardDotsPreview'); const wrap = document.getElementById('cardDotsWrap');
  if (n < 1 || n > 99) { preview.style.display = 'none'; return; }
  preview.style.display = ''; wrap.innerHTML = '';
  for (let i = 0; i < n; i++) { const d = document.createElement('div'); d.className = 'payment-dot'; wrap.appendChild(d); }
}
function openCardForm() {
  closeFabMenu(); cardEditMode = false; cardEditId = null;
  document.getElementById('cardNameInput').value = ''; document.getElementById('cardBankSelect').value = ''; document.getElementById('cardAmountInput').value = ''; document.getElementById('cardPaymentsInput').value = ''; document.getElementById('cardDayInput').value = ''; document.getElementById('cardResetDayInput').value = '';
  document.getElementById('cardDotsPreview').style.display = 'none';
  document.getElementById('cardFormTitle').textContent = 'Кредитная карта'; document.getElementById('cardSaveBtn').textContent = 'Добавить карту';
  const sheet = document.getElementById('cardSheet');
  if (sheet) sheet.scrollTop = 0;
  document.getElementById('cardFormOverlay').classList.add('active');
}
function closeCardForm() {
  const sheet = document.getElementById('cardSheet');
  if (sheet) sheet.scrollTop = 0;
  document.getElementById('cardFormOverlay').classList.remove('active'); _isCardSaving = false;
}
async function handleCardSave() {
  if (_isCardSaving) return;
  if (!db || !authUser) { showToast('Нет подключения'); return; }
  const name = document.getElementById('cardNameInput').value.trim();
  const bank = document.getElementById('cardBankSelect').value || detectBankKey(null, name) || null;
  if (!name) { showToast('Введите название карты'); return; }
  const amount = parseFloat(document.getElementById('cardAmountInput').value) || 0;
  const payments = parseInt(document.getElementById('cardPaymentsInput').value) || 0;
  const day = parseInt(document.getElementById('cardDayInput').value) || 0;
  const resetDay = parseInt(document.getElementById('cardResetDayInput').value) || null;
  _isCardSaving = true; const btn = document.getElementById('cardSaveBtn'); btn.disabled = true; btn.textContent = 'Сохранение...';
  const wasEditMode = cardEditMode, wasEditId = cardEditId;
  try {
    const effectiveResetDay = resetDay || getResetDayFor({ day: day }, true); const currentMonthKey = getPeriodKeyForToday(effectiveResetDay);
    const cardData = { name, bank, amount, payments, day, resetDay: resetDay || null, userId: authUser.uid, type: 'creditcard' };
    if (wasEditMode && wasEditId) { cardData.lastResetMonth = currentMonthKey; await db.collection('credits').doc(wasEditId).update(cardData); showToast('Карта обновлена'); }
    else { cardData.donePayments = 0; cardData.lastResetMonth = currentMonthKey; cardData.createdAt = new Date().toISOString(); await db.collection('credits').add(cardData); showToast('Карта добавлена'); }
    haptic(20); closeCardForm();
  } catch (e) { console.error(e); showToast(e.code === 'timeout' ? 'Сервер не отвечает' : 'Ошибка'); }
  finally { _isCardSaving = false; btn.disabled = false; btn.textContent = wasEditMode ? 'Сохранить' : 'Добавить карту'; }
}
function openCardAction(id) {
  const c = cards.find(x => x.id === id); if (!c) return;
  selectedCardId = id;
  document.getElementById('cardActionName').textContent = '💳 ' + c.name;
  const subs = []; if (c.amount > 0) subs.push(fmt(c.amount) + ' ₽'); if (c.day > 0) subs.push(getCardPaymentDate(c));
  document.getElementById('cardActionSub').textContent = subs.join(' · ');
  renderCardActionDots(c);
  document.getElementById('cardActionOverlay').classList.add('active');
}
function closeCardAction() { document.getElementById('cardActionOverlay').classList.remove('active'); }
function renderCardActionDots(c) {
  const wrap = document.getElementById('cardActionDots'); const progressWrap = document.getElementById('cardActionProgressWrap');
  wrap.innerHTML = '';
  if (!c.payments || c.payments < 1) { wrap.innerHTML = '<span class="payment-dot-empty">Количество платежей не задано</span>'; progressWrap.style.display = 'none'; return; }
  const done = c.donePayments || 0;
  for (let i = 0; i < c.payments; i++) { const d = document.createElement('div'); d.className = 'payment-dot' + (i < done ? ' done' : ''); d.onclick = () => toggleCardPayment(c.id, i, c.payments, c.donePayments || 0); wrap.appendChild(d); }
  progressWrap.style.display = '';
  const pct = Math.round((done / c.payments) * 100);
  document.getElementById('cardActionProgressFill').style.width = pct + '%';
  document.getElementById('cardActionProgressText').textContent = `Выполнено ${done} из ${c.payments}`;
  document.getElementById('cardActionProgressPct').textContent = pct + '%';
}
async function toggleCardPayment(cardId, idx, total, currentDone) {
  if (!db || !Number.isInteger(total) || total < 1) { showToast('Не удалось обновить платежи'); return; }
  haptic(10);
  const safeDone = Math.max(0, Math.min(total, Number(currentDone) || 0));
  const newDone = idx < safeDone ? idx : Math.min(total, idx + 1);
  try {
    // Статус оплачено всегда синхронизирован со счётчиком: иначе карта
    // может остаться активной при выполнении последнего платежа.
    await db.collection('credits').doc(cardId).update({ donePayments: newDone, paid: newDone >= total });
    closeCardAction();
  } catch (e) { console.error('toggleCardPayment:', e); showToast('Не удалось сохранить платёж'); }
}
async function resetCardPayments() {
  if (!selectedCardId || !db) return;
  const c = cards.find(x => x.id === selectedCardId);
  const rd = c ? getResetDayFor(c, true) : 1;
  try {
    await db.collection('credits').doc(selectedCardId).update({ donePayments: 0, paid: false, lastResetMonth: getPeriodKeyForToday(rd) });
    closeCardAction(); haptic(15); showToast('Платежи сброшены');
  } catch (e) { console.error('resetCardPayments:', e); showToast('Не удалось сбросить платежи'); }
}
function openEditCard(c) {
  cardEditMode = true; cardEditId = c.id;
  document.getElementById('cardNameInput').value = c.name;
  
  const detectedBank = detectBankKey(c.bank, c.name);
  document.getElementById('cardBankSelect').value = detectedBank || '';
  
  document.getElementById('cardAmountInput').value = c.amount || '';
  document.getElementById('cardPaymentsInput').value = c.payments || '';
  document.getElementById('cardDayInput').value = c.day || '';
  document.getElementById('cardResetDayInput').value = c.resetDay || '';
  document.getElementById('cardFormTitle').textContent = 'Редактировать карту'; document.getElementById('cardSaveBtn').textContent = 'Сохранить';
  updateCardPaymentDots();
  const sheet = document.getElementById('cardSheet');
  if (sheet) sheet.scrollTop = 0;
  document.getElementById('cardFormOverlay').classList.add('active');
}
function openCardEdit() { const c = cards.find(x => x.id === selectedCardId); if (!c) return; closeCardAction(); openEditCard(c); }
function showCardDeleteConfirm() { closeCardAction(); setTimeout(() => document.getElementById('cardDeleteOverlay').classList.add('active'), 100); }
function closeCardDelete() { document.getElementById('cardDeleteOverlay').classList.remove('active'); }
async function doCardDelete() {
  if (!selectedCardId || !db) return;
  const id = selectedCardId;
  try {
    await db.collection('credits').doc(id).delete();
    showToast('Карта удалена'); haptic(15); closeCardDelete(); selectedCardId = null;
  } catch (e) { console.error('doCardDelete:', e); showToast('Не удалось удалить карту'); }
}

function renderCards() {
  const section = document.getElementById('cardsSection'); const list = document.getElementById('cardList');
  let shown = cards;
  if (searchQuery) shown = shown.filter(c => (c.name || '').toLowerCase().includes(searchQuery));
  document.getElementById('cardsCount').textContent = shown.length ? `${shown.length}` : '';
  if (!shown.length) { section.style.display = searchQuery ? '' : 'none'; if (searchQuery) { list.innerHTML = ''; } return; }
  section.style.display = '';
  list.innerHTML = '';
  const frag = document.createDocumentFragment();
  sortList(shown, isCardPaid).forEach(c => {
    const done = c.donePayments || 0; const total = c.payments || 0; const effectiveTotal = total > 0 ? total : 1;
    const isPaid = isCardPaid(c); const hasMultiPayments = total > 1;
    const wrap = document.createElement('div'); wrap.style.background = 'var(--surface)';
    const item = document.createElement('div');
    item.className = 'credit-item swipeable' + (isPaid ? ' paid' : '');
    item.dataset.creditId = c.id; item.dataset.creditType = 'card';
    const od = getOverdueDays(c, true);
    const dueTag = (c.day > 0 ? `<span class="credit-date-tag">${getCardPaymentDate(c)}</span>` : '') + (od > 0 && !isPaid ? `<span class="credit-term-tag ending">Просрочено ${od} дн.</span>` : '');
    const amtHtml = c.amount > 0 ? `<span class="credit-amount">${fmt(c.amount)} ₽</span>` : '';
    const badgeHtml = isPaid ? '<span class="credit-paid-badge">Оплачено</span>' : '';
    const minusOn = done > 0, plusOn = done < total;
    const controlsHtml = hasMultiPayments ? `<div class="card-pay-row" onclick="event.stopPropagation()"><button type="button" class="card-ctrl-btn minus${minusOn ? '' : ' is-off'}" aria-disabled="${minusOn ? 'false' : 'true'}"${minusOn ? ` onclick="cardPaymentStep('${c.id}', ${done}, ${total}, -1)"` : ''}>−</button><span class="card-ctrl-count">${done}/${total}</span><button type="button" class="card-ctrl-btn plus${plusOn ? '' : ' is-off'}" aria-disabled="${plusOn ? 'false' : 'true'}"${plusOn ? ` onclick="cardPaymentStep('${c.id}', ${done}, ${total}, 1)"` : ''}>+</button></div>` : '';
    
    const bankKey = detectBankKey(c.bank, c.name);
    let cardIconHtml = '💳';
    if (bankKey && BANK_SVGS[bankKey]) {
      cardIconHtml = BANK_SVGS[bankKey];
    }

    item.innerHTML = `
<div class="swipe-hint hint-left">Редактировать</div>
<div class="swipe-hint hint-right">Удалить</div>
<div class="swipe-content">
<div class="credit-icon-wrap${bankKey ? ' has-logo' : ''}">${cardIconHtml}</div>
<div class="credit-main card-main-row"><div class="card-name-col"><div class="credit-name">${esc(c.name)}</div><div class="credit-meta">${dueTag}</div></div>${controlsHtml}</div>
<div class="credit-right">${amtHtml}${badgeHtml}</div>
<div class="check-wrap ${isPaid ? 'checked' : ''}" data-id="${c.id}"><svg viewBox="0 0 14 14" fill="none" stroke="white" stroke-width="2.5"><polyline points="2,7 6,11 12,3"/></svg></div>
</div>`;
    item.querySelector('.check-wrap').addEventListener('click', e => { e.stopPropagation(); if (item.dataset.suppressClick === '1') return; toggleCardFull(c.id); });
    item.addEventListener('click', () => { if (item.dataset.suppressClick === '1') return; openCardAction(c.id); });
    wrap.appendChild(item); frag.appendChild(wrap);
  });
  list.appendChild(frag);
  if (!amountsVisible) setTimeout(startSpoilers, 30);
  attachSwipeHandlers();
}

async function toggleCardFull(cardId) {
  const c = cards.find(x => x.id === cardId); if (!c || !db) return;
  haptic(20);
  const eff = (c.payments || 0) > 0 ? c.payments : 1;
  const patch = isCardPaid(c) ? { donePayments: 0, paid: false } : { donePayments: eff, paid: true };
  try {
    await db.collection('credits').doc(cardId).update(patch);
    haptic([30, 50, 30]);
  } catch (e) { console.error('toggleCardFull:', e); showToast('Не удалось обновить карту'); }
}
async function cardPaymentStep(cardId, currentDone, total, delta) {
  const safeTotal = Math.max(0, Number(total) || 0);
  const safeCurrent = Math.max(0, Math.min(safeTotal, Number(currentDone) || 0));
  const newDone = Math.max(0, Math.min(safeTotal, safeCurrent + (Number(delta) || 0)));
  if (newDone === safeCurrent) return;
  if (!db) { showToast('Нет связи с базой данных'); return; }
  haptic(10);
  try {
    await db.collection('credits').doc(cardId).update({ donePayments: newDone, paid: safeTotal > 0 && newDone >= safeTotal });
    if (newDone >= safeTotal) haptic(15);
  } catch (e) { console.error('cardPaymentStep:', e); showToast('Ошибка обновления'); }
}

// ========== НАСТРОЙКИ ==========
function gearClick(e) { e.stopPropagation(); const btn = document.getElementById('settingsBtn'); const svg = btn.querySelector('svg'); svg.style.animation = 'none'; svg.offsetHeight; svg.style.animation = ''; btn.classList.add('spinning'); haptic(15); setTimeout(() => { btn.classList.remove('spinning'); openSettings(); }, 520); }
function openSettings() {
  if (authUser) { const display = authUser.displayName || authUser.email.split('@')[0]; document.getElementById('settingsDisplayName').textContent = display; const av = document.getElementById('profileAvatar'); if (av) av.textContent = (display[0] || 'М').toUpperCase(); document.getElementById('settingsEmail').textContent = authUser.email || '—'; updateEmailStatusUI(); }
  takeSettingsSnapshot(); updateSettingsUI();
  document.getElementById('settingsOverlay').classList.add('active');
}
function closeSettings() { document.getElementById('settingsOverlay').classList.remove('active'); }
function takeSettingsSnapshot() { settingsSnapshot = { theme, accent, amountsVisible, fontSize, collapseEnabled }; }
function saveSettings() {
  ls.set(THEME_K, theme); ls.set(ACCENT_K, accent); ls.set(AMT_K, amountsVisible); ls.set(FONT_K, fontSize); ls.set(COLLAPSE_K, collapseEnabled);
  showToast('✅ Настройки сохранены'); haptic(25);
  closeSettings();
}
function cancelSettings() {
  if (settingsSnapshot) { theme = settingsSnapshot.theme; accent = settingsSnapshot.accent || 'yellow'; applyAccent(); amountsVisible = settingsSnapshot.amountsVisible; fontSize = settingsSnapshot.fontSize; collapseEnabled = settingsSnapshot.collapseEnabled; applyTheme(); applyAmounts(); applyFont(); applyCollapseUI(); updateSettingsUI(); }
  closeSettings();
}
const ACCENT_K = 'crt_accent_v1', ACCENTS = ['yellow', 'red', 'blue', 'green'];
let accent = 'yellow';
function loadAccent() { const a = ls.get(ACCENT_K); if (a && ACCENTS.includes(a)) accent = a; applyAccent(); }
// Единый источник цветов акцента: JS задаёт переменные CSS, поэтому статус-бар, загрузка и интерфейс всегда одного цвета
const ACCENT_PALETTE = {
  yellow: { a: '#FFDD2D', d: '#F0C800', rgb: '255,221,45', on: '#1A1A1A', t: '#b38f00', td: '#b38f00' },
  red: { a: '#E31E24', d: '#C4171D', rgb: '227,30,36', on: '#FFFFFF', t: '#C4171D', td: '#FF6B70' },
  blue: { a: '#0A2896', d: '#071C6E', rgb: '10,40,150', on: '#FFFFFF', t: '#071C6E', td: '#7C9BFF' },
  green: { a: '#21A038', d: '#188028', rgb: '33,160,56', on: '#FFFFFF', t: '#188028', td: '#5FD07A' }
};
function applyAccent() {
  const P = ACCENT_PALETTE[accent] || ACCENT_PALETTE.yellow;
  const root = document.documentElement; const s = root.style;
  root.setAttribute('data-accent', accent);
  s.setProperty('--accent', P.a); s.setProperty('--accent-dark', P.d); s.setProperty('--accent-rgb', P.rgb);
  s.setProperty('--on-accent', P.on); s.setProperty('--accent-text', theme === 'dark' ? P.td : P.t);
  const mt = document.getElementById('metaTheme'); const sp = document.getElementById('splash');
  const splashDone = !sp || root.classList.contains('no-splash') || sp.classList.contains('tinted') || sp.classList.contains('hidden');
  if (mt && splashDone) mt.setAttribute('content', P.a);
  document.querySelectorAll('.accent-item').forEach(el => {
    el.classList.toggle('active', el.dataset.accent === accent);
    const sw = el.querySelector('.accent-swatch'); const q = ACCENT_PALETTE[el.dataset.accent]; if (sw && q) sw.style.background = q.a;
  });
}
function setAccent(a) { if (!ACCENTS.includes(a)) return; accent = a; applyAccent(); haptic(10); }
function loadTheme() { const t = ls.get(THEME_K); if (t) theme = t; applyTheme(); }
function applyTheme() { document.documentElement.setAttribute('data-theme', theme); if (typeof applyAccent === 'function') applyAccent(); if (!amountsVisible) { stopSpoilers(); startSpoilers(); } }
function toggleThemeFromSettings() { theme = theme === 'light' ? 'dark' : 'light'; applyTheme(); updateSettingsUI(); haptic(10); }
function loadAmounts() { const v = ls.get(AMT_K); if (v !== null) amountsVisible = v === 'true'; applyAmounts(); }
function applyAmounts() { document.body.classList.toggle('amounts-hidden', !amountsVisible); if (!amountsVisible) startSpoilers(); else stopSpoilers(); }
function toggleAmountsFromSettings() { amountsVisible = !amountsVisible; applyAmounts(); updateSettingsUI(); haptic(10); }
const fontScales = { s: 0.87, m: 1, l: 1.14 };
function loadFontSize() { const f = ls.get(FONT_K); if (f && fontScales[f]) fontSize = f; applyFont(); }
function applyFont() { document.documentElement.style.fontSize = (16 * fontScales[fontSize]) + 'px'; }
function setFontSize(s) { fontSize = s; applyFont(); if (!amountsVisible) { stopSpoilers(); startSpoilers(); } updateSettingsUI(); haptic(10); }
function loadHaptic() { const v = ls.get(HAPTIC_K); if (v !== null) hapticEnabled = v === 'true'; }
function toggleHapticFromSettings() {
  hapticEnabled = !hapticEnabled; ls.set(HAPTIC_K, hapticEnabled); _userTapped = true;
  if (hapticEnabled) {
    const ok = vibrateNow([80, 40, 80]);
    showToast(ok ? 'Проверьте вибрацию' : 'Вибрация включена');
  }
  updateSettingsUI();
}
function loadNotif() { const v = ls.get(NOTIF_K); if (v !== null) notifEnabled = v === 'true'; const d = parseInt(ls.get(NOTIF_DAYS_K)); if (d) notifDays = d; const o = ls.get(OVERDUE_K); if (o !== null) overdueEnabled = o === 'true'; }
function loadBiometric() { const v = ls.get(BIO_K); if (v !== null) biometricEnabled = v === 'true'; }
async function toggleBiometric() {
  if (!biometricEnabled) {
    if (!ls.get(PIN_K)) { showToast('Сначала установите ПИН-код'); return; }
    const available = await isBiometricAvailable();
    if (!available) { showToast('Биометрия недоступна на этом устройстве'); return; }
    const ok = await registerBiometric();
    if (ok && ls.set(BIO_K, 'true')) { biometricEnabled = true; showToast('✅ Биометрическая разблокировка включена'); }
    else { biometricEnabled = false; ls.rm(BIO_K); ls.rm('crt_bio_cred_id'); }
  } else { biometricEnabled = false; ls.rm(BIO_K); ls.rm('crt_bio_cred_id'); showToast('Биометрия отключена'); }
  updateSettingsUI(); haptic(15);
}
function updateSettingsUI() {
  document.querySelectorAll('.accent-item').forEach(el => el.classList.toggle('active', el.dataset.accent === accent));
  const tt = document.getElementById('themeSwitchTrack'); if (theme === 'dark') tt.classList.add('dark-on'); else tt.classList.remove('dark-on');
  const at = document.getElementById('amountsSwitchTrack'); if (!amountsVisible) at.classList.add('dark-on'); else at.classList.remove('dark-on');
  const ht = document.getElementById('hapticSwitchTrack'); if (hapticEnabled) ht.classList.add('dark-on'); else ht.classList.remove('dark-on');
  const nt = document.getElementById('notifSwitchTrack'); if (notifEnabled) nt.classList.add('dark-on'); else nt.classList.remove('dark-on');
  const ot = document.getElementById('overdueTrack'); if (overdueEnabled) ot.classList.add('dark-on'); else ot.classList.remove('dark-on');
  document.querySelectorAll('.seg-btn').forEach(b => b.classList.toggle('active', parseInt(b.dataset.days) === notifDays));
  const notifStatus = document.getElementById('notifStatus');
  if (notifStatus) {
    if (!('Notification' in window)) notifStatus.textContent = 'Не поддерживается в этом браузере';
    else if (Notification.permission === 'denied') notifStatus.textContent = 'Заблокировано в браузере';
    else if (notifEnabled) notifStatus.textContent = notifDays === 1 ? 'За 1 день до платежа' : `За ${notifDays} дн. до платежа`;
    else notifStatus.textContent = 'Выключено';
  }
  document.querySelectorAll('.font-step').forEach(el => el.classList.toggle('active', el.getAttribute('data-size') === fontSize));
  const hasPin = !!ls.get(PIN_K);
  document.getElementById('lockStatusTitle').textContent = hasPin ? 'ПИН-код установлен' : 'Защита не установлена';
  document.getElementById('lockStatusSub').textContent = hasPin ? 'Нажмите для изменения' : 'Нажмите для настройки';
  document.getElementById('removeLockBtn').style.display = hasPin ? '' : 'none';
  const bioBtn = document.getElementById('biometricBtn');
  if (bioBtn) { bioBtn.style.display = hasPin ? '' : 'none'; bioBtn.textContent = biometricEnabled ? '🔐 Биометрия ✓' : '🔐 Включить биометрию'; }
}

// ========== СВОРАЧИВАНИЕ ==========
let collapseEnabled = false, activeCollapsed = false, cardsCollapsed = false;
const COLLAPSE_ACTIVE_K = 'crt_collapse_active_v1', COLLAPSE_CARDS_K = 'crt_collapse_cards_v1';
function loadCollapse() { collapseEnabled = ls.get(COLLAPSE_K) === 'true'; activeCollapsed = ls.get(COLLAPSE_ACTIVE_K) === 'true'; cardsCollapsed = ls.get(COLLAPSE_CARDS_K) === 'true'; applyCollapseUI(); }
function toggleCollapseFromSettings() { collapseEnabled = !collapseEnabled; ls.set(COLLAPSE_K, collapseEnabled); if (!collapseEnabled) { activeCollapsed = false; cardsCollapsed = false; ls.set(COLLAPSE_ACTIVE_K, false); ls.set(COLLAPSE_CARDS_K, false); } applyCollapseUI(); updateSettingsUI(); haptic(10); }
function applyCollapseUI() {
  const activeHeader = document.getElementById('activeSectionHeader'); const activeArrow = document.getElementById('activeArrow'); const creditList = document.getElementById('creditList'); const activeSection = activeHeader && activeHeader.closest('.section');
  if (activeHeader && activeArrow && creditList) {
    if (collapseEnabled) { activeHeader.style.cursor = 'pointer'; activeArrow.style.display = ''; activeHeader.onclick = toggleActiveSection; creditList.style.display = activeCollapsed ? 'none' : ''; activeArrow.style.transform = activeCollapsed ? 'rotate(-90deg)' : ''; if (activeSection) activeSection.classList.toggle('list-hidden', activeCollapsed); }
    else { activeHeader.style.cursor = 'default'; activeArrow.style.display = 'none'; activeHeader.onclick = null; creditList.style.display = ''; if (activeSection) activeSection.classList.remove('list-hidden'); }
  }
  const cardsHeader = document.getElementById('cardsSectionHeader'); const cardsArrow = document.getElementById('cardsArrow'); const cardList = document.getElementById('cardList'); const cardsSection = cardsHeader && cardsHeader.closest('.section');
  if (cardsHeader && cardsArrow && cardList) {
    if (collapseEnabled) { cardsHeader.style.cursor = 'pointer'; cardsArrow.style.display = ''; cardsHeader.onclick = toggleCardsSection; cardList.style.display = cardsCollapsed ? 'none' : ''; cardsArrow.style.transform = cardsCollapsed ? 'rotate(-90deg)' : ''; if (cardsSection) cardsSection.classList.toggle('list-hidden', cardsCollapsed); }
    else { cardsHeader.style.cursor = 'default'; cardsArrow.style.display = 'none'; cardsHeader.onclick = null; cardList.style.display = ''; if (cardsSection) cardsSection.classList.remove('list-hidden'); }
  }
  const ct = document.getElementById('collapseSwitchTrack'); if (ct) ct.classList.toggle('dark-on', collapseEnabled);
}
function toggleActiveSection() { if (!collapseEnabled) return; activeCollapsed = !activeCollapsed; ls.set(COLLAPSE_ACTIVE_K, activeCollapsed); applyCollapseUI(); haptic(10); }
function toggleCardsSection() { if (!collapseEnabled) return; cardsCollapsed = !cardsCollapsed; ls.set(COLLAPSE_CARDS_K, cardsCollapsed); applyCollapseUI(); haptic(10); }
function updateEmailStatusUI() {
  if (!authUser) return;
  const indicator = document.getElementById('emailStatusIndicator'); const verifyBtn = document.getElementById('verifyEmailBtn');
  if (authUser.emailVerified) { indicator.innerHTML = '<span>✓</span> Почта подтверждена'; indicator.className = 'email-status verified'; if (verifyBtn) verifyBtn.style.display = 'none'; }
  else { indicator.innerHTML = '<span>⚠️</span> Почта не подтверждена'; indicator.className = 'email-status unverified'; if (verifyBtn) verifyBtn.style.display = 'flex'; }
}

// ========== АУТЕНТИФИКАЦИЯ ==========
async function resolveEmailFromNick(nick) {
  if (!db) {
    const error = new Error('База данных недоступна');
    error.code = 'unavailable';
    throw error;
  }
  const doc = await db.collection('usernames').doc(String(nick).trim().toLowerCase()).get();
  if (!doc.exists) return null;
  const data = doc.data() || {};
  return typeof data.email === 'string' && data.email.includes('@') ? data.email : null;
}
async function sendVerificationEmail() {
  if (!authUser) return;
  if (authUser.emailVerified) { showToast('Почта уже подтверждена'); updateEmailStatusUI(); return; }
  try { await authUser.sendEmailVerification({ url: window.location.origin + window.location.pathname, handleCodeInApp: false }); showToast('Письмо отправлено!'); }
  catch (e) { if (e.code === 'auth/too-many-requests') showToast('Слишком много запросов'); else showToast('Ошибка отправки'); }
}
function openPasswordReset() {
  if (!isLoginMode) return;
  const loginValue = document.getElementById('authEmailOrNick')?.value.trim() || '';
  const resetInput = document.getElementById('resetEmailOrNick');
  if (resetInput) resetInput.value = loginValue;
  const status = document.getElementById('resetPasswordStatus');
  if (status) { status.style.display = 'none'; status.className = 'auth-reset-status'; status.textContent = ''; }
  const btn = document.getElementById('resetPasswordBtn');
  if (btn) { btn.disabled = false; btn.textContent = 'Сбросить пароль'; }
  document.getElementById('authLoginPanel').style.display = 'none';
  document.getElementById('authResetPanel').style.display = 'flex';
  setTimeout(() => resetInput?.focus(), 80);
}
function closePasswordReset() {
  document.getElementById('authResetPanel').style.display = 'none';
  document.getElementById('authLoginPanel').style.display = 'flex';
  const input = document.getElementById('authEmailOrNick');
  if (input) input.focus();
}
function setPasswordResetStatus(message, type) {
  const status = document.getElementById('resetPasswordStatus');
  if (!status) return;
  status.textContent = message;
  status.className = 'auth-reset-status ' + (type || '');
  status.style.display = 'block';
}
async function doPasswordReset() {
  if (!auth || !db) { setPasswordResetStatus('Сервис авторизации ещё загружается. Обновите страницу и попробуйте снова.', 'error'); return; }
  const input = document.getElementById('resetEmailOrNick');
  const value = input ? input.value.trim() : '';
  if (!value) { setPasswordResetStatus('Введите никнейм или email.', 'error'); input?.focus(); return; }
  const btn = document.getElementById('resetPasswordBtn');
  if (btn) { btn.disabled = true; btn.textContent = 'Отправляем…'; }
  try {
    let email = value;
    if (!value.includes('@')) {
      if (!/^[a-zA-Z0-9_]{3,20}$/.test(value)) {
        setPasswordResetStatus('Никнейм должен содержать от 3 до 20 символов: латинские буквы, цифры или _.', 'error');
        return;
      }
      email = await resolveEmailFromNick(value.toLowerCase());
      if (!email) {
        setPasswordResetStatus('Не удалось найти аккаунт по этому никнейму. Проверьте написание или укажите email.', 'error');
        return;
      }
    } else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)) {
      setPasswordResetStatus('Проверьте правильность email.', 'error');
      return;
    }
    // Firebase Auth запрос нельзя отменить тайм-аутом Promise.race:
    // письмо могло бы уйти после сообщения об ошибке и повторного нажатия.
    await auth.sendPasswordResetEmail(email, {
      url: window.location.origin + window.location.pathname,
      handleCodeInApp: false
    });
    setPasswordResetStatus('Если аккаунт существует, письмо со ссылкой для сброса пароля отправлено на привязанную электронную почту. Проверьте также папку «Спам».', 'success');
    if (btn) btn.textContent = 'Отправить письмо ещё раз';
  } catch (e) {
    console.error('Password reset error:', e);
    if (e.code === 'auth/network-request-failed' || e.code === 'unavailable' || e.code === 'deadline-exceeded') setPasswordResetStatus('Не удалось связаться с сервером. Проверьте интернет и попробуйте ещё раз.', 'error');
    else if (e.code === 'auth/too-many-requests') setPasswordResetStatus('Слишком много запросов. Подождите немного и попробуйте позже.', 'error');
    else if (e.code === 'auth/invalid-email') setPasswordResetStatus('Проверьте правильность email.', 'error');
    else if (e.code === 'auth/user-not-found') setPasswordResetStatus('Если аккаунт существует, письмо будет отправлено на привязанную почту.', 'success');
    else setPasswordResetStatus('Не удалось отправить письмо. Попробуйте позже.', 'error');
  } finally {
    if (btn) btn.disabled = false;
  }
}

async function doAuth() {
  if (!db || !auth) { showToast('Ошибка соединения'); return; }
  const pass = document.getElementById('authPassword').value;
  const login = document.getElementById('authName').value.trim();
  const confirmPass = document.getElementById('authConfirmPassword') ? document.getElementById('authConfirmPassword').value.trim() : '';
  if (isLoginMode) {
    const loginOrEmail = document.getElementById('authEmailOrNick').value.trim();
    if (!loginOrEmail || !pass) { showToast('Заполните все поля'); return; }
    const btn = document.getElementById('authBtn'); btn.disabled = true; btn.textContent = 'Подождите...';
    try {
      let email = loginOrEmail;
      if (!loginOrEmail.includes('@')) { const resolved = await resolveEmailFromNick(loginOrEmail); if (!resolved) { showToast('Не найден'); btn.disabled = false; btn.textContent = 'Войти'; return; } email = resolved; }
      if (!sessionStorage.getItem('session_started')) { ls.rm(PIN_K); ls.rm(PIN_LEN_K); ls.rm(PIN_FAIL_K); ls.rm(BIO_K); ls.rm('crt_bio_cred_id'); biometricEnabled = false; }
      const userCred = await auth.signInWithEmailAndPassword(email, pass);
      const user = userCred.user;
      db.collection('users').doc(user.uid).set({ email: user.email, displayName: user.displayName, emailVerified: user.emailVerified }, { merge: true }).catch(() => { });
      if (user.displayName) db.collection('usernames').doc(user.displayName.toLowerCase()).set({ uid: user.uid, email: user.email }, { merge: true }).catch(() => { });
    } catch (e) {
      let msg = 'Ошибка';
      if (e.code === 'timeout') msg = 'Сервер не отвечает. Проверьте интернет';
      else if (e.code === 'auth/user-not-found' || e.code === 'auth/wrong-password' || e.code === 'auth/invalid-credential') msg = 'Неверный email/логин или пароль';
      else if (e.code === 'auth/invalid-email') msg = 'Некорректный email';
      else if (e.code === 'auth/network-request-failed' || e.code === 'unavailable' || e.code === 'deadline-exceeded') msg = 'Нет сети или сервер временно недоступен';
      else msg = e.message || 'Не удалось выполнить вход';
      showToast(msg); btn.disabled = false; btn.textContent = 'Войти';
    }
    return;
  }
  const email = document.getElementById('authEmailOrNick').value.trim();
  if (!email) { showToast('Введите email'); return; }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) { showToast('Некорректный email'); return; }
  if (!login) { showToast('Введите логин'); return; }
  if (!pass || !confirmPass) { showToast('Введите пароль'); return; }
  if (pass !== confirmPass) { showToast('Пароли не совпадают'); return; }
  if (pass.length < 6) { showToast('Мин. 6 символов'); return; }
  if (!login.match(/^[a-zA-Z0-9_]{3,20}$/)) { showToast('Логин: 3-20 символов'); return; }
  const btn = document.getElementById('authBtn'); btn.disabled = true; btn.textContent = 'Создание...';
  let createdUser = null;
  let usernameRef = null;
  let usernameCreated = false;
  try {
    const userCred = await auth.createUserWithEmailAndPassword(email, pass);
    createdUser = userCred.user;
    const loginLower = login.toLowerCase(); usernameRef = db.collection('usernames').doc(loginLower);
    await db.runTransaction(async (transaction) => {
      const doc = await transaction.get(usernameRef);
      if (doc.exists) throw new Error('Логин уже занят');
      transaction.set(usernameRef, { uid: createdUser.uid, email: email });
    });
    usernameCreated = true;
    await createdUser.updateProfile({ displayName: login });
    await db.collection('users').doc(createdUser.uid).set({ email, displayName: login, emailVerified: false });
    // Отправка письма не должна отменять успешно созданный аккаунт.
    try { await createdUser.sendEmailVerification({ url: window.location.origin + window.location.pathname, handleCodeInApp: false }); }
    catch (mailError) { console.warn('Email verification could not be sent:', mailError); showToast('Аккаунт создан. Письмо подтверждения пока не отправлено'); }
    showToast('✅ Аккаунт создан!');
    await auth.signOut();
    isLoginMode = true;
    document.getElementById('authTitle').textContent = 'Войти в аккаунт'; document.getElementById('authBtn').textContent = 'Войти'; document.getElementById('authBtn').disabled = false;
    document.getElementById('authNameField').style.display = 'none'; document.getElementById('authConfirmField').style.display = 'none'; document.getElementById('authEmailOrNick').style.display = 'block';
    const forgotAfterSignup = document.getElementById('forgotPasswordLink'); if (forgotAfterSignup) forgotAfterSignup.style.display = 'block';
    document.getElementById('authResetPanel').style.display = 'none'; document.getElementById('authLoginPanel').style.display = 'flex';
    document.querySelector('.auth-switch-link').innerHTML = 'Нет аккаунта? <span>Зарегистрироваться</span>';
    document.getElementById('emailFieldLabel').textContent = 'Email или Логин'; document.getElementById('authEmailOrNick').placeholder = 'email@example.com или ваш логин'; document.getElementById('authEmailOrNick').value = email;
  } catch (e) {
    // Если регистрация успела создать Auth-пользователя, но не смогла
    // завершить профиль, удаляем только созданные этой попыткой данные.
    if (createdUser) {
      try {
        if (usernameCreated && usernameRef) {
          await db.runTransaction(async transaction => {
            const snap = await transaction.get(usernameRef);
            if (snap.exists && snap.data().uid === createdUser.uid) transaction.delete(usernameRef);
          });
        }
        await db.collection('users').doc(createdUser.uid).delete().catch(() => {});
        await createdUser.delete();
      } catch (cleanupError) {
        console.error('Registration rollback incomplete:', cleanupError);
        showToast('Регистрация прервалась. Аккаунт мог быть создан частично — не повторяйте регистрацию с тем же email, пока не проверим состояние');
        btn.disabled = false; btn.textContent = 'Зарегистрироваться';
        return;
      }
    }
    let msg = 'Ошибка';
    if (e.message === 'Логин уже занят') msg = 'Логин уже занят';
    else if (e.code === 'auth/email-already-in-use') msg = 'Email уже используется';
    else if (e.code === 'auth/invalid-email') msg = 'Некорректный email';
    else if (e.code === 'auth/weak-password') msg = 'Слабый пароль';
    else msg = e.message;
    showToast(msg); btn.disabled = false; btn.textContent = 'Зарегистрироваться';
  }
}
async function doLogout() {
  if (creditsUnsubscribe) { creditsUnsubscribe(); creditsUnsubscribe = null; }
  await auth.signOut(); closeSettings();
  sessionStorage.removeItem('pin_ok'); sessionStorage.removeItem('session_started'); sessionStorage.removeItem('all_paid_shown');
  // PIN и биометрия остаются для этого UID; при входе другого UID они будут сброшены.
  monthResetDone = false; credits = []; cards = []; allPaidShown = false; _loadedUid = null;
  ['authEmailOrNick','authPassword','authConfirmPassword','authName','editOldPass','editNewPass','editConfirmPass','deleteAccPass'].forEach(id => { const el = document.getElementById(id); if (el) el.value = ''; });
  render(); renderCards(); updateAppBadge();
  document.getElementById('authEmailOrNick').value = ''; document.getElementById('authPassword').value = ''; document.getElementById('authConfirmPassword').value = ''; document.getElementById('authName').value = '';
  isLoginMode = true;
  document.getElementById('authTitle').textContent = 'Войти в аккаунт'; document.getElementById('authBtn').textContent = 'Войти'; document.getElementById('authBtn').disabled = false;
  document.getElementById('authNameField').style.display = 'none'; document.getElementById('authConfirmField').style.display = 'none'; document.getElementById('authEmailOrNick').style.display = 'block';
  const forgotAfterLogout = document.getElementById('forgotPasswordLink'); if (forgotAfterLogout) forgotAfterLogout.style.display = 'block';
  document.getElementById('authResetPanel').style.display = 'none'; document.getElementById('authLoginPanel').style.display = 'flex';
  document.querySelector('.auth-switch-link').innerHTML = 'Нет аккаунта? <span>Зарегистрироваться</span>';
  document.getElementById('emailFieldLabel').textContent = 'Email или Логин'; document.getElementById('authEmailOrNick').placeholder = 'email@example.com или ваш логин';
  document.getElementById('app').classList.remove('visible'); document.getElementById('authScreen').style.display = 'flex';
}
function toggleAuthMode() {
  isLoginMode = !isLoginMode;
  document.getElementById('authTitle').textContent = isLoginMode ? 'Войти в аккаунт' : 'Создать аккаунт';
  document.getElementById('authBtn').textContent = isLoginMode ? 'Войти' : 'Зарегистрироваться';
  document.getElementById('authBtn').disabled = false;
  document.getElementById('authNameField').style.display = isLoginMode ? 'none' : 'flex';
  document.getElementById('authConfirmField').style.display = isLoginMode ? 'none' : 'flex';
  const forgotLink = document.getElementById('forgotPasswordLink'); if (forgotLink) forgotLink.style.display = isLoginMode ? 'block' : 'none';
  document.getElementById('authEmailOrNick').style.display = 'block';
  const emailInput = document.getElementById('authEmailOrNick'); const emailLabel = document.getElementById('emailFieldLabel');
  if (isLoginMode) { emailInput.type = 'text'; emailInput.placeholder = 'email@example.com или ваш логин'; emailLabel.textContent = 'Email или Логин'; }
  else { emailInput.type = 'email'; emailInput.placeholder = 'email@example.com'; emailLabel.textContent = 'Email'; }
  document.querySelector('.auth-switch-link').innerHTML = isLoginMode ? 'Нет аккаунта? <span>Зарегистрироваться</span>' : 'Уже есть аккаунт? <span>Войти</span>';
  document.getElementById('authPassword').value = ''; document.getElementById('authConfirmPassword').value = ''; document.getElementById('authName').value = '';
  if (!isLoginMode) emailInput.value = '';
}

// ========== АККАУНТ ==========
function openEditAccount() { closeSettings(); setTimeout(() => { if (authUser) { document.getElementById('editNickname').value = authUser.displayName || ''; document.getElementById('editOldPass').value = ''; document.getElementById('editNewPass').value = ''; document.getElementById('editConfirmPass').value = ''; } document.getElementById('editAccountOverlay').classList.add('active'); }, 200); }
function closeEditAccount() { document.getElementById('editAccountOverlay').classList.remove('active'); }
async function saveAccountChanges() {
  if (!db) { showToast('Нет связи'); return; }
  const newNick = document.getElementById('editNickname').value.trim();
  const oldPass = document.getElementById('editOldPass').value;
  const newPass = document.getElementById('editNewPass').value;
  const confirmPass = document.getElementById('editConfirmPass').value;
  if (!authUser) return;

  if (newNick && newNick !== authUser.displayName && !/^[a-zA-Z0-9_]{3,20}$/.test(newNick)) {
    showToast('Логин: 3-20 символов'); return;
  }
  if (newPass) {
    if (newPass.length < 6) { showToast('Мин. 6 символов'); return; }
    if (newPass !== confirmPass) { showToast('Пароли не совпадают'); return; }
    if (!oldPass) { showToast('Введите текущий пароль'); return; }
    try {
      const credential = firebase.auth.EmailAuthProvider.credential(authUser.email, oldPass);
      await authUser.reauthenticateWithCredential(credential);
    } catch (e) { showToast('Неверный пароль'); return; }
  }

  const oldNick = authUser.displayName || '';
  const uid = authUser.uid;
  let nicknameChanged = false;
  try {
    if (newNick && newNick !== oldNick) {
      const newNickLower = newNick.toLowerCase();
      const newRef = db.collection('usernames').doc(newNickLower);
      const oldRef = oldNick ? db.collection('usernames').doc(oldNick.toLowerCase()) : null;
      // Проверка занятости и перенос имени выполняются атомарно.
      await db.runTransaction(async transaction => {
        const newSnap = await transaction.get(newRef);
        if (newSnap.exists && newSnap.data().uid !== uid) throw new Error('USERNAME_TAKEN');
        let oldSnap = null;
        if (oldRef && oldNick.toLowerCase() !== newNickLower) oldSnap = await transaction.get(oldRef);
        transaction.set(newRef, { uid, email: authUser.email });
        if (oldSnap && oldSnap.exists && oldSnap.data().uid === uid) transaction.delete(oldRef);
      });
      try {
        await authUser.updateProfile({ displayName: newNick });
        await db.collection('users').doc(uid).set({ displayName: newNick }, { merge: true });
        nicknameChanged = true;
      } catch (profileError) {
        // Откатываем индекс и displayName, если обновление профиля не завершилось.
        try { if (authUser.displayName !== oldNick) await authUser.updateProfile({ displayName: oldNick }); } catch (restoreError) { console.error('Nickname restore failed:', restoreError); }
        await db.runTransaction(async transaction => {
          const newSnap = await transaction.get(newRef);
          if (newSnap.exists && newSnap.data().uid === uid) transaction.delete(newRef);
          if (oldRef) transaction.set(oldRef, { uid, email: authUser.email });
        });
        throw profileError;
      }
    }
    if (newPass) await authUser.updatePassword(newPass);
    showToast('Профиль обновлён');
    closeEditAccount();
    const display = authUser.displayName || authUser.email.split('@')[0];
    document.getElementById('settingsDisplayName').textContent = display;
    updateEmailStatusUI();
  } catch (e) {
    console.error('saveAccountChanges:', e);
    if (e.message === 'USERNAME_TAKEN') showToast('Логин занят');
    else showToast('Не удалось сохранить профиль. ' + (e.message || 'Попробуйте ещё раз'));
  }
}
function openDeleteAccount() { closeSettings(); setTimeout(() => { document.getElementById('deleteAccPass').value = ''; document.getElementById('deleteAccountOverlay').classList.add('active'); }, 200); }
function closeDeleteAccount() { document.getElementById('deleteAccountOverlay').classList.remove('active'); }
async function doDeleteAccount() {
  if (!db) { showToast('Нет связи'); return; }
  const pass = document.getElementById('deleteAccPass').value;
  if (!pass) { showToast('Введите пароль'); return; }
  if (!authUser) return;
  try {
    const credential = firebase.auth.EmailAuthProvider.credential(authUser.email, pass);
    await authUser.reauthenticateWithCredential(credential);
    const uid = authUser.uid; const displayName = authUser.displayName;
    if (creditsUnsubscribe) { creditsUnsubscribe(); creditsUnsubscribe = null; } _loadedUid = null;
    // Firestore ограничивает batch 500 операциями. Удаляем документы
    // небольшими порциями; повторный запуск безопасен, если предыдущая
    // попытка завершилась после удаления только части документов.
    const DELETE_CHUNK_SIZE = 400;
    // Удаляем только документы, принадлежащие подтверждённому UID.
    // paymentHistory пока не используется интерфейсом, но чистим её на случай
    // появления записей в облаке от более ранней/будущей версии.
    for (const collectionName of ['credits', 'paymentHistory']) {
      const ownedSnap = await db.collection(collectionName).where('userId', '==', uid).get();
      const docs = ownedSnap.docs;
      for (let offset = 0; offset < docs.length; offset += DELETE_CHUNK_SIZE) {
        const batch = db.batch();
        docs.slice(offset, offset + DELETE_CHUNK_SIZE).forEach(doc => batch.delete(doc.ref));
        await batch.commit();
      }
    }
    const cleanupBatch = db.batch();
    if (displayName) {
      const usernameRef = db.collection('usernames').doc(displayName.toLowerCase());
      const usernameSnap = await usernameRef.get();
      if (usernameSnap.exists && usernameSnap.data().uid === uid) cleanupBatch.delete(usernameRef);
    }
    cleanupBatch.delete(db.collection('users').doc(uid));
    await cleanupBatch.commit();
    await authUser.delete();
    if (creditsUnsubscribe) { creditsUnsubscribe(); creditsUnsubscribe = null; }
    sessionStorage.removeItem('pin_ok'); sessionStorage.removeItem('session_started'); sessionStorage.removeItem('all_paid_shown');
    ls.rm(PIN_K); ls.rm(PIN_LEN_K); ls.rm(PIN_FAIL_K); ls.rm(PIN_UID_K); ls.rm(BIO_K); ls.rm('crt_bio_cred_id'); biometricEnabled = false;
    monthResetDone = false; credits = []; cards = []; window.authUser = null; allPaidShown = false;
    closeDeleteAccount(); document.getElementById('app').classList.remove('visible'); document.getElementById('authScreen').style.display = 'flex';
    showToast('Аккаунт удалён');
  } catch (e) { if (e.code === 'auth/wrong-password' || e.code === 'auth/invalid-credential') showToast('Неверный пароль'); else showToast('Ошибка: ' + e.message); }
}

// ========== ПИН + БИОМЕТРИЯ ==========
function bytesToBase64(bytes) { let binary = ''; for (let i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i]); return btoa(binary); }
function base64ToBytes(value) { const binary = atob(value); const out = new Uint8Array(binary.length); for (let i = 0; i < binary.length; i++) out[i] = binary.charCodeAt(i); return out; }
function bytesToHex(bytes) { return Array.from(bytes, b => b.toString(16).padStart(2, '0')).join(''); }
function constantTimeTextEqual(a, b) { if (typeof a !== 'string' || typeof b !== 'string' || a.length !== b.length) return false; let diff = 0; for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i); return diff === 0; }
async function legacyHashPin(pin) {
  const data = new TextEncoder().encode(pin + 'mycredits_salt_2025');
  return bytesToHex(new Uint8Array(await crypto.subtle.digest('SHA-256', data)));
}
async function hashPin(pin) {
  if (!window.crypto || !crypto.subtle) throw new Error('Защищённое хранилище PIN недоступно в этом браузере');
  const salt = new Uint8Array(16); crypto.getRandomValues(salt);
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(pin), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', salt, iterations: PIN_HASH_ITERATIONS, hash: 'SHA-256' }, key, PIN_HASH_BITS);
  return [PIN_HASH_PREFIX, PIN_HASH_ITERATIONS, bytesToBase64(salt), bytesToBase64(new Uint8Array(bits))].join('$');
}
async function verifyPinAndMigrate(pin) {
  const stored = ls.get(PIN_K);
  if (!stored) return { ok: false, migrated: false };
  if (stored.startsWith(PIN_HASH_PREFIX + '$')) {
    try {
      const parts = stored.split('$');
      if (parts.length !== 4 || parts[0] !== PIN_HASH_PREFIX) return { ok: false, migrated: false };
      const iterations = Number(parts[1]);
      // Не принимаем повреждённые/чрезмерные параметры из локального хранилища.
      if (!Number.isInteger(iterations) || iterations < 100000 || iterations > 1000000) return { ok: false, migrated: false };
      const salt = base64ToBytes(parts[2]), expected = base64ToBytes(parts[3]);
      if (salt.length !== 16 || expected.length !== 32) return { ok: false, migrated: false };
      const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(pin), 'PBKDF2', false, ['deriveBits']);
      const bits = new Uint8Array(await crypto.subtle.deriveBits({ name: 'PBKDF2', salt, iterations, hash: 'SHA-256' }, key, 256));
      let diff = 0; for (let i = 0; i < expected.length; i++) diff |= expected[i] ^ bits[i];
      return { ok: diff === 0, migrated: false };
    } catch (e) { console.warn('PIN verification error:', e); return { ok: false, migrated: false }; }
  }
  // Старый формат 1.4.6: SHA-256(pin + фиксированная соль). Мигрируем
  // только после совпадения старого PIN, без запроса нового кода.
  if (/^[a-f0-9]{64}$/i.test(stored)) {
    const oldHash = await legacyHashPin(pin);
    if (!constantTimeTextEqual(oldHash, stored.toLowerCase())) return { ok: false, migrated: false };
    try { const upgraded = await hashPin(pin); const saved = ls.set(PIN_K, upgraded); return { ok: true, migrated: saved }; }
    catch (e) { console.warn('PIN migration deferred:', e); return { ok: true, migrated: false }; }
  }
  return { ok: false, migrated: false };
}
function readPinThrottle() {
  try { const v = JSON.parse(ls.get(PIN_FAIL_K) || '{}'); return { attempts: Math.max(0, Number(v.attempts) || 0), lockedUntil: Math.max(0, Number(v.lockedUntil) || 0) }; }
  catch (e) { return { attempts: 0, lockedUntil: 0 }; }
}
function pinWaitMs() { const t = readPinThrottle(); return Math.max(0, t.lockedUntil - Date.now()); }
function pinWaitText(ms) { return 'Подождите ' + Math.max(1, Math.ceil(ms / 1000)) + ' сек.'; }
function registerPinFailure() {
  const t = readPinThrottle(); t.attempts++;
  if (t.attempts >= 5) { const seconds = Math.min(300, 30 * Math.pow(2, Math.min(t.attempts - 5, 4))); t.lockedUntil = Date.now() + seconds * 1000; }
  ls.set(PIN_FAIL_K, JSON.stringify(t)); return Math.max(0, t.lockedUntil - Date.now());
}
function resetPinFailures() { ls.rm(PIN_FAIL_K); }
function buildPinDots(cId, count, pfx) { const el = document.getElementById(cId); el.innerHTML = ''; for (let i = 0; i < count; i++) { const d = document.createElement('div'); d.className = 'pin-dot'; d.id = pfx + i; el.appendChild(d); } }
function fillPinDots(cId, pfx, filled, count) { for (let i = 0; i < count; i++) { const d = document.getElementById(pfx + i); if (d) { d.classList.toggle('filled', i < filled); d.classList.remove('error'); } } }
function shakePinDots(cId, pfx, count) { for (let i = 0; i < count; i++) { const d = document.getElementById(pfx + i); if (d) d.classList.add('error'); } const el = document.getElementById(cId); el.classList.add('shake'); setTimeout(() => el.classList.remove('shake'), 400); }
function unlockSuccess() {
  resetPinFailures();
  sessionStorage.setItem('pin_ok', '1'); sessionStorage.setItem('session_started', '1');
  document.getElementById('pinLockOverlay').classList.remove('active');
  document.getElementById('app').classList.add('visible');
  haptic([40, 60, 40]);
  loadCredits(); runPendingAction();
}
function selectPinLen(n) { pinSetLen = n; document.querySelectorAll('.pin-len-btn').forEach(b => b.classList.toggle('active', parseInt(b.textContent) === n)); pinSetBuf = ''; buildPinDots('pinSetDots', n, 'sd'); fillPinDots('pinSetDots', 'sd', 0, n); }
async function pinSetKey(v) {
  if (pinSetBusy || pinSetBuf.length >= pinSetLen) return;
  if (pinSetStep === 2 && pinWaitMs() > 0) { document.getElementById('pinSetSub').textContent = pinWaitText(pinWaitMs()); return; }
  pinSetBuf += v; haptic(8); fillPinDots('pinSetDots', 'sd', pinSetBuf.length, pinSetLen);
  if (pinSetBuf.length === pinSetLen) {
    pinSetBusy = true;
    setTimeout(async () => {
      try {
        const entered = pinSetBuf;
        if (pinSetStep === 2) {
          const result = await verifyPinAndMigrate(entered);
          if (result.ok) {
            resetPinFailures();
            if (pinSetVerifyMode === 'remove') { document.getElementById('pinSetOverlay').classList.remove('active'); _removeLock(); }
            else { pinSetBuf = ''; pinSetStep = 0; pinSetVerifyMode = null; document.getElementById('pinSetTitle').textContent = 'Создайте новый ПИН-код'; document.getElementById('pinSetSub').textContent = 'Выберите длину и введите цифры'; document.getElementById('pinLenRow').style.display = ''; pinSetLen = 4; selectPinLen(4); }
          } else {
            const wait = registerPinFailure(); document.getElementById('pinSetSub').textContent = wait > 0 ? pinWaitText(wait) : 'Неверный ПИН-код';
            shakePinDots('pinSetDots', 'sd', pinSetLen); haptic([60, 40, 60, 40, 60]); pinSetBuf = ''; setTimeout(() => fillPinDots('pinSetDots', 'sd', 0, pinSetLen), 400);
          }
        } else if (pinSetStep === 0) {
          pinSetFirst = entered; pinSetBuf = ''; pinSetStep = 1; document.getElementById('pinLenRow').style.display = 'none'; document.getElementById('pinSetTitle').textContent = 'Повторите ПИН-код'; document.getElementById('pinSetSub').textContent = `Введите ${pinSetLen} цифр ещё раз`; fillPinDots('pinSetDots', 'sd', 0, pinSetLen);
        } else {
          if (entered === pinSetFirst) {
            const encoded = await hashPin(entered);
            if (!ls.set(PIN_K, encoded)) { document.getElementById('pinSetSub').textContent = 'Не удалось сохранить PIN. Проверьте память браузера'; pinSetBuf = ''; pinSetStep = 0; pinSetFirst = ''; return; }
            ls.set(PIN_LEN_K, String(pinSetLen)); resetPinFailures();
            document.getElementById('pinSetOverlay').classList.remove('active'); updateSettingsUI(); showToast('ПИН-код установлен'); haptic([40, 60, 40]); lockPanelOpen = false; document.getElementById('lockButtons').style.display = 'none'; document.getElementById('lockStatusRow').classList.remove('open');
          } else {
            document.getElementById('pinSetSub').textContent = 'Коды не совпадают'; shakePinDots('pinSetDots', 'sd', pinSetLen); haptic([60, 40, 60, 40, 60]); pinSetBuf = ''; pinSetStep = 0; pinSetFirst = ''; document.getElementById('pinLenRow').style.display = ''; buildPinDots('pinSetDots', pinSetLen, 'sd'); setTimeout(() => fillPinDots('pinSetDots', 'sd', 0, pinSetLen), 400);
          }
        }
      } catch (e) { console.error('PIN setup error:', e); showToast('Не удалось обработать ПИН-код'); pinSetBuf = ''; }
      finally { pinSetBusy = false; }
    }, 100);
  }
}
function pinSetDel() { if (pinSetBusy) return; pinSetBuf = pinSetBuf.slice(0, -1); fillPinDots('pinSetDots', 'sd', pinSetBuf.length, pinSetLen); }
function openNewPin() { pinSetBuf = ''; pinSetStep = 0; pinSetFirst = ''; pinSetLen = 4; pinSetVerifyMode = null; document.getElementById('pinSetTitle').textContent = 'Создайте ПИН-код'; document.getElementById('pinSetSub').textContent = 'Выберите длину и введите цифры'; document.getElementById('pinLenRow').style.display = ''; buildPinDots('pinSetDots', pinSetLen, 'sd'); document.getElementById('pinSetOverlay').classList.add('active'); }
function openPinVerify(title, sub) { pinSetBuf = ''; pinSetStep = 2; const len = parseInt(ls.get(PIN_LEN_K)) || 4; pinSetLen = len; document.getElementById('pinSetTitle').textContent = title; document.getElementById('pinSetSub').textContent = pinWaitMs() > 0 ? pinWaitText(pinWaitMs()) : sub; document.getElementById('pinLenRow').style.display = 'none'; buildPinDots('pinSetDots', len, 'sd'); document.getElementById('pinSetOverlay').classList.add('active'); }
function cancelPinSet() { document.getElementById('pinSetOverlay').classList.remove('active'); pinSetBuf = ''; pinSetStep = 0; pinSetVerifyMode = null; pinSetBusy = false; }
function openPinLock() {
  pinLockLen = parseInt(ls.get(PIN_LEN_K)) || 4; pinLockBuf = '';
  document.getElementById('pinLockSub').textContent = pinWaitMs() > 0 ? pinWaitText(pinWaitMs()) : 'Для входа в приложение';
  buildPinDots('pinLockDots', pinLockLen, 'ld'); fillPinDots('pinLockDots', 'ld', 0, pinLockLen);
  document.getElementById('pinLockOverlay').classList.add('active');
  checkShowBiometricLogin();
  _bioAutoTried = false;
  setTimeout(() => { if (!_bioAutoTried && document.getElementById('pinLockOverlay').classList.contains('active')) { _bioAutoTried = true; tryBiometricUnlock(); } }, 400);
}
async function tryBiometricUnlock() { if (!(biometricEnabled && ls.get('crt_bio_cred_id'))) return; if (!(await isBiometricAvailable())) return; const ok = await verifyBiometric(); if (ok) unlockSuccess(); }
async function pinLockKey(v) {
  if (pinLockBusy || pinLockBuf.length >= pinLockLen) return;
  const remaining = pinWaitMs();
  if (remaining > 0) { document.getElementById('pinLockSub').textContent = pinWaitText(remaining); return; }
  pinLockBuf += v; haptic(8); fillPinDots('pinLockDots', 'ld', pinLockBuf.length, pinLockLen);
  if (pinLockBuf.length === pinLockLen) {
    pinLockBusy = true;
    setTimeout(async () => {
      const entered = pinLockBuf; pinLockBuf = '';
      try {
        const result = await verifyPinAndMigrate(entered);
        if (result.ok) unlockSuccess();
        else {
          const wait = registerPinFailure();
          document.getElementById('pinLockSub').textContent = wait > 0 ? pinWaitText(wait) : 'Неверный ПИН-код';
          shakePinDots('pinLockDots', 'ld', pinLockLen); haptic([60, 40, 60, 40, 60]);
          setTimeout(() => { if (document.getElementById('pinLockOverlay').classList.contains('active')) { const ms = pinWaitMs(); document.getElementById('pinLockSub').textContent = ms > 0 ? pinWaitText(ms) : 'Для входа в приложение'; fillPinDots('pinLockDots', 'ld', 0, pinLockLen); } }, 500);
        }
      } catch (e) { console.error('PIN unlock error:', e); document.getElementById('pinLockSub').textContent = 'Ошибка проверки. Попробуйте ещё раз'; fillPinDots('pinLockDots', 'ld', 0, pinLockLen); }
      finally { pinLockBusy = false; }
    }, 100);
  }
}
function pinLockDel() { if (pinLockBusy || pinWaitMs() > 0) return; pinLockBuf = pinLockBuf.slice(0, -1); fillPinDots('pinLockDots', 'ld', pinLockBuf.length, pinLockLen); }
function startSetPin() { const s = ls.get(PIN_K); if (s) { pinSetVerifyMode = 'change'; openPinVerify('Введите текущий ПИН', 'Для смены защиты'); } else openNewPin(); }
function doRemoveLock() { const s = ls.get(PIN_K); if (s) { pinSetVerifyMode = 'remove'; openPinVerify('Подтвердите удаление', 'Введите текущий ПИН-код'); } else _removeLock(); }
function _removeLock() { ls.rm(PIN_K); ls.rm(PIN_LEN_K); ls.rm(PIN_FAIL_K); ls.rm(BIO_K); ls.rm('crt_bio_cred_id'); biometricEnabled = false; lockPanelOpen = false; document.getElementById('lockButtons').style.display = 'none'; document.getElementById('lockStatusRow').classList.remove('open'); updateSettingsUI(); showToast('Защита снята'); }
function toggleLockPanel() { lockPanelOpen = !lockPanelOpen; document.getElementById('lockButtons').style.display = lockPanelOpen ? '' : 'none'; document.getElementById('lockStatusRow').classList.toggle('open', lockPanelOpen); haptic(10); }

// ========== БИОМЕТРИЯ ==========
async function isBiometricAvailable() {
  if (!window.isSecureContext || !window.PublicKeyCredential || !navigator.credentials) return false;
  try { return await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable(); }
  catch (e) { return false; }
}
// Это локальная разблокировка на данном устройстве, а не замена Firebase-входу.
// Серверной проверки WebAuthn assertion в текущей архитектуре нет.
async function registerBiometric() {
  if (!authUser || !ls.get(PIN_K)) { showToast('Сначала установите ПИН-код'); return false; }
  try {
    const challenge = new Uint8Array(32); crypto.getRandomValues(challenge);
    const userId = new Uint8Array(16); crypto.getRandomValues(userId);
    const credential = await navigator.credentials.create({ publicKey: {
      challenge, rp: { name: 'Мои Кредиты' },
      user: { id: userId, name: authUser.email || authUser.uid, displayName: authUser.displayName || authUser.email || 'Пользователь' },
      pubKeyCredParams: [{ alg: -7, type: 'public-key' }, { alg: -257, type: 'public-key' }],
      authenticatorSelection: { authenticatorAttachment: 'platform', residentKey: 'discouraged', userVerification: 'required' },
      attestation: 'none', timeout: 60000
    } });
    if (!credential) return false;
    const saved = ls.set('crt_bio_cred_id', bytesToBase64(new Uint8Array(credential.rawId)));
    if (!saved) { showToast('Не удалось сохранить настройку биометрии'); return false; }
    return true;
  } catch (e) { console.warn('Biometric registration:', e); showToast('Не удалось зарегистрировать биометрию'); return false; }
}
async function verifyBiometric() {
  const credId = ls.get('crt_bio_cred_id'); if (!credId || !biometricEnabled) return false;
  try {
    const rawId = base64ToBytes(credId); const challenge = new Uint8Array(32); crypto.getRandomValues(challenge);
    const assertion = await navigator.credentials.get({ publicKey: {
      challenge, allowCredentials: [{ id: rawId, type: 'public-key' }],
      userVerification: 'required', timeout: 60000
    } });
    return !!(assertion && assertion.response && assertion.rawId);
  } catch (e) { return false; }
}
async function doBiometricLogin() {
  const btn = document.getElementById('biometricLoginBtn'); btn.disabled = true;
  const ok = await verifyBiometric(); btn.disabled = false;
  if (ok) { unlockSuccess(); showToast('✅ Вход выполнен'); } else { showToast('Биометрия не распознана'); haptic([60, 40, 60, 40, 60]); }
}
async function checkShowBiometricLogin() { const btn = document.getElementById('biometricLoginBtn'); if (!btn) return; if (biometricEnabled && ls.get('crt_bio_cred_id') && (await isBiometricAvailable())) btn.style.display = ''; else btn.style.display = 'none'; }

// ========== СПОЙЛЕРЫ ==========
let spoilerRAF = null; const spoilerMap = new Map();
function makeDotColor() { const dark = theme === 'dark'; const v = dark ? (160 + Math.random() * 90) | 0 : (50 + Math.random() * 80) | 0; return `rgba(${v},${v},${v},${(0.08 + Math.random() * 0.22).toFixed(2)})`; }
function initSpoilerCanvas(el) { if (el.querySelector('.spoiler-canvas')) return; const cv = document.createElement('canvas'); cv.className = 'spoiler-canvas'; el.appendChild(cv); const r = el.getBoundingClientRect(); cv.width = r.width + 8; cv.height = r.height + 4; const count = Math.ceil((cv.width * cv.height) / 6); const pts = []; for (let i = 0; i < count; i++) pts.push({ x: Math.random() * cv.width, y: Math.random() * cv.height, r: 0.5 + Math.random() * 1.1, vx: (Math.random() - 0.5) * 0.35, vy: (Math.random() - 0.5) * 0.35, color: makeDotColor() }); spoilerMap.set(cv, pts); }
function animateSpoilers() { document.querySelectorAll('.spoiler-canvas').forEach(cv => { const pts = spoilerMap.get(cv); if (!pts) return; const ctx = cv.getContext('2d'); ctx.clearRect(0, 0, cv.width, cv.height); pts.forEach(p => { p.x += p.vx; p.y += p.vy; if (p.x < 0) p.x = cv.width; else if (p.x > cv.width) p.x = 0; if (p.y < 0) p.y = cv.height; else if (p.y > cv.height) p.y = 0; ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2); ctx.fillStyle = p.color; ctx.fill(); }); }); spoilerRAF = requestAnimationFrame(animateSpoilers); }
function startSpoilers() { document.querySelectorAll('.credit-amount,.total-val,.s-amount,.s-paid-val,.s-remain-val').forEach(initSpoilerCanvas); if (!spoilerRAF) spoilerRAF = requestAnimationFrame(animateSpoilers); }
function stopSpoilers() { if (spoilerRAF) { cancelAnimationFrame(spoilerRAF); spoilerRAF = null; } document.querySelectorAll('.spoiler-canvas').forEach(cv => { spoilerMap.delete(cv); cv.remove(); }); }

// ========== ЗАВЕРШЁННЫЕ ==========
function toggleCompleted() { const list = document.getElementById('completedList'); const arrow = document.getElementById('completedArrow'); const open = !list.classList.contains('open'); list.classList.toggle('open', open); arrow.classList.toggle('open', open); if (open) { const cm = new Date().getMonth(), cy = new Date().getFullYear(); list.innerHTML = ''; const frag = document.createDocumentFragment(); credits.filter(c => c.completed).forEach(c => frag.appendChild(buildCreditItem(c, cm, cy))); list.appendChild(frag); } }
function closeAllPaid() { document.getElementById('allPaidOverlay').classList.remove('active'); }

// ========== БЫСТРЫЕ ДЕЙСТВИЯ ==========
function runPendingAction() {
  if (!pendingAction) return;
  const a = pendingAction; pendingAction = null;
  try { history.replaceState(null, '', location.pathname); } catch (e) { }
  setTimeout(() => { if (a === 'add') openCreditForm(); else if (a === 'settings') openSettings(); }, 500);
}

// ========== ЗАПУСК ==========
function evaluateLaunch() {
  if (!authResolved || !splashTimerDone) return;
  document.getElementById('splash').classList.add('hidden');
  if (window.authUser) {
    document.getElementById('authScreen').style.display = 'none';
    const hasPin = ls.get(PIN_K);
    if (hasPin && !sessionStorage.getItem('pin_ok')) { openPinLock(); }
    else { sessionStorage.setItem('pin_ok', '1'); sessionStorage.setItem('session_started', '1'); document.getElementById('app').classList.add('visible'); loadCredits(); runPendingAction(); }
  } else { document.getElementById('app').classList.remove('visible'); document.getElementById('authScreen').style.display = 'flex'; }
}
function setupBackBtn() {
  document.addEventListener('backbutton', () => {
    if (document.getElementById('editAccountOverlay').classList.contains('active')) { closeEditAccount(); return; }
    if (document.getElementById('deleteAccountOverlay').classList.contains('active')) { closeDeleteAccount(); return; }
    if (document.getElementById('cardDeleteOverlay').classList.contains('active')) { closeCardDelete(); return; }
    if (document.getElementById('cardActionOverlay').classList.contains('active')) { closeCardAction(); return; }
    if (document.getElementById('cardFormOverlay').classList.contains('active')) { closeCardForm(); return; }
    if (document.getElementById('deleteOverlay').classList.contains('active')) { closeDelete(); return; }
    if (document.getElementById('actionOverlay').classList.contains('active')) { closeAction(); return; }
    if (document.getElementById('formOverlay').classList.contains('active')) { closeForm(); return; }
    if (document.getElementById('settingsOverlay').classList.contains('active')) { cancelSettings(); return; }
    if (document.getElementById('fabMenu').classList.contains('active')) { closeFabMenu(); return; }
    if (backPressedOnce) { navigator.app && navigator.app.exitApp(); return; }
    backPressedOnce = true; showToast('Нажмите ещё раз для выхода'); setTimeout(() => backPressedOnce = false, 2000);
  });
}
document.addEventListener('DOMContentLoaded', () => {
  try { const p = new URLSearchParams(location.search); const a = p.get('action'); if (a === 'add' || a === 'settings') pendingAction = a; } catch (e) { }
  loadTheme(); loadAccent(); loadFontSize(); loadAmounts(); loadCollapse(); loadHaptic(); loadNotif(); loadBiometric(); setupBackBtn();
  removeHistoryUI();
  selectCat('mortgage'); setDateMode('cal');
  document.getElementById('endMonth').value = new Date().getMonth();
  document.getElementById('endYear').value = new Date().getFullYear() + 1;
  buildPinDots('pinSetDots', 4, 'sd');
  function bindPad(padId, keyFn, delId, delFn) {
    const pad = document.getElementById(padId); if (!pad) return;
    let lastTouch = 0;
    const handle = (btn) => { btn.classList.add('pressed'); setTimeout(() => btn.classList.remove('pressed'), 100); const v = btn.getAttribute('data-v'); if (v !== null) keyFn(v); else if (btn.id === delId) delFn(); };
    pad.addEventListener('touchstart', e => { const btn = e.target.closest('.pin-key'); if (!btn || btn.classList.contains('empty')) return; if (e.cancelable) e.preventDefault(); lastTouch = Date.now(); handle(btn); }, { passive: false });
    pad.addEventListener('mousedown', e => { if (Date.now() - lastTouch < 700) return; const btn = e.target.closest('.pin-key'); if (!btn || btn.classList.contains('empty')) return; handle(btn); });
  }
  bindPad('pinSetPad', pinSetKey, 'pinSetDel', pinSetDel);
  bindPad('pinLockPad', pinLockKey, 'pinLockDel', pinLockDel);
  // Минимальная длительность заставки; экран входа показываем только после
  // фактического первого ответа onAuthStateChanged.
  setTimeout(() => { splashTimerDone = true; evaluateLaunch(); }, 900);
  _initFirebase();
});
window.onerror = function (msg) { console.log('Ошибка: ' + msg); return false; };
document.getElementById('lockStatusRow').onclick = e => { toggleLockPanel(); e.stopPropagation(); };

function applyAppVersion() {
  const v = window.APP_VERSION || '';
  const splash = document.getElementById('appVersion');
  if (splash) splash.textContent = v;
  if (document.getElementById('settingsVersion')) return;
  const row = document.getElementById('lockStatusRow');
  const card = row ? row.parentElement : null;
  const sv = document.createElement('div');
  sv.id = 'settingsVersion';
  if (card) sv.className = card.className;
  sv.style.cssText = 'text-align:center;padding:14px 10px;color:var(--text-2);font-size:0.8rem;opacity:0.85;';
  if (card) card.insertAdjacentElement('afterend', sv);
  else (document.getElementById('settingsOverlay') || document.body).appendChild(sv);
  sv.textContent = 'Версия ' + v;
}
if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    window.APP_VERSION = (localStorage.getItem('crt_app_version') || '1.3.6');
    applyAppVersion();
    fetch('./version.js', { cache: 'no-store' })
      .then(r => r.text())
      .then(t => { const m = t.match(/APP_VERSION\s*=\s*['"]([^'"]+)['"]/); if (m) { window.APP_VERSION = m[1]; try { localStorage.setItem('crt_app_version', m[1]); } catch (e) { } } })
      .catch(() => { })
      .then(() => {
        applyAppVersion();
        navigator.serviceWorker.register('./sw.js?v=' + window.APP_VERSION).then(reg => reg.update()).catch(() => { });
      });
  });
}


// ========== ВЫБОР БАНКА С ЛОГОТИПАМИ (вместо обычного списка) ==========
function initBankPicker(selectId) {
  const sel = document.getElementById(selectId);
  if (!sel || sel.dataset.pickerReady) return;
  sel.dataset.pickerReady = '1';
  sel.style.display = 'none';
  const desc = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value');
  const picker = document.createElement('div');
  picker.className = 'bank-picker';
  sel.parentNode.insertBefore(picker, sel.nextSibling);

  function render() {
    const cur = desc.get.call(sel) || '';
    const label = BANKS[cur] ? BANKS[cur].label : 'Без банка (по умолчанию)';
    const arrow = '<svg class="bank-picker-arrow" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><polyline points="6 9 12 15 18 9"/></svg>';
    let rows = '<div class="bank-picker-row' + (cur ? '' : ' selected') + '" data-bank="">' + bankLogoHtml('') + '<span>Без банка (по умолчанию)</span></div>';
    Object.keys(BANKS).forEach(function (k) {
      rows += '<div class="bank-picker-row' + (cur === k ? ' selected' : '') + '" data-bank="' + k + '">' + bankLogoHtml(k) + '<span>' + BANKS[k].label + '</span></div>';
    });
    picker.innerHTML = '<button type="button" class="bank-picker-btn">' + bankLogoHtml(cur) + '<span class="bank-picker-label">' + label + '</span>' + arrow + '</button><div class="bank-picker-list">' + rows + '</div>';
  }

  // Когда код приложения меняет sel.value — перерисовываем выбор
  Object.defineProperty(sel, 'value', {
    configurable: true,
    get: function () { return desc.get.call(this); },
    set: function (v) { desc.set.call(this, v); render(); }
  });

  picker.addEventListener('click', function (e) {
    const row = e.target.closest('.bank-picker-row');
    if (row) { sel.value = row.dataset.bank || ''; picker.classList.remove('open'); return; }
    if (e.target.closest('.bank-picker-btn')) picker.classList.toggle('open');
  });
  render();
}
function initBankPickers() { initBankPicker('bankSelect'); initBankPicker('cardBankSelect'); }
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', initBankPickers); else initBankPickers();


// ========== УСТАНОВКА PWA ==========
let _deferredInstall = null;
window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); _deferredInstall = e; const b = document.getElementById('installBtn'); if (b) b.style.display = 'inline-block'; });
window.addEventListener('appinstalled', () => { _deferredInstall = null; const b = document.getElementById('installBtn'); if (b) b.style.display = 'none'; });
document.addEventListener('DOMContentLoaded', () => {
  const b = document.getElementById('installBtn');
  if (b) b.addEventListener('click', async () => { if (!_deferredInstall) return; _deferredInstall.prompt(); try { await _deferredInstall.userChoice; } catch (e) { } _deferredInstall = null; b.style.display = 'none'; });
  const standalone = (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches) || window.navigator.standalone;
  const ins = document.getElementById('iosInstruction');
  if (ins && /iphone|ipad|ipod/i.test(navigator.userAgent) && !standalone) ins.style.display = 'block';
});
