# Journal de bord

Journal tenu par l'équipe, une entrée par bloc de cours, rédigée à la fin du bloc.

---

## 24 août 2026

- **Présences** : Alexander, Hsiao Shan
- **Avancement** : Formation de l'équipe (Lina, Alexander, Karel, Hsiao Shan). Piste principale retenue : réservation de locaux d'étude au cégep, avec 1-2 idées de secours explorées (covoiturage entre étudiants, tournois amateurs, troc de matériel).
- **Blocage** : Aucun noté.
- **Décisions** : Réservation de locaux choisie comme piste à présenter au point de contrôle du 27 août, avec pistes de secours en renfort.

---

## 27 août 2026

- **Présences** : Alexander, Karel, Hsiao Shan
- **Avancement** : Présentation de l'idée « réservation de locaux » au point de contrôle 1. Le professeur juge la direction pas assez poussée techniquement (trop proche d'un CRUD simple) et oriente l'équipe vers un projet avec un enjeu de concurrence plus fort — d'où le choix du projet de réservation de sièges de cinéma/théâtre.
- **Blocage** : L'idée initiale (réservation de locaux) manquait de logique métier et de véritable point de concurrence aux yeux du professeur.
- **Décisions** : Pivot vers le projet de réservation de sièges de cinéma/théâtre, sur suggestion du professeur.

---

## 31 août 2026

