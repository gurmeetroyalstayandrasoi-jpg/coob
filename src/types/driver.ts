export const STAMPS_PER_CYCLE = 10;

export interface OlaQrConfig {
  title: string;
  subtitle: string;
  qrValue: string;
  customImageDataUrl: string | null;
  updatedAt: string;
}

export interface RewardHistoryItem {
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

export interface PrizeClaimAlert {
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

export interface DriverPublicProfile {
  driverId: string;
  name: string;
  phone: string;
  currentStamps: number;
  pendingSpin: boolean;
  cycleNumber: number;
  totalStamps: number;
  totalRewardsEarned: number;
  createdAt: string;
  rewardHistory: RewardHistoryItem[];
}

export interface AdminDriverSummary {
  driverId: string;
  name: string;
  phone: string;
  currentStamps: number;
  pendingSpin: boolean;
  cycleNumber: number;
  totalStamps: number;
  totalRewardsEarned: number;
  createdAt: string;
}

export interface AuthStatusResponse {
  adminClaimed: boolean;
  envPasscodeConfigured: boolean;
}

export type SessionRole = 'admin' | 'driver';
