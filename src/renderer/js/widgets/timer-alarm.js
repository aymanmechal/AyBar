// Sonnerie du minuteur et réveils (widget Focus, minuteur & chrono). Une alarme sonne doucement et revient jusqu'à
// « Arrêter » : petit carillon, bulle d'AyBar sur l'écran visible (core/toast.js), notification Windows et, si l'option
// est cochée, LED de Lueur qui respirent (features/alarm). Toutes les 30 s pendant 10 min, puis toutes les 2 min.
// Le dock principal fait sonner ; l'état est dans le stockage local partagé : la tuile clignote sur tous les écrans.
(() => {
  const { fmt } = AY;
  // { title, body, at } : sonne depuis `at` (dans le futur : reportée de 5 min)
  const ring = () => AY.store.get('ring', null);
  const ringing = () => { const r = ring(); return !!r && r.at <= Date.now(); };
  // [{ id, time: 'HH:MM', repeat: 'once' | 'daily' | 'weekdays', on, next (ms) }]
  const reveils = () => AY.store.get('reveils', []);
  const lueurOn = () => AY.store.get('alarm.lueur', true);
  const REPEAT = [['once', 'Une fois'], ['daily', 'Chaque jour'], ['weekdays', 'En semaine']];
  const repeatLabel = (r) => (REPEAT.find(([k]) => k === r) || REPEAT[0])[1];

  let ac = null;
  // volume 0..1 (réveil lumineux : réglé, et qui monte sur 2 min)
  function chime(vol = 1) {
    try {
      ac = ac || new AudioContext();
      const t0 = ac.currentTime + 0.05;
      [[523.25, 0], [659.25, 0.32], [783.99, 0.64]].forEach(([f, t]) => {
        const o = ac.createOscillator(), g = ac.createGain();
        o.type = 'sine'; o.frequency.value = f; o.connect(g); g.connect(ac.destination);
        g.gain.setValueAtTime(0.0001, t0 + t);
        g.gain.exponentialRampToValueAtTime(Math.max(0.002, 0.12 * vol), t0 + t + 0.04);
        g.gain.exponentialRampToValueAtTime(0.0001, t0 + t + 1.4);
        o.start(t0 + t); o.stop(t0 + t + 1.5);
      });
    } catch {}
  }

  const changed = () => AY.bus.emit('timer');
  // wake : réglages du réveil lumineux (timer-wake.js), sinon alarme classique
  function start(title, body, wake = null) { AY.store.set('ring', { title, body, at: Date.now(), from: Date.now(), wake }); changed(); }
  let confirmId = '';
  function stop(force) {
    const r = ring();
    // arrêt en deux temps : la sonnerie continue tant que « Je suis levé » n'est pas cliqué
    if (r && r.wake && r.wake.challenge && force !== true) {
      if (confirmId) AY.toast.close(confirmId);
      confirmId = AY.toast({ title: 'Tu es bien réveillé ?', body: 'Lève-toi, puis confirme. Sinon le réveil continue.', color: '#ff6b45', icon: 'timer', keep: true,
        buttons: [{ label: 'Je suis levé', primary: true, run: () => stop(true) }] });
      return;
    }
    if (confirmId) { AY.toast.close(confirmId); confirmId = ''; }
    if (r && r.wake && r.wake.light && r.wake.hold > 0) AY.store.set('wake.hold', { wake: r.wake, until: Date.now() + r.wake.hold * 60e3 });
    AY.store.set('ring', null); window.ay.alarmStop(); changed();
  }
  function snooze() {
    const r = ring();
    if (!r) return;
    AY.store.set('ring', { ...r, at: Date.now() + 5 * 60e3 });
    window.ay.alarmStop(); changed();
  }
  window.ay.onAlarmClicked(stop);

  // ---------- Réveils ----------
  function nextAt(rv, from = Date.now()) {
    const [h, m] = rv.time.split(':').map(Number);
    const d = new Date(from); d.setHours(h, m, 0, 0);
    if (d.getTime() <= from) d.setDate(d.getDate() + 1);
    if (rv.repeat === 'weekdays') while (d.getDay() === 0 || d.getDay() === 6) d.setDate(d.getDate() + 1);
    return d.getTime();
  }
  const saveReveils = (l) => { AY.store.set('reveils', l); changed(); };
  function checkReveils(now) {
    let ch = false;
    const l = reveils().map((rv) => {
      if (!rv.on || rv.next > now) return rv;
      ch = true;
      // réveil manqué depuis longtemps (PC éteint ou en veille) : pas de sonnerie des heures après
      if (now - rv.next < 30 * 60e3) start(`Réveil · ${rv.time}`, rv.label || `Il est ${rv.time}`, rv.wake || null);
      return rv.repeat === 'once' ? { ...rv, on: false } : { ...rv, next: nextAt(rv, now) };
    });
    if (ch) saveReveils(l);
  }

  // ---------- Aube (Lueur) et veille du PC ----------
  // Calculé depuis l'horloge à chaque tour : après une sortie de veille, l'aube reprend là où elle en est.
  let lit = false, awake = null;
  function light(now) {
    const r = ring(), hold = AY.store.get('wake.hold', null);
    let w = null, u = 1;
    if (r && r.wake && r.wake.light) w = r.wake;
    else if (hold && hold.until > now) w = hold.wake;
    else {
      if (hold) AY.store.set('wake.hold', null);
      const rv = reveils().find((x) => x.on && x.wake && x.wake.light && x.next > now && x.next - x.wake.minutes * 60e3 <= now);
      if (rv) { w = rv.wake; u = 1 - (rv.next - now) / (rv.wake.minutes * 60e3); }
    }
    if (w) { window.ay.dawn(w, u); lit = true; } else if (lit) { window.ay.dawn(null); lit = false; }
    const want = !!(reveils().some((x) => x.on && x.wake && x.wake.awake) || (r && r.wake && r.wake.awake) || (hold && hold.until > now && hold.wake.awake));
    if (want !== awake) { awake = want; window.ay.alarmAwake(want); }
  }

  // ---------- Boucle de la sonnerie (dock principal) ----------
  let toastId = '', last = 0;
  AY.alarm(() => {
    if (AY.secondary) return;
    const now = Date.now();
    checkReveils(now);
    light(now);
    const r = ring();
    if (!r || r.at > now) { if (toastId) { AY.toast.close(toastId); toastId = ''; } last = 0; return; }
    if (last && now - last < (now - r.at < 10 * 60e3 ? 30e3 : 120e3)) return;
    last = now;
    // nouvelle bulle à chaque tour : elle va sur l'écran visible à ce moment (jeu lancé entre-temps)
    if (toastId) AY.toast.close(toastId);
    toastId = AY.toast({ title: r.title, body: r.body, color: '#ff6b45', icon: 'timer', keep: true, cls: 'tm-ring-toast',
      buttons: [{ label: '+5 min', run: snooze }, { label: 'Arrêter', primary: true, run: stop }] });
    const w = r.wake;
    // réveil lumineux : son coupé, ou retardé, puis qui monte doucement sur 2 min jusqu'au volume choisi
    if (!w) chime();
    else if (w.sound && now - (r.from || r.at) >= w.delay * 60e3) chime((w.volume / 100) * Math.min(1, 0.25 + (now - (r.from || r.at) - w.delay * 60e3) / 120e3));
    window.ay.alarmRing({ title: r.title, body: r.body, lueur: w ? false : lueurOn() });
  }, 1000);

  AY.timerAlarm = {
    ring, ringing, start, stop, snooze, reveils, REPEAT, repeatLabel,
    lueur: lueurOn,
    setLueur(v) { AY.store.set('alarm.lueur', !!v); changed(); },
    // id : modifie ce réveil (il est réactivé) ; wake : réglages du réveil lumineux ou null
    add(time, repeat, label = '', wake = null, id = '') {
      const old = id && reveils().find((x) => x.id === id);
      const rv = { id: old ? old.id : AY.uid(), time, repeat, label: old ? old.label : label, on: true, wake: wake || undefined };
      rv.next = nextAt(rv);
      saveReveils([...reveils().filter((x) => x.id !== rv.id), rv].sort((a, b) => a.time.localeCompare(b.time)));
    },
    toggle(id) { saveReveils(reveils().map((rv) => (rv.id !== id ? rv : rv.on ? { ...rv, on: false } : { ...rv, on: true, next: nextAt(rv) }))); },
    remove(id) { saveReveils(reveils().filter((rv) => rv.id !== id)); },
    next: () => reveils().filter((rv) => rv.on).sort((a, b) => a.next - b.next)[0] || null,
    // « demain 08:00 », « dans 2h05 »
    when: (ts) => (ts - Date.now() < 12 * 3600e3 ? 'dans ' + fmt.until(ts) : fmt.dayKey(ts) === fmt.dayKey(Date.now() + 864e5) ? 'demain' : new Date(ts).toLocaleDateString('fr-FR', { weekday: 'long' })),
  };
})();
