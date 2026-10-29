import express from 'express';
import crypto from 'node:crypto';
import { ConfidentialClientApplication } from '@azure/msal-node';
import { config, msConfigured } from './config.js';
import { db, now } from './db.js';

const msal = msConfigured()
  ? new ConfidentialClientApplication({
      auth: {
        clientId: config.ms.clientId,
        clientSecret: config.ms.clientSecret,
        // Konkrétní tenant = přihlásí se jen účty školy.
        authority: `https://login.microsoftonline.com/${config.ms.tenantId}`,
      },
    })
  : null;

const redirectUri = `${config.publicUrl}/auth/callback`;
const SCOPES = ['openid', 'profile', 'email'];

function roleFor({ email, groups }) {
  const e = (email || '').toLowerCase();
  const r = config.roles;
  if (r.adminEmails.includes(e)) return 'admin';
  if (r.teacherEmails.includes(e)) return 'teacher';
  if (r.teacherEmailRegex && r.teacherEmailRegex.test(e)) return 'teacher';
  if (r.teacherGroupId && Array.isArray(groups) && groups.includes(r.teacherGroupId)) return 'teacher';
  return null; // nerozhodnuto – ponecháme roli z databáze (admin ji mohl ručně změnit)
}

function upsertUser({ oid, email, name, groups }) {
  const detected = roleFor({ email, groups });
  const existing = db.prepare('SELECT * FROM users WHERE ms_oid = ?').get(oid);
  if (existing) {
    // Automaticky role jen povyšujeme; ruční nastavení admina se nepřepisuje směrem dolů.
    const rank = { student: 0, teacher: 1, admin: 2 };
    const role = detected && rank[detected] > rank[existing.role] ? detected : existing.role;
    db.prepare('UPDATE users SET email = ?, name = ?, role = ?, last_login = ? WHERE id = ?')
      .run(email, name, role, now(), existing.id);
    return { ...existing, email, name, role };
  }
  const role = detected || 'student';
  const res = db.prepare('INSERT INTO users (ms_oid, email, name, role, created_at, last_login) VALUES (?, ?, ?, ?, ?, ?)')
    .run(oid, email, name, role, now(), now());
  return { id: Number(res.lastInsertRowid), ms_oid: oid, email, name, role };
}

const safeReturn = (r) => (typeof r === 'string' && r.startsWith('/') && !r.startsWith('//') ? r : '/');

export const authRouter = express.Router();

authRouter.get('/login', async (req, res, next) => {
  const returnTo = safeReturn(req.query.return);
  if (!msal) {
    if (config.devLogin) return res.redirect(`/dev-login.html?return=${encodeURIComponent(returnTo)}`);
    return res.status(500).send('Microsoft přihlášení není nakonfigurováno (MS_TENANT_ID, MS_CLIENT_ID, MS_CLIENT_SECRET).');
  }
  try {
    const state = crypto.randomBytes(16).toString('hex');
    req.session.oauth = { state, returnTo };
    const url = await msal.getAuthCodeUrl({ scopes: SCOPES, redirectUri, state, prompt: 'select_account' });
    res.redirect(url);
  } catch (e) { next(e); }
});

authRouter.get('/callback', async (req, res, next) => {
  try {
    const saved = req.session.oauth;
    if (!saved || req.query.state !== saved.state) return res.status(400).send('Neplatný stav přihlášení, zkuste to znovu.');
    if (req.query.error) return res.status(400).send(`Přihlášení selhalo: ${String(req.query.error_description || req.query.error)}`);
    const result = await msal.acquireTokenByCode({ code: String(req.query.code), scopes: SCOPES, redirectUri });
    const c = result.idTokenClaims;
    const user = upsertUser({
      oid: c.oid,
      email: c.preferred_username || c.email || '',
      name: c.name || c.preferred_username || 'Uživatel',
      groups: c.groups,
    });
    delete req.session.oauth;
    req.session.regenerate((err) => {
      if (err) return next(err);
      req.session.userId = user.id;
      res.redirect(saved.returnTo);
    });
  } catch (e) { next(e); }
});

// Vývojové přihlášení bez Microsoftu – aktivní jen s DEV_LOGIN=true.
authRouter.post('/dev', express.urlencoded({ extended: false }), (req, res) => {
  if (!config.devLogin) return res.status(404).end();
  const name = String(req.body.name || 'Test').slice(0, 60);
  const role = ['student', 'teacher', 'admin'].includes(req.body.role) ? req.body.role : 'teacher';
  const user = upsertUser({ oid: `dev:${name.toLowerCase()}`, email: `${name.toLowerCase().replace(/\s+/g, '.')}@dev.local`, name });
  db.prepare('UPDATE users SET role = ? WHERE id = ?').run(role, user.id);
  req.session.regenerate(() => {
    req.session.userId = user.id;
    res.redirect(safeReturn(req.body.return));
  });
});

authRouter.get('/logout', (req, res) => {
  req.session.destroy(() => {
    res.clearCookie('kvz.sid');
    if (msal) {
      const post = encodeURIComponent(config.publicUrl + '/');
      return res.redirect(`https://login.microsoftonline.com/${config.ms.tenantId}/oauth2/v2.0/logout?post_logout_redirect_uri=${post}`);
    }
    res.redirect('/');
  });
});

export function getUser(session) {
  if (!session?.userId) return null;
  return db.prepare('SELECT id, email, name, role FROM users WHERE id = ?').get(session.userId) || null;
}

export function requireUser(req, res, next) {
  const user = getUser(req.session);
  if (!user) return res.status(401).json({ error: 'Nepřihlášen' });
  req.user = user;
  next();
}

export function requireTeacher(req, res, next) {
  requireUser(req, res, () => {
    if (req.user.role === 'student') return res.status(403).json({ error: 'Pouze pro učitele' });
    next();
  });
}

export function requireAdmin(req, res, next) {
  requireUser(req, res, () => {
    if (req.user.role !== 'admin') return res.status(403).json({ error: 'Pouze pro správce' });
    next();
  });
}
