import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  CalendarDays,
  RefreshCw,
  Ticket,
  TrendingUp,
  Users,
  Download,
  Pencil,
  Trash2,
} from 'lucide-react';

import { api } from '../services/api';
import type { User } from '../types';

type Props = {
  user: User | null;
};

type Reservation = {
  id: number;
  client: string;
  spectacle: string;
  places: string;
  montant: number;
  statut: string;
};

type Seance = {
  id: number;
  titre: string;
  sous_titre?: string;
  spectacle_type: string;
  date_heure: string;
  salle: string;
  capacite: number;
  disponible: number;
  remplissage: number;
  rabais_etudiant: boolean;
};

type DashboardData = {
  stats: {
    revenus7j: number;
    billetsVendus: number;
    tauxRemplissage: number;
    seancesActives: number;
  };

  revenus: {
    jour: string;
    montant: number;
  }[];

  reservations: Reservation[];
  seances: Seance[];
};

export default function DashboardPage({ user }: Props) {
  const navigate = useNavigate();

  const [data, setData] = useState<DashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [discountError, setDiscountError] = useState('');
  const [savingDiscountFor, setSavingDiscountFor] = useState<number | null>(null);

  const [deletingId, setDeletingId] = useState<number | null>(null);
  const [deleteError, setDeleteError] = useState('');
  const [deleteSuccess, setDeleteSuccess] = useState('');

  useEffect(() => {
    if (!user || user.role !== 'gestionnaire') {
      navigate('/');
      return;
    }

    loadDashboard();
  }, [user, navigate]);

  async function loadDashboard() {
    try {
      setLoading(true);
      setError('');

      const result = await api<DashboardData>(
        '/api/gestion/dashboard'
      );

      setData(result);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  }


async function deleteSession(seance: Seance) {
  if (deletingId !== null) return;

  const motif = window.prompt(
    `Motif de l'annulation de "${seance.titre}" (facultatif) :`,
    ''
  );

  if (motif === null) return;

  if (motif.length > 500) {
    window.alert('Le motif ne peut pas dépasser 500 caractères.');
    return;
  }

  const confirmation = window.confirm(
    `Confirmer la suppression de "${seance.titre}" ?\n\n` +
    `La séance et les réservations seront annulées.\n` +
    `Les clients concernés recevront un courriel.\n` +
    `Aucun remboursement automatique ne sera effectué.`
  );

  if (!confirmation) return;

  setDeletingId(seance.id);
  setDeleteError('');
  setDeleteSuccess('');

  try {
    const result = await api<{
      success: boolean;
      destinataires: number;
      message: string;
    }>(
      `/api/gestion/seances/${seance.id}`,
      {
        method: 'DELETE',
        body: JSON.stringify({ motif }),
      }
    );

    await loadDashboard();

    setDeleteSuccess(
      `La séance "${seance.titre}" a été annulée. ` +
      `${result.destinataires} courriel(s) enregistré(s) pour envoi.`
    );
  } catch (error) {
    setDeleteError(
      error instanceof Error
        ? error.message
        : 'Impossible d’annuler la séance.'
    );
  } finally {
    setDeletingId(null);
  }
}

async function exportSoldSeats() {
  const token = localStorage.getItem('parterre-token');

  if (!token) {
    window.alert('Veuillez vous reconnecter.');
    return;
  }

  try {
    const response = await fetch(
      '/api/gestion/exports/places-vendues.csv',
      {
        method: 'GET',
        headers: {
          Authorization: `Bearer ${token}`,
        },
      }
    );

    if (!response.ok) {
      const result = await response.json().catch(() => ({}));
      throw new Error(
        result.error || 'Impossible d’exporter les ventes.'
      );
    }

    const blob = await response.blob();
    const url = window.URL.createObjectURL(blob);

    const filename =
      `parterre-ventes-${new Date().toISOString().slice(0, 10)}.csv`;

    const link = document.createElement('a');

    link.href = url;
    link.download = filename;

    document.body.appendChild(link);
    link.click();
    link.remove();

    window.setTimeout(() => {
      window.URL.revokeObjectURL(url);
    }, 1000);

  } catch (error) {
    window.alert(
      error instanceof Error
        ? error.message
        : 'Erreur pendant l’exportation.'
    );
  }
}
  async function updateStudentDiscount(seanceId: number, rabaisEtudiant: boolean) {
    setDiscountError('');
    setSavingDiscountFor(seanceId);
    try {
      await api<{ rabaisEtudiant: boolean }>(`/api/seances/${seanceId}/tarif-etudiant`, {
        method: 'PATCH',
        body: JSON.stringify({ rabaisEtudiant })
      });
      setData((current) => current && ({
        ...current,
        seances: current.seances.map((seance) =>
          seance.id === seanceId ? { ...seance, rabais_etudiant: rabaisEtudiant } : seance
        )
      }));
    } catch (err) {
      setDiscountError((err as Error).message);
    } finally {
      setSavingDiscountFor(null);
    }
  }

  if (!user || user.role !== 'gestionnaire') {
    return null;
  }

  if (loading) {
    return (
      <section className="manager-dashboard">
        <p>Chargement du dashboard...</p>
      </section>
    );
  }

  if (error || !data) {
    return (
      <section className="manager-dashboard">
        <p className="form-error">
          {error || 'Impossible de charger le dashboard.'}
        </p>
      </section>
    );
  }

  const maxRevenue = Math.max(
    ...data.revenus.map((item) => Number(item.montant)),
    1
  );

  return (
    <section className="manager-dashboard">
        
        {deleteError && (
  <div className="dashboard-delete-error" role="alert">
    {deleteError}
  </div>
)}

{deleteSuccess && (
  <div className="dashboard-delete-success" role="status">
    {deleteSuccess}
  </div>
)}

      {/* HEADER */}

      <div className="dashboard-heading">

        <div>
          <h1>Dashboard</h1>
          <p>Vue d'ensemble de vos séances</p>
        </div>

        <div className="dashboard-actions">

          <button
            className="dashboard-refresh"
            onClick={() => void loadDashboard()}
          >
            <RefreshCw size={16} />
            Actualiser
          </button>

          <button
            type="button"
            className="dashboard-refresh"
            onClick={() => void exportSoldSeats()}
          >
            <Download size={16} />
            Exporter les ventes (CSV)
          </button>


          <Link
            className="dashboard-new-session"
            to="/gestion/seances/nouvelle"
          >
            + Nouvelle séance
          </Link>
          <Link className="dashboard-new-session" to="/gestion/validation">
            <Ticket size={15} /> Valider un billet
          </Link>

        </div>

      </div>


      {/* CARTES STATISTIQUES */}

      <div className="dashboard-stats">

        <article className="dashboard-stat">

          <div className="dashboard-stat-label">
            <span>REVENUS 7J</span>

            <div className="stat-symbol gold">
              <TrendingUp size={18} />
            </div>
          </div>

          <strong>
            {data.stats.revenus7j.toLocaleString('fr-FR')} €
          </strong>

          <small className="positive">
            Revenus des 7 derniers jours
          </small>

        </article>


        <article className="dashboard-stat">

          <div className="dashboard-stat-label">
            <span>BILLETS VENDUS</span>

            <div className="stat-symbol gold">
              <Ticket size={18} />
            </div>
          </div>

          <strong>
            {data.stats.billetsVendus}
          </strong>

          <small className="positive">
            Billets confirmés
          </small>

        </article>


        <article className="dashboard-stat">

          <div className="dashboard-stat-label">
            <span>TAUX REMPLISSAGE</span>

            <div className="stat-symbol green">
              <Users size={18} />
            </div>
          </div>

          <strong>
            {data.stats.tauxRemplissage}%
          </strong>

          <small className="positive">
            Moyenne des séances
          </small>

        </article>


        <article className="dashboard-stat">

          <div className="dashboard-stat-label">
            <span>SÉANCES ACTIVES</span>

            <div className="stat-symbol orange">
              <CalendarDays size={18} />
            </div>
          </div>

          <strong>
            {data.stats.seancesActives}
          </strong>

          <small>
            Séances à venir
          </small>

        </article>

      </div>


      {/* GRAPHIQUE */}

      <div className="dashboard-panel dashboard-revenue">

        <div className="dashboard-panel-title">

          <div>
            <h2>Revenus & Billets</h2>
            <p>7 derniers jours</p>
          </div>

          <span className="dashboard-week">
            CETTE SEMAINE
          </span>

        </div>


        <div className="revenue-chart">

          {data.revenus.map((item) => {

            const height =
              (Number(item.montant) / maxRevenue) * 100;

            return (
              <div
                className="revenue-column"
                key={item.jour}
              >

                <div className="revenue-value">
                  {Number(item.montant).toLocaleString(
                    'fr-FR'
                  )} €
                </div>

                <div className="revenue-bar-area">

                  <div
                    className="revenue-bar"
                    style={{
                      height: `${Math.max(height, 3)}%`,
                    }}
                  />

                </div>

                <span>
                  {item.jour}
                </span>

              </div>
            );
          })}

        </div>

      </div>


      {/* RÉSERVATIONS */}

      <div className="dashboard-panel">

        <div className="dashboard-panel-title">

          <h2>Réservations récentes</h2>

          <span className="dashboard-total">
            {data.reservations.length} TOTAL
          </span>

        </div>


        <div className="dashboard-table-wrapper">

          <table className="dashboard-table">

            <thead>
              <tr>
                <th>CLIENT · SPECTACLE</th>
                <th>PLACES</th>
                <th>MONTANT</th>
                <th>STATUT</th>
              </tr>
            </thead>

            <tbody>

              {data.reservations.map((reservation) => (

                <tr key={reservation.id}>

                  <td>
                    <b>{reservation.client}</b>
                    <small>
                      {reservation.spectacle}
                    </small>
                  </td>

                  <td>
                    {reservation.places || '—'}
                  </td>

                  <td className="dashboard-price">
                    {Number(
                      reservation.montant
                    ).toLocaleString('fr-FR')} €
                  </td>

                  <td>

                    <span
                      className={
                        reservation.statut === 'confirmee'
                          ? 'dashboard-status confirmed'
                          : 'dashboard-status'
                      }
                    >
                      {reservation.statut}
                    </span>

                  </td>

                </tr>

              ))}

            </tbody>

          </table>

        </div>

      </div>


      {/* TOUTES LES SÉANCES */}

      <div className="dashboard-panel">

        <div className="dashboard-panel-title">

          <h2>Toutes les séances</h2>

          <Link
            className="dashboard-small-new"
            to="/gestion/seances/nouvelle"
          >
            + Nouvelle séance
          </Link>

        </div>


        <div className="dashboard-table-wrapper">

          <table className="dashboard-table">

            <thead>

              <tr>
                <th>TITRE</th>
                <th>TYPE</th>
                <th>DATE</th>
                <th>SALLE</th>
                <th>PLACES</th>
                <th>DISPO</th>
                <th>REMPLISSAGE</th>
                <th>RÉDUCTION ÉTUDIANTE</th>
                <th>ACTIONS</th>
              </tr>

            </thead>

            <tbody>

              {data.seances.map((seance) => (

                <tr key={seance.id}>

                  <td>

                    <b>{seance.titre}</b>

                    {seance.sous_titre && (
                      <small>
                        {seance.sous_titre}
                      </small>
                    )}

                  </td>


                  <td>

                    <span
                      className={
                        seance.spectacle_type === 'theatre'
                          ? 'dashboard-type theatre'
                          : 'dashboard-type cinema'
                      }
                    >
                      {seance.spectacle_type === 'theatre'
                        ? 'THÉÂTRE'
                        : 'CINÉ'}
                    </span>

                  </td>


                  <td>
                    {new Date(
                      seance.date_heure
                    ).toLocaleString('fr-CA')}
                  </td>

                  <td>
                    {seance.salle}
                  </td>

                  <td>
                    {seance.capacite}
                  </td>

                  <td className="available-number">
                    {seance.disponible}
                  </td>


                  <td>

                    <div className="dashboard-progress-row">

                      <div className="dashboard-progress">

                        <span
                          style={{
                            width:
                              `${seance.remplissage}%`,
                          }}
                        />

                      </div>

                      <b>
                        {seance.remplissage}%
                      </b>

                    </div>

                  
                  </td>


<td>
  <label className="payment-checkbox student-discount-toggle">
    <input
      type="checkbox"
      checked={seance.rabais_etudiant}
      disabled={savingDiscountFor !== null}
      aria-label={`Activer la réduction étudiante de 20 % pour ${seance.titre}`}
      onChange={(event) =>
        void updateStudentDiscount(
          seance.id,
          event.target.checked
        )
      }
    />
    <span>20 %</span>
  </label>
</td>

<td>
  <div className="dashboard-session-actions">
    <Link
      className="dashboard-edit-session"
      to={`/gestion/seances/${seance.id}/modifier`}
    >
      <Pencil size={14} />
      Modifier
    </Link>

    <button
      type="button"
      className="dashboard-delete-session"
      disabled={deletingId !== null}
      onClick={() => void deleteSession(seance)}
    >
      <Trash2 size={14} />
      {deletingId === seance.id
        ? 'Suppression...'
        : 'Supprimer'}
    </button>
  </div>
</td>


                </tr>

              ))}


            </tbody>

          </table>

        </div>

        {discountError && <p className="form-error" role="alert">{discountError}</p>}

      </div>

    </section>
  );
}