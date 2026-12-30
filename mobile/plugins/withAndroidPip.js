const { withAndroidManifest, withMainActivity } = require('@expo/config-plugins');

const REQUIRED_CONFIG_CHANGES = [
  'keyboard',
  'keyboardHidden',
  'orientation',
  'screenSize',
  'smallestScreenSize',
  'screenLayout',
  'uiMode',
];

function mergeConfigChanges(existing) {
  const parts = new Set(
    String(existing || '')
      .split('|')
      .map((s) => s.trim())
      .filter(Boolean),
  );
  for (const flag of REQUIRED_CONFIG_CHANGES) {
    parts.add(flag);
  }
  return Array.from(parts).join('|');
}

/**
 * Enables Android Picture-in-Picture (PiP) support on MainActivity and wires
 * lifecycle callbacks to our local SyncRoomPip Expo Module.
 */
function withAndroidPip(config) {
  config = withAndroidManifest(config, (modConfig) => {
    const application = modConfig.modResults.manifest.application?.[0];
    if (application && Array.isArray(application.activity)) {
      application.activity = application.activity.map((activity) => {
        if (activity.$?.['android:name'] === '.MainActivity') {
          activity.$['android:supportsPictureInPicture'] = 'true';
          activity.$['android:resizeableActivity'] = 'true';
          activity.$['android:configChanges'] = mergeConfigChanges(
            activity.$['android:configChanges'],
          );
        }
        return activity;
      });
    }
    return modConfig;
  });

  config = withMainActivity(config, (modConfig) => {
    if (modConfig.modResults.language !== 'kt') {
      return modConfig;
    }

    let contents = modConfig.modResults.contents;

    // Add imports only once
    const importsToEnsure = [
      'import android.content.res.Configuration',
      'import com.syncroom.pip.SyncRoomPipModule',
    ];
    for (const imp of importsToEnsure) {
      if (!contents.includes(imp)) {
        contents = contents.replace(/^(package [^\n]+\n)/, `$1${imp}\n`);
      }
    }

    // Add PiP lifecycle hooks inside MainActivity class body if not already injected
    if (!contents.includes('override fun onPictureInPictureModeChanged')) {
      const hookBlock = `
  override fun onPictureInPictureModeChanged(
    isInPictureInPictureMode: Boolean,
    newConfig: Configuration
  ) {
    super.onPictureInPictureModeChanged(isInPictureInPictureMode, newConfig)
    SyncRoomPipModule.notifyPipModeChanged(isInPictureInPictureMode)
  }

  override fun onUserLeaveHint() {
    super.onUserLeaveHint()
    SyncRoomPipModule.handleUserLeaveHint(this)
  }
}
`;
      const lastBraceIdx = contents.lastIndexOf('}');
      if (lastBraceIdx !== -1) {
        contents = contents.slice(0, lastBraceIdx) + hookBlock;
      }
    }

    modConfig.modResults.contents = contents;
    return modConfig;
  });

  return config;
}

module.exports = withAndroidPip;
