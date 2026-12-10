'use strict';
// 📣 실시간 응원·질문판 — Supabase Database + Realtime
//
// SUPABASE_KEY는 "공개용(publishable) 키"예요. 브라우저에 넣도록 만들어진 키라서 공개돼도 괜찮아요.
// 이 키로 무엇을 할 수 있는지는 데이터베이스의 보안 규칙(RLS)이 정해요:
//   - 글 읽기·새 글 쓰기만 가능, 남의 글 수정·삭제는 불가
//   - 공감은 upvote() 함수로만, 한 글에 한 사람 한 번
const SUPABASE_URL = 'https://nlpxomwszvwuvqvhrzno.supabase.co';
const SUPABASE_KEY = 'sb_publishable_PvrL_g9HTN2SfkSk-3dw1A_LoeEYJqw';

const sb = window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY);
const $ = (id) => document.getElementById(id);

// ---------- 방 이름(?room=...) : 기본은 seoul ----------
const params = new URLSearchParams(location.search);
const ROOM = (params.get('room') || 'seoul').toLowerCase().replace(/[^a-z0-9-]/g, '').slice(0, 32) || 'seoul';

// ---------- 이 브라우저만의 표시(공감 중복 방지용) ----------
const ANIMALS = ['판다', '수달', '펭귄', '고양이', '여우', '다람쥐', '코알라', '토끼', '고래', '부엉이'];

function uuid() {
  if (window.crypto && crypto.randomUUID) return crypto.randomUUID();
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    return (c === 'x' ? r : (r & 0x3) | 0x8).toString(16);
  });
}
function remember(key, make) {
  let v = localStorage.getItem(key);
  if (!v) { v = make(); localStorage.setItem(key, v); }
  return v;
}
function safeParse(text, fallback) {
  try { return JSON.parse(text) ?? fallback; } catch { return fallback; }
}

const voterId = remember('cheerboard:voter', uuid);
const defaultNick = remember('cheerboard:nick-default', () => '익명 ' + ANIMALS[Math.floor(Math.random() * ANIMALS.length)]);
const votedKey = 'cheerboard:voted:' + ROOM;

const state = {
  posts: new Map(),   // id → 글
  sort: 'top',        // top | new
  filter: 'all',      // all | cheer | question
  kind: 'cheer',      // 지금 쓰는 글 종류
  voted: new Set(safeParse(localStorage.getItem(votedKey), [])),
  fresh: new Set(),   // 방금 들어온 글(반짝 효과)
  bump: new Set(),    // 방금 공감한 글(하트 효과)
  lastSent: 0,
};
const saveVoted = () => localStorage.setItem(votedKey, JSON.stringify([...state.voted]));

// 무대 화면에서 "이 기기에서만" 숨긴 글(발표 중 부적절한 글 대비)
const hiddenKey = 'cheerboard:hidden:' + ROOM;
const hidden = new Set(safeParse(localStorage.getItem(hiddenKey), []));
const saveHidden = () => localStorage.setItem(hiddenKey, JSON.stringify([...hidden]));
let leaderId = null;    // 지금 1위 글
let loadedOnce = false; // 처음 불러올 때는 '새 1위' 알림을 띄우지 않음
const reduceMotion = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;

// ---------- 화면 그리기 ----------
const KIND_LABEL = { cheer: '💪 응원', question: '🙋 질문' };
const KIND_ICON = { cheer: '💪', question: '🙋' };
const MEDALS = ['🥇', '🥈', '🥉'];
const rtf = new Intl.RelativeTimeFormat('ko', { numeric: 'auto' });

function timeAgo(iso) {
  const s = Math.round((new Date(iso).getTime() - Date.now()) / 1000);
  const a = Math.abs(s);
  if (a < 45) return '방금';
  if (a < 3600) return rtf.format(Math.round(s / 60), 'minute');
  if (a < 86400) return rtf.format(Math.round(s / 3600), 'hour');
  return rtf.format(Math.round(s / 86400), 'day');
}

