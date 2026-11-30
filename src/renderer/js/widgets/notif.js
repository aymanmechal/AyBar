// Notifications : ouvre le centre de notifications du système.
(() => {
  AY.register({
    id: 'notif', icon: 'bell', name: 'Notifications', category: 'Système', tip: AY.win ? 'Notifications (Win+N)' : 'Notifications',
    render(el) { el.innerHTML = Icons.get('bell', 17); el.classList.add('clickable'); el.addEventListener('click', () => window.ay.notifications()); },
  });
})();
