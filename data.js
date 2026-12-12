/* Raccolta dati: scarica i luoghi abbandonati da fonti aperte, li unisce,
   toglie i doppioni e li salva in cache per 24 ore. */
(function () {
  'use strict';

  const CACHE_KEY = 'urbex-places-v4';
  const CACHE_TTL = 24 * 60 * 60 * 1000;

  // Contorno approssimato della Sicilia (lat, lon) + isole minori.
  const SICILY_POLY = [
    [38.35, 12.30], [38.30, 12.85], [38.22, 13.35], [38.10, 14.00], [38.22, 14.75],
    [38.35, 15.25], [38.32, 15.645], [38.18, 15.585], [38.00, 15.48], [37.80, 15.33],
    [37.50, 15.15], [37.05, 15.38], [36.60, 15.20], [36.60, 14.40], [37.00, 14.10],
    [37.20, 13.50], [37.45, 13.00], [37.60, 12.50], [37.80, 12.33], [38.05, 12.40]
  ];
  const SICILY_ISLANDS = [ // [sud, ovest, nord, est]
    [38.30, 14.30, 38.85, 15.30], // Eolie
    [37.85, 11.90, 38.10, 12.45], // Egadi
    [36.70, 11.90, 36.85, 12.10], // Pantelleria
    [35.40, 12.30, 35.90, 12.90], // Pelagie
    [38.66, 13.12, 38.74, 13.24]  // Ustica
  ];

  function inSicily(lat, lon) {
    for (const [s, w, n, e] of SICILY_ISLANDS) if (lat >= s && lat <= n && lon >= w && lon <= e) return true;
    let inside = false;
    for (let i = 0, j = SICILY_POLY.length - 1; i < SICILY_POLY.length; j = i++) {
      const [yi, xi] = SICILY_POLY[i], [yj, xj] = SICILY_POLY[j];
      if ((yi > lat) !== (yj > lat) && lon < ((xj - xi) * (lat - yi)) / (yj - yi) + xi) inside = !inside;
    }
    return inside;
  }

  // Luoghi scelti a mano, con una breve storia. Le coordinate arrivano da Wikidata.
  const BORGO_ELCS = 'Uno dei borghi rurali costruiti tra il 1939 e il 1943 dall\'Ente di Colonizzazione del Latifondo Siciliano, ' +
    'pensati come centri di servizio (chiesa, scuola, caserma, ufficio postale) per i contadini dei latifondi. ' +
    'Con la guerra e la riforma agraria la colonizzazione non decollò e molti borghi si svuotarono: oggi restano edifici ' +
    'razionalisti in mezzo alla campagna, spesso in degrado.';
  const CURATED = [
    { qid: 'Q3642543', cat: 'borgo', history: BORGO_ELCS, risk: [1, 'Edifici in degrado ma bassi e all\'aperto: attenzione a solai e tetti'] },
    { qid: 'Q3642482', cat: 'borgo', history: BORGO_ELCS, risk: [1, 'Edifici in degrado ma bassi e all\'aperto: attenzione a solai e tetti'] },
    { qid: 'Q2694971', cat: 'borgo', history: BORGO_ELCS, risk: [1, 'Edifici in degrado ma bassi e all\'aperto: attenzione a solai e tetti'] },
    { qid: 'Q3642509', cat: 'borgo', history: BORGO_ELCS, risk: [1, 'Edifici in degrado ma bassi e all\'aperto: attenzione a solai e tetti'] },
    { qid: 'Q112166507', cat: 'borgo', history: BORGO_ELCS, risk: [1, 'Edifici in degrado ma bassi e all\'aperto: attenzione a solai e tetti'] },
    { qid: 'Q18461795', cat: 'borgo', history: BORGO_ELCS, risk: [1, 'Edifici in degrado ma bassi e all\'aperto: attenzione a solai e tetti'] },
    { qid: 'Q24936770', cat: 'borgo', history: BORGO_ELCS, risk: [1, 'Edifici in degrado ma bassi e all\'aperto: attenzione a solai e tetti'] },
    { qid: 'Q3697109', cat: 'borgo', risk: [1, 'Opera d\'arte percorribile all\'aperto; terreno irregolare'], history: 'Opera di land art di Alberto Burri costruita sulle macerie di Gibellina vecchia, distrutta dal terremoto del Belice del 1968: le rovine sono state cementate seguendo il tracciato delle vecchie strade. I lavori iniziarono nel 1984 e l\'opera fu completata nel 2015.' },
    { qid: 'Q3748403', cat: 'industria', risk: [2, 'Rudere bruciato e recintato: rischio crolli di muri e archi'], history: 'Grande fornace per laterizi sulla spiaggia di Sampieri (Scicli), costruita all\'inizio del Novecento e distrutta da un incendio nel 1924. Il rudere è uno dei simboli dell\'archeologia industriale siciliana.' },
    { qid: 'Q16607290', cat: 'industria', risk: [3, 'Miniera: pozzi, gallerie e gas. Non entrare nel sottosuolo'], history: 'Miniera di zolfo dell\'entroterra ennese, oggi dismessa. Faceva parte del grande bacino zolfifero siciliano, che tra Ottocento e Novecento fu tra i primi produttori al mondo.' },
    { qid: 'Q52285', cat: 'borgo', risk: [2, 'Centro storico franato: visitabile solo con percorsi guidati'], history: 'Il centro storico di Craco (Basilicata) fu evacuato dopo la frana del 1963 ed è oggi una delle città fantasma più famose d\'Italia, set di molti film.' },
    { qid: 'Q3687478', cat: 'borgo', risk: [2, 'Edifici vandalizzati e pericolanti'], history: 'Negli anni \'60 l\'imprenditore Mario Bagno demolì il borgo di Consonno (Lecco) per farne una "città dei balocchi". Una frana nel 1976 interruppe la strada d\'accesso e il progetto fu abbandonato.' },
    { qid: 'Q2407749', cat: 'borgo', risk: [1, 'Borgo in parte recuperato; case non restaurate pericolanti'], history: 'Borgo calabrese arroccato sotto una rupe a forma di mano, spopolato nel corso del Novecento dopo terremoti ed emigrazione.' },
    { qid: 'Q54643', cat: 'borgo', risk: [2, 'Paese abbandonato dopo alluvioni: case pericolanti e frane'], history: 'Il vecchio paese di Roghudi (Calabria) fu abbandonato dopo le alluvioni dei primi anni \'70; gli abitanti furono trasferiti sulla costa.' }
  ];

  const CATS = {
    borgo: 'Borghi e paesi',
    stazione: 'Stazioni e ferrovie',
    industria: 'Industrie e miniere',
    edificio: 'Edifici',
    rudere: 'Ruderi',
    altro: 'Altro'
  };

  /* ---------- Livello di rischio ----------
     Stima indicativa (1 moderato, 2 elevato, 3 critico) calcolata dal tipo di luogo e
     dalle informazioni delle fonti. Non sostituisce un sopralluogo. */
  const RISK_LABELS = { 1: 'Moderato', 2: 'Elevato', 3: 'Critico' };
  const CURATED_RISK = Object.fromEntries(CURATED.filter(c => c.risk).map(c => [c.qid, c.risk]));

  // Profili di pericolo per tipo di luogo: il primo che corrisponde vince.
  // test(nome, testo completo, tag OSM, luogo) → vero se il profilo si applica.
  const PROFILES = [
    { id: 'miniera', label: 'Miniere e pozzi', level: 3,
      test: (n, x, t, p) => /^(ex\s+)?(miniera|zolfara|solfara|pozzo)\b/.test(n) || /mineshaft|adit/.test(t['abandoned:man_made'] || t.man_made || '') ||
        (p.cat === 'industria' && /miniera|zolf|solfar|\bmine\b/.test(x)),
      hazards: ['Pozzi verticali senza protezione, a volte nascosti dalla vegetazione', 'Gallerie con poco ossigeno o gas tossici', 'Armature marce e cumuli di scorie che franano'],
      tip: 'Resta all\'esterno: non entrare mai in gallerie o pozzi, nemmeno per pochi metri.' },
    { id: 'cava', label: 'Cave', level: 2,
      test: (n, x, t, p) => /^(ex\s+)?cava\b/.test(n) || (p.cat === 'industria' && /\bcava\b|quarry/.test(x)) || t['abandoned:landuse'] === 'quarry',
      hazards: ['Pareti verticali e bordi che franano', 'Massi instabili che possono staccarsi', 'Laghetti sul fondo, spesso profondi e freddi'],
      tip: 'Stai lontano sia dal bordo sia dalla base delle pareti.' },
    { id: 'militare', label: 'Siti militari', level: 2,
      test: (n, x, t) => /bunker|polveriera|caserma|batteria|fortino|garitta|postazione|militar|seconda guerra|ii g\.?m|antiaere|casamatta/.test(x) || t.military || t['abandoned:military'],
      hazards: ['Possibili residuati bellici (munizioni, ordigni): non toccare oggetti metallici', 'Ambienti sotterranei bui, a volte allagati', 'Feritoie, botole e scale senza parapetti'],
      tip: 'Se vedi qualcosa che sembra un ordigno, allontanati e chiama il 112.' },
    { id: 'ospedale', label: 'Ospedali e sanatori', level: 2,
      test: (n, x) => /ospedale|sanatorio|manicomio|ospizio|clinica|preventorio|lazzaretto|ospedaliero/.test(x),
      hazards: ['Edificio su più piani: solai e scale possono cedere', 'Vani ascensore aperti e cavedi senza protezione', 'Vetri rotti, materiale sanitario e possibile amianto'],
      tip: 'Mascherina FFP3 e guanti; non salire ai piani alti se i solai sono crepati o bagnati.' },
    { id: 'ferrovia', label: 'Ferrovie e stazioni', level: 1,
      test: (n, x, t, p) => p.cat === 'stazione' || /casello|deposito locomotive|rimessa locomotive/.test(x),
      hazards: ['La linea accanto potrebbe essere ancora in uso: i treni arrivano veloci e silenziosi', 'Pensiline e coperture fragili', 'Fosse d\'ispezione e sottopassi bui'],
      tip: 'Non camminare sui binari e non attraversarli: verifica prima se la linea è attiva.' },
    { id: 'teatro', label: 'Teatri e cinema', level: 2,
      test: (n, x) => /teatro|cinema|politeama|anfiteatro coperto/.test(x),
      hazards: ['Palco con botole e fosse dell\'orchestra', 'Controsoffitti e balconate che possono crollare', 'Sale buie senza finestre'],
      tip: 'Serve una torcia potente; cammina solo dove il pavimento è sano.' },
    { id: 'ricettivo', label: 'Hotel, colonie e scuole', level: 2,
      test: (n, x) => /albergo|hotel|colonia|scuola|collegio|convitto|villaggio turistico|ostello|istituto/.test(x),
      hazards: ['Piscine vuote e vani ascensore aperti', 'Pavimenti marci per le infiltrazioni d\'acqua', 'Vetri rotti e rifiuti'],
      tip: 'Prova ogni pavimento prima di camminarci e tieniti lontano dai vani scala danneggiati.' },
    { id: 'chiesa', label: 'Chiese e conventi', level: 2,
      test: (n, x) => /chiesa|convento|monastero|cappella|abbazia|santuario|eremo|basilica|oratorio/.test(n),
      hazards: ['Volte e cupole lesionate', 'Campanili e coperture instabili', 'Cripte e pavimenti sopra vuoti'],
      tip: 'Non sostare sotto archi e volte crepati; rispetta il luogo.' },
    { id: 'castello', label: 'Castelli, torri e fortificazioni', level: 2,
      test: (n, x, t) => /castello|torre|rocca|fortezza|bastione|\bmura\b|fortilizio/.test(n) || t.castle_type,
      hazards: ['Spesso su alture o dirupi: rischio di cadute', 'Murature che si sgretolano', 'Scale e camminamenti senza parapetti'],
      tip: 'Stai lontano dai bordi e non arrampicarti sulle mura.' },
    { id: 'costa', label: 'Tonnare, fari e strutture sul mare', level: 2,
      test: (n, x) => /tonnara|faro\b|semaforo|salina|scalo|approdo|lanterna/.test(x),
      hazards: ['Ferro e cemento corrosi dalla salsedine', 'Scogli e mare a ridosso delle strutture', 'Coperture metalliche arrugginite'],
      tip: 'Controlla mare e vento prima di andare; non salire su strutture metalliche.' },
    { id: 'acqua', label: 'Mulini, dighe e acquedotti', level: 2,
      test: (n, x) => /mulino|diga|acquedotto|cisterna|frantoio|centrale idro|lavatoio|gebbia|noria/.test(x),
      hazards: ['Canali, vasche e pozzi d\'acqua più profondi di quanto sembrano', 'Pavimenti e solai in legno marcio', 'Superfici scivolose e muschio'],
      tip: 'Non avvicinarti all\'acqua ferma e non camminare sui bordi delle vasche.' },
    { id: 'industria', label: 'Fabbriche e impianti', level: 2,
      test: (n, x, t, p) => p.cat === 'industria' || /fabbrica|stabiliment|cementific|centrale|opificio|zuccherific|distilleria|oleificio|pastificio|gasometro|fornace|ciminiera|filanda|cantina sociale/.test(x),
      hazards: ['Macchinari, vasche e serbatoi, a volte con residui chimici', 'Coperture in eternit (amianto) che si sbriciolano', 'Ciminiere e capannoni instabili'],
      tip: 'Evita i capannoni con il tetto in eternit rotto e non toccare fusti o serbatoi.' },
    { id: 'ponte', label: 'Ponti e viadotti', level: 2,
      test: n => /\bponte\b|viadotto/.test(n),
      hazards: ['Parapetti mancanti o rotti: rischio di cadute dall\'alto', 'Impalcato degradato'],
      tip: 'Non camminare sull\'impalcato se ha buchi o ferri scoperti.' },
    { id: 'cimitero', label: 'Cimiteri e cripte', level: 1,
      test: n => /cimitero|cripta|ossario|mausoleo|necropoli/.test(n),
      hazards: ['Lastre di tombe e cripte instabili', 'Vegetazione che nasconde buche'],
      tip: 'Massimo rispetto: non toccare tombe e resti.' },
    { id: 'rurale', label: 'Masserie, ville e case di campagna', level: 2,
      test: (n, x) => /masseria|baglio|casale|fattoria|cascina|casa colonica|villa|palazzo|palazzina|\bcasa\b|\bcase\b|casolare|podere/.test(n),
      hazards: ['Tetti e solai in legno spesso crollati', 'Vegetazione fitta che nasconde buche e cisterne', 'Cani da guardia o animali nei terreni vicini'],
      tip: 'Molte masserie sono ancora proprietà agricole: chiedi al proprietario prima di entrare.' },
    { id: 'borgo', label: 'Borghi e paesi abbandonati', level: 1,
      test: (n, x, t, p) => p.cat === 'borgo',
      hazards: ['Case singole pericolanti, soprattutto ai piani alti', 'Strade dissestate e muri a secco che cedono', 'Edifici che sembrano solidi ma sono lesionati'],
      tip: 'Percorri le strade ma non entrare nelle case con crepe o tetti crollati.' },
    { id: 'rudere', label: 'Ruderi', level: 2,
      test: (n, x, t, p) => p.cat === 'rudere',
      hazards: ['Murature instabili e caduta di pietre', 'Terreno irregolare e vegetazione', 'Ambienti senza tetto esposti a crolli'],
      tip: 'Non toccare né scavalcare i muri e tieniti a distanza dalle pareti pericolanti.' },
    { id: 'edificio', label: 'Edifici abbandonati', level: 2,
      test: () => true,
      hazards: ['Solai, scale e coperture che possono cedere', 'Vetri rotti, chiodi e rifiuti', 'Ambienti bui'],
      tip: 'Mai da soli: casco, torcia e scarpe robuste.' }
  ];

  function riskOf(p) {
    const t = p.tags || {};
    const n = (p.name || '').toLowerCase();
    // Il tipo si decide da nome, descrizione e categoria; la storia serve solo per terremoti e frane
    // (es. la storia dei borghi rurali cita la "caserma", ma non sono siti militari).
    const x = [p.name, p.desc, (p.types || []).join(' ')].join(' ').toLowerCase();
    const prof = PROFILES.find(pr => pr.test(n, x, t, p));
    let level = prof.level;
    const extra = [];

    // Situazioni specifiche che cambiano il livello
    if (/terremoto|sism|frana|alluvion|crollat|diruta|distrutt/.test(x + ' ' + (p.history || '').toLowerCase())) {
      level = Math.max(level, 2); extra.push('Abbandonato dopo terremoto, frana o alluvione: terreno e case instabili');
    }
    if (/fornace|ciminiera/.test(x) && prof.id === 'industria') extra.push('Ciminiere alte e lesionate: non sostare alla base');
    const levels = parseInt(t['building:levels'], 10);
    if (levels >= 4) { level = Math.max(level, 2); extra.push(`Edificio di ${levels} piani: cadute dall\'alto e crolli a catena`); }
    const cond = t['building:condition'] || t.condition || '';
    if (/ruin|dilapidat|bad|poor|collaps/.test(cond)) { level = Math.min(3, level + 1); extra.push('Segnato dalle fonti come in pessime condizioni'); }
    if (t.hazard || /pericol|amianto|asbest/.test((t.description || '') + ' ' + (t.note || ''))) {
      level = 3; extra.push('Pericolo segnalato dalle fonti' + (t.hazard ? ` (${t.hazard})` : ''));
    }
    if (/^(private|no)$/.test(t.access || '')) {
      level = Math.max(level, 2); extra.push('Accesso vietato o proprietà privata: serve un permesso');
    }

    const manual = p.wikidata && CURATED_RISK[p.wikidata];
    if (manual) {
      level = manual[0];
      extra.unshift(manual[1]);
    }
    return { level, label: RISK_LABELS[level], type: prof.label, hazards: [...extra, ...prof.hazards], tip: prof.tip, manual: !!manual };
  }

  function guessCat(text) {
    const t = (text || '').toLowerCase();
    if (/stazione|fermata|ferrovi|railway|casello/.test(t)) return 'stazione';
    if (/borgo|paese|villaggio|città fantasma|ghost|frazione|vecchia|diruta|abitato/.test(t)) return 'borgo';
    if (/miniera|zolf|fornace|fabbrica|stabiliment|industr|cementific|mulino|tonnara|cava|centrale|works|mine/.test(t)) return 'industria';
    if (/teatro|cinema|ospedale|sanatorio|manicomio|colonia|albergo|hotel|scuola|villa|palazzo|caserma|carcere|chiesa|convento|museo|cimitero/.test(t)) return 'edificio';
    if (/rudere|ruins|rovin|castello|torre/.test(t)) return 'rudere';
    return 'altro';
  }

  async function fetchJSON(url, opts = {}, timeoutMs = 45000) {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), timeoutMs);
    try {
      const res = await fetch(url, { ...opts, signal: ctrl.signal });
      if (!res.ok) throw new Error(res.status + ' ' + res.statusText);
      return await res.json();
    } finally { clearTimeout(timer); }
  }

  function parsePoint(wkt) {
    const m = /Point\(([-\d.eE]+) ([-\d.eE]+)\)/.exec(wkt || '');
    return m ? { lon: +m[1], lat: +m[2] } : null;
  }

  const wait = ms => new Promise(r => setTimeout(r, ms));

  // Wikidata rifiuta le richieste troppo ravvicinate (errore 429): in quel caso aspetto e riprovo.
  async function sparql(query) {
    const url = 'https://query.wikidata.org/sparql?format=json&query=' + encodeURIComponent(query);
    const delays = [15000, 65000]; // Wikidata a volte accetta solo 1 richiesta al minuto
    for (let attempt = 0; ; attempt++) {
      try {
        const json = await fetchJSON(url, { headers: { Accept: 'application/sparql-results+json' } }, 60000);
        return json.results.bindings;
      } catch (e) {
        const status = parseInt(e.message, 10);
        const retriable = !status || status === 429 || status >= 500;
        if (!retriable || attempt >= delays.length) throw e;
        console.warn(`Wikidata non ha risposto (${e.message}), riprovo tra ${delays[attempt] / 1000}s`);
        await wait(delays[attempt]);
      }
    }
  }

  // Copia di riserva (data/osm-sicilia.json): luoghi OSM della Sicilia e, sotto "wikidata",
  // i luoghi di tutta Italia. La aggiorna ogni settimana GitHub con update_osm.py.
  let snapshotPromise = null;
  const snapshot = () => snapshotPromise || (snapshotPromise =
    fetchJSON('data/osm-sicilia.json', { cache: 'no-cache' }, 20000).catch(e => { snapshotPromise = null; throw e; }));

  // Le righe della copia sono salvate come testo semplice: le riporto nel formato di Wikidata.
  const fromSnapshotRows = rows => rows.map(r => Object.fromEntries(Object.entries(r).map(([k, v]) => [k, { value: v }])));

  // Imposta categoria, storia e fonte dei luoghi della selezione curata.
  function applyCurated(places) {
    for (const p of places) {
      const c = CURATED.find(x => x.qid === p.wikidata);
      if (c) { p.source = 'curated'; p.cat = c.cat; p.history = c.history; }
    }
    // I curati prima, così vincono sui doppioni.
    return places.sort((a, b) => (b.source === 'curated') - (a.source === 'curated'));
  }

  // --- Fonte 1 e 2: Wikidata (tutta Italia) + selezione curata, in UNA sola richiesta ---
  async function fromWikidata(onPartial) {
    let snapPlaces = null;
    try {
      const snap = await snapshot();
      if (snap.wikidata && snap.wikidata.length) {
        snapPlaces = applyCurated(groupWikidata(fromSnapshotRows(snap.wikidata), 'wikidata'));
        onPartial && onPartial(snapPlaces);
      }
    } catch (e) { console.warn('Copia di riserva Wikidata assente', e.message); }

    const curatedIds = CURATED.map(c => 'wd:' + c.qid).join(' ');
    const q = `
      SELECT ?i ?iLabel ?iDescription ?c ?img ?itw ?enw ?instLabel WHERE {
        { ?i wdt:P5817 ?s. VALUES ?s { wd:Q63065035 wd:Q56651571 wd:Q104664889 } ?i wdt:P17 wd:Q38. }
        UNION { VALUES ?t { wd:Q74047 wd:Q350895 wd:Q106765618 } ?i wdt:P31 ?t; wdt:P17 wd:Q38. }
        UNION { VALUES ?i { ${curatedIds} } }
        ?i wdt:P625 ?c.
        OPTIONAL { ?i wdt:P18 ?img }
        OPTIONAL { ?i wdt:P31 ?inst }
        OPTIONAL { ?itw schema:about ?i; schema:isPartOf <https://it.wikipedia.org/> }
        OPTIONAL { ?enw schema:about ?i; schema:isPartOf <https://en.wikipedia.org/> }
        SERVICE wikibase:label { bd:serviceParam wikibase:language "it,en". }
      }`;
    try {
      const live = applyCurated(groupWikidata(await sparql(q), 'wikidata'));
      if (!live.length) throw new Error('risposta vuota');
      return live;
    } catch (e) {
      if (snapPlaces) { snapPlaces.fromSnapshot = true; return snapPlaces; }
      throw e;
    }
  }



  function groupWikidata(rows, source) {
    const byId = new Map();
    for (const r of rows) {
      const qid = r.i.value.split('/').pop();
      const pt = parsePoint(r.c && r.c.value);
      if (!pt) continue;
      let p = byId.get(qid);
      if (!p) {
        p = {
          id: 'wd:' + qid, wikidata: qid, source,
          name: r.iLabel ? r.iLabel.value.charAt(0).toUpperCase() + r.iLabel.value.slice(1) : qid,
          desc: r.iDescription ? r.iDescription.value : '',
          lat: pt.lat, lon: pt.lon,
          image: r.img ? r.img.value : null,
          wiki: r.itw ? { lang: 'it', title: decodeURIComponent(r.itw.value.split('/wiki/')[1]) }
              : r.enw ? { lang: 'en', title: decodeURIComponent(r.enw.value.split('/wiki/')[1]) } : null,
          types: []
        };
        byId.set(qid, p);
      }
      if (r.instLabel && !p.types.includes(r.instLabel.value)) p.types.push(r.instLabel.value);
    }
    return [...byId.values()].map(p => {
      p.cat = guessCat(p.name + ' ' + p.desc + ' ' + p.types.join(' '));
      return p;
    });
  }

  // --- Fonte 3: OpenStreetMap (solo Sicilia, per avere più dettaglio) ---
  const OVERPASS = [
    'https://overpass-api.de/api/interpreter',
    'https://overpass.private.coffee/api/interpreter',
    'https://maps.mail.ru/osm/tools/overpass/api/interpreter'
  ];

  async function fromOSM(onPartial) {
    const b = '(35.4,11.9,38.85,15.7)';
    const sel = [
      '["abandoned"="yes"]', '["building"="ruins"]', '["ruins"="yes"]',
      '["abandoned:building"]', '["disused:building"]',
      '["abandoned:railway"="station"]', '["railway"="abandoned_station"]',
      '["abandoned:amenity"]', '["disused:amenity"]', '["abandoned:man_made"]',
      '["historic"="ruins"]'
    ];
    // 1) istantanea locale data/osm-sicilia.json (aggiornata con update_osm.py): veloce.
    const byId = new Map();
    let snapOk = false;
    try {
      const snap = await snapshot();
      for (const el of snap.elements || []) byId.set(el.type + el.id, el);
      snapOk = byId.size > 0;
      if (snapOk && onPartial) onPartial(normalizeOSM([...byId.values()]));
    } catch (e) { console.warn('Istantanea OSM assente', e.message); }
    // 2) dati in diretta, a piccoli gruppi (le query grandi vanno in timeout sui server pubblici).
    const groups = [sel.slice(0, 3), sel.slice(3, 7), sel.slice(7, 10), sel.slice(10)];
    let liveOk = 0, tried = 0;
    for (const g of groups) {
      // Se il primo gruppo è fallito su tutti i server, è inutile insistere: resto sull'istantanea.
      if (tried && !liveOk) break;
      tried++;
      const q = '[out:json][timeout:60];(' + g.map(s => `nwr${s}["name"]${b};`).join('') + ');out tags center;';
      for (const ep of OVERPASS) {
        try {
          const json = await fetchJSON(ep, {
            method: 'POST',
            headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
            body: 'data=' + encodeURIComponent(q)
          }, 75000);
          for (const el of json.elements || []) byId.set(el.type + el.id, el);
          liveOk++;
          break;
        } catch (e) { console.warn('Overpass', ep, e.message); }
      }
    }
    if (!liveOk && !snapOk) throw new Error('Overpass non disponibile');
    return normalizeOSM([...byId.values()]);
  }

  function osmKind(t) {
    let k;
    if (t['abandoned:railway'] || t.railway === 'abandoned_station') k = 'Stazione ferroviaria dismessa';
    else if (t['abandoned:amenity'] || t['disused:amenity']) k = 'Struttura dismessa';
    else if (t['abandoned:man_made']) k = 'Impianto abbandonato';
    else if (t.castle_type || /castell/i.test(t.name)) k = 'Rudere di castello';
    else if (t.abandoned === 'yes' || t['abandoned:building'] || t['disused:building']) k = 'Edificio abbandonato';
    else k = 'Rudere';
    const place = t['addr:city'] || t['is_in:city'] || t['addr:place'];
    return place ? `${k} · ${place}` : k;
  }

  function normalizeOSM(elements) {
    const out = [];
    for (const el of elements) {
      const t = el.tags || {};
      const lat = el.lat != null ? el.lat : el.center && el.center.lat;
      const lon = el.lon != null ? el.lon : el.center && el.center.lon;
      if (lat == null || !t.name) continue;
      if (t.historic === 'archaeological_site' || t.archaeological_site || t['site_type']) continue;
      if (!inSicily(lat, lon)) continue;
      const kind = Object.entries(t)
        .filter(([k]) => /^(abandoned|disused|ruins|historic|building|railway|amenity|man_made)/.test(k))
        .map(([k, v]) => `${k}=${v}`).join(' ');
      let wiki = null;
      if (t.wikipedia) {
        const m = /^(\w+):(.+)$/.exec(t.wikipedia);
        if (m) wiki = { lang: m[1], title: m[2] };
      }
      out.push({
        id: `osm:${el.type}/${el.id}`, source: 'osm',
        osm: `${el.type}/${el.id}`,
        wikidata: t.wikidata || null,
        name: t.name, desc: t.description || osmKind(t),
        lat, lon, wiki, image: null,
        tags: t,
        cat: guessCat(t.name + ' ' + kind.replace(/[_:=]/g, ' ')),
        types: []
      });
    }
    return out;
  }

  // --- Unione e doppioni ---
  function distM(a, b) {
    const R = 6371000, toR = Math.PI / 180;
    const dLat = (b.lat - a.lat) * toR, dLon = (b.lon - a.lon) * toR;
    const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * toR) * Math.cos(b.lat * toR) * Math.sin(dLon / 2) ** 2;
    return 2 * R * Math.asin(Math.sqrt(h));
  }
  const norm = s => (s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]/g, '');

  function merge(lists) {
    // Priorità: curata > wikidata > osm.
    // Per trovare i doppioni confronto ogni luogo solo con quelli della stessa zona
    // (griglia di ~1 km), non con tutti: prima erano milioni di confronti e l'app si bloccava.
    const all = [];
    const byQid = new Map();
    const grid = new Map();
    const names = new Map();
    const cell = (lat, lon) => Math.floor(lat * 100) + ':' + Math.floor(lon * 100);
    for (const list of lists) {
      for (const p of list) {
        if (p.wikidata && byQid.has(p.wikidata)) {
          const ex = byQid.get(p.wikidata);
          ex.osm = ex.osm || p.osm; ex.tags = ex.tags || p.tags;
          continue;
        }
        const n = norm(p.name);
        const ci = Math.floor(p.lat * 100), cj = Math.floor(p.lon * 100);
        let dup = null;
        for (let di = -1; di <= 1 && !dup; di++) {
          for (let dj = -1; dj <= 1 && !dup; dj++) {
            for (const x of grid.get((ci + di) + ':' + (cj + dj)) || []) {
              const xn = names.get(x);
              if ((xn === n || xn.includes(n) || n.includes(xn)) && distM(x, p) < 400) { dup = x; break; }
            }
          }
        }
        if (dup) { dup.osm = dup.osm || p.osm; dup.tags = dup.tags || p.tags; continue; }
        p.sicily = inSicily(p.lat, p.lon);
        all.push(p);
        names.set(p, n);
        const k = cell(p.lat, p.lon);
        if (!grid.has(k)) grid.set(k, []);
        grid.get(k).push(p);
        if (p.wikidata) byQid.set(p.wikidata, p);
      }
    }
    return all;
  }

  function readCache() {
    try { return JSON.parse(localStorage.getItem(CACHE_KEY)); } catch { return null; }
  }
  function writeCache(data) {
    try { localStorage.setItem(CACHE_KEY, JSON.stringify(data)); } catch { /* quota piena: pazienza */ }
  }

  /* Carica i luoghi. onUpdate viene chiamato con i dati in cache (subito)
     e poi con i dati freschi quando arrivano. */
  const RETRY_AFTER = 10 * 60 * 1000; // se una fonte non ha risposto, riprovo dopo 10 minuti

  async function load({ force = false, onUpdate, onStatus }) {
    snapshotPromise = null;
    const cached = readCache();
    if (cached && cached.places && cached.places.length) {
      onUpdate(cached);
      const fresh = Date.now() - cached.updated < CACHE_TTL;
      const justChecked = Date.now() - (cached.checked || 0) < RETRY_AFTER;
      if (!force && (fresh || justChecked)) return cached;
    }
    onStatus && onStatus('Aggiornamento dei luoghi dalle fonti…');
    const results = {};
    const early = {};
    const sources = {};
    // Fino all'arrivo dei dati freschi uso quelli vecchi di ogni fonte.
    // La fonte "wikidata" comprende anche i luoghi della selezione curata.
    const SRC = { wikidata: ['curated', 'wikidata'], osm: ['osm'] };
    const old = k => cached ? cached.places.filter(p => SRC[k].includes(p.source)) : [];
    const combine = () => merge(['wikidata', 'osm'].map(k => (results[k] || early[k] || old(k)).map(p => ({ ...p }))));
    const partial = () => onUpdate({ updated: cached ? cached.updated : 0, places: combine(), sources: { ...sources }, partial: true });
    const jobs = {
      wikidata: fromWikidata(list => { early.wikidata = list; partial(); }),
      osm: fromOSM(list => { early.osm = list; partial(); })
    };
    await Promise.all(Object.entries(jobs).map(async ([k, pr]) => {
      try {
        results[k] = await pr;
        const backup = !!results[k].fromSnapshot;
        if (k === 'wikidata') {
          const nc = results[k].filter(p => p.source === 'curated').length;
          sources.curated = { ok: true, n: nc, backup };
          sources.wikidata = { ok: true, n: results[k].length - nc, backup };
        } else sources[k] = { ok: true, n: results[k].length, backup };
      } catch (e) {
        console.warn('Fonte non raggiungibile:', k, e);
        const fail = { ok: false, error: String(e.message || e) };
        if (k === 'wikidata') { sources.curated = fail; sources.wikidata = fail; } else sources[k] = fail;
        results[k] = early[k] || old(k);
      }
      // Mostro subito i luoghi di questa fonte, senza aspettare le altre.
      partial();
    }));
    const places = combine();
    if (!places.length && cached) return cached;
    // Segno i dati come "aggiornati" solo se Wikidata ha risposto davvero: altrimenti
    // riprovo alla prossima apertura (dopo 10 minuti), invece di aspettare 24 ore.
    const liveOk = sources.wikidata && sources.wikidata.ok && !sources.wikidata.backup;
    const data = { updated: liveOk ? Date.now() : (cached ? cached.updated : 0), checked: Date.now(), places, sources };
    writeCache(data);
    onUpdate(data);
    return data;
  }

  window.UrbexData = { load, CATS, inSicily, distM, riskOf, RISK_LABELS };
})();