- **Présences** : Lina
- **Avancement** : Structure initiale du projet posée (Lina). Ébauche du backlog avec ses catégories `should` / `could` / `won't`.
- **Blocage** : Aucun noté.
- **Décisions** : Le backlog est organisé selon la méthode MoSCoW (must/should/could/won't) pour distinguer dès le départ ce qui est négociable du cœur du projet.

---

## 3 septembre 2026

- **Présences** : Alexander, Karel, Hsiao Shan, Lina
- **Avancement** : Depuis le dernier bloc — première version de `03-conception.md` rédigée par Alexander (modèle de données avec l'entité pivot `PLACE_SEANCE`, routes principales, événements Socket.IO); rédaction de `01-vision.md` et `06-risques.md` par Karel; clarification des épiques du backlog par Lina.
- **Blocage** : Aucun noté.
- **Décisions** :
  - Verrouillage pessimiste (`SELECT ... FOR UPDATE`) choisi pour empêcher la double réservation d'une place (D1).
  - PostgreSQL retenu comme base de données : support natif du verrouillage de ligne, cohérent avec D1 (D2).
  - Socket.IO retenu pour le temps réel : le concept de *room* correspond directement au besoin de diffuser les changements par séance (D3).
  - Les 5 risques principaux du projet sont identifiés, avec un accent sur la réservation simultanée (risque 1) et la difficulté technique du temps réel (risque 3), cohérent avec D1 et D3.

---

## 10 septembre 2026

- **Présences** : Alexander
- **Avancement** : Depuis le dernier bloc — rédaction de `04-sprints.md` (objectifs et capacité des 3 sprints, récits détaillés, ordre d'abandon) et finalisation de `05-equipe.md` (rituels, définition de « terminé », conventions de branches et de commits) par Hsiao Shan. Rédaction du journal de bord et finalisation de la soumission.
- **Blocage** : Aucun noté.
- **Décisions** : Engagement du sprint 1 fixé à 15 points, après correction du biais d'optimisme (-30 % sur une première estimation de 20 points). Rôle de Scrum Master fixé en rotation — Alexander au sprint 1,  Karel au sprint 2, Lina au sprint 3.

--- 

## 17 septembre 2026

- **Présences** : Alexander, Lina, Hsiao Shan, Karel
- **Avancement** : 
- **Blocage** : Aucun noté.
- **Décisions** : 



## 21 septembre 2026

- **Présences** : Lina, Alexander, Karel, Hsiao Shan
- **Avancement** : Mêlée de 10 minutes sur l’état du projet. Chaque membre a fait le point sur ses tâches et sur les récits qu’il doit mener. La base de données a été revue et les règles d’intégrité ont été renforcées. Création du dashboard et de la création de séance.
- **Blocage** : Incohérence de la conception de la base de données, notamment sur l’unicité des places par séance, les tables de jointure de réservation, la cohérence salle/place/séance et la gestion de l’annulation sans perdre une place définitivement.
- **Décisions** :
  - Correction de la table `place_seance` avec `UNIQUE (place_id, seance_id)` pour éviter les doublons.
  - Correction de `reservation_place` avec une clé composite et un index unique partiel `WHERE active` pour permettre l’annulation sans bloquer définitivement la place.
  - Ajout de la cohérence salle/place/séance via les clés composites et les contraintes de relation.
  - Vérification stricte du statut de retenue avec `CHECK` pour empêcher les états incohérents.
  - Revue de la structure finale de la base avec PostgreSQL pour aligner le design avec les exigences de concurrence, d’annulation et de temps réel.
    
## 28 septembre 2026

- **Présences** : Lina, Alexander, Karel, Hsiao Shan
- **Avancement** : la migration vers le nouveau stack React/TypeScript et Express, à la séparation des pages et services, à la page de programmation et au nettoyage de l’ancienne structure. Ces changements soutiennent les récits de consultation, création et réservation (#2, #3, #4, #5 et #7), et aussi lier les pages de connexion avec le plan des salles
- 
- **Blocage** : L’ancienne structure séparait le backend et les pages statiques d’authentification du nouveau stack.
- **Décision** : Regrouper le fonctionnement autour du stack utilisé par l’application afin que les pages et l’API travaillent avec la même base et le même serveur.

- **Avancement (Alexander)** : récit #1 (inscription et connexion) sur l'ancienne structure, PR #28 fusionnée. Lina a restructuré la pile le même jour (React, TypeScript, Vite, Express).
- **Blocage (Alexander)** : le backend du récit #1 doit être refait sur la nouvelle structure.
- **Décision (Alexander)** : `bcryptjs` plutôt que `bcrypt`, pour éviter les problèmes de compilation dans l'image Alpine.


## 1er octobre 2026

- **Présences** : Lina
- **Avancement** : relier la connexion à l’application, ajouté l’accès à la connexion depuis l’accueil, traité le cas d’un utilisateur non connecté qui choisit une place et rendu le seed des séances de démonstration relançable lorsque les séances existantes sont passées (#1, #2; accès gestionnaire associé à #3). Gérer les merge conflicts pour le dashboard et createsession.
- **Blocage** : Les séances de démonstration pouvaient rester dans la base persistante tout en étant toutes passées, laissant l’accueil sans séance.
- **Décision** : Recréer une programmation de démonstration lorsqu’il ne reste aucune séance ouverte à venir, sans effacer les comptes, réservations ni anciennes séances.

- **Avancement (Alexander)** : récit #1 refait sur la nouvelle structure (PR #32); Docker et CI sur la nouvelle pile, ancien backend supprimé (PR #33); correction du README (PR #34). Le 1er octobre : 7 tests d'intégration de l'authentification avec `node:test`, la CI lance maintenant `npm test` (PR #41); section « Ce qui est simulé » du README (PR #38); mentions « simulé » à l'écran (PR #39); comptes de démonstration (PR #42); route `/gestion` qui manquait dans `App.tsx` (PR #43). Comme Scrum Master, j'ai trouvé la cause de la CI rouge de la PR #35 de Karel (erreur de syntaxe dans une requête SQL de `server/index.ts`); il l'a corrigée lui-même.
- **Blocage (Alexander)** : la concurrence (D1) n'est pas implémentée : pas de `FOR UPDATE` sur « retenir » et « réserver » (#5, #7), et aucun test sur ces récits. La route `/gestion` manquait, ce qui menait à une page 404 après la création d'une séance.
- **Décisions (Alexander)** :
  - Règle pour la PR #35 : description, CI verte et approbation avant 22 h, sinon reportée au sprint 2.
  - Les tests lancent `server/index.ts` comme un vrai processus sur un port libre, au lieu de séparer `app.ts`, parce que la PR #35 modifiait déjà ce fichier. C'est moins fidèle au cours, à refaire au sprint 2.
  - Test d'inscription vérifié : il devient rouge quand on retire le hachage du mot de passe.
  - « Réservation sécurisée » remplacé à l'écran par une mention honnête parce que la concurrence n'est pas gérée.
  - Comptes de démo publics dans `docker-compose.yml`, à remplacer avant tout déploiement.
  - Correction de la concurrence reportée au sprint 2 et notée dans `06-risques.md`.

# 8 octobre 2026

- **Présences** : Lina, Alexander, Karel, Hsiao Shan
- **Avancement** : Revue le web et repartir des taches du Sprint 2. Correction de la gestion (dashboard et createsession)
- **Blocage** : Dashboard
- **Décision** : Karel s'occupera de gérer le problème du dashboard

- **Avancement (Alexander)** : revue du sprint 1 à partir d'un clone neuf de l'étiquette `alpha-v1`; l'application démarre sur http://localhost:3000. Deux défauts vus : le dashboard (Karel) et le premier siège libre qui ne se laisse pas retenir (à régler). Le prof donne jusqu'au 9 octobre pour une étiquette `alpha-v2`.
- **Décision (Alexander)** : ajouter avant `alpha-v2` le README des tests, le retrait de `dist/` et les documents du sprint 1 chacun dans sa PR.

*Les lignes marquées (Alexander) ont été ajoutées le 9 octobre à partir de l'historique Git.*

# 19 octobre 2026 — Point de contrôle 1

- **Présences** : Alexander et Hsiao Shan
- **Avancement (Alexander)** : j'ai pris le récit #10 (bloquer des places). Route `bloquer` faite, et j'ai corrigé `retenir`, qui laissait retenir une place bloquée.
- **Avancement (Karel)** : Aucun avancement dans github. Revérification des fonctionnalités développés au sprint 1
- **Blocage (Alexander)** : `npm run dev` joint pas PostgreSQL (le `db` du compose publie pas de port). Je passe par `docker compose up --build`.
- **Décisions (Alexander)** : bloquer change `etat`, jamais `zone`, pour pouvoir débloquer après. Seule une place `libre` peut être bloquée, sinon 409. Je réutilise `requireManager`.
- **Prof** : il veut qu'on s'entende sur le changement de la rétro du sprint 1 et sur la vélocité. Bilan sprint 1 : 5 points sur 34. Le tableau du sprint 2 additionne 27 mais affiche 19.

# 23 au 25 octobre 2026

- **Avancement (Alexander)** : route `debloquer` (23), 9 tests dans `blocage.test.ts` (24), écran du gestionnaire : un clic sur une place la bloque ou la débloque (25). PR #50 fusionnée dans la nuit du 25 au 26.
- **Blocage (Alexander)** : le test de capacité était rouge (72 au lieu de 71) : la capacité comptait encore les places bloquées. Corrigé.
- **Coordination (Alexander)** : le 24, message à l'équipe : la connexion GitHub a pas de responsable, il faut un récit fusionné et testé pour le point de contrôle 2, et la planif du sprint 2 est à compléter. Karel dit qu'il fait ces deux récits.

# 26 octobre 2026 — Point de contrôle 2

- **Présences** : Alexander, Hsiao Shan et Lina
- **Avancement (Alexander)** : fusionné la #52 (connexion GitHub, Lina) et corrigé le bogue « retenue expirée » que le prof avait vu au sprint 1 (PR #53, une ligne).
- **Avancement (Karel)** : Début du dévoleppement des fonctionnalités. (Oublie de commit dans ma branche)
- **Point de contrôle 2** : moyen. Le prof a pas pu tester la connexion GitHub (pas de `.env` OAuth sur la machine de démo). Il la veut pour la démo de jeudi.
- **Blocage (Alexander)** : `.env.example` mettait le callback sur le port 4000, mais Docker est sur 3000. J'avais aussi collé deux fois le nom de la variable dans mon `.env` : « erreur serveur ». Corrigé, la connexion GitHub marche en local.
- **Décisions (Alexander)** : envoyer le `.env` complet au prof sur MIO avant jeudi 23 h 59. Mettre le callback sur 3000 dans `.env.example` et sortir `dist/` de Git (PR de ménage).

*Les entrées du 19 au 25 octobre ont été écrites le 26 octobre à partir de l'historique Git.*
## 16 octobre 2026

- **Avancement** : synchronisation du plan de salle en temps réel et ajustement du compte à rebours des retenues.

## 26 octobre 2026

- **Présences** : Lina, Alexander, Hsiao Shan
- **Avancement (Lina)** : PR #51 — transactions PostgreSQL et verrous `FOR UPDATE` pour retenir/confirmer les places; annulation avant séance; diffusion Socket.IO des changements; envoi SMTP du billet après confirmation.
- **Avancement (Lina)** : tests d'intégration des réservations, annulations, courriels et événements Socket.IO; configuration SMTP documentée.
- **Blocage (Lina)** : valider l'envoi de billets sans dépendre d'un compte Gmail, de ses identifiants SMTP et de l'envoi de vrais courriels.
- **Décision (Lina)** : utiliser un serveur SMTP de test (Mailpit) en développement plutôt que Gmail SMTP; cela concerne la livraison des courriels, et non l'authentification des utilisateurs (GitHub OAuth).
- **Avancement (Lina)** : PR #52 — authentification GitHub OAuth, état anti-CSRF, vérification du courriel et interface de connexion.
- **Avancement (Karel)** : Fonctionnalité de paiement et de filtrage de billets à venir et passés
- **Avancement (Hsiao Shan)** : Voir l'état des places

## Jeudi 29 octobre 2026

- **Présences** : Alexander et Hsiao Shan
- **Avancement (Karel)** : Révision de mes fonctionnalités après l'ajout des fonctionnalités des autres
- **Avancement (Lina)** : avant la séance, le 28 octobre, fusion de `main` et ajout du lien Mailpit à la confirmation d'envoi du billet; la notification reste visible 60 secondes.
- **Blocage (Lina)** : après une réservation, il n'était pas évident où consulter le courriel capturé par Mailpit.
- **Résolution (Lina)** : ajouter à la confirmation un lien direct vers la boîte Mailpit locale et garder cette notification visible pendant 60 secondes.
- **Blocage (Lina)** : si le serveur SMTP échoue, l'envoi du billet ne doit pas faire échouer une réservation déjà confirmée.
- **Résolution (Lina)** : conserver la réservation confirmée, indiquer que le courriel n'a pas été envoyé et tester ce cas d'échec.
- **Avancement (Lina)** : le 29 octobre, réorganisation du journal pour consigner les changements par date, avec des résumés techniques concis.
- **Avancement (Alexander)** : récit #10 (bloquer des places) — route `bloquer` réalisée; correction de `retenir`, qui permettait auparavant de retenir une place bloquée.
- **Blocage (Alexander)** : `npm run dev` ne rejoint pas PostgreSQL, car le service `db` de Compose ne publie pas de port. Pour le développement, démarrer l'ensemble avec `docker compose up --build`.
- **Décisions (Alexander)** : le blocage modifie `etat`, jamais `zone`, afin de permettre le déblocage; seule une place `libre` peut être bloquée, sinon la route répond 409. La route réutilise `requireManager`.
- **Revue — bilan et points à aligner** :
  - Le sprint 1 a livré 5 points sur 34 engagés. La vélocité mesurée est donc de 5 points; elle ne doit pas être confondue avec les 34 points planifiés.
  - Le tableau du sprint 2 totalise 27 points d'après les récits détaillés, alors que son total affiché est 19. Il faut convenir si le périmètre reste à 19 points (et retirer ou réestimer 8 points) ou si le total et l'engagement sont portés à 27.
  - **À valider en équipe** : mettre à jour la rétrospective du sprint 1 pour distinguer explicitement les points engagés, les points terminés et la vélocité mesurée, puis décider comment cette vélocité influence l'engagement du sprint 2. Aucun changement de périmètre ni de total n'est considéré comme convenu avant cet échange.
- **Avancement (Hsiao Shan)** : Validation des billets à l'entrée de la salle
- **Avancement (Alexander)** : clone neuf de `main` testé de bout en bout : connexion GitHub (nouveau compte = `spectateur`), déconnexion, cycle de réservation avec le compte gestionnaire de démo, accès spectateur refusé sur `/gestion/seances/nouvelle`.
- **Avancement (Alexander)** : test manuel de la #11 (validation des billets, Hsiao Shan) sur un clone neuf : QR sur le billet, validation, billet déjà utilisé, code inconnu, billet annulé, accès spectateur refusé. Tout passe.
- **Avancement (Alexander)** : `.env` complet envoyé au prof sur MIO, avec un `JWT_SECRET` neuf et un secret OAuth régénéré.
- **Blocage (Alexander)** : la #11 est arrivée directement sur `main` (4 commits, sans PR ni revue) et la route `validation-billet` n'a aucun test automatisé dans `server/test/`.
- **Décisions (Alexander)** : la #11 est revue par un test manuel sur clone neuf, faute de PR. Elle respecte la définition de terminé seulement quand la route aura son test.

## Mercredi 5 novembre 2026

- **Présences** : Lina
- **Avancement (Lina)** : PR #67 : gabarits de plans de salle inspirés de vraies salles de Montréal (Banque Scotia IMAX, Quartier Latin, Beaubien, Cinéma du Parc, Théâtre St-Denis, Wilfrid-Pelletier) dans l'assistant de création de séance. Nouvelle zone `vide` pour les allées et les rangs incurvés : contrairement à `bloque`, aucune place n'est créée en base et la forme réelle de la salle est reconstituée côté client à partir des numéros de sièges manquants. Le plan de réservation affiche maintenant les zones tarifaires (VIP, standard, économique) avec une légende des prix.
- **Blocage (Lina)** : le total affiché au client était codé en dur à 14,50 $ par place alors que le serveur facturait déjà le vrai prix de chaque place (`place_seance.prix`), donc le montant du billet ne correspondait pas à ce que l'utilisateur voyait avant de payer.
- **Résolution (Lina)** : le total, les pastilles de sièges choisis et le modal de paiement utilisent maintenant le prix réel de chaque place. Les 23 tests serveur passent; vérifié aussi qu'un plan entièrement vide est refusé (400) et que la capacité exclut les cellules vides.
- **Planification du sprint 3 (en cours)** : revue des récits restants (#12 modifier/annuler une séance vendue, #13 remplissage en direct, #14 confier le rôle de gestionnaire, #15 tarifs réduits, #18 export CSV). Discussion amorcée sur les récits à enlever ou à prioriser selon la vélocité mesurée; l'ordre d'abandon prévu (#18, puis #15) reste le point de départ. **À valider en équipe** à la prochaine séance, puisque je suis seule aujourd'hui.
- **Pistes d'amélioration (flow utilisateur)** : à revoir en équipe : le parcours d'un spectateur non connecté qui choisit une place (redirection connexion puis retour à la séance), la clarté du récapitulatif avant paiement maintenant que les prix varient par zone, et la découverte des séances (filtres de l'affiche).
- **Pistes d'amélioration (sécurité)** : à revoir en équipe : le `JWT_SECRET` par défaut (« changez-cette-cle ») et les comptes de démonstration publics dans `docker-compose.yml` déjà notés au sprint 1, l'absence de limite de tentatives de connexion, et la validation des entrées côté serveur (notamment le plan de salle reçu par `POST /api/seances`).

## Lundi 16 novembre 2026

- **Présences** : Lina, Alexander
- **Avancement** :
  - Fusion de la PR #67 : gabarits de plans de salle, avec affichage des zones et des prix au moment de la réservation.
  - Tri des issues pour le sprint 3. Trois nouvelles issues créées : #69 (données réelles autorisées et conservation des données dans le volume Docker), #70 (assistance après cinq minutes d'inactivité et suggestions de séances) et #71 (données structurées JSON-LD, description ouverte de l'API des séances et hébergement sur Azure). Les issues qui n'étaient plus pertinentes ont été supprimées.
  - `02-backlog.md` : la liste en texte libre du reste du backlog devient un tableau « Autres récits et travaux » avec la priorité, le sprint prévu et les points. #17 (courriel avec le billet) est marqué fait au sprint 2. #15 précise le tarif étudiant et #18 l'export des places vendues. Les éléments `won't` (#21, #22, #23) sont regroupés sous « Hors portée ».
  - `04-sprints.md` : le sprint 3 reprend #16, #19, #20, #69, #70 et #71, en plus de #12, #13, #14, #15 et #18. Ajout d'une section « Détails des travaux prévus » pour chaque récit et réécriture de l'incrément visé (application déployée sur Azure, séances découvrables, données persistantes).
  - `01-vision.md` : ajout des fonctionnalités prévues au sprint 3 pour le gestionnaire. Azure est désormais la cible de déploiement, au lieu de « à déterminer ».
  - `03-conception.md` : précisions sur l'assistance après cinq minutes d'inactivité et sur l'interopérabilité (JSON-LD, API ouverte), qui restent à concevoir.
  - `06-risques.md` : nouvelle section « Risques à suivre au sprint 3 » (charge accrue par rapport à la vélocité, modification d'une séance déjà vendue ou d'un tarif, données personnelles et codes étudiants, perte de données ou fuite de secrets lors du déploiement Azure).
- **Blocage** : #16 était prévu au sprint 2, mais seul le filtre par genre a été réalisé. Les nouveaux travaux (#19, #20, #69, #70, #71) et le complément de #16 ne sont pas encore estimés : les 24 points du sprint 3 ne représentent donc pas toute la charge.
- **Décisions** :
  - Le complément de #16 (filtres par salle, ville et date) est reporté au sprint 3.
  - Si la capacité manque au sprint 3, on abandonne d'abord #20 et #19, puis les autres ajouts selon leur priorité. #18 et #15 sont retirés avant tout `must`. Le déploiement en ligne et #12 restent prioritaires.
  - Estimer les nouvelles issues et réviser l'engagement du sprint 3 en fonction de la vélocité mesurée.

## Jeudi 19 novembre 2026

_Entrée écrite après coup le 10 décembre (oubliée le jour du bloc), à partir de l'historique GitHub._

- **Présences** : Lina, Karel, Hsiao Shan, Alexander
- **Avancement (Alexander)** : #69 (données réelles), PR #72 : `seed()` sorti de `server/index.ts` dans `server/db/seed.ts`, vrais films et salles de Montréal, séances fictives annoncées dans la bannière et le README. PR sortie du brouillon, revue demandée à Lina.
- **Avancement (Alexander)** : fusion de la PR #68 (journal du 5 novembre).
- **Avancement (Hsiao Shan)** : ajout d'un mode de placement libre dans l'assistant de création de séance. Le gestionnaire peut désormais cliquer ou glisser la souris sur un canevas pour placer chaque siège à une position arbitraire, puis choisir sa zone tarifaire ou l'effacer. La peinture par glissement est aussi disponible dans le mode grille, afin d'accélérer la construction de plans réguliers ou irréguliers. Les positions normalisées sont enregistrées avec chaque place et reproduites sur le plan de réservation du spectateur.
- **Avancement (Karel)** : Travail sur le Dashboard du gestionnaire et amélioration de l'affichage des séances et des réservations.
- **Avancement (Karel)** : Analyse des modifications nécessaires pour permettre à un gestionnaire de modifier une séance déjà créée.
- **Décision (Karel)** : Conserver la structure et le style existants du Dashboard pour intégrer les nouvelles fonctionnalités.
- **Blocage (Hsiao Shan)** : les placements libres doivent rester simples à sauvegarder tout en étant compatibles avec les plans encore stockés sous forme de grille.
- **Décision (Alexander)** : sortir `seed()` dans son propre fichier pour alléger `server/index.ts`, qui contenait toute la logique du serveur.
- **Décision (Hsiao Shan)** : conserver le format de grille existant pour les salles actuelles et ajouter un tableau optionnel `planLibre` lors de la création. Les coordonnées en pourcentage sont enregistrées dans `place.position_x` et `place.position_y`, ce qui permet un affichage libre sans modifier les routes de réservation existantes.
- **Avancement (Lina)** : #16 (filtres de l'affiche), filtres par date et par salle sur la page Programme, qui se combinent avec le filtre par genre déjà en place. PR #73 ouverte.
- **Avancement (Lina)** : entrée du journal du 16 novembre et planification du sprint 3 dans `04-sprints.md` et `06-risques.md`.

## Jeudi 26 novembre 2026

_Entrée écrite après coup le 10 décembre (oubliée le jour du bloc), à partir de l'historique GitHub._

- **Présences** : Lina, Karel, Hsiao Shan, Alexander
- **Avancement (Alexander)** : revue et fusion de la PR #73 de Lina (#16, filtres par date et salle), avec 3 choses à corriger : le compteur « SÉANCES », le plan du sprint 3 dans `04-sprints.md` et un commit sans numéro de ticket.
- **Avancement (Alexander)** : #69, PR #72 mise à jour avec `main` (conflit de bannière réglé). PR #74 (programme sur 7 jours, #69) fusionnée après la revue de Lina.
- **Avancement (Karel)** : Développement de la fonctionnalité de modification des séances, permettant de changer la date et l'heure d'une représentation.
- **Avancement (Karel)** : Ajout d'une page de modification et du système de notification par courriel pour informer les clients ayant déjà réservé.
- **Blocage (Karel)** : Ajustements nécessaires entre le frontend, les routes API et la base de données pour assurer le bon fonctionnement des modifications.
- **Décision (Alexander)** : repousser la fin des séances du seed au 5 janvier, pour que le programme sur 7 jours reste plein jusqu'à la fin du cours.
- **Avancement (Lina)** : PR #73, corrections demandées à la revue d'Alexander : le compteur « SÉANCES » compte maintenant les séances filtrées, #16 précise « salle et date » dans `02-backlog.md` et le plan du sprint 3 est mis à jour. PR fusionnée par Alexander.
- **Avancement (Lina)** : récit #14 retiré du sprint 3 dans `04-sprints.md`.
- **Avancement (Lina)** : revue et fusion de la PR #74 d'Alexander (#69, programme sur 7 jours).
- **Avancement (Hsiao Shan)** : Travaille sur le recit #85.

## Jeudi 3 décembre 2026

_Entrée écrite après coup le 10 décembre (oubliée le jour du bloc), à partir de l'historique GitHub._

- **Présences** : Lina, Karel, Hsiao Shan, Alexander
- **Avancement (Alexander)** : #71, le site est en ligne sur une VM Azure depuis le 2 décembre au soir (Docker Compose, HTTPS avec Caddy) : connexion GitHub, réservation en direct et données gardées après un redémarrage. PR #79 ouverte, revue demandée à Karel.
- **Avancement (Alexander)** : #69, PR #72 fusionnée après la revue de Lina.
- **Blocage (Alexander, #72)** : à la revue, Lina voulait que la mise à jour d'une base existante garde les réservations.
- **Résolution (Alexander)** : les séances de l'ancien seed sont fermées au lieu d'être supprimées, avec un test.
- **Avancement (Alexander)** : revue de la PR #75 de Lina avec des changements demandés : conflit dans `ProgrammePage.tsx`, sous-total à 21 et non 24, capacité d'environ 15 points selon la formule de l'énoncé.
- **Décision (Alexander)** : Alexander prend la présence (#80), parce que c'est une exigence obligatoire de la version finale et que personne ne l'avait. Issue #80 créée le jour même.
- **Avancement (Karel)** : Finalisation et vérification de la fonctionnalité de modification des séances et des notifications envoyées aux clients.
- **Avancement (Karel)** : Amélioration du Dashboard avec une actualisation automatique des statistiques toutes les 10 secondes.
- **Avancement (Karel)** : Ajustement du calcul du taux de remplissage pour prendre en compte uniquement les séances ouvertes et à venir.
- **Avancement (Lina)** : revue de la PR #72 d'Alexander (#69). Lina a demandé que la mise à jour d'une base existante garde les réservations. Fusionnée après la correction.
- **Avancement (Lina)** : PR #75, suite à la revue d'Alexander : conflit avec `main` réglé, sous-total du sprint 3 corrigé (21 et non 24) et plan du sprint aligné sur la capacité dans `04-sprints.md`, `02-backlog.md` et `03-conception.md`.
- **Avancement (Lina)** : branche de la PR #66 de Karel mise à jour avec `main`.
- **Avancement (Hsiao Shan)** : Revue PR #82 de Karel avec des changements demandés.
- **Avancement (Hsiao Shan)** : En attente de la revue des PR #77 et #85.


## Jeudi 10 décembre 2026

- **Présences** : Lina, Karel, Alexander
- **Avancement (Alexander)** : #80 (présence), PR #87 ouverte le 8 déc. : le nombre de personnes qui consultent une séance s'affiche, il redescend quand quelqu'un part et un identifiant de séance invalide est refusé, avec des tests. En attente d'une revue.
- **Avancement (Alexander)** : #71, VM mise à jour avec `main` le 9 déc. : le vrai programme est en ligne et le billet de test du 3 déc. est resté.
- **Avancement (Alexander)** : revue de la PR #84 de Lina (#15, réduction étudiante), approuvée le 9 déc. Revue de la PR #86 de Karel (#18, export CSV) aujourd'hui, avec des changements demandés : un test, un conflit à régler et la colonne en € à mettre en $.
- **Avancement (Alexander)** : PR #90, fusionnée par Karel : abandon du JSON-LD noté dans `03-conception.md`, `02-backlog.md` et `04-sprints.md`, et entrées de journal manquantes. Ligne du sprint 3 d'Alexander ajoutée dans `05-equipe.md`.
- **Avancement (Alexander)** : le prof a demandé de continuer le sprint et de commencer l'oral de lundi. PowerPoint vierge créé et partagé à l'équipe.
- **Blocage (Alexander)** : l'ordinateur de Lina ne marche plus, alors elle ne peut pas relire la #87.
- **Décision (Alexander)** : la #87 sera relue par Karel ou Hsiao Shan, le premier libre, parce que la présence est une exigence obligatoire et qu'il faut encore la tester sur le site en ligne après la fusion.
- **Décision (équipe)** : le JSON-LD de #71 est abandonné, parce que ce n'est pas une exigence de la version finale et qu'avec une capacité d'environ 15 points on a gardé le temps pour le site en ligne, la présence et les tests.
- **Avancement (Lina)** : le 7 déc., fusion de la PR #75 : capacité du sprint 3 calculée selon la formule de l'énoncé (environ 15 points) et #14 noté hors sprint 3. Revue et fusion de la PR #79 d'Alexander (#71, déploiement Azure).
- **Avancement (Lina)** : #15 (réduction étudiante), PR #84 ouverte le 7 déc. Aujourd'hui, suite à la revue d'Alexander, le matricule doit avoir 7 chiffres, avec ou sans « e » (ex. 1234567 ou e1234567). Sinon la réservation est refusée et la page affiche une erreur. Test ajouté et critère d'acceptation mis à jour dans `01-vision.md`.
- **Blocage (Lina, #84)** : conflit avec `main` dans `DashboardPage.tsx` après la fusion de la #82 de Karel : les deux PR ajoutaient une colonne au tableau des séances.
- **Résolution (Lina)** : les deux colonnes sont gardées (RÉDUCTION ÉTUDIANTE puis ACTIONS). La #84 a été fusionnée par Alexander après la CI verte.
- **Résolution (Lina)** : la PR #87 d'Alexander (#80, présence) a finalement été relue par Lina le jour même : testée avec 2 connexions et des identifiants invalides, puis approuvée et fusionnée.
- **Avancement (Lina)** : revue de la PR #77 de Hsiao Shan (#20, plan de salle au glisser-déposer) avec des changements demandés.
- **Avancement (Hsiao Shan)** : Revue PR #82 de Karel avec des changements demandés
- **Avancement (Hsiao Shan,#85)** : Corriger le blocage côté serveur.
- **Avancement (Hsiao Shan,#85)** : Corriger le blocage de côté serveur.
- **Blocage (Hsiao Shan, #77)** : un merge de `main` dans `hsiaoshan` avait remplacé `server/index.ts`, ce qui effaçait le code serveur du plan libre et celui de la #85. La création d'une séance en placement libre répondait 400.
- **Avancement (Karel)** : Développement de l'exportation des places vendues en fichier CSV, accessible aux gestionnaires depuis le Dashboard.
- **Avancement (Karel)** : Ajout des tests pour vérifier qu'un gestionnaire peut exporter les ventes et qu'un spectateur ne possède pas les permissions nécessaires.
- **Blocage (Karel)** : Résolution des conflits Git entre la branche fichier-csv et main dans DashboardPage.tsx.
- **Avancement (Karel)** : Correction de la devise utilisée dans le fichier CSV et conservation des fonctionnalités existantes lors de la fusion des branches.
- **Résolution (Hsiao Shan)** : `server/index.ts` restauré, numérotation des sièges corrigée, `.DS_Store` retiré et test `plan-libre` ajouté. La #77 a été fusionnée par Lina après une 2e revue.
- **Blocage (Lina, #77)** : après la fusion, la case « Réduction étudiante de 20 % » apparaît en double à la première étape de la création d'une séance (résolution de conflit). À corriger.
- **Avancement (Lina)** : fusion des PR #66 de Karel et #91 d'Alexander (journal et équipe).
- **Décision (Lina)** : on vérifie seulement le format du matricule, pas s'il existe vraiment, parce que le paiement est fictif et qu'on n'a pas de registre étudiant.