const byNew = (a, b) => new Date(b.created_at) - new Date(a.created_at);
const byTop = (a, b) => (b.votes - a.votes) || byNew(a, b);

function allPosts() {
  return [...state.posts.values()].filter((p) => !hidden.has(p.id));
}

function visiblePosts() {
  let arr = allPosts();
  if (state.filter !== 'all') arr = arr.filter((p) => p.kind === state.filter);
  return arr.sort(state.sort === 'top' ? byTop : byNew);
}

function postEl(p, i) {
  const li = document.createElement('li');
  li.className = 'post' + (state.fresh.has(p.id) ? ' pop' : '')
    + (state.sort === 'top' && i === 0 && p.votes > 0 ? ' crown' : '')
    + (state.crowned === p.id ? ' lead1' : '');
  li.dataset.id = p.id;

  const medal = document.createElement('div');
  medal.className = 'medal';
  medal.textContent = state.sort === 'top' && p.votes > 0 && i < 3 ? MEDALS[i] : '';

  const body = document.createElement('div');
  body.className = 'pbody';
  const meta = document.createElement('div');
  meta.className = 'meta';
  const badge = document.createElement('span');
  badge.className = 'badge ' + p.kind;
  badge.textContent = KIND_LABEL[p.kind] || p.kind;
  const who = document.createElement('span');
  who.textContent = p.nickname || '익명';
  const when = document.createElement('span');
  when.textContent = '· ' + timeAgo(p.created_at);
  meta.append(badge, who, when);
  const text = document.createElement('p');
  text.className = 'ptext';
  text.textContent = p.body; // textContent → 글 안의 코드가 실행되지 않아요(안전)
  body.append(meta, text);

  const voted = state.voted.has(p.id);
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'heart' + (voted ? ' on' : '') + (state.bump.has(p.id) ? ' bump' : '');
  btn.setAttribute('aria-pressed', String(voted));
  btn.setAttribute('aria-label', `공감 ${p.votes}개` + (voted ? ', 이미 눌렀어요' : ', 누르면 공감'));
  const h = document.createElement('span');
  h.className = 'h';
  h.textContent = '❤️';
  const n = document.createElement('b');
  n.textContent = p.votes;
  btn.append(h, n);
  btn.addEventListener('click', () => vote(p.id));

  li.append(medal, body, btn);
  return li;
}

// FLIP: 바뀌기 전 위치를 기억했다가, 새 위치로 미끄러지듯 옮겨요(순위가 바뀌는 게 눈에 보이게)
function flip(container, build) {
  const before = new Map();
  if (!reduceMotion) {
    container.querySelectorAll('[data-id]').forEach((el) => before.set(el.dataset.id, el.getBoundingClientRect().top));
  }
  build();
  if (reduceMotion) return;
  container.querySelectorAll('[data-id]').forEach((el) => {
    const top = before.get(el.dataset.id);
    if (top == null) return;
    const dy = top - el.getBoundingClientRect().top;
    if (Math.abs(dy) < 2) return;
    el.animate([{ transform: `translateY(${dy}px)` }, { transform: 'none' }],
      { duration: 550, easing: 'cubic-bezier(.2,.8,.2,1)' });
  });
}

function setNum(id, value) {
  const el = $(id);
  const v = String(value);
  if (el.textContent === v) return;
  el.textContent = v;
  if (loadedOnce && !reduceMotion) { el.classList.remove('tick'); void el.offsetWidth; el.classList.add('tick'); }
}

let toastTimer = 0;
function toast(text) {
  const t = $('toast');
  t.textContent = text;
  t.hidden = false;
  t.style.animation = 'none'; void t.offsetWidth; t.style.animation = '';
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { t.hidden = true; }, 3200);
}

