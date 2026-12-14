/* =========================================================
   DOKSANBES — Yönetim Paneli (kişisel giriş)
   Giriş: doksanbes / 414005
   NOT (üretim): parola asla koda gömülmez; sunucu tarafında
   hash + rol kontrolü + RLS ile doğrulanmalıdır.
   ========================================================= */
"use strict";

const Admin = (() => {
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
  const esc = App.esc;
  const RESULT_TR = App.RESULT_TR;
  const RESULT_KEYS = ["won", "lost", "cancelled", "pending"];
  const RESULT_BTN = { won: "Kazandı", lost: "Kaybetti", cancelled: "İptal", pending: "Beklemede" };

  const CREDS = { user: "doksanbes", pass: "414005" };
  const SESSION_KEY = "doksanbes_admin_session";
  const SESSION_MS = 1000 * 60 * 60 * 8; // 8 saat oturum

  let editingId = null;
  let predCounter = 0;

  const isLogged = () => {
    try {
      const s = JSON.parse(sessionStorage.getItem(SESSION_KEY) || "null");
      return s && Date.now() - s.at < SESSION_MS;
    } catch (e) { return false; }
  };

  /* =========================================================
     GİRİŞ / ÇIKIŞ
     ========================================================= */
  function bindLogin() {
    $("#loginForm").addEventListener("submit", e => {
      e.preventDefault();
      const u = $("#loginUser").value.trim();
      const p = $("#loginPass").value;
      const err = $("#loginErr");
      if (u === CREDS.user && p === CREDS.pass) {
        sessionStorage.setItem(SESSION_KEY, JSON.stringify({ at: Date.now() }));
        err.hidden = true;
        App.toast("Hoş geldin, doksanbes");
        App.haptic(18);
        showPanel();
      } else {
        err.textContent = "Kullanıcı adı veya şifre hatalı.";
        err.hidden = false;
        App.haptic([40, 60, 40]);
        $("#loginPass").value = "";
        $("#loginPass").focus();
      }
    });

    $("#logoutBtn").addEventListener("click", () => {
      sessionStorage.removeItem(SESSION_KEY);
      $("#adminPanel").hidden = true;
      $("#adminLogin").hidden = false;
      $("#loginPass").value = "";
      App.toast("Çıkış yapıldı");
    });

    /* demo verilerini yeniden yükle (silinen örnek veriler için) */
    $("#reseedBtn").addEventListener("click", async () => {
      if (!confirm("Örnek (demo) veriler yeniden yüklensin mi? Mevcut demolar güncellenir; sizin eklediğiniz maçlar silinmez.")) return;
      try {
        await DB.reseed();
        await App.reload();
        App.toast("✓ Demo veriler yüklendi");
        App.haptic(14);
        Bus.post({ t: "match" });
        refresh();
      } catch (err) { App.toast("Yükleme başarısız", "err"); }
    });
  }

  function showPanel() {
    $("#adminLogin").hidden = true;
    $("#adminPanel").hidden = false;
    refresh();
  }

  function onOpen() {
    if (isLogged()) showPanel();
    else { $("#adminLogin").hidden = false; $("#adminPanel").hidden = true; }
  }

  /* =========================================================
     SEGMENT GEÇİŞİ
     ========================================================= */
  function bindSegs() {
    $$("#adminSegs .seg").forEach(s => s.addEventListener("click", () => {
      $$("#adminSegs .seg").forEach(x => x.classList.remove("is-active"));
      s.classList.add("is-active");
      $$(".segpanel").forEach(p => p.classList.toggle("is-active", p.id === "seg-" + s.dataset.seg));
      App.haptic(5);
      if (s.dataset.seg === "stats") renderStats();
      if (s.dataset.seg === "history") renderHistory();
      if (s.dataset.seg === "settle") renderSettle();
      if (s.dataset.seg === "events") renderEventsAdmin();
      App.watchReveal($("#view-admin"));
    }));
  }

  /* =========================================================
     MAÇ FORMU
     ========================================================= */
  function blankPredRow(label = "", odds = "", conf = "") {
    predCounter++;
    const row = document.createElement("div");
    row.className = "predrow";
    row.innerHTML = `
      <input class="p-label" placeholder="Tahmin (1.5 ÜST)" value="${esc(label)}" />
      <input class="p-odds" type="number" step="0.01" min="1.01" placeholder="Oran" value="${odds}" />
      <input class="p-conf" type="number" min="0" max="100" placeholder="Güven %" value="${conf}" />
      <button type="button" class="del" aria-label="Tahmini sil">✕</button>`;
    row.querySelector(".del").onclick = () => {
      if ($$("#predRows .predrow").length <= 1) { App.toast("En az bir tahmin gerekli", "err"); return; }
      row.remove();
    };
    return row;
  }

  function openForm(match = null) {
    const form = $("#matchForm");
    form.hidden = false;
    editingId = match ? match.id : null;
    $("#mformTitle").textContent = match ? "Maçı Düzenle" : "Yeni Maç";
    $("#mformSave").textContent = match ? "Güncelle" : "Kaydet";

    $("#fHome").value = match ? match.home : "";
    $("#fAway").value = match ? match.away : "";
    $("#fHomeAb").value = match ? match.ha || "" : "";
    $("#fAwayAb").value = match ? match.aa || "" : "";
    $("#fLeague").value = match ? match.league : "";
    $("#fDate").value = match ? match.date : DB.todayStr();
    $("#fTime").value = match ? match.time : "20:00";
    $("#fStatus").value = match ? match.status : "scheduled";
    $("#fPublish").value = match ? match.publish : "published";
    $("#fAnalysis").value = match ? match.analysis || "" : "";

    const rows = $("#predRows");
    rows.innerHTML = "";
    if (match) {
      App.invalidate();
      DB.getPredictions(match.id).then(preds => {
        if (!preds.length) rows.appendChild(blankPredRow());
        preds.slice().reverse().forEach(p => rows.appendChild(blankPredRow(p.label, p.odds, p.confidence)));
        form.scrollIntoView({ behavior: "smooth", block: "start" });
      });
    } else {
      rows.appendChild(blankPredRow("1.5 ÜST", "", ""));
      rows.appendChild(blankPredRow("KG VAR", "", ""));
    }
    form.scrollIntoView({ behavior: "smooth", block: "start" });
    setTimeout(() => $("#fHome").focus(), 350);
  }

  function closeForm() {
    $("#matchForm").hidden = true;
    editingId = null;
  }

  function bindForm() {
    $("#newMatchBtn").addEventListener("click", () => {
      if ($("#matchForm").hidden) openForm(); else closeForm();
    });
    $("#addPredBtn").addEventListener("click", () => $("#predRows").appendChild(blankPredRow()));
    $("#mformCancel").addEventListener("click", closeForm);

    $("#matchForm").addEventListener("submit", async e => {
      e.preventDefault();
      const home = $("#fHome").value.trim();
      const away = $("#fAway").value.trim();
      const league = $("#fLeague").value.trim();
      const date = $("#fDate").value;
      const time = $("#fTime").value;
      if (!home || !away || !league || !date || !time) {
        App.toast("Yıldızlı alanları doldurun", "err");
        App.haptic([40, 60, 40]);
        return;
      }

      /* tahmin satırları */
      const preds = [];
      $$("#predRows .predrow").forEach(r => {
        const label = r.querySelector(".p-label").value.trim();
        const odds = parseFloat(r.querySelector(".p-odds").value);
        const conf = parseInt(r.querySelector(".p-conf").value, 10);
        if (!label || !odds) return;
        preds.push({ label, odds, confidence: isNaN(conf) ? 50 : Math.max(0, Math.min(100, conf)) });
      });
      if (!preds.length) { App.toast("En az bir geçerli tahmin girin", "err"); return; }

      const existing = editingId ? (await DB.getMatches()).find(m => m.id === editingId) : null;
      const ab = s => s.trim().substring(0, 3).toUpperCase();
      const m = {
        id: existing ? existing.id : DB.uid("m"),
        home, away,
        ha: $("#fHomeAb").value.trim() || ab(home),
        aa: $("#fAwayAb").value.trim() || ab(away),
        hc: existing ? existing.hc : colorFor(home),
        ac: existing ? existing.ac : colorFor(away),
        league, date, time,
        status: $("#fStatus").value,
        publish: $("#fPublish").value,
        analysis: $("#fAnalysis").value.trim(),
        createdAt: existing ? existing.createdAt : Date.now(),
        _editing: !!existing
      };

      /* maçı kaydet, tahminleri eşle (sonuçlar korunur) */
      await DB.saveMatch(m);
      const oldPreds = existing ? await DB.getPredictions(existing.id) : [];
      await DB.savePredictionsFor(m.id, preds, oldPreds);

      delete m._editing;
      App.invalidate();
      await App.reload();
      App.toast(existing ? "Maç güncellendi ✓" : "Maç eklendi ✓");
      App.haptic(16);
      Bus.post({ t: "match" });
      closeForm();
      renderAdminList();
      if (m.publish === "published") App.renderMatches();
    });
  }

  function colorFor(name) {
    const palette = ["#1d4ed8", "#dc2626", "#0f766e", "#b45309", "#7c3aed", "#be123c", "#0369a1", "#15803d", "#334155"];
    let h = 0;
    for (const c of name) h = (h * 31 + c.charCodeAt(0)) >>> 0;
    return palette[h % palette.length];
  }

  /* =========================================================
     MAÇ LİSTESİ (admin)
     ========================================================= */
  async function renderAdminList() {
    const all = await DB.getMatches();
    const list = $("#adminMatchList");
    const sorted = all.slice().sort((a, b) => (b.date + b.time).localeCompare(a.date + a.time));

    if (!sorted.length) { list.innerHTML = ""; $("#adminEmpty").hidden = false; return; }
    $("#adminEmpty").hidden = true;

    const cards = await Promise.all(sorted.map(async m => {
      const preds = await DB.getPredictions(m.id);
      const pub = { published: "YAYINDA", draft: "TASLAK", archived: "ARŞİV" }[m.publish];
      const predTags = preds.map(p =>
        `<span>${esc(p.label)} <b>${p.odds.toFixed(2)}</b> · ${RESULT_TR[p.result]}</span>`).join("");
      return `
      <div class="acard" data-id="${m.id}">
        <div class="acard__top">
          <div>
            <div class="acard__title">${esc(m.home)} – ${esc(m.away)}</div>
            <div class="acard__meta">${esc(m.league)} · ${App.fmtDate(m.date)} ${esc(m.time)} · ${preds.length} tahmin</div>
          </div>
          <span class="pubtag ${m.publish}">${pub}</span>
        </div>
        <div class="acard__preds">${predTags}</div>
        <div class="acard__acts">
          <button class="btn btn--ghost" data-act="edit">✏️ Düzenle</button>
          <button class="btn btn--ghost" data-act="publish">${m.publish === "published" ? "📦 Taslağa Al" : "📡 Yayınla"}</button>
          <button class="btn btn--ghost" data-act="archive">${m.publish === "archived" ? "↩️ Yayına Al" : "🗂 Arşivle"}</button>
          <button class="btn btn--danger" data-act="delete">🗑 Sil</button>
        </div>
      </div>`;
    }));
    list.innerHTML = cards.join("");
    App.watchReveal(list);
  }

  function bindAdminList() {
    $("#adminMatchList").addEventListener("click", async e => {
      const btn = e.target.closest("[data-act]");
      if (!btn) return;
      const card = btn.closest(".acard");
      const id = card.dataset.id;
      const all = await DB.getMatches();
      const m = all.find(x => x.id === id);
      if (!m) return;
      App.haptic(8);

      switch (btn.dataset.act) {
        case "edit":
          openForm(m);
          break;
        case "publish":
          await DB.setPublish(id, m.publish === "published" ? "draft" : "published");
          App.toast(m.publish === "published" ? "Taslğa alındı" : "Yayına alındı ✓");
          Bus.post({ t: "match" });
          await App.reload();
          renderAdminList(); App.renderMatches();
          break;
        case "archive":
          await DB.setPublish(id, m.publish === "archived" ? "published" : "archived");
          App.toast(m.publish === "archived" ? "Yayına alındı" : "Arşivlendi");
          Bus.post({ t: "match" });
          await App.reload();
          renderAdminList(); App.renderMatches();
          break;
        case "delete":
          if (!confirm(`"${m.home} – ${m.away}" ve tüm tahminleri silinsin mi?`)) return;
          await DB.deleteMatch(id);
          App.toast("Maç silindi");
          Bus.post({ t: "match" });
          await App.reload();
          renderAdminList(); App.renderMatches(); renderSettle();
          break;
      }
    });
  }

  /* =========================================================
     SONUÇLANDIRMA
     ========================================================= */
  async function renderSettle() {
    const all = await DB.getMatches();
    const list = $("#settleList");
    const active = all.filter(m => m.publish !== "archived")
      .sort((a, b) => (b.date + b.time).localeCompare(a.date + a.time));

    const blocks = await Promise.all(active.map(async m => {
      const preds = await DB.getPredictions(m.id);
      if (!preds.length) return "";
      const rows = preds.map(p => `
        <div class="spred" data-pred="${p.id}">
          <div class="spred__l">
            <b>${esc(p.label)}</b>
            <span>Oran ${p.odds.toFixed(2)} · Güven %${p.confidence}</span>
          </div>
          <div class="spred__btns">
            ${RESULT_KEYS.map(k => `<button class="rbtn ${p.result === k ? "on-" + k : ""}" data-res="${k}">${RESULT_BTN[k]}</button>`).join("")}
          </div>
        </div>`).join("");
      return `
      <div class="srow">
        <div class="srow__h">
          <b>${esc(m.home)} – ${esc(m.away)}</b>
          <span>${App.fmtDate(m.date)} ${esc(m.time)}</span>
        </div>
        ${rows}
      </div>`;
    }));

    const html = blocks.filter(Boolean).join("");
    list.innerHTML = html;
    $("#settleEmpty").hidden = !!html;
  }

  function bindSettle() {
    $("#settleList").addEventListener("click", async e => {
      const btn = e.target.closest(".rbtn");
      if (!btn) return;
      const row = btn.closest(".spred");
      const predId = row.dataset.pred;
      const res = btn.dataset.res;
      App.haptic(10);

      await DB.setResult(predId, res);
      App.invalidate();
      await App.reload();

      /* aynı satırda rozetleri tazele */
      $$(".rbtn", row).forEach(b => b.className = "rbtn" + (b.dataset.res === res ? " on-" + res : ""));
      App.toast("Sonuç güncellendi: " + RESULT_BTN[res]);
      Bus.post({ t: "result" });
      renderStats();
      App.renderMatches();
      App.renderNotifications();
    });
  }

  /* =========================================================
     İSTATİSTİK (gerçek kayıtlar)
     ========================================================= */
  async function renderStats() {
    const s = await DB.stats();
    const grid = $("#statGrid");
    const cards = [
      ["Toplam maç", s.totalMatches, ""],
      ["Toplam tahmin", s.totalPreds, ""],
      ["Kazanan tahmin", s.won, "acc"],
      ["Kaybeden tahmin", s.lost, "neg"],
      ["İptal edilen", s.cancelled, "neu"],
      ["Beklemede", s.pending, ""],
      ["Başarı yüzdesi", "%" + s.rate, "acc"],
      ["Yayındaki maç", s.published, ""]
    ];
    grid.innerHTML = cards.map((c, i) =>
      `<div class="stat ${c[2]}" style="animation-delay:${i * 50}ms"><b>${c[1]}</b><span>${c[0]}</span></div>`).join("");

    /* günlük barlar (son 14 gün) */
    const max = Math.max(1, ...s.daily.map(d => d.won + d.lost));
    $("#dayBars").innerHTML = s.daily.map(d => {
      const total = d.won + d.lost;
      const wh = total ? Math.round((d.won / max) * 100) : 0;
      const lh = total ? Math.round((d.lost / max) * 100) : 0;
      const dd = d.date.slice(8) + "." + d.date.slice(5, 7);
      return `<div class="daybar" title="${dd}: ${d.won}✓ ${d.lost}✗">
        ${lh ? `<u class="lost" style="height:${lh}%"></u>` : ""}
        ${wh ? `<u style="height:${wh}%"></u>` : ""}
        ${!total ? `<u style="height:3px;opacity:.25"></u>` : ""}
        <em>${dd.slice(0, 2)}</em>
      </div>`;
    }).join("");

    /* dönemsel */
    const line = (label, o) => `
      <div class="pline"><span>${label}</span>
        <i><u style="width:${o.rate}%"></u></i>
        <b>${o.won}/${o.won + o.lost}</b></div>`;
    $("#periodLines").innerHTML =
      line("Bugün", s.day) + line("Son 7 gün", s.week) + line("Son 30 gün", s.month) +
      `<p class="disclaimer">Başarı yüzdesi = kazanan ÷ (kazanan + kaybeden). İptal edilen ve beklemedeki tahminler hesaba katılmaz. Bu oran geçmişe dayalıdır, <b>gelecek için garanti değildir.</b></p>`;
  }

  /* =========================================================
     GEÇMİŞ (değişiklik kayıtları)
     ========================================================= */
  async function renderHistory() {
    const hist = await DB.getHistory();
    const matches = await DB.getMatches();
    const list = $("#historyList");
    if (!hist.length) { list.innerHTML = ""; $("#historyEmpty").hidden = false; return; }
    $("#historyEmpty").hidden = true;

    list.innerHTML = hist.slice(0, 60).map((h, i) => {
      const m = matches.find(x => x.id === h.matchId);
      const title = m ? `${m.home} – ${m.away}` : "Silinmiş maç";
      return `
      <div class="hrow" style="animation-delay:${Math.min(i * 35, 400)}ms">
        <span class="hrow__ic">🕓</span>
        <div class="hrow__b">
          <b>${esc(title)} · ${esc(h.label)}</b>
          <p><span class="from">${RESULT_TR[h.prev] || h.prev}</span> → <span class="to">${RESULT_TR[h.next] || h.next}</span></p>
          <time>${new Date(h.at).toLocaleString("tr-TR")}</time>
        </div>
      </div>`;
    }).join("");
    App.watchReveal(list);
  }

  /* =========================================================
     DUYURU
     ========================================================= */
  function bindAnnounce() {
    $("#announceForm").addEventListener("submit", async e => {
      e.preventDefault();
      const t = $("#anTitle").value.trim();
      const b = $("#anBody").value.trim();
      if (!t || !b) { App.toast("Başlık ve mesaj gerekli", "err"); return; }
      await DB.notify("announce", t, b);
      $("#anTitle").value = ""; $("#anBody").value = "";
      App.toast("Duyuru gönderildi 📢");
      App.haptic(14);
      Bus.post({ t: "notify" });
      App.renderNotifications();
    });
  }

  /* =========================================================
     ETKİNLİK YÖNETİMİ
     ========================================================= */
  const EV_TR = { open: "AÇIK", live: "DEVAM EDİYOR", failed: "BİTTİ · YANLIŞ TAHMİN", completed: "TAMAMLANDI 🎉", closed: "KAPATILDI" };
  let evEditingId = null;
  let evMatchesCache = [];

  const evBadge = ev => `<span class="estatus estatus--${ev.status}">${EV_TR[ev.status] || ev.status}</span>`;

  async function loadEvMatches() {
    evMatchesCache = await DB.getMatches();
    return `<option value="">— Maç seç —</option>` +
      evMatchesCache.map(m => `<option value="${m.id}">${esc(m.home)} – ${esc(m.away)}</option>`).join("");
  }

  function evRow(opts, s = {}) {
    const row = document.createElement("div");
    row.className = "evrow";
    row.innerHTML = `
      <span class="evrow__n"></span>
      <select class="e-match">${opts}</select>
      <input class="e-pred" placeholder="Tahmin (1.5 ÜST)" value="${esc(s.pred || "")}" />
      <input class="e-odds" type="number" step="0.01" min="1.01" placeholder="Oran" value="${s.odds != null ? s.odds : ($("#eOdds").value || 1.2)}" />
      <select class="e-res">
        <option value="pending">⏳ Beklemede</option>
        <option value="won">✓ Kazandı</option>
        <option value="lost">✗ Kaybetti</option>
        <option value="cancelled">⊘ İptal</option>
      </select>
      <button type="button" class="del" aria-label="Adımı sil">✕</button>`;

    const sel = row.querySelector(".e-match");
    if (s.matchId) {
      sel.value = s.matchId;
      if (sel.value !== s.matchId && s.match) {
        // maç silinmiş — kayıtlı etiketi koru
        const o = document.createElement("option");
        o.value = ""; o.textContent = s.match;
        sel.prepend(o); sel.value = "";
      }
    } else if (s.match) {
      const o = document.createElement("option");
      o.value = ""; o.textContent = s.match;
      sel.prepend(o); sel.value = "";
    }
    if (s.result) row.querySelector(".e-res").value = s.result;

    sel.addEventListener("change", async () => {
      const mid = sel.value;
      if (!mid) return;
      const preds = await DB.getPredictions(mid);
      const predInput = row.querySelector(".e-pred");
      const oddsInput = row.querySelector(".e-odds");
      if (!predInput.value && preds.length) predInput.value = preds[0].label;
      if (preds.length && (!oddsInput.value || parseFloat(oddsInput.value) === 1.2)) oddsInput.value = preds[0].odds;
    });
    row.querySelector(".del").onclick = () => {
      if ($$("#evSteps .evrow").length <= 1) { App.toast("En az bir adım gerekli", "err"); return; }
      row.remove(); renumberEvRows();
    };
    return row;
  }

  function renumberEvRows() {
    $$("#evSteps .evrow .evrow__n").forEach((n, i) => n.textContent = i + 1);
  }

  async function generateEvSteps(opts) {
    if (opts == null) opts = await loadEvMatches();
    const n = Math.max(1, Math.min(30, parseInt($("#eCount").value, 10) || 10));
    const odds = (parseFloat($("#eOdds").value) || 1.2).toFixed(2);
    const rows = $("#evSteps");
    rows.innerHTML = "";
    for (let i = 0; i < n; i++) rows.appendChild(evRow(opts, { odds }));
    renumberEvRows();
    App.toast(n + " adım oluşturuldu");
  }

  async function openEventForm(ev = null) {
    const form = $("#eventForm");
    form.hidden = false;
    evEditingId = ev ? ev.id : null;
    $("#eformTitle").textContent = ev ? "Etkinliği Düzenle" : "Yeni Etkinlik";
    $("#eSave").textContent = ev ? "Güncelle" : "Kaydet";
    $("#eTitle").value = ev ? ev.title : "";
    $("#eDesc").value = ev ? ev.desc || "" : "";
    $("#eOdds").value = ev ? Number(ev.startOdds || 1.2).toFixed(2) : "1.20";
    $("#eCount").value = ev ? (ev.steps || []).length : 10;
    $("#eFee").value = ev && ev.entryFee ? ev.entryFee : "";
    $("#eWinn").value = ev && ev.totalWinnings ? ev.totalWinnings : "";

    const opts = await loadEvMatches();
    const rows = $("#evSteps");
    rows.innerHTML = "";
    if (ev && ev.steps && ev.steps.length) ev.steps.forEach(s => rows.appendChild(evRow(opts, s)));
    else for (let i = 0; i < Math.max(1, Math.min(30, parseInt($("#eCount").value, 10) || 10)); i++)
      rows.appendChild(evRow(opts, { odds: $("#eOdds").value || 1.2 }));
    renumberEvRows();
    form.scrollIntoView({ behavior: "smooth", block: "start" });
    setTimeout(() => $("#eTitle").focus(), 350);
  }

  function closeEventForm() {
    $("#eventForm").hidden = true;
    evEditingId = null;
  }

  async function saveEventForm(e) {
    e.preventDefault();
    const title = $("#eTitle").value.trim();
    if (!title) { App.toast("Başlık gerekli", "err"); return; }
    const rows = $$("#evSteps .evrow");
    if (!rows.length) { App.toast("En az bir adım gerekli", "err"); return; }

    const steps = rows.map(r => {
      const sel = r.querySelector(".e-match");
      const mid = sel.value || null;
      /* placeholder "— Maç seç —" seçilmemiş sayılır; kullanıcıya asla gösterilmez */
      const mname = mid && sel.selectedOptions[0] ? sel.selectedOptions[0].textContent.trim() : "Maç belirlenmedi";
      return {
        matchId: mid,
        match: mname,
        pred: r.querySelector(".e-pred").value.trim() || "Tahmin",
        odds: parseFloat(r.querySelector(".e-odds").value) || parseFloat($("#eOdds").value) || 1.2,
        result: r.querySelector(".e-res").value
      };
    });

    const ev = {
      id: evEditingId || DB.uid("ev"),
      title,
      desc: $("#eDesc").value.trim(),
      startOdds: parseFloat($("#eOdds").value) || 1.2,
      entryFee: Math.max(0, parseFloat($("#eFee").value) || 0),
      totalWinnings: Math.max(0, parseFloat($("#eWinn").value) || 0),
      stepCount: steps.length,
      steps
    };
    if (evEditingId) ev._editing = true;

    await DB.saveEvent(ev);
    App.toast(evEditingId ? "Etkinlik güncellendi ✓" : "Etkinlik oluşturuldu ✓");
    App.haptic(14);
    closeEventForm();
    Bus.post({ t: "events" });
    renderEventsAdmin();
  }

  async function renderEventsAdmin() {
    const list = $("#eventAdminList");
    if (!list) return;
    const evs = await DB.getEvents();
    if (!evs.length) {
      list.innerHTML = "";
      $("#eventAdminEmpty").hidden = false;
      return;
    }
    $("#eventAdminEmpty").hidden = true;
    list.innerHTML = evs.map(ev => {
      const p = DB.eventProgress(ev);
      const closed = ev.status === "closed";
      const fee = Number(ev.entryFee || 0);
      const winn = Number(ev.totalWinnings || 0);
      const TL = v => v.toLocaleString("tr-TR", { maximumFractionDigits: 2 });
      return `
      <div class="evadmin glass" data-ev="${ev.id}">
        <div class="evadmin__info">
          <div class="line1"><b>${esc(ev.title)}</b>${evBadge(ev)}</div>
          <em>${Number(ev.startOdds || 1.2).toFixed(2)} başlangıç · ${p.total} adım · sıradaki ${Math.min(p.current, p.total)}/${p.total} · ${p.won} kazanıldı${fee ? " · Giriş ₺" + TL(fee) : ""}</em>
          <div class="evwin">
            <span class="evwin__l">💰 Toplam Kazanç</span>
            <input class="evwin__i" type="number" min="0" step="1" value="${winn || 0}" aria-label="Toplam kazanç" />
            <button class="btn btn--ghost btn--sm" data-act="winn">Kaydet</button>
          </div>
        </div>
        <div class="evadmin__acts">
          <button class="btn btn--ghost btn--sm" data-act="edit">Düzenle</button>
          <button class="btn btn--ghost btn--sm" data-act="toggle">${closed ? "Aç" : "Kapat"}</button>
          <button class="btn btn--ghost btn--sm" data-act="del">Sil</button>
        </div>
      </div>`;
    }).join("");

    $$("#eventAdminList .evadmin").forEach(card => {
      const id = card.dataset.ev;
      card.querySelector('[data-act="edit"]').onclick = async () => {
        const ev = (await DB.getEvents()).find(x => x.id === id);
        if (ev) openEventForm(ev);
      };
      card.querySelector('[data-act="winn"]').onclick = async () => {
        const v = Math.max(0, parseFloat(card.querySelector(".evwin__i").value) || 0);
        const ev = await DB.setEventWinnings(id, v);
        if (!ev) return;
        App.toast("Toplam kazanç güncellendi ✓");
        App.haptic(10);
        Bus.post({ t: "events" });
        if (App.renderEvents) App.renderEvents();
        renderEventsAdmin();
      };
      card.querySelector('[data-act="toggle"]').onclick = async () => {
        const ev = (await DB.getEvents()).find(x => x.id === id);
        if (!ev) return;
        await DB.setEventOpen(id, ev.status === "closed");
        App.toast(ev.status === "closed" ? "Etkinlik açıldı ✓" : "Etkinlik kapatıldı");
        App.haptic(10);
        Bus.post({ t: "events" });
        renderEventsAdmin();
      };
      card.querySelector('[data-act="del"]').onclick = async () => {
        if (!confirm("Etkinlik silinsin mi? Kullanıcı listesinden de kalkar.")) return;
        await DB.deleteEvent(id);
        App.toast("Etkinlik silindi");
        Bus.post({ t: "events" });
        renderEventsAdmin();
      };
    });
    App.watchReveal($("#seg-events"));
  }

  function bindEvents() {
    $("#newEventBtn").addEventListener("click", () => {
      if ($("#eventForm").hidden) openEventForm(); else closeEventForm();
    });
    $("#eGen").addEventListener("click", () => generateEvSteps());
    $("#eCancel").addEventListener("click", closeEventForm);
    $("#eventForm").addEventListener("submit", saveEventForm);
  }

  /* =========================================================
     VERİ — yedek al / geri yükle / CSV dışa aktar
     ========================================================= */
  function downloadFile(name, content, type) {
    const blob = new Blob([content], { type: type || "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url; a.download = name;
    document.body.appendChild(a); a.click();
    setTimeout(() => { URL.revokeObjectURL(url); a.remove(); }, 900);
  }
  /* Excel TR uyumluluğu: BOM + noktalı virgül ayraç */
  const csvCell = v => {
    const s = String(v == null ? "" : v);
    return /[";\r\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
  };
  const toCsv = rows => "\uFEFF" + rows.map(r => r.map(csvCell).join(";")).join("\r\n");
  const dayStr = ts => new Date(ts).toLocaleString("tr-TR");

  let pendingRestore = null;

  function bindData() {
    $("#btnExport").addEventListener("click", async () => {
      try {
        const pack = await DB.exportData();
        const n = Object.values(pack.data).reduce((a, b) => a + b.length, 0);
        downloadFile("doksanbes-yedek-" + new Date().toISOString().slice(0, 10) + ".json",
          JSON.stringify(pack, null, 2), "application/json");
        App.toast("Yedek indirildi ✓ (" + n + " kayıt)");
        App.haptic([15, 40, 15]);
      } catch (err) {
        App.toast("Yedek alınamadı: " + err.message, "err");
      }
    });

    $("#fileRestore").addEventListener("change", async e => {
      const f = e.target.files && e.target.files[0];
      e.target.value = "";               // aynı dosya tekrar seçilebilsin
      if (!f) return;
      const info = $("#restoreInfo");
      try {
        const pack = JSON.parse(await f.text());
        if (!pack || pack.app !== "doksanbes" || !pack.data)
          throw new Error("Bu dosya bir DOKSANBES yedeği değil");
        pendingRestore = pack;
        const c = t => (Array.isArray(pack.data[t]) ? pack.data[t].length : 0);
        info.hidden = false;
        info.innerHTML = `
          <b>📄 ${App.esc(f.name)}</b>
          <span>Dışa aktarma: ${pack.exportedAt ? dayStr(new Date(pack.exportedAt)) : "bilinmiyor"}</span>
          <span>${c("matches")} maç · ${c("predictions")} tahmin · ${c("bets")} bahis · ${c("events")} etkinlik · ${c("favorites")} favori</span>
          <button class="btn btn--danger btn--block" id="btnDoRestore">⚠ Geri Yükle — mevcut veriler silinecek</button>`;
        $("#btnDoRestore").addEventListener("click", doRestore);
        App.toast("Yedek okundu — geri yükleme için onayla");
      } catch (err) {
        pendingRestore = null;
        info.hidden = true;
        App.toast("Okunamadı: " + err.message, "err");
      }
    });

    $("#btnCsvBets").addEventListener("click", async () => {
      const bets = await DB.getBets();
      const preds = await DB.getAllPredictions();
      const by = {};
      preds.forEach(p => (by[p.matchId] = by[p.matchId] || []).push(p));
      const rows = [["Tarih", "Maç", "Oran", "Yatırılan (₺)", "Sonuç", "Kâr/Zarar (₺)"]];
      [...bets].sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0)).forEach(b => {
        const o = DB.betOutcome(b, by[b.matchId]);
        rows.push([dayStr(b.createdAt || Date.now()), b.match || b.matchId || "—",
          b.odds, b.stake, o.label, o.pnl]);
      });
      downloadFile("doksanbes-bahisler.csv", toCsv(rows), "text/csv;charset=utf-8");
      App.toast(bets.length + " bahis CSV'ye aktarıldı ✓");
    });

    $("#btnCsvMatches").addEventListener("click", async () => {
      const ms = await DB.getMatches();
      const preds = await DB.getAllPredictions();
      const cnt = {};
      preds.forEach(p => (cnt[p.matchId] = (cnt[p.matchId] || 0) + 1));
      const rows = [["Tarih", "Saat", "Ev sahibi", "Deplasman", "Lig", "Yayın", "Tahmin sayısı"]];
      [...ms].sort((a, b) => String(b.date).localeCompare(String(a.date))).forEach(m => {
        rows.push([m.date, m.time, m.home, m.away, m.league, m.publish, cnt[m.id] || 0]);
      });
      downloadFile("doksanbes-maclar.csv", toCsv(rows), "text/csv;charset=utf-8");
      App.toast(ms.length + " maç CSV'ye aktarıldı ✓");
    });
  }

  async function doRestore() {
    if (!pendingRestore) return;
    if (!confirm("Tüm mevcut veriler silinip yedek geri yüklenecek.\nBu işlem geri alınamaz. Devam edilsin mi?")) return;
    const pack = pendingRestore;
    pendingRestore = null;
    $("#restoreInfo").hidden = true;
    try {
      const counts = await DB.importData(pack, "replace");
      App.toast("Geri yüklendi ✓ · " + (counts.matches || 0) + " maç, " + (counts.bets || 0) + " bahis");
      App.haptic([25, 50, 80]);
      Bus.post({ t: "match" });
      await App.reload();
      await renderAdminList();
      await renderSettle();
      await renderStats();
      await renderHistory();
      await renderEventsAdmin();
    } catch (err) {
      App.toast("Geri yükleme hatası: " + err.message, "err");
    }
  }

  /* =========================================================
     YENİLEME
     ========================================================= */
  async function refresh() {
    if (!isLogged()) return;
    await renderAdminList();
    await renderSettle();
    await renderStats();
    await renderHistory();
    await renderEventsAdmin();
    App.watchReveal($("#view-admin"));
  }

  function init() {
    bindLogin();
    bindSegs();
    bindForm();
    bindAdminList();
    bindSettle();
    bindAnnounce();
    bindEvents();
    bindData();
  }

  return { init, onOpen, refresh };
})();

document.addEventListener("DOMContentLoaded", () => Admin.init());
