/* =========================================================
   DOKSANBES — Ana Uygulama (kullanıcı ekranları)
   ========================================================= */
"use strict";

const App = (() => {
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
  const REDUCED = matchMedia("(prefers-reduced-motion: reduce)").matches;

  const RESULT_TR = { won: "Kazandı", lost: "Kaybetti", cancelled: "İptal", pending: "Beklemede" };
  const STATUS_TR = { scheduled: "Yaklaşan", live: "CANLI", finished: "Tamamlandı" };

  let matches = [];          // tüm maçlar (taslak/arşiv de dahil)
  let favorites = new Set();
  let filter = "all";
  let query = "";
  let league = "";
  let currentView = "matches";

  /* =========================================================
     YARDIMCILAR
     ========================================================= */
  const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const fmtDate = d => { const [y, m, day] = d.split("-"); return `${day}.${m}.${y}`; };

  function toast(msg, kind = "ok") {
    const box = $("#toasts");
    const t = document.createElement("div");
    t.className = "toast " + kind;
    t.innerHTML = `<span class="toast__ic">${kind === "err" ? "⚠️" : "✓"}</span><span>${esc(msg)}</span>`;
    box.appendChild(t);
    setTimeout(() => { t.classList.add("out"); setTimeout(() => t.remove(), 420); }, 2600);
  }

  let userTouched = false;
  window.addEventListener("pointerdown", () => { userTouched = true; }, { once: true, capture: true });
  function haptic(ms = 8) {
    if (!userTouched) return; // Chrome, gerçek dokunmadan önce titreşimi bloklar
    try { navigator.vibrate && navigator.vibrate(ms); } catch (e) {}
  }

  function timeGreet() {
    const h = new Date().getHours();
    if (h < 6) return "İyi geceler";
    if (h < 12) return "Günaydın";
    if (h < 18) return "İyi günler";
    return "İyi akşamlar";
  }

  /* =========================================================
     SPLASH
     ========================================================= */
  function runSplash() {
    const splash = $("#splash");
    const bar = $("#splashBar");
    let p = 0;
    const dur = REDUCED ? 200 : 1450;
    const t0 = performance.now();
    const tick = now => {
      p = Math.min((now - t0) / dur, 1);
      const e = 1 - Math.pow(1 - p, 3);
      if (bar) bar.style.width = Math.round(e * 100) + "%";
      if (p < 1) requestAnimationFrame(tick);
      else {
        splash.classList.add("is-done");
        setTimeout(() => splash.remove(), 700);
        revealInit();
      }
    };
    requestAnimationFrame(tick);
    /* güvenlik: asla takılmaz */
    setTimeout(() => {
      if (document.body.contains(splash)) { splash.classList.add("is-done"); setTimeout(() => splash.remove(), 700); revealInit(); }
    }, 3200);
  }

  /* =========================================================
     REVEAL (scroll)
     ========================================================= */
  let revealIO = null;
  function revealInit() {
    if (REDUCED) { $$(".reveal").forEach(e => e.classList.add("in")); return; }
    revealIO = new IntersectionObserver(ents => {
      ents.forEach(en => { if (en.isIntersecting) { en.target.classList.add("in"); revealIO.unobserve(en.target); } });
    }, { threshold: 0.15 });
    $$(".reveal").forEach(e => revealIO.observe(e));
  }
  function watchReveal(root = document) {
    if (REDUCED) { $$(".reveal", root).forEach(e => e.classList.add("in")); return; }
    if (!revealIO) return revealInit();
    $$(".reveal", root).forEach(e => { if (!e.classList.contains("in")) revealIO.observe(e); });
  }

  /* =========================================================
     SEKME GEÇİŞİ
     ========================================================= */
  function switchTab(name) {
    if (name === currentView) return;
    currentView = name;
    $$(".tab").forEach(t => t.classList.toggle("is-active", t.dataset.tab === name));
    $$(".view").forEach(v => v.classList.toggle("is-active", v.dataset.view === name));
    const idx = ["matches", "favorites", "wallet", "events", "admin"].indexOf(name);
    $("#tabInd").style.transform = `translateX(${idx * 100}%)`;
    haptic(6);
    closeDetail();
    closeEvent();
    const view = $("#view-" + name);
    view.querySelector(".view__scroll").scrollTop = 0;
    watchReveal(view);
    if (name === "favorites") renderFavorites();
    if (name === "admin" && window.Admin) window.Admin.onOpen();
    if (name === "matches") renderMatches();
    if (name === "events") renderEvents();
    if (name === "wallet") renderWallet();
  }

  /* =========================================================
     FİLTRELEME
     ========================================================= */
  function visibleMatches() {
    const T = DB.todayStr(), TM = DB.tomorrowStr();
    return matches.filter(m => {
      if (m.publish !== "published") return false;
      if (league && m.league !== league) return false;
      if (query) {
        const hay = (m.home + " " + m.away + " " + m.league).toLocaleLowerCase("tr");
        if (!hay.includes(query)) return false;
      }
      switch (filter) {
        case "today": return m.date === T;
        case "tomorrow": return m.date === TM;
        case "upcoming": return m.date > T && m.status !== "finished";
        case "finished": return m.status === "finished" || m.date < T;
        case "won": return hasResult(m, "won");
        case "lost": return hasResult(m, "lost");
        default: return true;
      }
    });
  }

  const predCache = {};
  async function predsFor(id) {
    if (!predCache[id]) predCache[id] = await DB.getPredictions(id);
    return predCache[id];
  }
  /* Tüm tahminleri tek seferde yükle (filtreleme öncesi hazır olsun) */
  async function preloadPreds() {
    invalidate();
    const all = await DB.getAllPredictions();
    all.forEach(p => {
      (predCache[p.matchId] = predCache[p.matchId] || []).push(p);
    });
    for (const k in predCache) predCache[k].sort((a, b) => b.odds - a.odds);
  }
  function hasResult(m, kind) {
    const p = predCache[m.id];
    return p ? p.some(x => x.result === kind) : false;
  }
  function invalidate() { for (const k in predCache) delete predCache[k]; }

  /* =========================================================
     KART RENDER
     ========================================================= */
  function statusBadge(m, preds) {
    if (m.status === "live") return `<span class="status" style="background:rgba(244,63,94,.16);border-color:rgba(244,63,94,.45);color:#fda4af">● CANLI</span>`;
    if (m.status === "finished" || m.date < DB.todayStr()) {
      const oc = DB.matchOutcome(preds);
      if (oc === "won") return `<span class="status won">Kazandı ✓</span>`;
      if (oc === "lost") return `<span class="status lost">Kaybetti ✗</span>`;
      if (oc === "mixed") return `<span class="status mixed">Karışık</span>`;
      return `<span class="status finished">Tamamlandı</span>`;
    }
    if (m.date === DB.todayStr()) return `<span class="status">Bugün</span>`;
    return `<span class="status finished">${fmtDate(m.date)}</span>`;
  }

  function crest(ab, color) {
    return `<span class="crest" style="--c:${esc(color || "#334155")}">${esc((ab || "?").toUpperCase())}</span>`;
  }

  function cardHTML(m, preds, i) {
    const isFav = favorites.has(m.id);
    const main = preds[0];
    const rest = preds.slice(1, 3);
    const more = preds.length > 3 ? `<span class="predpill more">+${preds.length - 3} tahmin</span>` : "";
    const conf = main ? main.confidence : 0;
    const oc = DB.matchOutcome(preds);

    const pills = preds.slice(0, 3).map(p => {
      let cls = "";
      if (p.result === "won") cls = "won";
      else if (p.result === "lost") cls = "lost";
      else if (p.result === "cancelled") cls = "cancelled";
      return `<span class="predpill ${cls}">${esc(p.label)} <b>${p.odds.toFixed(2)}</b></span>`;
    }).join("");

    return `
    <article class="mcard" data-id="${m.id}" style="animation-delay:${Math.min(i * 60, 360)}ms" tabindex="0" role="button" aria-label="${esc(m.home)} – ${esc(m.away)} detayları">
      <div class="mcard__top">
        <span class="mcard__league"><i></i>${esc(m.league)}</span>
        <button class="favbtn ${isFav ? "is-fav" : ""}" data-fav="${m.id}" aria-label="Favori" aria-pressed="${isFav}">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="${isFav ? "currentColor" : "none"}" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M20.8 5.6a5.2 5.2 0 0 0-7.4 0L12 7l-1.4-1.4a5.2 5.2 0 1 0-7.4 7.4L12 21.4l8.8-8.4a5.2 5.2 0 0 0 0-7.4z"/></svg>
        </button>
      </div>
      <div class="mcard__teams">
        <div class="team">${crest(m.ha, m.hc)}<span class="tname">${esc(m.home)}</span></div>
        <div class="mcard__vs">
          <b>${esc(m.time)}</b>
          <span>${fmtDate(m.date)}</span>
          ${m.status === "live" ? `<em class="live">CANLI</em>` : ""}
        </div>
        <div class="team">${crest(m.aa, m.ac)}<span class="tname">${esc(m.away)}</span></div>
      </div>
      <div class="preds">${pills}${more}</div>
      <div class="mcard__foot">
        <div class="conf">
          <div class="conf__top"><span>Güven</span><b>%${conf}</b></div>
          <div class="conf__bar"><i data-w="${conf}"></i></div>
        </div>
        ${statusBadge(m, preds)}
      </div>
    </article>`;
  }

  /* =========================================================
     MAÇLAR LİSTESİ
     ========================================================= */
  async function renderMatches() {
    const list = $("#matchList");
    await preloadPreds();
    const vis = visibleMatches();

    /* sıralama: önce yaklaşan maçlar (yakın → uzak), sonra tamamlananlar (yeni → eski) */
    const T = DB.todayStr();
    const isDone = m => m.status === "finished" || m.date < T;
    vis.sort((a, b) => {
      const da = isDone(a), db = isDone(b);
      if (da !== db) return da ? 1 : -1;
      return da
        ? (b.date + b.time).localeCompare(a.date + a.time)
        : (a.date + a.time).localeCompare(b.date + b.time);
    });

    if (!vis.length) {
      list.innerHTML = "";
      $("#matchEmpty").hidden = false;
    } else {
      $("#matchEmpty").hidden = true;
      list.innerHTML = vis.map((m, i) => cardHTML(m, predCache[m.id] || [], i)).join("");
    }
    animateBars(list);
    watchReveal(list);
    renderPerf();
    renderLeagueOptions();
  }

  function animateBars(root) {
    requestAnimationFrame(() => {
      $$(".conf__bar i", root).forEach(i => { i.style.width = i.dataset.w + "%"; });
    });
  }

  /* =========================================================
     PERFORMANS KARTI (şeffaflık)
     ========================================================= */
  async function renderPerf() {
    const s = await DB.stats();
    const set = (id, v) => { const el = $(id); if (el) el.textContent = v; };
    set("#perfRate", s.rate); set("#perfWon", s.won); set("#perfLost", s.lost);
    set("#perfCancel", s.cancelled); set("#perfTotal", s.decided);
    const ring = $("#perfRing");
    if (ring) {
      ring.style.setProperty("--p", s.day.rate);
      const t = $("#perfRingTxt");
      if (t) t.textContent = (s.day.won + s.day.lost) ? s.day.rate + "%" : "–";
    }
    const put = (bar, txt, o) => {
      const b = $(bar); if (b) b.style.width = o.rate + "%";
      const t = $(txt); if (t) t.textContent = o.won + "/" + (o.won + o.lost);
    };
    put("#dayBar", "#dayTxt", s.day);
    put("#weekBar", "#weekTxt", s.week);
    put("#monthBar", "#monthTxt", s.month);
  }

  /* =========================================================
     FAVORİLER
     ========================================================= */
  async function renderFavorites() {
    await preloadPreds();
    const favs = await DB.getFavorites();
    favorites = new Set(favs.map(f => f.matchId));
    const list = $("#favList");
    const items = matches.filter(m => favorites.has(m.id) && m.publish !== "draft");

    if (!items.length) {
      list.innerHTML = "";
      $("#favEmpty").hidden = false;
      return;
    }
    $("#favEmpty").hidden = true;
    list.innerHTML = items.map((m, i) => cardHTML(m, predCache[m.id] || [], i)).join("");
    animateBars(list);
    watchReveal(list);
  }

  async function toggleFav(id) {
    haptic(14);
    const added = await DB.toggleFavorite(id);
    if (added) {
      favorites.add(id);
      toast("Favorilere eklendi ♥");
      if ("Notification" in window && Notification.permission === "default") {
        try { Notification.requestPermission(); } catch (e) {}
      }
    } else {
      favorites.delete(id);
      toast("Favorilerden kaldırıldı");
    }
    Bus.post({ t: "fav" });
    /* kartları tazele */
    $$(".favbtn").forEach(b => {
      if (b.dataset.fav !== id) return;
      const on = favorites.has(id);
      b.classList.toggle("is-fav", on);
      b.setAttribute("aria-pressed", String(on));
      b.querySelector("svg").setAttribute("fill", on ? "currentColor" : "none");
    });
    if (currentView === "favorites") renderFavorites();
  }

  /* =========================================================
     DETAY SAYFASI
     ========================================================= */
  async function openDetail(id) {
    const m = matches.find(x => x.id === id);
    if (!m) return;
    const preds = await predsFor(id);
    const isFav = favorites.has(id);
    const oc = DB.matchOutcome(preds);
    const sheet = $("#detailSheet");

    const predRows = preds.map(p => `
      <div class="dprow">
        <div class="dprow__main">
          <div class="dprow__label">${esc(p.label)}</div>
          <div class="dprow__conf">Güven <b>%${p.confidence}</b></div>
        </div>
        <span class="dprow__res ${p.result}">${RESULT_TR[p.result]}</span>
        <span class="dprow__odd">${p.odds.toFixed(2)}</span>
      </div>`).join("");

    $("#detailInner").innerHTML = `
      <button class="sheet__back" id="detailBack">‹ Geri</button>
      <div class="dhead">
        <span class="mcard__league"><i></i>${esc(m.league)}</span>
        <div class="dteams">
          <div class="team">${crest(m.ha, m.hc)}<span class="tname">${esc(m.home)}</span></div>
          <span class="dvs">VS</span>
          <div class="team">${crest(m.aa, m.ac)}<span class="tname">${esc(m.away)}</span></div>
        </div>
        <div class="dmeta">
          <span>📅 ${fmtDate(m.date)}</span>
          <span>🕒 ${esc(m.time)}</span>
          <span>${m.status === "finished" || m.date < DB.todayStr() ? (oc ? RESULT_TR[oc === "mixed" ? "pending" : oc] : "Tamamlandı") : STATUS_TR[m.status]}</span>
        </div>
      </div>

      <div class="dsec">
        <div class="dsec__t">Tahmin Seçenekleri (${preds.length})</div>
        ${predRows || `<p style="color:var(--muted)">Bu maç için tahmin girilmemiş.</p>`}
      </div>

      ${m.analysis ? `
      <div class="dsec">
        <div class="dsec__t">Analiz</div>
        <div class="analysis">${esc(m.analysis)}</div>
      </div>` : ""}

      <div class="dactions">
        <button class="btn ${isFav ? "btn--ghost" : "btn--primary"}" id="detailFav">
          ${isFav ? "♥ Favorilerden Çıkar" : "♡ Favorilere Ekle"}
        </button>
      </div>
      <p class="disclaimer" style="margin-top:18px">Güven yüzdesi tahminin gücünü gösterir; kesin kazanma garantisi değildir. Sorumlu oynayın.</p>
    `;

    sheet.hidden = false;
    requestAnimationFrame(() => sheet.classList.add("is-open"));
    document.body.style.overflow = "hidden";

    $("#detailBack").onclick = closeDetail;
    $("#detailFav").onclick = async () => {
      await toggleFav(id);
      const on = favorites.has(id);
      const btn = $("#detailFav");
      btn.className = "btn " + (on ? "btn--ghost" : "btn--primary");
      btn.textContent = on ? "♥ Favorilerden Çıkar" : "♡ Favorilere Ekle";
    };
    haptic(8);
  }

  function closeDetail() {
    const sheet = $("#detailSheet");
    if (!sheet || sheet.hidden) return;
    sheet.classList.remove("is-open");
    document.body.style.overflow = "";
    setTimeout(() => { sheet.hidden = true; }, 480);
  }

  /* =========================================================
     ETKİNLİKLER (kullanıcı)
     ========================================================= */
  const EVENT_TR = {
    open: "AÇIK", live: "DEVAM EDİYOR", failed: "YANLIŞ TAHMİN · BİTTİ",
    completed: "TAMAMLANDI 🎉", closed: "KAPATILDI"
  };
  const EVENT_BANNER = {
    open: "Etkinlik açıldı. Katıl ve ilk adımı tamamlayarak seriyi başlat!",
    live: "Etkinlik devam ediyor — sıradaki adımı kazanarak seriyi sürdür.",
    failed: "Bir adımda yanlış tahmin oldu ve etkinlik sona erdi. Yeni etkinlikleri bekle!",
    completed: "Tüm adımlar tamamlandı — etkinlik başarıyla bitti! 🎉",
    closed: "Bu etkinlik kapatıldı."
  };
  let eventsCache = [];
  let joins = new Set();

  function evStatusBadge(ev) {
    return `<span class="estatus estatus--${ev.status}">${EVENT_TR[ev.status] || ev.status}</span>`;
  }

  /* Etkinlik para satırı: giriş ücreti + admin'in yazdığı toplam kazanç */
  const TL = v => Number(v).toLocaleString("tr-TR", { maximumFractionDigits: 2 });
  function moneyRow(ev) {
    const fee = Number(ev.entryFee || 0);
    const winn = Number(ev.totalWinnings || 0);
    if (!fee && !winn) return "";
    return `<div class="ecard__money">
      ${fee ? `<span class="chipmoney">🎟 Giriş ₺${TL(fee)}</span>` : ""}
      ${winn ? `<span class="chipmoney chipmoney--win">💰 Kazanç ₺${TL(winn)}</span>` : ""}
    </div>`;
  }

  async function renderEvents() {
    eventsCache = await DB.getEvents();
    const jl = await DB.getJoins();
    joins = new Set(jl.map(x => x.eventId));
    const list = $("#eventList");
    const items = eventsCache.filter(e => e.status !== "closed"); // kapatılanlar kullanıcıya görünmez

    if (!items.length) {
      list.innerHTML = "";
      $("#eventEmpty").hidden = false;
      return;
    }
    $("#eventEmpty").hidden = true;
    list.innerHTML = items.map(ev => {
      const p = DB.eventProgress(ev);
      const pct = p.total ? Math.round((p.done / p.total) * 100) : 0;
      const joined = joins.has(ev.id);
      return `
      <article class="ecard glass reveal" data-ev="${ev.id}" role="button" tabindex="0">
        <div class="ecard__top">
          <div class="ecard__title"><span class="cup">🏆</span>${esc(ev.title)}</div>
          ${evStatusBadge(ev)}
        </div>
        <div class="ecard__meta">${Number(ev.startOdds || 1.2).toFixed(2)} başlangıç · ${p.total} adım${ev.desc ? " · " + esc(ev.desc) : ""}</div>
        ${moneyRow(ev)}
        <div class="ecard__bar"><i style="width:${pct}%"></i></div>
        <div class="ecard__foot">
          <span class="ecard__step">ADIM ${Math.min(p.current, p.total)}/${p.total} <em>· ${p.won} kazanıldı</em></span>
          ${joined ? `<span class="ecard__joined">KATILIYORSUN ✓</span>` : ""}
        </div>
      </article>`;
    }).join("");
    $$("#eventList .ecard").forEach(c => {
      c.addEventListener("click", () => openEvent(c.dataset.ev));
      c.addEventListener("keydown", e => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); openEvent(c.dataset.ev); } });
    });
    watchReveal($("#view-events"));
  }

  async function openEvent(id) {
    const ev = eventsCache.find(e => e.id === id) || (await DB.getEvents()).find(e => e.id === id);
    if (!ev) return;
    const p = DB.eventProgress(ev);
    const joined = joins.has(id);
    const canJoin = ev.status === "open" || ev.status === "live";
    const sheet = $("#eventSheet");

    const steps = (ev.steps || []).map((s, i) => {
      const isCurrent = i === p.current - 1 && (ev.status === "open" || ev.status === "live");
      const cls = s.result === "won" ? "is-won"
        : s.result === "lost" ? "is-lost"
        : s.result === "cancelled" ? "is-cancelled"
        : isCurrent ? "is-current" : "is-future";
      const dot = s.result === "won" ? "✓" : s.result === "lost" ? "✗" : s.result === "cancelled" ? "⊘" : (i + 1);
      const fee = i === 0 && Number(ev.entryFee || 0) > 0
        ? `<span class="stepfee">🎟 Giriş ₺${TL(ev.entryFee)}</span>` : "";
      return `
        <div class="sstep ${cls}" style="animation-delay:${i * 70}ms">
          <div class="sstep__dot">${dot}</div>
          <div class="sstep__card">
            <div class="sstep__r1"><b>ADIM ${i + 1}</b>${fee}<span class="sstep__odd">${Number(s.odds || 1.2).toFixed(2)}</span></div>
            <div class="sstep__match">${esc(!s.match || s.match.startsWith("—") ? "Maç belirlenmedi" : s.match)}</div>
            <div class="sstep__pred">
              <span>${esc(s.pred || "Tahmin")}</span>
              <em class="sres sres--${s.result || "pending"}">${RESULT_TR[s.result] || "Beklemede"}</em>
            </div>
          </div>
        </div>`;
    }).join("");

    $("#eventInner").innerHTML = `
      <button class="sheet__back" id="eventBack">‹ Geri</button>
      <div class="evhead">
        <span class="evhead__cup">🏆</span>
        <h2>${esc(ev.title)}</h2>
        ${evStatusBadge(ev)}
        ${ev.desc ? `<p class="evhead__desc">${esc(ev.desc)}</p>` : ""}
      </div>
      <div class="evstats">
        <div class="evstat"><b>${Number(ev.startOdds || 1.2).toFixed(2)}</b><span>Başlangıç</span></div>
        <div class="evstat"><b>${p.total}</b><span>Adım</span></div>
        <div class="evstat"><b>${p.won}</b><span>Kazanılan</span></div>
      </div>
      ${Number(ev.entryFee || 0) > 0 || Number(ev.totalWinnings || 0) > 0 ? `
      <div class="evmoney">
        ${Number(ev.entryFee || 0) > 0 ? `<div class="evmoney__i"><b>₺${TL(ev.entryFee)}</b><span>Giriş Ücreti</span></div>` : ""}
        ${Number(ev.totalWinnings || 0) > 0 ? `<div class="evmoney__i evmoney__i--win"><b>₺${TL(ev.totalWinnings)}</b><span>Toplam Kazanç</span></div>` : ""}
        <div class="evmoney__note">Giriş ücreti tahsil edilmez — bilgi amaçlıdır.</div>
      </div>` : ""}
      <div class="evbanner evbanner--${ev.status}">${EVENT_BANNER[ev.status] || ""}</div>
      <div class="dsec">
        <div class="dsec__t">Adımlar · sıradaki ${Math.min(p.current, p.total)}/${p.total}</div>
        <div class="esteps">${steps || "<p style='color:var(--muted)'>Henüz adım eklenmemiş.</p>"}</div>
      </div>
      <div class="evjoin">
        ${canJoin ? `
          <button class="btn btn--block ${joined ? "btn--ghost" : "btn--primary"}" id="evJoin">
            ${joined ? "✓ Katıldın — çıkmak için dokun" : "🏆 Etkinliğe Katıl"}
          </button>` : ""}
        <p class="disclaimer">Etkinlik tahminleri de olasılık yorumudur; kesin sonuç garantisi yoktur. Sorumlu oynayın.</p>
      </div>
    `;

    sheet.hidden = false;
    requestAnimationFrame(() => sheet.classList.add("is-open"));
    document.body.style.overflow = "hidden";

    $("#eventBack").onclick = closeEvent;
    const jb = $("#evJoin");
    if (jb) jb.onclick = async () => {
      if (joins.has(id)) {
        await DB.leaveEvent(id); joins.delete(id);
        toast("Etkinlikten ayrıldın");
      } else {
        await DB.joinEvent(id); joins.add(id);
        toast("Etkinliğe katıldın 🏆"); haptic(14);
      }
      const on = joins.has(id);
      jb.className = "btn btn--block " + (on ? "btn--ghost" : "btn--primary");
      jb.textContent = on ? "✓ Katıldın — çıkmak için dokun" : "🏆 Etkinliğe Katıl";
      renderEvents(); // kart rozetini tazele
    };
    haptic(8);
  }

  function closeEvent() {
    const sheet = $("#eventSheet");
    if (!sheet || sheet.hidden) return;
    sheet.classList.remove("is-open");
    document.body.style.overflow = "";
    setTimeout(() => { sheet.hidden = true; }, 480);
  }

  /* =========================================================
     CÜZDAN — bakiye + maç bazlı bahis analizi
     ========================================================= */
  const tryFmt = v => (Math.round(v * 100) / 100).toLocaleString("tr-TR", { maximumFractionDigits: 2 });
  let balFrom = 0;
  let balDir = 1;
  let walletBound = false;

  function countUp(el, from, to, dur = 520) {
    if (REDUCED || from === to) { el.textContent = tryFmt(to); return; }
    const t0 = performance.now();
    const tick = now => {
      const p = Math.min((now - t0) / dur, 1);
      const e = 1 - Math.pow(1 - p, 3);
      el.textContent = tryFmt(from + (to - from) * e);
      if (p < 1) requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
    /* sekme arka plandaysa rAF duraklar — son değeri garanti et */
    setTimeout(() => { el.textContent = tryFmt(to); }, dur + 80);
  }

  async function renderWallet() {
    const bal = await DB.getBalance();
    const bets = (await DB.getBets()).slice().sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
    const mmap = new Map(matches.map(m => [m.id, m]));

    countUp($("#balAmt"), balFrom, bal);
    balFrom = bal;

    /* maç seçim seçeneği (yayında olmayanlar dahil — kişisel defter) */
    const sel = $("#betMatch");
    const cur = sel.value;
    sel.innerHTML = `<option value="">— Maç seç —</option>` +
      matches.slice().sort((a, b) => (b.date + b.time).localeCompare(a.date + a.time))
        .map(m => `<option value="${m.id}">${esc(m.home)} – ${esc(m.away)}</option>`).join("");
    if (cur) sel.value = cur;

    let stake = 0, wonSum = 0, lostSum = 0;
    const rows = await Promise.all(bets.map(async b => {
      const preds = b.matchId ? await DB.getPredictions(b.matchId) : [];
      const oc = DB.betOutcome(b, preds);
      stake += b.stake;
      if (oc.key === "won") wonSum += oc.pnl;
      if (oc.key === "lost") lostSum += oc.pnl; // zaten negatif
      const m = mmap.get(b.matchId);
      const name = b.match || (m ? `${m.home} – ${m.away}` : "Bilinmeyen maç");
      const meta = m ? `${m.league} · ${fmtDate(m.date)} ${m.time}` : "Maç veritabanında yok";
      const pnlCls = oc.pnl > 0 ? "up" : oc.pnl < 0 ? "down" : "flat";
      const pnlTxt = (oc.pnl > 0 ? "+₺" : oc.pnl < 0 ? "−₺" : "₺") + tryFmt(Math.abs(oc.pnl));
      return `
      <article class="bet glass" data-bet="${b.id}">
        <button class="bet__del" data-betdel="${b.id}" aria-label="Bahsi sil">🗑</button>
        <div class="bet__top">
          <b>${esc(name)}</b>
          <span class="betres betres--${oc.key}">${oc.label}</span>
        </div>
        <div class="bet__meta">${esc(meta)}</div>
        <div class="bet__row">
          <span>Bahis <b>₺${tryFmt(b.stake)}</b></span>
          <span>Oran <b>${b.odds.toFixed(2)}</b></span>
          <span class="bet__pnl bet__pnl--${pnlCls}">${pnlTxt}</span>
        </div>
      </article>`;
    }));

    $("#betList").innerHTML = rows.join("");
    $("#betEmpty").hidden = bets.length > 0;

    const net = wonSum + lostSum;
    $("#wStake").textContent = "₺" + tryFmt(stake);
    $("#wWon").textContent = "+₺" + tryFmt(wonSum);
    $("#wLost").textContent = "−₺" + tryFmt(Math.abs(lostSum));
    $("#wNet").textContent = (net > 0 ? "+₺" : net < 0 ? "−₺" : "₺") + tryFmt(Math.abs(net));
    $("#wNet").parentElement.classList.toggle("wstat--up", net > 0);
    $("#wNet").parentElement.classList.toggle("wstat--down", net < 0);
    watchReveal($("#view-wallet"));
  }

  function openBalRow(dir) {
    balDir = dir;
    const f = $("#balForm");
    f.hidden = false;
    $("#balApply").textContent = dir > 0 ? "Ekle" : "Çek";
    $("#balAmtInput").placeholder = dir > 0 ? "Eklenecek tutar (₺)" : "Çekilecek tutar (₺)";
    $("#balAmtInput").value = "";
    $("#balAmtInput").focus();
    haptic(5);
  }

  function bindWallet() {
    if (walletBound) return;
    walletBound = true;

    $("#balAdd").addEventListener("click", () => openBalRow(1));
    $("#balSub").addEventListener("click", () => openBalRow(-1));
    $("#balCancel").addEventListener("click", () => { $("#balForm").hidden = true; });
    $("#balForm").addEventListener("submit", async e => {
      e.preventDefault();
      const v = parseFloat($("#balAmtInput").value);
      if (!(v > 0)) { toast("Geçerli bir tutar gir", "err"); return; }
      const next = await DB.adjustBalance(balDir * v);
      $("#balForm").hidden = true;
      toast((balDir > 0 ? "Bakiye artırıldı: ₺" : "Bakiye azaltıldı: ₺") + tryFmt(next));
      haptic(14);
      Bus.post({ t: "wallet" });
      renderWallet();
    });

    /* bahis formu */
    $("#betNewBtn").addEventListener("click", () => {
      const f = $("#betForm");
      f.hidden = !f.hidden;
      if (!f.hidden) { f.scrollIntoView({ behavior: "smooth", block: "center" }); setTimeout(() => $("#betStake").focus(), 300); }
      haptic(5);
    });
    $("#betCancel").addEventListener("click", () => { $("#betForm").hidden = true; });
    $("#betMatch").addEventListener("change", async e => {
      if (!e.target.value || $("#betOdds").value) return;
      const preds = await DB.getPredictions(e.target.value);
      if (preds.length) $("#betOdds").value = preds[0].odds;
    });
    $("#betForm").addEventListener("submit", async e => {
      e.preventDefault();
      const mid = $("#betMatch").value;
      const stake = parseFloat($("#betStake").value);
      let odds = parseFloat($("#betOdds").value);
      if (!mid) { toast("Maç seç", "err"); return; }
      if (!(stake > 0)) { toast("Geçerli bir tutar gir", "err"); return; }
      if (!(odds >= 1.01)) {
        const preds = await DB.getPredictions(mid);
        odds = preds.length ? preds[0].odds : 0;
      }
      if (!(odds >= 1.01)) { toast("Oran gir (en az 1.01)", "err"); return; }
      const m = matches.find(x => x.id === mid);
      await DB.saveBet({
        id: DB.uid("bet"),
        matchId: mid,
        match: m ? `${m.home} – ${m.away}` : "",
        stake, odds
      });
      $("#betStake").value = ""; $("#betOdds").value = ""; $("#betMatch").value = "";
      $("#betForm").hidden = true;
      toast("Bahis kaydedildi ✓");
      haptic(14);
      Bus.post({ t: "wallet" });
      renderWallet();
    });

    /* sil */
    $("#betList").addEventListener("click", async e => {
      const btn = e.target.closest("[data-betdel]");
      if (!btn) return;
      if (!confirm("Bu bahis kaydı silinsin mi?")) return;
      await DB.deleteBet(btn.dataset.betdel);
      toast("Bahis silindi");
      Bus.post({ t: "wallet" });
      renderWallet();
    });
  }

  /* =========================================================
     BETA KARŞILAMA (ilk açılış)
     ========================================================= */
  function initBeta() {
    const m = $("#betaModal"), ok = $("#betaOk");
    if (!m || !ok) return;
    const KEY = "doksanbes_beta_ack";
    if (localStorage.getItem(KEY)) return;
    const dismiss = () => {
      localStorage.setItem(KEY, "1");
      m.style.opacity = "0";
      m.style.transition = "opacity .35s";
      setTimeout(() => { m.hidden = true; m.style.opacity = ""; m.style.transition = ""; }, 360);
      haptic(10);
    };
    ok.onclick = dismiss;
    setTimeout(() => { m.hidden = false; }, REDUCED ? 350 : 1850); // splash biter bitmez
    window.addEventListener("keydown", e => { if (e.key === "Escape" && !m.hidden) dismiss(); });
  }

  /* =========================================================
     BİLDİRİM MERKEZİ
     ========================================================= */
  const PREF_LABELS = {
    newMatch: ["Yeni maç yayınlandığında", "Yeni tahminleri kaçırma"],
    kickoff: ["Maç saati yaklaştığında", "Favori maçın başlamasına 3 saat kalma"],
    result: ["Favori maç sonuçlandığında", "Tahminin kazanıp kaybettiğini öğren"],
    announce: ["Uygulama duyuruları", "Önemli haberler ve güncellemeler"]
  };

  function prefRow(key) {
    return `<label class="tg"><span>${PREF_LABELS[key][0]}<small>${PREF_LABELS[key][1]}</small></span>
      <button class="switch" data-pref="${key}" role="switch" aria-checked="true" aria-label="${PREF_LABELS[key][0]}"></button></label>`;
  }

  async function renderPrefs() {
    const prefs = await DB.getSetting("notifPrefs", { newMatch: true, kickoff: true, result: true, announce: true });
    const html = Object.keys(PREF_LABELS).map(prefRow).join("");
    ["#notifPrefs", "#panelPrefs"].forEach(sel => {
      const el = $(sel); if (!el) return;
      el.innerHTML = html;
      $$(".switch", el).forEach(sw => {
        const on = prefs[sw.dataset.pref] !== false;
        sw.classList.toggle("on", on);
        sw.setAttribute("aria-checked", String(on));
        sw.onclick = async () => {
          const cur = await DB.getSetting("notifPrefs", { newMatch: true, kickoff: true, result: true, announce: true });
          const next = !sw.classList.contains("on");
          cur[sw.dataset.pref] = next;
          await DB.setSetting("notifPrefs", cur);
          sw.classList.toggle("on", next);
          sw.setAttribute("aria-checked", String(next));
          haptic(6);
          toast(next ? "Bildirim açıldı" : "Bildirim kapatıldı");
        };
      });
    });
  }

  async function renderNotifications() {
    const list = await DB.getNotifications();
    const unread = list.filter(n => !n.read).length;
    const badge = $("#bellBadge");
    badge.hidden = unread === 0;
    badge.textContent = unread > 9 ? "9+" : unread;

    const box = $("#notifList");
    if (!list.length) { box.innerHTML = ""; $("#notifEmpty").hidden = false; return; }
    $("#notifEmpty").hidden = true;

    const icons = { newMatch: "⚽", result: "📊", announce: "📢", kickoff: "⏰" };
    box.innerHTML = list.map((n, i) => `
      <div class="notif ${n.read ? "" : "unread"}" data-n="${n.id}" style="animation-delay:${i * 40}ms">
        <span class="notif__ic">${icons[n.type] || "🔔"}</span>
        <div class="notif__b">
          <b>${esc(n.title)}</b>
          <p>${esc(n.body)}</p>
          <time>${timeAgo(n.at)}</time>
        </div>
        <button class="notif__x" data-del="${n.id}" aria-label="Sil">✕</button>
      </div>`).join("");
  }

  function timeAgo(ts) {
    const d = Date.now() - ts;
    const m = Math.floor(d / 60000);
    if (m < 1) return "az önce";
    if (m < 60) return m + " dk önce";
    const h = Math.floor(m / 60);
    if (h < 24) return h + " saat önce";
    const day = Math.floor(h / 24);
    if (day < 30) return day + " gün önce";
    return new Date(ts).toLocaleDateString("tr-TR");
  }

  function openNotifPanel() {
    const p = $("#notifPanel");
    p.hidden = false;
    requestAnimationFrame(() => p.classList.add("is-open"));
    renderNotifications();
    renderPrefs();
    haptic(6);
  }
  function closeNotifPanel() {
    const p = $("#notifPanel");
    p.classList.remove("is-open");
    setTimeout(() => { p.hidden = true; }, 380);
  }

  /* =========================================================
     FAVORİ MAÇ BAŞLAMA YAKLAŞMA BİLDİRİMİ (otomatik kontrol)
     ========================================================= */
  async function checkKickoffs() {
    const favs = await DB.getFavorites();
    if (!favs.length) return;
    const seen = await DB.getSetting("kickoffNotified", {});
    const T = DB.todayStr();
    const now = new Date();
    for (const f of favs) {
      const m = matches.find(x => x.id === f.matchId);
      if (!m || m.date !== T || m.status !== "scheduled") continue;
      const [hh, mm] = m.time.split(":").map(Number);
      const kick = new Date(); kick.setHours(hh, mm, 0, 0);
      const diff = kick - now;
      if (diff > 0 && diff <= 3 * 3600000 && !seen[m.id]) {
        seen[m.id] = true;
        await DB.setSetting("kickoffNotified", seen);
        await DB.notify("kickoff", "Maçın başlıyor ⏰",
          `${m.home} – ${m.away} ${m.time}'de başlıyor.`, m.id);
      }
    }
  }

  /* =========================================================
     LİG SEÇENEKLERİ
     ========================================================= */
  function renderLeagueOptions() {
    const sel = $("#leagueSelect");
    const leagues = [...new Set(matches.filter(m => m.publish === "published").map(m => m.league))].sort();
    const cur = sel.value;
    sel.innerHTML = `<option value="">Tüm ligler</option>` +
      leagues.map(l => `<option value="${esc(l)}"${l === cur ? " selected" : ""}>${esc(l)}</option>`).join("");
    const dl = $("#leagueList");
    if (dl) dl.innerHTML = leagues.map(l => `<option value="${esc(l)}">`).join("");
  }

  /* =========================================================
     OLAYLAR
     ========================================================= */
  function bind() {
    /* sekmeler */
    $$(".tab").forEach(t => t.addEventListener("click", () => switchTab(t.dataset.tab)));
    bindWallet();
    document.addEventListener("click", e => {
      const g = e.target.closest("[data-goto]");
      if (g) switchTab(g.dataset.goto);
    });

    /* filtre çipleri */
    $$("#filterChips .chip").forEach(c => c.addEventListener("click", () => {
      $$("#filterChips .chip").forEach(x => x.classList.remove("is-active"));
      c.classList.add("is-active");
      filter = c.dataset.filter;
      haptic(5);
      renderMatches();
    }));

    /* lig */
    $("#leagueSelect").addEventListener("change", e => { league = e.target.value; renderMatches(); });

    /* arama */
    let st;
    $("#searchInput").addEventListener("input", e => {
      query = e.target.value.trim().toLocaleLowerCase("tr");
      $("#searchClear").hidden = !query;
      clearTimeout(st);
      st = setTimeout(renderMatches, 220);
    });
    $("#searchClear").addEventListener("click", () => {
      $("#searchInput").value = ""; query = ""; $("#searchClear").hidden = true; renderMatches();
    });

    /* kart tıklama + favori */
    document.addEventListener("click", e => {
      const fav = e.target.closest("[data-fav]");
      if (fav) { e.stopPropagation(); toggleFav(fav.dataset.fav); return; }
      const card = e.target.closest(".mcard");
      if (card) openDetail(card.dataset.id);
    });
    document.addEventListener("keydown", e => {
      if (e.key !== "Enter" && e.key !== " ") return;
      const card = e.target.closest && e.target.closest(".mcard");
      if (card && document.activeElement === card) { e.preventDefault(); openDetail(card.dataset.id); }
    });

    /* kart üzerinde fare parlaması */
    document.addEventListener("mousemove", e => {
      const card = e.target.closest && e.target.closest(".mcard");
      if (!card) return;
      const r = card.getBoundingClientRect();
      card.style.setProperty("--mx", ((e.clientX - r.left) / r.width * 100).toFixed(1) + "%");
      card.style.setProperty("--my", ((e.clientY - r.top) / r.height * 100).toFixed(1) + "%");
    }, { passive: true });

    /* performans detay */
    $("#perfToggle").addEventListener("click", () => {
      const more = $("#perfMore");
      const open = more.hidden;
      more.hidden = !open;
      $("#perfToggle").textContent = open ? "Detay ▴" : "Detay ▾";
      $("#perfToggle").setAttribute("aria-expanded", String(open));
      if (open) renderPerf();
    });

    /* bildirimler */
    $("#bellBtn").addEventListener("click", openNotifPanel);
    $("#notifClose").addEventListener("click", closeNotifPanel);
    $("#notifPanel").addEventListener("click", e => { if (e.target.id === "notifPanel") closeNotifPanel(); });
    $("#markReadBtn").addEventListener("click", async () => {
      await DB.markAllRead(); renderNotifications(); toast("Tümü okundu");
    });
    $("#clearNotifs").addEventListener("click", async () => {
      await DB.clearNotifications(); renderNotifications(); toast("Bildirimler temizlendi");
    });
    $("#notifList").addEventListener("click", async e => {
      const x = e.target.closest("[data-del]");
      if (!x) return;
      await DB.deleteNotification(x.dataset.del);
      renderNotifications();
    });

    /* çevrimdışı: önce doğrula (yanlış alarmı önle), sonra göster */
    let netTimer = null;
    const setOffline = async () => {
      const bar = $("#offlineBar");
      clearTimeout(netTimer);
      if (navigator.onLine) { bar.hidden = true; return; }
      netTimer = setTimeout(async () => {
        if (navigator.onLine) return;
        let ok = false;
        try { await fetch(location.href, { method: "HEAD", cache: "no-store" }); ok = true; } catch (e) {}
        bar.hidden = ok || navigator.onLine;
      }, 700);
    };
    window.addEventListener("online", () => { setOffline(); toast("Bağlantı geri geldi"); renderMatches(); });
    window.addEventListener("offline", setOffline);
    setOffline();

    /* diğer sekmeden değişiklik geldiğinde tazele */
    Bus.on(async msg => {
      if (!msg) return;
      /* maç yapısı değiştiyse (başka sekme) diziyi tazele */
      if (msg.t === "match") { matches = await DB.getMatches(); }
      invalidate();
      if (currentView === "matches") renderMatches();
      if (currentView === "favorites") renderFavorites();
      if (currentView === "events") renderEvents();
      if (currentView === "wallet") renderWallet();
      renderNotifications();
      if (window.Admin && msg.t !== "fav") window.Admin.refresh();
    });
    window.addEventListener("focus", () => { renderNotifications(); checkKickoffs(); });
  }

  /* =========================================================
     BAŞLAT
     ========================================================= */
  async function init() {
    runSplash();
    initBeta();
    const sk = $("#matchSkeleton");
    if (sk) sk.hidden = false;   // ilk yükleme iskeleti
    await DB.ensureSeed();
    matches = await DB.getMatches();
    const favs = await DB.getFavorites();
    favorites = new Set(favs.map(f => f.matchId));

    bind();
    renderPrefs();
    renderNotifications();
    await renderMatches();
    if (sk) sk.hidden = true;
    checkKickoffs();

    /* service worker (yalnızca http/https) */
    if ("serviceWorker" in navigator && location.protocol.startsWith("http")) {
      navigator.serviceWorker.register("sw.js").catch(() => {});
    }
  }

  return {
    init, switchTab, renderMatches, renderFavorites, renderNotifications, renderEvents, renderWallet,
    toast, invalidate, matches: () => matches,
    reload: async () => {
      matches = await DB.getMatches();
      const favs = await DB.getFavorites();
      favorites = new Set(favs.map(f => f.matchId));
      invalidate();
      if (currentView === "matches") await renderMatches();
      if (currentView === "favorites") renderFavorites();
      if (currentView === "events") renderEvents();
      if (currentView === "wallet") renderWallet();
      renderNotifications();
    },
    esc, fmtDate, crest, RESULT_TR, STATUS_TR, watchReveal, haptic
  };
})();

document.addEventListener("DOMContentLoaded", () => App.init());
