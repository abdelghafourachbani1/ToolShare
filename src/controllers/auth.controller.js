const authService = require('../services/auth.service');
const userService = require('../services/user.service');

async function login(req, res) {
  const { token, user } = await authService.login(req.body);
  res.json({ token, user });
}

async function register(req, res) {
  res.status(201).json({ user: await userService.register(req.body) });
}

function me(req, res) {
  res.json({ user: req.user });
}

module.exports = { login, register, me };
