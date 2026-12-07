// 電車のホイールから開く TALK（トーク）。11/18 新しく作った。MUSIC・MAP は今までの物（train_music.js・HOME MAP）を使う。
//  ・窓は青いガラスの板で横に並ぶ：いちばん左が INBOX（届いた通知のカードの束）、その右に相手ごとのトーク窓。
//    手のひらを横に振る／つかんで引くと窓がスライドする。
//  ・通知は届くたびに上から降りてきて、INBOX のカードの束に積み重なる（たまっていく）。ホイールの表示も「2 NEW」に変わる。
//  ・カードはタップルのように左右へはじく：右＝その人の窓へスライドして返事／左＝あとで（下の「もどす」で束へ戻る）。
//  ・手（MediaPipe の点を train_wheel.js から受け取る）：ちょんとつまむ＝タップ／つまんで動かす＝カードをはじく・窓をスライド、
//    グー＝いちばん上のカードを決定（右へ）、両手のひら 0.8 秒＝閉じてホイールへ。マウス・タッチ・キーでも同じ事ができる。
//  相手を足すときは PEOPLE に 1 人足すだけ。
const Q = new URLSearchParams(location.search);
const hhmm = () => new Date().toTimeString().slice(0, 5);
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const pick = (a) => a[Math.floor(Math.random() * a.length)];
const TALK_SVG = `<svg viewBox="0 0 24 24" fill="none" stroke="#41d4ff" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 5.6A2.6 2.6 0 0 1 6.6 3h10.8A2.6 2.6 0 0 1 20 5.6v7.8a2.6 2.6 0 0 1-2.6 2.6H11l-4.6 4v-4h0A2.4 2.4 0 0 1 4 13.6z"/><path d="M8 8.4h8M8 11.6h5"/></svg>`;

// ---------------------------------------------------------------- 相手（ここに足せば窓が増える）
const PEOPLE = [
  { id: 'sana', name: 'さな', col: '#2f6bff', replies: ['もうすぐ着く', 'いま電車の中', '改札で待ってて', 'ありがとう'],
    pool: ['いまどのへん？駅に着いたら教えてね', '改札の前で待ってるね', '雨降ってきたよ、傘ある？', 'ごはんどこにする？'] },
  { id: 'jarvis', name: 'JARVIS', col: '#00a7c4', replies: ['消しておいて', 'そのままで', 'あとで見る'],
    pool: ['工房の作業台の照明がつけっぱなしです', 'ペットカメラ：猫が窓ぎわで寝ています', '工房のエアコンを 24° にしました'] },
  { id: 'mom', name: '母', col: '#e0702e', replies: ['いる', 'いらない', '遅くなる'],
    pool: ['夕飯いる？', '帰りに牛乳買ってきて', '荷物届いてたよ'] },
  { id: 'zemi', name: 'ゼミ', col: '#7a5cff', replies: ['了解です', '少し遅れます', '確認します'],
    pool: ['明日の展示の集合は 9:30 です', '発表の順番が決まりました', '資料は今夜中にお願いします'] },
];
const ST = { inbox: [], later: [], pos: 0, open: false };
const TH = Object.fromEntries(PEOPLE.map(p => [p.id, { msgs: [], unread: 0 }]));
function receive(pid, text, fresh = false) {
  const p = PEOPLE.find(x => x.id === pid), m = { pid, who: p.name, text, time: hhmm(), fresh };
  TH[pid].msgs.push({ me: false, text, time: m.time }); TH[pid].unread++;
  ST.inbox.unshift(m); return m;
}
receive('sana', 'いまどのへん？駅に着いたら教えてね'); receive('jarvis', '工房の作業台の照明がつけっぱなしです');
TH.sana.msgs.unshift({ me: true, text: 'いま会社出たよ', time: hhmm() });

