# Plan des trois sprints

## Sprint 1 : Alpha (environ 3 semaines)

**Objectif.** Valider la chaîne complète d'une réservation, du compte utilisateur jusqu'au billet, tout en levant immédiatement les deux risques techniques majeurs : le verrouillage pessimiste SQL et la diffusion temps réel.

| # | Récit | Épique | Points |
|---|---|---|---|
| #1 | Créer un compte et se connecter | Comptes et rôles | 5 |
| #2 | Consulter l'affiche des séances à venir | Programmation | 3 |
| #3 | Créer une séance sur un plan de salle | Programmation | 8 |
| #4 | Voir le plan de salle et l'état des places | Sélection en direct | 5 |
| #5 | Retenir une place le temps de finaliser | Sélection en direct | 8 |
| #7 | Confirmer sa réservation et obtenir son billet | Réservation et billets | 5 |
| | **Total** | | **34** |

**Incrément démontrable.** À partir d'un clone neuf avec Docker, deux navigateurs ouverts côte à côte sur la même séance permettent de voir un siège retenu par l'un passer immédiatement en état retenu chez l'autre via Socket.IO. Le verrouillage pessimiste SQL empêche tout conflit de double réservation, et le parcours se termine par la confirmation et l'émission du billet. Chaîne CI verte.

## Sprint 2 : Beta (environ 3 semaines)

**Objectif.** Offrir l'autonomie de gestion des billets aux spectateurs, sécuriser l'accès aux fonctions d'administration et outiller le gérant pour la salle.

| # | Récit | Épique | Points |
|---|---|---|---|
| #6 | Voir les places changer d'état en direct | Sélection en direct | 8 |
| #8 | Consulter ses billets à venir et passés | Réservation et billets | 2 |
| #9 | Annuler sa réservation avant la séance | Réservation et billets | 3 |
| #10 | Bloquer des places pour raison technique ou d'accessibilité | Programmation | 3 |
| #11 | Valider un billet à l'entrée de la salle | Exploitation | 5 |
| #16 | Filtrer l'affiche par salle, date et genre | Programmation | 3 |
| #17 | Courriel de confirmation avec le billet | Réservation et billets | 3 |
| | **Total** | | **27** |

**Incrément démontrable.** Un spectateur peut consulter son historique, annuler sa réservation et libérer sa place. Le gérant peut bloquer manuellement des sièges, par exemple réservés PMR ou défectueux, et valider les billets des spectateurs à l'entrée.

## Sprint 3 : Version finale (du 30 octobre au 10 décembre 2026)

**Objectif.** Livrer une version déployable et exploitable de Parterre, avec des données de programmation persistantes et des outils utiles au gestionnaire et au spectateur. Prioriser les travaux selon les estimations et la capacité mesurée plutôt que de promettre tout le périmètre.

