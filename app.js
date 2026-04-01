// ═══════════════════════════════════════════════════════════════
// FUTBOL PROQNOZ – app.js
// ═══════════════════════════════════════════════════════════════

// ── KONFİQURASİYA ──────────────────────────────────────────────
// Supabase Edge Function URL-iniz:
const API = 'https://czunuwaecqrtfgkvjnnw.supabase.co/functions/v1/bot'
const ADMIN_ID = 8125293465

// ── TELEGRAM WEBAPP SDK ─────────────────────────────────────────
const tg = window.Telegram?.WebApp
if (tg) {
  tg.ready()
  tg.expand()
  tg.setHeaderColor('#0a0e1a')
  tg.setBackgroundColor('#0a0e1a')
}

// Telegram-dan istifadəçi məlumatı
const tgUser = tg?.initDataUnsafe?.user || null

// ── GLOBAL STATE ────────────────────────────────────────────────
let state = {
  user:          null,
  coupons:       [],
  viewedIds:     [],
  selectedPack:  '10',
  currentPage:   'home',
}

// ── API ÇAĞIRIŞI ────────────────────────────────────────────────
async function api(action, body = {}) {
  const res = await fetch(`${API}?action=${action}`, {
    method:  'POST',
    headers: { 'Content-Type': 'application/json' },
    body:    JSON.stringify(body),
  })
  const json = await res.json()
  if (!json.ok) throw new Error(json.error || 'Xəta baş verdi')
  return json.data
}

// ── APP BAŞLAT ──────────────────────────────────────────────────
async function init() {
  try {
    // Telegram istifadəçi ID-si yoxdursa (Telegram xaricindən açılıbsa)
    const userId = tgUser?.id || null
    if (!userId) {
      showToast('⚠️ Zəhmət olmasa botu Telegram üzərindən açın.')
      hideLoading()
      return
    }

    // Paralel yüklə
    const [user, coupons, viewedIds] = await Promise.all([
      api('get-user', { user_id: userId, user_data: tgUser }),
      api('get-coupons'),
      api('get-viewed', { user_id: userId }),
    ])

    state.user      = user
    state.coupons   = coupons
    state.viewedIds = viewedIds

    renderAll()
    hideLoading()

  } catch (e) {
    console.error('Init error:', e)
    showToast('❌ Yüklənmə xətası: ' + e.message)
    hideLoading()
  }
}

function hideLoading() {
  document.getElementById('loading-screen').style.display = 'none'
  document.getElementById('app').style.display = 'flex'
}

// ── RENDER ALL ──────────────────────────────────────────────────
function renderAll() {
  renderTopBar()
  renderCoupons()
  renderProfile()
}

// ── TOP BAR ─────────────────────────────────────────────────────
function renderTopBar() {
  const balance = state.user?.coupon_balance || 0
  document.getElementById('balance-count').textContent = balance

  // Admin düyməsi
  if (tgUser?.id === ADMIN_ID) {
    document.getElementById('admin-btn').style.display = 'block'
  }
}

// ── KUPONLAR ────────────────────────────────────────────────────
function renderCoupons() {
  const list    = document.getElementById('coupon-list')
  const noEl    = document.getElementById('no-coupons')
  const banner  = document.getElementById('buy-banner')
  const balance = state.user?.coupon_balance || 0

  // Buy banner
  banner.style.display = balance === 0 ? 'flex' : 'none'

  if (!state.coupons || state.coupons.length === 0) {
    noEl.style.display  = 'flex'
    list.innerHTML = ''
    return
  }

  noEl.style.display = 'none'
  list.innerHTML = state.coupons.map(c => buildCouponCard(c)).join('')
}