// ---------------------------------------------------------------- 画面の部品
const css = document.createElement('link'); css.rel = 'stylesheet'; css.href = new URL('./train_apps.css', import.meta.url).href; document.head.appendChild(css);
const root = document.createElement('div'); root.id = 'apps'; root.setAttribute('aria-hidden', 'true');
root.innerHTML = `<div class="veil"></div><div class="stage">
  <section class="win" data-w="0" aria-label="TALK INBOX"></section>${PEOPLE.map((p, i) => `<section class="win" data-w="${i + 1}" aria-label="${esc(p.name)}"></section>`).join('')}</div>
  <div class="dots">${['', ...PEOPLE].map(() => '<i></i>').join('')}</div><button class="close" aria-label="閉じてホイールへ">×</button>
  <div class="help">手のひらを横に振る＝スライド　·　つまんで左右へ＝はじく　·　ちょんとつまむ＝タップ　·　グー＝決定　·　両手のひら＝閉じる</div>`;
document.body.appendChild(root);
const banner = document.createElement('div'); banner.id = 'apps-banner'; document.body.appendChild(banner);
const cur = document.createElement('div'); cur.className = 'hcur'; document.body.appendChild(cur);
const wins = [...root.querySelectorAll('.win')], dots = [...root.querySelectorAll('.dots i')], NW = wins.length;
let isOpen = false, pos = 0;
const say = (s) => window.TW?.toast?.(s);
const av = (p, s = 52) => `<div class="av" style="background:${p.col};width:${s}px;height:${s}px">${esc(p.name[0])}</div>`;

function renderInbox() {
  const el = wins[0], top = ST.inbox.slice(0, 3);
  el.innerHTML = `<div class="hd">${TALK_SVG}<b>TALK</b><span class="badge${ST.inbox.length ? '' : ' zero'}">${ST.inbox.length}</span></div>
    <div class="sub">届いた順に束になる · 右へはじいて返事、左へはじいて あとで</div>
    <div class="deck">${top.length ? top.map((m, k) => { const p = PEOPLE.find(x => x.id === m.pid); return `<div class="card${k === 0 ? ' top' : ''}${m.fresh ? ' new' : ''}" style="transform:translateY(${k * 16}px) scale(${1 - k * 0.05});opacity:${1 - k * 0.25};z-index:${10 - k}">
      <div class="who">${av(p)}<div><div class="nm">${esc(m.who)}</div><div class="tm">${m.time} · TALK</div></div></div><div class="msg">${esc(m.text)}</div>
      <div class="foot"><span>← あとで</span><span>返事 →</span></div><span class="stamp r">返事</span><span class="stamp l">あとで</span></div>`; }).join('')
    : '<div class="empty">ぜんぶ読みました · 新しい通知を待っています</div>'}</div>
    <div class="tray"><div class="people">${PEOPLE.map((p, i) => `<button data-go="${i + 1}" aria-label="${esc(p.name)} の窓へ">${av(p, 30)}<span>${esc(p.name)}</span>${TH[p.id].unread ? `<em>${TH[p.id].unread}</em>` : ''}</button>`).join('')}</div>
    ${ST.later.length ? `<div class="chips"><button data-act="restore">あとで ${ST.later.length} 件を束へもどす</button></div>` : ''}</div>`;
  for (const m of top) m.fresh = false;
  if (window.TW?.APPS?.[0]) window.TW.APPS[0].s = `${ST.inbox.length} NEW`;
}
function renderThread(i) {
  const p = PEOPLE[i - 1], t = TH[p.id], el = wins[i];
  el.innerHTML = `<div class="hd">${av(p, 34)}<b class="pn">${esc(p.name)}</b><button class="back" data-go="0" aria-label="INBOX へ戻る">INBOX</button></div>
    <div class="thread">${t.msgs.slice(-7).map(m => `<div class="bub${m.me ? ' me' : ''}">${esc(m.text)}<span>${m.time}</span></div>`).join('')}</div>
    <div class="sub">タップで返事を送る</div><div class="chips">${p.replies.map((r, k) => `<button data-act="send" data-k="${k}">${esc(r)}</button>`).join('')}</div>`;
  const th = el.querySelector('.thread'); th.scrollTop = th.scrollHeight;
}
function renderAll() { renderInbox(); for (let i = 1; i < NW; i++) renderThread(i); }
function layout() {
  wins.forEach((el, i) => {
    const d = i - pos, ad = Math.abs(d);
    el.style.transform = `translateX(${d * 600}px) translateZ(${-ad * 180}px) rotateY(${-d * 32}deg) scale(${1 - Math.min(ad, 1.5) * 0.1})`;
    el.style.opacity = ad > 1.7 ? 0 : 1 - ad * 0.38; el.style.zIndex = 10 - Math.round(ad * 3);
    el.classList.toggle('side', ad > 0.5); el.style.pointerEvents = isOpen && ad <= 0.5 ? 'auto' : 'none';
  });
  dots.forEach((d, i) => d.classList.toggle('on', i === Math.round(pos)));
}
function go(i) {
  const next = Math.max(0, Math.min(NW - 1, i));
  if (next !== pos) cancelHand();
  pos = next; layout();
  const p = PEOPLE[pos - 1]; if (p && TH[p.id].unread) { TH[p.id].unread = 0; ST.inbox = ST.inbox.filter(m => m.pid !== p.id); renderInbox(); }
}
function open(i = 0) {
  if (!isOpen) { root.classList.add('dragging'); requestAnimationFrame(() => root.classList.remove('dragging')); }
  isOpen = true; root.classList.add('on'); root.setAttribute('aria-hidden', 'false'); renderAll(); go(i);
}
function close() {
  if (!isOpen) return;
  if (window.__visionIntent?.surface === 'TALK') window.__visionIntent.stop();
  cancelHand();
  cancelPointer();
  isOpen = false; root.classList.remove('on'); root.setAttribute('aria-hidden', 'true');
  layout(); window.TW?.appClosed?.();
}

