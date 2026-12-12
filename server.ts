import 'dotenv/config';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import express, { type NextFunction, type Request, type Response } from 'express';
import {
  constantTimeEqualStrings,
  hashPassword,
  loadDatabase,
  saveDatabase,
  SPIN_WHEEL_SEGMENTS,
  verifyPassword,
} from './src/server/store.ts';

interface SessionClaims {
  role: 'admin' | 'driver';
  driverId?: string;
  exp: number;
}

interface AuthenticatedRequest extends Request {
  session?: SessionClaims;
}

const PORT = 3000;
const STAMPS_PER_CYCLE = 10;
const SESSION_TTL_MS = 12 * 60 * 60 * 1000;

const SESSION_SECRET =
  process.env.SESSION_SECRET?.trim() || crypto.randomBytes(32).toString('hex');

function signToken(claims: SessionClaims): string {
  const payload = Buffer.from(JSON.stringify(claims), 'utf8').toString(
    'base64url'
  );
  const sig = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(payload)
    .digest('base64url');
  return `${payload}.${sig}`;
}

function verifyToken(token: string): SessionClaims | null {
  const dotIdx = token.indexOf('.');
  if (dotIdx <= 0) return null;
  const payload = token.slice(0, dotIdx);
  const providedSig = token.slice(dotIdx + 1);
  if (!payload || !providedSig) return null;

  const expectedSig = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(payload)
    .digest('base64url');

  const bufA = Buffer.from(providedSig, 'utf8');
  const bufB = Buffer.from(expectedSig, 'utf8');
  if (bufA.length !== bufB.length || !crypto.timingSafeEqual(bufA, bufB)) {
    return null;
  }

  try {
    const parsed = JSON.parse(
      Buffer.from(payload, 'base64url').toString('utf8')
    ) as SessionClaims;
    if (
      !parsed ||
      (parsed.role !== 'admin' && parsed.role !== 'driver') ||
      typeof parsed.exp !== 'number' ||
      parsed.exp < Date.now()
    ) {
      return null;
    }
    if (parsed.role === 'driver' && typeof parsed.driverId !== 'string') {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

function extractBearerToken(req: Request): string | null {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) return null;
  return header.slice(7).trim() || null;
}

function requireRole(role: 'admin' | 'driver') {
  return (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    const token = extractBearerToken(req);
    if (!token) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    const claims = verifyToken(token);
    if (!claims || claims.role !== role) {
      res.status(403).json({ error: 'Access denied for this role.' });
      return;
    }
    req.session = claims;
    next();
  };
}

function stripQuotes(val: string | undefined): string {
  if (!val) return '';
  return val.trim().replace(/^["']+|["']+$/g, '').trim();
}

function isPlaceholderSecret(val: string | undefined): boolean {
  const trimmed = stripQuotes(val);
  if (!trimmed) return true;
  const upper = trimmed.toUpperCase();
  return (
    upper.startsWith('MY_') ||
    upper.startsWith('YOUR_') ||
    upper.includes('PLACEHOLDER') ||
    upper.includes('CHANGE_ME') ||
    upper === 'ADMIN_PASSCODE' ||
    upper === 'ADMIN_USERNAME' ||
    upper === 'UNDEFINED' ||
    upper === 'NULL' ||
    (trimmed.startsWith('<') && trimmed.endsWith('>'))
  );
}

function getEnvAdminUsername(): string | null {
  const val = stripQuotes(process.env.CABLOOP_ADMIN_USERNAME).toLowerCase();
  return !isPlaceholderSecret(val) && val ? val : null;
}

function getEnvAdminPasscode(): string | null {
  const val = stripQuotes(process.env.CABLOOP_ADMIN_PASSCODE);
  return !isPlaceholderSecret(val) && val ? val : null;
}

function sanitizeId(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  return raw.trim().toUpperCase();
}

function isValidDriverId(id: string): boolean {
  return /^[A-Z0-9_-]{3,32}$/.test(id);
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '1mb' }));

  // Auth status (checks whether admin credentials are claimed in DB or configured via env)
  app.get('/api/auth/status', (_req, res) => {
    const envPasscode = getEnvAdminPasscode();
    const db = loadDatabase();
    const hasDbAdmin = Boolean(db.adminUsername && db.adminPasswordHash);
    res.json({
      adminClaimed: hasDbAdmin || Boolean(envPasscode),
      envPasscodeConfigured: !hasDbAdmin && Boolean(envPasscode),
    });
  });

  // First-run inline admin setup when ADMIN_PASSCODE env is unset and DB has no credentials yet
  app.post('/api/auth/admin-setup', (req, res) => {
    const envPasscode = getEnvAdminPasscode();
    const db = loadDatabase();
    if (envPasscode || (db.adminUsername && db.adminPasswordHash)) {
      res.status(409).json({
        error: 'Admin credentials are already configured. Please use Admin Login.',
      });
      return;
    }

    const username =
      typeof req.body?.username === 'string'
        ? req.body.username.trim().toLowerCase()
        : '';
    const password =
      typeof req.body?.password === 'string' ? req.body.password : '';

    if (username.length < 2 || username.length > 64) {
      res
        .status(400)
        .json({ error: 'Admin name must be 2 to 64 characters.' });
      return;
    }
    if (password.length < 6 || password.length > 128) {
      res
        .status(400)
        .json({ error: 'Admin password must be 6 to 128 characters.' });
      return;
    }

    db.adminUsername = username;
    db.adminPasswordHash = hashPassword(password);
    saveDatabase(db);

    const token = signToken({
      role: 'admin',
      exp: Date.now() + SESSION_TTL_MS,
    });
    res.json({ token, role: 'admin' });
  });

  // Admin Login
  app.post('/api/auth/admin-login', (req, res) => {
    const username =
      typeof req.body?.username === 'string'
        ? req.body.username.trim().toLowerCase()
        : '';
    const password =
      typeof req.body?.password === 'string' ? req.body.password : '';
    if (!username || !password) {
      res
        .status(400)
        .json({ error: 'Admin name and password are both required.' });
      return;
    }

    const envUsername = getEnvAdminUsername();
    const envPasscode = getEnvAdminPasscode();
    const db = loadDatabase();

    let valid = false;
    if (db.adminUsername && db.adminPasswordHash) {
      valid =
        constantTimeEqualStrings(username, db.adminUsername) &&
        verifyPassword(password, db.adminPasswordHash);
    } else if (envPasscode) {
      const userMatches = envUsername
        ? constantTimeEqualStrings(username, envUsername)
        : true;
      valid = userMatches && constantTimeEqualStrings(password, envPasscode);
    } else {
      res.status(409).json({
        error: 'Admin account has not been claimed yet. Complete setup first.',
      });
      return;
    }

    if (!valid) {
      res.status(401).json({ error: 'Invalid admin name or password.' });
      return;
    }

    const token = signToken({
      role: 'admin',
      exp: Date.now() + SESSION_TTL_MS,
    });
    res.json({ token, role: 'admin' });
  });

  // Driver Login (no self-registration; only Admin-created credentials)
  app.post('/api/auth/driver-login', (req, res) => {
    const driverId = sanitizeId(req.body?.driverId);
    const password =
      typeof req.body?.password === 'string' ? req.body.password : '';

    if (!driverId || !password) {
      res
        .status(400)
        .json({ error: 'Driver ID and password are both required.' });
      return;
    }

    const db = loadDatabase();
    const driver = db.drivers[driverId];
    if (!driver || !verifyPassword(password, driver.passwordHash)) {
      res.status(401).json({ error: 'Invalid Driver ID or password.' });
      return;
    }

    const token = signToken({
      role: 'driver',
      driverId: driver.driverId,
      exp: Date.now() + SESSION_TTL_MS,
    });
    res.json({ token, role: 'driver', driverId: driver.driverId });
  });

  // Admin: Change Admin Name and/or Password
  app.post(
    '/api/admin/change-password',
    requireRole('admin'),
    (req, res) => {
      const dbCheck = loadDatabase();
      if (!dbCheck.adminPasswordHash && getEnvAdminPasscode()) {
        res.status(400).json({
          error:
            'Admin credentials are managed by environment secrets.',
        });
        return;
      }

      const currentPassword =
        typeof req.body?.currentPassword === 'string'
          ? req.body.currentPassword
          : '';
      const newPassword =
        typeof req.body?.newPassword === 'string' ? req.body.newPassword : '';
      const newUsername =
        typeof req.body?.newUsername === 'string'
          ? req.body.newUsername.trim().toLowerCase()
          : '';

      if (newPassword.length < 6 || newPassword.length > 128) {
        res
          .status(400)
          .json({ error: 'New password must be 6 to 128 characters.' });
        return;
      }
      if (newUsername && (newUsername.length < 2 || newUsername.length > 64)) {
        res
          .status(400)
          .json({ error: 'Admin name must be 2 to 64 characters.' });
        return;
      }

      const db = loadDatabase();
      if (
        !db.adminPasswordHash ||
        !verifyPassword(currentPassword, db.adminPasswordHash)
      ) {
        res.status(401).json({ error: 'Current admin password is incorrect.' });
        return;
      }

      if (newUsername) {
        db.adminUsername = newUsername;
      }
      db.adminPasswordHash = hashPassword(newPassword);
      saveDatabase(db);
      res.json({ ok: true, adminUsername: db.adminUsername });
    }
  );

  // Admin: Overview (all drivers + Ola QR config + Prize Claims)
  app.get('/api/admin/overview', requireRole('admin'), (_req, res) => {
    const db = loadDatabase();
    const drivers = Object.values(db.drivers)
      .map((d) => ({
        driverId: d.driverId,
        name: d.name,
        phone: d.phone,
        currentStamps: d.currentStamps,
        pendingSpin: Boolean(d.pendingSpin),
        cycleNumber: d.cycleNumber,
        totalStamps: d.totalStamps,
        totalRewardsEarned: d.totalRewardsEarned,
        createdAt: d.createdAt,
      }))
      .sort((a, b) => a.driverId.localeCompare(b.driverId));

    const hasDbAdmin = Boolean(db.adminUsername && db.adminPasswordHash);
    res.json({
      drivers,
      olaQr: db.olaQr,
      prizeClaims: db.prizeClaims,
      envPasscodeConfigured: !hasDbAdmin && Boolean(getEnvAdminPasscode()),
      adminUsername: db.adminUsername || getEnvAdminUsername() || 'admin',
    });
  });

  // Admin: Create Driver
  app.post('/api/admin/drivers', requireRole('admin'), (req, res) => {
    const driverId = sanitizeId(req.body?.driverId);
    const name = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
    const phone =
      typeof req.body?.phone === 'string' ? req.body.phone.trim() : '';
    const password =
      typeof req.body?.password === 'string' ? req.body.password : '';

    if (!isValidDriverId(driverId)) {
      res.status(400).json({
        error:
          'Driver ID must be 3–32 characters (letters, numbers, hyphens, underscores).',
      });
      return;
    }
    if (!name || name.length > 80) {
      res.status(400).json({ error: 'Driver name must be 1 to 80 characters.' });
      return;
    }
    if (!phone || phone.length > 32) {
      res.status(400).json({ error: 'Phone number must be 1 to 32 characters.' });
      return;
    }
    if (password.length < 4 || password.length > 128) {
      res.status(400).json({ error: 'Password must be 4 to 128 characters.' });
      return;
    }

    const db = loadDatabase();
    if (db.drivers[driverId]) {
      res.status(409).json({ error: `Driver ID "${driverId}" already exists.` });
      return;
    }

    db.drivers[driverId] = {
      driverId,
      name,
      phone,
      passwordHash: hashPassword(password),
      currentStamps: 0,
      pendingSpin: false,
      pendingSpinSource: null,
      cycleNumber: 1,
      totalStamps: 0,
      totalRewardsEarned: 0,
      createdAt: new Date().toISOString(),
      rewardHistory: [],
    };
    saveDatabase(db);

    res.status(201).json({
      driver: {
        driverId,
        name,
        phone,
        currentStamps: 0,
        pendingSpin: false,
        cycleNumber: 1,
        totalStamps: 0,
        totalRewardsEarned: 0,
        createdAt: db.drivers[driverId].createdAt,
      },
    });
  });

  // Admin: Reset Driver Password
  app.post(
    '/api/admin/drivers/:driverId/reset-password',
    requireRole('admin'),
    (req, res) => {
      const driverId = sanitizeId(req.params.driverId);
      const newPassword =
        typeof req.body?.password === 'string' ? req.body.password : '';

      if (newPassword.length < 4 || newPassword.length > 128) {
        res
          .status(400)
          .json({ error: 'New password must be 4 to 128 characters.' });
        return;
      }

      const db = loadDatabase();
      const driver = db.drivers[driverId];
      if (!driver) {
        res.status(404).json({ error: 'Driver not found.' });
        return;
      }

      driver.passwordHash = hashPassword(newPassword);
      saveDatabase(db);
      res.json({ ok: true });
    }
  );

  // Admin: Delete Driver record from list and database
  app.delete(
    '/api/admin/drivers/:driverId',
    requireRole('admin'),
    (req, res) => {
      const driverId = sanitizeId(req.params.driverId);
      if (!driverId) {
        res.status(400).json({ error: 'Driver ID is required.' });
        return;
      }

      const db = loadDatabase();
      if (!db.drivers[driverId]) {
        res.status(404).json({ error: 'Driver not found.' });
        return;
      }

      delete db.drivers[driverId];
      db.prizeClaims = db.prizeClaims.filter((c) => c.driverId !== driverId);
      saveDatabase(db);
      res.json({ ok: true, driverId });
    }
  );

  // Admin: Update Ola QR Code section for customer scanning
  app.put('/api/admin/ola-qr', requireRole('admin'), (req, res) => {
    const title =
      typeof req.body?.title === 'string' ? req.body.title.trim() : '';
    const subtitle =
      typeof req.body?.subtitle === 'string' ? req.body.subtitle.trim() : '';
    const qrValue =
      typeof req.body?.qrValue === 'string' ? req.body.qrValue.trim() : '';
    const rawImage = req.body?.customImageDataUrl;

    if (!title || title.length > 120) {
      res
        .status(400)
        .json({ error: 'Ola QR title must be 1 to 120 characters.' });
      return;
    }
    if (subtitle.length > 200) {
      res
        .status(400)
        .json({ error: 'Subtitle must be 200 characters or fewer.' });
      return;
    }
    if (!qrValue && !rawImage) {
      res.status(400).json({
        error: 'Provide an Ola QR link/text or upload an Ola QR image.',
      });
      return;
    }
    if (qrValue.length > 500) {
      res
        .status(400)
        .json({ error: 'Ola QR link/text must be 500 characters or fewer.' });
      return;
    }

    let customImageDataUrl: string | null = null;
    if (typeof rawImage === 'string' && rawImage.length > 0) {
      const allowedPrefix =
        rawImage.startsWith('data:image/png;base64,') ||
        rawImage.startsWith('data:image/jpeg;base64,') ||
        rawImage.startsWith('data:image/webp;base64,');
      if (!allowedPrefix || rawImage.length > 750_000) {
        res.status(400).json({
          error:
            'Custom Ola QR image must be a PNG, JPEG, or WebP file under 550 KB.',
        });
        return;
      }
      customImageDataUrl = rawImage;
    }

    const db = loadDatabase();
    db.olaQr = {
      title,
      subtitle:
        subtitle || 'Customers can scan this Ola QR code directly',
      qrValue: qrValue || db.olaQr.qrValue,
      customImageDataUrl,
      updatedAt: new Date().toISOString(),
    };
    saveDatabase(db);

    res.json({ olaQr: db.olaQr });
  });

  // Driver: Strict Isolated Profile + Public Ola QR Display
  app.get(
    '/api/driver/me',
    requireRole('driver'),
    (req: AuthenticatedRequest, res) => {
      const driverId = req.session?.driverId;
      if (!driverId) {
        res.status(401).json({ error: 'Unauthorized.' });
        return;
      }

      const db = loadDatabase();
      const driver = db.drivers[driverId];
      if (!driver) {
        res.status(404).json({ error: 'Driver profile not found.' });
        return;
      }

      res.json({
        driver: {
          driverId: driver.driverId,
          name: driver.name,
          phone: driver.phone,
          currentStamps: driver.currentStamps,
          pendingSpin: Boolean(driver.pendingSpin),
          cycleNumber: driver.cycleNumber,
          totalStamps: driver.totalStamps,
          totalRewardsEarned: driver.totalRewardsEarned,
          createdAt: driver.createdAt,
          rewardHistory: driver.rewardHistory,
        },
        olaQr: db.olaQr,
      });
    }
  );

  // Driver: Record Stamp (Strict QR / Barcode scan verification ONLY)
  app.post(
    '/api/driver/add-stamp',
    requireRole('driver'),
    (req: AuthenticatedRequest, res) => {
      const driverId = req.session?.driverId;
      if (!driverId) {
        res.status(401).json({ error: 'Unauthorized.' });
        return;
      }

      const qrCode =
        typeof req.body?.qrCode === 'string' ? req.body.qrCode.trim() : '';
      if (!qrCode) {
        res
          .status(400)
          .json({ error: 'Valid QR or barcode scan is required.' });
        return;
      }

      const db = loadDatabase();
      const driver = db.drivers[driverId];
      if (!driver) {
        res.status(404).json({ error: 'Driver account not found.' });
        return;
      }

      if (driver.pendingSpin || driver.currentStamps >= STAMPS_PER_CYCLE) {
        res.status(409).json({
          error:
            'You completed 10/10 stamps! Spin the reward wheel to claim your result before scanning another stamp.',
        });
        return;
      }

      if (!constantTimeEqualStrings(qrCode, db.olaQr.qrValue)) {
        res.status(400).json({
          error:
            'Scanned code does not match the active Ola QR code. Please scan the correct QR.',
        });
        return;
      }

      driver.totalStamps += 1;

      let spinReady = false;
      if (driver.currentStamps < STAMPS_PER_CYCLE - 1) {
        driver.currentStamps += 1;
      } else {
        driver.currentStamps = STAMPS_PER_CYCLE;
        driver.pendingSpin = true;
        driver.pendingSpinSource = db.olaQr.title;
        spinReady = true;
      }

      saveDatabase(db);

      res.json({
        driver: {
          driverId: driver.driverId,
          name: driver.name,
          phone: driver.phone,
          currentStamps: driver.currentStamps,
          pendingSpin: driver.pendingSpin,
          cycleNumber: driver.cycleNumber,
          totalStamps: driver.totalStamps,
          totalRewardsEarned: driver.totalRewardsEarned,
          createdAt: driver.createdAt,
          rewardHistory: driver.rewardHistory,
        },
        spinReady,
      });
    }
  );

  // Driver: Spin the 7-Segment Milestone Wheel & Auto-Reset 10/10 -> 0/10
  app.post(
    '/api/driver/spin-wheel',
    requireRole('driver'),
    (req: AuthenticatedRequest, res) => {
      const driverId = req.session?.driverId;
      if (!driverId) {
        res.status(401).json({ error: 'Unauthorized.' });
        return;
      }

      const db = loadDatabase();
      const driver = db.drivers[driverId];
      if (!driver) {
        res.status(404).json({ error: 'Driver account not found.' });
        return;
      }

      if (!driver.pendingSpin || driver.currentStamps < STAMPS_PER_CYCLE) {
        res.status(409).json({
          error:
            'Reach 10/10 stamps to unlock the Spin the Wheel reward.',
        });
        return;
      }

      const segmentIndex = crypto.randomInt(0, SPIN_WHEEL_SEGMENTS.length);
      const segment = SPIN_WHEEL_SEGMENTS[segmentIndex];
      const nowIso = new Date().toISOString();
      const claimId = `claim-${driver.cycleNumber}-${crypto
        .randomBytes(4)
        .toString('hex')}`;
      const stopName = driver.pendingSpinSource || db.olaQr.title;

      const rewardEntry = {
        id: claimId,
        cycleNumber: driver.cycleNumber,
        rewardTitle: segment.label,
        bonusAmount: segment.isWin ? 'Prize Won' : 'Better Luck Next Time',
        isWin: segment.isWin,
        delivered: false,
        deliveredAt: null,
        stampsCompleted: STAMPS_PER_CYCLE,
        customerName: stopName,
        unlockedAt: nowIso,
      };

      const prizeClaim = {
        id: claimId,
        driverId: driver.driverId,
        driverName: driver.name,
        prizeName: segment.label,
        isWin: segment.isWin,
        cycleNumber: driver.cycleNumber,
        customerName: stopName,
        createdAt: nowIso,
        delivered: false,
        deliveredAt: null,
      };

      driver.rewardHistory.unshift(rewardEntry);
      db.prizeClaims.unshift(prizeClaim);

      // Automatic Stamp Reset: 10/10 -> 0/10 ready for next 10-entry cycle
      driver.currentStamps = 0;
      driver.pendingSpin = false;
      driver.pendingSpinSource = null;
      driver.cycleNumber += 1;
      if (segment.isWin) {
        driver.totalRewardsEarned += 1;
      }

      saveDatabase(db);

      res.json({
        segmentIndex,
        prizeName: segment.label,
        isWin: segment.isWin,
        rewardEntry,
        driver: {
          driverId: driver.driverId,
          name: driver.name,
          phone: driver.phone,
          currentStamps: driver.currentStamps,
          pendingSpin: driver.pendingSpin,
          cycleNumber: driver.cycleNumber,
          totalStamps: driver.totalStamps,
          totalRewardsEarned: driver.totalRewardsEarned,
          createdAt: driver.createdAt,
          rewardHistory: driver.rewardHistory,
        },
      });
    }
  );

  // Admin: Mark a Prize Alert / Claim as Delivered
  app.post(
    '/api/admin/prize-alerts/:claimId/deliver',
    requireRole('admin'),
    (req, res) => {
      const claimId = String(req.params.claimId || '').trim();
      if (!claimId) {
        res.status(400).json({ error: 'Claim ID is required.' });
        return;
      }

      const db = loadDatabase();
      const claim = db.prizeClaims.find((c) => c.id === claimId);
      if (!claim) {
        res.status(404).json({ error: 'Prize alert not found.' });
        return;
      }

      if (!claim.delivered) {
        const deliveredAt = new Date().toISOString();
        claim.delivered = true;
        claim.deliveredAt = deliveredAt;

        const driver = db.drivers[claim.driverId];
        if (driver) {
          const histItem = driver.rewardHistory.find((r) => r.id === claim.id);
          if (histItem) {
            histItem.delivered = true;
            histItem.deliveredAt = deliveredAt;
          }
        }
        saveDatabase(db);
      }

      res.json({ claim });
    }
  );

  // Vite dev middleware or static dist serving
  const distDir = path.resolve(process.cwd(), 'dist');
  if (process.env.NODE_ENV === 'production' && fs.existsSync(distDir)) {
    app.use(express.static(distDir));
    app.get('/{*splat}', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`CabLoop server running on http://0.0.0.0:${PORT}`);
  });
}

void startServer();
