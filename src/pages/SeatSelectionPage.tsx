
import { useEffect, useMemo, useRef, useState, type CSSProperties, type FormEvent, type ReactNode } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { io } from 'socket.io-client';
import { Armchair, ArrowLeft, ArrowRight, Clock3, Film, LockKeyhole, CreditCard, X } from 'lucide-react';
import { api } from '../services/api';
import type { Seat, Session, User } from '../types';
import { chooseGroupSeats } from '../utils/groupSeats';

type Props = { user: User | null; notify: (message: ReactNode) => void };

type FakePayment = {
  firstName: string;
  lastName: string;
  cardNumber: string;
  expiryDate: string;
  cvv: string;
};

const emptyPayment: FakePayment = {
  firstName: '',
  lastName: '',
  cardNumber: '',
  expiryDate: '',
  cvv: ''
};

// Même règle que le serveur : 7 chiffres, avec ou sans le préfixe « e ».
const FORMAT_MATRICULE_ETUDIANT = /^[eE]?\d{7}$/;

export default function SeatSelectionPage({ user, notify }: Props) {
  const { id = '' } = useParams();
  const navigate = useNavigate();
  const [session, setSession] = useState<Session | null>(null);
  const [seats, setSeats] = useState<Seat[]>([]);
  const [selected, setSelected] = useState<number[]>([]);
  const [expiry, setExpiry] = useState<number | null>(null);
  const [remaining, setRemaining] = useState<number>(0);
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [presence, setPresence] = useState<number | null>(null);
  const seatVersion = useRef(0);
  const refreshVersion = useRef(0);
  const [paymentOpen, setPaymentOpen] = useState(false);
  const [payment, setPayment] = useState<FakePayment>(emptyPayment);
  const [paymentError, setPaymentError] = useState('');
  const [groupSizeInput, setGroupSizeInput] = useState('1');
  const groupSize = Number(groupSizeInput);
  const [automaticSeatIds, setAutomaticSeatIds] = useState<number[]>([]);
  const [groupMessage, setGroupMessage] = useState('');
  const [matriculeEtudiant, setMatriculeEtudiant] = useState('');
  const [placeEtudianteSelectionneeId, setPlaceEtudianteSelectionneeId] = useState<number | null>(null);
  const isManager = user?.role === 'gestionnaire';

  async function refreshSeats() {
    const version = seatVersion.current;
    const requestVersion = ++refreshVersion.current;
    const result = await api<{ places: Seat[] }>(`/api/seances/${id}/plan`);
    if (version === seatVersion.current && requestVersion === refreshVersion.current) setSeats(result.places);
  }

  useEffect(() => {
    setLoading(true);
    setMatriculeEtudiant('');
    setPlaceEtudianteSelectionneeId(null);
    const version = seatVersion.current;
    const requestVersion = ++refreshVersion.current;
    Promise.all([
      api<{ seances: Session[] }>('/api/seances'),
      api<{ places: Seat[] }>(`/api/seances/${id}/plan`)
    ]).then(([schedule, plan]) => {
      setSession(schedule.seances.find((show) => String(show.id) === id) ?? null);
      if (version === seatVersion.current && requestVersion === refreshVersion.current) setSeats(plan.places);
    }).catch((error: Error) => notify(error.message))
      .finally(() => setLoading(false));
  }, [id]);

  useEffect(() => {
    const socket = io();

    const synchronizeSeats = () => {
      socket.emit('seance:rejoindre', id);
      refreshSeats().catch((error: Error) => notify(error.message));
    };

    socket.on('connect', synchronizeSeats);

    socket.on('place:presence', (message: { total: number }) => {
      setPresence(message.total);
    });

    socket.on('place:etat_change', (change: {
      id: number;
      etat: Seat['etat'];
      expireA?: string | null;
    }) => {
      seatVersion.current += 1;
      setSeats((current) => current.map((seat) =>
        seat.id === change.id ? {
          ...seat,
          etat: change.etat,
          retenue_expire_a: change.etat === 'retenue'
            ? (change.expireA ?? seat.retenue_expire_a)
            : null
        } : seat
      ));

      if (change.etat === 'vendue' || change.etat === 'libre') {
        setSelected((current) => current.filter((seatId) => seatId !== change.id));
      }
    });

    socket.on('place:retenue_expiree', (change: { id: number }) => {
      seatVersion.current += 1;
      setSeats((current) => current.map((seat) =>
        seat.id === change.id
          ? { ...seat, etat: 'libre', retenue_expire_a: null }
          : seat
      ));
      setSelected((current) => current.filter((seatId) => seatId !== change.id));
    });

    return () => {
      socket.off('connect', synchronizeSeats);
      socket.emit('seance:quitter', id);
      socket.disconnect();
    };
  }, [id]);

  async function toggleBlock(seat: Seat) {
    if (seat.etat !== 'libre' && seat.etat !== 'bloquee') return;

    const action = seat.etat === 'libre' ? 'bloquer' : 'debloquer';
    setBusy(true);

    try {
      await api(`/api/seances/${id}/places/${seat.id}/${action}`, {
        method: 'POST'
      });
      await refreshSeats();
    } catch (error) {
      notify((error as Error).message);
      await refreshSeats();
    } finally {
      setBusy(false);
    }
  }

  async function chooseSeat(seat: Seat): Promise<boolean> {
    if (isManager) {
      await toggleBlock(seat);
      return false;
    }

    if (
      seat.etat === 'vendue' ||
      (seat.etat === 'retenue' && !selected.includes(seat.id))
    ) return false;

    if (selected.includes(seat.id)) {
      setSelected((current) => current.filter((seatId) => seatId !== seat.id));
      return false;
    }

    if (!user) {
      notify('Connectez-vous pour choisir une place.');
      navigate('/connexion', {
        state: { from: `/seances/${id}` }
      });
      return false;
    }

    setBusy(true);

    try {
      const result = await api<{ place: { expireA?: string } }>(
        `/api/seances/${id}/places/${seat.id}/retenir`,
        { method: 'POST' }
      );

      const expiresAt = result.place.expireA
        ? new Date(result.place.expireA).toISOString()
        : new Date(Date.now() + 5 * 60 * 1000).toISOString();

      setSelected((current) => [...current, seat.id]);

      setSeats((current) => current.map((item) =>
        item.id === seat.id ? {
          ...item,
          etat: 'retenue',
          retenue_expire_a: expiresAt
        } : item
      ));
      return true;
    } catch (error) {
      notify((error as Error).message);
      await refreshSeats();
      return false;
    } finally {
      setBusy(false);
    }
  }

  async function chooseGroupAutomatically() {
    setGroupMessage('');
    setAutomaticSeatIds([]);
    if (selected.length) {
      setGroupMessage('Retirez vos places déjà choisies avant de sélectionner un groupe automatiquement.');
      return;
    }

    if (!Number.isInteger(groupSize) || groupSize < 1 || groupSize > 8) {
      setGroupMessage('Choisissez un nombre de personnes entre 1 et 8.');
      return;
    }

    if (!user) {
      notify('Connectez-vous pour réserver vos places.');
      navigate('/connexion', { state: { from: `/seances/${id}` } });
      return;
    }

    setBusy(true);
    try {
      let availableSeats = seats;
      for (let attempt = 0; attempt < 2; attempt += 1) {
        const selectedGroup = chooseGroupSeats(availableSeats, groupSize);
        if (selectedGroup.length !== groupSize) {
          setGroupMessage(`Il n’y a pas ${groupSize} places côte à côte disponibles. Essayez avec moins de personnes.`);
          return;
        }

        try {
          const held = await api<{ places: Array<{ id: number; etat: Seat['etat']; expireA: string }> }>(
            `/api/seances/${id}/places/retenir-groupe`,
            {
              method: 'POST',
              body: JSON.stringify({ placeIds: selectedGroup.map((seat) => seat.id) })
            }
          );
          const ids = held.places.map((place) => place.id);
          const expiresAt = held.places[0]?.expireA;
          setSelected(ids);
          setAutomaticSeatIds(ids);
          setSeats((current) => current.map((seat) => ids.includes(seat.id)
            ? { ...seat, etat: 'retenue', retenue_expire_a: expiresAt }
            : seat
          ));
          setGroupMessage(`${ids.length} places côte à côte ont été choisies et retenues. Vous pouvez continuer l’achat.`);
          return;
        } catch (error) {
          if (attempt === 0 && (error as Error).message.includes('vient d’être prise')) {
            const refreshed = await api<{ places: Seat[] }>(`/api/seances/${id}/plan`);
            availableSeats = refreshed.places;
            setSeats(availableSeats);
            continue;
          }
          throw error;
        }
      }
    } catch (error) {
      setGroupMessage((error as Error).message);
    } finally {
      setBusy(false);
    }
  }

  function openPayment() {
    if (!selected.length || busy || remaining <= 0 || matriculeInvalide) return;
    setPaymentError('');
    setPaymentOpen(true);
  }

  function closePayment() {
    if (busy) return;
    setPaymentOpen(false);
    setPaymentError('');
    setPayment({ ...emptyPayment });
  }

  function updatePayment(key: keyof FakePayment, value: string) {
    setPayment((current) => ({
      ...current,
      [key]: value
    }));
  }

  async function confirmFakePayment(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;

    const cardNumber = payment.cardNumber.replace(/\s/g, '');
    const validCard = /^\d{12,19}$/.test(cardNumber);
    const validCvv = /^\d{3,4}$/.test(payment.cvv);
    const validDate = /^(0[1-9]|1[0-2])\/\d{2}$/.test(payment.expiryDate);

    if (
      !payment.firstName.trim() ||
      !payment.lastName.trim() ||
      !validCard ||
      !validCvv ||
      !validDate
    ) {
      setPaymentError('Veuillez remplir correctement les informations fictives.');
      return;
    }

    if (!selected.length || !expiry || expiry <= Date.now()) {
      setPaymentError('La retenue de vos places a expiré. Sélectionnez-les à nouveau.');
      return;
    }

    setPaymentError('');
    await book();
  }

  async function book() {
    if (!selected.length || busy) return;

    setBusy(true);

    try {
      const result = await api<{
        reservation: { code_billet: string };
        courrielEnvoye: boolean;
      }>('/api/reservations', {
        method: 'POST',
        body: JSON.stringify({
          seanceId: id,
          placeIds: selected,
          matriculeEtudiant: session?.rabais_etudiant ? matriculeEtudiant.trim() : undefined,
          placeEtudianteId: rabaisEtudiantApplique ? placeEtudiante?.id : undefined
        })
      });

      setPaymentOpen(false);
      setPayment({ ...emptyPayment });
      setPaymentError('');
      setExpiry(null);
      setRemaining(0);
      setSelected([]);
      setPlaceEtudianteSelectionneeId(null);

      notify(result.courrielEnvoye
        ? <span>
            Votre réservation est confirmée ! Consultez Mes billets pour partager les QR codes individuels avec votre groupe. Consultez aussi votre{' '}
            <a href="http://localhost:8025" target="_blank" rel="noopener noreferrer">
              boîte de réception sur Mailpit
            </a>{' '}
            pour retrouver le récapitulatif.
          </span>
        : 'Réservation confirmée. Retrouvez les QR codes individuels dans Mes billets pour les partager avec votre groupe. Le courriel n’a pas pu être envoyé.');
      navigate('/mes-reservations');

    } catch (error) {
      setPaymentError((error as Error).message);
      await refreshSeats().catch(() => {});
    } finally {
      setBusy(false);
    }
  }

  const selectedExpiry = useMemo(() => {
    const timestamps = selected
      .map((seatId) => seats.find((seat) => seat.id === seatId)?.retenue_expire_a)
      .filter((value): value is string => Boolean(value))
      .map((value) => new Date(value).getTime())
      .filter((value) => Number.isFinite(value));

    return timestamps.length ? Math.min(...timestamps) : null;
  }, [selected, seats]);

  useEffect(() => {
    setExpiry(selectedExpiry);
    if (!selectedExpiry) setRemaining(0);
  }, [selectedExpiry]);

  useEffect(() => {
    if (!expiry) return;
    const end = expiry;

    function update() {
      const secs = Math.max(0, Math.ceil((end - Date.now()) / 1000));
      setRemaining(secs);
    }

    update();
    const timer = setInterval(update, 250);
    return () => clearInterval(timer);
  }, [expiry]);

  useEffect(() => {
    if (expiry && expiry <= Date.now()) {
      setExpiry(null);
      setSelected([]);
      setPaymentOpen(false);
      setPayment({ ...emptyPayment });
      setPaymentError('');
      notify('Votre retenue de 5 minutes est expirée. Les places sont de nouveau disponibles.');
      refreshSeats().catch((error: Error) => notify(error.message));
    }
  }, [remaining, expiry, notify]);

  function formatRemaining(secs: number) {
    const m = Math.floor(secs / 60).toString();
    const s = (secs % 60).toString().padStart(2, '0');
    return `${m}:${s}`;
  }

  const grouped = useMemo(
    () => [...new Set(seats.map((seat) => seat.rangee))]
      .sort()
      .map((row) => ({
        row,
        seats: seats
          .filter((seat) => seat.rangee === row)
          .sort((a, b) => a.numero - b.numero)
      })),
    [seats]
  );

  // Largeur réelle du plan : les numéros manquants dans un rang
  // correspondent aux allées et aux espaces vides de la salle.
  const maxColumns = useMemo(
    () => seats.reduce((max, seat) => Math.max(max, seat.numero), 0),
    [seats]
  );

  // Prix de chaque zone tarifaire présente dans la salle.
  const zonePrices = useMemo(() => {
    const map = new Map<string, number>();
    for (const seat of seats) {
      const zone = seat.zone ?? 'standard';
      if (zone !== 'bloque' && !map.has(zone)) {
        map.set(zone, Number(seat.prix) || 0);
      }
    }
    return map;
  }, [seats]);

  if (loading) return <div className="loading-line">Ouverture de la salle…</div>;

  if (!session) {
    return (
      <div className="empty-state">
        <Film />
        <p>Séance introuvable.</p>
        <Link to="/">Retour au programme</Link>
      </div>
    );
  }

  const chosenSeats = seats.filter((seat) => selected.includes(seat.id));
  const subtotalCentimes = chosenSeats.reduce(
    (sum, seat) => sum + Math.round((Number(seat.prix) || 0) * 100),
    0
  );
  const placeEtudianteId = chosenSeats.some((seat) => seat.id === placeEtudianteSelectionneeId)
    ? placeEtudianteSelectionneeId
    : chosenSeats[0]?.id ?? null;
  const placeEtudiante = chosenSeats.find((seat) => seat.id === placeEtudianteId);
  const matriculeSaisi = matriculeEtudiant.trim();
  const matriculeValide = FORMAT_MATRICULE_ETUDIANT.test(matriculeSaisi);
  const matriculeInvalide = Boolean(session.rabais_etudiant && matriculeSaisi && !matriculeValide);
  const rabaisEtudiantApplique = Boolean(
    session.rabais_etudiant && matriculeValide && placeEtudiante
  );
  const prixPlaceEtudianteCentimes = placeEtudiante
    ? Math.round((Number(placeEtudiante.prix) || 0) * 100)
    : 0;
  const rabaisCentimes = rabaisEtudiantApplique
    ? Math.round(prixPlaceEtudianteCentimes * 0.2)
    : 0;
  const total = (subtotalCentimes - rabaisCentimes) / 100;
  const subtotal = subtotalCentimes / 100;
  const montantRabais = rabaisCentimes / 100;
  const hasFreePlan = seats.some((seat) => seat.position_x != null && seat.position_y != null);
  const date = new Date(session.date_heure);

  const zoneLabels: Record<string, string> = {
    vip: 'VIP',
    standard: 'Standard',
    economique: 'Économique'
  };

  return (
    <section className="booking-page">
      <Link className="back-link" to="/">
        <ArrowLeft size={16} />
        Retour au programme
      </Link>

      <div className="booking-heading">
        <div>
          <div className="eyebrow">
            <span className="eyebrow-line" />
            VOTRE SOIRÉE
          </div>
          <h1>{session.titre}</h1>
          <p>
            {date.toLocaleDateString('fr-CA', {
              weekday: 'long',
              day: 'numeric',
              month: 'long'
            })}
            <span> · </span>
            {date.toLocaleTimeString('fr-CA', {
              hour: '2-digit',
              minute: '2-digit'
            })}
            <span> · </span>
            {session.salle}
          </p>
        </div>

        <div className="booking-status">
          <span className="live-label">
            <span className="live-pulse" />
            PLAN EN DIRECT
          </span>
          {presence !== null && (
            <span className="presence-count">
              {presence === 1
                ? '1 personne consulte cette séance'
                : `${presence} personnes consultent cette séance`}
            </span>
          )}
          {expiry && (
            <span className={`hold-timer ${remaining <= 60 ? 'urgent' : ''}`}>
              <Clock3 size={14} />
              {formatRemaining(remaining)}
              <small>retenue</small>
            </span>
          )}
        </div>
      </div>

      <div className="booking-layout">
        <div className="seat-panel">
          {!isManager && (
            <section className="group-booking" aria-label="Réservation de places pour votre groupe">
              <div className="group-booking-copy">
                <strong>GroupePlace</strong>
                <span>Indiquez le nombre de personnes : nous choisissons et retenons les meilleures places côte à côte.</span>
              </div>
              <label htmlFor="group-size">Personnes (1 à 8)</label>
              <input
                id="group-size"
                type="number"
                min={1}
                max={8}
                value={groupSizeInput}
                onChange={(event) => {
                  setGroupSizeInput(event.target.value);
                  setAutomaticSeatIds([]);
                  setGroupMessage('');
                }}
              />
              <button
                type="button"
                className="button button-gold"
                disabled={busy || !Number.isInteger(groupSize) || groupSize < 1 || groupSize > 8 || selected.length > 0}
                onClick={() => void chooseGroupAutomatically()}
              >
                {busy ? 'Choix des places…' : 'Choisir mes places automatiquement'}
              </button>
              {groupMessage && (
                <p className="group-message" role="status">{groupMessage}</p>
              )}
              {selected.length > 0 && (
                <p className="group-message">Une sélection est déjà retenue. Vous pouvez continuer l’achat ou la modifier sur le plan.</p>
              )}
            </section>
          )}

          <div className="screen-wrap">
            <div className="screen-glow" />
            <div className="screen-line" />
            <span>ÉCRAN</span>
          </div>

          {hasFreePlan ? (
            <div className="free-seat-view" aria-label="Plan libre des places">
              {seats.map((seat) => (
                <button
                  key={seat.id}
                  disabled={busy || seat.etat === 'vendue' || (seat.etat === 'bloquee' && !isManager) || (seat.etat === 'retenue' && !selected.includes(seat.id))}
                  onClick={() => chooseSeat(seat)}
                  className={`free-view-seat ${seat.etat} zone-${seat.zone ?? 'standard'} ${selected.includes(seat.id) ? 'selected' : ''} ${automaticSeatIds.includes(seat.id) ? 'recommended' : ''} ${seat.type === 'accessible' ? 'accessible' : ''}`}
                  style={{ left: `${seat.position_x}%`, top: `${seat.position_y}%` }}
                  title={`${seat.rangee}${seat.numero} · ${zoneLabels[seat.zone ?? 'standard'] ?? seat.zone} · ${Number(seat.prix) || 0} $ · ${seat.etat}`}
                  aria-label={`Place ${seat.rangee}${seat.numero}, ${seat.etat}`}
                >
                  {seat.type === 'accessible' ? <Armchair size={12} /> : seat.numero}
                </button>
              ))}
            </div>
          ) : (
          <div
            className={`seat-grid ${maxColumns > 12 ? 'dense' : ''}`}
            aria-label="Plan des places"
            style={{
              '--seat-cols': maxColumns || 9,
              maxWidth: maxColumns > 9
                ? `${Math.min(maxColumns * 38 + 26, 940)}px`
                : undefined
            } as CSSProperties}
          >
            {grouped.map(({ row, seats: rowSeats }) => {
              const byNumber = new Map(rowSeats.map((seat) => [seat.numero, seat]));

              return (
                <div className="seat-row" key={row}>
                  <span className="row-label">{row}</span>

                  {Array.from({ length: maxColumns || 9 }, (_, index) => {
                    const seat = byNumber.get(index + 1);

                    if (!seat) {
                      return <span className="seat-gap" key={`gap-${index}`} />;
                    }

                    return (
                      <button
                        key={seat.id}
                        disabled={
                          busy ||
                          seat.etat === 'vendue' ||
                          (seat.etat === 'bloquee' && !isManager) ||
                          (seat.etat === 'retenue' && !selected.includes(seat.id))
                        }
                        onClick={() => chooseSeat(seat)}
                        className={`seat ${seat.etat} zone-${seat.zone ?? 'standard'} ${
                          selected.includes(seat.id) ? 'selected' : ''
                        } ${
                          automaticSeatIds.includes(seat.id) ? 'recommended' : ''
                        } ${seat.type === 'accessible' ? 'accessible' : ''}`}
                        title={`${row}${seat.numero} · ${zoneLabels[seat.zone ?? 'standard'] ?? seat.zone} · ${Number(seat.prix) || 0} $ · ${seat.etat}`}
                        aria-label={`Place ${row}${seat.numero}, ${seat.etat}`}
                      >
                        {seat.type === 'accessible'
                          ? <Armchair size={12} />
                          : seat.numero}
                      </button>
                    );
                  })}
                </div>
              );
            })}
          </div>
          )}

          {[...zonePrices.keys()].some((zone) => zone !== 'standard') && (
            <div className="seat-legend zones">
              {(['vip', 'standard', 'economique'] as const)
                .filter((zone) => zonePrices.has(zone))
                .map((zone) => (
                  <span key={zone}>
                    <i className={`legend-seat zone-${zone}`} />
                    {zoneLabels[zone]} · {zonePrices.get(zone)} $
                  </span>
                ))}
            </div>
          )}

          <div className="seat-legend">
            <span><i className="legend-seat free" />Disponible</span>
            <span><i className="legend-seat chosen" />Votre choix</span>
            <span><i className="legend-seat held" />En cours</span>
            <span><i className="legend-seat sold" />Réservé</span>
            <span><i className="legend-seat blocked" />Bloquée</span>
          </div>

          <p className="seat-help">
            <LockKeyhole size={14} />
            {expiry
              ? <>Votre sélection expire dans <strong>{formatRemaining(remaining)}</strong>.</>
              : <>Votre sélection est gardée pendant 5 minutes.</>}
          </p>
        </div>

        <aside className="summary-panel">
          <span className="summary-kicker">RÉCAPITULATIF</span>

          <div className="summary-title">
            <span
              className="summary-poster"
              style={{ backgroundImage: `url("${session.image_url}")` }}
            />
            <div>
              <strong>{session.titre}</strong>
              <span>
                {date.toLocaleDateString('fr-CA', {
                  day: 'numeric',
                  month: 'long'
                })}
                {' · '}
                {date.toLocaleTimeString('fr-CA', {
                  hour: '2-digit',
                  minute: '2-digit'
                })}
              </span>
            </div>
          </div>

          <div className="summary-divider" />

          <div className="selection-label">
            <span>Vos places</span>
            <span>{selected.length} / 8</span>
          </div>

          <div className="chosen-seats">
            {chosenSeats.length
              ? chosenSeats.map((seat) => (
                  <span
                    className={`chosen-pill${rabaisEtudiantApplique && seat.id === placeEtudiante?.id ? ' student-seat-pill' : ''}`}
                    key={seat.id}
                  >
                    {seat.rangee}{seat.numero} · {Number(seat.prix) || 0} $
                    {rabaisEtudiantApplique && seat.id === placeEtudiante?.id ? ' · étudiant' : ''}
                  </span>
                ))
              : <span className="muted-copy">Choisissez vos sièges dans le plan</span>}
          </div>

          {session.rabais_etudiant && (
            <div className="student-discount-entry">
              <label htmlFor="matricule-etudiant">Matricule étudiant</label>
              <input
                id="matricule-etudiant"
                type="text"
                autoComplete="off"
                maxLength={8}
                value={matriculeEtudiant}
                onChange={(event) => setMatriculeEtudiant(event.target.value)}
                aria-invalid={matriculeInvalide}
                aria-describedby={matriculeInvalide ? 'matricule-etudiant-erreur' : undefined}
                placeholder="Ex. 1234567"
              />
              <small>Entrez votre matricule pour réduire de 20 % le prix d’une seule place.</small>
              {matriculeInvalide && (
                <p className="form-error" id="matricule-etudiant-erreur" role="alert">
                  Le matricule doit contenir 7 chiffres (ex. 1234567 ou e1234567).
                </p>
              )}
              {matriculeValide && chosenSeats.length > 1 && (
                <>
                  <label htmlFor="place-etudiante">Place bénéficiant de la réduction</label>
                  <select
                    id="place-etudiante"
                    value={placeEtudiante?.id ?? ''}
                    onChange={(event) => setPlaceEtudianteSelectionneeId(Number(event.target.value))}
                  >
                    {chosenSeats.map((seat) => (
                      <option key={seat.id} value={seat.id}>
                        Rangée {seat.rangee}, siège {seat.numero}
                      </option>
                    ))}
                  </select>
                </>
              )}
            </div>
          )}

          <div className="summary-divider" />

          {rabaisEtudiantApplique && (
            <>
              <div className="total-line">
                <span>Sous-total</span>
                <strong>{subtotal.toFixed(2).replace('.', ',')} $</strong>
              </div>
              <div className="total-line student-discount-total">
                <span>Réduction étudiante (20 %)</span>
                <strong>−{montantRabais.toFixed(2).replace('.', ',')} $</strong>
              </div>
            </>
          )}

          <div className="total-line">
            <span>
              Total <small>· paiement fictif</small>
            </span>
            <strong>
              {total.toFixed(2).replace('.', ',')} $
            </strong>
          </div>

          <button
            className="button button-gold button-wide"
            disabled={!selected.length || busy || remaining <= 0 || matriculeInvalide}
            onClick={openPayment}
          >
            Confirmer les places <ArrowRight size={16} />
          </button>

          <p className="secure-note">
            <LockKeyhole size={12} />
            Paiement simulé, aucune transaction réelle
          </p>
        </aside>
      </div>

      {paymentOpen && (
        <div
          className="payment-overlay"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) closePayment();
          }}
        >
          <div
            className="payment-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="payment-title"
          >
            <div className="payment-header">
              <div>
                <span className="payment-eyebrow">PAR TERRE · SIMULATION</span>
                <h2 id="payment-title">Paiement fictif</h2>
                <p>Aucun montant ne sera débité.</p>
              </div>

              <button
                type="button"
                className="payment-close"
                aria-label="Fermer"
                disabled={busy}
                onClick={closePayment}
              >
                <X size={22} />
              </button>
            </div>

            <div className="payment-order">
              <span>{selected.length} place(s)</span>
              <strong>
                {total.toFixed(2).replace('.', ',')} $
              </strong>
            </div>

            <form onSubmit={confirmFakePayment} autoComplete="off">
              <div className="payment-fields-row">
                <label>
                  Prénom
                  <input
                    type="text"
                    placeholder="Jean"
                    value={payment.firstName}
                    onChange={(event) =>
                      updatePayment('firstName', event.target.value)
                    }
                    required
                    disabled={busy}
                  />
                </label>

                <label>
                  Nom de famille
                  <input
                    type="text"
                    placeholder="Dupont"
                    value={payment.lastName}
                    onChange={(event) =>
                      updatePayment('lastName', event.target.value)
                    }
                    required
                    disabled={busy}
                  />
                </label>
              </div>

              <label>
                Numéro de carte fictif
                <input
                  type="text"
                  inputMode="numeric"
                  placeholder="0000 0000 0000 0000"
                  maxLength={23}
                  value={payment.cardNumber}
                  onChange={(event) =>
                    updatePayment(
                      'cardNumber',
                      event.target.value.replace(/[^\d\s]/g, '')
                    )
                  }
                  required
                  disabled={busy}
                />
              </label>

              <div className="payment-fields-row">
                <label>
                  Date d'expiration
                  <input
                    type="text"
                    inputMode="numeric"
                    placeholder="MM/AA"
                    maxLength={5}
                    value={payment.expiryDate}
                    onChange={(event) =>
                      updatePayment('expiryDate', event.target.value)
                    }
                    required
                    disabled={busy}
                  />
                </label>

                <label>
                  CVV / CVC fictif
                  <input
                    type="text"
                    inputMode="numeric"
                    placeholder="000"
                    maxLength={4}
                    value={payment.cvv}
                    onChange={(event) =>
                      updatePayment(
                        'cvv',
                        event.target.value.replace(/\D/g, '')
                      )
                    }
                    required
                    disabled={busy}
                  />
                </label>
              </div>

              {paymentError && (
                <p className="payment-error" role="alert">
                  {paymentError}
                </p>
              )}

              <p className="payment-disclaimer">
                Démonstration uniquement. N'utilisez jamais une vraie carte bancaire.
                Aucune information de carte n'est transmise ou sauvegardée.
              </p>

              <button
                type="submit"
                className="payment-confirm"
                disabled={busy || remaining <= 0}
              >
                <CreditCard size={18} />
                {busy ? 'Confirmation en cours…' : 'Confirmer la réservation'}
              </button>
            </form>
          </div>
        </div>
      )}
    </section>
  );
}