// ---------------------------------------------------------------- はじく（タップルの手触り）
function fling(dir) {
  const m = ST.inbox[0], el = wins[0].querySelector('.card.top'); if (!m) return;
  if (isOpen && window.__visionIntent?.surface === 'TALK') window.__visionIntent.commit(dir > 0 ? 'card:right' : 'card:left');
  if (el) { el.classList.remove('grab'); el.style.transition = 'transform .38s cubic-bezier(.3,.6,.4,1), opacity .38s'; el.style.transform = `translate(${dir * 720}px,-50px) rotate(${dir * 28}deg)`; el.style.opacity = 0; }
  setTimeout(() => {
    ST.inbox.shift();
    if (dir > 0) { const i = PEOPLE.findIndex(p => p.id === m.pid) + 1; renderThread(i); go(i); }
    else { ST.later.push(m); }
    renderInbox();
  }, el ? 330 : 0);
}
function dragCard(el, dx, dy) {
  el.style.transform = `translate(${dx}px,${dy * 0.35}px) rotate(${dx * 0.05}deg)`;
  el.querySelector('.stamp.r').style.opacity = Math.max(0, Math.min(1, dx / 110));
  el.querySelector('.stamp.l').style.opacity = Math.max(0, Math.min(1, -dx / 110));
}

