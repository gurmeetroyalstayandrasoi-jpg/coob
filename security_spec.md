# CabLoop Security Specification (Phase 0)

## 1. Data Invariants
1. **Strict Ownership**: A driver profile at `/drivers/{driverId}` and its rewards subcollection `/drivers/{driverId}/rewards/{rewardId}` can only be read or written by the authenticated, email-verified user whose `request.auth.uid == driverId`.
2. **Valid Identifiers**: Both `driverId` and `rewardId` must match `^[a-zA-Z0-9_\-]+$` with length `<= 128`.
3. **Immutable Identity & Timestamps**: `uid` and `createdAt` on `/drivers/{driverId}` cannot be changed after creation. All `createdAt`, `updatedAt`, and `unlockedAt` fields must equal `request.time`.
4. **Bounded Step Loop Transitions**:
   - On creation, `currentStep == 0`, `cycleNumber == 1`, `totalCompletedSteps == 0`, `totalRewardsEarned == 0`.
   - On step advance (`currentStep < 9`), `currentStep == existing().currentStep + 1`, `totalCompletedSteps == existing().totalCompletedSteps + 1`, and `cycleNumber`/`totalRewardsEarned` remain unchanged.
   - On 10th-step completion (`existing().currentStep == 9`), `currentStep` resets atomically to `0`, `cycleNumber == existing().cycleNumber + 1`, `totalCompletedSteps == existing().totalCompletedSteps + 1`, and `totalRewardsEarned == existing().totalRewardsEarned + 1`.
5. **Reward Atomicity**: Creating a reward document in `/drivers/{driverId}/rewards/{rewardId}` requires `stepsCompleted == 10` and uses `getAfter()` on `/drivers/{driverId}` to ensure the parent driver profile incremented `totalRewardsEarned` in the exact same atomic batch. Rewards are immutable once created (no update or delete).
6. **Target Coordinate Bounds**: `targetLat` must be between `-90` and `90`; `targetLng` must be between `-180` and `180`; `targetName` is a string between 1 and 100 chars.

## 2. Adversarial Payloads ("Dirty Dozen")
1. Unauthenticated read of `/drivers/driver1`.
2. Cross-user read of `/drivers/driver2` by `driver1`.
3. Cross-user write to `/drivers/driver2/rewards/r1` by `driver1`.
4. Shadow field injection (`isAdmin: true`) on `/drivers/driver1` create or update.
5. Unverified email write (`email_verified == false`).
6. Oversized document ID (`'a'.repeat(200)`) or invalid characters (`driver/1`).
7. Client-forged `createdAt` or `unlockedAt` timestamp not equal to `request.time`.
8. Mutating `uid` or `createdAt` during an update.
9. Jumping `currentStep` directly from `0` to `9` in a single update.
10. Creating a reward entry with `stepsCompleted: 5` instead of `10`.
11. Creating an orphaned reward without atomically resetting and incrementing `/drivers/{driverId}` in the same batch.
12. Out-of-bounds GPS coordinates (`targetLat: 150`, `targetLng: -300`) or oversized `targetName` (`> 100` chars).
