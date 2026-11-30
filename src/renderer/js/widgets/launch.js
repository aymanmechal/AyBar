// Widgets de lancement : Démarrer, Recherche, Vue des tâches, Bureau, Séparateur, Espace
(() => {
  AY.register({
    id: 'start', icon: 'grid', name: AY.win ? 'Démarrer' : 'Applications', category: 'Système', tip: AY.win ? 'Démarrer' : 'Applications (Super)',
    render(el) {
      el.classList.add('clickable');
      el.innerHTML = AY.win ? Icons.start(19) : Icons.get('grid', 18);
      el.addEventListener('click', () => window.ay.start());
    },
  });

  AY.register({
    id: 'search', icon: 'search', name: 'Recherche', category: 'Système', tip: AY.win ? 'Rechercher (Win+S)' : 'Rechercher (Super)',
    render(el) {
      el.classList.add('clickable');
      el.innerHTML = Icons.get('search', 17);
      el.addEventListener('click', () => window.ay.search());
    },
  });

  AY.register({
    id: 'taskview', icon: 'taskview', name: AY.win ? 'Vue des tâches' : 'Vue d\'ensemble', category: 'Système', tip: AY.win ? 'Vue des tâches et bureaux virtuels' : 'Vue d\'ensemble des fenêtres (Super)',
    render(el) {
      el.classList.add('clickable');
      el.innerHTML = Icons.get('taskview', 17);
      el.addEventListener('click', () => window.ay.taskView());
    },
  });

  AY.register({
    id: 'desktop', icon: 'desktop', name: 'Afficher le bureau', category: 'Système', tip: 'Afficher le bureau',
    render(el) {
      el.classList.add('clickable');
      el.innerHTML = Icons.get('desktop', 17);
      el.addEventListener('click', () => window.ay.showDesktop());
    },
  });

  AY.register({
    id: 'sep', icon: 'minus', name: 'Séparateur', category: 'Système',
    render(el) { el.className = 'w sep'; },
  });

  // Espace : un vide entre deux groupes (s'étire en mode « Pleine largeur »), comme la barre d'outils du Mac
  AY.register({
    id: 'space', icon: 'maximize', name: 'Espace', category: 'Système',
    render(el) { el.className = 'w space'; },
  });
})();
