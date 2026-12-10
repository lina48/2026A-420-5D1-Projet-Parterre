import { pool } from './db/pool';
import {
  sendSessionModificationEmail,
  sendSessionCancellationEmail,
} from './email';

type PendingEmail = {
  id: number;
  courriel: string;
  nom_client: string;
  code_billet: string;
  places: string;
  titre: string;
  ancienne_date_heure: Date;
  nouvelle_date_heure: Date;
  motif: string | null;
};

let processing = false;

export async function deliverSessionModificationNotifications(limit = 25) {
  if (processing) return;
  processing = true;

  try {
    await pool.query(`
      UPDATE notification_modification_seance
      SET statut = 'erreur',
          traitement_commence_a = NULL,
          erreur = COALESCE(
            erreur,
            'Envoi interrompu. Réessayez depuis le dashboard.'
          )
      WHERE statut = 'en_cours'
        AND tentatives >= 5
        AND traitement_commence_a < NOW() - INTERVAL '5 minutes'
    `);

    for (let i = 0; i < limit; i += 1) {
      const { rows } = await pool.query<PendingEmail>(`
        WITH candidate AS (
          SELECT id
          FROM notification_modification_seance
          WHERE tentatives < 5
            AND (
              (statut = 'en_attente' AND prochain_essai_a <= NOW())
              OR (
                statut = 'en_cours'
                AND traitement_commence_a < NOW() - INTERVAL '5 minutes'
              )
            )
          ORDER BY id
          FOR UPDATE SKIP LOCKED
          LIMIT 1
        ),
        claimed AS (
          UPDATE notification_modification_seance n
          SET statut = 'en_cours',
              traitement_commence_a = NOW(),
              tentatives = n.tentatives + 1
          FROM candidate
          WHERE n.id = candidate.id
          RETURNING n.*
        )
        SELECT
          claimed.id,
          claimed.courriel,
          claimed.nom_client,
          claimed.code_billet,
          claimed.places,
          f.titre,
          m.ancienne_date_heure,
          m.nouvelle_date_heure,
          m.motif
        FROM claimed
        JOIN modification_seance m
          ON m.id = claimed.modification_id
        JOIN seance s
          ON s.id = m.seance_id
        JOIN film f
          ON f.id = s.film_id
      `);

      const mail = rows[0];
      if (!mail) break;

      try {
        await sendSessionModificationEmail({
          to: mail.courriel,
          name: mail.nom_client,
          title: mail.titre,
          oldStartsAt: new Date(mail.ancienne_date_heure),
          newStartsAt: new Date(mail.nouvelle_date_heure),
          ticketCode: mail.code_billet,
          seatCodes: mail.places,
          reason: mail.motif,
        });

        await pool.query(
          `UPDATE notification_modification_seance
           SET statut = 'envoye',
               envoye_le = NOW(),
               erreur = NULL,
               traitement_commence_a = NULL
           WHERE id = $1`,
          [mail.id]
        );
      } catch (error) {
        console.error(`Courriel non envoyé (${mail.id}).`, error);

        await pool.query(
          `UPDATE notification_modification_seance
           SET statut = CASE
                 WHEN tentatives >= 5 THEN 'erreur'
                 ELSE 'en_attente'
               END,
               traitement_commence_a = NULL,
               prochain_essai_a = NOW() +
                 (INTERVAL '1 minute' * POWER(2, tentatives - 1)),
               erreur = $2
           WHERE id = $1`,
          [
            mail.id,
            error instanceof Error
              ? error.message.slice(0, 500)
              : 'Erreur SMTP',
          ]
        );
      }
    }
  } finally {
    processing = false;
  }
}


type PendingCancellationEmail = {
  id: number;
  courriel: string;
  nom_client: string;
  titre: string;
  date_heure: Date;
  code_billet: string;
  places: string;
  motif: string | null;
};

let processingCancellations = false;

export async function deliverSessionCancellationNotifications(
  limit = 25
) {
  if (processingCancellations) return;

  processingCancellations = true;

  try {
    await pool.query(`
      UPDATE notification_annulation_seance
      SET statut = 'erreur',
          traitement_commence_a = NULL,
          erreur = COALESCE(
            erreur,
            'Envoi interrompu après plusieurs tentatives.'
          )
      WHERE statut = 'en_cours'
        AND tentatives >= 5
        AND traitement_commence_a < NOW() - INTERVAL '5 minutes'
    `);

    for (let i = 0; i < limit; i += 1) {
      const { rows } = await pool.query<PendingCancellationEmail>(`
        WITH candidate AS (
          SELECT id
          FROM notification_annulation_seance
          WHERE tentatives < 5
            AND (
              (
                statut = 'en_attente'
                AND prochain_essai_a <= NOW()
              )
              OR (
                statut = 'en_cours'
                AND traitement_commence_a <
                  NOW() - INTERVAL '5 minutes'
              )
            )
          ORDER BY id
          FOR UPDATE SKIP LOCKED
          LIMIT 1
        )
        UPDATE notification_annulation_seance n
        SET statut = 'en_cours',
            traitement_commence_a = NOW(),
            tentatives = n.tentatives + 1
        FROM candidate
        WHERE n.id = candidate.id
        RETURNING
          n.id,
          n.courriel,
          n.nom_client,
          n.titre,
          n.date_heure,
          n.code_billet,
          n.places,
          n.motif
      `);

      const mail = rows[0];

      if (!mail) break;

      try {
        await sendSessionCancellationEmail({
          to: mail.courriel,
          name: mail.nom_client,
          title: mail.titre,
          startsAt: new Date(mail.date_heure),
          ticketCode: mail.code_billet,
          seatCodes: mail.places,
          reason: mail.motif,
        });

        await pool.query(
          `UPDATE notification_annulation_seance
           SET statut = 'envoye',
               envoye_le = NOW(),
               traitement_commence_a = NULL,
               erreur = NULL
           WHERE id = $1`,
          [mail.id]
        );
      } catch (error) {
        console.error(
          'Échec du courriel d’annulation :',
          mail.id,
          error
        );

        await pool.query(
          `UPDATE notification_annulation_seance
           SET statut = CASE
                 WHEN tentatives >= 5
                 THEN 'erreur'
                 ELSE 'en_attente'
               END,
               traitement_commence_a = NULL,
               prochain_essai_a = NOW() +
                 (INTERVAL '1 minute' * POWER(2, tentatives - 1)),
               erreur = $2
           WHERE id = $1`,
          [
            mail.id,
            error instanceof Error
              ? error.message.slice(0, 500)
              : 'Erreur SMTP',
          ]
        );
      }
    }
  } finally {
    processingCancellations = false;
  }
}
