// Widgets de lancement : Démarrer, Recherche, Séparateur, Bureau
(() => {
  AY.register({
    id: 'start', name: 'Démarrer', category: 'Système', tip: 'Démarrer',
    render(el) {
      el.classList.add('clickable');
      el.innerHTML = Icons.start(22);
      el.addEventListener('click', () => window.ay.start());
    },
  });

  AY.register({
    id: 'search', name: 'Recherche', category: 'Système', tip: 'Rechercher (Win+S)',
    render(el) {
      el.classList.add('clickable');
      el.innerHTML = Icons.get('search', 19);
      el.addEventListener('click', () => window.ay.search());
    },
  });

  AY.register({
    id: 'desktop', name: 'Afficher le bureau', category: 'Système', tip: 'Afficher le bureau',
    render(el) {
      el.classList.add('clickable');
      el.innerHTML = Icons.get('desktop', 19);
      el.addEventListener('click', () => window.ay.showDesktop());
    },
  });

  AY.register({
    id: 'sep', name: 'Séparateur', category: 'Système',
    render(el) { el.className = 'w sep'; },
  });
})();