| # | Récit | Épique | Points | Responsable / statut |
|---|---|---|---|---|
| #12 | Modifier ou annuler une séance déjà vendue | Programmation | 3 | Karel |
| #13 | Suivre le remplissage d'une séance en direct | Exploitation | 5 | Karel |
| #15 | Obtenir 20 % de réduction étudiante sur une place avec un matricule | Réservation et billets | 5 | Lina |
| #18 | Exporter en CSV les places vendues d'une séance | Exploitation | 3 | Karel |
| #16 | Compléter les filtres par salle et date; le filtre par genre existe déjà | Programmation | 3 | Lina |
| #69 | Préparer des données réelles et conserver les données dans Docker | Données et déploiement | 5 | Alexander |
| #20 | Dessiner un plan de salle au glisser-déposer | Programmation | 5 | Hsiao Shan |
| #71 | Rendre les séances découvrables par les IA et déployer sur Azure | Données et déploiement | 5 | Alexander — Azure fait; JSON-LD abandonné |
| #19 | Réserver et bloquer des places pour un groupe | Sélection en direct | 3 | Hsiao Shan |
| [#80](https://github.com/lina48/2026A-420-5D1-Projet-Parterre/issues/80) | Voir qui consulte la même séance en direct | Sélection en direct | 3 | Alexander |
| | **Total estimé** | | **40** | |

Les critères des récits suivants restent à préciser; les estimations de #16, #19, #20, #69 et #71 restent à valider en équipe :

- **#12 : 3 points** — Karel confirme cette estimation : la création de séances existe déjà; il reste à ajouter les options de modification ou d'annulation, ce qui limite le travail à un ajustement de l'existant. Préciser le traitement des billets, des spectateurs et des éventuels remboursements.
- **#16 : 3 points** — filtres par salle et date et vérification de leur interaction avec le genre; ces filtres sont déjà présents dans l'interface et leur validation reste à confirmer.
- **#19 : 3 points** — réservation et blocage de places pour un groupe, sans algorithme de placement; la disponibilité reste à vérifier.
- **#20 : 5 points** — éditeur interactif, validation et enregistrement des plans, avec effet à définir sur les séances vendues.
- **#69 : 5 points** — préparation de données autorisées et persistance sans perte des réservations; le seed et le volume existent déjà, mais les horaires actuels restent fictifs.
- **#71 : 5 points** — données structurées, description de l'API et déploiement Azure, avec une incertitude sur l'environnement et les secrets.

Ces points représentent le périmètre de chaque récit, pas une mesure du travail restant ou des points livrés. Les dix récits totalisent 40 points pour une capacité indicative de 15 points : ce périmètre candidat ne peut pas être pris comme engagement. L'équipe doit retirer des récits selon l'ordre d'abandon ci-dessous et confirmer un engagement compatible avec sa capacité.

Le périmètre de 37 points initialement retenu vise à améliorer le projet et à déployer une version suffisamment complète et performante, avec des fonctions utiles aux spectateurs et aux gestionnaires. L'ajout obligatoire de la présence en direct (#80) porte ce périmètre à 40 points. Cette ambition explique le choix des récits, mais ne garantit ni leur réalisation dans le temps disponible ni le niveau de performance obtenu.

### Détails des travaux prévus

- **#18 — Export des ventes.** Le gestionnaire exporte les places vendues d'une séance en CSV, lisible dans Excel ou LibreOffice. Chaque ligne contient la séance, le numéro de place, la référence de commande et le prix payé. Définir les règles pour les réservations annulées et les remboursements.
- **#12 — Modification ou annulation d'une séance vendue.** Le gestionnaire peut modifier ou annuler une séance ayant déjà des réservations. Préciser avant réalisation le traitement des billets, des spectateurs concernés et des éventuels remboursements.
- **#13 — Remplissage en direct.** Le gestionnaire voit les places vendues, la capacité et le pourcentage de remplissage; les changements sont actualisés sans recharger la page en réutilisant le canal temps réel de #6. Définir le traitement des places bloquées, retenues et annulées.
- **#15 — Réduction étudiante.** Le gestionnaire peut activer ou désactiver une réduction de 20 % lors de la création d'une séance ou depuis la gestion des séances. Le spectateur saisit son matricule pendant la réservation et choisit la place qui bénéficie de la réduction si plusieurs places sont réservées; le montant réduit est affiché avant confirmation. Le matricule n'est pas conservé et aucun code promo distinct n'est demandé.
- **#16 — Filtres.** Compléter la recherche par salle de cinéma ou de théâtre et par date, en conservant le filtre par genre existant.
- **#69 — Données réelles et volume Docker.** Préparer des films, salles et séances réels à partir de sources autorisées, puis conserver les données dans le volume PostgreSQL de Docker entre les redémarrages. Prévoir une méthode de mise à jour qui ne remplace pas les réservations existantes; la suppression du volume reste destructive.
- **#20 — Éditeur de salle.** Permettre au gestionnaire de dessiner un plan de salle par glisser-déposer, de l'enregistrer et de le réutiliser. Définir les règles de validation et l'effet des modifications sur les séances déjà vendues.
- **#71 — Visibilité pour l'IA et Azure.** Prévoir des données structurées JSON-LD pour les pages publiques de séances et une description ouverte de l'API des séances, puis héberger le site sur Azure. La découverte et l'indexation par les moteurs ou les IA ne sont pas garanties; préciser l'environnement, les secrets et la base de données du déploiement. **Mise à jour du 10 décembre :** le site est en ligne sur Azure; le JSON-LD et la description ouverte de l'API sont abandonnés (décision d'équipe, raison dans `03-conception.md`).
- **#19 — Réservation de groupe.** Permettre la réservation et le blocage de places pour un groupe, sans algorithme de placement. Préciser les règles de blocage et vérifier la disponibilité au moment de la réservation.
- **[Voir qui consulte la même séance en direct #80](https://github.com/lina48/2026A-420-5D1-Projet-Parterre/issues/80) — Présence en direct.** Sur la page d'une séance, le spectateur voit combien de personnes la consultent en ce moment. L'information est éphémère, diffusée par l'événement Socket.IO `place:presence` à la salle de la séance, sans nouvelle table; une personne qui ferme son onglet disparaît du compteur en quelques secondes. Cette version affiche seulement un nombre, pas de noms. Un identifiant de séance invalide est refusé côté serveur.

**Incrément visé.** Application déployée sur Azure avec des séances découvrables et des données persistantes. Le gestionnaire modifie une séance vendue, suit son remplissage en direct et exporte ses ventes; le spectateur filtre les séances et choisit un tarif réduit. L'éditeur de salle et la réservation de groupe complètent la démonstration s'ils sont réalisés.

## Capacité

| Élément | Sprint 1 | Sprint 2 | Sprint 3 |
|---|---|---|---|
| Durée | 3 semaines | 3 semaines | 41 jours calendaires; capacité calculée sur 4 semaines selon l'énoncé |
| Blocs de cours | 6 × 3 h = 18 h | 6 × 3 h = 18 h | À confirmer selon le calendrier réel |
| Travail personnel (3 h/semaine) | 9 h | 9 h | À confirmer selon les disponibilités réelles |
| Total par personne | 27 h | 27 h | À confirmer |
| Équipe de 4 | 108 h-personne | 108 h-personne | À confirmer |
| Moins rituels, coordination, revues (20 %) | **86 h** | **86 h** | À confirmer |

La vélocité mesurée était de 5 points au sprint 1 et de 17 points au sprint 2, soit une moyenne de 11 points par sprint de trois semaines. Selon la formule de l'énoncé, la capacité indicative du sprint 3 est calculée sur quatre semaines : **11 × 4 ÷ 3 ≈ 15 points**. La période du 30 octobre au 10 décembre 2026 compte 41 jours calendaires, mais n'est pas utilisée dans ce calcul. Les **40 points** du périmètre envisagé dépassent donc la capacité d'environ **25 points**. Cette projection suppose une disponibilité comparable aux sprints précédents et n'est pas une garantie. Le total n'est pas une estimation du travail restant : #16 et #69 sont déjà partiellement réalisés. L'équipe doit confirmer l'état des récits, les disponibilités et les estimations, puis réduire le périmètre selon l'ordre d'abandon.

## Ordre d'abandon

La capacité indicative est inférieure au périmètre candidat. Nous retirons donc les récits dans cet ordre, du premier sacrifié au dernier, avant de confirmer l'engagement du sprint.

| Sprint | Ordre | Justification |
|---|---|---|
| 1 | #2, puis #1 | L'affiche peut être remplacée par un lien direct vers une séance de démonstration. L'authentification peut être réduite à une session simulée à deux comptes fixes. Les deux sont rattrapables au sprint 2 sans rien casser. |
| 1 | Jamais : #3, #4, #5, #6, #7 | Ce sont les récits porteurs de risque et la chaîne minimale qui prouve que le produit fonctionne. |
| 2 | #17, puis #16 | Ce sont des `should`, ajoutés pour lisser la charge. Ils sortent avant tout `must`. |
| 3 | #20 et #19 d'abord, puis les autres ajouts selon leur priorité à raffiner; #18 et #15 avant les `must` | Les estimations ajoutées sont provisoires. Le déploiement en ligne et #12 restent prioritaires; l'équipe révisera l'engagement selon sa capacité. |
| 3 | Jamais : [#80](https://github.com/lina48/2026A-420-5D1-Projet-Parterre/issues/80) | La présence est une exigence obligatoire de l'énoncé du sprint 3. |

### Bilan du sprint 1

- **Points engagés** : 34 (#1, #2, #3, #4, #5, #7). Le journal du 10 septembre mentionnait 15 points; le plan retenu et le tableau ci-dessus sont à 34.
- **Points livrés** : 5 (#1). Selon notre définition de « terminé » (`05-equipe.md`), un récit sans tests automatisés n'est pas terminé; seule l'authentification en a (7 tests). Un récit à moitié fini ne compte pas.
- **Vélocité mesurée** : 5 points. Les récits #2, #3, #4, #5 et #7 fonctionnent en grande partie à la démonstration, mais n'ont pas de tests; à la revue, le dashboard (#3, corrigé depuis) et la retenue du premier siège libre (#5) avaient aussi des défauts.
- **Points abandonnés** : 0. Aucun récit n'a été enlevé du plan. Les récits 2, 3, 4, 5 et 7 sont incomplets et pas abandonnés.
- **Reporté au sprint 2** : tests de #2, #3, #4, #5 et #7; verrou `SELECT … FOR UPDATE` dans une transaction, avec un test de deux requêtes simultanées; correction du premier siège libre. Le plan du sprint 2 (19 points) sera révisé à partir de cette vélocité.

### Planification du sprint 2

*Section rédigée le 29 octobre, à la fin du sprint : le plan n'a pas été révisé au début du sprint, comme le bilan du sprint 1 le prévoyait.*

- **Objectif** : offrir l'autonomie de gestion des billets aux spectateurs, sécuriser l'accès aux fonctions d'administration et outiller le gérant pour la salle.
- **Engagement** : 27 points (#6, #8, #9, #10, #11, #16, #17). Le tableau du sprint 2 affichait un total de 19, mais la somme de ses récits est 27; le total est corrigé.
- **Écart avec la vélocité** : la vélocité mesurée au sprint 1 était de 5 points, très loin de 27. Nous n'avons pas recalculé l'engagement à partir de ce chiffre : c'est une erreur de planification, pas un choix justifié.
- **Responsables** : voir le tableau ci-dessous. #16 et #17 n'avaient pas de responsable désigné au départ.

| Récit | Responsable prévu (`02-backlog.md`) | Réalisé par (historique Git) |
|---|---|---|
| #6 Voir les places changer d'état en direct | Lina | Lina (diffusion, tests), Hsiao Shan (affichage) |
| #8 Consulter ses billets à venir et passés | Hsiao Shan | Karel |
| #9 Annuler sa réservation avant la séance | Lina | Lina |
| #10 Bloquer des places | Alexander | Alexander |
| #11 Valider un billet à l'entrée | Karel | Hsiao Shan |
| #16 Filtrer l'affiche | — | Personne (seul le filtre par genre existe) |
| #17 Courriel de confirmation | — | Lina |

### Bilan du sprint 2

*État au 29 octobre, 23 h; mis à jour si des tests sont fusionnés avant la remise.*

- **Points engagés** : 27 (#6, #8, #9, #10, #11, #16, #17).
- **Points livrés** : 17 — #6 (8), #9 (3), #10 (3) et #17 (3), fusionnés avec des tests automatisés (`reservations.test.ts` pour #6, #9 et #17; `blocage.test.ts` pour #10). Selon notre définition de « terminé » (`05-equipe.md`), un récit sans test n'est pas terminé et ne compte pas.
- **Vélocité mesurée** : 17 points (5 au sprint 1).
- **Points abandonnés ou non terminés** : 10. #11 (5) est arrivé directement sur `main` le 29 octobre à 19 h 21, sans PR, sans revue ni test automatisé. #8 (2) est fusionné (#54) mais sans test. #16 (3) est abandonné : seul le filtre par genre existe, ceux par ville et par date n'ont pas été faits.
- **Ordre d'abandon** : il prévoyait #17, puis #16. #17 a été livré avec #51 et #16 a été abandonné, mais #8 et #11, des `must`, ne sont pas terminés : l'écart n'est pas le résultat d'un arbitrage.
- **Reporté au sprint 3** : tests de #11 et de #8; protection de la branche `main`; revue obligatoire avant fusion.

### Bilan du sprint 3

*État au 10 décembre, 23 h, d'après `main`, les PR et les tests (60 tests, tous verts); mis à jour si des PR sont fusionnées avant la remise.*

- **Points engagés** : aucun engagement réduit n'a été confirmé. Le périmètre candidat est resté à 40 points (10 récits), pour une capacité indicative d'environ 15 points.
- **Points livrés** : 29 — #15 (5), #20 (5), #69 (5), #71 (5), #18 (3), #19 (3) et #80 (3), fusionnés avec des tests automatisés (`reservations.test.ts` pour #15; `plan-libre.test.ts` pour #20 et #19; `seed.test.ts` et `programmation-glissante.test.ts` pour #69; `compose-prod.test.ts` pour #71; `export-csv.test.ts` pour #18; `presence.test.ts` pour #80). Comme au sprint 2, un récit sans test ne compte pas. Pour #71, le site est en ligne sur Azure avec HTTPS (#79); le JSON-LD et la description ouverte de l'API ont été retirés de la portée par décision d'équipe (raison dans `03-conception.md`).
- **Vélocité mesurée** : 29 points (5 au sprint 1, 17 au sprint 2), soit 14 de plus que la capacité indicative.
- **Points abandonnés ou non terminés** : 11.
  - #13 (5) : PR #88 ouverte, non fusionnée.
  - #12 (3) : la modification de la date d'une séance est fusionnée (#82), mais sans test; l'annulation (#89) n'est pas fusionnée.
  - #16 (3) : les filtres par date et par salle sont fusionnés (#73), mais sans test automatisé.
- **Écarts dans les récits livrés** : #20 ne permet ni d'enregistrer et de réutiliser un plan, ni de déplacer un siège déjà placé. Pour #19, seule la retenue de places en groupe par le spectateur est testée. La case « Réduction étudiante de 20 % » apparue en double après la fusion de #77 a été corrigée le jour même (#93).
- **Ordre d'abandon** : il prévoyait de retirer #20 et #19 en premier. Ils ont été livrés, alors que #12, prioritaire, et #13 ne le sont pas. Comme au sprint 2, l'écart n'est pas le résultat d'un arbitrage.
- **Charge de travail** :

| Membre | Points attribués | Points livrés | PR fusionnées au sprint 3 | PR encore ouvertes |
|---|---|---|---|---|
| Alexander | 13 (#69, #71, #80) | 13 | 7 (#72, #74, #79, #87, #90, #91, #93) | — |
| Karel | 11 (#12, #13, #18) | 3 | 4 (#66, #82, #86, #94) | #88, #89 |
| Lina | 8 (#15, #16) | 5 | 6 (#67, #68, #73, #75, #84, #92) | — |
| Hsiao Shan | 8 (#19, #20) | 8 | 3 (#77, #85, #95) | — |

  Avec une capacité d'environ 15 points pour l'équipe, chaque membre pouvait porter environ 4 points. Les attributions allaient de 8 à 13 points, soit 2 à 3 fois plus. Karel, qui avait la charge la plus lourde en récits (trois récits, 11 points), en a livré un selon notre définition de « terminé ». Les revues et les fusions ont reposé surtout sur Lina (9 PR fusionnées) et Alexander (8). Le travail s'est aussi concentré à la fin : 13 PR ont été fusionnées le 10 décembre, dernier jour du sprint. Certaines sont restées ouvertes longtemps : #72 pendant 15 jours, #77 pendant 11 jours.
- **À terminer avant la remise ou à présenter à l'oral** : tests de #12 et de #16; revue et fusion de #88 et #89.