function checkLeader() {
  const top = allPosts().sort(byTop)[0];
  const id = top && top.votes > 0 ? top.id : null;
  if (id && id !== leaderId && loadedOnce) {
    const short = top.body.length > 28 ? top.body.slice(0, 28) + '…' : top.body;
    toast(`🥇 새 1위! “${short}” ❤️ ${top.votes}`);
    state.crowned = id;
    setTimeout(() => { if (state.crowned === id) { state.crowned = null; } }, 1300);
  }
  leaderId = id;
}

function tickerText(limit) {
  return allPosts().sort(byNew).slice(0, limit)
    .map((p) => `${KIND_ICON[p.kind] || ''} ${p.body} — ${p.nickname || '익명'}`)
    .join('      ·      ');
}
function setTicker(el, text) {
  if (el.dataset.src === text) return;
  el.dataset.src = text;
  // 끊김 없이 흐르게: 한 바퀴 분량을 충분히 길게 만들고 두 번 이어 붙여요(절반만큼 움직이면 처음과 똑같은 모습)
  const SEP = '      ·      ';
  let unit = text + SEP;
  while (unit.length < 140) unit += text + SEP;
  el.textContent = unit + unit;
  // 글 길이에 맞춰 속도를 일정하게(너무 빠르거나 느리지 않게)
  el.style.animationDuration = Math.max(12, Math.round(unit.length * 0.2)) + 's';
}

function render() {
  checkLeader();
  const arr = visiblePosts();
  flip($('feed'), () => $('feed').replaceChildren(...arr.map(postEl)));

  const all = allPosts();
  $('empty').hidden = arr.length > 0 || all.length === 0;
  toggleDemo(all.length < 3);

  let votes = 0;
  for (const p of all) votes += p.votes;
  setNum('statPosts', all.length);
  // 공감이 아직 0이면 큰 '0' 대신 다음 할 일을 보여 줘요(사실 그대로, 숫자를 꾸미지 않음)
  setNum('statVotes', votes > 0 ? votes : '첫 ❤️ 대기');
  $('statVotesLabel').textContent = votes > 0 ? '받은 공감' : '마음에 드는 글에 눌러 주세요';
  $('stageCount').textContent = all.length;
  $('stageVotes').textContent = votes;

  setTicker($('mainTicker'), tickerText(10) || '📣 QR 찍고 한 줄 남기면 여기로 흘러가요 · Drop a line and it streams here, live');

  if (!$('stage').hidden) renderStage();
}

let renderTimer = 0;
function scheduleRender() {
  if (renderTimer) return;
  renderTimer = setTimeout(() => { renderTimer = 0; render(); }, 16);
}

function flash(set, id, ms) {
  set.add(id);
  setTimeout(() => { set.delete(id); }, ms);
}

function upsert(row, isNew) {
  if (!row || row.room !== ROOM) return;
  const had = state.posts.has(row.id);
  state.posts.set(row.id, row);
  if (isNew && !had) flash(state.fresh, row.id, 1200);
  scheduleRender();
}

// ---------- 안내 문구 ----------
let msgTimer = 0;
function showMsg(text, isError) {
  const m = $('msg');
  m.textContent = text;
  m.classList.toggle('err', Boolean(isError));
  clearTimeout(msgTimer);
  msgTimer = setTimeout(() => { m.textContent = ''; }, 3500);
}

// ---------- 데이터 불러오기 + 실시간 연결 ----------
async function load() {
  const { data, error } = await sb
    .from('posts')
    .select('*')
    .eq('room', ROOM)
    .order('created_at', { ascending: false })
    .limit(300);
  if (error) {
    console.error(error);
    showMsg('글을 불러오지 못했어요. 새로고침해 주세요.', true);
    return;
  }
  for (const row of data) state.posts.set(row.id, row);
  render();
  loadedOnce = true;
}

// ---------- 실시간 반응(Broadcast: 데이터베이스에 저장하지 않고 화면끼리 바로 전달) ----------
const REACTIONS = ['👏', '🔥', '😂', '❤️'];
let roomCh = null;
const sentAt = [];   // 최근 1초 동안 보낸 시각(도배 방지: 1초에 5번까지)
const MAX_FLOATS = 40;

