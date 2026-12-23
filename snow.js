/* =========================================================
   눈 내리는 효과 + 크리스마스 장식 (시즌용)
   - 장식: 맨 위 솔잎 가랜드, 카드·커버 위 쌓인 눈, 제목 첫 글자 산타 모자
   - 배경과 화면 내용 사이에 그려서 플레이어·버튼을 가리지 않음
   - 클릭·스크롤을 막지 않음 (pointer-events: none)
   - 오른쪽 아래 ❄ 버튼으로 눈과 장식을 함께 끄고 켤 수 있고, 선택은 이 브라우저에 기억됨
   - '움직임 줄이기' 설정인 컴퓨터에서는 눈 개수를 반으로, 속도를 반으로
   - SEASON_END 날짜가 지나면 눈·장식·버튼 모두 자동으로 사라짐 (내년에 쓰려면 날짜만 바꾸면 됨)
   ========================================================= */
(function () {
  const SEASON_END = "2027-01-07";              // 이 날짜(한국 시간 0시)부터는 눈이 안 내림
  const KEY = "playlist-site:snow";             // "off"면 꺼 둔 상태

  if (Date.now() >= new Date(SEASON_END + "T00:00:00+09:00").getTime()) return;

  const reduce = window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches;
  let saved = null;
  try { saved = localStorage.getItem(KEY); } catch (e) {}
  let on = saved !== "off";
  // 컴퓨터에 '움직임 줄이기'(윈도우: 애니메이션 효과 끔)가 켜져 있으면 눈을 줄이고 더 천천히
  const CALM = reduce ? 0.5 : 1;

  /* ---------- 캔버스: 배경(z -2, -1) 위, 화면 내용 아래 ---------- */
  const cv = document.createElement("canvas");
  cv.setAttribute("aria-hidden", "true");
  cv.style.cssText = "position:fixed;inset:0;width:100%;height:100%;z-index:-1;pointer-events:none;";
  document.body.appendChild(cv);
  const ctx = cv.getContext("2d");

  /* ---------- 끄고 켜는 버튼 ---------- */
  const css = document.createElement("style");
  css.textContent = `
    .snow-toggle { position: fixed; right: 18px; bottom: 18px; z-index: 6; width: 38px; height: 38px;
      border-radius: 50%; border: 0; cursor: pointer; font-size: 18px; line-height: 38px; padding: 0;
      background: rgba(255,255,255,.16); color: #fff; backdrop-filter: blur(6px); -webkit-backdrop-filter: blur(6px);
      opacity: .75; transition: opacity .2s, background .2s; }
    .snow-toggle:hover { opacity: 1; background: rgba(255,255,255,.26); }
    .snow-toggle.off { opacity: .4; }
    .snow-toggle.off::after { content: ""; position: absolute; left: 9px; right: 9px; top: 50%; height: 2px;
      background: currentColor; transform: rotate(-45deg); border-radius: 1px; }`;
  document.head.appendChild(css);
  const btn = document.createElement("button");
  btn.className = "snow-toggle";
  btn.type = "button";
  btn.textContent = "❄";
  document.body.appendChild(btn);
  function drawBtn() {
    btn.classList.toggle("off", !on);
    btn.title = on ? "눈·장식 끄기" : "눈·장식 켜기";
    document.body.classList.toggle("xmas-off", !on);
    btn.setAttribute("aria-label", btn.title);
  }
  btn.onclick = () => {
    on = !on;
    try { localStorage.setItem(KEY, on ? "on" : "off"); } catch (e) {}
    drawBtn();
    if (on) start(); else stop();
  };
  drawBtn();

  /* ---------- 눈송이 그림 (미리 한 번 그려 두고 찍어서 씀) ---------- */
  function sprite(r) {
    const s = Math.ceil(r * 2 + 2), c = document.createElement("canvas");
    c.width = c.height = s;
    const g = c.getContext("2d"), m = s / 2;
    const grad = g.createRadialGradient(m, m, 0, m, m, r);
    grad.addColorStop(0, "rgba(255,255,255,1)");
    grad.addColorStop(0.45, "rgba(255,255,255,.85)");
    grad.addColorStop(1, "rgba(255,255,255,0)");
    g.fillStyle = grad;
    g.beginPath(); g.arc(m, m, r, 0, Math.PI * 2); g.fill();
    return c;
  }
  const SPRITES = [2.4, 3.6, 5.2, 7.2].map(sprite);   // 작은 것 = 멀리, 큰 것 = 가까이

  // 육각형 눈 결정 (가까운 눈 일부에만)
  function crystal(size) {
    const s = Math.ceil(size * 2 + 6), c = document.createElement("canvas");
    c.width = c.height = s;
    const g = c.getContext("2d"), m = s / 2;
    g.translate(m, m);
    g.strokeStyle = "rgba(255,255,255,.95)";
    g.lineCap = "round";
    g.shadowColor = "rgba(255,255,255,.8)"; g.shadowBlur = size * 0.35;
    for (let i = 0; i < 6; i++) {
      g.save(); g.rotate(i * Math.PI / 3);
      g.lineWidth = Math.max(1.2, size * 0.13);
      g.beginPath(); g.moveTo(0, 0); g.lineTo(0, -size); g.stroke();
      g.lineWidth = Math.max(1, size * 0.1);
      for (const [at, len] of [[0.45, 0.32], [0.72, 0.22]]) {      // 가지
        g.beginPath();
        g.moveTo(0, -size * at); g.lineTo(-size * len, -size * (at + len * 0.8));
        g.moveTo(0, -size * at); g.lineTo(size * len, -size * (at + len * 0.8));
        g.stroke();
      }
      g.restore();
    }
    g.beginPath(); g.fillStyle = "#fff"; g.arc(0, 0, Math.max(1, size * 0.14), 0, Math.PI * 2); g.fill();
    return c;
  }
  const CRYSTALS = [7, 9.5, 12].map(crystal);

  /* ---------- 눈송이 ---------- */
  let W = 0, H = 0, dpr = 1, flakes = [];
  function makeFlake(randomY) {
    const depth = Math.random();                         // 0 = 멀리, 1 = 가까이
    const layer = depth < 0.45 ? 0 : depth < 0.75 ? 1 : depth < 0.93 ? 2 : 3;
    // 가까운 눈(층 2·3) 중 일부는 눈 결정 모양으로, 천천히 돌면서
    const cr = layer >= 2 && Math.random() < 0.4 ? CRYSTALS[Math.floor(Math.random() * CRYSTALS.length)] : null;
    return {
      x: Math.random() * W,
      y: randomY ? Math.random() * H : -10 - Math.random() * 40,
      layer, cr, rot: Math.random() * Math.PI * 2, spin: (Math.random() - 0.5) * 0.9,
      speed: (18 + depth * 42 + Math.random() * 10) * CALM,   // 초당 px
      sway: 8 + Math.random() * 22,                       // 좌우 흔들림 폭
      swaySpeed: 0.4 + Math.random() * 0.9,
      phase: Math.random() * Math.PI * 2,
      alpha: 0.35 + depth * 0.55,
    };
  }
  function resize() {
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    W = window.innerWidth; H = window.innerHeight;
    cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const want = Math.round(Math.max(50, Math.min(260, W * H / 7000)) * CALM);
    while (flakes.length < want) flakes.push(makeFlake(true));
    flakes.length = want;
  }

  let raf = 0, last = 0, wind = 0, windTarget = 0, windTimer = 0;
  function frame(t) {
    raf = requestAnimationFrame(frame);
    const dt = Math.min(0.05, (t - (last || t)) / 1000);  // 탭을 오래 비웠다 와도 한 번에 튀지 않게
    last = t;
    // 바람: 가끔 방향이 천천히 바뀜
    windTimer -= dt;
    if (windTimer <= 0) { windTarget = (Math.random() - 0.5) * 30; windTimer = 4 + Math.random() * 6; }
    wind += (windTarget - wind) * Math.min(1, dt * 0.5);

    ctx.clearRect(0, 0, W, H);
    for (const f of flakes) {
      f.phase += f.swaySpeed * dt;
      f.y += f.speed * dt;
      f.x += (wind * (0.4 + f.layer * 0.25)) * dt;
      const x = f.x + Math.sin(f.phase) * f.sway;
      if (f.y > H + 10) Object.assign(f, makeFlake(false));
      if (f.x < -40) f.x += W + 80; else if (f.x > W + 40) f.x -= W + 80;
      ctx.globalAlpha = f.alpha;
      if (f.cr) {
        f.rot += f.spin * dt;
        ctx.save(); ctx.translate(x, f.y); ctx.rotate(f.rot);
        ctx.drawImage(f.cr, -f.cr.width / 2, -f.cr.height / 2);
        ctx.restore();
      } else {
        const sp = SPRITES[f.layer];
        ctx.drawImage(sp, x - sp.width / 2, f.y - sp.height / 2);
      }
    }
    ctx.globalAlpha = 1;
  }
  function start() {
    if (raf) return;
    cv.style.display = "";
    resize(); last = 0;
    raf = requestAnimationFrame(frame);
  }
  function stop() {
    cancelAnimationFrame(raf); raf = 0;
    ctx.clearRect(0, 0, W, H);
    cv.style.display = "none";
  }
  window.addEventListener("resize", () => { if (raf) resize(); });

  /* =========================================================
     크리스마스 장식
     ========================================================= */
  (function () {

  const css = document.createElement("style");
  css.id = "xmasDecoCss";
  css.textContent = `
    .xmas-top { position: fixed; left: 0; top: 0; width: 100%; height: 80px; z-index: 4; pointer-events: none; overflow: visible; }
        .xmas-top .tw { animation: xmasTw var(--d, 3s) ease-in-out infinite; animation-delay: var(--o, 0s); }
    @keyframes xmasTw { 0%,100% { opacity: 1; } 50% { opacity: .35; } }
    .xmas-top .swing { transform-box: fill-box; transform-origin: 50% 0; animation: xmasSw 4.5s ease-in-out infinite; animation-delay: var(--o, 0s); }
    @keyframes xmasSw { 0%,100% { transform: rotate(-4deg); } 50% { transform: rotate(4deg); } }
    .xmas-cap { position: absolute; left: -3px; right: -3px; top: -14px; height: 36px; pointer-events: none; z-index: 2; }
    .xmas-cap svg { width: 100%; height: 100%; display: block; overflow: visible; }
    #cover > .xmas-cap { top: -10px; }                  /* 재생 화면 큰 커버: 위의 날짜 글자에 닿지 않게 */
    .xmas-hat-char { position: relative; display: inline-block; }
    .xmas-hat { position: absolute; left: -.34em; top: -.46em; width: 1.18em; height: 1.18em; transform: rotate(-32deg);
      transform-origin: 40% 80%; pointer-events: none; filter: drop-shadow(0 2px 3px rgba(0,0,0,.35)); }
    body.xmas-off .xmas-top, body.xmas-off .xmas-cap, body.xmas-off .xmas-hat { display: none; }
    @media (prefers-reduced-motion: reduce) { .xmas-top .tw, .xmas-top .swing { animation-duration: 8s; } }
  `;
  document.head.appendChild(css);

  const NS = "http://www.w3.org/2000/svg";
  let seedN = 7;
  const rnd = () => ((seedN = (seedN * 9301 + 49297) % 233280) / 233280);

  /* ---------- 장식 1. 맨 위 솔잎 가랜드 + 오너먼트 ---------- */
  const top = document.createElementNS(NS, "svg");
  top.setAttribute("class", "xmas-top");
  top.setAttribute("aria-hidden", "true");
  document.body.appendChild(top);

  function sagPath(W, span, sag, y0) {
    const n = Math.max(2, Math.round(W / span)), seg = W / n;
    let d = `M0 ${y0}`;
    for (let i = 0; i < n; i++) d += ` Q${seg * i + seg / 2} ${y0 + sag * 2} ${seg * (i + 1)} ${y0}`;
    return d;
  }
  function pathEl(d, cls) { const p = document.createElementNS(NS, "path"); p.setAttribute("d", d); if (cls) p.setAttribute("class", cls); return p; }

  function drawGarland(W, small) {
    // 솔잎 줄(짧은 잎 획을 길 따라 촘촘히) + 매달린 오너먼트 + 사이사이 작은 불빛
    const d = sagPath(W, small ? 150 : 230, small ? 12 : 17, 6);
    const guide = pathEl(d); guide.setAttribute("fill", "none"); top.appendChild(guide);
    const len = guide.getTotalLength();
    const GREENS = ["#1c5233", "#24693f", "#2f7f4c", "#173f28", "#3a8f5a"];
    let needles = "", extras = "";
    const step = small ? 4.5 : 3.6;
    for (let L = 0; L < len; L += step) {
      const q = guide.getPointAtLength(L);
      for (let k = 0; k < 3; k++) {
        const a = rnd() * Math.PI * 2, l = (small ? 6 : 8) + rnd() * (small ? 5 : 7);
        const x2 = q.x + Math.cos(a) * l, y2 = q.y + Math.sin(a) * l * 0.75 + 1;
        needles += `<line x1="${q.x.toFixed(1)}" y1="${q.y.toFixed(1)}" x2="${x2.toFixed(1)}" y2="${y2.toFixed(1)}" stroke="${GREENS[Math.floor(rnd() * GREENS.length)]}"/>`;
      }
    }
    // 오너먼트: 늘어진 구간마다 가장 낮은 곳 근처에 1~2개
    const ORN = [["#d62839", "#8f1424"], ["#e8b923", "#9c7410"], ["#cfd8e3", "#7d8a99"], ["#2a6fdb", "#163f80"]];
    const spacing = small ? 75 : 115;
    let oi = 0;
    for (let L = spacing / 2; L < len; L += spacing) {
      const q = guide.getPointAtLength(L);
      if (q.x < 130 || q.x > W - 170) continue;          // 양쪽 위 모서리 버튼(목록·방송 연동) 자리는 비움
      oi++;
      const hang = 8 + rnd() * 10, R = (small ? 6 : 8) + rnd() * 2.5, cx = q.x, cy = q.y + hang + R;
      extras += `<g class="swing" style="--o:${(-rnd() * 4).toFixed(2)}s">
        <line x1="${cx}" y1="${q.y}" x2="${cx}" y2="${(cy - R - 2).toFixed(1)}" stroke="#c9b27a" stroke-width="1"/>
        <rect x="${(cx - 2.5).toFixed(1)}" y="${(cy - R - 3).toFixed(1)}" width="5" height="4" rx="1" fill="#c9b27a"/>
        <circle cx="${cx}" cy="${cy.toFixed(1)}" r="${R.toFixed(1)}" fill="url(#xo${oi % ORN.length})"/>
        <ellipse cx="${(cx - R * 0.35).toFixed(1)}" cy="${(cy - R * 0.35).toFixed(1)}" rx="${(R * 0.28).toFixed(1)}" ry="${(R * 0.18).toFixed(1)}" fill="#fff" opacity=".7"/></g>`;
    }
    // 솔잎 사이 작은 불빛
    for (let L = 20; L < len; L += small ? 38 : 46) {
      const q = guide.getPointAtLength(L + rnd() * 10);
      extras += `<circle class="tw" style="--d:${(2 + rnd() * 2).toFixed(2)}s;--o:${(-rnd() * 3).toFixed(2)}s"
        cx="${(q.x + (rnd() - .5) * 8).toFixed(1)}" cy="${(q.y + (rnd() - .3) * 6).toFixed(1)}" r="2.2" fill="#ffe7a0"
        style="filter:drop-shadow(0 0 4px #ffd76a)"/>`;
    }
    let defs = "<defs>";
    ORN.forEach(([c1, c2], i) => defs += `<radialGradient id="xo${(i + 1) % ORN.length}" cx=".35" cy=".35" r=".75">
      <stop offset="0" stop-color="${c1}"/><stop offset="1" stop-color="${c2}"/></radialGradient>`);
    defs += "</defs>";
    top.insertAdjacentHTML("beforeend", defs + `<g stroke-width="${small ? 1.6 : 2}" stroke-linecap="round">${needles}</g>` + extras);
  }

  function drawTop() {
    const W = window.innerWidth, small = W < 600;
    top.setAttribute("viewBox", `0 0 ${W} 80`);
    top.innerHTML = "";
    seedN = 7;
    drawGarland(W, small);
  }
  drawTop();
  window.addEventListener("resize", drawTop);

  /* ---------- 장식 2. 카드·커버 위에 쌓인 눈 ---------- */
  function smooth(pts) {   // 점들을 부드러운 곡선으로 (Catmull-Rom → 베지어)
    let d = `M${pts[0][0].toFixed(1)} ${pts[0][1].toFixed(1)}`;
    for (let i = 0; i < pts.length - 1; i++) {
      const p0 = pts[i - 1] || pts[i], p1 = pts[i], p2 = pts[i + 1], p3 = pts[i + 2] || p2;
      const c1 = [p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6];
      const c2 = [p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6];
      d += ` C${c1[0].toFixed(1)} ${c1[1].toFixed(1)} ${c2[0].toFixed(1)} ${c2[1].toFixed(1)} ${p2[0].toFixed(1)} ${p2[1].toFixed(1)}`;
    }
    return d;
  }
  function capSvg(seed) {
    // 동글동글한 눈 뭉치를 겹쳐서 만든 소복한 눈 (카드마다 모양이 조금씩 다름)
    let r = seed * 7919 + 104729; const R = () => ((r = (r * 9301 + 49297) % 233280) / 233280);
    const top0 = 15;                        // 카드 윗선 (캡 안에서의 y, 0~36)
    let shapes = `<rect x="3" y="${top0 - 5}" width="194" height="9" rx="4.5"/>`;
    // 윗면 둔덕: 가운데로 갈수록 큰 뭉치
    for (let x = 6; x < 196; x += 7 + R() * 7) {
      const t = x / 200, env = Math.sin(Math.PI * t) ** 0.7;
      const rad = 3.5 + env * (5 + R() * 4);
      shapes += `<ellipse cx="${x.toFixed(1)}" cy="${(top0 - 2 - env * 3 + R() * 2).toFixed(1)}" rx="${(rad * 1.25).toFixed(1)}" ry="${rad.toFixed(1)}"/>`;
    }
    // 앞으로 살짝 흘러내린 작은 뭉치
    for (let x = 14; x < 188; x += 16 + R() * 26) {
      if (R() < 0.55) shapes += `<ellipse cx="${x.toFixed(1)}" cy="${(top0 + 3 + R() * 2).toFixed(1)}" rx="${(3.5 + R() * 3.5).toFixed(1)}" ry="${(2.5 + R() * 2.5).toFixed(1)}"/>`;
    }
    // 양끝: 모서리를 감싸듯 둥글게
    shapes += `<ellipse cx="5" cy="${top0 + 1}" rx="5" ry="5"/><ellipse cx="195" cy="${top0 + 1}" rx="5" ry="5"/>`;
    return `<svg viewBox="0 0 200 36" preserveAspectRatio="none" aria-hidden="true">
      <defs><linearGradient id="cs${seed}" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stop-color="#c9d9ea" stop-opacity="0"/><stop offset=".45" stop-color="#c9d9ea" stop-opacity="0"/>
        <stop offset="1" stop-color="#aec4dc" stop-opacity="1"/></linearGradient>
        <filter id="cf${seed}" x="-5%" y="-40%" width="110%" height="180%"><feDropShadow dx="0" dy="2" stdDeviation="1.5" flood-color="#000" flood-opacity=".28"/></filter></defs>
      <mask id="cm${seed}"><g fill="#fff">${shapes}</g></mask>
      <g fill="#fdfeff" filter="url(#cf${seed})">${shapes}</g>
      <rect x="0" y="0" width="200" height="36" fill="url(#cs${seed})" mask="url(#cm${seed})"/>
    </svg>`;
  }
  let capSeed = 1;
  function addCap(el) {
    if (!el || el.querySelector(":scope > .xmas-cap")) return;
    if (getComputedStyle(el).position === "static") el.style.position = "relative";
    const cap = document.createElement("div");
    cap.className = "xmas-cap";
    cap.innerHTML = capSvg(capSeed++);
    el.appendChild(cap);
  }
  const capAll = () => document.querySelectorAll(".card .thumb, #cover").forEach(addCap);
  capAll();
  new MutationObserver(capAll).observe(document.getElementById("grid") || document.body, { childList: true });

  /* ---------- 장식 3. 제목 첫 글자 산타 모자 ---------- */
  function hat() {
    const h = document.getElementById("siteTitle");
    if (!h || h.querySelector(".xmas-hat") || !h.textContent.trim()) return;
    const t = h.textContent;
    h.innerHTML = `<span class="xmas-hat-char">${t[0]}<svg class="xmas-hat" viewBox="0 0 100 100" aria-hidden="true"><path d="M20 76 C26 46 46 22 74 12 C70 22 70 34 74 44 C80 54 86 62 88 72 Z" fill="#d6283a"/><path d="M48 32 C56 22 66 16 74 12 C71 22 70 32 73 42 C66 38 57 34 48 32 Z" fill="#a81b2b" opacity=".55"/><path d="M12 72 C30 66 66 64 94 70 C96 76 96 84 92 88 C66 82 32 84 12 90 C8 84 8 77 12 72 Z" fill="#fff"/><circle cx="76" cy="11" r="9" fill="#fff"/></svg></span>` + t.slice(1).replace(/[&<>]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" }[c]));
  }
  hat();
  const titleEl = document.getElementById("siteTitle");
  if (titleEl) new MutationObserver(() => { if (!titleEl.querySelector(".xmas-hat")) hat(); }).observe(titleEl, { childList: true, characterData: true, subtree: true });

  /* ---------- 장식 4. 재생 화면: 유튜브 플레이어 뒤로 살짝 겹친 트리(왼쪽)·선물 더미(오른쪽) ----------
     플레이어는 건드리지 않음(옮기면 영상이 다시 로딩됨). 플레이어가 있는 칸에 붙이고 위치만 맞춤.
     플레이어가 항상 맨 앞이라 영상을 가리지 않음. 화면이 좁으면(플레이어 옆자리가 없으면) 숨김. */
  (function () {
    const yt = document.querySelector(".yt-wrap"), col = yt && yt.parentElement;
    if (!yt || !col) return;
    const st = document.createElement("style");
    st.textContent = `
      .yt-wrap { position: relative; z-index: 3; }
      .xmas-yt { position: absolute; z-index: 2; pointer-events: none; }
      .xmas-yt svg { width: 100%; height: auto; display: block; overflow: visible; }
      .xmas-yt .xt-tw { animation: xmasTw var(--d, 2.6s) ease-in-out infinite; animation-delay: var(--o, 0s); }
      body.xmas-off .xmas-yt { display: none; }
      @media (max-width: 900px) { .xmas-yt { display: none; } }`;
    document.head.appendChild(st);
    if (getComputedStyle(col).position === "static") col.style.position = "relative";
    function tree() {
      let S = 17; const R = () => ((S = (S * 9301 + 49297) % 233280) / 233280);
      const cx = 100;
      // 층: [꼭대기 y, 아래 y, 반폭] — 위층이 아래층 위로 겹침
      const tiers = [[30, 86, 38], [56, 122, 56], [86, 160, 74], [120, 200, 92], [156, 238, 110]];
      let layers = "", clip = "", needles = "", snow = "", lights = "", orns = "";

      // 아래층부터 그려야 위층이 위로 겹침
      for (let i = tiers.length - 1; i >= 0; i--) {
        const [ty, by, hw] = tiers[i];
        // 바깥 선: 꼭대기에서 오른쪽 아래로 살짝 오목하게, 아래 가장자리는 들쭉날쭉한 잎 끝
        const teeth = 7 + i * 2;
        let d = `M${cx} ${ty} Q${cx + hw * 0.42} ${ty + (by - ty) * 0.62} ${cx + hw} ${by}`;
        for (let k = teeth; k >= 0; k--) {
          const x = cx - hw + (2 * hw) * k / teeth;
          const dip = k % 2 ? 7 + R() * 5 : 0;            // 홀수 점은 위로 들어감 → 뾰족한 잎 끝
          d += ` L${(x + (R() - .5) * 3).toFixed(1)} ${(by - dip + (k % 2 ? 0 : R() * 3)).toFixed(1)}`;
        }
        d += ` Q${cx - hw * 0.42} ${ty + (by - ty) * 0.62} ${cx} ${ty} Z`;
        // 위층이 아래층에 드리우는 그늘은 필터로 (층 경계가 선이 아니라 그늘로 보이게)
        layers += `<path d="${d}" fill="url(#xt-tg)" filter="url(#xt-ts)"/>`;
        clip += `<path d="${d}"/>`;
        // 잎 결: 아래 가장자리 근처 짧은 획
        for (let k = 0; k < 10 + i * 4; k++) {
          const t = R(), x = cx - hw * 0.92 + 2 * hw * 0.92 * t, y = by - 6 - R() * (14 + i * 3);
          const edge = Math.abs(t - .5) * 2;               // 가장자리일수록 바깥으로 기울게
          const ang = (t < .5 ? -1 : 1) * (20 + edge * 40) * Math.PI / 180;
          const len = 6 + R() * 6;
          needles += `<line x1="${x.toFixed(1)}" y1="${y.toFixed(1)}" x2="${(x + Math.sin(ang) * len).toFixed(1)}" y2="${(y + Math.cos(ang) * len).toFixed(1)}" stroke="${R() < .5 ? '#3d9a5c' : '#123f25'}" stroke-width="1.4" stroke-linecap="round" opacity=".7"/>`;
        }
        // 눈: 가장자리 위 군데군데 뭉쳐 있는 덩어리 (줄 맞춰 놓지 않음)
        const clumps = 2 + Math.round(i * 0.8);
        for (let k = 0; k < clumps; k++) {
          const t = (k + .3 + R() * .4) / clumps, x = cx - hw + 2 * hw * t, y = by - 9 - R() * 4;
          const w = 5 + R() * 6 + i * 1.1;
          snow += `<path d="M${(x - w).toFixed(1)} ${(y + 3).toFixed(1)} Q${(x - w * .6).toFixed(1)} ${(y - 4).toFixed(1)} ${x.toFixed(1)} ${(y - 3 - R() * 2).toFixed(1)} Q${(x + w * .7).toFixed(1)} ${(y - 4).toFixed(1)} ${(x + w).toFixed(1)} ${(y + 2).toFixed(1)} Q${x.toFixed(1)} ${(y + 6).toFixed(1)} ${(x - w).toFixed(1)} ${(y + 3).toFixed(1)} Z" fill="url(#xt-sn)"/>`;
        }
        // 전구: 층마다 트리를 감싸듯 아래로 처진 곡선 (앞쪽만 보이게)
        if (i > 0) {
          const ly = ty + (by - ty) * 0.55, lw = hw * 0.62, sag = 10 + i * 2;
          lights += `<path d="M${cx - lw} ${ly - 6} Q${cx} ${ly + sag} ${cx + lw} ${ly - 2}" fill="none" stroke="#3a2f1c" stroke-width=".9" opacity=".55"/>`;
          const LC = ["#ffe39a", "#ff7b8a", "#8fd8ff", "#ffe39a", "#b6ffbf"];
          for (let t = .1; t < 1; t += .16) {
            const x = (1 - t) * (1 - t) * (cx - lw) + 2 * (1 - t) * t * cx + t * t * (cx + lw);
            const y = (1 - t) * (1 - t) * (ly - 6) + 2 * (1 - t) * t * (ly + sag) + t * t * (ly - 2);
            const c = LC[Math.floor(R() * LC.length)];
            lights += `<g class="xt-tw" style="--d:${(1.8 + R() * 2).toFixed(2)}s;--o:${(-R() * 3).toFixed(2)}s">
              <circle cx="${x.toFixed(1)}" cy="${(y + 2).toFixed(1)}" r="5.5" fill="${c}" opacity=".3" style="filter:blur(1.5px)"/>
              <circle cx="${x.toFixed(1)}" cy="${(y + 2).toFixed(1)}" r="2.3" fill="${c}"/></g>`;
          }
        }
        // 오너먼트: 잎 끝에 매달린 것처럼
        const OC = [["#e0303f", "#8e1522"], ["#f0c03a", "#9a7008"], ["#3b7de0", "#183f7f"], ["#e8eef5", "#8b97a6"]];
        const on = 1 + Math.round(i * 0.7);
        for (let k = 0; k < on; k++) {
          const t = (k + .5) / on + (R() - .5) * .12, x = cx - hw * .8 + 1.6 * hw * t, y = by - 4 - R() * 18;
          const [c1, c2] = OC[Math.floor(R() * OC.length)], r = 4.6 + R() * 1.6;
          orns += `<line x1="${x.toFixed(1)}" y1="${(y - r - 5).toFixed(1)}" x2="${x.toFixed(1)}" y2="${(y - r).toFixed(1)}" stroke="#d8c58c" stroke-width=".8"/>
            <circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${r.toFixed(1)}" fill="${c1}"/>
            <path d="M${(x + r * .1).toFixed(1)} ${(y - r).toFixed(1)} A${r} ${r} 0 0 1 ${(x + r).toFixed(1)} ${(y + r * .1).toFixed(1)} A${r} ${r} 0 0 1 ${(x - r * .2).toFixed(1)} ${(y + r).toFixed(1)} Z" fill="${c2}" opacity=".45"/>
            <circle cx="${(x - r * .35).toFixed(1)}" cy="${(y - r * .35).toFixed(1)}" r="${(r * .28).toFixed(1)}" fill="#fff" opacity=".75"/>`;
        }
      }
      const star = `<g style="filter:drop-shadow(0 0 8px #ffd76a) drop-shadow(0 0 16px rgba(255,215,106,.5))">
        <path d="M100 6 L105.5 21 L121 21 L108.5 30.5 L113 46 L100 36.5 L87 46 L91.5 30.5 L79 21 L94.5 21 Z" fill="url(#xt-st)"/></g>`;
      const trunk = `<path d="M92 228 L108 228 L110 252 L90 252 Z" fill="#5c3a20"/><path d="M100 228 L108 228 L110 252 L101 252 Z" fill="#3f2715"/>`;
      const mound = `<path d="M8 262 Q30 246 70 250 Q100 244 130 250 Q172 246 194 262 Z" fill="url(#xt-gm)"/>`;
      function gift(x, y, w, h, c1, c2, rib) {
        return `<g><rect x="${x}" y="${y}" width="${w}" height="${h}" rx="2.5" fill="${c1}"/>
          <rect x="${x + w * .62}" y="${y}" width="${w * .38}" height="${h}" rx="2.5" fill="${c2}" opacity=".55"/>
          <rect x="${x + w / 2 - 3}" y="${y}" width="6" height="${h}" fill="${rib}"/>
          <rect x="${x}" y="${y + h * .32}" width="${w}" height="5" fill="${rib}"/>
          <path d="M${x + w / 2} ${y} C${x + w / 2 - 12} ${y - 12} ${x + w / 2 - 16} ${y - 2} ${x + w / 2} ${y} C${x + w / 2 + 12} ${y - 12} ${x + w / 2 + 16} ${y - 2} ${x + w / 2} ${y} Z" fill="${rib}"/></g>`;
      }
      const gifts = gift(36, 238, 38, 24, "#d62839", "#7d1420", "#f2c14e") + gift(128, 244, 34, 19, "#2a6fdb", "#163f80", "#f4f8ff") + gift(100, 248, 24, 15, "#2f9e5b", "#175e33", "#ffd36b");
      return `<svg viewBox="0 0 200 272" aria-hidden="true">
        <defs>
          <linearGradient id="xt-tg" gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="200" y2="40">
            <stop offset="0" stop-color="#2f8f52"/><stop offset=".5" stop-color="#22713f"/><stop offset="1" stop-color="#134a2a"/></linearGradient>
          <filter id="xt-ts" x="-10%" y="-10%" width="120%" height="130%"><feDropShadow dx="0" dy="3" stdDeviation="2.2" flood-color="#06180d" flood-opacity=".55"/></filter>
          <linearGradient id="xt-sn" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffffff"/><stop offset="1" stop-color="#cfe0f1"/></linearGradient>
          <linearGradient id="xt-gm" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#f4f9ff"/><stop offset="1" stop-color="#c7d8ea"/></linearGradient>
          <linearGradient id="xt-st" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff2a8"/><stop offset="1" stop-color="#f3b62a"/></linearGradient>
        </defs>
        <clipPath id="xt-tc">${clip}</clipPath>
        ${trunk}${layers}<g clip-path="url(#xt-tc)">${needles}</g>${lights}${snow}${orns}${mound}${gifts}${star}</svg>`;
    }
    function giftPile() {
      function gift(x, y, w, h, c1, c2, rib, snowTop) {
        return `<g><rect x="${x}" y="${y}" width="${w}" height="${h}" rx="3" fill="${c1}"/>
          <rect x="${x + w * .62}" y="${y}" width="${w * .38}" height="${h}" rx="3" fill="${c2}" opacity=".5"/>
          <rect x="${x}" y="${y}" width="${w}" height="${h * .14}" rx="3" fill="#fff" opacity=".14"/>
          <rect x="${x + w / 2 - 4}" y="${y}" width="8" height="${h}" fill="${rib}"/>
          <rect x="${x}" y="${y + h * .34}" width="${w}" height="7" fill="${rib}"/>
          <path d="M${x + w / 2} ${y} C${x + w / 2 - 16} ${y - 16} ${x + w / 2 - 22} ${y - 2} ${x + w / 2} ${y} C${x + w / 2 + 16} ${y - 16} ${x + w / 2 + 22} ${y - 2} ${x + w / 2} ${y} Z" fill="${rib}"/>
          ${snowTop ? `<path d="M${x + 2} ${y + 1} Q${x + w * .25} ${y - 5} ${x + w * .45} ${y} Q${x + w * .6} ${y + 3} ${x + 4} ${y + 4} Z" fill="#f4f9ff"/>` : ""}</g>`;
      }
      return `<svg viewBox="0 0 200 150" aria-hidden="true">
        <path d="M0 148 Q30 132 80 136 Q130 130 200 148 Z" fill="#e9f2fb" opacity=".9"/>
        ${gift(96, 70, 80, 72, "#2a6fdb", "#163f80", "#f4f8ff", true)}
        ${gift(20, 82, 70, 60, "#d62839", "#7d1420", "#f2c14e", false)}
        ${gift(52, 30, 54, 46, "#2f9e5b", "#175e33", "#ffd36b", true)}
        ${gift(150, 112, 42, 32, "#f0c03a", "#9a7008", "#d62839", false)}
      </svg>`;
    }
    const treeEl = document.createElement("div"), giftEl = document.createElement("div");
    treeEl.className = giftEl.className = "xmas-yt";
    treeEl.innerHTML = tree(); giftEl.innerHTML = giftPile();
    col.appendChild(treeEl); col.appendChild(giftEl);
    function place() {
      const x = yt.offsetLeft, y = yt.offsetTop, w = yt.offsetWidth, h = yt.offsetHeight;
      const yr = yt.getBoundingClientRect(), cr = col.getBoundingClientRect();
      // 남는 자리에 맞춰 크기 조절: 트리는 화면 왼쪽 끝을, 선물은 오른쪽 곡 목록 칸을 넘지 않게
      const tw = Math.min(190, (yr.left - 6) / 0.72), gw = Math.min(200, (cr.right - yr.right + 24) / 0.7);
      const th = tw * 272 / 200, gh = gw * 150 / 200;
      treeEl.style.visibility = tw < 85 ? "hidden" : "";
      giftEl.style.visibility = gw < 85 ? "hidden" : "";
      Object.assign(treeEl.style, { width: tw + "px", left: (x - tw * 0.72) + "px", top: (y + h - th + 14 * tw / 190) + "px" });
      Object.assign(giftEl.style, { width: gw + "px", left: (x + w - gw * 0.3) + "px", top: (y + h - gh + 10 * gw / 200) + "px" });
    }
    place();
    window.addEventListener("resize", place);
    if (window.ResizeObserver) new ResizeObserver(place).observe(col);
  })();
  })();

  if (on) start(); else cv.style.display = "none";
})();
