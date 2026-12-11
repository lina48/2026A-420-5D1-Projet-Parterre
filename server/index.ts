import 'dotenv/config';
import express, { type NextFunction, type Request, type Response } from 'express';
import { createServer } from 'node:http';
import { randomBytes, randomUUID, timingSafeEqual } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Server } from 'socket.io';
import { pool } from './db/pool';
import { seed } from './db/seed';
import { asyncRoute, createToken, requireAuth, requireManager, type AuthRequest, type User } from './middleware/auth';
import { sendTicketEmail } from './email';

import { areSeatsAdjacent } from '../src/utils/groupSeats';

import {
  deliverSessionModificationNotifications,
  deliverSessionCancellationNotifications,
} from './session-notifications';

import {
  buildGitHubAuthorizationUrl,
  getGitHubOAuthConfig,
  getGitHubRedirectUri,
  getVerifiedGitHubIdentity,
} from './github-oauth';
import bcrypt from 'bcryptjs';


const app = express();
const httpServer = createServer(app);
const io = new Server(httpServer, { cors: { origin: process.env.CLIENT_ORIGIN ?? 'http://localhost:5173' } });
const port = Number(process.env.PORT ?? 4000);
const here = path.dirname(fileURLToPath(import.meta.url));
const FORMAT_MATRICULE_ETUDIANT = /^[eE]?\d{7}$/;

app.use(express.json());

app.post('/api/auth/connexion', asyncRoute(async (request, response) => {
  const { courriel, motDePasse } = request.body as { courriel?: string; motDePasse?: string };
  if (!courriel?.trim() || !motDePasse) return response.status(400).json({ error: 'Courriel et mot de passe requis.' });
  const { rows } = await pool.query(
    'SELECT id, nom, courriel, role, mot_de_passe_hash FROM utilisateur WHERE courriel = $1',
    [courriel.trim().toLowerCase()]
  );
  const row = rows[0];
  if (!row || !(await bcrypt.compare(motDePasse, row.mot_de_passe_hash))) {
    return response.status(401).json({ error: 'Courriel ou mot de passe invalide.' });
  }
  const user = { id: row.id, nom: row.nom, courriel: row.courriel, role: row.role };
  response.json({ token: createToken(user), user });
}));

app.get('/api/auth/github/status', asyncRoute(async (_request, response) => {
  response.json({ configured: Boolean(getGitHubOAuthConfig()) });
}));

app.get('/api/auth/github', asyncRoute(async (_request, response) => {
  const config = getGitHubOAuthConfig();
  if (!config) return response.status(503).json({ error: 'La connexion GitHub n’est pas configurée.' });

  const state = randomBytes(32).toString('hex');
  const secure = process.env.NODE_ENV === 'production' ? '; Secure' : '';
  response.append(
    'Set-Cookie',
    `github_oauth_state=${state}; HttpOnly; SameSite=Lax; Path=/api/auth/github; Max-Age=600${secure}`
  );
  response.redirect(302, buildGitHubAuthorizationUrl(config, state));
}));

app.get('/api/auth/github/callback', asyncRoute(async (request, response) => {
  const config = getGitHubOAuthConfig();
  if (!config) return response.status(503).send('La connexion GitHub n’est pas configurée.');

  const secure = process.env.NODE_ENV === 'production' ? '; Secure' : '';
  response.append(
    'Set-Cookie',
    `github_oauth_state=; HttpOnly; SameSite=Lax; Path=/api/auth/github; Max-Age=0${secure}`
  );
  const stateCookie = request.headers.cookie
    ?.split(';')
    .map((cookie) => cookie.trim())
    .find((cookie) => cookie.startsWith('github_oauth_state='))
    ?.slice('github_oauth_state='.length);
  const returnedState = typeof request.query.state === 'string' ? request.query.state : '';
  if (!stateCookie || !/^[a-f0-9]{64}$/.test(stateCookie) || !/^[a-f0-9]{64}$/.test(returnedState)) {
    return response.redirect(303, getGitHubRedirectUri(config, { oauth: 'github_state_error' }));
  }
  const cookieState = Buffer.from(stateCookie);
  const queryState = Buffer.from(returnedState);
  if (cookieState.length !== queryState.length || !timingSafeEqual(cookieState, queryState)) {
    return response.redirect(303, getGitHubRedirectUri(config, { oauth: 'github_state_error' }));
  }
  if (typeof request.query.error === 'string') {
    return response.redirect(303, getGitHubRedirectUri(config, { oauth: 'github_denied' }));
  }
  const code = typeof request.query.code === 'string' ? request.query.code : '';
  if (!code || code.length > 2048) {
    return response.redirect(303, getGitHubRedirectUri(config, { oauth: 'github_error' }));
  }

  let identity: Awaited<ReturnType<typeof getVerifiedGitHubIdentity>>;
  try {
    identity = await getVerifiedGitHubIdentity(config, code);
  } catch (error) {
    console.error('Échec de l’authentification OAuth GitHub.', error);
    return response.redirect(303, getGitHubRedirectUri(config, { oauth: 'github_error' }));
  }

  let { rows } = await pool.query(
    'SELECT id, nom, courriel, role FROM utilisateur WHERE github_id = $1',
    [identity.githubId]
  );
  let user = rows[0] as User | undefined;
  if (!user) {
    const existingEmail = await pool.query('SELECT id FROM utilisateur WHERE courriel = $1', [identity.email]);
    if (existingEmail.rows.length) {
      return response.redirect(303, getGitHubRedirectUri(config, { oauth: 'github_account_exists' }));
    }

    const passwordHash = await bcrypt.hash(randomBytes(48).toString('hex'), 10);
    const created = await pool.query(
      `INSERT INTO utilisateur (nom, courriel, mot_de_passe_hash, github_id)
       VALUES ($1, $2, $3, $4)
       ON CONFLICT DO NOTHING
       RETURNING id, nom, courriel, role`,
      [identity.name, identity.email, passwordHash, identity.githubId]
    );
    user = created.rows[0] as User | undefined;
    if (!user) {
      rows = (await pool.query(
        'SELECT id, nom, courriel, role FROM utilisateur WHERE github_id = $1',
        [identity.githubId]
      )).rows;
      user = rows[0] as User | undefined;
      if (!user) return response.redirect(303, getGitHubRedirectUri(config, { oauth: 'github_account_exists' }));
    }
  }

  const token = createToken(user);
  response.redirect(303, getGitHubRedirectUri(config, { access_token: token }));
}));

app.get('/api/auth/me', requireAuth, asyncRoute(async (request, response) => {
  const { rows } = await pool.query(
    'SELECT id, nom, courriel, role FROM utilisateur WHERE id = $1',
    [request.user!.id]
  );
  if (!rows.length) return response.status(401).json({ error: 'Ce compte n’existe plus.' });
  response.json({ user: rows[0] });
}));




const secret = process.env.JWT_SECRET ?? 'dev-secret-change-me';


app.post('/api/auth/inscription', asyncRoute(async (request, response) => {

  const { nom, courriel, motDePasse } = request.body as {
    nom?: string;
    courriel?: string;
    motDePasse?: string;
  };

  if (!nom?.trim() || !courriel?.trim() || !motDePasse || motDePasse.length < 8) {
    return response.status(400).json({
      error: 'Nom, courriel et mot de passe (8 caractères min.) requis.'
    });
  }

  const hash = await bcrypt.hash(motDePasse, 10);

  const { rows } = await pool.query(
    'INSERT INTO utilisateur (nom, courriel, mot_de_passe_hash) VALUES ($1, $2, $3) RETURNING id, nom, courriel, role',
    [
      nom.trim(),
      courriel.trim().toLowerCase(),
      hash
    ]
  );

  const user = rows[0] as User;
  const token = createToken(user);
  response.status(201).json({ token, user });
}));

async function seedInitialManager() {
  const name = process.env.INITIAL_ADMIN_NAME?.trim();
  const email = process.env.INITIAL_ADMIN_EMAIL?.trim().toLowerCase();
  const password = process.env.INITIAL_ADMIN_PASSWORD;
  const configuredValues = [name, email, password].filter(Boolean).length;
  if (configuredValues === 0) return;
  if (!name || !email || !password) {
    throw new Error('INITIAL_ADMIN_NAME, INITIAL_ADMIN_EMAIL et INITIAL_ADMIN_PASSWORD doivent être configurés ensemble.');
  }
  if (password.length < 12) throw new Error('INITIAL_ADMIN_PASSWORD doit contenir au moins 12 caractères.');

  const passwordHash = await bcrypt.hash(password, 10);
  const { rowCount } = await pool.query(
    `INSERT INTO utilisateur (nom, courriel, mot_de_passe_hash, role)
     VALUES ($1, $2, $3, 'gestionnaire')
     ON CONFLICT (courriel) DO NOTHING`,
    [name, email, passwordHash]
  );
  if (rowCount) console.log(`Compte gestionnaire initial créé pour ${email}.`);
}

