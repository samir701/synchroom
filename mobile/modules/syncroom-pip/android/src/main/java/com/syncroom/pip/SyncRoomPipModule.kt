package com.syncroom.pip

import android.app.Activity
import android.app.PictureInPictureParams
import android.content.pm.PackageManager
import android.os.Build
import android.util.Rational
import androidx.core.os.bundleOf
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

class SyncRoomPipModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("SyncRoomPip")

    Events("onPipModeChanged")

    OnCreate {
      instance = this@SyncRoomPipModule
    }

    OnDestroy {
      if (instance === this@SyncRoomPipModule) {
        instance = null
      }
      autoEnterEnabled = false
    }

    Function("isSupported") {
      val activity = appContext.currentActivity ?: return@Function false
      if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return@Function false
      activity.packageManager.hasSystemFeature(PackageManager.FEATURE_PICTURE_IN_PICTURE)
    }

    Function("isInPipMode") {
      val activity = appContext.currentActivity ?: return@Function false
      if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return@Function false
      activity.isInPictureInPictureMode
    }

    Function("setAutoEnterEnabled") { enabled: Boolean ->
      autoEnterEnabled = enabled
      val activity = appContext.currentActivity ?: return@Function false
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S &&
        activity.packageManager.hasSystemFeature(PackageManager.FEATURE_PICTURE_IN_PICTURE)
      ) {
        activity.runOnUiThread {
          try {
            val params = PictureInPictureParams.Builder()
              .setAspectRatio(Rational(16, 9))
              .setAutoEnterEnabled(enabled)
              .build()
            activity.setPictureInPictureParams(params)
          } catch (_: Throwable) {
            // Ignore devices that disallow PiP params updates mid-transition
          }
        }
        return@Function true
      }
      false
    }

    Function("enterPip") {
      val activity = appContext.currentActivity ?: return@Function false
      if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return@Function false
      if (!activity.packageManager.hasSystemFeature(PackageManager.FEATURE_PICTURE_IN_PICTURE)) {
        return@Function false
      }
      try {
        val builder = PictureInPictureParams.Builder()
          .setAspectRatio(Rational(16, 9))
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
          builder.setAutoEnterEnabled(autoEnterEnabled)
        }
        activity.enterPictureInPictureMode(builder.build())
      } catch (_: Throwable) {
        false
      }
    }
  }

  companion object {
    @Volatile
    var autoEnterEnabled: Boolean = false

    @Volatile
    private var instance: SyncRoomPipModule? = null

    @JvmStatic
    fun notifyPipModeChanged(isInPipMode: Boolean) {
      instance?.sendEvent(
        "onPipModeChanged",
        bundleOf("isInPipMode" to isInPipMode)
      )
    }

    @JvmStatic
    fun handleUserLeaveHint(activity: Activity) {
      // Android 12+ handles auto-enter via setAutoEnterEnabled(true) natively.
      // For Android 8.0–11, enter PiP from onUserLeaveHint when playback is active.
      if (!autoEnterEnabled) return
      if (Build.VERSION.SDK_INT in Build.VERSION_CODES.O until Build.VERSION_CODES.S &&
        activity.packageManager.hasSystemFeature(PackageManager.FEATURE_PICTURE_IN_PICTURE)
      ) {
        try {
          val params = PictureInPictureParams.Builder()
            .setAspectRatio(Rational(16, 9))
            .build()
          activity.enterPictureInPictureMode(params)
        } catch (_: Throwable) {
          // Ignore if system refuses PiP transition
        }
      }
    }
  }
}
