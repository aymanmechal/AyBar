// Barre de la fenêtre WhatsApp (wa.html, features/whatsapp) : logo, non-lus, épingler au-dessus, recharger, cacher.
(() => {
  const el = document.getElementById('bar');
  const btn = (c, icon, title) => `<button data-c="${c}" title="${title}" aria-label="${title}">${Icons.get(icon, 16)}</button>`;
  el.innerHTML = `<span class="wb-logo">${Icons.get('whatsapp', 13)}</span><span class="wb-title">WhatsApp</span>`
    + btn('reload', 'refresh', 'Recharger') + btn('pin', 'pin', 'Garder au-dessus des autres fenêtres') + btn('hide', 'minus', 'Cacher (la tuile la rouvre)');
  el.addEventListener('click', (e) => { const b = e.target.closest('[data-c]'); if (b) window.ay.waCmd(b.dataset.c); });
  window.ay.onWa((s) => {
    const b = document.body, t = s.theme || {};
    if (t.style) { b.dataset.style = t.style; b.dataset.scheme = t.scheme; }
    if (t.accent) b.style.setProperty('--accent', t.accent); else b.style.removeProperty('--accent');
    el.querySelector('.wb-title').innerHTML = 'WhatsApp' + (s.unread ? `<small>${s.unread > 99 ? '99+' : s.unread}</small>` : '');
    el.querySelector('[data-c=pin]').classList.toggle('on', !!s.pinned);
    el.querySelector('[data-c=pin]').setAttribute('aria-pressed', !!s.pinned);
  });
})();
