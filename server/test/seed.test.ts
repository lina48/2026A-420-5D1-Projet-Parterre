import { test } from 'node:test';
import assert from 'node:assert/strict';
import { startServer, requete, courrielUnique } from './helpers.js';

/** Nombre de lignes dans chaque table que le seed remplit. */
async function compterLesDonnees() {
  const [compte] = await requete(
    `SELECT
       (SELECT COUNT(*) FROM film)::int AS films,
       (SELECT COUNT(*) FROM salle)::int AS salles,
       (SELECT COUNT(*) FROM place)::int AS places,
       (SELECT COUNT(*) FROM seance)::int AS seances,
       (SELECT COUNT(*) FROM place_seance)::int AS places_de_seance`
  );
  return compte;
}

test('un deuxième démarrage du serveur ne crée aucun doublon', async () => {
  const premier = await startServer();
  await premier.close();
  const apresLePremier = await compterLesDonnees();

  const second = await startServer();
  await second.close();
  const apresLeSecond = await compterLesDonnees();

  assert.ok(apresLePremier.seances > 0, 'le seed doit créer des séances');
  assert.deepEqual(apresLeSecond, apresLePremier);
});

test('les séances de la programmation sont à l’heure de Montréal', async () => {
  const lignes = await requete(
    `SELECT DISTINCT to_char(s.date_heure AT TIME ZONE 'America/Toronto', 'HH24:MI') AS heure
     FROM seance s
     JOIN salle sa ON sa.id = s.salle_id
     WHERE sa.nom IN ('Beaubien · Salle 1', 'Cinéma du Parc · Salle 2', 'Quartier Latin · Salle 9')`
  );

  const heures = lignes.map((ligne) => ligne.heure).sort();

  assert.deepEqual(heures, ['18:00', '18:30', '19:00', '20:45', '21:00', '21:30']);
});

test('une base créée avec l’ancien seed garde ses réservations et n’affiche plus les séances fictives', async () => {
  // Le premier démarrage crée les tables et le nouveau catalogue.
  const premier = await startServer();
  const compte = { nom: 'Spectateur de l’ancienne base', courriel: courrielUnique(), motDePasse: 'motdepasse-test-123' };
  const { donnees: inscription } = await premier.request('POST', '/api/auth/inscription', compte);
  await premier.close();

  // On recrée ce que l'ancien seed avait laissé : « Salle Lumière », un faux film, une séance à venir…
  const [salle] = await requete("INSERT INTO salle (nom, capacite) VALUES ('Salle Lumière', 2) RETURNING id");
  await requete("INSERT INTO place (salle_id, rangee, numero) VALUES ($1, 'A', 1), ($1, 'A', 2)", [salle.id]);
  const [film] = await requete(
    "INSERT INTO film (titre, duree_minutes, genre) VALUES ('Les heures bleues', 118, 'Drame') RETURNING id"
  );
  const [seance] = await requete(
    "INSERT INTO seance (salle_id, film_id, date_heure) VALUES ($1, $2, NOW() + INTERVAL '2 days') RETURNING id",
    [salle.id, film.id]
  );
  const placesDeSeance = await requete(
    `INSERT INTO place_seance (place_id, salle_id, seance_id, zone, prix)
     SELECT id, salle_id, $2::bigint, 'standard', 22 FROM place WHERE salle_id = $1 RETURNING id`,
    [salle.id, seance.id]
  );

  // … et une réservation déjà confirmée sur cette séance.
  const codeBillet = `ANCIEN-${Date.now()}`;
  const [reservation] = await requete(
    `INSERT INTO reservation (utilisateur_id, seance_id, code_billet, montant_total)
     VALUES ($1, $2, $3, 22) RETURNING id`,
    [inscription.user.id, seance.id, codeBillet]
  );
  await requete("UPDATE place_seance SET etat = 'vendue' WHERE id = $1", [placesDeSeance[0].id]);
  await requete(
    'INSERT INTO reservation_place (reservation_id, place_seance_id, seance_id) VALUES ($1, $2, $3)',
    [reservation.id, placesDeSeance[0].id, seance.id]
  );

  // Le nouveau serveur démarre sur cette ancienne base.
  const second = await startServer();
  try {
    const programme = await second.request('GET', '/api/seances');
    const ids = programme.donnees.seances.map((ligne: { id: number | string }) => String(ligne.id));
    assert.ok(ids.length > 0, 'le nouveau programme doit rester affiché');
    assert.ok(!ids.includes(String(seance.id)), 'la séance fictive ne doit plus être dans le programme');

    const billets = await second.request('GET', '/api/reservations', undefined, inscription.token);
    assert.equal(billets.status, 200);
    assert.deepEqual(
      billets.donnees.reservations.map((ligne: { code_billet: string; statut: string }) => [ligne.code_billet, ligne.statut]),
      [[codeBillet, 'confirmee']]
    );
  } finally {
    await second.close();
  }

  const [restante] = await requete(
    `SELECT s.statut, ps.etat
     FROM seance s JOIN place_seance ps ON ps.seance_id = s.id
     WHERE ps.id = $1`,
    [placesDeSeance[0].id]
  );
  assert.deepEqual(restante, { statut: 'fermee', etat: 'vendue' });
});