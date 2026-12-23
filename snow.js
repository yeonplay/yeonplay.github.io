/* =========================================================
   눈 내리는 효과 (크리스마스 시즌용)
   - 배경과 화면 내용 사이에 그려서 플레이어·버튼을 가리지 않음
   - 클릭·스크롤을 막지 않음 (pointer-events: none)
   - 오른쪽 아래 ❄ 버튼으로 끄고 켤 수 있고, 선택은 이 브라우저에 기억됨
   - '움직임 줄이기' 설정인 컴퓨터에서는 눈 개수를 반으로, 속도를 반으로
   - SEASON_END 날짜가 지나면 자동으로 꺼짐 (내년에 쓰려면 날짜만 바꾸면 됨)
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
    btn.title = on ? "눈 끄기" : "눈 내리게 하기";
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
  const SPRITES = [2, 3, 4.3, 6].map(sprite);   // 작은 것 = 멀리, 큰 것 = 가까이

  /* ---------- 눈송이 ---------- */
  let W = 0, H = 0, dpr = 1, flakes = [];
  function makeFlake(randomY) {
    const depth = Math.random();                         // 0 = 멀리, 1 = 가까이
    const layer = depth < 0.45 ? 0 : depth < 0.75 ? 1 : depth < 0.93 ? 2 : 3;
    return {
      x: Math.random() * W,
      y: randomY ? Math.random() * H : -10 - Math.random() * 40,
      layer,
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
      const sp = SPRITES[f.layer];
      ctx.globalAlpha = f.alpha;
      ctx.drawImage(sp, x - sp.width / 2, f.y - sp.height / 2);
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
  if (on) start(); else cv.style.display = "none";
})();
