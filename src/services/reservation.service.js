const reservationRepository = require('../repositories/reservation.repository');
const materielRepository = require('../repositories/materiel.repository');
const magasinRepository = require('../repositories/magasin.repository');
const { runInTransaction } = require('../repositories/transaction');
const { calculerDateFin, quantiteOccupee } = require('../utils/reservation');
const { isValidObjectId } = require('../utils/objectId');
const { STATUTS_RESERVATION, ETATS_MATERIEL } = require('../utils/constants');
const AppError = require('../utils/AppError');

const REMARQUES_MAX = 500;

// Valide la demande et calcule le créneau. Ne touche pas à la base.
function parseCreneau(params) {
  const { magasin, materiel, dateDebut, dureeHeures, quantite: quantiteBrute = 1 } = params || {};
  const errors = [];

  if (!isValidObjectId(magasin)) errors.push('magasin est requis (identifiant valide)');
  if (!isValidObjectId(materiel)) errors.push('materiel est requis (identifiant valide)');

  const debut = typeof dateDebut === 'string' ? new Date(dateDebut) : null;
  if (!debut || Number.isNaN(debut.getTime())) errors.push('dateDebut est requise (date ISO, ex. 2026-11-02T09:00:00Z)');
  else if (debut.getTime() < Date.now()) errors.push('dateDebut ne peut pas être dans le passé');

  const duree = typeof dureeHeures === 'string' && dureeHeures.trim() !== '' ? Number(dureeHeures) : dureeHeures;
  if (typeof duree !== 'number' || !Number.isFinite(duree) || duree <= 0) {
    errors.push('dureeHeures doit être un nombre strictement positif');
  }

  // Number() couvre aussi la query string de /disponibilite.
  const quantite = typeof quantiteBrute === 'string' ? Number(quantiteBrute) : quantiteBrute;
  if (!Number.isInteger(quantite) || quantite < 1) errors.push('quantite doit être un entier supérieur ou égal à 1');

  const dateFin = errors.length === 0 ? calculerDateFin(debut, duree) : null;
  if (dateFin && Number.isNaN(dateFin.getTime())) errors.push('dureeHeures est trop grande');

  if (errors.length > 0) throw new AppError(400, 'Données invalides', errors);
  return { magasin, materiel, dateDebut: debut, dureeHeures: duree, dateFin, quantite };
}

async function assertMagasinReservable(magasinId) {
  const magasin = await magasinRepository.findById(magasinId);
  if (!magasin) throw new AppError(404, 'Magasin introuvable');
  if (!magasin.actif) throw new AppError(409, 'Ce magasin est désactivé');
}

// Règles propres au matériel : appartenance au magasin, actif, disponible.
function assertMaterielReservable(materiel, magasinId) {
  if (!materiel) throw new AppError(404, 'Matériel introuvable');
  if (String(materiel.magasin) !== String(magasinId)) {
    throw new AppError(400, "Ce matériel n'appartient pas au magasin sélectionné");
  }
  if (!materiel.actif) throw new AppError(409, 'Ce matériel est désactivé');
  if (!materiel.disponible) throw new AppError(409, "Ce matériel est indisponible à la réservation");
}

// Nombre d'exemplaires libres pendant tout le créneau.
async function compterLibres(materiel, creneau, session) {
  const reservations = await reservationRepository.findOverlapping(creneau, session);
  return Math.max(materiel.quantite - quantiteOccupee(reservations, creneau), 0);
}

// Lecture seule : « ce matériel est-il libre sur ce créneau ? » (sans réserver).
async function verifierDisponibilite(params) {
  const creneau = parseCreneau(params);
  await assertMagasinReservable(creneau.magasin);
  const materiel = await materielRepository.findById(creneau.materiel);
  assertMaterielReservable(materiel, creneau.magasin);

  const quantiteDisponible = await compterLibres(materiel, creneau);
  return {
    disponible: quantiteDisponible >= creneau.quantite,
    quantiteDisponible,
    materiel: creneau.materiel,
    dateDebut: creneau.dateDebut,
    dateFin: creneau.dateFin,
  };
}

// Création sans double réservation, même avec des demandes simultanées :
// tout se passe dans une transaction, qui commence par verrouiller le matériel.
// Deux demandes concurrentes sur le même matériel sont donc exécutées l'une après l'autre,
// et la seconde voit la réservation de la première (et reçoit un 409 si les créneaux se chevauchent).
async function creer(user, params) {
  const creneau = parseCreneau(params);
  await assertMagasinReservable(creneau.magasin);

  return runInTransaction(async (session) => {
    const materiel = await materielRepository.lockForReservation(creneau.materiel, session);
    assertMaterielReservable(materiel, creneau.magasin);

    const libres = await compterLibres(materiel, creneau, session);
    if (libres === 0) throw new AppError(409, 'Ce matériel est déjà réservé sur ce créneau');
    if (libres < creneau.quantite) {
      throw new AppError(409, `Quantité insuffisante sur ce créneau : ${libres} exemplaire(s) disponible(s)`);
    }

    return reservationRepository.create({ ...creneau, utilisateur: user._id }, session);
  });
}

async function findReservationOrFail(id, session) {
  if (!isValidObjectId(id)) throw new AppError(400, 'Identifiant de réservation invalide');
  const reservation = await reservationRepository.findById(id, session);
  if (!reservation) throw new AppError(404, 'Réservation introuvable');
  return reservation;
}

