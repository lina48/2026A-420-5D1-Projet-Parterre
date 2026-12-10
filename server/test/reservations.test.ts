import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createServer, type AddressInfo, type Server } from 'node:net';
import { io as ouvrirSocket, type Socket } from 'socket.io-client';
import { startServer, courrielUnique, requete } from './helpers.js';

type Serveur = Awaited<ReturnType<typeof startServer>>;
type Courrier = { destinataire: string; contenu: string };

let serveur: Serveur;
let seanceId: number;
let placesLibres: number[];
let dateOriginale: Date;
let rabaisEtudiantOriginal: boolean;
let seanceCreeePourTest: number | undefined;
const placesUtilisees = new Set<number>();
const courriers: Courrier[] = [];
let smtp: Server;

/** Faux serveur SMTP : il garde les courriels reçus et n'envoie rien à l'extérieur. */
function demarrerFauxSmtp(): Promise<Server> {
  const serveurSmtp = createServer((connexion) => {
    let destinataire = '';
    let contenu = '';
    let enDonnees = false;
    connexion.setEncoding('utf8');
    connexion.write('220 faux-smtp ESMTP\r\n');
    connexion.on('data', (morceau: string) => {
      if (enDonnees) {
        contenu += morceau;
        if (contenu.endsWith('\r\n.\r\n')) {
          enDonnees = false;
          courriers.push({ destinataire, contenu });
          contenu = '';
          connexion.write('250 OK\r\n');
        }
        return;
      }
      for (const ligne of morceau.split('\r\n').filter(Boolean)) {
        const commande = ligne.toUpperCase();
        if (commande.startsWith('EHLO') || commande.startsWith('HELO')) connexion.write('250 faux-smtp\r\n');
        else if (commande.startsWith('MAIL FROM')) connexion.write('250 OK\r\n');
        else if (commande.startsWith('RCPT TO')) {
          destinataire = ligne.slice(ligne.indexOf('<') + 1, ligne.indexOf('>')).toLowerCase();
          connexion.write('250 OK\r\n');
        } else if (commande === 'DATA') {
          enDonnees = true;
          connexion.write('354 Fin avec <CRLF>.<CRLF>\r\n');
        } else if (commande === 'QUIT') connexion.end('221 Au revoir\r\n');
        else connexion.write('250 OK\r\n');
      }
    });
    connexion.on('error', () => undefined);
  });
  return new Promise((resolve) => serveurSmtp.listen(0, '127.0.0.1', () => resolve(serveurSmtp)));
}

function portLibre(): Promise<number> {
  return new Promise((resolve) => {
    const s = createServer();
    s.listen(0, '127.0.0.1', () => {
      const { port } = s.address() as AddressInfo;
      s.close(() => resolve(port));
    });
  });
}

async function creerCompte(role: 'spectateur' | 'gestionnaire' = 'spectateur') {
  const courriel = courrielUnique();
  const motDePasse = 'motdepasse-test-1';
  await serveur.request('POST', '/api/auth/inscription', { nom: 'Spectateur Test', courriel, motDePasse });
  if (role === 'gestionnaire') {
    await requete("UPDATE utilisateur SET role = 'gestionnaire' WHERE courriel = $1", [courriel]);
  }
  const { donnees } = await serveur.request('POST', '/api/auth/connexion', { courriel, motDePasse });
  return { courriel, jeton: donnees.token as string };
}

/** Prend des places libres distinctes pour chaque test afin qu'ils restent indépendants. */
function prendrePlaces(nombre: number) {
  const ids = placesLibres.splice(0, nombre);
  assert.equal(ids.length, nombre, 'Pas assez de places libres dans la séance de test.');
  ids.forEach((id) => placesUtilisees.add(id));
  return ids;
}

async function retenir(jeton: string, placeId: number) {
  return serveur.request('POST', `/api/seances/${seanceId}/places/${placeId}/retenir`, undefined, jeton);
}

async function reserver(
  jeton: string,
  placeIds: number[],
  matriculeEtudiant?: string,
  placeEtudianteId?: number
) {
  return serveur.request('POST', '/api/reservations', {
    seanceId,
    placeIds,
    ...(matriculeEtudiant === undefined ? {} : { matriculeEtudiant }),
    ...(placeEtudianteId === undefined ? {} : { placeEtudianteId })
  }, jeton);
}

