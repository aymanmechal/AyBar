// Widgets de lancement : Démarrer, Recherche, Vue des tâches, Bureau, Séparateur, Espace
(() => {
  AY.register({
    id: 'start', name: 'Démarrer', category: 'Système', tip: 'Démarrer',
    render(el) {
      el.classList.add('clickable');
      el.innerHTML = Icons.start(19);
      el.addEventListener('click', () => window.ay.start());
    },
  });

  AY.register({
    id: 'search', name: 'Recherche', category: 'Système', tip: 'Rechercher (Win+S)',
    render(el) {
      el.classList.add('clickable');
      el.innerHTML = Icons.get('search', 17);
      el.addEventListener('click', () => window.ay.search());
    },
  });

  AY.register({
    id: 'taskview', name: 'Vue des tâches', category: 'Système', tip: 'Vue des tâches et bureaux virtuels',
    render(el) {
      el.classList.add('clickable');
      el.innerHTML = Icons.get('taskview', 17);
      el.addEventListener('click', () => window.ay.taskView());
    },
  });

  AY.register({
    id: 'desktop', name: 'Afficher le bureau', category: 'Système', tip: 'Afficher le bureau',
    render(el) {
      el.classList.add('clickable');
      el.innerHTML = Icons.get('desktop', 17);
      el.addEventListener('click', () => window.ay.showDesktop());
    },
  });

  AY.register({
    id: 'sep', name: 'Séparateur', category: 'Système',
    render(el) { el.className = 'w sep'; },
  });

  // Espace : un vide entre deux groupes (s'étire en mode « Pleine largeur »), comme la barre d'outils du Mac
  AY.register({
    id: 'space', name: 'Espace', category: 'Système',
    render(el) { el.className = 'w space'; },
  });
})();
