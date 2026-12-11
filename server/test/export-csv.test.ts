import { before, after, test } from 'node:test';
import assert from 'node:assert/strict';
import {
  startServer,
  courrielUnique,
  requete,
} from './helpers.js';

type Serveur = Awaited<ReturnType<typeof startServer>>;

const routeCSV = '/api/gestion/exports/places-vendues.csv';

let serveur: Serveur;
let gestionnaireToken = '';
let spectateurToken = '';
let seanceId = 0;
let codeBillet = '';

before(async () => {
  serveur = await startServer({
    SMTP_HOST: '',
    SMTP_FROM: '',
  });

  const motDePasse = 'motdepasse-test-csv';
  const emailGestionnaire = courrielUnique();

  const inscritGestionnaire = await serveur.request(
    'POST',
    '/api/auth/inscription',
    {
      nom: 'Gestionnaire CSV',
      courriel: emailGestionnaire,
      motDePasse,
    }
  );

  assert.equal(inscritGestionnaire.status, 201);

  await requete(
    "UPDATE utilisateur SET role = 'gestionnaire' WHERE courriel = $1",
    [emailGestionnaire]
  );

  const connecteGestionnaire = await serveur.request(
    'POST',
    '/api/auth/connexion',
    {
      courriel: emailGestionnaire,
      motDePasse,
    }
  );

  assert.equal(connecteGestionnaire.status, 200);
  gestionnaireToken = connecteGestionnaire.donnees.token;

  const inscritSpectateur = await serveur.request(
    'POST',
    '/api/auth/inscription',
    {
      nom: 'Spectateur CSV',
      courriel: courrielUnique(),
      motDePasse,
    }
  );

  assert.equal(inscritSpectateur.status, 201);
  spectateurToken = inscritSpectateur.donnees.token;

  const creation = await serveur.request(
    'POST',
    '/api/seances',
    {
      titre: 'Test export CSV',
      dateHeure: new Date(
        Date.now() + 7 * 86400000
      ).toISOString(),
      rangees: 1,
      siegesParRangee: 2,
      plan: [['standard', 'standard']],
      salle: 'Salle test export CSV',
      tarifs: { standard: 22 },
    },
    gestionnaireToken
  );

  assert.equal(creation.status, 201);
  seanceId = Number(creation.donnees.id);

  const plan = await serveur.request(
    'GET',
    `/api/seances/${seanceId}/plan`
  );

  assert.equal(plan.status, 200);

  const places: number[] = plan.donnees.places.map(
    (place: { id: number }) => Number(place.id)
  );

  assert.equal(places.length, 2);

  for (const placeId of places) {
    const retenue = await serveur.request(
      'POST',
      `/api/seances/${seanceId}/places/${placeId}/retenir`,
      undefined,
      spectateurToken
    );

    assert.equal(retenue.status, 200);
  }

  const reservation = await serveur.request(
    'POST',
    '/api/reservations',
    {
      seanceId,
      placeIds: places,
    },
    spectateurToken
  );

  assert.equal(reservation.status, 201);
  codeBillet = reservation.donnees.reservation.code_billet;
});

after(async () => {
  if (serveur) await serveur.close();

  if (!seanceId) return;

  const [seance] = await requete(
    'SELECT salle_id, film_id FROM seance WHERE id = $1',
    [seanceId]
  );

  if (!seance) return;

  await requete(
    'DELETE FROM reservation_place WHERE seance_id = $1',
    [seanceId]
  );

  await requete(
    'DELETE FROM reservation WHERE seance_id = $1',
    [seanceId]
  );

  await requete(
    'DELETE FROM place_seance WHERE seance_id = $1',
    [seanceId]
  );

  await requete(
    'DELETE FROM seance WHERE id = $1',
    [seanceId]
  );

  await requete(
    'DELETE FROM place WHERE salle_id = $1',
    [seance.salle_id]
  );

  await requete(
    'DELETE FROM salle WHERE id = $1',
    [seance.salle_id]
  );

  await requete(
    'DELETE FROM film WHERE id = $1',
    [seance.film_id]
  );
});

test('le gestionnaire peut exporter le CSV : 200', async () => {
  const resultat = await serveur.request(
    'GET',
    routeCSV,
    undefined,
    gestionnaireToken
  );

  assert.equal(resultat.status, 200);

  assert.match(
    resultat.entetes.get('content-type') ?? '',
    /text\/csv/i
  );

  assert.match(
    resultat.entetes.get('content-disposition') ?? '',
    /attachment.*\.csv/i
  );

  const csv = String(resultat.donnees).replace(/^\uFEFF/, '');
  const lignes = csv.trim().split(/\r?\n/);

  assert.ok(
    lignes[0].includes('Prix de la place ($)')
  );

  const ventes = lignes.filter(
    (ligne) =>
      ligne.includes(codeBillet) &&
      ligne.includes(`(#${seanceId})`)
  );

  assert.equal(ventes.length, 2);
  assert.ok(ventes.some((ligne) => ligne.includes('"A1"')));
  assert.ok(ventes.some((ligne) => ligne.includes('"A2"')));

  assert.ok(
    ventes.every((ligne) => ligne.includes('"22,00"'))
  );
});

test('un spectateur ne peut pas exporter : 403', async () => {
  const resultat = await serveur.request(
    'GET',
    routeCSV,
    undefined,
    spectateurToken
  );

  assert.equal(resultat.status, 403);
});

test('un utilisateur non connecté est refusé : 401', async () => {
  const resultat = await serveur.request(
    'GET',
    routeCSV
  );

  assert.equal(resultat.status, 401);
});
