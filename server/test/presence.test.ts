import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { io as ouvrirSocket, type Socket } from 'socket.io-client';
import { startServer } from './helpers.js';

type Serveur = Awaited<ReturnType<typeof startServer>>;

let serveur: Serveur;

before(async () => {
  serveur = await startServer();
});

after(async () => {
  await serveur.close();
});

/** Attend le prochain événement de ce nom, ou undefined après 3 secondes. */
function ecouter(socket: Socket, evenement: string, delaiMs = 3000) {
  return new Promise<any>((resolve) => {
    const minuterie = setTimeout(() => resolve(undefined), delaiMs);
    socket.once(evenement, (donnees) => {
      clearTimeout(minuterie);
      resolve(donnees);
    });
  });
}

/** Ouvre une connexion, attend qu'elle soit prête. */
async function connecter() {
  const socket = ouvrirSocket(serveur.url, { transports: ['websocket'], forceNew: true });
  await new Promise<void>((resolve, reject) => {
    socket.on('connect', () => resolve());
    socket.on('connect_error', reject);
  });
  return socket;
}

test('présence : une personne qui rejoint une séance voit 1', async () => {
  const socket = await connecter();
  try {
    const presence = ecouter(socket, 'place:presence');
    socket.emit('seance:rejoindre', 1);
    assert.deepEqual(await presence, { total: 1 });
  } finally {
    socket.disconnect();
  }
});

test("présence : le nombre redescend quand une personne quitte la séance", async () => {
  const premier = await connecter();
  const deuxieme = await connecter();
  try {
    const vuParPremier = ecouter(premier, "place:presence");
    premier.emit("seance:rejoindre", 1);
    assert.deepEqual(await vuParPremier, { total: 1 });

    const arrivee = ecouter(premier, "place:presence");
    deuxieme.emit("seance:rejoindre", 1);
    assert.deepEqual(await arrivee, { total: 2 });

    const depart = ecouter(premier, "place:presence");
    deuxieme.emit("seance:quitter", 1);
    assert.deepEqual(await depart, { total: 1 });
  } finally {
    premier.disconnect();
    deuxieme.disconnect();
  }
});

test("présence : le nombre redescend quand une personne ferme son onglet", async () => {
  const premier = await connecter();
  const deuxieme = await connecter();
  try {
    const vuParPremier = ecouter(premier, "place:presence");
    premier.emit("seance:rejoindre", 1);
    await vuParPremier;

    const arrivee = ecouter(premier, "place:presence");
    deuxieme.emit("seance:rejoindre", 1);
    assert.deepEqual(await arrivee, { total: 2 });

    const depart = ecouter(premier, "place:presence");
    deuxieme.disconnect();
    assert.deepEqual(await depart, { total: 1 });
  } finally {
    premier.disconnect();
    deuxieme.disconnect();
  }
});

/** Rejoint une séance et attend la réponse du serveur, ou undefined après 3 secondes. */
function rejoindre(socket: Socket, id: unknown) {
  return new Promise<any>((resolve) => {
    const minuterie = setTimeout(() => resolve(undefined), 3000);
    socket.emit("seance:rejoindre", id, (reponse: unknown) => {
      clearTimeout(minuterie);
      resolve(reponse);
    });
  });
}

test("présence : un id de séance invalide est refusé", async () => {
  const socket = await connecter();
  try {
    for (const id of ["abc", -1, 0, 1.5, 999999999]) {
      assert.deepEqual(await rejoindre(socket, id), { ok: false });
    }
  } finally {
    socket.disconnect();
  }
});