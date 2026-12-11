const express = require('express');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const { User } = require('../models');
const { authenticate, buildUserAuthContext } = require('../middleware/auth');
const { env, requireJwtSecret } = require('../config/env');
const { HttpError } = require('../utils/errors');

const router = express.Router();

function signToken(user) {
  return jwt.sign({ sub: user._id.toString() }, requireJwtSecret(), {
    expiresIn: env.jwtExpiresIn,
  });
}

router.post('/register', async (req, res, next) => {
  try {
    const body = req.body || {};
    const { fullName, email, phone, password, defaultAddress } = body;

    // Never allow public signup to request or self-assign privileged roles
    if (
      (body.role !== undefined && body.role !== 'customer') ||
      body.roles !== undefined ||
      body.isAdmin !== undefined
    ) {
      throw new HttpError(
        403,
        'Public signup only creates Customer accounts. Use the Role Application form after signing in.'
      );
    }

    if (!fullName || !email || !phone || !password) {
      throw new HttpError(400, 'fullName, email, phone, and password are required');
    }
    if (String(password).length < 6) {
      throw new HttpError(400, 'Password must be at least 6 characters');
    }

    const normalizedEmail = String(email).trim().toLowerCase();
    const existing = await User.findOne({ email: normalizedEmail }).lean();
    if (existing) {
      throw new HttpError(409, 'An account with this email already exists');
    }

    const trimmedAddr = defaultAddress ? String(defaultAddress).trim() : null;
    const passwordHash = await bcrypt.hash(String(password), 10);
    const user = await User.create({
      fullName: String(fullName).trim(),
      email: normalizedEmail,
      phone: String(phone).trim(),
      passwordHash,
      role: 'customer',
      roles: ['customer'],
      defaultAddress: trimmedAddr,
      savedAddresses: trimmedAddr ? [trimmedAddr] : [],
    });

    const token = signToken(user);
    const formatted = await buildUserAuthContext(user);
    res.status(201).json({ token, user: formatted });
  } catch (err) {
    next(err);
  }
});

router.post('/login', async (req, res, next) => {
  try {
    const { email, password } = req.body || {};
    if (!email || !password) {
      throw new HttpError(400, 'Email and password are required');
    }

    const normalizedEmail = String(email).trim().toLowerCase();
    const user = await User.findOne({ email: normalizedEmail }).select('+passwordHash');
    if (!user) {
      throw new HttpError(401, 'Invalid email or password');
    }

    const matches = await bcrypt.compare(String(password), user.passwordHash);
    if (!matches) {
      throw new HttpError(401, 'Invalid email or password');
    }

    if (user.isSuspended) {
      throw new HttpError(
        403,
        'Your account has been suspended by a platform administrator.'
      );
    }

    const token = signToken(user);
    const formatted = await buildUserAuthContext(user);
    res.json({ token, user: formatted });
  } catch (err) {
    next(err);
  }
});

router.get('/me', authenticate, async (req, res) => {
  res.json({ user: req.user });
});

// Profile & saved delivery addresses management (never alters roles or suspension status)
router.patch('/profile', authenticate, async (req, res, next) => {
  try {
    const body = req.body || {};
    if (
      body.role !== undefined ||
      body.roles !== undefined ||
      body.isSuspended !== undefined ||
      body.isAdmin !== undefined
    ) {
      throw new HttpError(403, 'Profile editing cannot modify roles or account privileges');
    }

    const updates = {};
    if (typeof body.fullName === 'string' && body.fullName.trim().length >= 2) {
      updates.fullName = body.fullName.trim();
    }
    if (typeof body.phone === 'string' && body.phone.trim().length >= 6) {
      updates.phone = body.phone.trim();
    }
    if (typeof body.defaultAddress === 'string' && body.defaultAddress.trim().length >= 5) {
      updates.defaultAddress = body.defaultAddress.trim();
    }
    if (Array.isArray(body.savedAddresses)) {
      const cleaned = [
        ...new Set(
          body.savedAddresses
            .map((a) => String(a || '').trim())
            .filter((a) => a.length >= 5)
        ),
      ].slice(0, 10);
      updates.savedAddresses = cleaned;
      if (!updates.defaultAddress && cleaned.length > 0) {
        updates.defaultAddress = cleaned[0];
      }
    }

    const updated = await User.findByIdAndUpdate(
      req.user.id,
      { $set: updates },
      { new: true }
    ).lean();
    const formatted = await buildUserAuthContext(updated);
    res.json({ user: formatted });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
