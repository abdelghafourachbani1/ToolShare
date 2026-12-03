// Fonctions pures de calcul sur les réservations (faciles à tester unitairement).
const MS_PAR_HEURE = 60 * 60 * 1000;

// Date de fin = date de début + durée (en heures).
function calculerDateFin(dateDebut, dureeHeures) {
  return new Date(new Date(dateDebut).getTime() + dureeHeures * MS_PAR_HEURE);
}

// Deux créneaux se chevauchent si chacun commence avant la fin de l'autre.
// Une réservation qui commence EXACTEMENT à la fin de la précédente ne chevauche pas.
function seChevauchent(a, b) {
  return a.dateDebut < b.dateFin && a.dateFin > b.dateDebut;
}

// Plus grand nombre d'exemplaires occupés en même temps par ces réservations pendant le créneau.
// Le maximum est toujours atteint au début du créneau ou au début d'une réservation.
function quantiteOccupee(reservations, { dateDebut, dateFin }) {
  const concernees = reservations.filter((r) => seChevauchent(r, { dateDebut, dateFin }));
  const instants = [dateDebut, ...concernees.map((r) => r.dateDebut).filter((debut) => debut > dateDebut)];
  const occupation = (instant) =>
    concernees
      .filter((r) => r.dateDebut <= instant && r.dateFin > instant)
      .reduce((total, r) => total + r.quantite, 0);
  return Math.max(...instants.map(occupation));
}

module.exports = { quantiteOccupee, calculerDateFin, seChevauchent, MS_PAR_HEURE };
