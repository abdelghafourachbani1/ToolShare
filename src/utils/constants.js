const ROLES = Object.freeze({
  ADMIN: 'ADMIN',
  GESTIONNAIRE: 'GESTIONNAIRE',
  UTILISATEUR: 'UTILISATEUR',
});

const STATUTS_RESERVATION = Object.freeze({
  EN_ATTENTE: 'EN_ATTENTE',
  CONFIRMEE: 'CONFIRMEE',
  EN_COURS: 'EN_COURS',
  TERMINEE: 'TERMINEE',
  ANNULEE: 'ANNULEE',
  REFUSEE: 'REFUSEE',
});

// Statuts qui occupent le créneau d'un matériel (une réservation annulée ou refusée le libère).
const STATUTS_ACTIFS = Object.freeze([
  STATUTS_RESERVATION.EN_ATTENTE,
  STATUTS_RESERVATION.CONFIRMEE,
  STATUTS_RESERVATION.EN_COURS,
]);

const ETATS_MATERIEL = Object.freeze({
  BON: 'BON',
  ENDOMMAGE: 'ENDOMMAGE',
});

module.exports = { ROLES, STATUTS_RESERVATION, STATUTS_ACTIFS, ETATS_MATERIEL };
