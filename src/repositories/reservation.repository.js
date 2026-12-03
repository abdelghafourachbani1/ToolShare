const Reservation = require('../models/reservation.model');
const { STATUTS_ACTIFS, STATUTS_RESERVATION } = require('../utils/constants');

async function create(data, session = null) {
  return new Reservation(data).save({ session });
}

const findById = (id, session = null) => Reservation.findById(id).session(session);

// Réservations actives qui occupent le matériel pendant le créneau.
function findOverlapping({ materiel, dateDebut, dateFin }, session = null) {
  return Reservation.find({
    materiel,
    statut: { $in: STATUTS_ACTIFS },
    dateDebut: { $lt: dateFin },
    dateFin: { $gt: dateDebut },
  }).session(session);
}

const findEnCours = (materiel, session = null) =>
  Reservation.find({ materiel, statut: STATUTS_RESERVATION.EN_COURS }).session(session);

const transition = (id, statutAttendu, changes, session = null) =>
  Reservation.findOneAndUpdate(
    { _id: id, statut: statutAttendu },
    { $set: changes },
    { session, returnDocument: 'after' }
  );

const cancelOwn = (id, utilisateur, now = new Date()) => Reservation.findOneAndUpdate(
  {
    _id: id,
    utilisateur,
    statut: { $in: [STATUTS_RESERVATION.EN_ATTENTE, STATUTS_RESERVATION.CONFIRMEE] },
    dateDebut: { $gt: now },
  },
  { $set: { statut: STATUTS_RESERVATION.ANNULEE } },
  { returnDocument: 'after' }
);

function toQuery({ magasin, materiel, utilisateur, statut, du, au }) {
  const query = {};
  if (magasin) query.magasin = magasin;
  if (materiel) query.materiel = materiel;
  if (utilisateur) query.utilisateur = utilisateur;
  if (statut) query.statut = statut;
  if (au) query.dateDebut = { $lt: au };
  if (du) query.dateFin = { $gt: du };
  return query;
}

const findPage = (criteres, { skip, limit }) =>
  Reservation.find(toQuery(criteres))
    .sort({ dateDebut: -1, _id: -1 })
    .skip(skip)
    .limit(limit)
    .populate('materiel', 'reference nom')
    .populate('utilisateur', 'nom email')
    .populate('magasin', 'nom');

const count = (criteres) => Reservation.countDocuments(toQuery(criteres));

module.exports = { create, findById, findOverlapping, findEnCours, transition, cancelOwn, findPage, count };