function floatEmoji(e) {
  if (!REACTIONS.includes(e)) return; // 정해진 이모지 말고는 화면에 안 그려요
  const layer = $('floats');
  if (layer.childElementCount >= MAX_FLOATS) return;
  const el = document.createElement('span');
  el.className = 'float' + (reduceMotion ? ' still' : '');
  el.textContent = e;
  el.style.left = (6 + Math.random() * 88) + '%';
  el.style.fontSize = (30 + Math.random() * 18) + 'px';
  el.style.setProperty('--dx', Math.round((Math.random() - 0.5) * 120) + 'px');
  el.style.setProperty('--dur', (2.2 + Math.random() * 1.0).toFixed(2) + 's');
  layer.appendChild(el);
  if (reduceMotion) setTimeout(() => el.remove(), 1200);
  else el.addEventListener('animationend', () => el.remove(), { once: true });
}

// ---------- 박수 미터: 방 전체의 반응이 모여 게이지가 차오르고, 가만히 두면 서서히 식어요 ----------
// 화면마다 받은 반응으로 각자 계산해요(서버 저장 없음). 꽉 차면 "ROOM ON FIRE!" 연출.
const ENERGY_ADD = { '👏': 4, '🔥': 3, '😂': 2, '❤️': 2 };
let energy = 0;
let lastFire = 0;

function meterLabel(v) {
  if (v >= 99) return '🚀 ROOM ON FIRE!';
  if (v >= 60) return '🔥 뜨거워요';
  if (v >= 25) return '🙂 데워지는 중';
  return '😴 조용…';
}

function drawMeter() {
  const pct = Math.round(energy);
  document.querySelectorAll('.meter').forEach((m) => {
    m.style.setProperty('--p', pct + '%');
    m.classList.toggle('hot', pct >= 60);
    m.setAttribute('aria-valuenow', String(pct));
  });
  const label = meterLabel(energy);
  document.querySelectorAll('.meter-label').forEach((l) => { if (l.textContent !== label) l.textContent = label; });
}

function roomOnFire() {
  lastFire = Date.now();
  toast('🔥 ROOM ON FIRE! 이 방 박수 미터가 꽉 찼어요 👏');
  const st = $('stage');
  st.classList.remove('fire'); void st.offsetWidth; st.classList.add('fire');
  for (let i = 0; i < 14; i++) setTimeout(() => floatEmoji(i % 2 ? '🔥' : '👏'), i * 70);
}

function energize(e) {
  energy = Math.min(100, energy + (ENERGY_ADD[e] || 0));
  if (energy >= 100 && Date.now() - lastFire > 8000) roomOnFire();
  drawMeter();
}

setInterval(() => {
  if (energy <= 0) return;
  energy = Math.max(0, energy * 0.98 - 0.15); // 1초에 약 10%씩 식어요
  drawMeter();
}, 200);

function sendReaction(e) {
  const now = Date.now();
  while (sentAt.length && now - sentAt[0] > 1000) sentAt.shift();
  if (sentAt.length >= 5) return; // 1초에 5번 넘게는 안 보내요
  sentAt.push(now);
  floatEmoji(e); // 내 화면에는 바로
  energize(e);
  if (roomCh) roomCh.send({ type: 'broadcast', event: 'react', payload: { e } }).catch(() => {});
}

$('reactBar').addEventListener('click', (ev) => {
  const b = ev.target.closest('button[data-e]');
  if (b) sendReaction(b.dataset.e);
});

