package com.example.domain

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.os.Build
import android.os.IBinder
import androidx.core.app.NotificationCompat
import androidx.core.content.ContextCompat
import com.example.MainActivity
import com.example.R
import com.example.data.TrackingAudience
import kotlinx.coroutines.flow.MutableSharedFlow
import kotlinx.coroutines.flow.SharedFlow
import kotlinx.coroutines.flow.asSharedFlow
import java.util.Locale

enum class LiveTrackingServiceAction {
    PAUSE,
    RESUME,
    STOP_SHARING,
    END_JOURNEY
}

/**
 * Lightweight in-process bridge between notification actions and MoryonViewModel
 * so only one active GPS tracking engine runs (zero duplicate GPS listeners).
 */
object LiveTrackingServiceBridge {
    private val _actions = MutableSharedFlow<LiveTrackingServiceAction>(extraBufferCapacity = 8)
    val actions: SharedFlow<LiveTrackingServiceAction> = _actions.asSharedFlow()

    fun dispatch(action: LiveTrackingServiceAction) {
        _actions.tryEmit(action)
    }
}

/**
 * Play-policy-compliant Foreground Location Service (foregroundServiceType="location").
 * - Displays an unmistakable ongoing notification whenever active journey tracking is running.
 * - Never requests ACCESS_BACKGROUND_LOCATION.
 * - Provides direct Pause/Resume, Stop Sharing, and End Journey controls in the notification shade.
 */
class LiveTrackingForegroundService : Service() {

    override fun onBind(intent: Intent?): IBinder? = null

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        when (intent?.action) {
            ACTION_STOP_SERVICE -> {
                stopForeground(STOP_FOREGROUND_REMOVE)
                stopSelf()
                return START_NOT_STICKY
            }
            ACTION_CMD_PAUSE -> {
                LiveTrackingServiceBridge.dispatch(LiveTrackingServiceAction.PAUSE)
                return START_NOT_STICKY
            }
            ACTION_CMD_RESUME -> {
                LiveTrackingServiceBridge.dispatch(LiveTrackingServiceAction.RESUME)
                return START_NOT_STICKY
            }
            ACTION_CMD_STOP_SHARING -> {
                LiveTrackingServiceBridge.dispatch(LiveTrackingServiceAction.STOP_SHARING)
                return START_NOT_STICKY
            }
            ACTION_CMD_END_JOURNEY -> {
                LiveTrackingServiceBridge.dispatch(LiveTrackingServiceAction.END_JOURNEY)
                stopForeground(STOP_FOREGROUND_REMOVE)
                stopSelf()
                return START_NOT_STICKY
            }
        }

        ensureNotificationChannel()
        val isPaused = intent?.getBooleanExtra(EXTRA_IS_PAUSED, false) ?: false
        val sharingEnabled = intent?.getBooleanExtra(EXTRA_SHARING_ENABLED, false) ?: false
        val audienceKey = intent?.getStringExtra(EXTRA_AUDIENCE) ?: TrackingAudience.PRIVATE_ONLY.key
        val distanceKm = intent?.getDoubleExtra(EXTRA_DISTANCE_KM, 0.0) ?: 0.0
        val elapsedSec = intent?.getLongExtra(EXTRA_ELAPSED_SEC, 0L) ?: 0L
        val destination = intent?.getStringExtra(EXTRA_DESTINATION).orEmpty()

        val notification = buildNotification(
            isPaused = isPaused,
            sharingEnabled = sharingEnabled,
            audienceKey = audienceKey,
            distanceKm = distanceKm,
            elapsedSec = elapsedSec,
            destination = destination
        )

