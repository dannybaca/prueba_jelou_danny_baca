const express = require('express');
const jwt = require('jsonwebtoken');
const { z } = require('zod');

const router = express.Router();

const tokenSchema = z.object({
  secret: z.string(),
});

router.post('/token', (req, res, next) => {
  try {
    const { secret } = tokenSchema.parse(req.body);

    if (secret !== process.env.ADMIN_SECRET) {
      return res.status(401).json({ error: 'Invalid secret' });
    }

    const token = jwt.sign({ role: 'admin' }, process.env.JWT_SECRET, { expiresIn: '24h' });
    res.json({ token, expires_in: 86400 });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
