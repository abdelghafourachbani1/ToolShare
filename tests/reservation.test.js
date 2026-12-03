const test = require('node:test');
const assert = require('node:assert/strict');
const { calculerDateFin, seChevauchent, quantiteOccupee } = require('../src/utils/reservation');

test('calculates reservation end from start and duration', () => {
  const start = new Date('2026-11-01T10:00:00.000Z');
  assert.equal(calculerDateFin(start, 5).toISOString(), '2026-11-01T15:00:00.000Z');
});

test('detects overlapping reservations', () => {
  const existing = { dateDebut: new Date('2026-11-01T08:00:00Z'), dateFin: new Date('2026-11-01T12:00:00Z') };
  const overlapping = { dateDebut: new Date('2026-11-01T10:00:00Z'), dateFin: new Date('2026-11-01T14:00:00Z') };
  assert.equal(seChevauchent(existing, overlapping), true);
});

test('allows a reservation that starts when the previous one ends', () => {
  const existing = { dateDebut: new Date('2026-11-01T08:00:00Z'), dateFin: new Date('2026-11-01T12:00:00Z') };
  const contiguous = { dateDebut: new Date('2026-11-01T12:00:00Z'), dateFin: new Date('2026-11-01T16:00:00Z') };
  assert.equal(seChevauchent(existing, contiguous), false);
});

const heure = (h) => new Date(Date.UTC(2026, 10, 1, h));
const reservation = (debut, fin, quantite) => ({ dateDebut: heure(debut), dateFin: heure(fin), quantite });

test('counts the highest number of items used at the same time', () => {
  const creneau = { dateDebut: heure(8), dateFin: heure(18) };
  assert.equal(quantiteOccupee([], creneau), 0);
  // Successives : 2 puis 3 exemplaires, jamais 5 en même temps.
  assert.equal(quantiteOccupee([reservation(8, 10, 2), reservation(10, 12, 3)], creneau), 3);
  // Simultanées de 9 h à 10 h.
  assert.equal(quantiteOccupee([reservation(7, 10, 2), reservation(9, 12, 3)], creneau), 5);
  // Hors créneau.
  assert.equal(quantiteOccupee([reservation(6, 8, 4), reservation(18, 20, 4)], creneau), 0);
});