// Un gestionnaire n'intervient que sur les réservations de son magasin.
function assertReservationDeSonMagasin(user, reservation) {
  if (String(reservation.magasin) !== String(user.magasin)) {
    throw new AppError(403, 'Cette réservation appartient à un autre magasin');
  }
}

// Réponse du gestionnaire à une demande : EN_ATTENTE -> CONFIRMEE ou REFUSEE.
// Le créneau est déjà retenu depuis la demande : il n'y a pas de chevauchement à revérifier.
async function repondre(user, id, statut) {
  const reservation = await findReservationOrFail(id);
  assertReservationDeSonMagasin(user, reservation);
  if (reservation.statut !== STATUTS_RESERVATION.EN_ATTENTE) {
    throw new AppError(409, `Seule une réservation en attente peut être traitée (statut actuel : ${reservation.statut})`);
  }

  if (statut === STATUTS_RESERVATION.CONFIRMEE) {
    if (reservation.dateFin <= new Date()) throw new AppError(409, 'Le créneau de cette réservation est passé');
    assertMaterielReservable(await materielRepository.findById(reservation.materiel), reservation.magasin);
  }

  const reponse = await reservationRepository.transition(id, STATUTS_RESERVATION.EN_ATTENTE, { statut });
  if (!reponse) throw new AppError(409, 'Cette réservation vient de changer de statut');
  return reponse;
}

const confirmer = (user, id) => repondre(user, id, STATUTS_RESERVATION.CONFIRMEE);
const refuser = (user, id) => repondre(user, id, STATUTS_RESERVATION.REFUSEE);

const MESSAGES_REMISE = {
  [STATUTS_RESERVATION.EN_ATTENTE]: "Cette réservation doit d'abord être confirmée",
  [STATUTS_RESERVATION.REFUSEE]: 'Cette réservation a été refusée',
  [STATUTS_RESERVATION.EN_COURS]: 'Ce matériel a déjà été remis',
  [STATUTS_RESERVATION.TERMINEE]: 'Cette réservation est terminée',
  [STATUTS_RESERVATION.ANNULEE]: 'Cette réservation est annulée',
};

// Remise du matériel : CONFIRMEE -> EN_COURS, avec la date réelle de sortie.
// Verrouille le matériel pour ne jamais remettre plus d'exemplaires que le magasin n'en possède.
async function remettre(user, id) {
  return runInTransaction(async (session) => {
    const reservation = await findReservationOrFail(id, session);
    assertReservationDeSonMagasin(user, reservation);

    if (reservation.statut !== STATUTS_RESERVATION.CONFIRMEE) {
      throw new AppError(409, MESSAGES_REMISE[reservation.statut] || 'Statut incompatible avec une remise');
    }

    const materiel = await materielRepository.lockForReservation(reservation.materiel, session);
    if (!materiel || !materiel.actif) throw new AppError(409, 'Ce matériel est désactivé');
    if (!materiel.disponible) throw new AppError(409, 'Ce matériel est indisponible');

    const enCours = await reservationRepository.findEnCours(reservation.materiel, session);
    const sortis = enCours.reduce((total, r) => total + r.quantite, 0);
    if (sortis + reservation.quantite > materiel.quantite) {
      throw new AppError(409, "Ce matériel est déjà emprunté : il doit d'abord être rendu");
    }

    const remise = await reservationRepository.transition(
      reservation._id,
      STATUTS_RESERVATION.CONFIRMEE,
      { statut: STATUTS_RESERVATION.EN_COURS, dateSortieReelle: new Date() },
      session
    );
    if (!remise) throw new AppError(409, 'Cette réservation vient de changer de statut');
    return remise;
  });
}

// Retour du matériel : EN_COURS -> TERMINEE, avec la date réelle de retour et l'état constaté.
// Un matériel rendu endommagé devient indisponible jusqu'à sa remise en service.
// Le retour reste possible même si le magasin, le matériel ou un compte est désactivé.
async function retourner(user, id, body) {
  const { etatConstate, remarques = '' } = body || {};
  const errors = [];
  const etats = Object.values(ETATS_MATERIEL);
  if (!etats.includes(etatConstate)) errors.push(`etatConstate doit valoir : ${etats.join(', ')}`);
  if (typeof remarques !== 'string') errors.push('remarques doit être un texte');
  else if (remarques.trim().length > REMARQUES_MAX) errors.push(`remarques : ${REMARQUES_MAX} caractères maximum`);
  if (errors.length > 0) throw new AppError(400, 'Données invalides', errors);

  return runInTransaction(async (session) => {
    const reservation = await findReservationOrFail(id, session);
    assertReservationDeSonMagasin(user, reservation);

    if (reservation.statut !== STATUTS_RESERVATION.EN_COURS) {
      throw new AppError(409, `Seul un emprunt en cours peut être retourné (statut actuel : ${reservation.statut})`);
    }

    const retour = await reservationRepository.transition(
      reservation._id,
      STATUTS_RESERVATION.EN_COURS,
      {
        statut: STATUTS_RESERVATION.TERMINEE,
        dateRetourReelle: new Date(),
        etatConstate,
        remarques: remarques.trim(),
      },
      session
    );
    if (!retour) throw new AppError(409, 'Cette réservation vient de changer de statut');

    if (etatConstate === ETATS_MATERIEL.ENDOMMAGE) {
      await materielRepository.updateById(reservation.materiel, { disponible: false }, session);
    }
    return retour;
  });
}

module.exports = { creer, verifierDisponibilite, confirmer, refuser, remettre, retourner };
