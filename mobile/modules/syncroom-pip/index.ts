import { Platform } from 'react-native';
import { requireOptionalNativeModule, type EventSubscription } from 'expo-modules-core';

interface SyncRoomPipNativeModule {
  isSupported: () => boolean;
  isInPipMode: () => boolean;
  setAutoEnterEnabled: (enabled: boolean) => boolean;
  enterPip: () => boolean;
  addListener: (
    eventName: 'onPipModeChanged',
    listener: (event: { isInPipMode: boolean }) => void,
  ) => EventSubscription;
}

// Optional native module: returns null safely in Expo Go, active in EAS/dev Android builds.
const nativeModule =
  Platform.OS === 'android'
    ? requireOptionalNativeModule<SyncRoomPipNativeModule>('SyncRoomPip')
    : null;

export function isPipSupported(): boolean {
  try {
    return nativeModule?.isSupported() ?? false;
  } catch {
    return false;
  }
}

export function isCurrentlyInPipMode(): boolean {
  try {
    return nativeModule?.isInPipMode() ?? false;
  } catch {
    return false;
  }
}

export function setPipAutoEnterEnabled(enabled: boolean): void {
  try {
    nativeModule?.setAutoEnterEnabled(enabled);
  } catch {
    // No-op in Expo Go or unsupported devices
  }
}

export function enterPipMode(): boolean {
  try {
    return nativeModule?.enterPip() ?? false;
  } catch {
    return false;
  }
}

export function subscribePipModeChanged(
  listener: (isInPipMode: boolean) => void,
): () => void {
  if (!nativeModule?.addListener) {
    return () => undefined;
  }
  const sub = nativeModule.addListener('onPipModeChanged', (event) => {
    listener(Boolean(event?.isInPipMode));
  });
  return () => {
    sub.remove();
  };
}
