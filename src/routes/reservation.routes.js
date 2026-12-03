const { Router } = require('express');
const reservationController = require('../controllers/reservation.controller');
const authenticate = require('../middlewares/authenticate');
const authorize = require('../middlewares/authorize');
const { ROLES } = require('../utils/constants');

const router = Router();

router.use(authenticate);

// Consultation : gestionnaire (son magasin) et Admin (tous les magasins)
router.get('/', authorize(ROLES.ADMIN, ROLES.GESTIONNAIRE), reservationController.lister);
router.get('/mes-reservations', authorize(ROLES.UTILISATEUR), reservationController.mesReservations);
router.patch('/:id/annuler', authorize(ROLES.UTILISATEUR), reservationController.annuler);

// Réserver et vérifier une disponibilité : rôle UTILISATEUR
router.get('/disponibilite', authorize(ROLES.UTILISATEUR), reservationController.verifierDisponibilite);
router.post('/', authorize(ROLES.UTILISATEUR), reservationController.creer);

// Réponse à une demande en attente : gestionnaire du magasin concerné
router.patch('/:id/confirmer', authorize(ROLES.GESTIONNAIRE), reservationController.confirmer);
router.patch('/:id/refuser', authorize(ROLES.GESTIONNAIRE), reservationController.refuser);

// Remise et retour du matériel : gestionnaire du magasin concerné
router.patch('/:id/remise', authorize(ROLES.GESTIONNAIRE), reservationController.remettre);
router.patch('/:id/retour', authorize(ROLES.GESTIONNAIRE), reservationController.retourner);

module.exports = router;
