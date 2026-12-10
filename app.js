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

function visiblePosts() {
  let arr = [...state.posts.values()];
  if (state.filter !== 'all') arr = arr.filter((p) => p.kind === state.filter);
  return arr.sort(state.sort === 'top' ? byTop : byNew);
}

function postEl(p, i) {
  const li = document.createElement('li');
  li.className = 'post' + (state.fresh.has(p.id) ? ' pop' : '');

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

function render() {
  const arr = visiblePosts();
  $('feed').replaceChildren(...arr.map(postEl));
  $('empty').hidden = arr.length > 0;

  let votes = 0;
  for (const p of state.posts.values()) votes += p.votes;
  $('statPosts').textContent = state.posts.size;
  $('statVotes').textContent = votes;
  $('stageCount').textContent = state.posts.size;
  $('stageVotes').textContent = votes;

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
}

function connect() {
  const live = $('live');
  sb.channel('posts-' + ROOM)
    .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'posts', filter: 'room=eq.' + ROOM },
      (payload) => upsert(payload.new, true))
    .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'posts', filter: 'room=eq.' + ROOM },
      (payload) => upsert(payload.new, false))
    .subscribe((status) => {
      if (status === 'SUBSCRIBED') {
        live.classList.add('on');
        $('liveText').textContent = '실시간 연결됨 · LIVE';
        load(); // 연결되는 사이에 올라온 글도 놓치지 않게 한 번 더
      } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT' || status === 'CLOSED') {
        live.classList.remove('on');
        $('liveText').textContent = '다시 연결 중…';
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
  const top = [...state.posts.values()].sort(byTop).slice(0, 6);
  const items = top.map((p, i) => {
    const li = document.createElement('li');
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
    li.append(m, t, v);
    return li;
  });
  if (!items.length) {
    const li = document.createElement('li');
    li.textContent = 'QR을 찍고 첫 한 줄을 남겨 주세요! ✨';
    items.push(li);
  }
  $('stageList').replaceChildren(...items);

  const latest = [...state.posts.values()].sort(byNew).slice(0, 8)
    .map((p) => `${KIND_ICON[p.kind] || ''} ${p.body} — ${p.nickname || '익명'}`)
    .join('      ·      ');
  const tick = $('tickerText');
  const text = latest || '📣 지금 이 방의 응원·질문판 — QR 찍고 한 줄 남기기';
  if (tick.textContent !== text) tick.textContent = text;
}

function openStage() {
  const url = joinUrl();
  $('qrUrl').textContent = url.replace(/^https?:\/\//, '');
  try {
    const qr = window.qrcode(0, 'M');
    qr.addData(url);
    qr.make();
    $('qr').innerHTML = qr.createSvgTag(8, 0);
  } catch (err) {
    console.error(err);
    $('qr').textContent = 'QR을 만들지 못했어요';
  }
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

// ---------- 시작 ----------
$('statRoom').textContent = ROOM;
setInterval(scheduleRender, 30000); // "3분 전" 같은 시간 표시 새로 고침
load();
connect();
if (params.get('stage') === '1') openStage();
