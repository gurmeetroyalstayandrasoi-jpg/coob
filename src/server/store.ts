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
  pendingSpinCustomerName: string | null;
  cycleNumber: number;
  totalStamps: number;
  totalRewardsEarned: number;
  lastScannedCustomerId: string | null;
  createdAt: string;
  rewardHistory: StoredReward[];
}

export interface StoredCustomer {
  id: string;
  customerName: string;
  address: string;
  lat: number;
  lng: number;
  qrToken: string;
  createdAt: string;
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
  customers: Record<string, StoredCustomer>;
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

export function generateQrToken(customerId: string): string {
  const randomPart = crypto.randomBytes(12).toString('hex').toUpperCase();
  return `CABLOOP-QR:${customerId}:${randomPart}`;
}

function createInitialDatabase(): LoyaltyDatabase {
  const now = new Date().toISOString();
  const c1Id = 'cust-central-station';
  const c2Id = 'cust-terminal-two';
  const c3Id = 'cust-harbor-plaza';

  return {
    adminUsername: null,
    adminPasswordHash: null,
    drivers: {},
    customers: {
      [c1Id]: {
        id: c1Id,
        customerName: 'Central Station Lounge',
        address: '100 Market St, Pickup Bay A',
        lat: 37.7765,
        lng: -122.4172,
        qrToken: generateQrToken(c1Id),
        createdAt: now,
      },
      [c2Id]: {
        id: c2Id,
        customerName: 'Airport Terminal 2 Gate',
        address: 'Arrivals Curb, Zone 4',
        lat: 37.6165,
        lng: -122.3847,
        qrToken: generateQrToken(c2Id),
        createdAt: now,
      },
      [c3Id]: {
        id: c3Id,
        customerName: 'Harbor Grand Hotel',
        address: '250 Embarcadero North',
        lat: 37.7955,
        lng: -122.3937,
        qrToken: generateQrToken(c3Id),
        createdAt: now,
      },
    },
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
        ...d,
        pendingSpin: Boolean(d.pendingSpin),
        pendingSpinCustomerName: d.pendingSpinCustomerName ?? null,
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
      customers:
        parsed.customers && typeof parsed.customers === 'object'
          ? parsed.customers
          : {},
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

export function haversineMeters(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number
): number {
  const R = 6371000;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) *
      Math.cos(toRad(lat2)) *
      Math.sin(dLng / 2) *
      Math.sin(dLng / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return R * c;
}