function buildCouponCard(c) {
  const isViewed  = state.viewedIds.includes(c.id)
  const hasBalance = (state.user?.coupon_balance || 0) > 0

  const resultBadge = {
    pending: '<span class="coupon-badge badge-pending">⏳ Gözlənilir</span>',
    win:     '<span class="coupon-badge badge-win">✅ Qalib</span>',
    lose:    '<span class="coupon-badge badge-lose">❌ Uduzma</span>',
  }[c.result || 'pending'] || ''

  const matchTime = c.match_time
    ? new Date(c.match_time).toLocaleString('az-AZ', { month:'short', day:'numeric', hour:'2-digit', minute:'2-digit' })
    : ''

  const oddsText = c.odds ? `@${Number(c.odds).toFixed(2)}` : ''

  let predictionHtml
  if (isViewed) {
    predictionHtml = `
      <div class="prediction-box">
        ⚽ <b>Proqnoz:</b> ${escHtml(c.prediction || '-')}
      </div>`
  } else {
    const lockText = hasBalance
      ? `<button class="btn-unlock" onclick="unlockCoupon(${c.id})">🔓 Aç (1 🎟)</button>`
      : `<button class="btn-buy" onclick="openBuyModal()">🔒 Paket Al</button>`
    predictionHtml = `
      <div style="position:relative;margin:8px 0;">
        <div class="prediction-box locked">Proqnoz gizlədilmişdir • Daha çox mətn</div>
        <div class="lock-overlay">${lockText}</div>
      </div>`
  }

  return `
    <div class="coupon-card ${c.result === 'win' ? 'win' : c.result === 'lose' ? 'lose' : ''}" id="cc-${c.id}">
      <div class="coupon-header">
        <div class="coupon-match">
          ${escHtml(c.match_home)}
          <div class="coupon-vs">vs</div>
          ${escHtml(c.match_away)}
        </div>
        ${resultBadge}
      </div>
      ${predictionHtml}
      <div class="coupon-footer">
        <span class="coupon-time">🕐 ${matchTime}</span>
        ${oddsText ? `<span class="coupon-odds">${oddsText}</span>` : ''}
      </div>
    </div>`
}

async function unlockCoupon(couponId) {
  if ((state.user?.coupon_balance || 0) < 1) {
    openBuyModal()
    return
  }
  try {
    const coupon = await api('view-coupon', { user_id: tgUser.id, coupon_id: couponId })
    state.viewedIds.push(couponId)
    state.user.coupon_balance -= 1
    renderTopBar()

    // Kartı yenilə
    const card = document.getElementById(`cc-${couponId}`)
    if (card) {
      card.outerHTML = buildCouponCard(coupon)
    }

    showToast('✅ Kupon açıldı!')
    tg?.HapticFeedback?.notificationOccurred('success')
  } catch (e) {
    showToast('❌ ' + e.message)
  }
}

// ── PROFİL ──────────────────────────────────────────────────────
function renderProfile() {
  const u = state.user
  if (!u) return

  document.getElementById('profile-name').textContent  = u.first_name || tgUser?.first_name || 'İstifadəçi'
  document.getElementById('profile-id').textContent    = `ID: ${u.id}`
  document.getElementById('stat-balance').textContent  = u.coupon_balance || 0
  document.getElementById('stat-spent').textContent    = u.total_spent_stars || 0

  if (tgUser?.first_name) {
    const letter = (tgUser.first_name[0] || '?').toUpperCase()
    document.getElementById('profile-avatar').textContent = letter
  }
}

// ── SƏHİFƏ KEÇID ────────────────────────────────────────────────
function showPage(name) {
  // Bütün səhifələri gizlət
  document.querySelectorAll('.page').forEach(p => p.classList.remove('active'))
  document.querySelectorAll('.nav-btn').forEach(b => b.classList.remove('active'))

  // Seçilən səhifəni göstər
  const page = document.getElementById(`page-${name}`)
  if (page) page.classList.add('active')

  const navBtn = document.getElementById(`nav-${name}`)
  if (navBtn) navBtn.classList.add('active')

  state.currentPage = name

  if (name === 'admin') {
    loadAdminStats()
    loadAdminCoupons()
  }
}

// ── BUY MODAL ───────────────────────────────────────────────────
function openBuyModal()  { state.selectedPack = '10'; selectPack('10'); document.getElementById('buy-modal').style.display = 'flex' }
function openBuyModal1() { state.selectedPack = '1';  selectPack('1');  document.getElementById('buy-modal').style.display = 'flex' }

function closeBuyModal(e) {
  if (!e || e.target === document.getElementById('buy-modal')) {
    document.getElementById('buy-modal').style.display = 'none'
  }
}

function selectPack(pack) {
  state.selectedPack = pack
  document.getElementById('pack-10').classList.toggle('selected', pack === '10')
  document.getElementById('pack-1').classList.toggle('selected',  pack === '1')
}