async function seedDemoSpectator() {
  const name = process.env.DEMO_SPECTATOR_NAME?.trim();
  const email = process.env.DEMO_SPECTATOR_EMAIL?.trim().toLowerCase();
  const password = process.env.DEMO_SPECTATOR_PASSWORD;
  if (!name || !email || !password) return;

  const passwordHash = await bcrypt.hash(password, 10);
  const { rowCount } = await pool.query(
    `INSERT INTO utilisateur (nom, courriel, mot_de_passe_hash, role)
     VALUES ($1, $2, $3, 'spectateur')
     ON CONFLICT (courriel) DO NOTHING`,
    [name, email, passwordHash]
  );
  if (rowCount) console.log(`Compte spectateur de demonstration cree pour ${email}.`);
}


// Programmation glissante, comme au cinéma : avec ?jours=7, on ne garde que les séances
// d'aujourd'hui jusqu'à dans 7 jours (ce jour-là inclus), selon la date de Montréal.
// La fenêtre avance toute seule chaque jour. Sans paramètre : toutes les séances à venir.
const JOURS_MAX_PROGRAMMATION = 60;

app.get('/api/seances', asyncRoute(async (request, response) => {

  let jours: number | null = null;
  if (request.query.jours !== undefined) {
    jours = Number(request.query.jours);
    if (!Number.isInteger(jours) || jours < 1 || jours > JOURS_MAX_PROGRAMMATION) {
      return response.status(400).json({
        error: `Le nombre de jours doit être un entier entre 1 et ${JOURS_MAX_PROGRAMMATION}.`
      });
    }
  }

  const { rows } = await pool.query(
    `SELECT
       s.id,
       s.date_heure,
       s.statut,
       sa.nom AS salle,
       sa.lieu,
       f.titre,
       f.genre,
       f.duree_minutes,
       f.image_url,
       f.description,
       f.sous_titre,
       f.spectacle_type,
       s.rabais_etudiant,
       COUNT(ps.id) FILTER (WHERE ps.zone <> 'bloque' AND ps.etat <> 'bloquee')::int AS capacite,
       COUNT(ps.id) FILTER (WHERE ps.etat = 'libre' AND ps.zone <> 'bloque')::int AS places_disponibles
     FROM seance s
     JOIN salle sa ON sa.id = s.salle_id
     JOIN film f ON f.id = s.film_id
     JOIN place_seance ps ON ps.seance_id = s.id
     WHERE s.date_heure > NOW() AND s.statut = 'ouverte'
       AND ($1::int IS NULL OR s.date_heure < (
         ((NOW() AT TIME ZONE 'America/Toronto')::date + $1::int + 1)::timestamp AT TIME ZONE 'America/Toronto'
       ))
     GROUP BY s.id, sa.id, f.id
     ORDER BY s.date_heure`,
    [jours]
  );

  response.json({
    seances: rows
  });

}));

app.patch('/api/seances/:id/tarif-etudiant', requireAuth, requireManager, asyncRoute(async (request, response) => {
  const seanceId = Number(request.params.id);
  const { rabaisEtudiant } = request.body as { rabaisEtudiant?: unknown };
  if (!Number.isSafeInteger(seanceId) || seanceId < 1 || typeof rabaisEtudiant !== 'boolean') {
    return response.status(400).json({ error: 'Séance et état de la réduction étudiante valides requis.' });
  }

  const { rows } = await pool.query(
    'UPDATE seance SET rabais_etudiant = $1 WHERE id = $2 RETURNING rabais_etudiant',
    [rabaisEtudiant, seanceId]
  );
  if (!rows.length) {
    return response.status(404).json({ error: 'Séance introuvable.' });
  }

  response.json({ rabaisEtudiant: rows[0].rabais_etudiant });
}));


app.get('/api/seances/:id/plan', asyncRoute(async (request, response) => {

  const { rows } = await pool.query(
    `SELECT
       ps.id,
       p.rangee,
       p.numero,
       p.type,
       p.position_x,
       p.position_y,
       ps.etat,
       ps.zone,
       ps.prix,
       (ps.retenue_expire_a > NOW()) AS retenue_active
     FROM place_seance ps
     JOIN place p ON p.id = ps.place_id
     WHERE ps.seance_id = $1
     ORDER BY p.rangee, p.numero`,
    [request.params.id]
  );

  if (!rows.length) {
    return response.status(404).json({
      error: 'Séance introuvable.'
    });
  }

  response.json({
    places: rows
  });

}));