let everLive = false; // 한 번이라도 실시간 연결에 성공했는지
function connect() {
  const live = $('live');
  // Presence: 지금 이 방을 보고 있는 사람 수(브라우저마다 1명)
  // Broadcast: 반응 이모지를 다른 화면으로 바로 전달(저장 안 함)
  const ch = sb.channel('posts-' + ROOM, { config: { presence: { key: voterId }, broadcast: { self: false } } });
  roomCh = ch;
  ch.on('broadcast', { event: 'react' }, (msg) => {
      const e = msg && msg.payload && msg.payload.e;
      if (!REACTIONS.includes(e)) return;
      floatEmoji(e);
      energize(e);
    })
    .on('presence', { event: 'sync' }, () => {
      const n = Math.max(1, Object.keys(ch.presenceState()).length);
      setNum('statViewers', n);
      $('stageViewers').textContent = n;
    })
    .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'posts', filter: 'room=eq.' + ROOM },
      (payload) => upsert(payload.new, true))
    .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'posts', filter: 'room=eq.' + ROOM },
      (payload) => upsert(payload.new, false))
    .subscribe((status) => {
      if (status === 'SUBSCRIBED') {
        everLive = true;
        live.classList.add('on');
        $('liveText').textContent = 'LIVE · 실시간 연결됨';
        ch.track({ at: new Date().toISOString() }).catch(() => {});
        load(); // 연결되는 사이에 올라온 글도 놓치지 않게 한 번 더
      } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT' || status === 'CLOSED') {
        // 첫 연결 전에 한 번 끊기는 건 흔해요(자동으로 다시 붙어요) → 그땐 '연결 중'만 보여요
        if (!everLive) return;
        live.classList.remove('on');
        $('liveText').textContent = 'LIVE 다시 연결 중…';
      }
    });
}

// ---------- 글 올리기 ----------
const bodyEl = $('body');
const updateCount = () => { $('count').textContent = bodyEl.value.length; };
bodyEl.addEventListener('input', updateCount);
bodyEl.addEventListener('keydown', (e) => {
  // 한글 조합 중(isComposing)에는 Enter로 보내지 않아요
  if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) {
    e.preventDefault();
    $('composer').requestSubmit();
  }
});

$('nickname').placeholder = `닉네임 (비우면 "${defaultNick}")`;
$('nickname').value = localStorage.getItem('cheerboard:nick') || '';

$('composer').addEventListener('submit', async (e) => {
  e.preventDefault();
  const body = bodyEl.value.trim();
  if (!body) { showMsg('한 줄을 써 주세요 ✍️', true); bodyEl.focus(); return; }

  const wait = 5000 - (Date.now() - state.lastSent);
  if (wait > 0) { showMsg(`잠깐만요! ${Math.ceil(wait / 1000)}초 뒤에 다시 올릴 수 있어요.`, true); return; }

  const nick = $('nickname').value.trim();
  localStorage.setItem('cheerboard:nick', nick);

  const send = $('send');
  send.disabled = true;
  const { data, error } = await sb
    .from('posts')
    .insert({ room: ROOM, kind: state.kind, nickname: (nick || defaultNick).slice(0, 20), body: body.slice(0, 140) })
    .select()
    .single();
  send.disabled = false;

  if (error) {
    console.error(error);
    showMsg('앗, 올리지 못했어요. 잠시 뒤 다시 해 주세요.', true);
    return;
  }
  state.lastSent = Date.now();
  bodyEl.value = '';
  updateCount();
  upsert(data, true);
  showMsg(state.kind === 'cheer' ? '응원이 올라갔어요! 🎉' : '질문이 올라갔어요! 🙌');
});

// 응원/질문 고르기
document.querySelectorAll('.kind').forEach((b) => {
  b.addEventListener('click', () => {
    state.kind = b.dataset.kind;
    document.querySelectorAll('.kind').forEach((x) => {
      const on = x === b;
      x.classList.toggle('on', on);
      x.setAttribute('aria-checked', String(on));
    });
    bodyEl.placeholder = state.kind === 'cheer' ? '예) 다들 90분 화이팅! 🔥' : '예) 수파베이스 실시간 기능은 어떻게 켜요?';
    bodyEl.focus();
  });
});

