(function () {
  'use strict';
  const { CATS, distM } = window.UrbexData;
  const riskOf = p => p._risk || (p._risk = window.UrbexData.riskOf(p));
  // Indicatore a tre tacche del livello di rischio.
  const riskMeter = r => `<span class="risk r${r.level}" title="Rischio ${r.label.toLowerCase()}"><i></i><i></i><i></i><b>${r.label}</b></span>`;

  // ---------- Stile delle categorie ----------
  const CAT_COLORS = {
    borgo: '#f2a65e', stazione: '#7fa8ff', industria: '#e6cc5c',
    edificio: '#f27b7b', rudere: '#bfb2a3', altro: '#b893f2'
  };
  const ICONS = {
    borgo: '<path d="M4 20V10l8-6 8 6v10"/><path d="M10 20v-5h4v5"/>',
    stazione: '<rect x="6" y="3" width="12" height="13" rx="3"/><path d="M6 10h12M9.5 13h.01M14.5 13h.01M8.5 19l-2 2.5M15.5 19l2 2.5"/>',
    industria: '<path d="M3 20V10.5l5 3.5v-3.5l5 3.5V4h4l1.2 10H21v6z"/>',
    edificio: '<path d="M5 21V4h9v4h5v13"/><path d="M3 21h18M8.5 8h2M8.5 12h2M8.5 16h2M15 12h1.5M15 16h1.5"/>',
    rudere: '<path d="M3 20h18M6 20v-9M10 20v-5M14 20V7M18 20v-3"/><path d="M4.5 11h3M12.5 7h3"/>',
    altro: '<circle cx="12" cy="12" r="3"/><circle cx="12" cy="12" r="8"/>'
  };
  const svg = (inner, cls = '') => `<svg viewBox="0 0 24 24" class="${cls}" aria-hidden="true">${inner}</svg>`;
  const I = {
    pin: '<path d="M12 21s7-6.2 7-12a7 7 0 0 0-14 0c0 5.8 7 12 7 12z"/><circle cx="12" cy="9" r="2.5"/>',
    nav: '<path d="M3 11l18-8-8 18-2-8z"/>',
    apple: '<path d="M4 5l5-2 6 2 5-2v16l-5 2-6-2-5 2z"/><path d="M9 3v16M15 5v16"/>',
    waze: '<path d="M5 15a8 8 0 1 1 14 0c0 2-2 3-4 3H9c-2 0-4-1-4-3z"/><path d="M9.5 11h.01M14.5 11h.01M10 14c1 .8 3 .8 4 0"/>',
    map: '<path d="M9 4L3 6v14l6-2 6 2 6-2V4l-6 2z"/><path d="M9 4v14M15 6v14"/>',
    share: '<path d="M12 3v12M7 8l5-5 5 5"/><path d="M5 13v6a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-6"/>',
    copy: '<rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15V6a2 2 0 0 1 2-2h9"/>',
    back: '<path d="M15 6l-6 6 6 6"/>',
    ext: '<path d="M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5"/>',
    warn: '<path d="M12 3l9.5 17h-19z"/><path d="M12 10v4M12 17v.01"/>'
  };
  const SOURCE_LABEL = { curated: 'Selezione curata', wikidata: 'Wikidata', osm: 'OpenStreetMap' };

  const state = {
    places: [], query: '',
    cats: new Set(Object.keys(CATS)), me: null, sources: {}, updated: 0, loaded: false
  };

  const $ = s => document.querySelector(s);
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const norm = s => (s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
  const isMobile = () => matchMedia('(max-width: 860px)').matches;
  const km = m => m < 1000 ? `${Math.round(m)} m` : m < 9950 ? `${(m / 1000).toFixed(1)} km` : `${Math.round(m / 1000)} km`;

  // ---------- Mappa ----------
  const SICILY_VIEW = matchMedia('(max-width: 860px)').matches ? [[37.25, 14.1], 7] : [[37.55, 14.15], 8];
  const map = L.map('map', { zoomControl: false, preferCanvas: true, worldCopyJump: true, maxZoom: 19, minZoom: 5 })
    .setView(...SICILY_VIEW);
  L.control.zoom({ position: 'bottomright' }).addTo(map);
  const esri = (s, o = {}) => L.tileLayer(`https://server.arcgisonline.com/ArcGIS/rest/services/${s}/MapServer/tile/{z}/{y}/{x}`, o);
  // Le scritte non vanno mai ingrandite oltre il loro zoom reale (diventerebbero enormi):
  // ogni livello compare solo negli zoom in cui esiste davvero.
  const BASES = [
    L.layerGroup([
      esri('Canvas/World_Dark_Gray_Base', { maxZoom: 16, attribution: 'Esri, HERE, Garmin, &copy; OpenStreetMap' }),
      esri('Canvas/World_Dark_Gray_Reference', { maxZoom: 16 }),
      // Da vicino: mappa stradale dettagliata, ricolorata in scuro, con scritte della misura giusta.
      esri('World_Street_Map', { minZoom: 17, maxZoom: 19, className: 'tiles-dark', attribution: 'Esri, HERE, Garmin, &copy; OpenStreetMap' })
    ]),
    L.layerGroup([
      esri('World_Imagery', { maxNativeZoom: 18, maxZoom: 19, attribution: 'Esri, Maxar, Earthstar Geographics' }),
      esri('Reference/World_Boundaries_and_Places', { maxZoom: 18 })
    ])
  ];
  let baseIdx = 0;
  BASES[0].addTo(map);
  $('#btn-layers').onclick = () => {
    map.removeLayer(BASES[baseIdx]);
    baseIdx = (baseIdx + 1) % BASES.length;
    BASES[baseIdx].addTo(map);
    $('#btn-layers').classList.toggle('on', baseIdx === 1);
    toast(baseIdx === 1 ? 'Vista satellite' : 'Vista mappa');
  };

  const cluster = L.markerClusterGroup({
    showCoverageOnHover: false, maxClusterRadius: 48, spiderfyDistanceMultiplier: 1.6,
    chunkedLoading: true, chunkInterval: 120, chunkDelay: 30, removeOutsideVisibleBounds: true,
    iconCreateFunction: c => {
      const n = c.getChildCount();
      const s = n < 10 ? 34 : n < 50 ? 40 : 46;
      return L.divIcon({ html: `<span>${n}</span>`, className: 'cluster' + (n >= 50 ? ' big' : ''), iconSize: [s, s] });
    }
  });
  map.addLayer(cluster);

  function pinIcon(p, sel) {
    return L.divIcon({
      className: 'pin' + (sel ? ' sel' : ''),
      html: `<svg class="p" viewBox="0 0 30 38" style="--c:${CAT_COLORS[p.cat]}">
        <path class="body" d="M15 36.5S28 23.4 28 14A13 13 0 0 0 2 14c0 9.4 13 22.5 13 22.5z"/>
        <g class="g" transform="translate(7.5 6.5) scale(.625)" style="stroke-width:3.2;stroke:#0d1214">${ICONS[p.cat] || ICONS.altro}</g></svg>`,
      iconSize: [30, 38], iconAnchor: [15, 37]
    });
  }

  // ---------- Filtri ----------
  const areaPlaces = () => state.places;
  function visiblePlaces() {
    const q = norm(state.query);
    return areaPlaces().filter(p => state.cats.has(p.cat) && (!q || norm(p.name + ' ' + p.desc).includes(q)));
  }

  function buildChips() {
    const counts = {};
    for (const p of areaPlaces()) counts[p.cat] = (counts[p.cat] || 0) + 1;
    $('#chips').innerHTML = Object.entries(CATS).filter(([k]) => counts[k] || state.cats.size < 6).map(([k, label]) => `
      <button class="chip ${state.cats.has(k) ? 'on' : ''}" data-cat="${k}" style="--c:${CAT_COLORS[k]}" aria-pressed="${state.cats.has(k)}">
        <span class="dot">${svg(ICONS[k])}</span>${label}<b>${counts[k] || 0}</b>
      </button>`).join('');
  }

  // Segnaposti: aggiorno solo quelli che cambiano (aggiunti o tolti), senza ricreare tutto
  // a ogni fonte che arriva. Così l'apertura non scatta.
  const markers = new Map();
  const byId = new Map();
  function render() {
    const list = visiblePlaces();
    const want = new Set(list.map(p => p.id));
    const remove = [];
    for (const [id, m] of markers) {
      const p = byId.get(id);
      if (!want.has(id) || !p || m._lat !== p.lat || m._lon !== p.lon) { remove.push(m); markers.delete(id); }
    }
    if (remove.length) cluster.removeLayers(remove);
    const add = [];
    for (const p of list) {
      if (markers.has(p.id)) continue;
      const m = L.marker([p.lat, p.lon], { icon: pinIcon(p, p.id === openId), title: p.name, riseOnHover: true });
      m._lat = p.lat; m._lon = p.lon;
      const id = p.id;
      m.on('click', () => { const cur = byId.get(id); if (cur) openPlace(cur); });
      markers.set(id, m);
      add.push(m);
    }
    if (add.length) cluster.addLayers(add);
    const tot = areaPlaces().length;
    const sic = list.filter(p => p.sicily).length;
    $('#count').textContent = state.loaded || tot
      ? `${list.length === tot ? tot : `${list.length} di ${tot}`} luoghi · ${sic} in Sicilia` : 'Caricamento dei luoghi…';
    buildChips();
    renderList();
  }

  // Più aggiornamenti ravvicinati diventano un solo ridisegno.
  let renderQueued = false;
  function scheduleRender() {
    if (renderQueued) return;
    renderQueued = true;
    requestAnimationFrame(() => { renderQueued = false; render(); });
  }

  // ---------- Elenco ----------
  function renderList() {
    if (!state.places.length) {
      $('#list-body').innerHTML = '<li class="skeleton"></li>'.repeat(6);
      return;
    }
    const b = map.getBounds();
    const c = state.me || { lat: map.getCenter().lat, lon: map.getCenter().lng };
    const all = visiblePlaces();
    const inView = all.filter(p => b.contains([p.lat, p.lon]));
    const items = inView.map(p => ({ p, d: distM(c, p) })).sort((a, b) => a.d - b.d).slice(0, 150);
    $('#list-title').textContent = state.query
      ? `${all.length} risultati${inView.length < all.length ? `, ${inView.length} sulla mappa` : ''}`
      : `${inView.length} luoghi nell'area della mappa`;
    $('#list-sort').textContent = state.me ? 'più vicini a te' : 'dal centro';
    $('#list-body').innerHTML = items.length ? items.map(({ p, d }) => `
      <li data-id="${esc(p.id)}" style="--c:${CAT_COLORS[p.cat]}">
        <span class="ic">${svg(ICONS[p.cat])}</span>
        <span class="tx"><strong>${esc(p.name)}</strong><span>${esc(p.desc || CATS[p.cat])}</span></span>
        <span class="rt">${riskMeter(riskOf(p))}<em>${km(d)}</em></span>
      </li>`).join('')
      : `<li class="empty">Nessun luogo qui. Sposta la mappa o allarga lo zoom${state.query ? ', oppure cambia ricerca' : ''}.</li>`;
  }

  // ---------- Pannello / foglio ----------
  const sheet = $('#sheet');
  function setSheet(s) { if (isMobile()) sheet.dataset.state = s; }
  function sheetHeight() { return isMobile() ? sheet.getBoundingClientRect().height : 0; }

  (function enableDrag() {
    const grab = $('#grab');
    let y0 = 0, h0 = 0, moved = false, dragging = false;
    grab.addEventListener('pointerdown', e => {
      if (!isMobile() || e.target.closest('button')) return;
      dragging = true; moved = false; y0 = e.clientY; h0 = sheet.getBoundingClientRect().height;
      grab.setPointerCapture(e.pointerId);
      sheet.classList.add('dragging');
    });
    grab.addEventListener('pointermove', e => {
      if (!dragging) return;
      const dy = e.clientY - y0;
      if (Math.abs(dy) > 4) moved = true;
      sheet.style.height = Math.max(120, Math.min(innerHeight - 40, h0 - dy)) + 'px';
    });
    const end = () => {
      if (!dragging) return;
      dragging = false;
      sheet.classList.remove('dragging');
      const h = sheet.getBoundingClientRect().height;
      sheet.style.height = '';
      if (!moved) { setSheet(sheet.dataset.state === 'peek' ? 'half' : 'peek'); return; }
      const snaps = { peek: 176, half: innerHeight * 0.52, full: innerHeight - 48 };
      const best = Object.entries(snaps).sort((a, b) => Math.abs(a[1] - h) - Math.abs(b[1] - h))[0][0];
      setSheet(best);
    };
    grab.addEventListener('pointerup', end);
    grab.addEventListener('pointercancel', end);
  })();

  // Centra un punto nella parte di mappa non coperta dal foglio.
  function focusOn(lat, lon, zoom) {
    const z = zoom || map.getZoom();
    const pt = map.project([lat, lon], z).add([0, sheetHeight() / 2]);
    map.setView(map.unproject(pt, z), z, { animate: true });
  }

  // ---------- Scheda luogo ----------
  let openId = null;
  function navLinks(p) {
    const ll = `${p.lat.toFixed(6)},${p.lon.toFixed(6)}`;
    const name = encodeURIComponent(p.name);
    return [
      { l: 'Google Maps', u: `https://www.google.com/maps/search/?api=1&query=${ll}`, i: I.pin, cls: 'primary' },
      { l: 'Portami lì', u: `https://www.google.com/maps/dir/?api=1&destination=${ll}`, i: I.nav, cls: 'primary' },
      { l: 'Apple Mappe', u: `https://maps.apple.com/?ll=${ll}&q=${name}`, i: I.apple },
      { l: 'Waze', u: `https://waze.com/ul?ll=${ll}&navigate=yes`, i: I.waze },
      { l: 'OpenStreetMap', u: `https://www.openstreetmap.org/?mlat=${p.lat}&mlon=${p.lon}#map=18/${p.lat}/${p.lon}`, i: I.map },
      { l: 'Altra app', u: `geo:${ll}?q=${ll}(${name})`, i: I.ext }
    ];
  }

  function osmFacts(t) {
    if (!t) return [];
    const labels = {
      start_date: 'Costruito', construction_date: 'Costruito', end_date: 'Chiuso',
      'abandoned:railway': 'Ferrovia dismessa', operator: 'Gestore', heritage: 'Tutela',
      architect: 'Architetto', 'building:levels': 'Piani', access: 'Accesso'
    };
    return Object.entries(labels).filter(([k]) => t[k]).map(([k, l]) => [l, t[k]]);
  }

  async function openPlace(p, { fromList = false } = {}) {
    const prev = openId;
    openId = p.id;
    if (prev) { const m = markers.get(prev); const pp = byId.get(prev); if (m && pp) m.setIcon(pinIcon(pp, false)); }
    const mk = markers.get(p.id);
    if (mk) mk.setIcon(pinIcon(p, true));

    const ll = `${p.lat.toFixed(6)}, ${p.lon.toFixed(6)}`;
    const dist = state.me ? ` · ${km(distM(state.me, p))} da te` : '';
    const facts = osmFacts(p.tags);
    const d = $('#detail');
    d.style.setProperty('--c', CAT_COLORS[p.cat]);
    d.innerHTML = `
      <button class="back" id="back">${svg(I.back)} Elenco</button>
      <div class="hero loading" id="hero" aria-busy="true"></div>
      <div class="d-head">
        <span class="kicker">${svg(ICONS[p.cat])}${esc(CATS[p.cat])}</span><span class="src">${esc(SOURCE_LABEL[p.source])}${dist}</span>
        <h2>${esc(p.name)}</h2>
        ${p.desc ? `<p class="desc">${esc(p.desc)}</p>` : ''}
      </div>
      ${riskCard(riskOf(p))}
      <div class="coords">
        <code>${ll}</code>
        <button class="btn" id="copy">${svg(I.copy)}Copia</button>
        ${navigator.share ? `<button class="btn" id="share" aria-label="Condividi">${svg(I.share)}</button>` : ''}
      </div>
      <div class="nav">${navLinks(p).map(n => `<a class="btn ${n.cls || ''}" href="${esc(n.u)}" target="_blank" rel="noopener">${svg(n.i)}${n.l}</a>`).join('')}</div>
      <section class="section" id="hist-section">
        <h3>STORIA</h3>
        <div id="history" class="history">${p.history ? `<p>${esc(p.history)}</p>` : ''}<p class="note searching" id="hist-loading">Cerco storia e foto…</p></div>
      </section>
      ${facts.length ? `<section class="section"><h3>DETTAGLI</h3><dl class="facts">${facts.map(([k, v]) => `<dt>${esc(k)}</dt><dd>${esc(v)}</dd>`).join('')}</dl></section>` : ''}
      <section class="section"><h3>FONTI</h3><div class="src-links">${sourceLinks(p)}</div></section>
      <p class="warn">${svg(I.warn)}<span>Verifica lo stato del luogo e chi ne è proprietario prima di andarci. Niente effrazioni, niente da portare via.</span></p>`;
    $('#browse').hidden = true;
    d.hidden = false;
    $('#sheet-scroll').scrollTop = 0;
    if (sheet.dataset.state === 'peek') setSheet('half');

    $('#back').onclick = closePlace;
    $('#copy').onclick = async () => {
      try { await navigator.clipboard.writeText(ll); toast('Coordinate copiate'); } catch { toast(ll); }
    };
    if ($('#share')) $('#share').onclick = () => navigator.share({
      title: p.name, text: `${p.name} — ${ll}`, url: `https://www.google.com/maps/search/?api=1&query=${p.lat},${p.lon}`
    }).catch(() => {});

    const z = Math.max(map.getZoom(), fromList ? 14 : map.getZoom());
    requestAnimationFrame(() => {
      focusOn(p.lat, p.lon, z);
      // Se il segnaposto è ancora dentro un gruppo, apro il gruppo per mostrarlo.
      setTimeout(() => {
        const m = markers.get(p.id);
        if (openId === p.id && m && cluster.getVisibleParent(m) !== m) cluster.zoomToShowLayer(m, () => {});
      }, 450);
    });

    let info = null;
    try { info = await findInfo(p); } catch (e) { console.warn(e); }
    if (openId !== p.id) return;

    // Foto: galleria se ne ho trovate, altrimenti niente riquadro.
    const hero = $('#hero');
    if (info && info.photos.length) renderGallery(hero, info.photos, p.name);
    else hero.remove();

    // Storia: solo se trovata davvero (o scritta a mano); altrimenti la sezione sparisce.
    const loading = $('#hist-loading'); if (loading) loading.remove();
    if (info && info.text) {
      $('#history').insertAdjacentHTML('beforeend',
        info.text.text.split(/\n+/).filter(Boolean).map(s => `<p>${esc(s)}</p>`).join('') +
        `<a class="more" href="${esc(info.text.url)}" target="_blank" rel="noopener">Leggi tutto su Wikipedia ${svg(I.ext)}</a>`);
    } else if (!p.history) {
      $('#hist-section').remove();
    }
  }

  function renderGallery(el, photos, name) {
    el.classList.remove('loading');
    el.removeAttribute('aria-busy');
    el.classList.add('gallery');
    el.innerHTML = `<div class="g-track">${photos.map((f, i) =>
      `<a class="g-item" href="${esc(f.page)}" target="_blank" rel="noopener" aria-label="Foto ${i + 1} di ${photos.length}, apri su Wikimedia Commons">
        <img src="${esc(f.src)}" alt="Foto di ${esc(name)}" loading="${i ? 'lazy' : 'eager'}" onload="this.classList.add('ok')" onerror="this.closest('.g-item').remove()">
      </a>`).join('')}</div>
      ${photos.length > 1 ? `<button class="g-nav prev" aria-label="Foto precedente">${svg(I.back)}</button>
      <button class="g-nav next" aria-label="Foto successiva">${svg(I.back)}</button>
      <span class="g-count">1 / ${photos.length}</span>` : ''}
      <span class="g-credit">Wikimedia Commons</span>`;
    const track = el.querySelector('.g-track');
    const count = el.querySelector('.g-count');
    const go = d => track.scrollBy({ left: d * track.clientWidth, behavior: 'smooth' });
    if (count) {
      el.querySelector('.prev').onclick = () => go(-1);
      el.querySelector('.next').onclick = () => go(1);
      track.addEventListener('scroll', () => {
        const n = track.querySelectorAll('.g-item').length;
        count.textContent = `${Math.min(n, Math.round(track.scrollLeft / track.clientWidth) + 1)} / ${n}`;
      }, { passive: true });
    }
  }

  function riskCard(r) {
    return `<div class="risk-card r${r.level}">
      <div class="risk-top">
        <span class="risk-title">Livello di rischio</span>
        ${riskMeter(r)}
      </div>
      <p class="risk-type">Pericoli tipici · ${esc(r.type)}</p>
      <ul>${r.hazards.map(s => `<li>${esc(s)}</li>`).join('')}</ul>
      <p class="risk-tip">${svg(I.warn)}<span>${esc(r.tip)}</span></p>
      <p class="risk-note">${r.manual ? 'Livello valutato a mano per questo luogo.' : 'Stima automatica in base al tipo di luogo e alle fonti, non a un sopralluogo.'}</p>
    </div>`;
  }

  function closePlace() {
    const prev = openId;
    openId = null;
    if (prev) { const m = markers.get(prev); const pp = byId.get(prev); if (m && pp) m.setIcon(pinIcon(pp, false)); }
    $('#detail').hidden = true;
    $('#browse').hidden = false;
    renderList();
  }

  function sourceLinks(p) {
    const out = [];
    if (p.wikidata) out.push(`<a href="https://www.wikidata.org/wiki/${esc(p.wikidata)}" target="_blank" rel="noopener">Wikidata</a>`);
    if (p.osm) out.push(`<a href="https://www.openstreetmap.org/${esc(p.osm)}" target="_blank" rel="noopener">OpenStreetMap</a>`);
    out.push(`<a href="https://www.google.com/search?q=${encodeURIComponent(p.name + ' abbandonato')}" target="_blank" rel="noopener">Cerca sul web</a>`);
    out.push(`<a href="https://www.google.com/search?tbm=isch&q=${encodeURIComponent(p.name + ' urbex')}" target="_blank" rel="noopener">Foto</a>`);
    return out.join('');
  }

  // Introduzione + sezione "Storia" della voce, tagliate a una lunghezza leggibile.
  function pickHistory(text) {
    const parts = text.split(/\n(?===+ )/);
    let out = parts[0].trim();
    const hist = parts.find(s => /^==\s*(Storia|History|Cenni storici|Storia del borgo)\s*==/i.test(s));
    if (hist) {
      const body = hist.replace(/^==[^=\n]+==\s*/, '').split(/\n(?===\s[^=])/)[0]
        .replace(/^=+\s*(.+?)\s*=+$/gm, '$1:').trim();
      if (body) out += '\n\n' + body;
    }
    if (out.length > 2200) out = out.slice(0, 2200).replace(/\s+\S*$/, '') + '…';
    return out;
  }

  /* ---------- Ricerca di storia e foto ----------
     Regola: si mostra solo ciò che riguarda DAVVERO questo luogo. Un risultato viene accettato
     solo se il nome corrisponde e la posizione è vicina; mai la "voce più vicina".
     Fonti: Wikidata, Wikipedia (it, en), Wikimedia Commons, tag di OpenStreetMap. */
  const GENERIC = new Set(('casa case villa villino chiesa stazione fermata borgo torre castello palazzo masseria rudere ruderi ' +
    'mulino casale baglio vecchia vecchio antica antico santa santo san maria di del della dello dei degli delle la il lo le gli ' +
    'ex e ed in al alla allo ai sul sulla abbandonato abbandonata abbandonati ferroviaria ferroviario caserma scuola ospedale ' +
    'colonia tonnara miniera cava ponte fontana cappella convento monastero grotta deposito magazzino edificio contrada ' +
    'cascina fattoria podere complesso centrale fabbrica the of old').split(' '));
  const words = s => norm(s).replace(/[^a-z0-9\s]/g, ' ').split(/\s+/).filter(Boolean);
  const keyWords = name => words(name).filter(w => w.length >= 3 && !GENERIC.has(w));
  // Il titolo trovato corrisponde al nome del luogo?
  function nameMatches(name, title) {
    const kn = keyWords(name), tw = new Set(words(title));
    if (kn.length) return kn.every(w => tw.has(w));
    return words(name).join(' ') === words(title).join(' ');
  }
  const api = (host, params) => fetch(`https://${host}/w/api.php?format=json&origin=*&${new URLSearchParams(params)}`)
    .then(r => { if (!r.ok) throw new Error(r.status); return r.json(); });
  const isPhoto = t => /\.(jpe?g|png|webp|tiff?)$/i.test(t || '');

  // Cache su telefono: una ricerca fatta resta valida 30 giorni.
  const INFO_KEY = 'urbex-info-v1', INFO_TTL = 30 * 864e5;
  let infoStore = {};
  try { infoStore = JSON.parse(localStorage.getItem(INFO_KEY)) || {}; } catch { infoStore = {}; }
  function saveInfo(id, data) {
    infoStore[id] = { t: Date.now(), d: data };
    const ids = Object.keys(infoStore);
    if (ids.length > 400) ids.sort((a, b) => infoStore[a].t - infoStore[b].t).slice(0, ids.length - 400).forEach(k => delete infoStore[k]);
    try { localStorage.setItem(INFO_KEY, JSON.stringify(infoStore)); } catch { /* spazio pieno */ }
  }

  // Dati di uno o più elementi Wikidata: voci Wikipedia, foto, categoria Commons, coordinate.
  async function wikidataEntities(ids) {
    const j = await api('www.wikidata.org', { action: 'wbgetentities', ids: ids.join('|'), props: 'claims|sitelinks', sitefilter: 'itwiki|enwiki|commonswiki' });
    return Object.values(j.entities || {}).map(e => {
      const c = e.claims || {};
      const val = k => c[k] && c[k][0] && c[k][0].mainsnak.datavalue && c[k][0].mainsnak.datavalue.value;
      const coord = val('P625');
      const s = e.sitelinks || {};
      return {
        id: e.id,
        lat: coord && coord.latitude, lon: coord && coord.longitude,
        images: (c.P18 || []).map(x => x.mainsnak.datavalue && x.mainsnak.datavalue.value).filter(Boolean),
        commonsCat: val('P373') || (s.commonswiki && /^Category:/.test(s.commonswiki.title) ? s.commonswiki.title.slice(9) : null),
        wiki: s.itwiki ? { lang: 'it', title: s.itwiki.title } : s.enwiki ? { lang: 'en', title: s.enwiki.title } : null
      };
    });
  }

  // Cerca su Wikipedia una voce col nome giusto e coordinate entro 3 km.
  async function searchWikipedia(lang, p) {
    const j = await api(`${lang}.wikipedia.org`, {
      action: 'query', generator: 'search', gsrsearch: p.name, gsrlimit: 8, gsrnamespace: 0,
      prop: 'coordinates|pageprops', ppprop: 'wikibase_item', redirects: 1
    });
    const pages = Object.values((j.query && j.query.pages) || {}).sort((a, b) => a.index - b.index);
    for (const pg of pages) {
      const c = pg.coordinates && pg.coordinates[0];
      if (c && distM(p, { lat: c.lat, lon: c.lon }) < 3000 && nameMatches(p.name, pg.title)) {
        return { lang, title: pg.title, wikidata: pg.pageprops && pg.pageprops.wikibase_item };
      }
    }
    return null;
  }

  // Cerca su Wikidata un elemento col nome giusto e coordinate entro 1 km.
  async function searchWikidata(p) {
    const j = await api('www.wikidata.org', { action: 'wbsearchentities', search: p.name, language: 'it', uselang: 'it', limit: 7, type: 'item' });
    const ids = (j.search || []).filter(s => nameMatches(p.name, s.label || '')).map(s => s.id);
    if (!ids.length) return null;
    const ents = await wikidataEntities(ids);
    return ents.find(e => e.lat != null && distM(p, e) < 1000) || null;
  }

  async function wikiText(w) {
    const j = await api(`${w.lang}.wikipedia.org`, {
      action: 'query', redirects: 1, prop: 'extracts|pageimages', explaintext: 1, exsectionformat: 'wiki',
      piprop: 'name', titles: w.title
    });
    const pg = Object.values(j.query.pages)[0];
    if (!pg || pg.missing != null || !pg.extract) return null;
    return {
      text: pickHistory(pg.extract),
      url: `https://${w.lang}.wikipedia.org/wiki/${encodeURIComponent(pg.title.replace(/ /g, '_'))}`,
      lang: w.lang, image: pg.pageimage || null
    };
  }

  // Foto da Wikimedia Commons, con miniatura e pagina dell'autore/licenza.
  async function commonsFiles(params) {
    const j = await api('commons.wikimedia.org', { action: 'query', prop: 'imageinfo|coordinates', iiprop: 'url', iiurlwidth: 1000, ...params });
    return Object.values((j.query && j.query.pages) || {}).sort((a, b) => (a.index || 0) - (b.index || 0))
      .filter(pg => isPhoto(pg.title) && pg.imageinfo)
      .map(pg => ({ file: pg.title.replace(/^File:/, ''), src: pg.imageinfo[0].thumburl, page: pg.imageinfo[0].descriptionurl, coord: pg.coordinates && pg.coordinates[0] }));
  }
  const fileInfo = names => names.length ? commonsFiles({ titles: names.map(n => 'File:' + n).join('|') }) : [];

  async function findInfo(p) {
    const cached = infoStore[p.id];
    if (cached && Date.now() - cached.t < INFO_TTL) return cached.d;
    const safe = pr => pr.catch(e => { console.warn('ricerca', e.message); return null; });
    const t = p.tags || {};

    // 1) Identità del luogo: elemento Wikidata e voce Wikipedia
    let ent = null, wiki = p.wiki || null;
    const qid = p.wikidata || (t.wikidata && /^Q\d+$/.test(t.wikidata) ? t.wikidata : null);
    if (qid) ent = (await safe(wikidataEntities([qid])) || [])[0] || null;
    if (!wiki && ent && ent.wiki) wiki = ent.wiki;
    if (!wiki) wiki = await safe(searchWikipedia('it', p)) || await safe(searchWikipedia('en', p));
    if (!ent && wiki && wiki.wikidata) ent = (await safe(wikidataEntities([wiki.wikidata])) || [])[0] || null;
    if (!ent && !wiki) {
      ent = await safe(searchWikidata(p));
      if (ent && ent.wiki) wiki = ent.wiki;
    }

    // 2) Testo
    const text = wiki ? await safe(wikiText(wiki)) : null;

    // 3) Foto: tutte le fonti in parallelo, poi tolgo i doppioni
    const named = [];
    if (p.image) named.push(decodeURIComponent(p.image.split('/').pop()).replace(/_/g, ' '));
    if (ent) named.push(...ent.images);
    if (text && text.image) named.push(text.image.replace(/_/g, ' '));
    const osmImg = t.image || '';
    const osmCommons = t.wikimedia_commons || '';
    if (/^File:/i.test(osmCommons)) named.push(osmCommons.slice(5));
    const m = /commons\.wikimedia\.org\/wiki\/File:([^?#]+)/.exec(osmImg);
    if (m) named.push(decodeURIComponent(m[1]).replace(/_/g, ' '));
    const cat = (ent && ent.commonsCat) || (/^Category:/i.test(osmCommons) ? osmCommons.slice(9) : null);
    const kw = keyWords(p.name);

    const [fromNames, fromCat, fromGeo, fromSearch] = await Promise.all([
      safe(fileInfo([...new Set(named.filter(isPhoto))].slice(0, 10))),
      cat ? safe(commonsFiles({ generator: 'categorymembers', gcmtitle: 'Category:' + cat, gcmtype: 'file', gcmlimit: 12 })) : null,
      // Foto scattate entro 400 m il cui nome contiene il nome del luogo
      kw.length ? safe(commonsFiles({ generator: 'geosearch', ggscoord: `${p.lat}|${p.lon}`, ggsradius: 400, ggsnamespace: 6, ggslimit: 50 })
        .then(list => list.filter(f => nameMatches(p.name, f.file.replace(/\.[a-z]+$/i, ''))))) : null,
      // Ricerca per nome su Commons, accettata solo se la foto ha coordinate entro 3 km
      safe(commonsFiles({ generator: 'search', gsrsearch: `"${p.name}"`, gsrnamespace: 6, gsrlimit: 15 })
        .then(list => list.filter(f => f.coord && distM(p, { lat: f.coord.lat, lon: f.coord.lon }) < 3000)))
    ]);
    const photos = [];
    const seen = new Set();
    for (const f of [...(fromNames || []), ...(fromCat || []), ...(fromGeo || []), ...(fromSearch || [])]) {
      if (!f.src || seen.has(f.file)) continue;
      seen.add(f.file);
      photos.push({ src: f.src, page: f.page });
      if (photos.length >= 8) break;
    }
    if (!photos.length && /^https:\/\/.+\.(jpe?g|png|webp)$/i.test(osmImg)) photos.push({ src: osmImg, page: osmImg });

    const res = { text: text && text.text ? text : null, photos };
    saveInfo(p.id, res);
    return res;
  }

  // ---------- Finestra fonti ----------
  function renderInfo() {
    const src = [
      ['curated', 'Selezione curata', 'Borghi rurali siciliani e siti noti, con una breve storia scritta a mano.'],
      ['wikidata', 'Wikidata', 'Luoghi in Italia segnati come abbandonati, dismessi o chiusi; città fantasma e villaggi abbandonati.'],
      ['osm', 'OpenStreetMap', 'Edifici abbandonati, ruderi e stazioni dismesse in Sicilia, segnati dai mappatori.']
    ];
    $('#sources').innerHTML = src.map(([k, n, d]) => {
      const s = state.sources[k];
      const st = !s ? '<b class="wait">in attesa…</b>'
        : !s.ok ? '<b class="ko">non raggiungibile, riprovo tra poco</b>'
        : s.backup ? `<b class="wait">${s.n} luoghi (copia di riserva)</b>` : `<b class="ok">${s.n} luoghi</b>`;
      return `<li><div class="row">${n}${st}</div><span>${d}</span></li>`;
    }).join('') + '<li><div class="row">Wikipedia e Wikimedia Commons</div><span>Storia e foto, cercate quando apri un luogo. Si mostrano solo se riguardano proprio quel luogo (stesso nome e posizione vicina).</span></li>';
    $('#last-update').textContent = state.updated ? 'Ultimo aggiornamento: ' + new Date(state.updated).toLocaleString('it-IT') : '';
  }
  $('#btn-info').onclick = () => { renderInfo(); $('#info').showModal(); };
  $('#info-close').onclick = () => $('#info').close();
  $('#info').addEventListener('click', e => { if (e.target === $('#info')) $('#info').close(); });

  // ---------- Avvisi ----------
  let toastTimer;
  function toast(msg, ms = 2600) {
    const t = $('#toast');
    t.textContent = msg;
    t.classList.toggle('busy', !ms);
    t.classList.add('show');
    clearTimeout(toastTimer);
    if (ms) toastTimer = setTimeout(() => t.classList.remove('show'), ms);
  }

  // ---------- Eventi ----------
  $('#chips').addEventListener('click', e => {
    const b = e.target.closest('.chip'); if (!b) return;
    const k = b.dataset.cat, all = Object.keys(CATS);
    // Primo tocco: solo questa categoria. Tocchi successivi: aggiungi/togli. Ultima tolta: tutte.
    if (state.cats.size === all.length) state.cats = new Set([k]);
    else if (state.cats.has(k)) state.cats.delete(k);
    else state.cats.add(k);
    if (!state.cats.size) state.cats = new Set(all);
    render();
  });


  let searchTimer;
  $('#search').addEventListener('input', e => {
    clearTimeout(searchTimer);
    searchTimer = setTimeout(() => {
      state.query = e.target.value.trim();
      render();
      const list = visiblePlaces();
      if (state.query && list.length && list.length <= 40) {
        map.fitBounds(L.latLngBounds(list.map(p => [p.lat, p.lon])).pad(0.3), {
          maxZoom: 13, paddingBottomRight: [0, sheetHeight()]
        });
      }
    }, 220);
  });
  $('#search').addEventListener('focus', () => setSheet('full'));
  $('#search').addEventListener('keydown', e => { if (e.key === 'Enter') { e.target.blur(); setSheet('half'); } });

  $('#list-body').addEventListener('click', e => {
    const li = e.target.closest('li[data-id]'); if (!li) return;
    const p = byId.get(li.dataset.id);
    if (p) openPlace(p, { fromList: true });
  });

  let listTimer;
  map.on('moveend', () => { clearTimeout(listTimer); listTimer = setTimeout(() => { if (!openId) renderList(); }, 120); });
  map.on('click', () => { if (isMobile()) setSheet('peek'); });
  map.on('dragstart', () => { if (isMobile() && sheet.dataset.state === 'full') setSheet('half'); });

  let meMarker;
  $('#btn-near').onclick = () => {
    if (!navigator.geolocation) return toast('Posizione non disponibile su questo dispositivo');
    toast('Cerco la tua posizione…', 0);
    navigator.geolocation.getCurrentPosition(pos => {
      state.me = { lat: pos.coords.latitude, lon: pos.coords.longitude };
      if (meMarker) meMarker.remove();
      meMarker = L.marker([state.me.lat, state.me.lon], {
        icon: L.divIcon({ className: '', html: '<div class="me-dot"></div>', iconSize: [18, 18], iconAnchor: [9, 9] }),
        interactive: false, zIndexOffset: 1000
      }).addTo(map);
      $('#btn-near').classList.add('on');
      if (openId) closePlace();
      setSheet('half');
      focusOn(state.me.lat, state.me.lon, 11);
      toast('Ecco i luoghi più vicini a te');
    }, () => toast('Non riesco a leggere la posizione'), { enableHighAccuracy: true, timeout: 10000 });
  };

  $('#btn-refresh').onclick = () => start(true);
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape' && openId && !$('#info').open) closePlace();
  });
  addEventListener('resize', () => map.invalidateSize());

  // ---------- Avvio e aggiornamento automatico ----------
  let running = false;
  async function start(force) {
    if (running) return;
    running = true;
    try {
      const data = await window.UrbexData.load({
        force,
        onStatus: msg => toast(msg, 0),
        onUpdate: data => {
          state.places = data.places; state.sources = data.sources || {}; state.updated = data.updated;
          state.loaded = !data.partial;
          byId.clear();
          for (const p of state.places) byId.set(p.id, p);
          // Appena ci sono luoghi da mostrare tolgo l'avviso: il resto arriva in silenzio.
          if (state.places.length && $('#toast').classList.contains('busy') && !force) $('#toast').classList.remove('show', 'busy');
          if (openId && !byId.has(openId)) closePlace();
          scheduleRender();
          if ($('#info').open) renderInfo();
        }
      });
      state.loaded = true;
      if (data && data.updated) state.updated = data.updated;
      scheduleRender();
      if ($('#info').open) renderInfo();
      const failed = Object.entries(state.sources).filter(([, s]) => !s.ok).map(([k]) => SOURCE_LABEL[k]);
      if (force) {
        toast(failed.length ? `Aggiornato (non raggiungibile: ${failed.join(', ')})` : `Aggiornato: ${state.places.length} luoghi`);
      }
    } catch (e) {
      console.error(e);
      toast('Non riesco a scaricare i dati. Controlla la connessione e riprova.', 6000);
    } finally { running = false; }
  }
  render();
  start(false);
  // Installabile come app (iPhone: Condividi → Aggiungi alla schermata Home).
  if ('serviceWorker' in navigator && location.protocol === 'https:') {
    navigator.serviceWorker.register('sw.js').catch(e => console.warn('SW', e));
  }
  // Con l'app aperta ricontrolla ogni ora (scarica davvero solo se i dati hanno più di 24 ore).
  setInterval(() => start(false), 60 * 60 * 1000);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) start(false); });
})();
