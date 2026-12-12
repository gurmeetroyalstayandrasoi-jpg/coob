import type {
  AdminCustomerLocation,
  AdminDriverSummary,
  AuthStatusResponse,
  CustomerLocation,
  DriverPublicProfile,
  RewardHistoryItem,
} from '../types/driver';

async function requestJson<T>(
  url: string,
  options: RequestInit = {}
): Promise<T> {
  const res = await fetch(url, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      ...(options.headers || {}),
    },
  });

  const data = (await res.json().catch(() => ({}))) as { error?: string } & T;
  if (!res.ok) {
    throw new Error(data.error || `Request failed (${res.status})`);
  }
  return data;
}

function authHeaders(token: string): HeadersInit {
  return { Authorization: `Bearer ${token}` };
}

export function getAuthStatus(): Promise<AuthStatusResponse> {
  return requestJson<AuthStatusResponse>('/api/auth/status');
}

export function setupAdminPassword(
  username: string,
  password: string
): Promise<{ token: string; role: 'admin' }> {
  return requestJson('/api/auth/admin-setup', {
    method: 'POST',
    body: JSON.stringify({ username, password }),
  });
}

export function loginAdmin(
  username: string,
  password: string
): Promise<{ token: string; role: 'admin' }> {
  return requestJson('/api/auth/admin-login', {
    method: 'POST',
    body: JSON.stringify({ username, password }),
  });
}

export function loginDriver(
  driverId: string,
  password: string
): Promise<{ token: string; role: 'driver'; driverId: string }> {
  return requestJson('/api/auth/driver-login', {
    method: 'POST',
    body: JSON.stringify({ driverId, password }),
  });
}

export function changeAdminPassword(
  token: string,
  currentPassword: string,
  newPassword: string,
  newUsername?: string
): Promise<{ ok: boolean; adminUsername?: string }> {
  return requestJson('/api/admin/change-password', {
    method: 'POST',
    headers: authHeaders(token),
    body: JSON.stringify({ currentPassword, newPassword, newUsername }),
  });
}

export function getAdminOverview(token: string): Promise<{
  drivers: AdminDriverSummary[];
  customers: AdminCustomerLocation[];
  prizeClaims: import('../types/driver').PrizeClaimAlert[];
  envPasscodeConfigured: boolean;
  adminUsername?: string;
}> {
  return requestJson('/api/admin/overview', {
    headers: authHeaders(token),
  });
}

export function markPrizeClaimDelivered(
  token: string,
  claimId: string
): Promise<{ claim: import('../types/driver').PrizeClaimAlert }> {
  return requestJson(
    `/api/admin/prize-alerts/${encodeURIComponent(claimId)}/deliver`,
    {
      method: 'POST',
      headers: authHeaders(token),
    }
  );
}

export function createDriverAccount(
  token: string,
  payload: { driverId: string; name: string; phone: string; password: string }
): Promise<{ driver: AdminDriverSummary }> {
  return requestJson('/api/admin/drivers', {
    method: 'POST',
    headers: authHeaders(token),
    body: JSON.stringify(payload),
  });
}

export function resetDriverPassword(
  token: string,
  driverId: string,
  password: string
): Promise<{ ok: boolean }> {
  return requestJson(
    `/api/admin/drivers/${encodeURIComponent(driverId)}/reset-password`,
    {
      method: 'POST',
      headers: authHeaders(token),
      body: JSON.stringify({ password }),
    }
  );
}

export function registerCustomerLocation(
  token: string,
  payload: { customerName: string; address: string; lat: number; lng: number }
): Promise<{ customer: AdminCustomerLocation }> {
  return requestJson('/api/admin/customers', {
    method: 'POST',
    headers: authHeaders(token),
    body: JSON.stringify(payload),
  });
}

export function updateCustomerCoordinates(
  token: string,
  customerId: string,
  lat: number,
  lng: number
): Promise<{ customer: AdminCustomerLocation }> {
  return requestJson(
    `/api/admin/customers/${encodeURIComponent(customerId)}`,
    {
      method: 'PATCH',
      headers: authHeaders(token),
      body: JSON.stringify({ lat, lng }),
    }
  );
}

export function deleteCustomerLocation(
  token: string,
  customerId: string
): Promise<{ ok: boolean }> {
  return requestJson(
    `/api/admin/customers/${encodeURIComponent(customerId)}`,
    {
      method: 'DELETE',
      headers: authHeaders(token),
    }
  );
}

export function getDriverDashboard(token: string): Promise<{
  driver: DriverPublicProfile;
  customers: CustomerLocation[];
}> {
  return requestJson('/api/driver/me', {
    headers: authHeaders(token),
  });
}

export function submitQrStampScan(
  token: string,
  payload: {
    customerId: string;
    qrCode: string;
    driverLat: number;
    driverLng: number;
  }
): Promise<{
  driver: DriverPublicProfile;
  spinReady: boolean;
  verifiedDistanceMeters: number;
}> {
  return requestJson('/api/driver/scan-stamp', {
    method: 'POST',
    headers: authHeaders(token),
    body: JSON.stringify(payload),
  });
}

export function spinRewardWheel(token: string): Promise<{
  segmentIndex: number;
  prizeName: string;
  isWin: boolean;
  rewardEntry: RewardHistoryItem;
  driver: DriverPublicProfile;
}> {
  return requestJson('/api/driver/spin-wheel', {
    method: 'POST',
    headers: authHeaders(token),
  });
}