// ---------- 공감 ----------
async function vote(id) {
  const p = state.posts.get(id);
  if (!p) return;
  if (state.voted.has(id)) { showMsg('공감은 한 글에 한 번만 할 수 있어요 🙂'); return; }

  state.voted.add(id);
  saveVoted();
  p.votes += 1; // 먼저 화면에 반영(빠르게 느껴지게)
  flash(state.bump, id, 450);
  scheduleRender();

  const { data, error } = await sb.rpc('upvote', { p_post_id: id, p_voter_id: voterId });
  const cur = state.posts.get(id);
  if (error) {
    console.error(error);
    state.voted.delete(id);
    saveVoted();
    if (cur) cur.votes = Math.max(0, cur.votes - 1);
    scheduleRender();
    showMsg('공감이 저장되지 않았어요. 다시 눌러 주세요.', true);
    return;
  }
  if (cur && typeof data === 'number') { cur.votes = data; scheduleRender(); }
}

// ---------- 정렬·보기 ----------
function segment(id, key) {
  $(id).addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    state[key] = b.dataset[key];
    $(id).querySelectorAll('button').forEach((x) => x.classList.toggle('on', x === b));
    render();
  });
}
segment('sortSeg', 'sort');
segment('filterSeg', 'filter');

// ---------- 무대 모드(큰 화면 + QR) ----------
function joinUrl() {
  const u = new URL(location.href);
  u.search = ROOM === 'seoul' ? '' : '?room=' + ROOM;
  u.hash = '';
  return u.toString();
}

function renderStage() {
  const top = allPosts().sort(byTop).slice(0, 6);
  const items = top.map((p, i) => {
    const li = document.createElement('li');
    li.dataset.id = p.id;
    const m = document.createElement('span');
    m.className = 'medal';
    m.textContent = p.votes > 0 && i < 3 ? MEDALS[i] : String(i + 1);
    const t = document.createElement('span');
    t.className = 'stxt';
    const k = document.createElement('span');
    k.className = 'sk';
    k.textContent = KIND_ICON[p.kind] || '';
    t.append(k, p.body);
    const v = document.createElement('span');
    v.className = 'sv';
    v.textContent = '❤️ ' + p.votes;
    const x = document.createElement('button');
    x.type = 'button';
    x.className = 'hide';
    x.textContent = '✕';
    x.title = '이 화면에서만 숨기기';
    x.setAttribute('aria-label', '이 글을 이 화면에서만 숨기기');
    x.addEventListener('click', () => { hidden.add(p.id); saveHidden(); render(); });
    li.append(m, t, v, x);
    return li;
  });
  if (!items.length) {
    const li = document.createElement('li');
    li.textContent = 'QR을 찍고 첫 한 줄을 남겨 주세요! ✨';
    items.push(li);
  }
  flip($('stageList'), () => $('stageList').replaceChildren(...items));
  setTicker($('tickerText'), tickerText(8) || '📣 지금 이 방의 응원·질문판 — QR 찍고 한 줄 남기기');
}

function drawQr(el, url) {
  try {
    const qr = window.qrcode(0, 'M');
    qr.addData(url);
    qr.make();
    el.innerHTML = qr.createSvgTag(8, 0); // 라이브러리가 만든 SVG(주소만 들어감)
  } catch (err) {
    console.error(err);
    el.textContent = 'QR을 만들지 못했어요';
  }
}

function openStage() {
  const url = joinUrl();
  $('qrUrl').textContent = url.replace(/^https?:\/\//, '');
  drawQr($('qr'), url);
  $('stage').hidden = false;
  renderStage();
  if (document.documentElement.requestFullscreen) document.documentElement.requestFullscreen().catch(() => {});
}

function closeStage() {
  $('stage').hidden = true;
  if (document.fullscreenElement && document.exitFullscreen) document.exitFullscreen().catch(() => {});
}

$('stageBtn').addEventListener('click', openStage);
$('stageClose').addEventListener('click', closeStage);
document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !$('stage').hidden) closeStage(); });