app.post('/api/seances/:id/places/:placeId/retenir', requireAuth, asyncRoute(async (request, response) => {
  const client = await pool.connect();
  let change: { id: number; etat: 'retenue'; expireA: string };
  try {
    await client.query('BEGIN');
    const { rows } = await client.query(
      `SELECT ps.*, s.date_heure, s.statut AS seance_statut
       FROM place_seance ps JOIN seance s ON s.id = ps.seance_id
       WHERE ps.seance_id = $1 AND ps.id = $2 FOR UPDATE OF ps`,
      [request.params.id, request.params.placeId]
    );
    const seat = rows[0];
    if (!seat) {
      await client.query('ROLLBACK');
      return response.status(404).json({ error: 'Place introuvable.' });
    }
    if (seat.seance_statut !== 'ouverte' || seat.date_heure <= new Date()) {
      await client.query('ROLLBACK');
      return response.status(409).json({ error: 'Cette séance n’accepte plus de réservation.' });
    }
    if (seat.zone === 'bloque' || seat.etat === 'bloquee') {
      await client.query('ROLLBACK');
      return response.status(409).json({ error: 'Cette place est bloquée.' });
    }
    if (seat.etat === 'vendue' || (seat.etat === 'retenue' && seat.retenue_expire_a > new Date() && seat.retenue_par_utilisateur_id !== request.user!.id)) {
      await client.query('ROLLBACK');
      return response.status(409).json({ error: 'Cette place vient d’être prise. Choisissez-en une autre.' });
    }
    const expires = new Date(Date.now() + 5 * 60 * 1000);
    await client.query(
      "UPDATE place_seance SET etat = 'retenue', retenue_par_utilisateur_id = $1, retenue_expire_a = $2 WHERE id = $3",
      [request.user!.id, expires, seat.id]
    );
    await client.query('COMMIT');
    change = { id: seat.id, etat: 'retenue', expireA: expires.toISOString() };
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
  io.to(`seance:${request.params.id}`).emit('place:etat_change', change);
  response.json({ place: change });
}));

app.post('/api/seances/:id/places/retenir-groupe', requireAuth, asyncRoute(async (request, response) => {
  const rawIds: unknown = request.body?.placeIds;
  const ids = Array.isArray(rawIds) ? [...new Set(rawIds.map(String))] : [];
  if (!ids.length || ids.length > 8 || ids.some((id) => !/^[1-9]\d*$/.test(id))) {
    return response.status(400).json({ error: 'Choisissez un groupe de 1 à 8 places valides.' });
  }

  const client = await pool.connect();
  let expires: Date;
  try {
    await client.query('BEGIN');
    const { rows } = await client.query(
      `SELECT ps.id, ps.etat, ps.zone, ps.retenue_expire_a, p.rangee, p.numero, p.position_x, p.position_y,
              s.date_heure, s.statut AS seance_statut
       FROM place_seance ps
       JOIN place p ON p.id = ps.place_id
       JOIN seance s ON s.id = ps.seance_id
       WHERE ps.seance_id = $1 AND ps.id = ANY($2::bigint[])
       FOR UPDATE OF ps`,
      [request.params.id, ids]
    );

    if (rows.length !== ids.length) {
      await client.query('ROLLBACK');
      return response.status(404).json({ error: 'Une ou plusieurs places sont introuvables.' });
    }

    const first = rows[0];
    if (first.seance_statut !== 'ouverte' || new Date(first.date_heure) <= new Date()) {
      await client.query('ROLLBACK');
      return response.status(409).json({ error: 'Cette séance n’accepte plus de réservation.' });
    }

    const { rows: layoutSeats } = await client.query(
      `SELECT p.rangee, p.numero, p.position_x, p.position_y
       FROM place_seance ps
       JOIN place p ON p.id = ps.place_id
       WHERE ps.seance_id = $1 AND p.rangee = ANY($2::varchar[])
       ORDER BY p.rangee, p.numero`,
      [request.params.id, [...new Set(rows.map((seat) => seat.rangee))]]
    );
    if (!areSeatsAdjacent(rows, layoutSeats)) {
      await client.query('ROLLBACK');
      return response.status(400).json({ error: 'Les places du groupe doivent être géométriquement proches et côte à côte.' });
    }

    if (rows.some((seat) =>
      seat.zone === 'bloque' || seat.etat === 'bloquee' || seat.etat === 'vendue' ||
      (seat.etat === 'retenue' && seat.retenue_expire_a > new Date())
    )) {
      await client.query('ROLLBACK');
      return response.status(409).json({ error: 'Une place du groupe vient d’être prise. Réessayez.' });
    }

    expires = new Date(Date.now() + 5 * 60 * 1000);
    await client.query(
      `UPDATE place_seance
       SET etat = 'retenue', retenue_par_utilisateur_id = $1, retenue_expire_a = $2
       WHERE id = ANY($3::bigint[])`,
      [request.user!.id, expires, ids]
    );
    await client.query('COMMIT');
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }

  const places = ids.map((id) => ({ id, etat: 'retenue' as const, expireA: expires.toISOString() }));
  places.forEach((place) => io.to(`seance:${request.params.id}`).emit('place:etat_change', place));
  response.json({ places });
}));

app.post('/api/reservations', requireAuth, asyncRoute(async (request, response) => {
  const {
    seanceId,
    placeIds,
    matriculeEtudiant: rawMatriculeEtudiant,
    placeEtudianteId: rawPlaceEtudianteId
  } = request.body as {
    seanceId?: string | number;
    placeIds?: Array<string | number>;
    matriculeEtudiant?: unknown;
    placeEtudianteId?: unknown;
  };
  const sessionId = typeof seanceId === 'string' || typeof seanceId === 'number' ? String(seanceId) : '';
  if (
    rawMatriculeEtudiant !== undefined &&
    (typeof rawMatriculeEtudiant !== 'string' || rawMatriculeEtudiant.length > 64)
  ) {
    return response.status(400).json({ error: 'Le matricule étudiant est invalide.' });
  }
  const matriculeEtudiant = typeof rawMatriculeEtudiant === 'string'
    ? rawMatriculeEtudiant.trim()
    : '';
  if (matriculeEtudiant && !FORMAT_MATRICULE_ETUDIANT.test(matriculeEtudiant)) {
    return response.status(400).json({
      error: 'Le matricule étudiant doit contenir 7 chiffres (ex. 1234567 ou e1234567).'
    });
  }
  if (
    rawPlaceEtudianteId !== undefined &&
    (!Number.isSafeInteger(rawPlaceEtudianteId) || Number(rawPlaceEtudianteId) < 1)
  ) {
    return response.status(400).json({ error: 'La place étudiante est invalide.' });
  }
  const placeEtudianteId = typeof rawPlaceEtudianteId === 'number' ? rawPlaceEtudianteId : undefined;
  const ids = Array.isArray(placeIds) ? [...new Set(placeIds.map(String))] : [];
  if (!/^[1-9]\d*$/.test(sessionId) || !ids.length || ids.length > 8 || ids.some((id) => !/^[1-9]\d*$/.test(id))) {
    return response.status(400).json({ error: 'Sélectionnez de 1 à 8 places valides.' });
  }
  if (placeEtudianteId !== undefined && !ids.includes(String(placeEtudianteId))) {
    return response.status(400).json({ error: 'La place étudiante doit faire partie de votre réservation.' });
  }

  const client = await pool.connect();
  let reservation: { id: number; code_billet: string; montant_total: string; creee_le: Date };
  let seats: Array<{
    id: number;
    rangee: string;
    numero: number;
    etat: string;
    zone: string;
    prix: number;
    retenue_par_utilisateur_id: number | null;
    retenue_expire_a: Date | null;
  }>;
  let show: { titre: string; date_heure: Date; rabais_etudiant: boolean };
  let ticketCodes: Array<{ placeId: number; code: string }> = [];
  try {
    await client.query('BEGIN');
    const { rows: shows } = await client.query(
      `SELECT s.statut, s.date_heure, s.rabais_etudiant, f.titre FROM seance s
       JOIN film f ON f.id = s.film_id
       WHERE s.id = $1 AND s.statut = 'ouverte' AND s.date_heure > NOW()
       FOR SHARE OF s`,
      [sessionId]
    );
    if (!shows.length) {
      await client.query('ROLLBACK');
      return response.status(409).json({ error: 'Cette séance n’accepte plus de réservation.' });
    }
    show = shows[0];
    const rabaisEtudiantApplique = show.rabais_etudiant && matriculeEtudiant.length > 0;
    if (rabaisEtudiantApplique && placeEtudianteId === undefined) {
      await client.query('ROLLBACK');
      return response.status(400).json({ error: 'Choisissez la place étudiante à réduire.' });
    }
    const result = await client.query(
      `SELECT ps.*, p.rangee, p.numero FROM place_seance ps
       JOIN place p ON p.id = ps.place_id
       WHERE ps.seance_id = $1 AND ps.id = ANY($2::bigint[])
       ORDER BY ps.id FOR UPDATE OF ps`,
      [sessionId, ids]
    );
    seats = result.rows;
    if (seats.length !== ids.length || seats.some((seat) =>
      seat.zone === 'bloque' ||
      seat.etat === 'bloquee' ||
      seat.etat !== 'retenue' ||
      seat.retenue_par_utilisateur_id !== request.user!.id ||
      !seat.retenue_expire_a ||
      seat.retenue_expire_a <= new Date()
    )) {
      await client.query('ROLLBACK');
      return response.status(409).json({ error: 'Une ou plusieurs rétentions ont expiré. Sélectionnez vos places à nouveau.' });
    }
    const code = `PT-${randomUUID().slice(0, 8).toUpperCase()}`;
    const montantAvantRabaisCentimes = seats.reduce(
      (total, seat) => total + Math.round(Number(seat.prix) * 100),
      0
    );
    const placeEtudiante = rabaisEtudiantApplique
      ? seats.find((seat) => Number(seat.id) === placeEtudianteId)
      : undefined;
    if (rabaisEtudiantApplique && !placeEtudiante) {
      await client.query('ROLLBACK');
      return response.status(400).json({ error: 'La place étudiante doit faire partie de votre réservation.' });
    }
    const rabaisCentimes = placeEtudiante
      ? Math.round(Math.round(Number(placeEtudiante.prix) * 100) * 0.2)
      : 0;
    const montantTotalCentimes = montantAvantRabaisCentimes - rabaisCentimes;
    const montantTotal = montantTotalCentimes / 100;
    const booking = await client.query(
      'INSERT INTO reservation (utilisateur_id, seance_id, code_billet, montant_total) VALUES ($1, $2, $3, $4) RETURNING id, code_billet, montant_total, creee_le',
      [request.user!.id, sessionId, code, montantTotal]
    );
    reservation = booking.rows[0];
    ticketCodes = [];
    for (const seat of seats) {
      const ticketCode = `PT-${randomBytes(8).toString('hex').toUpperCase()}`;
      await client.query(
        'INSERT INTO reservation_place (reservation_id, place_seance_id, seance_id, code_billet) VALUES ($1, $2, $3, $4)',
        [reservation.id, seat.id, sessionId, ticketCode]
      );
      ticketCodes.push({ placeId: seat.id, code: ticketCode });
    }
    await client.query(
      "UPDATE place_seance SET etat = 'vendue', retenue_par_utilisateur_id = NULL, retenue_expire_a = NULL WHERE id = ANY($1::bigint[])",
      [ids]
    );
    await client.query('COMMIT');
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }

  ids.forEach((id) => io.to(`seance:${sessionId}`).emit('place:etat_change', { id, etat: 'vendue' }));
  let courrielEnvoye = true;
  try {
    await sendTicketEmail({
      to: request.user!.courriel,
      name: request.user!.nom,
      title: show.titre,
      startsAt: new Date(show.date_heure),
      seatCodes: seats.map(({ rangee, numero }) => `${rangee}${numero}`),
      ticketCode: reservation.code_billet,
      tickets: seats.map((seat) => ({
        seatCode: `${seat.rangee}${seat.numero}`,
        code: ticketCodes.find((ticket) => ticket.placeId === seat.id)!.code
      })),
    });
  } catch (error) {
    courrielEnvoye = false;
    console.error('Courriel de billet non envoyé.', error);
  }
  response.status(201).json({
    reservation: {
      ...reservation,
      places: seats.map(({ id, rangee, numero }) => ({
        id,
        rangee,
        numero,
        code_billet: ticketCodes.find((ticket) => ticket.placeId === id)!.code
      }))
    },
    rabaisEtudiantApplique: show.rabais_etudiant && matriculeEtudiant.length > 0,
    courrielEnvoye,
  });
}));

app.post('/api/seances/:id/places/:placeId/bloquer', requireAuth, requireManager, asyncRoute(async (request, response) => {
  const { rows } = await pool.query(
    'SELECT id FROM place_seance WHERE seance_id = $1 AND id = $2',
    [request.params.id, request.params.placeId]
  );

  if (!rows[0]) {
    return response.status(404).json({ error: 'Place introuvable.' });
  }

  const { rowCount } = await pool.query(
    "UPDATE place_seance SET etat = 'bloquee' WHERE id = $1 AND etat = 'libre' AND zone <> 'bloque'",
    [rows[0].id]
  );

  if (!rowCount) {
    return response.status(409).json({ error: 'Seule une place libre peut être bloquée.' });
  }

  const change = { id: rows[0].id, etat: 'bloquee' };
  io.to(`seance:${request.params.id}`).emit('place:etat_change', change);
  response.json({ place: change });
}));


app.post('/api/seances/:id/places/:placeId/debloquer', requireAuth, requireManager, asyncRoute(async (request, response) => {
  const { rows } = await pool.query(
    'SELECT id FROM place_seance WHERE seance_id = $1 AND id = $2',
    [request.params.id, request.params.placeId]
  );

  if (!rows[0]) {
    return response.status(404).json({ error: 'Place introuvable.' });
  }

  const { rowCount } = await pool.query(
    "UPDATE place_seance SET etat = 'libre' WHERE id = $1 AND etat = 'bloquee' AND zone <> 'bloque'",
    [rows[0].id]
  );

  if (!rowCount) {
    return response.status(409).json({ error: 'Seule une place bloquée peut être débloquée.' });
  }

  const change = { id: rows[0].id, etat: 'libre' };
  io.to(`seance:${request.params.id}`).emit('place:etat_change', change);
  response.json({ place: change });
}));


app.get('/api/reservations', requireAuth, asyncRoute(async (request, response) => {

  const { rows } = await pool.query(
    `SELECT
       r.id,
       r.code_billet,
       r.montant_total,
       r.creee_le,
       r.statut,
       s.date_heure,
       f.titre,
       f.image_url,
       json_agg(
         json_build_object(
           'rangee', p.rangee,
           'numero', p.numero,
           'code_billet', rp.code_billet
         )
         ORDER BY p.rangee, p.numero
       ) AS places
     FROM reservation r
     JOIN seance s ON s.id = r.seance_id
     JOIN film f ON f.id = s.film_id
     JOIN reservation_place rp ON rp.reservation_id = r.id
     JOIN place_seance ps ON ps.id = rp.place_seance_id
     JOIN place p ON p.id = ps.place_id
     WHERE r.utilisateur_id = $1
     GROUP BY r.id, s.date_heure, f.titre, f.image_url
     ORDER BY r.creee_le DESC`,
    [request.user!.id]
  );

  response.json({
    reservations: rows
  });

}));


app.delete('/api/reservations/:id', requireAuth, asyncRoute(async (request, response) => {
  const client = await pool.connect();
  let seanceId: number;
  let releasedSeatIds: number[];
  try {
    await client.query('BEGIN');
    const { rows } = await client.query(
      `SELECT r.*, s.date_heure FROM reservation r
       JOIN seance s ON s.id = r.seance_id
       WHERE r.id = $1 AND r.utilisateur_id = $2 FOR UPDATE OF r`,
      [request.params.id, request.user!.id]
    );
    if (!rows.length) {
      await client.query('ROLLBACK');
      return response.status(404).json({ error: 'Réservation introuvable.' });
    }
    if (rows[0].statut !== 'confirmee' || rows[0].date_heure <= new Date()) {
      await client.query('ROLLBACK');
      return response.status(409).json({ error: 'Cette réservation ne peut plus être annulée.' });
    }
    seanceId = rows[0].seance_id;
    const { rows: seats } = await client.query(
      `SELECT ps.id FROM reservation_place rp
       JOIN place_seance ps ON ps.id = rp.place_seance_id
       WHERE rp.reservation_id = $1 AND rp.active = TRUE
       ORDER BY ps.id FOR UPDATE OF ps`,
      [request.params.id]
    );
    releasedSeatIds = seats.map(({ id }) => id);
    await client.query("UPDATE reservation SET statut = 'annulee' WHERE id = $1", [request.params.id]);
    await client.query('UPDATE reservation_place SET active = FALSE WHERE reservation_id = $1', [request.params.id]);
    await client.query(
      "UPDATE place_seance SET etat = 'libre' WHERE id = ANY($1::bigint[]) AND etat = 'vendue'",
      [releasedSeatIds]
    );
    await client.query('COMMIT');
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
  releasedSeatIds.forEach((id) => io.to(`seance:${seanceId}`).emit('place:etat_change', { id, etat: 'libre' }));
  response.json({ success: true });
}));


app.post('/api/gestion/validation-billet', requireAuth, requireManager, asyncRoute(async (request, response) => {
  const code = typeof request.body?.codeBillet === 'string'
    ? request.body.codeBillet.trim().toUpperCase()
    : '';

  if (!/^PT-(?:[A-F0-9]{8}|[A-F0-9]{16})$/.test(code)) {
    return response.status(400).json({ error: 'Le code du billet est invalide.' });
  }

  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    const { rows: ticketRows } = await client.query(
      `SELECT r.id, r.valide_le AS reservation_valide_le,
              rp.code_billet, rp.active, rp.valide_le, s.date_heure,
              f.titre, u.nom AS client, p.rangee, p.numero
       FROM reservation_place rp
       JOIN reservation r ON r.id = rp.reservation_id
       JOIN seance s ON s.id = r.seance_id
       JOIN film f ON f.id = s.film_id
       JOIN utilisateur u ON u.id = r.utilisateur_id
       JOIN place_seance ps ON ps.id = rp.place_seance_id
       JOIN place p ON p.id = ps.place_id
       WHERE rp.code_billet = $1 AND rp.code_billet IS NOT NULL
       FOR UPDATE OF rp, r`,
      [code]
    );

    if (ticketRows.length) {
      const ticket = ticketRows[0];
      const { rows: reservationRows } = await client.query('SELECT statut FROM reservation WHERE id = $1', [ticket.id]);
      if (reservationRows[0]?.statut !== 'confirmee' || !ticket.active) {
        await client.query('ROLLBACK');
        return response.status(409).json({ error: 'Ce billet est annulé et ne peut pas être utilisé.' });
      }
      if (ticket.reservation_valide_le) {
        await client.query('ROLLBACK');
        return response.status(409).json({
          error: 'Le billet de réservation a déjà été utilisé.',
          billet: ticket
        });
      }
      if (ticket.valide_le) {
        await client.query('ROLLBACK');
        return response.status(409).json({ error: 'Ce billet a déjà été utilisé.', billet: ticket });
      }
      if (new Date(ticket.date_heure) <= new Date()) {
        await client.query('ROLLBACK');
        return response.status(409).json({ error: 'Cette séance est déjà passée.' });
      }

      const { rows: validatedTicketRows } = await client.query(
        `UPDATE reservation_place
         SET valide_le = NOW(), valide_par_utilisateur_id = $1
         WHERE code_billet = $2 AND valide_le IS NULL AND active = TRUE
         RETURNING valide_le`,
        [request.user!.id, code]
      );
      if (!validatedTicketRows.length) {
        await client.query('ROLLBACK');
        return response.status(409).json({ error: 'Ce billet a déjà été utilisé.' });
      }

      await client.query('COMMIT');
      return response.json({
        success: true,
        billet: { ...ticket, valide_le: validatedTicketRows[0].valide_le, code_billet: ticket.code_billet }
      });
    }

    const { rows } = await client.query(
      `SELECT
         r.id,
         r.code_billet,
         r.statut,
         r.valide_le,
         s.date_heure,
         f.titre,
         u.nom AS client
       FROM reservation r
       JOIN seance s ON s.id = r.seance_id
       JOIN film f ON f.id = s.film_id
       JOIN utilisateur u ON u.id = r.utilisateur_id
       WHERE r.code_billet = $1
       FOR UPDATE OF r`,
      [code]
    );
    const reservation = rows[0];

    if (!reservation) {
      await client.query('ROLLBACK');
      return response.status(404).json({ error: 'Billet introuvable.' });
    }

    if (reservation.statut !== 'confirmee') {
      await client.query('ROLLBACK');
      return response.status(409).json({ error: 'Ce billet est annulé et ne peut pas être utilisé.' });
    }

    if (reservation.valide_le) {
      await client.query('ROLLBACK');
      return response.status(409).json({
        error: 'Ce billet a déjà été utilisé.',
        billet: reservation
      });
    }

    if (new Date(reservation.date_heure) <= new Date()) {
      await client.query('ROLLBACK');
      return response.status(409).json({ error: 'Cette séance est déjà passée.' });
    }

    const { rows: individuallyValidatedRows } = await client.query(
      `SELECT 1 FROM reservation_place
       WHERE reservation_id = $1 AND active = TRUE AND valide_le IS NOT NULL
       LIMIT 1 FOR UPDATE`,
      [reservation.id]
    );
    if (individuallyValidatedRows.length) {
      await client.query('ROLLBACK');
      return response.status(409).json({
        error: 'Un billet individuel de cette réservation a déjà été utilisé.',
        billet: reservation
      });
    }

    const { rows: validatedRows } = await client.query(
      `UPDATE reservation
       SET valide_le = NOW(), valide_par_utilisateur_id = $1
       WHERE id = $2 AND valide_le IS NULL
       RETURNING id, code_billet, valide_le`,
      [request.user!.id, reservation.id]
    );

    if (!validatedRows.length) {
      await client.query('ROLLBACK');
      return response.status(409).json({ error: 'Ce billet a déjà été utilisé.' });
    }

    await client.query(
      `UPDATE reservation_place
       SET valide_le = NOW(), valide_par_utilisateur_id = $1
       WHERE reservation_id = $2 AND active = TRUE AND valide_le IS NULL`,
      [request.user!.id, reservation.id]
    );

    await client.query('COMMIT');
    response.json({
      success: true,
      billet: {
        ...reservation,
        valide_le: validatedRows[0].valide_le
      }
    });
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}));


/* =========================
   DASHBOARD GESTIONNAIRE
========================= */

app.get(
  '/api/gestion/exports/places-vendues.csv',
  requireAuth,
  requireManager,
  asyncRoute(async (_request, response) => {
    const { rows } = await pool.query<{
      seance_id: string;
      titre: string;
      date_heure: Date;
      salle: string;
      rangee: string;
      numero: number;
      reference_commande: string;
      prix_paye: string;
    }>(
      `SELECT
         s.id AS seance_id,
         f.titre,
         s.date_heure,
         sa.nom AS salle,
         p.rangee,
         p.numero,
         r.code_billet AS reference_commande,
         ps.prix AS prix_paye
       FROM reservation r
       JOIN reservation_place rp
         ON rp.reservation_id = r.id
       JOIN place_seance ps
         ON ps.id = rp.place_seance_id
       JOIN place p
         ON p.id = ps.place_id
       JOIN seance s
         ON s.id = r.seance_id
       JOIN salle sa
         ON sa.id = s.salle_id
       JOIN film f
         ON f.id = s.film_id
       WHERE r.statut = 'confirmee'
         AND rp.active = TRUE
         AND ps.etat = 'vendue'
       ORDER BY
         s.date_heure,
         s.id,
         p.rangee,
         p.numero,
         r.id`
    );

    function csvCell(value: unknown) {
      const text = String(value ?? '');
      const safe = /^\s*[=+\-@]/.test(text)
        ? `'${text}`
        : text;

      return `"${safe.replace(/"/g, '""')}"`;
    }

    const headers = [
      'Séance',
      'Date et heure',
      'Salle',
      'Numéro de place',
      'Référence de commande',
      'Prix de la place ($)',
    ];

    const lines = [
      headers.map(csvCell).join(';'),
    ];

    for (const row of rows) {
      const date = new Date(row.date_heure);

      const dateFormatee = date.toLocaleString('fr-CA', {
        timeZone: 'America/Toronto',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
        hour12: false,
      });

      const prix = Number(row.prix_paye)
        .toFixed(2)
        .replace('.', ',');

      const values = [
        `${row.titre} (#${row.seance_id})`,
        dateFormatee,
        row.salle,
        `${row.rangee}${row.numero}`,
        row.reference_commande,
        prix,
      ];

      lines.push(values.map(csvCell).join(';'));
    }

    const csv = '\uFEFF' + lines.join('\r\n') + '\r\n';

    const today = new Date().toISOString().slice(0, 10);

    response.setHeader(
      'Content-Type',
      'text/csv; charset=utf-8'
    );

    response.setHeader(
      'Content-Disposition',
      `attachment; filename="parterre-ventes-${today}.csv"`
    );

    response.setHeader('Cache-Control', 'no-store');

    response.status(200).send(csv);
  })
);


app.get('/api/gestion/dashboard', requireAuth, requireManager, asyncRoute(async (_request, response) => {

  const statsResult = await pool.query(
    `SELECT
       COALESCE((
         SELECT SUM(r.montant_total)
         FROM reservation r
         WHERE r.creee_le >= NOW() - INTERVAL '7 days'
           AND r.statut = 'confirmee'
       ), 0)::numeric AS revenus7j,

       (
         SELECT COUNT(*)
         FROM reservation_place rp
         JOIN reservation r ON r.id = rp.reservation_id
         WHERE rp.active = TRUE
           AND r.statut = 'confirmee'
       )::int AS billets_vendus,

       COALESCE((
         SELECT ROUND(
           100.0 *
           COUNT(*) FILTER (
             WHERE ps.etat = 'vendue'
               AND ps.zone <> 'bloque'
           )
           /
           NULLIF(
             COUNT(*) FILTER (
               WHERE ps.zone <> 'bloque'
             ),
             0
           )
         )
         FROM place_seance ps
       ), 0)::int AS taux_remplissage,

       (
         SELECT COUNT(*)
         FROM seance
         WHERE statut = 'ouverte'
           AND date_heure >= NOW()
       )::int AS seances_actives`
  );

  const revenueResult = await pool.query(
    `SELECT
       CASE EXTRACT(ISODOW FROM jour)
         WHEN 1 THEN 'Lun'
         WHEN 2 THEN 'Mar'
         WHEN 3 THEN 'Mer'
         WHEN 4 THEN 'Jeu'
         WHEN 5 THEN 'Ven'
         WHEN 6 THEN 'Sam'
         ELSE 'Dim'
       END AS jour,

       COALESCE(
         SUM(r.montant_total),
         0
       )::numeric AS montant

     FROM generate_series(
       CURRENT_DATE - INTERVAL '6 days',
       CURRENT_DATE,
       INTERVAL '1 day'
     ) AS jour

     LEFT JOIN reservation r
       ON DATE(r.creee_le) = DATE(jour)
       AND r.statut = 'confirmee'

     GROUP BY jour
     ORDER BY jour`
  );

  const reservationsResult = await pool.query(
    `SELECT
       r.id,
       u.nom AS client,
       f.titre AS spectacle,

       COALESCE(
         STRING_AGG(
           p.rangee || p.numero::text,
           ', '
           ORDER BY p.rangee, p.numero
         ),
         ''
       ) AS places,

       r.montant_total AS montant,
       r.statut

     FROM reservation r
     JOIN utilisateur u ON u.id = r.utilisateur_id
     JOIN seance s ON s.id = r.seance_id
     JOIN film f ON f.id = s.film_id

     LEFT JOIN reservation_place rp
       ON rp.reservation_id = r.id
       AND rp.active = TRUE

     LEFT JOIN place_seance ps
       ON ps.id = rp.place_seance_id

     LEFT JOIN place p
       ON p.id = ps.place_id

     GROUP BY
       r.id,
       u.nom,
       f.titre

     ORDER BY r.creee_le DESC
     LIMIT 5`
  );

  const sessionsResult = await pool.query(
    `SELECT
       s.id,
       f.titre,
       f.sous_titre,
       f.spectacle_type,
       s.date_heure,
       s.rabais_etudiant,
       sa.nom AS salle,

       COUNT(ps.id)
         FILTER (
           WHERE ps.zone <> 'bloque'
         )::int AS capacite,

       COUNT(ps.id)
         FILTER (
           WHERE ps.etat = 'libre'
             AND ps.zone <> 'bloque'
         )::int AS disponible,

       COALESCE(
         ROUND(
           100.0 *
           COUNT(ps.id)
             FILTER (
               WHERE ps.etat = 'vendue'
                 AND ps.zone <> 'bloque'
             )
           /
           NULLIF(
             COUNT(ps.id)
               FILTER (
                 WHERE ps.zone <> 'bloque'
               ),
             0
           )
         ),
         0
       )::int AS remplissage

     FROM seance s
     JOIN film f ON f.id = s.film_id
     JOIN salle sa ON sa.id = s.salle_id
     LEFT JOIN place_seance ps ON ps.seance_id = s.id

     WHERE s.statut <> 'annulee'

     GROUP BY
       s.id,
       f.id,
       sa.id

     ORDER BY s.date_heure DESC
     LIMIT 20`
  );

  const stats = statsResult.rows[0];

  response.json({
    stats: {
      revenus7j: Number(stats.revenus7j),
      billetsVendus: Number(stats.billets_vendus),
      tauxRemplissage: Number(stats.taux_remplissage),
      seancesActives: Number(stats.seances_actives)
    },

    revenus: revenueResult.rows.map((row) => ({
      jour: row.jour,
      montant: Number(row.montant)
    })),

    reservations: reservationsResult.rows.map((row) => ({
      ...row,
      montant: Number(row.montant)
    })),

    seances: sessionsResult.rows.map((row) => ({
      ...row,
      capacite: Number(row.capacite),
      disponible: Number(row.disponible),
      remplissage: Number(row.remplissage)
    }))
  });

}));


app.get('/api/gestion/seances/:id/modifier', requireAuth, requireManager, asyncRoute(async (request, response) => {
  if (typeof request.params.id !== 'string' || !/^[1-9]\d*$/.test(request.params.id)) {
    return response.status(400).json({ error: 'Identifiant de séance invalide.' });
  }

  const { rows } = await pool.query(
    `SELECT s.id, s.date_heure, s.statut, f.titre, sa.nom AS salle, sa.lieu,
            (SELECT COUNT(*)::int FROM reservation r
             WHERE r.seance_id = s.id AND r.statut = 'confirmee') AS reservations_confirmees
     FROM seance s
     JOIN film f ON f.id = s.film_id
     JOIN salle sa ON sa.id = s.salle_id
     WHERE s.id = $1`,
    [request.params.id]
  );

  if (!rows.length) {
    return response.status(404).json({ error: 'Séance introuvable.' });
  }

  response.json({ seance: rows[0] });
}));


app.get('/api/gestion/seances/:id/modifications', requireAuth, requireManager, asyncRoute(async (request, response) => {
  if (typeof request.params.id !== 'string' || !/^[1-9]\d*$/.test(request.params.id)) {
    return response.status(400).json({ error: 'Identifiant de séance invalide.' });
  }

  const { rows } = await pool.query(
    `SELECT m.id, m.ancienne_date_heure, m.nouvelle_date_heure,
            m.motif, m.creee_le,
            COUNT(n.id)::int AS total,
            COUNT(n.id) FILTER (WHERE n.statut = 'envoye')::int AS envoyes,
            COUNT(n.id) FILTER (WHERE n.statut = 'erreur')::int AS echecs,
            COUNT(n.id) FILTER (WHERE n.statut IN ('en_attente', 'en_cours'))::int AS en_attente
     FROM modification_seance m
     LEFT JOIN notification_modification_seance n
       ON n.modification_id = m.id
     WHERE m.seance_id = $1
     GROUP BY m.id
     ORDER BY m.creee_le DESC`,
    [request.params.id]
  );

  response.json({ modifications: rows });
}));


app.patch('/api/gestion/seances/:id', requireAuth, requireManager, asyncRoute(async (request, response) => {
  if (typeof request.params.id !== 'string' || !/^[1-9]\d*$/.test(request.params.id)) {
    return response.status(400).json({ error: 'Identifiant de séance invalide.' });
  }

  
const { dateHeure, motif } = request.body ?? {};

if (
  typeof dateHeure !== 'string' ||
  !/^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])T([01]\d|2[0-3]):[0-5]\d:[0-5]\d\.\d{3}Z$/.test(dateHeure)
) {
  return response.status(400).json({
    error: 'Le format de la date est invalide.',
  });
}

const date = new Date(dateHeure);

if (
  !Number.isFinite(date.getTime()) ||
  date.toISOString() !== dateHeure
) {
  return response.status(400).json({
    error: 'La date fournie est impossible ou invalide.',
  });
}

if (date.getTime() <= Date.now()) {
  return response.status(400).json({
    error: 'La nouvelle date doit être dans le futur.',
  });
}


  if (
    motif !== undefined &&
    (typeof motif !== 'string' || motif.length > 500)
  ) {
    return response.status(400).json({
      error: 'Le motif ne doit pas dépasser 500 caractères.'
    });
  }

  const client = await pool.connect();

  let modificationId: number;
  let destinataires = 0;

  try {
    await client.query('BEGIN');

    const { rows } = await client.query(
      `SELECT s.id, s.date_heure, s.statut
       FROM seance s
       WHERE s.id = $1
       FOR UPDATE OF s`,
      [request.params.id]
    );

    const seance = rows[0];

    if (!seance) {
      await client.query('ROLLBACK');
      return response.status(404).json({
        error: 'Séance introuvable.'
      });
    }

    if (
      seance.statut !== 'ouverte' ||
      new Date(seance.date_heure).getTime() <= Date.now()
    ) {
      await client.query('ROLLBACK');
      return response.status(409).json({
        error: 'Seules les séances ouvertes et à venir peuvent être modifiées.'
      });
    }

    if (new Date(seance.date_heure).getTime() === date.getTime()) {
      await client.query('ROLLBACK');
      return response.status(400).json({
        error: 'La date n’a pas changé.'
      });
    }

    await client.query(
      'UPDATE seance SET date_heure = $1 WHERE id = $2',
      [date, seance.id]
    );

    const { rows: modifications } = await client.query(
      `INSERT INTO modification_seance
       (seance_id, ancienne_date_heure, nouvelle_date_heure, motif, modifiee_par)
       VALUES ($1, $2, $3, $4, $5)
       RETURNING id`,
      [
        seance.id,
        seance.date_heure,
        date,
        motif?.trim() || null,
        request.user!.id
      ]
    );

    modificationId = Number(modifications[0].id);

    const result = await client.query(
      `INSERT INTO notification_modification_seance
       (modification_id, reservation_id, courriel, nom_client, code_billet, places)
       SELECT
         $1,
         r.id,
         u.courriel,
         u.nom,
         r.code_billet,
         COALESCE(
           STRING_AGG(
             p.rangee || p.numero::text,
             ', '
             ORDER BY p.rangee, p.numero
           ),
           ''
         )
       FROM reservation r
       JOIN utilisateur u ON u.id = r.utilisateur_id
       LEFT JOIN reservation_place rp
         ON rp.reservation_id = r.id AND rp.active = TRUE
       LEFT JOIN place_seance ps
         ON ps.id = rp.place_seance_id
       LEFT JOIN place p
         ON p.id = ps.place_id
       WHERE r.seance_id = $2
         AND r.statut = 'confirmee'
       GROUP BY r.id, u.id
       RETURNING id`,
      [modificationId, seance.id]
    );

    destinataires = result.rowCount ?? 0;

    await client.query('COMMIT');

  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }

  if (destinataires > 0) {
    void deliverSessionModificationNotifications().catch((error) => {
      console.error(
        'Erreur de traitement des courriels de modification.',
        error
      );
    });
  }

  response.json({
    success: true,
    modificationId,
    destinataires,
    message: 'Séance modifiée. Notifications enregistrées pour envoi.'
  });
}));


