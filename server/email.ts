import nodemailer from 'nodemailer';

type TicketEmail = {
  to: string;
  name: string;
  title: string;
  startsAt: Date;
  seatCodes: string[];
  ticketCode: string;
  tickets?: Array<{ seatCode: string; code: string }>;
};

function escapeHtml(value: string) {
  return value.replace(/[&<>"']/g, (character) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
  })[character]!);
}

export async function sendTicketEmail(ticket: TicketEmail) {
  const host = process.env.SMTP_HOST;
  const from = process.env.SMTP_FROM;
  const port = Number(process.env.SMTP_PORT ?? 587);
  const user = process.env.SMTP_USER;
  const pass = process.env.SMTP_PASSWORD;

  if (!host || !from || !Number.isInteger(port) || port < 1 || port > 65535 || Boolean(user) !== Boolean(pass)) {
    throw new Error('Configuration SMTP incomplète ou invalide.');
  }

  const transport = nodemailer.createTransport({
    host,
    port,
    secure: process.env.SMTP_SECURE === 'true',
    ...(user && pass ? { auth: { user, pass } } : {}),
  });
  const date = ticket.startsAt.toLocaleString('fr-CA', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
  const seats = ticket.seatCodes.join(', ');
  const safeName = escapeHtml(ticket.name);
  const safeTitle = escapeHtml(ticket.title);
  const safeDate = escapeHtml(date);
  const safeSeats = escapeHtml(seats);
  const safeCode = escapeHtml(ticket.ticketCode);
  const individualCodes = ticket.tickets?.map(({ seatCode, code }) =>
    `${seatCode}: ${code}`
  ) ?? [];
  const safeIndividualCodes = individualCodes.map(escapeHtml);

  await transport.sendMail({
    from,
    to: ticket.to,
    subject: `Votre billet Parterre · ${ticket.title}`,
    text: `Bonjour ${ticket.name},\n\nVotre réservation est confirmée.\nSéance : ${ticket.title}\nDate : ${date}\nPlaces : ${seats}\nCode de réservation : ${ticket.ticketCode}\n${individualCodes.length ? `Codes de billets individuels (à partager avec votre groupe) :\n${individualCodes.join('\n')}\n` : ''}`,
    html: `<p>Bonjour ${safeName},</p><p>Votre réservation est confirmée.</p><ul><li><strong>Séance :</strong> ${safeTitle}</li><li><strong>Date :</strong> ${safeDate}</li><li><strong>Places :</strong> ${safeSeats}</li></ul><p><strong>Code de réservation :</strong> ${safeCode}</p>${safeIndividualCodes.length ? `<p>Chaque personne peut utiliser son code individuel :</p><ul>${safeIndividualCodes.map((code) => `<li>${code}</li>`).join('')}</ul>` : ''}<p>Présentez le code individuel de votre place à l'entrée de la salle.</p>`,
  });
}

export type SessionModificationEmail = {
  to: string;
  name: string;
  title: string;
  oldStartsAt: Date;
  newStartsAt: Date;
  ticketCode: string;
  seatCodes: string;
  reason: string | null;
};

export async function sendSessionModificationEmail(message: SessionModificationEmail) {
  const host = process.env.SMTP_HOST;
  const from = process.env.SMTP_FROM;
  const port = Number(process.env.SMTP_PORT ?? 587);
  const user = process.env.SMTP_USER;
  const pass = process.env.SMTP_PASSWORD;

  if (!host || !from || !Number.isInteger(port) || port < 1 ||
      port > 65535 || Boolean(user) !== Boolean(pass)) {
    throw new Error('Configuration SMTP incomplète ou invalide.');
  }

  const transport = nodemailer.createTransport({
    host,
    port,
    secure: process.env.SMTP_SECURE === 'true',
    connectionTimeout: 10000,
    greetingTimeout: 10000,
    socketTimeout: 20000,
    ...(user && pass ? { auth: { user, pass } } : {}),
  });

  const formatDate = (date: Date) => date.toLocaleString('fr-CA', {
    timeZone: 'America/Toronto',
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });

  const oldDate = formatDate(message.oldStartsAt);
  const newDate = formatDate(message.newStartsAt);
  const reason = message.reason?.trim() ?? '';

  const reasonText = reason ? `\nMotif : ${reason}` : '';
  const reasonHtml = reason
    ? `<p><strong>Motif :</strong> ${escapeHtml(reason)}</p>`
    : '';

  await transport.sendMail({
    from,
    to: message.to,
    subject: `Modification de votre séance Parterre · ${message.title}`,
    text: `Bonjour ${message.name},\n\n` +
      `La séance « ${message.title} » que vous avez réservée a changé de date ou d'heure.\n\n` +
      `Ancienne date : ${oldDate}\n` +
      `Nouvelle date : ${newDate}${reasonText}\n\n` +
      `Places : ${message.seatCodes}\n` +
      `Référence du billet : ${message.ticketCode}\n\n` +
      `Vos places et votre code de billet restent valables.\n` +
      `Vous retrouverez les nouvelles informations dans Mes billets sur Parterre.\n\n` +
      `L'équipe Parterre`,
    html: `<p>Bonjour ${escapeHtml(message.name)},</p>` +
      `<p><strong>Votre séance a été modifiée.</strong></p>` +
      `<p>La séance « ${escapeHtml(message.title)} » a changé de date ou d'heure.</p>` +
      `<ul>` +
      `<li><strong>Ancienne date :</strong> ${escapeHtml(oldDate)}</li>` +
      `<li><strong>Nouvelle date :</strong> ${escapeHtml(newDate)}</li>` +
      `<li><strong>Places :</strong> ${escapeHtml(message.seatCodes)}</li>` +
      `<li><strong>Référence :</strong> ${escapeHtml(message.ticketCode)}</li>` +
      `</ul>` +
      reasonHtml +
      `<p>Vos places et votre code restent valables. ` +
      `Consultez <strong>Mes billets</strong> sur Parterre.</p>`,
  });
}


export type SessionCancellationEmail = {
  to: string;
  name: string;
  title: string;
  startsAt: Date;
  ticketCode: string;
  seatCodes: string;
  reason: string | null;
};

export async function sendSessionCancellationEmail(
  message: SessionCancellationEmail
) {
  const host = process.env.SMTP_HOST;
  const from = process.env.SMTP_FROM;
  const port = Number(process.env.SMTP_PORT ?? 587);
  const user = process.env.SMTP_USER;
  const pass = process.env.SMTP_PASSWORD;

  if (
    !host ||
    !from ||
    !Number.isInteger(port) ||
    port < 1 ||
    port > 65535 ||
    Boolean(user) !== Boolean(pass)
  ) {
    throw new Error('Configuration SMTP incomplète.');
  }

  const transport = nodemailer.createTransport({
    host,
    port,
    secure: process.env.SMTP_SECURE === 'true',
    connectionTimeout: 10000,
    greetingTimeout: 10000,
    socketTimeout: 20000,
    ...(user && pass ? { auth: { user, pass } } : {}),
  });

  const date = message.startsAt.toLocaleString('fr-CA', {
    timeZone: 'America/Toronto',
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });

  const reason = message.reason?.trim() ?? '';

  const reasonText = reason
    ? `\nMotif : ${reason}`
    : '';

  const reasonHtml = reason
    ? `<p><strong>Motif :</strong> ${escapeHtml(reason)}</p>`
    : '';

  await transport.sendMail({
    from,
    to: message.to,
    subject: `Annulation de votre séance Parterre · ${message.title}`,
    text:
      `Bonjour ${message.name},\n\n` +
      `Nous vous informons que votre séance a été annulée.\n\n` +
      `Spectacle : ${message.title}\n` +
      `Date prévue : ${date}\n` +
      `Places : ${message.seatCodes}\n` +
      `Référence du billet : ${message.ticketCode}` +
      `${reasonText}\n\n` +
      `Votre billet n'est plus valide pour cette séance.\n` +
      `Pour toute question concernant un éventuel remboursement, ` +
      `veuillez contacter l'organisateur.\n\n` +
      `Nous sommes désolés de ce changement.\n\n` +
      `L'équipe Parterre`,
    html:
      `<p>Bonjour ${escapeHtml(message.name)},</p>` +
      `<p><strong>Votre séance a été annulée.</strong></p>` +
      `<p>Nous vous informons de l'annulation de la séance suivante :</p>` +
      `<ul>` +
      `<li><strong>Spectacle :</strong> ${escapeHtml(message.title)}</li>` +
      `<li><strong>Date prévue :</strong> ${escapeHtml(date)}</li>` +
      `<li><strong>Places :</strong> ${escapeHtml(message.seatCodes)}</li>` +
      `<li><strong>Référence :</strong> ${escapeHtml(message.ticketCode)}</li>` +
      `</ul>` +
      reasonHtml +
      `<p>Votre billet n'est plus valide pour cette séance.</p>` +
      `<p>Pour toute question concernant un éventuel remboursement, ` +
      `veuillez contacter l'organisateur.</p>` +
      `<p>Nous sommes désolés de ce changement.</p>` +
      `<p>L'équipe Parterre</p>`,
  });
}