async function etatDeLaPlace(placeId: number) {
  const { donnees } = await serveur.request('GET', `/api/seances/${seanceId}/plan`);
  return donnees.places.find((place: any) => Number(place.id) === placeId).etat as string;
}

async function attendreCourrier(destinataire: string) {
  for (let i = 0; i < 40; i += 1) {
    const courrier = courriers.find((c) => c.destinataire === destinataire.toLowerCase());
    if (courrier) return courrier;
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  return undefined;
}

function ecouter(socket: Socket, evenement: string, delaiMs = 3000) {
  return new Promise<any>((resolve) => {
    const minuterie = setTimeout(() => resolve(undefined), delaiMs);
    socket.once(evenement, (donnees) => {
      clearTimeout(minuterie);
      resolve(donnees);
    });
  });
}

async function connecterSocket(id: number | string) {
  const socket = ouvrirSocket(serveur.url, { transports: ['websocket'], forceNew: true });
  await new Promise<void>((resolve, reject) => {
    socket.on('connect', () => resolve());
    socket.on('connect_error', reject);
  });
  socket.emit('seance:rejoindre', id);
  // Le serveur traite l'adhésion à la salle de façon asynchrone par rapport à notre émission.
  await new Promise((resolve) => setTimeout(resolve, 200));
  return socket;
}

before(async () => {
  smtp = await demarrerFauxSmtp();
  process.env.SMTP_HOST = '127.0.0.1';
  process.env.SMTP_PORT = String((smtp.address() as AddressInfo).port);
  process.env.SMTP_SECURE = 'false';
  process.env.SMTP_FROM = 'billets@parterre.test';
  process.env.SMTP_USER = '';
  process.env.SMTP_PASSWORD = '';
  serveur = await startServer();

  const { donnees: liste } = await serveur.request('GET', '/api/seances');
  seanceId = Number(liste.seances[0].id);
  const { donnees: plan } = await serveur.request('GET', `/api/seances/${seanceId}/plan`);
  placesLibres = plan.places.filter((place: any) => place.etat === 'libre').map((place: any) => Number(place.id));
  const [seance] = await requete('SELECT date_heure, rabais_etudiant FROM seance WHERE id = $1', [seanceId]);
  dateOriginale = seance.date_heure;
  rabaisEtudiantOriginal = seance.rabais_etudiant;
});

after(async () => {
  if (seanceCreeePourTest) {
    const [seance] = await requete('SELECT salle_id, film_id FROM seance WHERE id = $1', [seanceCreeePourTest]);
    if (seance) {
      await requete('DELETE FROM place_seance WHERE seance_id = $1', [seanceCreeePourTest]);
      await requete('DELETE FROM seance WHERE id = $1', [seanceCreeePourTest]);
      await requete('DELETE FROM place WHERE salle_id = $1', [seance.salle_id]);
      await requete('DELETE FROM salle WHERE id = $1', [seance.salle_id]);
      await requete('DELETE FROM film WHERE id = $1', [seance.film_id]);
    }
  }

  // La base de test persiste : on libère les places et on annule les réservations créées ici.
  const ids = [...placesUtilisees];
  if (ids.length) {
    await requete(
      "UPDATE reservation SET statut = 'annulee' WHERE id IN (SELECT reservation_id FROM reservation_place WHERE place_seance_id = ANY($1::bigint[]))",
      [ids]
    );
    await requete('UPDATE reservation_place SET active = FALSE WHERE place_seance_id = ANY($1::bigint[])', [ids]);
    await requete(
      "UPDATE place_seance SET etat = 'libre', retenue_par_utilisateur_id = NULL, retenue_expire_a = NULL WHERE id = ANY($1::bigint[])",
      [ids]
    );
  }
  await requete(
    'UPDATE seance SET date_heure = $1, rabais_etudiant = $2 WHERE id = $3',
    [dateOriginale, rabaisEtudiantOriginal, seanceId]
  );
  await serveur.close();
  await new Promise((resolve) => smtp.close(resolve));
});

test('réserver sans rétention préalable : 409 et la place reste libre', async () => {
  const { jeton } = await creerCompte();
  const [placeId] = prendrePlaces(1);

  const { status } = await reserver(jeton, [placeId]);

  assert.equal(status, 409);
  assert.equal(await etatDeLaPlace(placeId), 'libre');
});

test('la création d’une séance conserve l’activation du tarif étudiant', async () => {
  const gestionnaire = await creerCompte('gestionnaire');
  const { status, donnees } = await serveur.request('POST', '/api/seances', {
    titre: `Séance test ${Date.now()}`,
    type: 'cinema',
    genre: 'Test',
    dateHeure: new Date(Date.now() + 86400000).toISOString(),
    duree: 90,
    salle: 'Salle test tarif étudiant',
    lieu: 'Test',
    rangees: 1,
    siegesParRangee: 1,
    plan: [['standard']],
    tarifs: { vip: 45, standard: 22, economique: 12 },
    rabaisEtudiant: true
  }, gestionnaire.jeton);

  assert.equal(status, 201);
  seanceCreeePourTest = Number(donnees.id);

  const { donnees: programme } = await serveur.request('GET', '/api/seances');
  const seance = programme.seances.find((item: any) => Number(item.id) === seanceCreeePourTest);
  assert.equal(seance.rabais_etudiant, true);
});

test('seul un gestionnaire peut activer la réduction étudiante d’une séance', async () => {
  const spectateur = await creerCompte();
  const gestionnaire = await creerCompte('gestionnaire');

  const refuse = await serveur.request(
    'PATCH',
    `/api/seances/${seanceId}/tarif-etudiant`,
    { rabaisEtudiant: true },
    spectateur.jeton
  );
  assert.equal(refuse.status, 403);

  const invalide = await serveur.request(
    'PATCH',
    `/api/seances/${seanceId}/tarif-etudiant`,
    { rabaisEtudiant: 'true' },
    gestionnaire.jeton
  );
  assert.equal(invalide.status, 400);

  const active = await serveur.request(
    'PATCH',
    `/api/seances/${seanceId}/tarif-etudiant`,
    { rabaisEtudiant: true },
    gestionnaire.jeton
  );
  assert.equal(active.status, 200);

  const { donnees } = await serveur.request('GET', '/api/seances');
  assert.equal(
    donnees.seances.find((seance: any) => Number(seance.id) === seanceId).rabais_etudiant,
    true
  );
});

test('le matricule applique 20 % à une seule place et reste facultatif', async () => {
  const gestionnaire = await creerCompte('gestionnaire');
  await serveur.request(
    'PATCH',
    `/api/seances/${seanceId}/tarif-etudiant`,
    { rabaisEtudiant: true },
    gestionnaire.jeton
  );
  const spectateur = await creerCompte();
  const [placeAvecRabais, placePleinTarif, placeSansMatricule, placeSansTarif] = prendrePlaces(4);
  const placeIds = [placeAvecRabais, placePleinTarif, placeSansMatricule, placeSansTarif];
  const prixPlaces = await requete(
    'SELECT id, prix FROM place_seance WHERE id = ANY($1::bigint[])',
    [placeIds]
  );
  const prixEnCentimes = new Map(
    prixPlaces.map((place) => [Number(place.id), Math.round(Number(place.prix) * 100)])
  );
  const prixPour = (placeId: number) => {
    const prix = prixEnCentimes.get(placeId);
    if (prix === undefined) throw new Error(`Prix introuvable pour la place ${placeId}.`);
    return prix;
  };

  await retenir(spectateur.jeton, placeAvecRabais);
  await retenir(spectateur.jeton, placePleinTarif);
  const placeEtudianteHorsReservation = await reserver(
    spectateur.jeton,
    [placeAvecRabais, placePleinTarif],
    '1234567',
    placeSansMatricule
  );
  assert.equal(placeEtudianteHorsReservation.status, 400);

  const avecRabais = await reserver(
    spectateur.jeton,
    [placeAvecRabais, placePleinTarif],
    '1234567',
    placeAvecRabais
  );
  assert.equal(avecRabais.status, 201);
  assert.equal(
    Number(avecRabais.donnees.reservation.montant_total),
    (Math.round(prixPour(placeAvecRabais) * 0.8) + prixPour(placePleinTarif)) / 100
  );
  assert.equal(avecRabais.donnees.rabaisEtudiantApplique, true);

  await retenir(spectateur.jeton, placeSansMatricule);
  const sansMatricule = await reserver(spectateur.jeton, [placeSansMatricule]);
  assert.equal(
    Number(sansMatricule.donnees.reservation.montant_total),
    prixPour(placeSansMatricule) / 100
  );
  assert.equal(sansMatricule.donnees.rabaisEtudiantApplique, false);

  await serveur.request(
    'PATCH',
    `/api/seances/${seanceId}/tarif-etudiant`,
    { rabaisEtudiant: false },
    gestionnaire.jeton
  );
  await retenir(spectateur.jeton, placeSansTarif);
  const tarifDesactive = await reserver(spectateur.jeton, [placeSansTarif], '1234567');
  assert.equal(
    Number(tarifDesactive.donnees.reservation.montant_total),
    prixPour(placeSansTarif) / 100
  );
  assert.equal(tarifDesactive.donnees.rabaisEtudiantApplique, false);
});

test('un matricule au mauvais format est refusé et ne donne pas le rabais', async () => {
  const gestionnaire = await creerCompte('gestionnaire');
  await serveur.request(
    'PATCH',
    `/api/seances/${seanceId}/tarif-etudiant`,
    { rabaisEtudiant: true },
    gestionnaire.jeton
  );
  const spectateur = await creerCompte();
  const [place, placeAvecPrefixe] = prendrePlaces(2);
  const [{ prix }] = await requete('SELECT prix FROM place_seance WHERE id = $1', [placeAvecPrefixe]);

  await retenir(spectateur.jeton, place);
  for (const matricule of ['abc', '123', '12345678', 'ETU-12345', 'x1234567']) {
    const refus = await reserver(spectateur.jeton, [place], matricule, place);
    assert.equal(refus.status, 400, `le matricule « ${matricule} » devrait être refusé`);
    assert.match(refus.donnees.error, /7 chiffres/);
  }
  assert.equal(await etatDeLaPlace(place), 'retenue');

  await retenir(spectateur.jeton, placeAvecPrefixe);
  const avecPrefixe = await reserver(spectateur.jeton, [placeAvecPrefixe], ' e1234567 ', placeAvecPrefixe);
  assert.equal(avecPrefixe.status, 201);
  assert.equal(avecPrefixe.donnees.rabaisEtudiantApplique, true);
  assert.equal(
    Number(avecPrefixe.donnees.reservation.montant_total),
    Math.round(Math.round(Number(prix) * 100) * 0.8) / 100
  );

  await serveur.request(
    'PATCH',
    `/api/seances/${seanceId}/tarif-etudiant`,
    { rabaisEtudiant: false },
    gestionnaire.jeton
  );
});

test('retenir puis réserver : 201, place vendue et code de billet', async () => {
  const { jeton } = await creerCompte();
  const [placeId] = prendrePlaces(1);

  assert.equal((await retenir(jeton, placeId)).status, 200);
  const { status, donnees } = await reserver(jeton, [placeId]);

  assert.equal(status, 201);
  assert.match(donnees.reservation.code_billet, /^PT-[A-F0-9]{8}$/);
  assert.equal(await etatDeLaPlace(placeId), 'vendue');
});

test('une place retenue par un autre spectateur ne peut pas être retenue ni réservée : 409', async () => {
  const premier = await creerCompte();
  const second = await creerCompte();
  const [placeId] = prendrePlaces(1);

  assert.equal((await retenir(premier.jeton, placeId)).status, 200);

  assert.equal((await retenir(second.jeton, placeId)).status, 409);
  assert.equal((await reserver(second.jeton, [placeId])).status, 409);
  assert.equal(await etatDeLaPlace(placeId), 'retenue');
});

test('une place déjà vendue ne peut plus être retenue : 409', async () => {
  const premier = await creerCompte();
  const second = await creerCompte();
  const [placeId] = prendrePlaces(1);
  await retenir(premier.jeton, placeId);
  await reserver(premier.jeton, [placeId]);

  const { status } = await retenir(second.jeton, placeId);

  assert.equal(status, 409);
});

test('deux spectateurs retiennent la même place en même temps : un seul gagne', async () => {
  const premier = await creerCompte();
  const second = await creerCompte();
  const [placeId] = prendrePlaces(1);

  const resultats = await Promise.all([retenir(premier.jeton, placeId), retenir(second.jeton, placeId)]);

  assert.deepEqual(resultats.map((r) => r.status).sort(), [200, 409]);
});

test('annuler avant la séance : 200, places libérées et réservation annulée', async () => {
  const { jeton } = await creerCompte();
  const [placeId] = prendrePlaces(1);
  await retenir(jeton, placeId);
  const { donnees } = await reserver(jeton, [placeId]);

  const { status } = await serveur.request('DELETE', `/api/reservations/${donnees.reservation.id}`, undefined, jeton);

  assert.equal(status, 200);
  assert.equal(await etatDeLaPlace(placeId), 'libre');
  const { donnees: liste } = await serveur.request('GET', '/api/reservations', undefined, jeton);
  assert.equal(liste.reservations.find((r: any) => r.id === donnees.reservation.id).statut, 'annulee');
});

test('annuler deux fois la même réservation : 409', async () => {
  const { jeton } = await creerCompte();
  const [placeId] = prendrePlaces(1);
  await retenir(jeton, placeId);
  const { donnees } = await reserver(jeton, [placeId]);
  await serveur.request('DELETE', `/api/reservations/${donnees.reservation.id}`, undefined, jeton);

  const { status } = await serveur.request('DELETE', `/api/reservations/${donnees.reservation.id}`, undefined, jeton);

  assert.equal(status, 409);
});

test('annuler la réservation d’un autre spectateur : 404 et la place reste vendue', async () => {
  const proprietaire = await creerCompte();
  const intrus = await creerCompte();
  const [placeId] = prendrePlaces(1);
  await retenir(proprietaire.jeton, placeId);
  const { donnees } = await reserver(proprietaire.jeton, [placeId]);

  const { status } = await serveur.request('DELETE', `/api/reservations/${donnees.reservation.id}`, undefined, intrus.jeton);

  assert.equal(status, 404);
  assert.equal(await etatDeLaPlace(placeId), 'vendue');
});

test('annuler après le début de la séance : 409 et la place reste vendue', async () => {
  const { jeton } = await creerCompte();
  const [placeId] = prendrePlaces(1);
  await retenir(jeton, placeId);
  const { donnees } = await reserver(jeton, [placeId]);
  await requete("UPDATE seance SET date_heure = NOW() - INTERVAL '1 hour' WHERE id = $1", [seanceId]);

  try {
    const { status } = await serveur.request('DELETE', `/api/reservations/${donnees.reservation.id}`, undefined, jeton);
    assert.equal(status, 409);
  } finally {
    await requete('UPDATE seance SET date_heure = $1 WHERE id = $2', [dateOriginale, seanceId]);
  }
  assert.equal(await etatDeLaPlace(placeId), 'vendue');
});

test('billet envoyé par courriel après la confirmation, avec le code et les places', async () => {
  const { courriel, jeton } = await creerCompte();
  const [placeId] = prendrePlaces(1);
  await retenir(jeton, placeId);

  const { status, donnees } = await reserver(jeton, [placeId]);
  const courrier = await attendreCourrier(courriel);

  assert.equal(status, 201);
  assert.equal(donnees.courrielEnvoye, true);
  assert.ok(courrier, 'Aucun courriel reçu par le faux serveur SMTP.');
  assert.ok(courrier.contenu.includes(donnees.reservation.code_billet));
  assert.match(courrier.contenu, /Subject: .*billet/i);
});

test('aucun courriel n’est envoyé quand la réservation échoue', async () => {
  const { courriel, jeton } = await creerCompte();
  const [placeId] = prendrePlaces(1);

  const { status } = await reserver(jeton, [placeId]);
  await new Promise((resolve) => setTimeout(resolve, 500));

  assert.equal(status, 409);
  assert.equal(courriers.some((c) => c.destinataire === courriel.toLowerCase()), false);
});

test('échec du courriel : la réservation reste confirmée et courrielEnvoye vaut false', async () => {
  process.env.SMTP_PORT = String(await portLibre());
  const serveurSansSmtp = await startServer();
  try {
    const courriel = courrielUnique();
    const motDePasse = 'motdepasse-test-1';
    await serveurSansSmtp.request('POST', '/api/auth/inscription', { nom: 'Sans Courriel', courriel, motDePasse });
    const { donnees: connexion } = await serveurSansSmtp.request('POST', '/api/auth/connexion', { courriel, motDePasse });
    const [placeId] = prendrePlaces(1);
    await serveurSansSmtp.request('POST', `/api/seances/${seanceId}/places/${placeId}/retenir`, undefined, connexion.token);

    const { status, donnees } = await serveurSansSmtp.request(
      'POST',
      '/api/reservations',
      { seanceId, placeIds: [placeId] },
      connexion.token
    );

    assert.equal(status, 201);
    assert.equal(donnees.courrielEnvoye, false);
    assert.equal(await etatDeLaPlace(placeId), 'vendue');
  } finally {
    await serveurSansSmtp.close();
  }
});

test('WebSocket : retenir, réserver et annuler diffusent place:etat_change à la séance', async () => {
  const { jeton } = await creerCompte();
  const [placeId] = prendrePlaces(1);
  const socket = await connecterSocket(seanceId);
  try {
    let evenement = ecouter(socket, 'place:etat_change');
    await retenir(jeton, placeId);
    assert.deepEqual((({ id, etat }) => ({ id, etat }))(await evenement), { id: String(placeId), etat: 'retenue' });

    evenement = ecouter(socket, 'place:etat_change');
    const { donnees } = await reserver(jeton, [placeId]);
    assert.deepEqual(await evenement, { id: String(placeId), etat: 'vendue' });

    evenement = ecouter(socket, 'place:etat_change');
    await serveur.request('DELETE', `/api/reservations/${donnees.reservation.id}`, undefined, jeton);
    assert.deepEqual(await evenement, { id: String(placeId), etat: 'libre' });
  } finally {
    socket.disconnect();
  }
});

test('WebSocket : une autre séance ne reçoit pas les changements', async () => {
  const { jeton } = await creerCompte();
  const [placeId] = prendrePlaces(1);
  const { donnees } = await serveur.request('GET', '/api/seances');
  const autre = donnees.seances.find((seance: any) => Number(seance.id) !== seanceId);
  const socket = await connecterSocket(Number(autre.id));
  try {
    const evenement = ecouter(socket, 'place:etat_change', 1000);
    await retenir(jeton, placeId);

    assert.equal(await evenement, undefined);
  } finally {
    socket.disconnect();
  }
});

test('le matricule valide applique 20 % à une seule place et le format invalide est refusé', async () => {
  await requete('UPDATE seance SET rabais_etudiant = TRUE WHERE id = $1', [seanceId]);
  try {
    const { jeton } = await creerCompte();
    const ids = prendrePlaces(2);
    await Promise.all(ids.map((id) => retenir(jeton, id)));

    const places = await requete(
      'SELECT id, prix FROM place_seance WHERE id = ANY($1::bigint[])',
      [ids]
    );
    const placeEtudianteId = ids[0];
    const prixEtudiantCentimes = Math.round(
      Number(places.find((place: any) => Number(place.id) === placeEtudianteId).prix) * 100
    );
    const sousTotalCentimes = places.reduce(
      (total: number, place: any) => total + Math.round(Number(place.prix) * 100),
      0
    );

    const formatInvalide = await reserver(jeton, ids, '123', placeEtudianteId);
    assert.equal(formatInvalide.status, 400);

    const { status, donnees } = await reserver(jeton, ids, ' e1234567 ', placeEtudianteId);
    assert.equal(status, 201);
    assert.equal(donnees.rabaisEtudiantApplique, true);
    assert.equal(
      Number(donnees.reservation.montant_total),
      (sousTotalCentimes - Math.round(prixEtudiantCentimes * 0.2)) / 100
    );
  } finally {
    await requete('UPDATE seance SET rabais_etudiant = $1 WHERE id = $2', [
      rabaisEtudiantOriginal,
      seanceId
    ]);
  }
});