// ---------------------------------------------------------------- つかむ：マウスも手も同じ道を通る
let G = null;
let pointerId = null, clickPointerId = null, waitHandRelease = false;
// 記録には表示中の会話文や名前を入れず、部品の番号だけを使う。
function talkTarget(el) {
  if (!el || !root.contains(el)) return null;
  const btn = el.closest('button');
  if (btn?.classList.contains('close')) return 'close';
  if (btn?.dataset.go != null) return 'go:' + btn.dataset.go;
  if (btn?.dataset.act === 'send') return 'send:' + btn.closest('.win').dataset.w + ':' + btn.dataset.k;
  if (btn?.dataset.act === 'restore') return 'restore';
  if (el.closest('.card.top')) return 'card';
  return null;
}
function down(x, y, src, t = document.elementFromPoint(x, y)) {
  if (G) return;
  if (!t || !root.contains(t)) return;
  const card = t.closest('.card.top'), btn = t.closest('button');
  if (btn) { if (src === 'hand') { G = { src, type: 'btn', el: btn }; btn.classList.add('press'); } return; }
  if (card) { G = { src, type: 'card', el: card, x0: x, y0: y }; card.classList.add('grab'); return; }
  if (t.closest('.thread')) return;   // 吹き出しの所は動かさない
  G = { src, type: 'stage', x0: x, pos0: pos }; root.classList.add('dragging');
}
function move(x, y, src) {
  if (G?.src !== src) return;
  if (G.type === 'card') { G.dx = x - G.x0; dragCard(G.el, G.dx, y - G.y0); }
  if (G.type === 'stage') { pos = Math.max(-0.35, Math.min(NW - 0.65, G.pos0 - (x - G.x0) / 600)); layout(); }
}
function restoreCard(el) {
  el.classList.remove('grab'); el.style.transform = 'translateY(0) scale(1)';
  el.querySelectorAll('.stamp').forEach(s => s.style.opacity = 0);
}
function cancelGrab(src) {
  if (G?.src !== src) return;
  if (G.type === 'btn') G.el.classList.remove('press');
  if (G.type === 'card') restoreCard(G.el);
  if (G.type === 'stage') { pos = G.pos0; root.classList.remove('dragging'); layout(); }
  G = null;
}
function up(src) {
  if (G?.src !== src) return; const g = G; G = null;
  if (g.type === 'btn') {
    if (src === 'hand' && window.TW?.talkAssist?.previous) H.confirmed = talkTarget(g.el);
    g.el.classList.remove('press'); g.el.click();
  }
  if (g.type === 'card') {
    if (Math.abs(g.dx || 0) > 110) {
      if (src === 'hand' && window.TW?.talkAssist?.previous) g.el.classList.add('assist-flung');
      fling(Math.sign(g.dx));
    } else restoreCard(g.el);
  }
  if (g.type === 'stage') {
    root.classList.remove('dragging');
    const moved = g.pos0 - pos; let to = Math.round(pos);
    if (Math.abs(moved) > 0.1 && to === Math.round(g.pos0)) to += moved > 0 ? -1 : 1;
    go(to);
  }
}
function cancelPointer(e) {
  if (e && e.pointerId !== pointerId) return;
  pointerId = null; clickPointerId = null;
  cancelGrab('mouse');
}
root.addEventListener('pointerdown', e => {
  if (e.button !== 0 || !e.isPrimary || pointerId !== null) return;
  waitHandRelease ||= H.pinch;
  cancelHand();
  pointerId = e.pointerId; clickPointerId = null;
  if (e.target.closest('button')) return;
  down(e.clientX, e.clientY, 'mouse');
  if (G?.src === 'mouse') (G.el || root).setPointerCapture(pointerId);
});
addEventListener('pointermove', e => {
  if (e.pointerId === pointerId) move(e.clientX, e.clientY, 'mouse');
});
addEventListener('pointerup', e => {
  if (e.pointerId !== pointerId) return;
  clickPointerId = pointerId; pointerId = null;
  up('mouse');
});
addEventListener('pointercancel', cancelPointer);
addEventListener('lostpointercapture', cancelPointer);
root.addEventListener('click', (e) => {
  const b = e.target.closest('button'); if (!b) return;
  if (e.detail > 0) {
    if (clickPointerId === null || (e.pointerId != null && e.pointerId !== clickPointerId)) return;
    clickPointerId = null;
  }
  if (isOpen && window.__visionIntent?.surface === 'TALK') window.__visionIntent.commit(talkTarget(b));
  if (b.classList.contains('close')) return close();
  if (b.dataset.go != null) return go(+b.dataset.go);
  if (b.dataset.act === 'restore') { ST.inbox.push(...ST.later); ST.later = []; renderInbox(); }
  if (b.dataset.act === 'send') {
    const i = +b.closest('.win').dataset.w, p = PEOPLE[i - 1], text = p.replies[+b.dataset.k];
    TH[p.id].msgs.push({ me: true, text, time: hhmm() }); renderThread(i); say(`${p.name} へ送りました`);
    if (Math.random() < 0.5) setTimeout(() => arrive(p.id), 5000 + Math.random() * 4000);   // ときどき返事が返ってくる
  }
});
addEventListener('keydown', (e) => {
  if (e.target.tagName === 'INPUT') return;
  if (!isOpen) {
    if (e.key.toLowerCase() === 't' && document.body.dataset.talkShortcut !== 'off' && !window.TW?.music?.isOpen) open(0);
    return;
  }
  if (e.key.toLowerCase() === 'k' && window.TW?.talkAssist && !e.repeat && !e.ctrlKey && !e.metaKey &&
      !e.target.isContentEditable && !['TEXTAREA', 'SELECT'].includes(e.target.tagName)) {
    cancelHand();
    say(window.TW.talkAssist.toggle() ? 'TALK 操作補助 ON' : 'TALK 操作補助 OFF');
  }
  if (e.key === 'Escape') close();
  else if (e.key === 'ArrowLeft') e.shiftKey ? fling(-1) : go(Math.round(pos) - 1);
  else if (e.key === 'ArrowRight') e.shiftKey ? fling(1) : go(Math.round(pos) + 1);
  else if (e.key === 'n' || e.key === 'N') arrive();
});