app.delete(
  '/api/gestion/seances/:id',
  requireAuth,
  requireManager,
  asyncRoute(async (request, response) => {
    const seanceId = request.params.id;
    const rawMotif: unknown = request.body?.motif;

    if (
      typeof seanceId !== 'string' ||
      !/^[1-9]\d*$/.test(seanceId)
    ) {
      return response.status(400).json({
        error: 'Identifiant de séance invalide.',
      });
    }

    if (
      rawMotif !== undefined &&
      (
        typeof rawMotif !== 'string' ||
        rawMotif.length > 500
      )
    ) {
      return response.status(400).json({
        error: 'Le motif doit contenir au maximum 500 caractères.',
      });
    }

    const motif =
      typeof rawMotif === 'string'
        ? rawMotif.trim() || null
        : null;

    const client = await pool.connect();

    let destinataires = 0;

    try {
      await client.query('BEGIN');

      const { rows } = await client.query(
        `SELECT
           s.id,
           s.date_heure,
           s.statut,
           f.titre
         FROM seance s
         JOIN film f ON f.id = s.film_id
         WHERE s.id = $1
         FOR UPDATE OF s`,
        [seanceId]
      );

      const seance = rows[0];

      if (!seance) {
        await client.query('ROLLBACK');

        return response.status(404).json({
          error: 'Séance introuvable.',
        });
      }

      if (seance.statut === 'annulee') {
        await client.query('ROLLBACK');

        return response.status(409).json({
          error: 'Cette séance a déjà été annulée.',
        });
      }

      if (
        new Date(seance.date_heure).getTime() <= Date.now()
      ) {
        await client.query('ROLLBACK');

        return response.status(409).json({
          error: 'Une séance déjà passée ne peut pas être annulée.',
        });
      }

      await client.query(
        `SELECT id
         FROM reservation
         WHERE seance_id = $1
         ORDER BY id
         FOR UPDATE`,
        [seanceId]
      );

      const notifications = await client.query(
        `INSERT INTO notification_annulation_seance (
           seance_id,
           reservation_id,
           courriel,
           nom_client,
           titre,
           date_heure,
           code_billet,
           places,
           motif
         )
         SELECT
           $1,
           r.id,
           u.courriel,
           u.nom,
           $2,
           $3,
           r.code_billet,
           COALESCE(
             STRING_AGG(
               p.rangee || p.numero::text,
               ', '
               ORDER BY p.rangee, p.numero
             ),
             ''
           ),
           $4
         FROM reservation r
         JOIN utilisateur u
           ON u.id = r.utilisateur_id
         LEFT JOIN reservation_place rp
           ON rp.reservation_id = r.id
           AND rp.active = TRUE
         LEFT JOIN place_seance ps
           ON ps.id = rp.place_seance_id
         LEFT JOIN place p
           ON p.id = ps.place_id
         WHERE r.seance_id = $1
           AND r.statut = 'confirmee'
         GROUP BY r.id, u.id
         ON CONFLICT (seance_id, reservation_id)
         DO NOTHING
         RETURNING id`,
        [
          seanceId,
          seance.titre,
          seance.date_heure,
          motif,
        ]
      );

      destinataires = notifications.rowCount ?? 0;

      await client.query(
        `UPDATE seance
         SET statut = 'annulee',
             annulee_le = NOW(),
             motif_annulation = $2,
             annulee_par_utilisateur_id = $3
         WHERE id = $1`,
        [
          seanceId,
          motif,
          request.user!.id,
        ]
      );

      await client.query(
        `UPDATE reservation
         SET statut = 'annulee'
         WHERE seance_id = $1
           AND statut = 'confirmee'`,
        [seanceId]
      );

      await client.query(
        `UPDATE reservation_place
         SET active = FALSE
         WHERE seance_id = $1`,
        [seanceId]
      );

      await client.query(
        `UPDATE place_seance
         SET etat = 'libre',
             retenue_par_utilisateur_id = NULL,
             retenue_expire_a = NULL
         WHERE seance_id = $1
           AND etat IN ('vendue', 'retenue')`,
        [seanceId]
      );

      await client.query('COMMIT');
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }

    io.to(`seance:${seanceId}`).emit(
      'seance:annulee',
      { id: Number(seanceId) }
    );

    if (destinataires > 0) {
      void deliverSessionCancellationNotifications().catch(
        (error) => {
          console.error(
            'Erreur des notifications d’annulation.',
            error
          );
        }
      );
    }

    return response.json({
      success: true,
      destinataires,
      message:
        'Séance annulée. Notifications enregistrées pour envoi.',
    });
  })
);



