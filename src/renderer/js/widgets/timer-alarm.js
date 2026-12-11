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
  function chime() {
    try {
      ac = ac || new AudioContext();
      const t0 = ac.currentTime + 0.05;
      [[523.25, 0], [659.25, 0.32], [783.99, 0.64]].forEach(([f, t]) => {
        const o = ac.createOscillator(), g = ac.createGain();
        o.type = 'sine'; o.frequency.value = f; o.connect(g); g.connect(ac.destination);
        g.gain.setValueAtTime(0.0001, t0 + t);
        g.gain.exponentialRampToValueAtTime(0.12, t0 + t + 0.04);
        g.gain.exponentialRampToValueAtTime(0.0001, t0 + t + 1.4);
        o.start(t0 + t); o.stop(t0 + t + 1.5);
      });
    } catch {}
  }

  const changed = () => AY.bus.emit('timer');
  function start(title, body) { AY.store.set('ring', { title, body, at: Date.now() }); changed(); }
  function stop() { AY.store.set('ring', null); window.ay.alarmStop(); changed(); }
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
      if (now - rv.next < 30 * 60e3) start(`Réveil · ${rv.time}`, rv.label || `Il est ${rv.time}`);
      return rv.repeat === 'once' ? { ...rv, on: false } : { ...rv, next: nextAt(rv, now) };
    });
    if (ch) saveReveils(l);
  }

  // ---------- Boucle de la sonnerie (dock principal) ----------
  let toastId = '', last = 0;
  AY.alarm(() => {
    if (AY.secondary) return;
    const now = Date.now();
    checkReveils(now);
    const r = ring();
    if (!r || r.at > now) { if (toastId) { AY.toast.close(toastId); toastId = ''; } last = 0; return; }
    if (last && now - last < (now - r.at < 10 * 60e3 ? 30e3 : 120e3)) return;
    last = now;
    // nouvelle bulle à chaque tour : elle va sur l'écran visible à ce moment (jeu lancé entre-temps)
    if (toastId) AY.toast.close(toastId);
    toastId = AY.toast({ title: r.title, body: r.body, color: '#ff6b45', icon: 'timer', keep: true, cls: 'tm-ring-toast',
      buttons: [{ label: '+5 min', run: snooze }, { label: 'Arrêter', primary: true, run: stop }] });
    chime();
    window.ay.alarmRing({ title: r.title, body: r.body, lueur: lueurOn() });
  }, 1000);

  AY.timerAlarm = {
    ring, ringing, start, stop, snooze, reveils, REPEAT, repeatLabel,
    lueur: lueurOn,
    setLueur(v) { AY.store.set('alarm.lueur', !!v); changed(); },
    add(time, repeat, label = '') {
      const rv = { id: AY.uid(), time, repeat, label, on: true };
      rv.next = nextAt(rv);
      saveReveils([...reveils(), rv].sort((a, b) => a.time.localeCompare(b.time)));
    },
    toggle(id) { saveReveils(reveils().map((rv) => (rv.id !== id ? rv : rv.on ? { ...rv, on: false } : { ...rv, on: true, next: nextAt(rv) }))); },
    remove(id) { saveReveils(reveils().filter((rv) => rv.id !== id)); },
    next: () => reveils().filter((rv) => rv.on).sort((a, b) => a.next - b.next)[0] || null,
    // « demain 08:00 », « dans 2h05 »
    when: (ts) => (ts - Date.now() < 12 * 3600e3 ? 'dans ' + fmt.until(ts) : fmt.dayKey(ts) === fmt.dayKey(Date.now() + 864e5) ? 'demain' : new Date(ts).toLocaleDateString('fr-FR', { weekday: 'long' })),
  };
})();