async function doPay() {
  const btn = document.getElementById('pay-btn')
  btn.disabled = true
  btn.textContent = 'Hazırlanır...'
  try {
    const { link } = await api('create-invoice', { user_id: tgUser.id, pack: state.selectedPack })
    closeBuyModal()

    tg?.openInvoice(link, async (status) => {
      if (status === 'paid') {
        showToast('✅ Ödəniş uğurlu! Kuponlar əlavə edildi.')
        tg?.HapticFeedback?.notificationOccurred('success')
        // Birazcıq gözlə, sonra yenilə
        setTimeout(async () => {
          const user = await api('get-user', { user_id: tgUser.id })
          state.user = user
          renderTopBar()
          renderProfile()
          renderCoupons()
        }, 1500)
      } else if (status === 'cancelled') {
        showToast('ℹ️ Ödəniş ləğv edildi.')
      } else if (status === 'failed') {
        showToast('❌ Ödəniş alınmadı. Yenidən cəhd edin.')
      }
    })
  } catch (e) {
    showToast('❌ ' + e.message)
  } finally {
    btn.disabled = false
    btn.textContent = '⭐ Ödə və Kupon Al'
  }
}

// ── ADMIN ───────────────────────────────────────────────────────
async function loadAdminStats() {
  try {
    const s = await api('admin-stats', { user_id: tgUser.id })
    document.getElementById('as-users').textContent    = s.total_users
    document.getElementById('as-stars').textContent    = s.total_stars
    document.getElementById('as-today').textContent    = s.today_stars + '⭐'
    document.getElementById('as-payments').textContent = s.total_payments
  } catch (e) { showToast('❌ ' + e.message) }
}

async function loadAdminCoupons() {
  const list = document.getElementById('admin-coupon-list')
  const coupons = state.coupons || []
  if (coupons.length === 0) {
    list.innerHTML = '<p style="color:var(--text2);text-align:center;padding:12px">Aktiv kupon yoxdur.</p>'
    return
  }
  list.innerHTML = coupons.map(c => `
    <div class="admin-coupon">
      <div class="admin-coupon-title">${escHtml(c.match_home)} vs ${escHtml(c.match_away)}</div>
      <div class="admin-coupon-pred">⚽ ${escHtml(c.prediction || '–')}</div>
      <div style="font-size:12px;color:var(--text2)">
        ${c.match_time ? new Date(c.match_time).toLocaleString('az-AZ') : ''}
        ${c.odds ? ' • @' + Number(c.odds).toFixed(2) : ''}
        • Nəticə: <b>${c.result || 'pending'}</b>
      </div>
      <div class="admin-coupon-btns">
        <button class="btn-win"    onclick="adminSetResult(${c.id},'win')">✅ Qalib</button>
        <button class="btn-lose"   onclick="adminSetResult(${c.id},'lose')">❌ Uduzma</button>
        <button class="btn-delete" onclick="adminDeleteCoupon(${c.id})">🗑 Sil</button>
      </div>
    </div>`).join('')
}

async function adminSetResult(couponId, result) {
  try {
    await api('admin-update-result', { user_id: tgUser.id, coupon_id: couponId, result })
    // State-i yenilə
    const idx = state.coupons.findIndex(c => c.id === couponId)
    if (idx !== -1) state.coupons[idx].result = result
    renderCoupons()
    loadAdminCoupons()
    showToast(`✅ Nəticə yeniləndi: ${result}`)
  } catch (e) { showToast('❌ ' + e.message) }
}

async function adminDeleteCoupon(couponId) {
  try {
    await api('admin-delete-coupon', { user_id: tgUser.id, coupon_id: couponId })
    state.coupons = state.coupons.filter(c => c.id !== couponId)
    renderCoupons()
    loadAdminCoupons()
    showToast('🗑 Kupon silindi.')
  } catch (e) { showToast('❌ ' + e.message) }
}

async function adminGiveBalance() {
  const targetId = document.getElementById('gift-user-id').value.trim()
  const amount   = document.getElementById('gift-amount').value.trim()
  if (!targetId || !amount) { showToast('⚠️ ID və miqdar daxil edin.'); return }
  try {
    const res = await api('admin-give-balance', { user_id: tgUser.id, target_id: targetId, amount: Number(amount) })
    showToast(`✅ ${amount} kupon göndərildi. Yeni balans: ${res.new_balance}`)
    document.getElementById('gift-user-id').value = ''
    document.getElementById('gift-amount').value = ''
  } catch (e) { showToast('❌ ' + e.message) }
}