app.post('/api/gestion/seances/:id/notifications/reessayer', requireAuth, requireManager, asyncRoute(async (request, response) => {
  if (typeof request.params.id !== 'string' || !/^[1-9]\d*$/.test(request.params.id)) {
    return response.status(400).json({
      error: 'Identifiant de séance invalide.'
    });
  }

  const { rowCount } = await pool.query(
    `UPDATE notification_modification_seance n
     SET
       statut = 'en_attente',
       tentatives = 0,
       prochain_essai_a = NOW(),
       erreur = NULL
     FROM modification_seance m
     WHERE n.modification_id = m.id
       AND m.seance_id = $1
       AND n.statut = 'erreur'`,
    [request.params.id]
  );

  if (rowCount) {
    void deliverSessionModificationNotifications().catch((error) => {
      console.error('Impossible de relancer les notifications.', error);
    });
  }

  response.json({
    relancees: rowCount ?? 0
  });
}));


/* =========================
   CRÉATION D'UNE SÉANCE
========================= */

app.post('/api/seances', requireAuth, requireManager, asyncRoute(async (request, response) => {

  const {
    titre,
    sousTitre,
    type,
    genre,
    dateHeure,
    duree,
    dureeMinutes,
    salle,
    lieu,
    imageUrl,
    rangees,
    siegesParRangee,
    plan,
    planLibre,
    tarifs,
    rabaisEtudiant
  } = request.body;

  const starts = new Date(dateHeure);

  if (!titre?.trim() || !Number.isFinite(starts.getTime())) {
    return response.status(400).json({
      error: 'Titre et date de séance valides requis.'
    });
  }
  if (rabaisEtudiant !== undefined && typeof rabaisEtudiant !== 'boolean') {
    return response.status(400).json({ error: 'L’état de la réduction étudiante est invalide.' });
  }

  const freePlan = Array.isArray(planLibre) ? planLibre : null;
  if ((!Array.isArray(plan) || !plan.length) && (!freePlan || !freePlan.length)) {
    return response.status(400).json({
      error: 'Le plan de salle est requis.'
    });
  }

  let invalidFreeSeatIndex: number | null = null;
  const sanitizedFreePlan = freePlan
    ? freePlan.map((seat, index) => {
        const x = Number(seat?.x);
        const y = Number(seat?.y);
        if (!Number.isFinite(x) || !Number.isFinite(y) || x < 0 || x > 100 || y < 0 || y > 100) {
          invalidFreeSeatIndex = index + 1;
        }

        const zone = ['vip', 'standard', 'economique', 'bloque'].includes(seat?.zone)
          ? seat.zone
          : 'standard';
        const row = typeof seat?.rangee === 'string' && /^[A-Z]$/.test(seat.rangee.trim().toUpperCase())
          ? seat.rangee.trim().toUpperCase()
          : String.fromCharCode(65 + Math.max(0, Math.min(25, Math.floor((Number.isFinite(y) ? y : 0) / 10))));
        return { row, x, y, zone };
      })
    : null;

  if (invalidFreeSeatIndex !== null) {
    return response.status(400).json({
      error: `Le siège libre #${invalidFreeSeatIndex} a des coordonnées invalides.`
    });
  }

  const totalRows = sanitizedFreePlan ? 1 : (Number(rangees) || plan.length);
  const totalColumns = sanitizedFreePlan ? 1 : (Number(siegesParRangee) || plan[0]?.length || 0);

  if (totalRows < 1 || totalColumns < 1) {
    return response.status(400).json({
      error: 'Le plan de salle est invalide.'
    });
  }

  const client = await pool.connect();

  try {

    await client.query('BEGIN');

    const film = await client.query(
      `INSERT INTO film (
        titre,
        duree_minutes,
        genre,
        image_url,
        sous_titre,
        spectacle_type
      )
      VALUES ($1, $2, $3, $4, $5, $6)
      RETURNING id`,
      [
        titre.trim(),
        Number(duree ?? dureeMinutes) || 110,
        genre?.trim() || 'Cinéma',
        imageUrl?.trim() || null,
        sousTitre?.trim() || null,
        type === 'theatre' ? 'theatre' : 'cinema'
      ]
    );

    const capacite = sanitizedFreePlan
      ? sanitizedFreePlan.filter((seat) => seat.zone !== 'bloque').length
      : plan
          .flat()
          .filter((zone: string) => zone !== 'bloque' && zone !== 'vide')
          .length;

    if (capacite < 1) {
      await client.query('ROLLBACK');
      return response.status(400).json({
        error: 'Le plan doit contenir au moins une place.'
      });
    }

    const room = await client.query(
      `INSERT INTO salle (
        nom,
        capacite,
        lieu
      )
      VALUES ($1, $2, $3)
      RETURNING id`,
      [
        salle?.trim() || 'Salle Lumière',
        capacite,
        lieu?.trim() || ''
      ]
    );

    const show = await client.query(
      'INSERT INTO seance (salle_id, film_id, date_heure, rabais_etudiant) VALUES ($1, $2, $3, $4) RETURNING id',
      [
        room.rows[0].id,
        film.rows[0].id,
        starts,
        rabaisEtudiant === true
      ]
    );

    if (sanitizedFreePlan) {
      const byRow = new Map<string, Array<{ x: number; y: number; zone: string }>>();
      for (const seat of sanitizedFreePlan) {
        const rowSeats = byRow.get(seat.row) ?? [];
        rowSeats.push({ x: seat.x, y: seat.y, zone: seat.zone });
        byRow.set(seat.row, rowSeats);
      }

      for (const [row, rowSeats] of [...byRow.entries()].sort(([a], [b]) => a.localeCompare(b))) {
        rowSeats.sort((a, b) => a.x - b.x);
        for (const [index, freeSeat] of rowSeats.entries()) {
          const number = index + 1;
          const zone = freeSeat.zone;
          const seat = await client.query(
            'INSERT INTO place (salle_id, rangee, numero, type, position_x, position_y) VALUES ($1, $2, $3, $4, $5, $6) RETURNING id',
            [room.rows[0].id, row, number, 'standard', freeSeat.x, freeSeat.y]
          );
          const prix = zone === 'vip'
            ? Number(tarifs?.vip) || 45
            : zone === 'economique'
              ? Number(tarifs?.economique) || 12
              : zone === 'bloque'
                ? 0
                : Number(tarifs?.standard) || 22;

          await client.query(
            `INSERT INTO place_seance (place_id, salle_id, seance_id, etat, zone, prix)
             VALUES ($1, $2, $3, $4, $5, $6)`,
            [seat.rows[0].id, room.rows[0].id, show.rows[0].id,
              zone === 'bloque' ? 'bloquee' : 'libre', zone, prix]
          );
        }
      }
    } else {
      for (let rowIndex = 0; rowIndex < totalRows; rowIndex += 1) {
        const row = String.fromCharCode(65 + rowIndex);

        for (let columnIndex = 0; columnIndex < totalColumns; columnIndex += 1) {
          const number = columnIndex + 1;
          const zone = plan[rowIndex]?.[columnIndex] ?? 'standard';
          if (zone === 'vide') continue;

          const seat = await client.query(
            'INSERT INTO place (salle_id, rangee, numero, type) VALUES ($1, $2, $3, $4) RETURNING id',
            [room.rows[0].id, row, number, 'standard']
          );

          let prix = 0;
          if (zone === 'vip') prix = Number(tarifs?.vip) || 45;
          if (zone === 'standard') prix = Number(tarifs?.standard) || 22;
          if (zone === 'economique') prix = Number(tarifs?.economique) || 12;

          await client.query(
            `INSERT INTO place_seance (place_id, salle_id, seance_id, etat, zone, prix)
             VALUES ($1, $2, $3, $4, $5, $6)`,
            [seat.rows[0].id, room.rows[0].id, show.rows[0].id,
              zone === 'bloque' ? 'bloquee' : 'libre', zone, prix]
          );
        }
      }
    }

    await client.query('COMMIT');

    response.status(201).json({
      id: show.rows[0].id
    });

  } catch (error) {

    await client.query('ROLLBACK');
    throw error;

  } finally {

    client.release();

  }

}));