// ---------- 예시 미리보기(실제 글이 3개 미만일 때만, '예시' 표시) ----------
// 실제 데이터처럼 꾸미지 않고, 이 앱이 어떻게 움직이는지만 보여 줘요. 서버에 아무것도 저장하지 않아요.
const DEMO = [
  { id: 'd1', kind: 'cheer', nickname: '예시 판다', body: '다들 90분 화이팅! 🔥', votes: 2 },
  { id: 'd2', kind: 'question', nickname: '예시 수달', body: 'Realtime은 어디서 켜요?', votes: 1 },
  { id: 'd3', kind: 'cheer', nickname: '예시 펭귄', body: '옆자리 분 데모 너무 멋져요 👏', votes: 0 },
];
let demoTimer = 0;
let demoStep = 0;
let demoItems = [];

function demoCard(p, i) {
  const li = document.createElement('li');
  li.className = 'post' + (p.pop ? ' pop' : '') + (i === 0 && p.votes > 0 ? ' crown' : '') + (p.lead ? ' lead1' : '');
  li.dataset.id = p.id;
  const medal = document.createElement('div');
  medal.className = 'medal';
  medal.textContent = p.votes > 0 && i < 3 ? MEDALS[i] : '';
  const body = document.createElement('div');
  body.className = 'pbody';
  const meta = document.createElement('div');
  meta.className = 'meta';
  const badge = document.createElement('span');
  badge.className = 'badge ' + p.kind;
  badge.textContent = KIND_LABEL[p.kind];
  const who = document.createElement('span');
  who.textContent = p.nickname + ' · 예시';
  meta.append(badge, who);
  const text = document.createElement('p');
  text.className = 'ptext';
  text.textContent = p.body;
  body.append(meta, text);
  const heart = document.createElement('div');
  heart.className = 'heart' + (p.bump ? ' on bump' : '');
  heart.setAttribute('aria-hidden', 'true');
  const h = document.createElement('span');
  h.className = 'h';
  h.textContent = '❤️';
  const n = document.createElement('b');
  n.textContent = p.votes;
  heart.append(h, n);
  li.append(medal, body, heart);
  return li;
}

function demoRender() {
  const list = $('demoList');
  const sorted = [...demoItems].sort((a, b) => b.votes - a.votes);
  flip(list, () => list.replaceChildren(...sorted.map(demoCard)));
  demoItems.forEach((p) => { p.pop = false; p.bump = false; p.lead = false; });
}

function demoTick() {
  // 0~2: 글이 하나씩 '툭' 등장 → 3~5: 공감이 쌓여 순위가 바뀜 → 잠깐 쉬고 처음부터
  const s = demoStep % 9;
  if (s === 0) demoItems = [];
  if (s <= 2) demoItems.push({ ...DEMO[s], pop: true });
  if (s >= 3 && s <= 5) {
    const q = demoItems.find((p) => p.id === 'd2');
    const before = [...demoItems].sort((a, b) => b.votes - a.votes)[0].id;
    q.votes += 1; q.bump = true;
    const after = [...demoItems].sort((a, b) => b.votes - a.votes)[0].id;
    if (before !== after) q.lead = true;
  }
  if (s <= 5) demoRender();
  demoStep += 1;
}

function toggleDemo(show) {
  $('demo').hidden = !show;
  if (show && !demoTimer) {
    demoStep = 0;
    demoTick();
    demoTimer = setInterval(demoTick, 1300);
  } else if (!show && demoTimer) {
    clearInterval(demoTimer);
    demoTimer = 0;
  }
}

// ---------- 시작 ----------
drawQr($('heroQr'), joinUrl()); // 첫 화면 오른쪽 참여 QR(넓은 화면에서만 보여요)
setInterval(scheduleRender, 30000); // "3분 전" 같은 시간 표시 새로 고침
load();
connect();
if (params.get('stage') === '1') openStage();
