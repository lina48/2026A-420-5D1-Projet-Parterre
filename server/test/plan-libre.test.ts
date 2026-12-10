import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startServer, courrielUnique, requete } from './helpers.js';

let serveur: Awaited<ReturnType<typeof startServer>>;

before(async () => {
  serveur = await startServer();
});

after(async () => {
  await serveur.close();
});

test('créer une séance libre conserve les coordonnées des sièges dans son plan', async () => {
  const courriel = courrielUnique();
  const motDePasse = 'motdepasse-test-1';
  await serveur.request('POST', '/api/auth/inscription', {
    nom: 'Gestionnaire Test',
    courriel,
    motDePasse,
  });
  await requete("UPDATE utilisateur SET role = 'gestionnaire' WHERE courriel = $1", [courriel]);
  const { donnees: compte } = await serveur.request('POST', '/api/auth/connexion', { courriel, motDePasse });

  let seanceId: number | undefined;
  let salleId: number | undefined;
  let filmId: number | undefined;
  try {
    const creation = await serveur.request('POST', '/api/seances', {
      titre: 'Plan libre de test',
      dateHeure: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString(),
      salle: 'Salle libre de test',
      lieu: 'Test',
      plan: [],
      planLibre: [
        { rangee: 'A', x: 50, y: 20, zone: 'standard' },
        { rangee: 'A', x: 30, y: 20.5, zone: 'vip' },
        { rangee: 'A', x: 90, y: 20.2, zone: 'economique' },
      ],
      tarifs: { standard: 22, vip: 45, economique: 12 },
    }, compte.token);

    assert.equal(creation.status, 201);
    seanceId = Number(creation.donnees.id);
    const [seance] = await requete('SELECT salle_id, film_id FROM seance WHERE id = $1', [seanceId]);
    salleId = Number(seance.salle_id);
    filmId = Number(seance.film_id);

    const { donnees } = await serveur.request('GET', `/api/seances/${seanceId}/plan`);
    const positions = donnees.places.map((place: {
      rangee: string;
      numero: number;
      position_x: number | string | null;
      position_y: number | string | null;
    }) => ({
      rangee: place.rangee,
      numero: place.numero,
      x: Number(place.position_x),
      y: Number(place.position_y),
    }));

    assert.deepEqual(positions, [
      { rangee: 'A', numero: 1, x: 30, y: 20.5 },
      { rangee: 'A', numero: 2, x: 50, y: 20 },
      { rangee: 'A', numero: 3, x: 90, y: 20.2 },
    ]);

    const pairAcrossGap = await serveur.request(
      'POST',
      `/api/seances/${seanceId}/places/retenir-groupe`,
      { placeIds: donnees.places.slice(1, 3).map((place: { id: number }) => place.id) },
      compte.token
    );
    assert.equal(pairAcrossGap.status, 400);

    const firstPair = await serveur.request(
      'POST',
      `/api/seances/${seanceId}/places/retenir-groupe`,
      { placeIds: donnees.places.slice(0, 2).map((place: { id: number }) => place.id) },
      compte.token
    );
    assert.equal(firstPair.status, 200);
  } finally {
    if (seanceId !== undefined && salleId !== undefined && filmId !== undefined) {
      await requete('DELETE FROM seance WHERE id = $1', [seanceId]);
      await requete('DELETE FROM place WHERE salle_id = $1', [salleId]);
      await requete('DELETE FROM salle WHERE id = $1', [salleId]);
      await requete('DELETE FROM film WHERE id = $1', [filmId]);
    }
  }
});