        runCatching {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                startForeground(
                    NOTIFICATION_ID,
                    notification,
                    ServiceInfo.FOREGROUND_SERVICE_TYPE_LOCATION
                )
            } else {
                startForeground(NOTIFICATION_ID, notification)
            }
        }
        return START_NOT_STICKY
    }

    private fun ensureNotificationChannel() {
        val manager = getSystemService(Context.NOTIFICATION_SERVICE) as? NotificationManager ?: return
        if (manager.getNotificationChannel(CHANNEL_ID) != null) return
        val channel = NotificationChannel(
            CHANNEL_ID,
            "MoryonGo Live GPS Tracking",
            NotificationManager.IMPORTANCE_LOW
        ).apply {
            description = "Shows when your live Marinduque commuter GPS journey is active."
            setShowBadge(false)
        }
        manager.createNotificationChannel(channel)
    }

    private fun buildNotification(
        isPaused: Boolean,
        sharingEnabled: Boolean,
        audienceKey: String,
        distanceKm: Double,
        elapsedSec: Long,
        destination: String
    ): Notification {
        val openAppIntent = Intent(this, MainActivity::class.java).apply {
            flags = Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_CLEAR_TOP
        }
        val contentPendingIntent = PendingIntent.getActivity(
            this,
            100,
            openAppIntent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )

        val mins = elapsedSec / 60L
        val secs = elapsedSec % 60L
        val timeText = String.format(Locale.US, "%02d:%02d", mins, secs)
        val distText = String.format(Locale.US, "%.2f km", distanceKm)
        val audienceLabel = if (sharingEnabled) {
            "Sharing (${TrackingAudience.fromKey(audienceKey).label})"
        } else {
            "Private (Not Sharing)"
        }
        val title = when {
            isPaused -> "MoryonGo GPS Paused · $distText"
            destination.isNotBlank() -> "Tracking to $destination"
            else -> "MoryonGo Live GPS Active"
        }
        val body = "$timeText · $distText · $audienceLabel"

        val builder = NotificationCompat.Builder(this, CHANNEL_ID)
            .setSmallIcon(R.mipmap.ic_launcher)
            .setContentTitle(title)
            .setContentText(body)
            .setOngoing(true)
            .setOnlyAlertOnce(true)
            .setCategory(NotificationCompat.CATEGORY_NAVIGATION)
            .setPriority(NotificationCompat.PRIORITY_LOW)
            .setContentIntent(contentPendingIntent)

        // Pause / Resume action
        val toggleAction = if (isPaused) ACTION_CMD_RESUME else ACTION_CMD_PAUSE
        val toggleLabel = if (isPaused) "Resume" else "Pause"
        val togglePending = PendingIntent.getService(
            this,
            101,
            Intent(this, LiveTrackingForegroundService::class.java).setAction(toggleAction),
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )
        builder.addAction(0, toggleLabel, togglePending)

        // Stop Sharing action when currently sharing
        if (sharingEnabled) {
            val stopSharePending = PendingIntent.getService(
                this,
                102,
                Intent(this, LiveTrackingForegroundService::class.java).setAction(ACTION_CMD_STOP_SHARING),
                PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
            )
            builder.addAction(0, "Stop Sharing", stopSharePending)
        }

        // End Journey action
        val endPending = PendingIntent.getService(
            this,
            103,
            Intent(this, LiveTrackingForegroundService::class.java).setAction(ACTION_CMD_END_JOURNEY),
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )
        builder.addAction(0, "End", endPending)

        return builder.build()
    }

    companion object {
        private const val CHANNEL_ID = "moryongo_live_tracking"
        private const val NOTIFICATION_ID = 4107

        private const val ACTION_UPDATE = "com.example.action.LIVE_TRACKING_UPDATE"
        private const val ACTION_STOP_SERVICE = "com.example.action.LIVE_TRACKING_STOP"
        private const val ACTION_CMD_PAUSE = "com.example.action.LIVE_TRACKING_PAUSE"
        private const val ACTION_CMD_RESUME = "com.example.action.LIVE_TRACKING_RESUME"
        private const val ACTION_CMD_STOP_SHARING = "com.example.action.LIVE_TRACKING_STOP_SHARING"
        private const val ACTION_CMD_END_JOURNEY = "com.example.action.LIVE_TRACKING_END"

        private const val EXTRA_IS_PAUSED = "extra_is_paused"
        private const val EXTRA_SHARING_ENABLED = "extra_sharing_enabled"
        private const val EXTRA_AUDIENCE = "extra_audience"
        private const val EXTRA_DISTANCE_KM = "extra_distance_km"
        private const val EXTRA_ELAPSED_SEC = "extra_elapsed_sec"
        private const val EXTRA_DESTINATION = "extra_destination"

        fun startOrUpdate(
            context: Context,
            isPaused: Boolean,
            sharingEnabled: Boolean,
            audienceKey: String,
            distanceKm: Double,
            elapsedSec: Long,
            destination: String
        ) {
            val intent = Intent(context.applicationContext, LiveTrackingForegroundService::class.java).apply {
                action = ACTION_UPDATE
                putExtra(EXTRA_IS_PAUSED, isPaused)
                putExtra(EXTRA_SHARING_ENABLED, sharingEnabled)
                putExtra(EXTRA_AUDIENCE, audienceKey)
                putExtra(EXTRA_DISTANCE_KM, distanceKm)
                putExtra(EXTRA_ELAPSED_SEC, elapsedSec)
                putExtra(EXTRA_DESTINATION, destination)
            }
            runCatching {
                ContextCompat.startForegroundService(context.applicationContext, intent)
            }
        }

        fun stop(context: Context) {
            val intent = Intent(context.applicationContext, LiveTrackingForegroundService::class.java).apply {
                action = ACTION_STOP_SERVICE
            }
            runCatching {
                context.applicationContext.stopService(intent)
            }
        }
    }
}