// ---------------------------------------------------------------- 手：入り口は 2 つ
//  hands()   … MediaPipe の点（train_wheel.html 単体。train_wheel.js が自前のカメラで見る）
//  handsCm() … 一等車の追跡（tracking.js の形：cm・画面の中心が原点。ブラウザでも wintd でも）
//  どちらも「画面の位置（px）・開いた手・グー・つまむ」にそろえて drive() へ渡す
const H = { x: 0, y: 0, pinch: false, fist: 0, fistDone: false, palmX: null, swipeT: 0, both: 0, last: null, selected: null, confirmed: null };
// 追跡の中断を「つまんで離した」と区別する。別の入力でつかんだカードはそのままにする。
function cancelHand() {
  if (H.last === null && G?.src !== 'hand') return;
  cancelGrab('hand');
  window.TW?.talkAssist?.reset();
  root.querySelectorAll('[data-intent]').forEach(el => delete el.dataset.intent);
  H.selected = null; H.confirmed = null;
  H.pinch = false; H.fist = 0; H.fistDone = false; H.both = 0;
  H.palmX = null; H.swipeT = 0; H.last = null;
  cur.classList.remove('on', 'pinch', 'idle');
  root.querySelectorAll('button.hov').forEach(b => b.classList.remove('hov'));
}
function cancelInputs() { cancelPointer(); cancelHand(); }
addEventListener('blur', cancelInputs);
document.addEventListener('visibilitychange', () => { if (document.hidden) cancelInputs(); });
function pose(h) {
  const d = (p, q) => Math.hypot(h[p].x - h[q].x, h[p].y - h[q].y), size = Math.max(1e-4, d(0, 9));
  const ext = (t, m) => d(t, 0) / Math.max(1e-4, d(m, 0)) > 1.35;
  let curl = 0; for (const [t, m] of [[8, 5], [12, 9], [16, 13], [20, 17]]) if (d(t, 0) / Math.max(1e-4, d(m, 0)) < 1.15) curl++;
  return { pr: d(4, 8) / size, open: ext(8, 5) && ext(12, 9) && ext(16, 13) && ext(20, 17), fist: curl >= 3, px: 1 - h[9].x, tx: 1 - (h[4].x + h[8].x) / 2, ty: (h[4].y + h[8].y) / 2 };
}
function hands(list, now, passive = false) {
  drive(list.map((h, k) => { const p = pose(h), was = k === 0 && H.pinch; return { x: p.tx * innerWidth, y: p.ty * innerHeight, px: p.px, open: p.open, fist: p.fist, pinch: was ? p.pr < 0.5 : p.pr < 0.33 }; }), now, passive);
}
function handsCm(list, scr, now, passive = false) {
  if (passive) { cancelHand(); return; }   // 閉じている間はホイールの方がカーソルを出す
  drive(list.map(h => {
    const x = (h.x / (scr.widthCm / 2) + 1) / 2 * innerWidth, y = (1 - h.y / (scr.heightCm / 2)) / 2 * innerHeight;
    const hasPinch = h.pinch !== undefined;   // wintd は「つまむ」を送らない → グーをつまむ（つかむ）の代わりにする
    return { x, y, ownerId: h.ownerId, handId: h.handId, timeMs: h.timeMs,
      px: x / innerWidth, open: !!h.open && !h.fist, fist: hasPinch ? !!h.fist : false, pinch: hasPinch ? !!h.pinch : !!h.fist };
  }), now, false);
}
// 展示用の Tracker で選別した手だけ、今開いている会話の部品に補助をかける。
function assistPoint(p) {
  const assist = window.TW?.talkAssist;
  if (!assist?.enabled || !assist.strength || p.ownerId == null || !p.handId || !Number.isFinite(p.timeMs)) return null;
  const pane = wins[Math.round(pos)];
  const box = pane.getBoundingClientRect();
  if (!box.width || !box.height) return null;
  const elements = [root.querySelector('.close'), ...pane.querySelectorAll('button, .card.top')];
  const targets = elements.map(el => {
    const r = el.getBoundingClientRect();
    return { id: talkTarget(el), left: (r.left - box.left) / box.width, right: (r.right - box.left) / box.width,
      top: (r.top - box.top) / box.height, bottom: (r.bottom - box.top) / box.height };
  });
  const point = { x: (p.x - box.left) / box.width, y: (p.y - box.top) / box.height };
  const sample = assist.sample({ windowId: 'TALK:' + pane.dataset.w, ownerId: p.ownerId, handId: p.handId,
    timeMs: p.timeMs, point, targets });
  return { x: box.left + sample.x * box.width, y: box.top + sample.y * box.height,
    element: elements[targets.findIndex(t => t.id === sample.target)] };
}
function drive(list, now, passive) {
  const trial = isOpen && !passive && window.__visionIntent?.surface === 'TALK' ? window.__visionIntent : null;
  if (pointerId !== null || waitHandRelease) {
    // ポインターと重なった握りは、一度離すまで新しい押下にしない。
    waitHandRelease = !!(list[0]?.pinch || list[0]?.fist);
    if (list.length) return;
  }
  if (!list.length) { trial?.sample(null, null, 'lost', null); cancelHand(); return; }
  const p = list[0], previous = H.selected;
  if (previous && (p.ownerId !== previous.ownerId || p.handId !== previous.handId ||
      p.timeMs < previous.timeMs || p.timeMs - previous.timeMs > 200)) cancelHand();
  const assisted = isOpen && !passive ? assistPoint(p) : null;
  const resumed = H.last === null;
  H.selected = p.ownerId != null ? p : null;
  const gap = (now - (H.last || now)) / 1000, dt = Math.min(0.1, gap); H.last = now;
  if (resumed || gap > 0.2) { H.palmX = null; H.x = p.x; H.y = p.y; }   // 手が途切れた後の 1 コマ目を「速く振った」と読まない
  if (assisted) { H.x = assisted.x; H.y = assisted.y; }
  else { H.x += (p.x - H.x) * 0.55; H.y += (p.y - H.y) * 0.55; }
  cur.style.left = H.x + 'px'; cur.style.top = H.y + 'px'; cur.classList.add('on'); cur.classList.toggle('idle', passive);
  if (passive) return;
  const hit = assisted?.element || document.elementFromPoint(H.x, H.y);
  const target = talkTarget(hit);
  if (target !== H.confirmed) H.confirmed = null;
  trial?.sample(p.x, p.y, p.pinch ? 'pinch' : p.fist ? 'fist' : p.open ? 'open' : 'point',
    target);
  const pin = p.pinch;
  if (assisted && G?.src === 'hand' && G.type === 'btn' && talkTarget(G.el) !== target) cancelGrab('hand');
  if (pin && !H.pinch) down(H.x, H.y, 'hand', hit); else if (pin) move(H.x, H.y, 'hand'); else if (H.pinch) up('hand');
  if (!isOpen || H.last === null) return;
  H.pinch = pin; cur.classList.toggle('pinch', pin);
  root.querySelectorAll('button.hov').forEach(b => b.classList.remove('hov'));
  root.querySelectorAll('[data-intent]').forEach(el => delete el.dataset.intent);
  if (assisted) {
    // 返信した時は会話の DOM が描き直されるため、同じ ID の新しいボタンを着色する。
    let selected = assisted.element;
    if (selected && !selected.isConnected) {
      selected = [...wins[Math.round(pos)].querySelectorAll('button, .card.top')].find(el => talkTarget(el) === target);
    }
    if (selected) selected.dataset.intent = H.confirmed === target ? 'confirmed' : 'candidate';
  } else hit?.closest('#apps button')?.classList.add('hov');
  // 手のひらを横に振る＝スライド
  if (!pin && p.open) {
    if (H.palmX != null && dt > 0) {
      const vx = (p.px - H.palmX) / dt;
      if (Math.abs(vx) > 1.8 && now - H.swipeT > 650) {
        go(Math.round(pos) + (vx < 0 ? 1 : -1));
        H.swipeT = now;
        return;
      }
    }
    H.palmX = p.px;
  } else H.palmX = null;
  // グー＝いちばん上のカードを決定（右へ）
  if (p.fist && !pin) { H.fist += dt; if (H.fist > 0.15 && !H.fistDone) { H.fistDone = true; if (Math.round(pos) === 0) fling(1); } } else { H.fist = 0; H.fistDone = false; }
  // 両手のひら 0.8 秒＝閉じる
  if (list.length >= 2 && p.open && list[1].open) { H.both += dt; if (H.both > 0.8) { H.both = 0; close(); } } else H.both = 0;
}

