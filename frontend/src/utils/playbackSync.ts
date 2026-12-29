import type { AuthoritativePlaybackState } from '@/types/playback.types';

export const SOFT_DRIFT_THRESHOLD_SECONDS = 0.75;
export const HARD_DRIFT_THRESHOLD_SECONDS = 2.0;

export type DriftCorrectionAction = 'none' | 'soft-seek' | 'hard-seek';

/**
 * Estimates the expected playback position using the authoritative server state
 * and an optional server-to-client clock offset (`serverNow - clientNow`).
 */
export function calculateExpectedPosition(
  state: AuthoritativePlaybackState,
  clientNowMs = Date.now(),
  serverClockOffsetMs = 0,
): number {
  if (state.status !== 'PLAYING') {
    return Math.max(0, state.positionSeconds);
  }

  const estimatedServerNowMs = clientNowMs + serverClockOffsetMs;
  const elapsedSeconds = Math.max(0, (estimatedServerNowMs - state.serverTimestamp) / 1000);
  return Math.max(0, state.positionSeconds + elapsedSeconds);
}

/**
 * Determines whether the local player has drifted enough to warrant correction.
 */
export function classifyPlaybackDrift(
  localPositionSeconds: number,
  expectedPositionSeconds: number,
): { driftSeconds: number; action: DriftCorrectionAction } {
  const driftSeconds = localPositionSeconds - expectedPositionSeconds;
  const absDrift = Math.abs(driftSeconds);

  if (absDrift >= HARD_DRIFT_THRESHOLD_SECONDS) {
    return { driftSeconds, action: 'hard-seek' };
  }
  if (absDrift >= SOFT_DRIFT_THRESHOLD_SECONDS) {
    return { driftSeconds, action: 'soft-seek' };
  }
  return { driftSeconds, action: 'none' };
}

export function generateCommandId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `cmd_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
}