async function annoncerPresence(salle: string) {
  try {
    const connexions = await io.in(salle).fetchSockets();
    io.to(salle).emit('place:presence', { total: connexions.length });
  } catch (error) {
    console.error(error);
  }
}

async function seanceExiste(id: unknown) {
  if (typeof id !== 'string' && typeof id !== 'number') return false;
  if (!/^[1-9]\d*$/.test(String(id)) || !Number.isSafeInteger(Number(id))) return false;
  const { rows } = await pool.query('SELECT id FROM seance WHERE id = $1', [id]);
  return rows.length > 0;
}

io.on('connection', (socket) => {

  socket.on(
    'seance:rejoindre',
    async (id: unknown, repondre?: (reponse: { ok: boolean }) => void) => {
      try {
        if (!(await seanceExiste(id))) {
          repondre?.({ ok: false });
          return;
        }

        const salle = `seance:${id}`;
        socket.join(salle);
        socket.data.salle = salle;
        repondre?.({ ok: true });

        await annoncerPresence(salle);
      } catch (error) {
        console.error(error);
      }
    }
  );

  socket.on(
    'seance:quitter',
    async (id: unknown) => {
      if (typeof id !== 'string' && typeof id !== 'number') return;

      const salle = `seance:${id}`;
      socket.leave(salle);

      await annoncerPresence(salle);
    }
  );

  socket.on('disconnect', async () => {
    const salle = socket.data.salle;
    if (salle) {
      await annoncerPresence(salle);
    }
  });

});


