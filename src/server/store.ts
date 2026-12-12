import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

export interface StoredDriver {
  driverId: string;
  name: string;
  phone: string;
  passwordHash: string;
  currentStamps: number;
  pendingSpin: boolean;
  pendingSpinSource: string | null;
  cycleNumber: number;
  totalStamps: number;
  totalRewardsEarned: number;
  createdAt: string;
  rewardHistory: StoredReward[];
}

export interface StoredOlaQr {
  title: string;
  subtitle: string;
  qrValue: string;
  customImageDataUrl: string | null;
  updatedAt: string;
}

export interface StoredReward {
  id: string;
  cycleNumber: number;
  rewardTitle: string;
  bonusAmount: string;
  isWin: boolean;
  delivered: boolean;
  deliveredAt: string | null;
  stampsCompleted: number;
  customerName: string;
  unlockedAt: string;
}

export interface StoredPrizeClaim {
  id: string;
  driverId: string;
  driverName: string;
  prizeName: string;
  isWin: boolean;
  cycleNumber: number;
  customerName: string;
  createdAt: string;
  delivered: boolean;
  deliveredAt: string | null;
}

export interface LoyaltyDatabase {
  adminUsername: string | null;
  adminPasswordHash: string | null;
  drivers: Record<string, StoredDriver>;
  olaQr: StoredOlaQr;
  prizeClaims: StoredPrizeClaim[];
}

const DATA_DIR = path.resolve(process.cwd(), 'data');
const DB_PATH = path.resolve(DATA_DIR, 'loyalty-db.json');

export const SPIN_WHEEL_SEGMENTS: ReadonlyArray<{
  label: string;
  isWin: boolean;
}> = [
  { label: 'Cup Set', isWin: true },
  { label: 'Tiffin Box', isWin: true },
  { label: 'Wall Clock', isWin: true },
  { label: 'Hand Watch', isWin: true },
  { label: 'Lemon Set', isWin: true },
  { label: 'Cash Reward ₹200', isWin: true },
  { label: 'Better Luck Next Time', isWin: false },
];

export function createDefaultOlaQr(): StoredOlaQr {
  return {
    title: 'GURMEET ROYAL STAY & RASOI — Ola QR',
    subtitle: 'Customers can scan this Ola QR code directly',
    qrValue: 'https://book.olacabs.com/',
    customImageDataUrl: null,
    updatedAt: new Date().toISOString(),
  };
}

function createInitialDatabase(): LoyaltyDatabase {
  return {
    adminUsername: null,
    adminPasswordHash: null,
    drivers: {},
    olaQr: createDefaultOlaQr(),
    prizeClaims: [],
  };
}

export function loadDatabase(): LoyaltyDatabase {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  if (!fs.existsSync(DB_PATH)) {
    const initial = createInitialDatabase();
    saveDatabase(initial);
    return initial;
  }
  try {
    const raw = fs.readFileSync(DB_PATH, 'utf8');
    const parsed = JSON.parse(raw) as Partial<LoyaltyDatabase>;
    const rawDrivers =
      parsed.drivers && typeof parsed.drivers === 'object'
        ? parsed.drivers
        : {};
    const normalizedDrivers: Record<string, StoredDriver> = {};
    for (const [id, d] of Object.entries(rawDrivers)) {
      normalizedDrivers[id] = {
        driverId: d.driverId,
        name: d.name,
        phone: d.phone,
        passwordHash: d.passwordHash,
        currentStamps: typeof d.currentStamps === 'number' ? d.currentStamps : 0,
        pendingSpin: Boolean(d.pendingSpin),
        pendingSpinSource: d.pendingSpinSource ?? null,
        cycleNumber: typeof d.cycleNumber === 'number' ? d.cycleNumber : 1,
        totalStamps: typeof d.totalStamps === 'number' ? d.totalStamps : 0,
        totalRewardsEarned:
          typeof d.totalRewardsEarned === 'number' ? d.totalRewardsEarned : 0,
        createdAt: d.createdAt || new Date().toISOString(),
        rewardHistory: Array.isArray(d.rewardHistory)
          ? d.rewardHistory.map((r) => ({
              ...r,
              isWin: typeof r.isWin === 'boolean' ? r.isWin : true,
              delivered: Boolean(r.delivered),
              deliveredAt: r.deliveredAt ?? null,
            }))
          : [],
      };
    }

    const defaultOla = createDefaultOlaQr();
    const rawOla =
      parsed.olaQr && typeof parsed.olaQr === 'object' ? parsed.olaQr : null;
    const olaQr: StoredOlaQr = rawOla
      ? {
          title:
            typeof rawOla.title === 'string' && rawOla.title.trim()
              ? rawOla.title
              : defaultOla.title,
          subtitle:
            typeof rawOla.subtitle === 'string' && rawOla.subtitle.trim()
              ? rawOla.subtitle
              : defaultOla.subtitle,
          qrValue:
            typeof rawOla.qrValue === 'string' && rawOla.qrValue.trim()
              ? rawOla.qrValue
              : defaultOla.qrValue,
          customImageDataUrl:
            typeof rawOla.customImageDataUrl === 'string'
              ? rawOla.customImageDataUrl
              : null,
          updatedAt:
            typeof rawOla.updatedAt === 'string'
              ? rawOla.updatedAt
              : defaultOla.updatedAt,
        }
      : defaultOla;

    return {
      adminUsername:
        typeof parsed.adminUsername === 'string'
          ? parsed.adminUsername
          : null,
      adminPasswordHash:
        typeof parsed.adminPasswordHash === 'string'
          ? parsed.adminPasswordHash
          : null,
      drivers: normalizedDrivers,
      olaQr,
      prizeClaims: Array.isArray(parsed.prizeClaims) ? parsed.prizeClaims : [],
    };
  } catch {
    const fallback = createInitialDatabase();
    saveDatabase(fallback);
    return fallback;
  }
}

export function saveDatabase(db: LoyaltyDatabase): void {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  const tmpPath = `${DB_PATH}.${process.pid}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(db, null, 2), 'utf8');
  fs.renameSync(tmpPath, DB_PATH);
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, originalHex] = parts;
  if (!salt || !originalHex) return false;
  try {
    const derived = crypto.scryptSync(password, salt, 64);
    const original = Buffer.from(originalHex, 'hex');
    if (derived.length !== original.length) return false;
    return crypto.timingSafeEqual(derived, original);
  } catch {
    return false;
  }
}

export function constantTimeEqualStrings(a: string, b: string): boolean {
  const hashA = crypto.createHash('sha256').update(a).digest();
  const hashB = crypto.createHash('sha256').update(b).digest();
  return crypto.timingSafeEqual(hashA, hashB);
}
