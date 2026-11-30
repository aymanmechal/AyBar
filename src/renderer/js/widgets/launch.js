// Widgets de lancement : Démarrer, Recherche, Vue des tâches, Bureau, Séparateur, Espace
(() => {
  AY.register({
    id: 'start', name: AY.win ? 'Démarrer' : 'Applications', category: 'Système', tip: AY.win ? 'Démarrer' : 'Applications (Super)',
    render(el) {
      el.classList.add('clickable');
      el.innerHTML = AY.win ? Icons.start(19) : Icons.get('grid', 18);
      el.addEventListener('click', () => window.ay.start());
    },
  });

  AY.register({
    id: 'search', name: 'Recherche', category: 'Système', tip: AY.win ? 'Rechercher (Win+S)' : 'Rechercher (Super)',
    render(el) {
      el.classList.add('clickable');
      el.innerHTML = Icons.get('search', 17);
      el.addEventListener('click', () => window.ay.search());
    },
  });

  AY.register({
    id: 'taskview', name: AY.win ? 'Vue des tâches' : 'Vue d\'ensemble', category: 'Système', tip: AY.win ? 'Vue des tâches et bureaux virtuels' : 'Vue d\'ensemble des fenêtres (Super)',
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
