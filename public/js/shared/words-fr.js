// Banque de mots (français). Chaque entrée : "Mot|Indice de l'imposteur|Mot de l'infiltré"
// Les indices restent vagues exprès. Un "!" devant marque un mot que le filtre
// Famille écarte. Les catégories adult n'apparaissent qu'avec Épicé 18+.
// Les id de catégorie sont les mêmes qu'en anglais.
import { parseBank } from './words.js';

const RAW = [
  {
    id: 'food', name: 'Cuisine et boissons', icon: '🍕', words: [
      'Pizza|Four|Lasagnes', 'Sushi|Océan|Poke bowl', 'Crêpes|Chandeleur|Gaufres', 'Tacos|Croustillant|Burrito',
      'Glace|Été|Sorbet', 'Pop-corn|Cinéma|Nachos', 'Spaghettis|Enrouler|Ramen', 'Hamburger|Grill|Hot-dog',
      'Chocolat|Fondre|Caramel', 'Café|Matin|Thé', 'Croissant|Feuilleté|Pain au chocolat', 'Raclette|Hiver|Fondue',
      'Baguette|Boulangerie|Pain de mie', 'Quiche|Œufs|Tarte salée', 'Ratatouille|Légumes|Pot-au-feu', 'Croque-monsieur|Jambon|Sandwich',
      'Fromage|Affiné|Beurre', 'Miel|Collant|Confiture', 'Smoothie|Mixeur|Milkshake', 'Omelette|Retourner|Œufs brouillés',
    ],
  },
  {
    id: 'animals', name: 'Animaux', icon: '🦁', words: [
      'Pingouin|Dandiner|Macareux', 'Girafe|Cou|Chameau', 'Pieuvre|Bras|Calamar', 'Kangourou|Bondir|Wallaby',
      'Hibou|Nuit|Chauve-souris', 'Requin|Aileron|Dauphin', 'Éléphant|Mémoire|Rhinocéros', 'Caméléon|Déguisement|Gecko',
      'Paresseux|Lent|Koala', 'Paon|Frimeur|Flamant rose', 'Loup|Meute|Renard', 'Abeille|Bourdonner|Guêpe',
      'Crocodile|Dents|Lézard', 'Panda|Bambou|Ours polaire', 'Escargot|Bave|Limace', 'Lion|Roi|Tigre',
      'Perroquet|Répéter|Toucan', 'Cheval|Galop|Zèbre', 'Hérisson|Piquant|Porc-épic', 'Hamster|Roue|Cochon d’Inde',
    ],
  },
  {
    id: 'places', name: 'Lieux', icon: '🏛️', words: [
      'Aéroport|Départs|Gare', 'Hôpital|Urgences|Pharmacie', 'Bibliothèque|Silence|Librairie', 'Plage|Serviette|Piscine',
      'Musée|Exposition|Galerie d’art', '!Casino|Chance|Salle d’arcade', 'Zoo|Enclos|Aquarium', 'Cinéma|Écran|Théâtre',
      'Salle de sport|Sueur|Studio de yoga', 'Supermarché|Caddie|Marché', '!Prison|Barreaux|Commissariat', 'Maison hantée|Grincements|Cimetière',
      'Château|Tour|Palais', 'Camping|Plein air|Chalet', 'Parc d’attractions|File d’attente|Parc aquatique', 'Restaurant|Menu|Café',
      'École|Sonnerie|Université', 'Ferme|Grange|Ranch', 'Phare|Côte|Moulin', 'Hôtel|Réception|Auberge de jeunesse',
    ],
  },
  {
    id: 'jobs', name: 'Métiers', icon: '👩‍🚒', words: [
      'Pompier|Sirène|Policier', 'Médecin|Blouse|Infirmier', 'Professeur|Tableau|Directeur', 'Cuisinier|Fourneaux|Pâtissier',
      'Pilote|Cockpit|Hôtesse de l’air', 'Chauffeur de taxi|Volant|Chauffeur de bus', 'Coiffeur|Ciseaux|Barbier', 'Dentiste|Souriez|Vétérinaire',
      '!Serveur|Pourboire|Barista', 'Facteur|Boîte aux lettres|Livreur', 'Agriculteur|Tracteur|Jardinier', 'Photographe|Flash|Caméraman',
      'Avocat|Procès|Juge', 'Mécanicien|Clé à molette|Plombier', 'Détective|Loupe|Espion', 'Maître-nageur|Sifflet|Nageur',
      'Clown|Nez rouge|Magicien', 'Architecte|Plans|Maçon',
    ],
  },
  {
    id: 'sports', name: 'Sports', icon: '⚽', words: [
      'Football|But|Rugby', 'Basket|Panier|Handball', 'Tennis|Raquette|Badminton', 'Natation|Bonnet|Water-polo',
      'Cyclisme|Pédales|Spinning', 'Ski|Neige|Snowboard', 'Boxe|Gants|Karaté', 'Golf|Trou|Minigolf',
      'Surf|Vagues|Bodyboard', 'Volley|Filet|Beach-volley', 'Athlétisme|Piste|Marathon', 'Gymnastique|Roulade|Trampoline',
      'Escalade|Corde|Bloc', 'Patinage|Glace|Hockey', 'Bowling|Strike|Pétanque', 'Escrime|Épée|Kendo',
      'Équitation|Selle|Polo', 'Voile|Vent|Aviron',
    ],
  },
  {
    id: 'household', name: 'Maison', icon: '🛋️', words: [
      'Canapé|Sieste|Fauteuil', 'Frigo|Froid|Congélateur', 'Lave-linge|Essorage|Sèche-linge', 'Micro-ondes|Réchauffer|Four',
      'Fer à repasser|Plis|Défroisseur', 'Aspirateur|Bruit|Balai', 'Rideaux|Fenêtre|Volets', 'Oreiller|Dormir|Coussin',
      'Miroir|Reflet|Fenêtre', 'Lampe|Lumière|Bougie', 'Grille-pain|Petit-déjeuner|Gaufrier', 'Télécommande|Canapé|Manette',
      'Sèche-cheveux|Air chaud|Lisseur', 'Réveil|Matin|Téléphone', 'Baignoire|Mousse|Douche', 'Pot de fleurs|Arroser|Vase',
      'Parapluie|Pluie|Imperméable', 'Clés|Porte|Cadenas',
    ],
  },
  {
    id: 'vehicles', name: 'Véhicules', icon: '🚁', words: [
      'Hélicoptère|Hélice|Avion', 'Vélo|Pédaler|Trottinette', 'Train|Rails|Métro', 'Bateau|Port|Ferry',
      'Moto|Casque|Scooter', 'Bus|Arrêt|Tramway', 'Taxi|Compteur|Voiture', 'Sous-marin|Profondeur|Bateau',
      'Tracteur|Champ|Moissonneuse', 'Ambulance|Sirène|Camion de pompiers', 'Montgolfière|Nacelle|Dirigeable', 'Caravane|Vacances|Camping-car',
      'Limousine|Luxe|Cabriolet', 'Kayak|Pagaie|Canoë', 'Skateboard|Figures|Rollers', 'Téléphérique|Câbles|Télésiège',
    ],
  },
  {
    id: 'clothing', name: 'Vêtements', icon: '🎩', words: [
      'Chapeau|Tête|Casquette', 'Écharpe|Cou|Cravate', 'Pyjama|Lit|Peignoir', 'Maillot de bain|Piscine|Bikini',
      'Veste|Manteau|Pull', 'Jean|Toile|Legging', 'Baskets|Courir|Sandales', 'Bottes|Boue|Bottes de pluie',
      'Gants|Mains|Moufles', 'Lunettes de soleil|Soleil|Lunettes', 'Robe|Soirée|Jupe', 'Chaussettes|Pieds|Collants',
      'Ceinture|Boucle|Bretelles', 'Sweat à capuche|Capuche|Survêtement', 'Tablier|Cuisine|Bavoir', 'Couronne|Roi|Diadème',
    ],
  },
  {
    id: 'nature', name: 'Nature', icon: '🌋', words: [
      'Volcan|Lave|Geyser', 'Cascade|Chute|Rivière', 'Désert|Sable|Plage', 'Forêt|Arbres|Jungle',
      'Arc-en-ciel|Couleurs|Aurore boréale', 'Orage|Tonnerre|Ouragan', 'Montagne|Sommet|Colline', 'Île|Entourée|Presqu’île',
      'Grotte|Sombre|Tunnel', 'Glacier|Glace|Iceberg', 'Lac|Rive|Étang', 'Champignon|Automne|Truffe',
      'Cactus|Épines|Aloe vera', 'Tournesol|Jaune|Marguerite', 'Neige|Hiver|Grêle', 'Marais|Boue|Marécage',
    ],
  },
  {
    id: 'tech', name: 'Technologie', icon: '📱', words: [
      'Smartphone|Poche|Tablette', 'Ordinateur portable|Clavier|Ordinateur de bureau', 'Écouteurs|Musique|Enceinte', 'Wi-Fi|Mot de passe|Bluetooth',
      'Console de jeux|Manette|Borne d’arcade', 'Drone|Hélices|Hélicoptère télécommandé', 'Robot|Métal|Androïde', 'Selfie|Pose|Photo',
      'Chargeur|Batterie|Batterie externe', 'Imprimante|Papier|Scanner', 'Montre connectée|Poignet|Bracelet d’activité', 'Emoji|Visage|Autocollant',
      'Mot de passe|Secret|Code PIN', 'Réalité virtuelle|Casque|Réalité augmentée', 'E-mail|Boîte de réception|SMS', 'Souris|Clic|Pavé tactile',
    ],
  },
  {
    id: 'fantasy', name: 'Fantastique', icon: '🐉', words: [
      'Dragon|Feu|Dinosaure', 'Licorne|Corne|Pégase', 'Sorcier|Baguette|Sorcière', 'Sirène|Queue|Triton',
      'Vampire|Crocs|Loup-garou', 'Fée|Ailes|Lutin', 'Géant|Énorme|Ogre', 'Château enchanté|Sortilège|Tour',
      'Phénix|Cendres|Aigle', 'Troll|Pont|Gnome', 'Potion|Chaudron|Poison', 'Baguette magique|Sortilège|Balai',
      'Trésor|Coffre|Couronne', 'Génie|Lampe|Vœu', 'Chevalier|Armure|Prince', 'Elfe|Oreilles pointues|Nain',
    ],
  },
  {
    id: 'music', name: 'Musique', icon: '🎸', words: [
      'Guitare|Cordes|Ukulélé', 'Piano|Touches|Clavier', 'Batterie|Rythme|Tambour', 'Violon|Archet|Violoncelle',
      'Trompette|Souffler|Saxophone', 'Micro|Scène|Enceinte', 'Karaoké|Chanter|Concert', 'Flûte|Trous|Clarinette',
      'Orchestre|Chef|Fanfare', 'Rap|Rimes|Hip-hop', 'DJ|Platines|Producteur', 'Opéra|Soprano|Comédie musicale',
      'Accordéon|Bal musette|Harmonica', 'Harpe|Ange|Lyre', 'Vinyle|Aiguille|Cassette', 'Cornemuse|Bretagne|Biniou',
    ],
  },
  {
    id: 'events', name: 'Fêtes et événements', icon: '🎉', words: [
      'Noël|Décembre|Père Noël', 'Anniversaire|Bougies|Fête', 'Mariage|Alliances|Baptême', 'Halloween|Déguisement|Carnaval',
      'Nouvel An|Minuit|Réveillon', 'Saint-Valentin|Cœurs|Anniversaire de mariage', 'Remise des diplômes|Toque|Fin d’année', 'Feu d’artifice|Ciel|Cierges magiques',
      '!Fête surprise|Secret|Enterrement de vie de garçon', 'Pâques|Œufs|Chasse aux œufs', 'Pique-nique|Nappe|Barbecue', 'Fête foraine|Manèges|Kermesse',
      'Défilé|Chars|Parade', 'Concert|Billets|Festival', 'Déménagement|Cartons|Travaux', '14 Juillet|Bal|Fête de la musique',
    ],
  },
  {
    id: 'countries', name: 'Pays', icon: '🌍', words: [
      'Japon|Sushi|Chine', 'Italie|Pâtes|Grèce', 'Mexique|Tacos|Colombie', 'France|Tour|Belgique',
      'Égypte|Pyramides|Maroc', 'Brésil|Samba|Argentine', 'Australie|Kangourous|Nouvelle-Zélande', 'Canada|Érable|États-Unis',
      'Inde|Épices|Thaïlande', 'Norvège|Fjords|Suède', 'Espagne|Sieste|Portugal', 'Royaume-Uni|Thé|Irlande',
      'Allemagne|Saucisses|Autriche', 'Suisse|Chocolat|Belgique', 'Russie|Froid|Ukraine', 'Kenya|Safari|Tanzanie',
    ],
  },
  {
    id: 'crime', name: 'Scène de crime', icon: '🔎', words: [
      'Empreinte digitale|Doigt|Empreinte de pas', 'Loupe|Agrandir|Jumelles', 'Alibi|Excuse|Témoin', 'Menottes|Poignets|Chaîne',
      'Suspect|Interrogatoire|Témoin', '!Poison|Fiole|Médicament', 'Coffre-fort|Combinaison|Coffre', '!Vol de bijoux|Diamant|Braquage de banque',
      'Déguisement|Moustache|Masque', 'Indice|Piste|Carte', 'Détective privé|Imperméable|Policier', 'Fuite|Voiture|Course-poursuite',
      '!Pickpocket|Poche|Voleur', 'Caméra de surveillance|Enregistrement|Alarme', 'Lettre anonyme|Découpages|Lettre', 'Procureur|Procès|Avocat',
    ],
  },
  {
    id: 'space', name: 'Espace', icon: '🚀', words: [
      'Astronaute|Combinaison|Cosmonaute', 'Lune|Cratères|Mars', 'Soleil|Chaleur|Étoile', 'Fusée|Compte à rebours|Navette',
      'Trou noir|Aspirer|Galaxie', 'Météorite|Impact|Comète', 'Saturne|Anneaux|Jupiter', 'Télescope|Lentille|Microscope',
      'Extraterrestre|Vert|Robot', 'Station spatiale|Orbite|Satellite', 'Éclipse|Ombre|Pleine lune', 'Constellation|Dessin|Étoile filante',
      'Gravité|Tomber|Apesanteur', 'Soucoupe volante|Lumières|Fusée', 'Voie lactée|Bras|Nébuleuse', 'Mars|Rouge|Vénus',
    ],
  },
  {
    id: 'ocean', name: 'Sous la mer', icon: '🐠', words: [
      'Baleine|Énorme|Orque', 'Méduse|Piqûre|Anémone', 'Étoile de mer|Bras|Oursin', 'Hippocampe|Queue|Poisson-clown',
      'Récif de corail|Couleurs|Algues', 'Épave|Coulé|Sous-marin', 'Tortue de mer|Carapace|Tortue', 'Crabe|Pinces|Homard',
      'Perle|Huître|Diamant', 'Plongeur|Bouteille|Tuba', 'Dauphin|Sauts|Marsouin', 'Requin-marteau|Tête|Espadon',
      'Calamar|Encre|Seiche', 'Ancre|Chaîne|Gouvernail', 'Poisson-globe|Gonfler|Poisson-clown', 'Phoque|Banquise|Otarie',
    ],
  },
  {
    id: 'games', name: 'Jeux et jouets', icon: '🎲', words: [
      'Échecs|Roi|Dames', 'Puzzle|Pièces|Rubik’s Cube', 'Poupée|Robes|Peluche', 'Cerf-volant|Vent|Ballon',
      'Dés|Chance|Roulette', 'Cache-cache|Compter|Chat perché', 'Cartes|Jeu de cartes|Uno', 'Jeu vidéo|Niveaux|Borne d’arcade',
      'Lego|Construire|Kapla', 'Yo-yo|Ficelle|Toupie', 'Balançoire|Parc|Toboggan', 'Corde à sauter|Sauter|Élastique',
      'Petits chevaux|Pions|Jeu de l’oie', 'Billes|Rouler|Osselets', 'Pistolet à eau|Mouiller|Bombes à eau', 'Trampoline|Rebondir|Château gonflable',
    ],
  },
  {
    id: 'fruitveg', name: 'Fruits et légumes', icon: '🍎', words: [
      'Banane|Jaune|Mangue', 'Fraise|Rouge|Framboise', 'Pastèque|Pépins|Melon', 'Carotte|Lapin|Panais',
      'Ananas|Hawaï|Noix de coco', 'Citron|Acide|Citron vert', 'Raisin|Grappe|Cerises', 'Brocoli|Arbre|Chou-fleur',
      'Pomme de terre|Purée|Patate douce', 'Tomate|Salade|Poivron rouge', 'Poireau|Soupe|Céleri', 'Oignon|Pleurer|Ail',
      'Orange|Jus|Clémentine', 'Citrouille|Halloween|Courgette', 'Maïs|Épi|Petits pois', 'Pêche|Duvet|Abricot',
    ],
  },
  {
    id: 'sweets', name: 'Sucreries et desserts', icon: '🍰', words: [
      'Gâteau|Bougies|Cupcake', 'Crème brûlée|Caramel|Flan', 'Biscuit|Croquant|Madeleine', 'Sucette|Bâton|Bonbon',
      'Barbe à papa|Fête foraine|Guimauve', 'Bonbons gélifiés|Oursons|Réglisse', 'Tiramisu|Café|Cheesecake', 'Beignet|Trou|Chouquette',
      'Bûche de Noël|Décembre|Galette des rois', 'Macaron|Coloré|Meringue', 'Glace au chocolat|Cornet|Esquimau', 'Brownie|Noix|Fondant au chocolat',
      'Riz au lait|Cannelle|Crème dessert', 'Chewing-gum|Bulles|Bonbon', 'Éclair|Pâte à choux|Religieuse', 'Mousse au chocolat|Légère|Crème au chocolat',
    ],
  },
  {
    id: 'science', name: 'Science', icon: '🔬', words: [
      'Microscope|Minuscule|Loupe', 'Aimant|Attirer|Boussole', 'Atome|Minuscule|Molécule', 'Dinosaure|Fossile|Mammouth',
      'Photosynthèse|Feuilles|Respiration', 'Électricité|Éclair|Pile', 'ADN|Gènes|Cellule', 'Laboratoire|Éprouvettes|Salle de classe',
      'Énergie solaire|Panneaux|Éolienne', 'Bactérie|Microbes|Virus', 'Squelette|Os|Crâne', 'Expérience|Hypothèse|Invention',
      'Thermomètre|Fièvre|Baromètre', 'Cerveau|Penser|Cœur', 'Ampoule|Idée|Lampe torche', 'Recyclage|Poubelle|Compost',
    ],
  },
  {
    id: 'history', name: 'Histoire', icon: '🏺', words: [
      'Pyramide|Pharaon|Sphinx', 'Mousquetaire|Épée|Bandit de grand chemin', 'Viking|Drakkar|Pirate', 'Momie|Bandelettes|Squelette',
      'Château fort|Remparts|Forteresse', 'Gladiateur|Arène|Légionnaire', 'Pirate|Bandeau|Corsaire', 'Homme des cavernes|Feu|Néandertalien',
      'Roi|Trône|Empereur', 'Napoléon|Bicorne|Louis XIV', 'Révolution française|Bastille|Guerre', 'Temple grec|Colonnes|Colisée',
      'Cléopâtre|Égypte|Néfertiti', 'Muraille de Chine|Longue|Mur d’Hadrien', 'Imprimerie|Livres|Machine à écrire', 'Jeanne d’Arc|Armure|Chevalier',
    ],
  },
  {
    id: 'spooky', name: 'Frissons', icon: '👻', words: [
      'Fantôme|Drap|Esprit', 'Zombie|Cerveaux|Momie', 'Sorcière|Balai|Sorcier', 'Tête de mort|Os|Squelette',
      'Chauve-souris|Grotte|Hibou', 'Toile d’araignée|Araignée|Filet', 'Cercueil|Boîte|Tombe', 'Loup-garou|Pleine lune|Vampire',
      'Bougie noire|Cire|Chandelier', 'Cimetière|Pierres tombales|Église', 'Clown maléfique|Ballon rouge|Poupée possédée', 'Manoir hanté|Grincements|Château',
      'Chat noir|Malchance|Corbeau', 'Chaudron|Bulles|Potion', 'Ouija|Esprits|Boule de cristal', 'Frankenstein|Boulons|Monstre',
    ],
  },
  {
    id: 'hobbies', name: 'Loisirs', icon: '🎨', words: [
      'Peinture|Pinceau|Dessin', 'Cuisine|Recette|Pâtisserie', 'Jardinage|Plantes|Potager', 'Lecture|Livre|Écriture',
      'Modélisme|Maquette|Puzzle 3D', 'Photographie|Objectif|Vidéo', 'Danse|Rythme|Chant', 'Couture|Aiguille|Tricot',
      'Randonnée|Sac à dos|Escalade', 'Yoga|Tapis|Méditation', 'Jeux vidéo|Manette|Jeux de société', 'Philatélie|Album|Numismatique',
      'Puzzles|Pièces|Mots croisés', 'Escape game|Énigmes|Chasse au trésor', 'Origami|Papier|Bricolage', 'Scrapbooking|Collage|Calligraphie',
    ],
  },
  {
    id: 'date', adult: true, name: 'Soirée en amoureux', icon: '💋', words: [
      'Premier rendez-vous|Trac|Rendez-vous à l’aveugle', 'Dîner aux chandelles|Romantique|Pique-nique', 'Bouquet de fleurs|Roses|Chocolats', 'Rendez-vous à l’aveugle|Surprise|Appli de rencontre',
      'Baiser|Lèvres|Câlin', 'Lune de miel|Voyage|Escapade', 'Ex|Passé|Crush', 'Draguer|Sourire|Phrase d’accroche',
      'Ghosting|Disparaître|Vu', 'Jalousie|Regard|Insécurité', 'Lingerie|Dentelle|Pyjama', 'Message coquin|Téléphone|Photo',
      'Speed dating|Chrono|Rendez-vous à l’aveugle', 'Demande en mariage|Bague|Mariage', 'Enterrement de vie de garçon|Déguisements|Anniversaire', 'Rupture|Larmes|Dispute',
    ],
  },
  {
    id: 'party', adult: true, name: 'Soirée entre amis', icon: '🍻', words: [
      'Gueule de bois|Lendemain|Mal de tête', 'Shot|Cul sec|Cocktail', 'Boîte de nuit|Piste|Bar', 'Apéro|Chips|Soirée à la maison',
      'Photomaton|Accessoires|Selfie', 'Kebab|Fin de soirée|Pizza', 'Videur|Liste|Vestiaire', 'Jeu à boire|Règles|Je n’ai jamais',
      'Open bar|Bracelet|Happy hour', 'After|Lever du soleil|Soirée à la maison', 'Taxi du retour|Nuit|Bus de nuit', 'Mojito|Menthe|Spritz',
      'Soirée déguisée|Perruque|Carnaval', 'Piste de danse|Lumières|Scène', 'Toast|Verres|Discours', 'Enterrement de vie de jeune fille|Écharpe|Anniversaire',
    ],
  },
  {
    id: 'awkward', adult: true, name: 'Moments gênants', icon: '😳', words: [
      'Braguette ouverte|Fermeture éclair|Étiquette qui dépasse', 'Message au mauvais destinataire|Envoyer|Appel par erreur', 'Silence gênant|Grillons|Pause', 'Pris en flagrant délit de mensonge|Excuse|Pris en train d’espionner',
      'Ventre qui gargouille|Faim|Hoquet', 'Saluer un inconnu|Main|Câlin raté', 'Oublier un prénom|Visage|Oublier un anniversaire', 'Rencontrer les beaux-parents|Dîner|Premier rendez-vous',
      'Tomber en public|Sol|Trébucher', 'Persil entre les dents|Miroir|Tache sur la chemise', 'Visio avec la caméra allumée|Pyjama|Micro ouvert', 'Croiser son ex|Supermarché|Croiser son patron',
      'Pet silencieux|Odeur|Rot', 'Montrer des photos par erreur|Galerie|Capture d’écran', 'Liker une vieille photo|Espionner|Suivre par erreur', 'Appeler la prof maman|Classe|Appeler son patron papa',
    ],
  },
  {
    id: 'guilty', adult: true, name: 'Plaisirs coupables', icon: '😈', words: [
      'Téléréalité|Drame|Feuilleton', 'Malbouffe|Gras|Livraison à domicile', 'Marathon de séries|Canapé|Saga de films', 'Potins|Secret|Rumeur',
      'Sieste de trois heures|Canapé|Grasse matinée', 'Achats compulsifs|Panier|Soldes', 'Espionner sur les réseaux|Profil|Chercher son ex', 'Chanter sous la douche|Shampooing|Karaoké',
      'Pizza froide au petit-déj|Restes|Céréales au dîner', 'Glace à même le pot|Cuillère|Nutella à la cuillère', 'Chanson honteuse|En boucle|Tube de l’été', 'Roman à l’eau de rose|Couverture|Comédie romantique',
      'Téléphone au lit|Écran|Scroll infini', 'Sécher la salle de sport|Excuse|Craquer pendant un régime', 'Prendre des selfies|Filtre|Poser', 'Lire son horoscope|Signe|Tarot',
    ],
  },
];

export const CATEGORIES = parseBank(RAW);