// ---------------------------------------------------------------- 通知がたまっていく
function arrive(pid = pick(PEOPLE).id) {
  const p = PEOPLE.find(x => x.id === pid), text = pick(p.pool);
  banner.innerHTML = `<b>TALK</b>${esc(p.name)}：${esc(text)}`; banner.className = 'on';
  setTimeout(() => {
    const r = wins[0].getBoundingClientRect(), b = banner.getBoundingClientRect();
    const seen = isOpen && Math.round(pos) === 0;
    const dx = seen ? r.left + r.width / 2 - (b.left + b.width / 2) : 0, dy = seen ? r.top + 120 - b.top : -80;
    banner.className = 'on fly'; banner.style.transform = `translate(calc(-50% + ${dx}px), ${dy}px) scale(.6)`;
    setTimeout(() => {
      banner.className = ''; banner.style.transform = '';
      receive(pid, text, true); renderInbox(); const i = PEOPLE.indexOf(p) + 1; renderThread(i);
      if (isOpen && Math.round(pos) === i) go(i);   // その人の窓を見ている時は既読
      const bd = wins[0].querySelector('.badge'); bd?.classList.add('bump'); setTimeout(() => bd?.classList.remove('bump'), 260);
    }, 520);
  }, 1700);
}
let nextAt = performance.now() + (Q.has('fast') ? 2500 : 8000);
(function tick() {
  const now = performance.now();
  if (!Q.has('quiet') && now > nextAt && !window.TW?.music?.isOpen) { arrive(); nextAt = now + (Q.has('fast') ? 4000 : 9000 + Math.random() * 8000); }
  requestAnimationFrame(tick);
})();
renderAll(); layout();

window.VisionApps = { open, close, hands, handsCm, cancelHand, arrive, fling, go, get isOpen() { return isOpen; }, ST, TH, PEOPLE };
if (Q.get('app')?.toUpperCase() === 'TALK') setTimeout(() => open(0), 300);
