/* =========================================================
   ONLINE: UID, teman, party (2 orang), dan antrean lawan nyata
   - solo  -> 1v1
   - party 2 orang -> 2v2 (dicocokkan dengan party lain)
   ========================================================= */
(function () {
  const db = firebase.database();
  const MODES = ["RANKED", "QUICK MATCH"];
  let queued = null;      // { mode, size, teamId, ref }
  let matchListener = null;
  let shownMatchId = null;

  const prof = () => { try { return JSON.parse(localStorage.getItem("stickfist_profile") || "null"); } catch (_) { return null; } };
  const myUid = () => (prof() || {}).uid;
  const myName = () => (prof() || {}).name;
  const modeKey = () => (localStorage.getItem("stickfist_lobby_save_v1__" + myName()) ? JSON.parse(localStorage.getItem("stickfist_lobby_save_v1__" + myName())).selectedMode : "RANKED") || "RANKED";
  const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const safeMode = (m) => String(m).replace(/[^A-Za-z]/g, "_");

  // ----- tombol TEMAN di pojok kanan atas lobi -----
  const teamBtn = document.createElement("button");
  teamBtn.type = "button";
  teamBtn.textContent = "👥 TEMAN";
  teamBtn.style.cssText = "position:fixed;right:12px;top:56px;z-index:60;font:900 13px Arial;padding:8px 10px;border:3px solid #181614;background:#f5c542;cursor:pointer;box-shadow:3px 3px 0 #181614";
  teamBtn.addEventListener("click", openFriends);
  document.body.appendChild(teamBtn);

  // ----- pertemanan & party -----
  function openFriends() {
    const uid = myUid();
    if (!uid) return;
    openModal("TEMAN & PARTY", `
      <p><b>UID kamu:</b> <code id="my-uid">${esc(uid)}</code>
        <button type="button" class="act-btn" id="copy-uid">SALIN</button></p>
      <p>Bagikan UID ini ke temanmu supaya bisa menambahkanmu.</p>
      <div style="display:flex;gap:6px;margin:8px 0">
        <input id="add-uid" placeholder="Masukkan UID teman" style="flex:1;padding:8px;border:3px solid #181614;font:14px Arial">
        <button type="button" class="act-btn gold" id="send-req">KIRIM</button>
      </div>
      <div id="online-body">Memuat...</div>
    `);
    document.getElementById("copy-uid").addEventListener("click", () => {
      navigator.clipboard && navigator.clipboard.writeText(uid);
      showToast("UID disalin");
    });
    document.getElementById("send-req").addEventListener("click", sendRequest);
    renderOnline();
  }

  async function sendRequest() {
    const to = (document.getElementById("add-uid").value || "").trim();
    if (!to || to === myUid()) return showToast("UID tidak valid");
    const snap = await db.ref("users/" + to).get();
    if (!snap.exists()) return showToast("UID tidak ditemukan");
    await db.ref(`requests/${to}/${myUid()}`).set({ name: myName(), t: Date.now() });
    showToast("Permintaan terkirim ke " + snap.val().name);
    document.getElementById("add-uid").value = "";
  }

  function renderOnline() {
    const uid = myUid();
    Promise.all([
      db.ref("friends/" + uid).get(),
      db.ref("requests/" + uid).get(),
      db.ref("party/" + uid).get(),
      db.ref("presence").get()
    ]).then(([f, r, p, pr]) => {
      const body = document.getElementById("online-body");
      if (!body) return;
      const friends = f.val() || {};
      const reqs = r.val() || {};
      const party = p.val();
      const pres = pr.val() || {};
      const now = Date.now();
      const reqHtml = Object.entries(reqs).map(([fid, v]) =>
        `<div>${esc(v.name)} <button class="act-btn gold" data-accept="${fid}" type="button">TERIMA</button>
         <button class="act-btn" data-decline="${fid}" type="button">TOLAK</button></div>`).join("") || "<i>Tidak ada permintaan.</i>";
      const friendHtml = Object.entries(friends).map(([fid, v]) => {
        const on = pres[fid] && now - pres[fid].t < 120000;
        return `<div>${esc(v.name)} <span style="color:${on ? "#15803d" : "#888"}">${on ? "online" : "offline"}</span>
          ${party ? "" : `<button class="act-btn" data-invite="${fid}" type="button">AJAK PARTY</button>`}
          <button class="act-btn" data-unfriend="${fid}" type="button">HAPUS</button></div>`;
      }).join("") || "<i>Belum ada teman.</i>";
      const partyHtml = party
        ? `<p>Party: <b>${esc(party.partnerName)}</b> <button class="act-btn" data-leave="1" type="button">KELUAR PARTY</button></p>`
        : "<p>Belum punya party. Ajak teman supaya bisa main 2v2.</p>";
      body.innerHTML = `<h3>Permintaan masuk</h3>${reqHtml}<h3>Teman</h3>${friendHtml}<h3>Party</h3>${partyHtml}`;
      body.querySelectorAll("[data-accept]").forEach((b) => b.addEventListener("click", () => acceptFriend(b.dataset.accept)));
      body.querySelectorAll("[data-decline]").forEach((b) => b.addEventListener("click", () => db.ref(`requests/${uid}/${b.dataset.decline}`).remove().then(renderOnline)));
      body.querySelectorAll("[data-unfriend]").forEach((b) => b.addEventListener("click", () => unfriend(b.dataset.unfriend)));
      body.querySelectorAll("[data-invite]").forEach((b) => b.addEventListener("click", () => invite(b.dataset.invite)));
      const leave = body.querySelector("[data-leave]");
      if (leave) leave.addEventListener("click", leaveParty);
    });
  }

  async function acceptFriend(fid) {
    const uid = myUid();
    const fname = (await db.ref(`requests/${uid}/${fid}`).get()).val();
    await db.ref(`friends/${uid}/${fid}`).set({ name: (fname && fname.name) || fid });
    await db.ref(`friends/${fid}/${uid}`).set({ name: myName() });
    await db.ref(`requests/${uid}/${fid}`).remove();
    renderOnline();
  }

  async function unfriend(fid) {
    const uid = myUid();
    await db.ref(`friends/${uid}/${fid}`).remove();
    await db.ref(`friends/${fid}/${uid}`).remove();
    renderOnline();
  }

  // ----- party: undangan lalu diterima -----
  async function invite(fid) {
    const uid = myUid();
    await db.ref(`partyInvites/${fid}/${uid}`).set({ name: myName(), t: Date.now() });
    showToast("Undangan party dikirim");
  }

  async function leaveParty() {
    const uid = myUid();
    const p = (await db.ref("party/" + uid).get()).val();
    if (p) {
      await db.ref("party/" + p.partnerUid).remove();
      await db.ref("party/" + uid).remove();
    }
    renderOnline();
  }

  // undangan masuk: tampilkan dan bisa diterima
  function listenInvites() {
    const uid = myUid();
    if (!uid) return;
    db.ref("partyInvites/" + uid).on("child_added", (s) => {
      const from = s.key;
      const v = s.val() || {};
      if (Date.now() - (v.t || 0) > 5 * 60 * 1000) return db.ref(`partyInvites/${uid}/${from}`).remove();
      openModal("UNDANGAN PARTY", `<p><b>${esc(v.name)}</b> mengajakmu bermain party (2v2).</p>
        <button type="button" class="act-btn gold" id="inv-yes">TERIMA</button>
        <button type="button" class="act-btn" id="inv-no">TOLAK</button>`);
      document.getElementById("inv-yes").addEventListener("click", async () => {
        await db.ref(`party/${uid}`).set({ partnerUid: from, partnerName: v.name });
        await db.ref(`party/${from}`).set({ partnerUid: uid, partnerName: myName() });
        await db.ref(`partyInvites/${uid}/${from}`).remove();
        closeModal(); showToast("Party terbentuk!");
      });
      document.getElementById("inv-no").addEventListener("click", async () => {
        await db.ref(`partyInvites/${uid}/${from}`).remove(); closeModal();
      });
    });
  }

  // ----- antrean lawan nyata -----
  function teamInfo(party) {
    const uid = myUid();
    if (!party) return { teamId: uid, size: 1, members: { [uid]: myName() } };
    const pair = [uid, party.partnerUid].sort();
    return { teamId: pair[0], size: 2, members: { [uid]: myName(), [party.partnerUid]: party.partnerName } };
  }

  async function startSearch() {
    const uid = myUid();
    const party = (await db.ref("party/" + uid).get()).val();
    const info = teamInfo(party);
    // hanya pemimpin tim (teamId) yang masuk antrean, supaya tidak dobel
    if (info.teamId !== uid && party) {
      showToast("Pemimpin party yang menekan FIND MATCH.");
      return;
    }
    const mode = safeMode(modeKey());
    const ref = db.ref(`queue/${mode}/${info.size}/${info.teamId}`);
    await ref.set({ members: info.members, t: Date.now(), claim: null });
    queued = { mode, size: info.size, teamId: info.teamId, ref };
    setSearchUI(true);
    listenMatch();
    tryPair();
  }

  async function tryPair() {
    if (!queued) return;
    const snap = await db.ref(`queue/${queued.mode}/${queued.size}`).get();
    const teams = snap.val() || {};
    for (const [teamId, t] of Object.entries(teams)) {
      if (teamId === queued.teamId || t.claim) continue;
      const claimRef = db.ref(`queue/${queued.mode}/${queued.size}/${teamId}/claim`);
      const res = await claimRef.transaction((cur) => cur ? undefined : queued.teamId);
      if (res.committed && res.snapshot.val() === queued.teamId) {
        const mine = (await db.ref(`queue/${queued.mode}/${queued.size}/${queued.teamId}`).get()).val();
        const matchId = "m_" + Date.now() + "_" + Math.floor(Math.random() * 1e6);
        const mineMembers = Object.entries(mine.members).map(([u, n]) => ({ uid: u, name: n }));
        const theirMembers = Object.entries(t.members).map(([u, n]) => ({ uid: u, name: n }));
        const writes = [];
        mineMembers.forEach((m) => writes.push(db.ref("matches/" + m.uid).set({ matchId, mode: queued.mode, size: queued.size, team: "A", enemies: theirMembers, allies: mineMembers, t: Date.now() })));
        theirMembers.forEach((m) => writes.push(db.ref("matches/" + m.uid).set({ matchId, mode: queued.mode, size: queued.size, team: "B", enemies: mineMembers, allies: theirMembers, t: Date.now() })));
        writes.push(db.ref(`queue/${queued.mode}/${queued.size}/${queued.teamId}`).remove());
        writes.push(db.ref(`queue/${queued.mode}/${queued.size}/${teamId}`).remove());
        await Promise.all(writes);
        return;
      }
    }
  }

  function listenMatch() {
    const uid = myUid();
    if (matchListener) db.ref("matches/" + uid).off("value", matchListener);
    matchListener = (s) => {
      const m = s.val();
      if (!m || m.matchId === shownMatchId) return;
      shownMatchId = m.matchId;
      showMatch(m);
    };
    db.ref("matches/" + uid).on("value", matchListener);
    // jika belum ada lawan, terus coba pasangkan
    if (queued) {
      const timer = setInterval(() => { if (!queued) return clearInterval(timer); tryPair(); }, 3000);
    }
  }

  function showMatch(m) {
    const names = (arr) => arr.map((x) => esc(x.name)).join(", ");
    setSearchUI(false);
    openModal("MATCH FOUND!", `
      <p><b>Mode:</b> ${esc(m.mode)} • <b>${m.size === 2 ? "2v2" : "1v1"}</b></p>
      <p><b>Tim kamu:</b> ${names(m.allies)}</p>
      <p><b>Lawan:</b> ${names(m.enemies)}</p>
      <button type="button" class="act-btn gold" id="m-accept">TERIMA & BERTARUNG</button>
      <button type="button" class="act-btn" id="m-reject">TOLAK</button>`);
    document.getElementById("m-accept").addEventListener("click", async () => {
      await db.ref("matches/" + myUid()).remove();
      closeModal();
      showToast("Pertarungan online: sinkronisasi gerakan sedang dikerjakan.");
    });
    document.getElementById("m-reject").addEventListener("click", async () => {
      await db.ref("matches/" + myUid()).remove();
      await cancelSearch();
      closeModal();
    });
  }

  async function cancelSearch() {
    if (queued) await queued.ref.remove();
    queued = null;
    setSearchUI(false);
  }

  function setSearchUI(on) {
    const t = document.getElementById("find-match-title");
    const s = document.getElementById("find-match-sub");
    if (!t || !s) return;
    t.textContent = on ? "MENCARI..." : "FIND MATCH";
    s.textContent = on ? `${modeKey()} • mencari lawan online` : `MODE: ${modeKey()} • READY`;
    document.getElementById("btn-find-match").classList.toggle("searching", on);
  }

  // tombol FIND MATCH untuk Ranked & Quick Match memakai antrean nyata
  document.addEventListener("click", (e) => {
    const b = e.target.closest("#btn-find-match");
    if (!b) return;
    const mode = modeKey();
    if (!MODES.includes(mode)) return; // mode lain tetap memakai alur lama
    e.stopImmediatePropagation();
    e.preventDefault();
    if (queued) cancelSearch(); else startSearch();
  }, true);

  // pembersihan saat keluar halaman
  window.addEventListener("pagehide", () => { if (queued) queued.ref.remove(); });

  // partner party selalu sesuai data server (bukan contoh)
  function listenParty() {
    const uid = myUid();
    if (!uid) return;
    db.ref("party/" + uid).on("value", (sn) => {
      const p = sn.val();
      window.__partnerName = p ? p.partnerName : null;
      if (window.renderPartyAndEvent) window.renderPartyAndEvent();
    });
  }
  window.openFriends = openFriends;
  listenParty();
  listenInvites();
})();