app.use((error: unknown, _request: Request, response: Response, _next: NextFunction) => {

  const pgError = error as {
    code?: string;
    message?: string;
  };

  if (pgError.code === '23505') {
    return response.status(409).json({
      error: 'Cette information existe déjà.'
    });
  }

  console.error(error);

  response.status(500).json({
    error: 'Une erreur serveur est survenue.'
  });

});


async function start() {

  const sql = await readFile(
    path.resolve(
      here,
      '../database/init.sql'
    ),
    'utf8'
  );

  await pool.query(sql);

  await seed();
  await seedInitialManager();
  await seedDemoSpectator();
  void deliverSessionModificationNotifications().catch((error) => {
  console.error('Impossible de traiter les courriels en attente.', error);
});

setInterval(() => {
  void deliverSessionModificationNotifications().catch((error) => {
    console.error('Impossible de traiter les courriels en attente.', error);
  });
}, 30000).unref();

 void deliverSessionCancellationNotifications().catch(
    (error) => {
      console.error(
        'Erreur lors de l’envoi des annulations.',
        error
      );
    }
  );

  setInterval(() => {
    void deliverSessionCancellationNotifications().catch(
      (error) => {
        console.error(
          'Erreur lors du traitement des annulations.',
          error
        );
      }
    );
  }, 30000).unref();
  
  setInterval(async () => {

    try {

      const { rows } = await pool.query(
        `UPDATE place_seance
         SET
           etat = 'libre',
           retenue_par_utilisateur_id = NULL,
           retenue_expire_a = NULL
         WHERE
           etat = 'retenue'
           AND retenue_expire_a <= NOW()
         RETURNING id, seance_id`
      );

      rows.forEach((seat) => {

        io.to(`seance:${seat.seance_id}`).emit(
          'place:etat_change',
          {
            id: seat.id,
            etat: 'libre'
          }
        );

        io.to(`seance:${seat.seance_id}`).emit(
          'place:retenue_expiree',
          {
            id: seat.id
          }
        );

      });

    } catch (error) {

      console.error(
        'Impossible de libérer les places expirées.',
        error
      );

    }

  }, 15000).unref();


  if (process.env.NODE_ENV === 'production') {

    const clientBuild = path.resolve(
      here,
      '../dist'
    );

    app.use(
      express.static(clientBuild)
    );

    app.get(
      '*',
      (_request, response) =>
        response.sendFile(
          path.join(
            clientBuild,
            'index.html'
          )
        )
    );

  }


  httpServer.listen(
    port,
    () =>
      console.log(
        `Parterre API prête sur http://localhost:${port}`
      )
  );

}


start().catch((error) => {

  console.error(
    'Démarrage impossible. Vérifiez PostgreSQL et DATABASE_URL.',
    error
  );

  process.exit(1);

});