async function adminLoadGames() {
  const btn  = document.getElementById('load-games-btn')
  const list = document.getElementById('games-list')
  btn.disabled = true
  btn.textContent = 'Yüklənir... 🔄'
  list.innerHTML = '<p style="color:var(--text2);text-align:center;padding:16px">Oyunlar gəlir...</p>'

  try {
    const games = await api('admin-get-games', { user_id: tgUser.id })
    if (!games || games.length === 0) {
      list.innerHTML = '<p style="color:var(--text2);text-align:center;padding:16px">Oyun tapılmadı. API limitini yoxlayın.</p>'
      return
    }
    list.innerHTML = games.map(g => buildGameCard(g)).join('')
  } catch (e) {
    list.innerHTML = `<p style="color:var(--red);text-align:center;padding:16px">❌ ${e.message}</p>`
  } finally {
    btn.disabled = false
    btn.textContent = 'Oyunları Yüklə 🔄'
  }
}

function buildGameCard(g) {
  const time = g.time ? new Date(g.time).toLocaleString('az-AZ', { month:'short', day:'numeric', hour:'2-digit', minute:'2-digit' }) : ''
  const oddsPills = [
    g.odds_home  ? `<span class="odds-pill">1: ${g.odds_home}</span>` : '',
    g.odds_draw  ? `<span class="odds-pill">X: ${g.odds_draw}</span>`  : '',
    g.odds_away  ? `<span class="odds-pill">2: ${g.odds_away}</span>`  : '',
    g.over_2_5   ? `<span class="odds-pill">O2.5: ${g.over_2_5}</span>` : '',
    g.under_2_5  ? `<span class="odds-pill">U2.5: ${g.under_2_5}</span>` : '',
  ].filter(Boolean).join('')

  const home = escHtml(g.home)
  const away = escHtml(g.away)

  return `
    <div class="game-card">
      <div class="game-teams">⚽ ${home} vs ${away}</div>
      <div class="game-time">🕐 ${time}  •  ${escHtml(g.sport_title || '')}</div>
      <div class="game-odds">${oddsPills}</div>
      <button class="btn-add-coupon" onclick='prefillCoupon(${JSON.stringify(g)})'>
        ➕ Bu oyunu kupona əlavə et
      </button>
    </div>`
}

function prefillCoupon(game) {
  document.getElementById('c-home').value = game.home || ''
  document.getElementById('c-away').value = game.away || ''
  document.getElementById('c-prediction').value = ''
  document.getElementById('c-odds').value = ''

  if (game.time) {
    // datetime-local formatı: YYYY-MM-DDTHH:MM
    const d = new Date(game.time)
    const local = new Date(d.getTime() - d.getTimezoneOffset() * 60000)
    document.getElementById('c-time').value = local.toISOString().slice(0, 16)
  }

  // Əl ilə Kupon Yarat bölməsinə sür
  document.getElementById('c-prediction').focus()
  showToast('⬇️ Proqnoz və odds yazın, sonra "Kupon Yarat" düyməsinə basın.')
}

async function adminCreateCoupon() {
  const home       = document.getElementById('c-home').value.trim()
  const away       = document.getElementById('c-away').value.trim()
  const prediction = document.getElementById('c-prediction').value.trim()
  const odds       = document.getElementById('c-odds').value.trim()
  const time       = document.getElementById('c-time').value

  if (!home || !away || !prediction) {
    showToast('⚠️ Ev sahibi, qonaq və proqnoz mütləqdir.')
    return
  }

  try {
    const coupon = await api('admin-create-coupon', {
      user_id: tgUser.id,
      match_home:  home,
      match_away:  away,
      prediction,
      odds,
      match_time:  time || null,
    })

    state.coupons.push(coupon)
    renderCoupons()
    loadAdminCoupons()

    // Formu təmizlə
    ;['c-home','c-away','c-prediction','c-odds','c-time'].forEach(id => {
      document.getElementById(id).value = ''
    })

    showToast('✅ Kupon yaradıldı!')
    tg?.HapticFeedback?.notificationOccurred('success')
  } catch (e) { showToast('❌ ' + e.message) }
}

// ── YARDIMÇI FUNKSİYALAR ────────────────────────────────────────
function escHtml(str) {
  return String(str || '').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;')
}

let toastTimer
function showToast(msg) {
  const el = document.getElementById('toast')
  el.textContent = msg
  el.classList.add('show')
  clearTimeout(toastTimer)
  toastTimer = setTimeout(() => el.classList.remove('show'), 3000)
}

// ── BAŞLAT ───────────────────────────────────────────────────────
window.addEventListener('DOMContentLoaded', init)
