// =====================================================================
// 플리 점검 (관리 페이지)
//  - 재생 문제: 삭제·비공개, 외부 재생 막힘, 한국 지역 제한, 연령 제한
//  - 이름 확인: 곡명이 영상 제목과 다른 곡(띄어쓰기·글자 빠짐·오타), '가수 - 곡명' 형식이 아닌 곡
//  - 재생 실패 기록: 시청자 화면에서 실제로 재생에 실패한 곡 (play_errors)
//  - 편집 화면의 '이름 점검' 버튼: 지금 여는 플리만 확인
// admin.html 의 전역(all, edit, dirty, select, renderItems, renderTracks, openEditor, guardDirty 등)을 씀
// =====================================================================
(function () {
  const YT = "https://www.googleapis.com/youtube/v3";
  const esc = escapeHtml;

  /* ===================== 유튜브 조회 ===================== */
  async function ytGet(path, params) {
    const u = new URL(YT + path);
    u.search = new URLSearchParams({ ...params, key: cfg.YOUTUBE_API_KEY });
    const res = await fetch(u);
    const json = await res.json().catch(() => ({}));
    if (!res.ok) {
      const reason = json.error && json.error.errors && json.error.errors[0] && json.error.errors[0].reason;
      const e = new Error(reason || String(res.status));
      e.reason = reason; e.status = res.status;
      throw e;
    }
    return json;
  }
  /** 재생목록 항목 전체 (삭제·비공개 항목 포함) */
  async function rawItems(listId) {
    const out = [];
    let pageToken = "";
    for (let page = 0; page < 10; page++) {
      const j = await ytGet("/playlistItems", { part: "snippet,status", maxResults: "50", playlistId: listId,
                                                ...(pageToken ? { pageToken } : {}) });
      for (const it of j.items || []) {
        const sn = it.snippet || {};
        out.push({ pos: (sn.position ?? out.length) + 1, videoId: sn.resourceId && sn.resourceId.videoId,
                   title: sn.title || "", gone: !sn.videoOwnerChannelTitle,
                   priv: it.status && it.status.privacyStatus === "private" });
      }
      pageToken = j.nextPageToken;
      if (!pageToken) break;
    }
    return out;
  }
  /** 영상 정보 (제목·채널·상태) 50개씩 → Map(videoId → item) */
  async function videoInfo(ids) {
    const map = new Map();
    for (let i = 0; i < ids.length; i += 50) {
      const j = await ytGet("/videos", { part: "snippet,status,contentDetails", id: ids.slice(i, i + 50).join(","), maxResults: "50" });
      for (const v of j.items || []) map.set(v.id, v);
    }
    return map;
  }

  /* ===================== 재생 문제 판정 ===================== */
  function playProblems(v, gone, priv) {
    const out = [];
    if (!v || gone) { out.push(["red", priv ? "비공개" : "삭제·비공개"]); return out; }
    const st = v.status || {}, cd = v.contentDetails || {};
    if (st.privacyStatus === "private") out.push(["red", "비공개"]);
    if (["deleted", "rejected", "failed"].includes(st.uploadStatus)) out.push(["red", "삭제·거부됨"]);
    if (st.embeddable === false) out.push(["red", "외부 재생 막힘"]);
    const rr = cd.regionRestriction;
    if (rr && ((rr.blocked && rr.blocked.includes("KR")) || (rr.allowed && !rr.allowed.includes("KR"))))
      out.push(["red", "한국에서 막힘"]);
    if (cd.contentRating && cd.contentRating.ytRating === "ytAgeRestricted") out.push(["yel", "연령 제한"]);
    return out;
  }

  /* ===================== 이름 판정 ===================== */
  const NOISE_G = /\b(official|music video|video|mv|m\/v|lyrics?|audio|visualizer|live clip|live|performance|teaser|full ver\.?|full version|full|hd|4k|color coded|eng|han|rom|sub|subs|tv size|tv ver\.?)\b|가사|독음|해석|번역|고화질|이어폰|공식|뮤직비디오|라이브/gi;
  const NOISE_1 = new RegExp(NOISE_G.source, "i");
  function cleanVideo(s) {
    return String(s).normalize("NFC")
      .replace(/[\[【「『]([^\]】」』]*)[\]】」』]/g, (a, b) => (/[가-힣a-z0-9]/i.test(b) && !NOISE_1.test(b) ? " " + b + " " : " "))
      .replace(NOISE_G, " ").replace(/[|｜┃].*$/, " ").replace(/\s+/g, " ").trim();
  }
  const ft = s => s.replace(/\(?\s*\b(feat\.?|ft\.?|featuring|with)\s+[^)]*\)?/ig, " ");
  const norm = s => ft(String(s)).toLowerCase().replace(/[’'`"“”.,!?~…·・:;()\[\]{}=_/\\\-–—]/g, " ").replace(/\s+/g, " ").trim();
  const ns = s => norm(s).replace(/\s/g, "");
  const script = s => (/[가-힣]/.test(s) ? "K" : "") + (/[a-z]/i.test(s) ? "L" : "") + (/[ぁ-んァ-ン一-龯]/.test(s) ? "J" : "");
  function lev(a, b) {
    let prev = Array.from({ length: b.length + 1 }, (_, j) => j);
    for (let i = 1; i <= a.length; i++) {
      const cur = [i];
      for (let j = 1; j <= b.length; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      prev = cur;
    }
    return prev[b.length];
  }
  /** '가수 - 곡명 (원곡: …)' → { artist, title(메모 제외), note } */
  function splitSite(name) {
    const i = name.indexOf(" - ");
    if (i < 0) return null;
    const artist = name.slice(0, i).trim();
    let title = name.slice(i + 3).trim(), note = "";
    title = title.replace(/\s*\((?:원곡|커버|cover)[^)]*\)|\s*\([^()]*\bcover\)/gi, m => { note += m; return ""; }).trim();
    return { artist, title, note: note.trim() };
  }
  /** 곡명 단어 묶음 후보 (연속한 단어들) */
  function windows(core) {
    const w = core.split(/\s+/).filter(Boolean).slice(0, 14), out = [];
    for (let i = 0; i < w.length; i++) for (let j = i + 1; j <= w.length; j++) {
      const x = w.slice(i, j).join(" ").replace(/^[^\p{L}\p{N}(（]+|[^\p{L}\p{N})）]+$/gu, "");   // 앞뒤 기호(= - " 등) 빼기
      if (x) out.push(x);
    }
    return out;
  }
  /** 곡명이 영상 제목과 다른지 → { label, want(전체 이름) } 또는 null */
  function nameIssue(name, vtitle) {
    const sp = splitSite(name);
    if (!sp || !vtitle) return null;
    const st = sp.title, S = norm(st), SN = ns(st);
    if (SN.length < 2) return null;
    const vt = cleanVideo(vtitle);
    const cores = [...new Set([vt, ...vt.split(/\s+[-–—=]\s+|\s*[\/]\s*/)].map(c => c.trim()).filter(c => ns(c).length))];
    if (cores.some(c => (" " + norm(c) + " ").includes(" " + S + " "))) return null;
    const wins = [...new Set(cores.flatMap(windows))];
    const full = w => sp.artist + " - " + w + (sp.note ? " " + sp.note : "");
    // 띄어쓰기: 사이트 쪽이 덜 띄어 쓴 경우만 (사이트가 더 띄어 쓴 건 영상 제목 쪽 문제인 경우가 많음)
    const spaces = x => (norm(x).match(/ /g) || []).length;
    for (const w of wins) if (ns(w) === SN && norm(w) !== S && spaces(w) > spaces(st)) return { label: "띄어쓰기", want: full(w), site: st, vid: w };
    if (wins.some(w => ns(w) === SN)) return null;
    const lim = SN.length <= 4 ? 1 : 2;
    let best = null;
    for (const w of wins) {
      const WN = ns(w);
      // 글자가 빠졌거나(영상 쪽이 더 김) 같은 길이에서 틀린 경우만. 사이트 쪽이 더 긴 건 영상 제목이 줄여 쓴 경우가 많아서 제외
      if (WN.length < SN.length || WN.length - SN.length > lim || script(w) !== script(st)) continue;
      const d = lev(SN, WN);
      if (d >= 1 && d <= lim && (!best || d < best.d)) best = { d, w, WN };
    }
    if (best) {
      const label = best.WN.length - SN.length === best.d ? (best.d === 1 ? "한 글자 빠짐?" : "글자 빠짐?") : "오타?";
      return { label, want: full(best.w), site: st, vid: best.w };
    }
    return null;
  }
  /** '가수 - 곡명' 형식 문제 → { label, want|null } 또는 null */
  function formatIssue(name, channel) {
    const n = name;
    if (/[\u00A0\u3000\u2009\u202F\u200B]/.test(n)) {
      const f = n.replace(/[\u200B]/g, "").replace(/[\u00A0\u3000\u2009\u202F]/g, " ").replace(/\s+/g, " ").trim();
      return { label: "특수 공백", want: f };
    }
    if (/\s{2,}|^\s|\s$/.test(n)) return { label: "띄어쓰기 두 칸", want: n.replace(/\s+/g, " ").trim() };
    if (n.includes(" - ")) return null;
    if (/\s*[–—]\s*/.test(n)) return { label: "긴 줄표 –", want: n.replace(/\s*[–—]\s*/, " - ") };
    if (/^\S.*?\s-\S/.test(n)) return { label: "띄어쓰기 빠짐", want: n.replace(/^(\S.*?)\s-(\S)/, "$1 - $2") };
    if (/^.*?\S-\s/.test(n)) return { label: "띄어쓰기 빠짐", want: n.replace(/^(.*?\S)-\s/, "$1 - ") };
    if (/_/.test(n)) return { label: "밑줄 _", want: n.replace(/\s*_\s*/, " - ") };
    const ch = (channel || "").replace(/\s*-\s*Topic$/i, "").replace(/VEVO$/i, "").trim();
    return { label: "가수 없음", want: ch ? ch + " - " + n : null };
  }
  /** 한 곡 판정: 형식 문제가 먼저, 없으면 곡명 비교 */
  function checkName(t, v) {
    if (t.ok && t.ok === t.name) return null;
    const sn = v && v.snippet;
    const f = formatIssue(t.name, sn && sn.channelTitle);
    if (f) return { kind: "fmt", ...f };
    const n = sn ? nameIssue(t.name, sn.title) : null;
    return n ? { kind: "name", ...n } : null;
  }

  /* 글자 비교: 앞뒤 같은 부분은 그대로, 가운데 달라진 부분만 표시 → [사이트 쪽 HTML, 제안 쪽 HTML] */
  function diffHtml(a, b) {
    const A = [...a], B = [...b];
    let p = 0;
    while (p < A.length && p < B.length && A[p] === B[p]) p++;
    let q = 0;
    while (q < A.length - p && q < B.length - p && A[A.length - 1 - q] === B[B.length - 1 - q]) q++;
    const pre = esc(A.slice(0, p).join("")), suf = esc(A.slice(A.length - q).join(""));
    const ma = A.slice(p, A.length - q).join(""), mb = B.slice(p, B.length - q).join("");
    const show = x => esc(x).replace(/ /g, "&nbsp;");
    const left = pre + (ma ? `<del>${show(ma)}</del>` : mb ? '<span class="gap"></span>' : "") + suf;
    const right = pre + (mb ? `<ins>${show(mb)}</ins>` : "") + suf;
    return [left, right];
  }

  /* 곡 이름 하나만 바로 저장 (플리 점검 화면용) */
  const ser = t => ({ name: t.name.trim(), videoId: t.videoId || null, ...(t.ok ? { ok: t.ok } : {}) });
  async function saveTrack(p, videoId, patch) {
    const tracks = p.tracks.map(x => ({ ...x }));
    const k = tracks.findIndex(x => x.videoId === videoId);
    if (k < 0) throw new Error("곡을 찾지 못했어요. 목록이 바뀌었을 수 있어요.");
    Object.assign(tracks[k], patch);
    if (tracks[k].ok && tracks[k].ok !== tracks[k].name) delete tracks[k].ok;
    const { error } = await db.from("playlists").update({ tracks: tracks.map(ser) }).eq("id", p.id);
    if (error) throw new Error("저장 실패: " + error.message);
    p.tracks = tracks;
    return tracks[k];
  }

  /* ===================== 플리 점검 화면 ===================== */
  const panel = $("chkPanel");
  const CODE_TXT = { 100: "삭제·비공개", 101: "외부 재생 막힘", 150: "외부 재생 막힘" };
  const LAST_KEY = "playlist-site:last-check";
  let tab = "play", running = false, result = null;   // result: { play: [...groups], names: [...rows], total, lists, failedLists }
  let editingRow = null;

  $("chkBtn").onclick = () => {
    if (!guardDirty()) return;
    edit = null; dirty = false;
    ["editor", "editorEmpty", "builder", "ovPanel"].forEach(id => $(id).classList.add("hidden"));
    panel.classList.remove("hidden");
    renderItems();
    draw();
    loadFails();
  };
  $("ckTabs").querySelectorAll("button").forEach(b => b.onclick = () => { tab = b.dataset.t; draw(); });
  $("chkRun2").onclick = run;

  function lastText() {
    let t = null;
    try { t = localStorage.getItem(LAST_KEY); } catch (e) { /* 무시 */ }
    return t ? new Date(+t).toLocaleString("ko-KR", { month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit" }) : "없음";
  }
  function startBlock() {
    return `<div class="ck-start"><div style="font-size:17px">${running ? "점검하는 중이에요…" : "아직 점검하지 않았어요"}</div>
      <p>모든 플레이리스트(${all.filter(p => p.yt_list_id).length}개)를 한 번에 확인해요. 보통 10초쯤 걸려요.</p>
      <div class="what"><span class="tag">삭제·비공개</span><span class="tag">외부 재생 막힘</span><span class="tag">한국 지역 제한</span>
        <span class="tag">연령 제한</span><span class="tag">곡명 오타·띄어쓰기</span><span class="tag">가수 - 곡명 형식</span></div>
      <div style="margin-top:22px"><button type="button" class="btn primary" data-run ${running ? "disabled" : ""}>${running ? "점검 중…" : "점검 시작"}</button></div>
      <p style="margin:12px 0 0;font-size:12px">마지막 점검: ${lastText()}</p></div>`;
  }

  function draw() {
    const tabs = $("ckTabs");
    tabs.querySelectorAll("button").forEach(b => b.classList.toggle("sel", b.dataset.t === tab));
    const setN = (t, n, cls) => { const s = tabs.querySelector(`[data-t="${t}"] .n`); s.textContent = n == null ? "" : n; s.className = "n " + (n ? cls : ""); s.style.display = n == null ? "none" : ""; };
    const nameLeft = result ? result.names.filter(r => !r.done && !r.okd).length : null;
    setN("play", result ? result.play.reduce((a, g) => a + g.rows.length, 0) : null, "red");
    setN("name", nameLeft, "yel");
    $("ckBar").classList.toggle("hidden", !result);
    $("ckPlay").classList.toggle("hidden", tab !== "play");
    $("ckName").classList.toggle("hidden", tab !== "name");
    $("ckFails").classList.toggle("hidden", tab !== "fails");
    if (tab === "play") drawPlay();
    if (tab === "name") drawNames();
    panel.querySelectorAll("[data-run]").forEach(b => b.onclick = run);
  }

  function drawPlay() {
    const box = $("ckPlay");
    if (!result) { box.innerHTML = startBlock(); return; }
    box.innerHTML = "";
    if (!result.play.length) box.innerHTML = '<p class="ck-empty">재생에 문제 있는 곡이 없어요. 🎉</p>';
    for (const g of result.play) {
      const el = document.createElement("div");
      el.className = "cgroup";
      el.innerHTML = `<div class="cgroup-head"><div class="th"></div>
          <div class="nm">${esc(g.p.title)}<small>${g.rows.length}곡</small></div>
          <button type="button" class="btn small">편집 열기</button></div>` +
        g.rows.map(r => `<div class="crow"><span class="no">${r.pos}</span>
          <span class="tn">${esc(r.name)}<small>${esc(r.videoId || "")}</small></span>
          <span class="tags">${r.pr.map(([c, t]) => `<span class="tag ${c}">${esc(t)}</span>`).join("")}</span>
          ${r.link ? `<a class="btn small" href="https://www.youtube.com/watch?v=${encodeURIComponent(r.videoId)}" target="_blank" rel="noopener">유튜브</a>` : "<span></span>"}</div>`).join("");
      if (g.p.cover_path) el.querySelector(".th").style.backgroundImage = `url("${coverUrl(g.p.cover_path)}")`;
      el.querySelector(".cgroup-head .btn").onclick = () => select(g.p.id);
      box.appendChild(el);
    }
    if (result.failedLists.length) box.insertAdjacentHTML("beforeend",
      `<p class="hint" style="margin-top:12px">확인하지 못한 플리: ${result.failedLists.map(esc).join(", ")}</p>`);
  }

  let showOk = false;
  function drawNames() {
    const box = $("ckName");
    if (!result) { box.innerHTML = startBlock(); return; }
    editingRow = null;
    const vis = r => showOk ? true : !r.okd;
    const nameRows = result.names.filter(r => r.kind === "name" && vis(r));
    const fmtRows = result.names.filter(r => r.kind === "fmt" && vis(r));
    const okCount = result.names.filter(r => r.okd).length;
    const fixable = fmtRows.filter(r => !r.done && !r.okd && r.want).length;
    box.innerHTML = "";
    if (!nameRows.length && !fmtRows.length) box.innerHTML = '<p class="ck-empty">확인할 이름이 없어요. 🎉</p>';
    const section = (title, rows, right) => {
      if (!rows.length) return;
      box.insertAdjacentHTML("beforeend", `<div class="ck-sub"><h4>${title} · ${rows.length}</h4><span class="space"></span>${right}</div>`);
      const g = document.createElement("div");
      g.className = "cgroup";
      rows.forEach(r => g.appendChild(nameRow(r)));
      box.appendChild(g);
    };
    section("곡명이 영상 제목과 달라요", nameRows, '<span class="hint">영상 제목이 틀린 경우도 있으니 확인 후 고치세요</span>');
    section("‘가수 - 곡명’ 형식이 아니에요", fmtRows, fixable > 1 ? `<button type="button" class="btn small" id="ckFixAll">제안대로 모두 고치기 (${fixable})</button>` : "");
    if (okCount) box.insertAdjacentHTML("beforeend", `<div class="ck-foot"><a id="ckShowOk">${showOk ? "괜찮음으로 둔 이름 숨기기" : `괜찮음으로 둔 이름 ${okCount}개 보기`}</a></div>`);
    const so = $("ckShowOk"); if (so) so.onclick = () => { showOk = !showOk; drawNames(); };
    const fa = $("ckFixAll"); if (fa) fa.onclick = fixAll;
  }

  function nameRow(r) {
    const el = document.createElement("div");
    el.__r = r;
    el.className = "nrow" + (r.done || r.okd ? " done" : "");
    const [l, rr] = r.kind === "name" ? diffHtml(r.site, r.vid) : r.want ? diffHtml(r.t.name, r.want) : [esc(r.t.name), '<span style="opacity:.5">영상 채널 이름을 찾지 못했어요. 직접 수정해 주세요.</span>'];
    const k2 = r.kind === "name" ? "영상" : "제안";
    el.innerHTML = `<div class="th"></div>
      <div class="nbody"><div class="where">${esc(r.p.title)} · ${r.no}번 <span class="tag ${r.kind === "fmt" ? "red" : "yel"}">${esc(r.label)}</span></div>
        <div class="cmp"><span class="k">사이트</span><span class="site">${l}</span><span class="k">${k2}</span><span>${rr}</span></div></div>
      <div class="nacts"></div>`;
    if (r.p.cover_path) el.querySelector(".th").style.backgroundImage = `url("${coverUrl(r.p.cover_path)}")`;
    const acts = el.querySelector(".nacts");
    if (r.done) acts.innerHTML = "✓ 고쳐서 저장했어요";
    else if (r.okd) {
      acts.innerHTML = '<span>괜찮음으로 표시함</span><button type="button" class="btn small">되돌리기</button>';
      acts.querySelector("button").onclick = () => act(r, el, async () => { await saveTrack(r.p, r.t.videoId, { ok: null }); r.okd = false; });
    } else {
      acts.innerHTML = (r.want ? `<button type="button" class="btn small primary" data-a="fix">${r.kind === "name" ? "영상 제목대로 고치기" : "제안대로 고치기"}</button>` : "") +
        '<button type="button" class="btn small" data-a="ok">괜찮음</button><button type="button" class="btn small" data-a="edit">직접 수정</button>';
      acts.querySelectorAll("button").forEach(b => b.onclick = () => {
        const a = b.dataset.a;
        if (a === "fix") act(r, el, () => rename(r, r.want));
        if (a === "ok") act(r, el, async () => { await saveTrack(r.p, r.t.videoId, { ok: r.t.name }); r.okd = true; });
        if (a === "edit") openEdit(r, el);
      });
    }
    return el;
  }

  async function act(r, el, fn) {
    el.querySelectorAll("button").forEach(b => (b.disabled = true));
    try { await fn(); }
    catch (e) { toast(e.message, 6000); }
    drawNames(); draw();
  }
  /** 이름을 바꾸고 다시 판정: 문제가 없어지면 '고침', 남아 있으면 새 판정으로 갱신 */
  async function rename(r, newName) {
    const t = await saveTrack(r.p, r.t.videoId, { name: newName });
    r.t = t;
    const again = checkName(t, r.v);
    if (!again) { r.done = true; return; }
    Object.assign(r, again, { done: false });
    toast("저장했어요. 아직 영상 제목과 달라서 목록에 남겨 뒀어요.", 4000);
  }

  function openEdit(r, el) {
    if (editingRow && editingRow !== el && editingRow.isConnected) {
      const inp = editingRow.querySelector(".ein");
      if (inp && inp.value !== inp.defaultValue && !confirm("고치던 이름이 있어요. 버리고 다른 곡을 고칠까요?")) return;
      drawNames();
      el = [...$("ckName").querySelectorAll(".nrow")].find(x => x.__r === r) || el;
    }
    editingRow = el;
    el.classList.add("editing");
    const site = el.querySelector(".cmp .site");
    site.innerHTML = `<input class="ein" type="text"><div class="ehint">Enter 저장 · Esc 취소</div>`;
    const inp = site.querySelector("input");
    inp.value = inp.defaultValue = r.t.name;
    const acts = el.querySelector(".nacts");
    acts.innerHTML = '<button type="button" class="btn small primary">저장</button><button type="button" class="btn small">취소</button>';
    const [sv, cc] = acts.querySelectorAll("button");
    const save = () => {
      const v = inp.value.replace(/\s+/g, " ").trim();
      if (!v) return toast("이름을 입력해 주세요.");
      if (v === r.t.name) { drawNames(); return; }
      act(r, el, () => rename(r, v));
    };
    sv.onclick = save;
    cc.onclick = () => drawNames();
    inp.addEventListener("keydown", e => {
      if (e.key === "Enter") { e.preventDefault(); save(); }
      if (e.key === "Escape") { e.preventDefault(); drawNames(); }
    });
    inp.focus();
    inp.setSelectionRange(inp.value.length, inp.value.length);
  }

  async function fixAll() {
    const rows = result.names.filter(r => r.kind === "fmt" && !r.done && !r.okd && r.want);
    if (!rows.length || !confirm(`${rows.length}곡의 이름을 제안대로 고칠까요?`)) return;
    let fail = 0;
    for (const r of rows) { try { await rename(r, r.want); } catch (e) { fail++; } }
    toast(fail ? `${rows.length - fail}곡 고침, ${fail}곡 실패` : `${rows.length}곡을 고쳤어요.`);
    drawNames(); draw();
  }

  async function run() {
    if (running) return;
    running = true;
    result = null;
    draw();
    const bar = $("chkBar");
    bar.classList.remove("hidden"); bar.firstElementChild.style.width = "0";
    $("ckBar").classList.remove("hidden");
    $("chkRun2").disabled = true;
    const lists = all.filter(p => p.yt_list_id);
    const res = { play: [], names: [], total: 0, failedLists: [] };
    const fails = await fetchFails();
    const failMap = new Map((fails || []).map(f => [f.video_id, f]));
    try {
      for (let n = 0; n < lists.length; n++) {
        const p = lists[n];
        $("chkSum").textContent = `${n + 1} / ${lists.length} · ${p.title}`;
        let items;
        try { items = await rawItems(p.yt_list_id); }
        catch (e) {
          if (e.status === 403 && e.reason !== "playlistNotFound") throw e;
          res.failedLists.push(p.title + (e.reason === "playlistNotFound" ? " (재생목록 없음·비공개)" : " (" + e.message + ")"));
          continue;
        }
        const ids = [...new Set([...items.map(i => i.videoId), ...p.tracks.map(t => t.videoId)].filter(Boolean))];
        const info = await videoInfo(ids);
        res.total += p.tracks.length;
        // 재생 문제
        const rows = [];
        for (const it of items) {
          const pr = playProblems(info.get(it.videoId), it.gone, it.priv || /private/i.test(it.title));
          const f = failMap.get(it.videoId);
          if (f) pr.push(["yel", `재생 실패 ${f.count}회`]);
          if (!pr.length) continue;
          const tr = p.tracks.find(t => t.videoId === it.videoId);
          rows.push({ pos: it.pos, videoId: it.videoId, pr, link: !it.gone && it.videoId,
                      name: tr ? tr.name : (it.gone ? "(이름을 알 수 없는 영상)" : it.title) });
        }
        if (rows.length) res.play.push({ p, rows });
        // 이름 확인
        p.tracks.forEach((t, i) => {
          if (!t.videoId) return;
          const v = info.get(t.videoId);
          const okd = !!(t.ok && t.ok === t.name);
          const iss = checkName(okd ? { ...t, ok: null } : t, v);
          if (iss) res.names.push({ p, t, v, no: i + 1, okd, ...iss });
        });
        bar.firstElementChild.style.width = Math.round((n + 1) / lists.length * 100) + "%";
      }
      result = res;
      try { localStorage.setItem(LAST_KEY, String(Date.now())); } catch (e) { /* 무시 */ }
      const np = res.play.reduce((a, g) => a + g.rows.length, 0), nn = res.names.filter(r => !r.okd).length;
      $("chkSum").textContent = `${lists.length}개 플리 · ${res.total}곡 확인 · 재생 문제 ${np}곡 · 이름 확인 ${nn}곡` +
        (res.failedLists.length ? ` · 확인 못 한 플리 ${res.failedLists.length}개` : "");
    } catch (e) {
      $("chkSum").textContent = "";
      toast(e.status === 403
        ? "유튜브 API가 요청을 거부했어요. 오늘 사용량을 다 썼거나 API 키 설정 문제예요. (" + e.message + ")"
        : "점검 중 오류가 났어요: " + e.message, 8000);
    } finally {
      running = false;
      $("chkRun2").disabled = false;
      setTimeout(() => bar.classList.add("hidden"), 800);
      draw();
    }
  }

  /* 재생 실패 기록 */
  async function fetchFails() {
    const { data, error } = await db.from("play_errors").select("*").order("last_at", { ascending: false }).limit(200);
    if (error) console.warn("play_errors:", error.message);
    return error ? null : data;
  }
  async function loadFails() {
    const box = $("ckFailList");
    box.innerHTML = '<p class="hint">불러오는 중…</p>';
    const data = await fetchFails();
    const n = $("ckTabs").querySelector('[data-t="fails"] .n');
    n.textContent = data ? data.length : ""; n.style.display = data ? "" : "none";
    $("chkFailClear").classList.toggle("hidden", !data || !data.length);
    if (!data) { box.innerHTML = '<p class="hint">기록을 불러오지 못했어요.</p>'; return; }
    if (!data.length) { box.innerHTML = '<p class="ck-empty">아직 기록된 재생 실패가 없어요.</p>'; return; }
    const g = document.createElement("div");
    g.className = "cgroup";
    g.innerHTML = data.map(f => {
      const p = all.find(x => x.id === f.playlist_id);
      const when = new Date(f.last_at).toLocaleString("ko-KR", { month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit" });
      return `<div class="crow" data-v="${esc(f.video_id)}"><span class="no">${f.count}회</span>
        <span class="tn">${esc(f.track_name || f.video_id)}<small>${esc(p ? p.title : "삭제된 플리")} · 마지막 ${when}</small></span>
        <span class="tags"><span class="tag red">${CODE_TXT[f.code] || "오류 " + f.code}</span></span>
        <span style="display:flex;gap:4px"><a class="btn small" href="https://www.youtube.com/watch?v=${encodeURIComponent(f.video_id)}" target="_blank" rel="noopener">유튜브</a><button type="button" class="btn small" data-del>지우기</button></span></div>`;
    }).join("");
    g.querySelectorAll("[data-del]").forEach(b => b.onclick = async () => {
      const v = b.closest(".crow").dataset.v;
      const { error } = await db.from("play_errors").delete().eq("video_id", v);
      if (error) return toast("지우지 못했어요: " + error.message, 6000);
      loadFails();
    });
    box.innerHTML = "";
    box.appendChild(g);
  }
  $("chkFailClear").onclick = async () => {
    if (!confirm("재생 실패 기록을 모두 지울까요?")) return;
    const { error } = await db.from("play_errors").delete().neq("video_id", "");
    if (error) return toast("지우지 못했어요: " + error.message, 6000);
    loadFails();
  };

  /* ===================== 편집 화면: 이름 점검 ===================== */
  let ed = null;          // { info: Map(videoId → video), onlyBad }
  const edBtn = document.createElement("button");
  edBtn.type = "button"; edBtn.className = "btn small"; edBtn.textContent = "이름 점검";
  $("addTrackBtn").parentNode.insertBefore(edBtn, $("addTrackBtn"));

  const _openEditor = openEditor;
  openEditor = function (p) { ed = null; _openEditor(p); };
  const _renderTracks = renderTracks;
  renderTracks = function () { _renderTracks(); if (ed) decorate(); };

  edBtn.onclick = async () => {
    if (!edit) return;
    const ids = [...new Set(edit.tracks.map(t => t.videoId).filter(Boolean))];
    if (!ids.length) return toast("유튜브에서 불러온 곡이 없어서 점검할 수 없어요.");
    edBtn.disabled = true; edBtn.textContent = "점검 중…";
    try {
      const info = await videoInfo(ids);
      ed = { info, onlyBad: ed ? ed.onlyBad : false };
      renderTracks();
    } catch (e) {
      toast(e.status === 403 ? "유튜브 API가 요청을 거부했어요. (" + e.message + ")" : "점검 중 오류가 났어요: " + e.message, 7000);
    } finally {
      edBtn.disabled = false; edBtn.textContent = "이름 점검";
    }
  };

  function judge(t) {
    if (!t.videoId) return { name: null, play: [] };
    const v = ed.info.get(t.videoId);
    return { v, name: checkName(t, v), play: playProblems(v, !v, false).filter(([c]) => c === "red") };
  }

  function decorate() {
    const box = $("tracks");
    box.querySelectorAll(".ncmp").forEach(e => e.remove());
    const old = document.querySelector(".nchk-sum"); if (old) old.remove();
    const rows = [...box.querySelectorAll(".tr")];
    let nName = 0, nPlay = 0;
    rows.forEach((r, i) => {
      const t = edit.tracks[i];
      if (!t) return;
      const j = judge(t);
      if (j.name) nName++;
      if (j.play.length) nPlay++;
      decorateRow(r, t, j);
    });
    const sum = document.createElement("div");
    sum.className = "nchk-sum";
    sum.innerHTML = `<span>${edit.tracks.length}곡 점검 · <span class="${nName ? "nY" : ""}">확인 필요 ${nName}곡</span> · <span class="${nPlay ? "nR" : ""}">재생 문제 ${nPlay}곡</span></span>
      <span class="space"></span><label class="toggle ${ed.onlyBad ? "on" : ""}"><i></i>문제 있는 곡만 보기</label>
      <button type="button" class="btn small" data-close>닫기</button>`;
    sum.querySelector(".toggle").onclick = () => { ed.onlyBad = !ed.onlyBad; renderTracks(); };
    sum.querySelector("[data-close]").onclick = () => { ed = null; renderTracks(); };
    box.before(sum);
  }

  function decorateRow(r, t, j) {
    const next = r.nextElementSibling;
    if (next && next.classList.contains("ncmp")) next.remove();
    r.classList.toggle("flag", !!j.name);
    r.classList.toggle("flag-red", !j.name && !!j.play.length);
    const vidEl = r.querySelector(".vid, .ntag");
    const bad = j.name || j.play.length;
    r.style.display = ed.onlyBad && !bad ? "none" : "";
    if (vidEl) {
      if (bad) {
        vidEl.className = "ntag tag " + (j.name ? (j.name.kind === "fmt" ? "red" : "yel") : "red");
        vidEl.textContent = j.name ? j.name.label : j.play[0][1];
      } else {
        vidEl.className = "vid";
        vidEl.textContent = t.videoId || "직접 추가";
      }
    }
    // 입력할 때마다 다시 판정 (그 줄만)
    const inp = r.querySelector("input");
    if (inp && !inp.__nchk) {
      inp.__nchk = true;
      inp.addEventListener("input", () => { if (ed) decorateRow(r, t, judge(t)); });
    }
    if (!bad) return;
    const c = document.createElement("div");
    c.className = "ncmp";
    let lines = "";
    if (j.name) {
      const right = j.name.kind === "name" ? diffHtml(j.name.site, j.name.vid)[1]
                  : j.name.want ? diffHtml(t.name, j.name.want)[1] : '<span style="opacity:.6">영상 채널 이름을 찾지 못했어요. 직접 고쳐 주세요.</span>';
      lines += `<span class="k">${j.name.kind === "name" ? "영상" : "제안"}</span><span>${right}</span>`;
    }
    if (j.play.length) {
      if (lines) lines += '<span class="br"></span>';
      lines += `<span class="k">재생</span><span class="red">${j.play.map(x => x[1]).join(", ")} · 유튜브 뮤직에서 다른 영상으로 바꿔야 해요</span>`;
    }
    c.innerHTML = `<span></span><div class="box">${lines}</div><span class="acts">${j.name ? (j.name.want ? '<button type="button" class="btn small primary" data-a="fix">고치기</button>' : "") + '<button type="button" class="btn small" data-a="ok">괜찮음</button>' : ""}</span>`;
    c.querySelectorAll("button").forEach(b => b.onclick = () => {
      if (b.dataset.a === "fix") { t.name = j.name.want; if (inp) inp.value = t.name; }
      if (b.dataset.a === "ok") t.ok = t.name;
      dirty = true;
      decorateRow(r, t, judge(t));
      updateSum();
    });
    c.style.display = r.style.display;
    r.after(c);
  }
  function updateSum() {
    const s = document.querySelector(".nchk-sum");
    if (!s || !edit) return;
    let nName = 0, nPlay = 0;
    edit.tracks.forEach(t => { const j = judge(t); if (j.name) nName++; if (j.play.length) nPlay++; });
    const spans = s.querySelectorAll("span > span");
    spans[0].textContent = `확인 필요 ${nName}곡`; spans[0].className = nName ? "nY" : "";
    spans[1].textContent = `재생 문제 ${nPlay}곡`; spans[1].className = nPlay ? "nR" : "";
  }

  // 테스트용으로 판정 함수 노출
  window.__nameCheck = { nameIssue, formatIssue, checkName, cleanVideo, diffHtml };
})();
