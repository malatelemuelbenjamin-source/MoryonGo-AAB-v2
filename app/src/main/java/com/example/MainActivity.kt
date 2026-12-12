package com.example

import android.Manifest
import android.annotation.SuppressLint
import android.app.Activity
import android.content.ComponentCallbacks2
import android.content.Context
import android.content.ContextWrapper
import android.content.Intent
import android.content.pm.PackageManager
import java.lang.ref.WeakReference
import android.graphics.Color as AndroidColor
import android.location.Location
import android.location.LocationListener
import android.location.LocationManager
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.os.CancellationSignal
import android.os.Handler
import android.os.Looper
import java.net.HttpURLConnection
import java.net.URL
import java.util.concurrent.Executors
import java.util.concurrent.atomic.AtomicLong
import android.provider.Settings
import android.view.View
import android.view.ViewGroup
import android.webkit.GeolocationPermissions
import android.webkit.JavascriptInterface
import android.webkit.WebChromeClient
import android.webkit.WebResourceError
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import org.json.JSONObject
import androidx.activity.ComponentActivity
import androidx.activity.compose.BackHandler
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.background
import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawing
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.layout.windowInsetsPadding
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Button
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.darkColorScheme
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateListOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.viewinterop.AndroidView
import androidx.core.content.ContextCompat
import androidx.core.content.pm.PackageInfoCompat
import androidx.credentials.ClearCredentialStateRequest
import androidx.credentials.CredentialManager
import androidx.credentials.CustomCredential
import androidx.credentials.GetCredentialRequest
import androidx.credentials.exceptions.GetCredentialCancellationException
import androidx.credentials.exceptions.GetCredentialException
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleEventObserver
import androidx.lifecycle.compose.LocalLifecycleOwner
import androidx.lifecycle.lifecycleScope
import com.google.android.libraries.identity.googleid.GetGoogleIdOption
import com.google.android.libraries.identity.googleid.GetSignInWithGoogleOption
import com.google.android.libraries.identity.googleid.GoogleIdTokenCredential
import com.google.android.libraries.identity.googleid.GoogleIdTokenParsingException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import java.io.ByteArrayInputStream
import java.io.IOException
import java.net.URLDecoder
import java.security.MessageDigest
import java.util.Locale

private const val APP_SCHEME = "https"
private const val APP_HOST = "appassets.moryongo.local"
private const val APP_START_URL = "$APP_SCHEME://$APP_HOST/"
private const val ASSETS_ROOT = "www"

private val MorionCrimson = Color(0xFFB3122C)
private val MorionCrimsonLight = Color(0xFFFFB3B8)
private val OnMorionCrimsonDark = Color(0xFF680014)
private val IslandTeal = Color(0xFF0D9488)
private val IslandTealLight = Color(0xFF5EEAD4)
private val ParchmentBackground = Color(0xFFF6EFE1)
private val ParchmentSurface = Color(0xFFFFFBF2)
private val InkDark = Color(0xFF1E1A16)
private val InkMuted = Color(0xFF574F45)
private val NightBackground = Color(0xFF0C1520)
private val NightSurface = Color(0xFF152232)
private val NightText = Color(0xFFF3ECE0)
private val NightTextMuted = Color(0xFFBEC6D0)

private val MoryonLightColorScheme = lightColorScheme(
    primary = MorionCrimson,
    onPrimary = Color.White,
    secondary = IslandTeal,
    onSecondary = Color.White,
    background = ParchmentBackground,
    onBackground = InkDark,
    surface = ParchmentSurface,
    onSurface = InkDark,
    onSurfaceVariant = InkMuted
)

private val MoryonDarkColorScheme = darkColorScheme(
    primary = MorionCrimsonLight,
    onPrimary = OnMorionCrimsonDark,
    secondary = IslandTealLight,
    onSecondary = NightBackground,
    background = NightBackground,
    onBackground = NightText,
    surface = NightSurface,
    onSurface = NightText,
    onSurfaceVariant = NightTextMuted
)

private val ALLOWED_EXTERNAL_SCHEMES = setOf("http", "https", "mailto", "tel", "geo")
private val ALLOWED_BROWSER_AUTH_HOSTS = setOf(
    "ais-pre-hxafsjyhvzjmdqvmobd2zq-981372527193.asia-southeast1.run.app",
    "ais-dev-hxafsjyhvzjmdqvmobd2zq-981372527193.asia-southeast1.run.app",
    "gen-lang-client-0478259006.firebaseapp.com"
)

private data class PendingGeoRequest(
    val origin: String,
    val callback: GeolocationPermissions.Callback
)

class MainActivity : ComponentActivity() {
    @Volatile
    private var activeWebViewRef: WeakReference<WebView>? = null

    @Volatile
    private var activeAuthBridgeRef: WeakReference<NativeAuthBridge>? = null

    @Volatile
    private var pendingCallbackUri: Uri? = null

    internal fun setActiveWebView(view: WebView?) {
        activeWebViewRef = if (view != null) WeakReference(view) else null
    }

    internal fun setActiveAuthBridge(bridge: NativeAuthBridge?) {
        activeAuthBridgeRef = if (bridge != null) WeakReference(bridge) else null
        val queued = pendingCallbackUri
        if (bridge != null && queued != null) {
            pendingCallbackUri = null
            bridge.handleAuthCallbackUri(queued)
        }
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        setIntent(intent)
        handleIncomingAuthIntent(intent)
    }

    private fun handleIncomingAuthIntent(intent: Intent?) {
        val data = intent?.data ?: return
        if (data.scheme != "moryongo" || data.host != "auth-callback") return
        val bridge = activeAuthBridgeRef?.get()
        if (bridge != null) {
            bridge.handleAuthCallbackUri(data)
        } else {
            pendingCallbackUri = data
        }
    }

    @Suppress("DEPRECATION")
    override fun onTrimMemory(level: Int) {
        super.onTrimMemory(level)
        val shouldTrim =
            level >= ComponentCallbacks2.TRIM_MEMORY_UI_HIDDEN ||
                level >= ComponentCallbacks2.TRIM_MEMORY_RUNNING_LOW
        if (!shouldTrim) return
        val wv = activeWebViewRef?.get() ?: return
        runOnUiThread {
            runCatching {
                val curUrl = wv.url ?: return@runCatching
                val uri = Uri.parse(curUrl)
                if (uri.scheme == APP_SCHEME && uri.host == APP_HOST) {
                    wv.evaluateJavascript(
                        "window.dispatchEvent(new CustomEvent('moryongo:trim-memory',{detail:{level:$level}}));",
                        null
                    )
                }
            }
        }
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        enableEdgeToEdge()
        handleIncomingAuthIntent(intent)
        setContent {
            val darkTheme = isSystemInDarkTheme()
            MaterialTheme(
                colorScheme = if (darkTheme) MoryonDarkColorScheme else MoryonLightColorScheme
            ) {
                Surface(
                    modifier = Modifier.fillMaxSize(),
                    color = MaterialTheme.colorScheme.background
                ) {
                    MoryonGoWebHost()
                }
            }
        }
    }
}

@SuppressLint("SetJavaScriptEnabled")
@Composable
private fun MoryonGoWebHost() {
    val context = LocalContext.current
    val activity = remember(context) { context.findActivity() }
    val mainActivity = activity as? MainActivity
    val lifecycleOwner = LocalLifecycleOwner.current

    var isLoading by remember { mutableStateOf(true) }
    var hasLoadError by remember { mutableStateOf(false) }
    var showLocationDeniedNotice by remember { mutableStateOf(false) }
    val pendingGeoRequests = remember { mutableStateListOf<PendingGeoRequest>() }
    var webViewRef by remember { mutableStateOf<WebView?>(null) }
    var nativeGpsRef by remember { mutableStateOf<NativeGpsController?>(null) }

    val webViewDescription = stringResource(R.string.webview_content_description)
    val loadingDescription = stringResource(R.string.loading_indicator_description)

    val locationPermissionLauncher = rememberLauncherForActivityResult(
        contract = ActivityResultContracts.RequestMultiplePermissions()
    ) { results ->
        val granted = results[Manifest.permission.ACCESS_FINE_LOCATION] == true ||
            results[Manifest.permission.ACCESS_COARSE_LOCATION] == true
        showLocationDeniedNotice = !granted
        val requests = pendingGeoRequests.toList()
        pendingGeoRequests.clear()
        requests.forEach { pending ->
            runCatching {
                pending.callback.invoke(pending.origin, granted, false)
            }
        }
        nativeGpsRef?.onPermissionResult(granted)
    }

    val nativeGps = remember(context) {
        NativeGpsController(
            context = context.applicationContext,
            onRequestPermission = {
                locationPermissionLauncher.launch(
                    arrayOf(
                        Manifest.permission.ACCESS_FINE_LOCATION,
                        Manifest.permission.ACCESS_COARSE_LOCATION
                    )
                )
            }
        )
    }

    val nativeWeather = remember { NativeWeatherBridge() }
    val nativeAuth = remember(mainActivity) { NativeAuthBridge(mainActivity) }

    val webView = remember(context) {
        WebView(context).apply {
            layoutParams = ViewGroup.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.MATCH_PARENT
            )
            setBackgroundColor(AndroidColor.TRANSPARENT)
            overScrollMode = View.OVER_SCROLL_NEVER

            settings.apply {
                javaScriptEnabled = true
                domStorageEnabled = true
                @Suppress("DEPRECATION")
                databaseEnabled = true
                setGeolocationEnabled(true)
                allowFileAccess = false
                allowContentAccess = false
                mixedContentMode = WebSettings.MIXED_CONTENT_NEVER_ALLOW
                setSupportZoom(false)
                builtInZoomControls = false
                displayZoomControls = false
                setSupportMultipleWindows(false)
                javaScriptCanOpenWindowsAutomatically = false
                useWideViewPort = true
                loadWithOverviewMode = true
                mediaPlaybackRequiresUserGesture = false
                cacheMode = WebSettings.LOAD_DEFAULT
            }

            webViewClient = object : WebViewClient() {
                override fun shouldInterceptRequest(
                    view: WebView?,
                    request: WebResourceRequest?
                ): WebResourceResponse? {
                    val uri = request?.url ?: return null
                    if (uri.scheme != APP_SCHEME || uri.host != APP_HOST) {
                        return null
                    }
                    return serveLocalAsset(context, uri)
                }

                override fun shouldOverrideUrlLoading(
                    view: WebView?,
                    request: WebResourceRequest?
                ): Boolean {
                    val uri = request?.url ?: return false
                    if (uri.scheme == APP_SCHEME && uri.host == APP_HOST) {
                        return false
                    }
                    val scheme = uri.scheme?.lowercase(Locale.ROOT).orEmpty()
                    if (scheme == "intent") {
                        runCatching {
                            val parsed = Intent.parseUri(uri.toString(), Intent.URI_INTENT_SCHEME)
                            val fallbackUrl = parsed.getStringExtra("browser_fallback_url")
                            val targetUri = when {
                                fallbackUrl != null && fallbackUrl.startsWith("https://") -> Uri.parse(fallbackUrl)
                                parsed.data != null && parsed.data?.scheme == "https" -> parsed.data
                                else -> null
                            }
                            if (targetUri != null) {
                                context.startActivity(
                                    Intent(Intent.ACTION_VIEW, targetUri).apply {
                                        addCategory(Intent.CATEGORY_BROWSABLE)
                                        addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                                    }
                                )
                            }
                        }
                        return true
                    }
                    if (scheme in ALLOWED_EXTERNAL_SCHEMES) {
                        runCatching {
                            context.startActivity(
                                Intent(Intent.ACTION_VIEW, uri).apply {
                                    addCategory(Intent.CATEGORY_BROWSABLE)
                                    addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                                }
                            )
                        }
                    }
                    return true
                }

                override fun onPageFinished(view: WebView?, url: String?) {
                    super.onPageFinished(view, url)
                    isLoading = false
                }

                override fun onReceivedError(
                    view: WebView?,
                    request: WebResourceRequest?,
                    error: WebResourceError?
                ) {
                    super.onReceivedError(view, request, error)
                    if (request?.isForMainFrame == true && request.url?.host == APP_HOST) {
                        isLoading = false
                        hasLoadError = true
                    }
                }
            }

            webChromeClient = object : WebChromeClient() {
                override fun onGeolocationPermissionsShowPrompt(
                    origin: String?,
                    callback: GeolocationPermissions.Callback?
                ) {
                    if (origin == null || callback == null) return
                    val originHost = runCatching { Uri.parse(origin).host }.getOrNull()
                    if (originHost != APP_HOST) {
                        callback.invoke(origin, false, false)
                        return
                    }
                    if (hasLocationPermission(context)) {
                        showLocationDeniedNotice = false
                        callback.invoke(origin, true, false)
                    } else {
                        val shouldLaunch = pendingGeoRequests.isEmpty()
                        pendingGeoRequests.add(PendingGeoRequest(origin, callback))
                        if (shouldLaunch) {
                            locationPermissionLauncher.launch(
                                arrayOf(
                                    Manifest.permission.ACCESS_FINE_LOCATION,
                                    Manifest.permission.ACCESS_COARSE_LOCATION
                                )
                            )
                        }
                    }
                }
            }

            addJavascriptInterface(nativeGps, "MoryonNativeGps")
            nativeGps.attachWebView(this)
            addJavascriptInterface(nativeWeather, "MoryonNativeWeather")
            nativeWeather.attachWebView(this)
            addJavascriptInterface(nativeAuth, "MoryonNativeAuth")
            nativeAuth.attachWebView(this)
            loadUrl(APP_START_URL)
        }
    }

    DisposableEffect(lifecycleOwner, webView, nativeGps, nativeAuth) {
        webViewRef = webView
        nativeGpsRef = nativeGps
        mainActivity?.setActiveWebView(webView)
        mainActivity?.setActiveAuthBridge(nativeAuth)
        val observer = LifecycleEventObserver { _, event ->
            when (event) {
                Lifecycle.Event.ON_RESUME -> {
                    webView.onResume()
                    nativeGps.onResume()
                }
                Lifecycle.Event.ON_PAUSE -> {
                    nativeGps.onPause()
                    webView.onPause()
                }
                else -> Unit
            }
        }
        lifecycleOwner.lifecycle.addObserver(observer)
        if (lifecycleOwner.lifecycle.currentState.isAtLeast(Lifecycle.State.RESUMED)) {
            nativeGps.onResume()
        }
        onDispose {
            lifecycleOwner.lifecycle.removeObserver(observer)
            mainActivity?.setActiveWebView(null)
            mainActivity?.setActiveAuthBridge(null)
            nativeGps.destroy()
            nativeGpsRef = null
            nativeWeather.destroy()
            nativeAuth.destroy()
            val stale = pendingGeoRequests.toList()
            pendingGeoRequests.clear()
            stale.forEach { pending ->
                runCatching { pending.callback.invoke(pending.origin, false, false) }
            }
            webView.removeJavascriptInterface("MoryonNativeGps")
            webView.removeJavascriptInterface("MoryonNativeWeather")
            webView.removeJavascriptInterface("MoryonNativeAuth")
            webView.stopLoading()
            webView.webChromeClient = null
            webView.destroy()
            webViewRef = null
        }
    }

    BackHandler(enabled = true) {
        val currentWebView = webViewRef
        if (currentWebView == null) {
            activity?.finish()
            return@BackHandler
        }
        if (currentWebView.canGoBack()) {
            currentWebView.goBack()
            return@BackHandler
        }
        currentWebView.evaluateJavascript(JS_HANDLE_BACK_SCRIPT) { result ->
            if (result != "true") {
                activity?.finish()
            }
        }
    }

    Box(
        modifier = Modifier
            .fillMaxSize()
            .background(MaterialTheme.colorScheme.background)
            .windowInsetsPadding(WindowInsets.safeDrawing)
    ) {
        AndroidView(
            factory = { webView },
            modifier = Modifier
                .fillMaxSize()
                .testTag("moryongo_webview")
                .semantics { contentDescription = webViewDescription }
        )

        if (showLocationDeniedNotice) {
            Card(
                modifier = Modifier
                    .align(Alignment.TopCenter)
                    .padding(16.dp)
                    .widthIn(max = 560.dp)
                    .fillMaxWidth()
                    .testTag("location_denied_banner"),
                shape = RoundedCornerShape(16.dp),
                colors = CardDefaults.cardColors(
                    containerColor = MaterialTheme.colorScheme.surface
                ),
                elevation = CardDefaults.cardElevation(defaultElevation = 6.dp)
            ) {
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(horizontal = 16.dp, vertical = 12.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(8.dp)
                ) {
                    Text(
                        text = stringResource(R.string.location_denied_notice),
                        style = MaterialTheme.typography.bodySmall,
                        color = MaterialTheme.colorScheme.onSurface,
                        modifier = Modifier.weight(1f)
                    )
                    TextButton(
                        onClick = { showLocationDeniedNotice = false },
                        modifier = Modifier
                            .heightIn(min = 48.dp)
                            .testTag("dismiss_location_notice_button")
                    ) {
                        Text(text = stringResource(R.string.dismiss_notice_button))
                    }
                }
            }
        }

        if (isLoading && !hasLoadError) {
            Box(
                modifier = Modifier
                    .fillMaxSize()
                    .background(MaterialTheme.colorScheme.background)
                    .testTag("loading_overlay"),
                contentAlignment = Alignment.Center
            ) {
                Column(
                    horizontalAlignment = Alignment.CenterHorizontally,
                    verticalArrangement = Arrangement.Center,
                    modifier = Modifier.padding(24.dp)
                ) {
                    CircularProgressIndicator(
                        color = MaterialTheme.colorScheme.primary,
                        modifier = Modifier.semantics {
                            contentDescription = loadingDescription
                        }
                    )
                    Spacer(modifier = Modifier.height(16.dp))
                    Text(
                        text = stringResource(R.string.loading_map_label),
                        style = MaterialTheme.typography.titleMedium,
                        fontWeight = FontWeight.SemiBold,
                        color = MaterialTheme.colorScheme.onBackground
                    )
                }
            }
        }

        if (hasLoadError) {
            Box(
                modifier = Modifier
                    .fillMaxSize()
                    .background(MaterialTheme.colorScheme.background)
                    .padding(24.dp),
                contentAlignment = Alignment.Center
            ) {
                Card(
                    modifier = Modifier
                        .widthIn(max = 420.dp)
                        .fillMaxWidth()
                        .testTag("error_card"),
                    shape = RoundedCornerShape(24.dp),
                    colors = CardDefaults.cardColors(
                        containerColor = MaterialTheme.colorScheme.surface
                    ),
                    elevation = CardDefaults.cardElevation(defaultElevation = 4.dp)
                ) {
                    Column(
                        modifier = Modifier
                            .fillMaxWidth()
                            .padding(24.dp),
                        horizontalAlignment = Alignment.CenterHorizontally
                    ) {
                        Text(
                            text = stringResource(R.string.error_load_title),
                            style = MaterialTheme.typography.titleLarge,
                            fontWeight = FontWeight.Bold,
                            color = MaterialTheme.colorScheme.onSurface,
                            textAlign = TextAlign.Center
                        )
                        Spacer(modifier = Modifier.height(8.dp))
                        Text(
                            text = stringResource(R.string.error_load_message),
                            style = MaterialTheme.typography.bodyMedium,
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                            textAlign = TextAlign.Center
                        )
                        Spacer(modifier = Modifier.height(20.dp))
                        Button(
                            onClick = {
                                hasLoadError = false
                                isLoading = true
                                webView.loadUrl(APP_START_URL)
                            },
                            modifier = Modifier
                                .heightIn(min = 48.dp)
                                .testTag("retry_button")
                        ) {
                            Text(text = stringResource(R.string.error_retry_button))
                        }
                    }
                }
            }
        }
    }
}

private tailrec fun Context.findActivity(): Activity? = when (this) {
    is Activity -> this
    is ContextWrapper -> baseContext.findActivity()
    else -> null
}

private fun hasFineLocationPermission(context: Context): Boolean {
    return ContextCompat.checkSelfPermission(
        context,
        Manifest.permission.ACCESS_FINE_LOCATION
    ) == PackageManager.PERMISSION_GRANTED
}

private fun hasCoarseLocationPermission(context: Context): Boolean {
    return ContextCompat.checkSelfPermission(
        context,
        Manifest.permission.ACCESS_COARSE_LOCATION
    ) == PackageManager.PERMISSION_GRANTED
}

private fun hasLocationPermission(context: Context): Boolean {
    return hasFineLocationPermission(context) || hasCoarseLocationPermission(context)
}

/**
 * Play-Policy-compliant foreground-only Android GPS bridge (`window.MoryonNativeGps`).
 * Uses standard platform `LocationManager` (no background location permission and no extra SDKs).
 * Automatically pauses hardware updates in `ON_PAUSE` and resumes only when requested in `ON_RESUME`.
 */
private class NativeGpsController(
    private val context: Context,
    private val onRequestPermission: () -> Unit
) {
    private val mainHandler = Handler(Looper.getMainLooper())
    private val locationManager =
        context.getSystemService(Context.LOCATION_SERVICE) as? LocationManager

    @Volatile
    private var webView: WebView? = null

    @Volatile
    private var isResumed = false

    @Volatile
    private var isDestroyed = false

    @Volatile
    private var watchRequested = false

    @Volatile
    private var minTimeMs = 2000L

    @Volatile
    private var minDistanceM = 0f

    private val watchGeneration = AtomicLong(0L)
    private var currentLocSignal: CancellationSignal? = null
    private var lastGoodFixTimeMs = 0L
    private var lastGoodAccuracyM = Float.MAX_VALUE
    private var lastGoodProvider: String? = null

    private var isListening = false

    private val locationListener = object : LocationListener {
        override fun onLocationChanged(location: Location) {
            emitLocation(location, watchGeneration.get())
        }

        override fun onProviderEnabled(provider: String) {
            emitStatusChanged()
            if (!isDestroyed && watchRequested && isResumed && hasLocationPermission(context)) {
                registerListenersLocked()
            }
        }

        override fun onProviderDisabled(provider: String) {
            emitStatusChanged()
        }

        @Deprecated("Deprecated in Java")
        override fun onStatusChanged(provider: String?, status: Int, extras: Bundle?) {
            // Kept for legacy Android callback compatibility (minSdk 26)
        }
    }

    fun attachWebView(view: WebView) {
        webView = view
    }

    fun onResume() {
        mainHandler.post {
            if (isDestroyed) return@post
            isResumed = true
            emitStatusChanged()
            if (watchRequested && hasLocationPermission(context)) {
                registerListenersLocked()
            }
        }
    }

    fun onPause() {
        mainHandler.post {
            isResumed = false
            unregisterListenersLocked()
        }
    }

    fun onPermissionResult(granted: Boolean) {
        mainHandler.post {
            if (isDestroyed) return@post
            emitStatusChanged()
            if (granted && watchRequested && isResumed) {
                registerListenersLocked()
            } else if (!granted) {
                unregisterListenersLocked()
            }
        }
    }

    fun destroy() {
        isDestroyed = true
        watchRequested = false
        isResumed = false
        watchGeneration.incrementAndGet()
        mainHandler.removeCallbacksAndMessages(null)
        resetQualityArbitrationLocked()
        unregisterListenersLocked()
        webView = null
    }

    private fun resetQualityArbitrationLocked() {
        lastGoodFixTimeMs = 0L
        lastGoodAccuracyM = Float.MAX_VALUE
        lastGoodProvider = null
    }

    @JavascriptInterface
    fun getStatus(): String {
        val fine = hasFineLocationPermission(context)
        val coarse = hasCoarseLocationPermission(context)
        val lm = locationManager
        val gpsEnabled = runCatching {
            lm?.isProviderEnabled(LocationManager.GPS_PROVIDER) == true
        }.getOrDefault(false)
        val netEnabled = runCatching {
            lm?.isProviderEnabled(LocationManager.NETWORK_PROVIDER) == true
        }.getOrDefault(false)
        val locationEnabled = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
            runCatching { lm?.isLocationEnabled == true }.getOrDefault(gpsEnabled || netEnabled)
        } else {
            gpsEnabled || netEnabled
        }
        return JSONObject().apply {
            put("isNativeAndroid", true)
            put("fineGranted", fine)
            put("coarseGranted", coarse)
            put("gpsProviderEnabled", gpsEnabled)
            put("networkProviderEnabled", netEnabled)
            put("locationEnabled", locationEnabled)
        }.toString()
    }

    @JavascriptInterface
    fun startForegroundWatch(requestedMinTimeMs: Long, requestedMinDistanceM: Float) {
        val clampedTime = requestedMinTimeMs.coerceIn(500L, 30_000L)
        val clampedDist = if (requestedMinDistanceM.isFinite()) {
            requestedMinDistanceM.coerceIn(0f, 50f)
        } else {
            0f
        }
        val gen = watchGeneration.incrementAndGet()
        mainHandler.post {
            if (isDestroyed || watchGeneration.get() != gen || !isTrustedOrigin()) return@post
            val wasWatching = watchRequested
            minTimeMs = clampedTime
            minDistanceM = clampedDist
            watchRequested = true
            if (!wasWatching) {
                resetQualityArbitrationLocked()
            }
            if (!hasLocationPermission(context)) {
                runCatching { onRequestPermission() }
                return@post
            }
            if (isResumed) {
                registerListenersLocked()
            }
        }
    }

    @JavascriptInterface
    fun stopForegroundWatch() {
        watchRequested = false
        watchGeneration.incrementAndGet()
        mainHandler.post {
            resetQualityArbitrationLocked()
            unregisterListenersLocked()
        }
    }

    @JavascriptInterface
    fun openLocationSettings() {
        mainHandler.post {
            if (isDestroyed || !isTrustedOrigin()) return@post
            runCatching {
                val intent = Intent(Settings.ACTION_LOCATION_SOURCE_SETTINGS).apply {
                    addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                }
                context.startActivity(intent)
            }
        }
    }

    private fun isTrustedOrigin(): Boolean {
        val currentUrl = webView?.url ?: return true
        return currentUrl.startsWith(APP_START_URL)
    }

    @SuppressLint("MissingPermission")
    private fun registerListenersLocked() {
        val lm = locationManager ?: return
        if (!watchRequested || !hasLocationPermission(context) || isDestroyed) return
        unregisterListenersLocked()

        val activeGen = watchGeneration.get()
        val allProviders = runCatching { lm.allProviders }.getOrDefault(emptyList())
        val candidates = buildList {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S &&
                allProviders.contains(LocationManager.FUSED_PROVIDER)
            ) {
                add(LocationManager.FUSED_PROVIDER)
            }
            if (allProviders.contains(LocationManager.GPS_PROVIDER)) {
                add(LocationManager.GPS_PROVIDER)
            }
            if (allProviders.contains(LocationManager.NETWORK_PROVIDER)) {
                add(LocationManager.NETWORK_PROVIDER)
            }
        }

        var attachedAny = false
        var preferredSingleShotProvider: String? = null
        val nowMs = System.currentTimeMillis()
        var bestWarmLoc: Location? = null

        for (provider in candidates) {
            val enabled = runCatching { lm.isProviderEnabled(provider) }.getOrDefault(false)
            if (!enabled) continue
            val isHighQualityProvider =
                provider == LocationManager.GPS_PROVIDER ||
                    (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S && provider == LocationManager.FUSED_PROVIDER)
            val providerMinTime =
                if (provider == LocationManager.NETWORK_PROVIDER) maxOf(minTimeMs, 4000L) else minTimeMs
            // Allow 0m distance on GNSS/Fused so stationary cold starts refine accuracy (e.g. 80m -> 6m)
            val providerMinDist = if (isHighQualityProvider) 0f else minDistanceM
            val ok = runCatching {
                lm.requestLocationUpdates(
                    provider,
                    providerMinTime,
                    providerMinDist,
                    locationListener,
                    Looper.getMainLooper()
                )
                true
            }.getOrDefault(false)
            if (ok) {
                attachedAny = true
                if (preferredSingleShotProvider == null && isHighQualityProvider) {
                    preferredSingleShotProvider = provider
                }
                // Reuse a recent non-mock warm fix (<= 30s, <= 65m) for an instant initial lock while GNSS refines
                val last = runCatching { lm.getLastKnownLocation(provider) }.getOrNull()
                val lastIsMock = if (last != null) {
                    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                        last.isMock
                    } else {
                        @Suppress("DEPRECATION")
                        last.isFromMockProvider
                    }
                } else {
                    false
                }
                if (last != null &&
                    !lastIsMock &&
                    last.time > 0 &&
                    (nowMs - last.time) in 0..30_000L &&
                    last.hasAccuracy() &&
                    last.accuracy.isFinite() &&
                    last.accuracy in 0.1f..65f
                ) {
                    val prev = bestWarmLoc
                    if (prev == null ||
                        last.accuracy < prev.accuracy - 2f ||
                        (kotlin.math.abs(last.accuracy - prev.accuracy) <= 2f && last.time > prev.time)
                    ) {
                        bestWarmLoc = last
                    }
                }
            }
        }
        isListening = attachedAny
        bestWarmLoc?.let { emitLocation(it, activeGen) }

        // Trigger a one-shot API 30+ getCurrentLocation kick to speed up initial GNSS/Fused lock
        if (attachedAny && preferredSingleShotProvider != null && Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            val signal = CancellationSignal()
            currentLocSignal = signal
            runCatching {
                lm.getCurrentLocation(preferredSingleShotProvider, signal, context.mainExecutor) { loc ->
                    if (loc != null) {
                        emitLocation(loc, activeGen)
                    }
                }
            }
        }
        emitStatusChanged()
    }

    private fun unregisterListenersLocked() {
        currentLocSignal?.let { signal ->
            runCatching { signal.cancel() }
        }
        currentLocSignal = null
        if (!isListening) return
        runCatching { locationManager?.removeUpdates(locationListener) }
        isListening = false
    }

    private fun emitLocation(loc: Location, expectedGen: Long) {
        if (isDestroyed || !watchRequested || !isListening || expectedGen != watchGeneration.get()) return
        val lat = loc.latitude
        val lng = loc.longitude
        if (!lat.isFinite() || !lng.isFinite() || lat !in -90.0..90.0 || lng !in -180.0..180.0) {
            return
        }

        val nowMs = System.currentTimeMillis()
        val isMock = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            loc.isMock
        } else {
            @Suppress("DEPRECATION")
            loc.isFromMockProvider
        }
        if (isMock) return
        if (loc.time > 0L && (nowMs - loc.time) > 45_000L) return

        val provider = loc.provider ?: "android"
        val acc = if (loc.hasAccuracy() && loc.accuracy.isFinite() && loc.accuracy > 0f) {
            loc.accuracy
        } else {
            Float.MAX_VALUE
        }
        val isHighQualityProvider =
            provider == LocationManager.GPS_PROVIDER ||
                (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S && provider == LocationManager.FUSED_PROVIDER)
        val recentGoodHighQuality =
            lastGoodFixTimeMs > 0L &&
                (nowMs - lastGoodFixTimeMs) in 0..15_000L &&
                lastGoodAccuracyM <= 35f &&
                (lastGoodProvider == LocationManager.GPS_PROVIDER ||
                    (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S && lastGoodProvider == LocationManager.FUSED_PROVIDER))

        // Prevent coarse cell-tower/network fixes from poisoning an active GNSS/Fused lock
        if (provider == LocationManager.NETWORK_PROVIDER && recentGoodHighQuality) {
            if (acc > 65f || acc > lastGoodAccuracyM * 2.5f) {
                return
            }
        }
        if (acc <= 35f && (isHighQualityProvider || !recentGoodHighQuality)) {
            lastGoodFixTimeMs = nowMs
            lastGoodAccuracyM = acc
            lastGoodProvider = provider
        } else if (isHighQualityProvider && acc < lastGoodAccuracyM && (nowMs - lastGoodFixTimeMs) in 0..15_000L) {
            lastGoodFixTimeMs = nowMs
            lastGoodAccuracyM = acc
            lastGoodProvider = provider
        }
        val payload = JSONObject().apply {
            put("latitude", lat)
            put("longitude", lng)
            put(
                "accuracy",
                if (loc.hasAccuracy() && loc.accuracy.isFinite() && loc.accuracy > 0f) {
                    loc.accuracy.toDouble()
                } else {
                    JSONObject.NULL
                }
            )
            put(
                "altitude",
                if (loc.hasAltitude() && loc.altitude.isFinite()) loc.altitude else JSONObject.NULL
            )
            put(
                "altitudeAccuracy",
                if (loc.hasVerticalAccuracy() &&
                    loc.verticalAccuracyMeters.isFinite() &&
                    loc.verticalAccuracyMeters > 0f
                ) {
                    loc.verticalAccuracyMeters.toDouble()
                } else {
                    JSONObject.NULL
                }
            )
            put(
                "speed",
                if (loc.hasSpeed() && loc.speed.isFinite() && loc.speed >= 0f) {
                    loc.speed.toDouble()
                } else {
                    JSONObject.NULL
                }
            )
            put(
                "heading",
                if (loc.hasBearing() && loc.bearing.isFinite()) {
                    loc.bearing.toDouble()
                } else {
                    JSONObject.NULL
                }
            )
            put("deviceTimestamp", if (loc.time > 0L) loc.time else System.currentTimeMillis())
            put("provider", loc.provider ?: "android")
            put("isMock", isMock)
        }.toString()

        val js = "window.dispatchEvent(new CustomEvent('moryongo:native-gps',{detail:$payload}));"
        mainHandler.post {
            val view = webView ?: return@post
            if (!isDestroyed && watchRequested && isListening && expectedGen == watchGeneration.get() && isTrustedOrigin()) {
                runCatching { view.evaluateJavascript(js, null) }
            }
        }
    }

    private fun emitStatusChanged() {
        if (isDestroyed) return
        val js = "window.dispatchEvent(new CustomEvent('moryongo:native-gps-status'));"
        mainHandler.post {
            val view = webView ?: return@post
            if (!isDestroyed && isTrustedOrigin()) {
                runCatching { view.evaluateJavascript(js, null) }
            }
        }
    }
}

/**
 * Strictly allow-listed HTTPS bridge (`window.MoryonNativeWeather`) for fetching the official
 * DOST-PAGASA CAP v1.2 Atom/RSS feed without WebView cross-origin (CORS) blocks.
 * Hardcodes the exact HTTPS URL (no user-supplied URLs) and enforces timeout & byte size caps.
 */
private class NativeWeatherBridge {
    private val mainHandler = Handler(Looper.getMainLooper())
    private val executor = Executors.newSingleThreadExecutor { r ->
        Thread(r, "moryongo-pagasa-fetch").apply { isDaemon = true }
    }

    @Volatile
    private var webView: WebView? = null

    @Volatile
    private var isDestroyed = false

    fun attachWebView(view: WebView) {
        webView = view
    }

    fun destroy() {
        isDestroyed = true
        webView = null
        mainHandler.removeCallbacksAndMessages(null)
        runCatching { executor.shutdownNow() }
    }

    @JavascriptInterface
    fun fetchPagasaFeedAsync(requestId: String) {
        if (isDestroyed) return
        val safeId = requestId.take(64).filter { it.isLetterOrDigit() || it == '_' || it == '-' }
        if (safeId.isEmpty()) return
        mainHandler.post {
            if (isDestroyed || !isTrustedOrigin()) return@post
            runCatching {
                executor.execute {
                    val result = fetchOfficialPagasaXml()
                    if (isDestroyed) return@execute
                    val payload = JSONObject().apply {
                        put("requestId", safeId)
                        put("ok", result.first)
                        put("statusCode", result.second)
                        if (result.first) {
                            put("body", result.third)
                        } else {
                            put("error", result.third)
                        }
                    }.toString()
                        .replace("\u2028", "\\u2028")
                        .replace("\u2029", "\\u2029")
                    val js =
                        "window.dispatchEvent(new CustomEvent('moryongo:native-pagasa-feed',{detail:$payload}));"
                    mainHandler.post {
                        val view = webView ?: return@post
                        if (!isDestroyed && isTrustedOrigin()) {
                            runCatching { view.evaluateJavascript(js, null) }
                        }
                    }
                }
            }
        }
    }

    private fun isTrustedOrigin(): Boolean {
        val currentUrl = webView?.url ?: return false
        return currentUrl.startsWith(APP_START_URL)
    }

    private fun fetchOfficialPagasaXml(): Triple<Boolean, Int, String> {
        var conn: HttpURLConnection? = null
        return try {
            val url = URL(PAGASA_CAP_FEED_URL)
            conn = (url.openConnection() as HttpURLConnection).apply {
                requestMethod = "GET"
                connectTimeout = 8_000
                readTimeout = 8_000
                instanceFollowRedirects = true
                setRequestProperty("Accept", "application/atom+xml, application/xml, text/xml;q=0.9")
                setRequestProperty("User-Agent", "MoryonGo/${BuildConfig.VERSION_NAME} (Marinduque Commuter App)")
            }
            val code = conn.responseCode
            val finalUrl = conn.url
            val finalHost = finalUrl?.host?.lowercase(Locale.ROOT).orEmpty()
            val isOfficialPagasaHost =
                finalUrl?.protocol == "https" &&
                    (finalHost == "publicalert.pagasa.dost.gov.ph" ||
                        finalHost.endsWith(".pagasa.dost.gov.ph"))
            if (!isOfficialPagasaHost) {
                Triple(false, code, "Unexpected redirect host")
            } else if (code !in 200..299) {
                Triple(false, code, "DOST-PAGASA HTTP $code")
            } else {
                val maxBytes = 512 * 1024
                val buf = ByteArray(8192)
                val out = java.io.ByteArrayOutputStream()
                conn.inputStream.use { input ->
                    var total = 0
                    while (total < maxBytes) {
                        val n = input.read(buf, 0, minOf(buf.size, maxBytes - total))
                        if (n <= 0) break
                        out.write(buf, 0, n)
                        total += n
                    }
                }
                Triple(true, code, out.toString(Charsets.UTF_8.name()))
            }
        } catch (e: Exception) {
            Triple(false, 0, e.message?.take(120) ?: "Unable to reach DOST-PAGASA feed")
        } finally {
            conn?.disconnect()
        }
    }

    companion object {
        private const val PAGASA_CAP_FEED_URL = "https://publicalert.pagasa.dost.gov.ph/feeds/"
    }
}

/**
 * Native Google Sign-In bridge (`window.MoryonNativeAuth`) backed by AndroidX Credential Manager.
 * Obtains a Google ID Token for the Firebase Web OAuth Client ID on the Activity context and
 * dispatches the result to the trusted `https://appassets.moryongo.local/` WebView origin.
 */
internal class NativeAuthBridge(private val activity: MainActivity?) {
    private val mainHandler = Handler(Looper.getMainLooper())
    private val secureRandom = java.security.SecureRandom()

    @Volatile
    private var webView: WebView? = null

    @Volatile
    private var isDestroyed = false

    @Volatile
    private var pendingCallbackPayload: JSONObject? = null

    fun attachWebView(view: WebView) {
        webView = view
    }

    fun destroy() {
        isDestroyed = true
        webView = null
        mainHandler.removeCallbacksAndMessages(null)
    }

    @JavascriptInterface
    fun isAvailable(): Boolean = activity != null && !isDestroyed

    @JavascriptInterface
    fun getSigningSha1(): String? {
        val hostActivity = activity ?: return null
        return getAppSigningSha1(hostActivity)
    }

    @JavascriptInterface
    fun consumePendingAuthResult(): String? {
        if (isDestroyed) return null
        val payload = pendingCallbackPayload ?: return null
        pendingCallbackPayload = null
        return payload.toString()
    }

    @JavascriptInterface
    fun signInWithGoogleAsync(serverClientId: String) {
        if (isDestroyed) return
        val hostActivity = activity ?: run {
            emitAuthEvent(
                JSONObject().apply {
                    put("ok", false)
                    put("canceled", false)
                    put("code", "auth/native-unavailable")
                    put("message", "Android activity context is unavailable.")
                }
            )
            return
        }
        val cleanClientId = serverClientId.trim()
        if (!cleanClientId.endsWith(".apps.googleusercontent.com")) {
            emitAuthEvent(
                JSONObject().apply {
                    put("ok", false)
                    put("canceled", false)
                    put("code", "auth/invalid-client-id")
                    put("message", "Invalid Firebase Google OAuth client ID.")
                }
            )
            return
        }

        mainHandler.post {
            if (isDestroyed || !isTrustedOrigin()) return@post
            hostActivity.lifecycleScope.launch {
                val credentialManager = CredentialManager.create(hostActivity)
                val primaryStartMs = System.currentTimeMillis()
                try {
                    val signInOption = GetSignInWithGoogleOption.Builder(cleanClientId).build()
                    val primaryRequest = GetCredentialRequest.Builder()
                        .addCredentialOption(signInOption)
                        .build()
                    val response = try {
                        credentialManager.getCredential(
                            context = hostActivity,
                            request = primaryRequest
                        )
                    } catch (primaryErr: GetCredentialException) {
                        val primaryElapsedMs = System.currentTimeMillis() - primaryStartMs
                        if (isGenuineUserDismissal(primaryErr, primaryElapsedMs)) {
                            throw primaryErr
                        }
                        // Fallback to GetGoogleIdOption whenever primary prompt fails or rejects before user interaction
                        val fallbackStartMs = System.currentTimeMillis()
                        val fallbackOption = GetGoogleIdOption.Builder()
                            .setFilterByAuthorizedAccounts(false)
                            .setAutoSelectEnabled(false)
                            .setServerClientId(cleanClientId)
                            .build()
                        val fallbackRequest = GetCredentialRequest.Builder()
                            .addCredentialOption(fallbackOption)
                            .build()
                        try {
                            credentialManager.getCredential(
                                context = hostActivity,
                                request = fallbackRequest
                            )
                        } catch (fallbackCancel: GetCredentialCancellationException) {
                            val fallbackElapsedMs = System.currentTimeMillis() - fallbackStartMs
                            if (isGenuineUserDismissal(fallbackCancel, fallbackElapsedMs)) {
                                throw fallbackCancel
                            }
                            val sha1 = withContext(Dispatchers.IO) { getAppSigningSha1(hostActivity) }
                            emitAuthEvent(
                                JSONObject().apply {
                                    put("ok", false)
                                    put("canceled", false)
                                    put("code", "auth/native-credential-error")
                                    put("errorType", fallbackCancel.type)
                                    put("packageName", hostActivity.packageName)
                                    put("sha1", sha1 ?: JSONObject.NULL)
                                    put(
                                        "message",
                                        fallbackCancel.errorMessage?.toString()
                                            ?: "Google Play Services could not verify this APK/AAB (missing SHA-1 in Firebase Console for ${hostActivity.packageName})."
                                    )
                                }
                            )
                            return@launch
                        }
                    }

                    val cred = response.credential
                    val googleCred = when {
                        cred is GoogleIdTokenCredential -> cred
                        cred is CustomCredential &&
                            cred.type == GoogleIdTokenCredential.TYPE_GOOGLE_ID_TOKEN_CREDENTIAL ->
                            GoogleIdTokenCredential.createFrom(cred.data)
                        else -> null
                    }
                    if (googleCred != null) {
                        emitAuthEvent(
                            JSONObject().apply {
                                put("ok", true)
                                put("idToken", googleCred.idToken)
                                put("email", googleCred.id)
                                put("displayName", googleCred.displayName ?: JSONObject.NULL)
                            }
                        )
                    } else {
                        emitAuthEvent(
                            JSONObject().apply {
                                put("ok", false)
                                put("canceled", false)
                                put("code", "auth/native-unexpected-credential")
                                put("message", "Unexpected Google credential response type.")
                            }
                        )
                    }
                } catch (e: GetCredentialCancellationException) {
                    val elapsedMs = System.currentTimeMillis() - primaryStartMs
                    val sha1 = withContext(Dispatchers.IO) { getAppSigningSha1(hostActivity) }
                    val userDismissed = isGenuineUserDismissal(e, elapsedMs)
                    emitAuthEvent(
                        JSONObject().apply {
                            put("ok", false)
                            put("canceled", userDismissed)
                            put(
                                "code",
                                if (userDismissed) "auth/popup-closed-by-user" else "auth/native-credential-error"
                            )
                            put("errorType", e.type)
                            put("packageName", hostActivity.packageName)
                            put("sha1", sha1 ?: JSONObject.NULL)
                            put(
                                "message",
                                if (userDismissed) {
                                    "Google Sign-In was closed before selecting an account."
                                } else {
                                    e.errorMessage?.toString()
                                        ?: "Google Play Services could not verify this APK/AAB (${hostActivity.packageName})."
                                }
                            )
                        }
                    )
                } catch (e: GoogleIdTokenParsingException) {
                    emitAuthEvent(
                        JSONObject().apply {
                            put("ok", false)
                            put("canceled", false)
                            put("code", "auth/native-token-parse-error")
                            put("message", e.message ?: "Unable to parse Google ID token.")
                        }
                    )
                } catch (e: GetCredentialException) {
                    val sha1 = withContext(Dispatchers.IO) { getAppSigningSha1(hostActivity) }
                    emitAuthEvent(
                        JSONObject().apply {
                            put("ok", false)
                            put("canceled", false)
                            put("code", "auth/native-credential-error")
                            put("errorType", e.type)
                            put("packageName", hostActivity.packageName)
                            put("sha1", sha1 ?: JSONObject.NULL)
                            put(
                                "message",
                                e.errorMessage?.toString()
                                    ?: e.message
                                    ?: "Unable to complete Google Sign-In on this Android build."
                            )
                        }
                    )
                } catch (e: Exception) {
                    emitAuthEvent(
                        JSONObject().apply {
                            put("ok", false)
                            put("canceled", false)
                            put("code", "auth/native-credential-error")
                            put("message", e.message ?: "Google Sign-In failed.")
                        }
                    )
                }
            }
        }
    }

    private fun isGenuineUserDismissal(err: GetCredentialException, elapsedMs: Long): Boolean {
        if (err !is GetCredentialCancellationException) return false
        val msg = (err.errorMessage?.toString() ?: err.message ?: "").lowercase(Locale.ROOT)
        val configIndicators = listOf(
            "caller",
            "not authorized",
            "developer",
            "sha",
            "signature",
            "client",
            "reauth",
            "cannot find",
            "no credential",
            "failed",
            "network",
            "timeout",
            "28436",
            "28444",
            "12500",
            "10:",
            "16:",
            "8:"
        )
        if (configIndicators.any { msg.contains(it) }) {
            return false
        }
        return elapsedMs >= 3_800L
    }

    @JavascriptInterface
    fun openBrowserAuthIntent(authUrl: String): Boolean {
        val hostActivity = activity ?: return false
        if (isDestroyed) return false
        val uri = runCatching { Uri.parse(authUrl.trim()) }.getOrNull() ?: return false
        val host = uri.host?.lowercase(Locale.ROOT).orEmpty()
        if (uri.scheme != "https" || host !in ALLOWED_BROWSER_AUTH_HOSTS) {
            return false
        }
        val stateBytes = ByteArray(16)
        secureRandom.nextBytes(stateBytes)
        val stateToken = stateBytes.joinToString("") { "%02x".format(it) }
        savePendingAuthState(hostActivity, stateToken)

        val finalUri = uri.buildUpon()
            .appendQueryParameter("apk_callback", "1")
            .appendQueryParameter("apk_state", stateToken)
            .build()

        mainHandler.post {
            if (isDestroyed || !isTrustedOrigin()) return@post
            runCatching {
                val browserIntent = Intent(Intent.ACTION_VIEW, finalUri).apply {
                    addCategory(Intent.CATEGORY_BROWSABLE)
                    addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                }
                hostActivity.startActivity(browserIntent)
            }
        }
        return true
    }

    fun handleAuthCallbackUri(uri: Uri) {
        val hostActivity = activity ?: return
        if (isDestroyed) return
        if (uri.scheme != "moryongo" || uri.host != "auth-callback") return

        val params = parseUriFragmentOrQuery(uri)
        val returnedState = params["state"].orEmpty()
        val expectedState = consumePendingAuthState(hostActivity)
        if (returnedState.isEmpty() || expectedState == null || returnedState != expectedState) {
            val invalidPayload = JSONObject().apply {
                put("ok", false)
                put("canceled", false)
                put("fromBrowserCallback", true)
                put("code", "auth/native-credential-error")
                put("message", "Browser sign-in state expired or did not match. Please try again.")
            }
            pendingCallbackPayload = invalidPayload
            emitAuthEvent(invalidPayload)
            return
        }

        val idToken = params["idToken"].orEmpty().trim()
        val accessToken = params["accessToken"].orEmpty().trim()
        val errCode = params["error"].orEmpty().trim()
        if (errCode.isNotEmpty() || (idToken.length <= 20 && accessToken.length <= 20)) {
            val failPayload = JSONObject().apply {
                put("ok", false)
                put("canceled", false)
                put("fromBrowserCallback", true)
                put("code", errCode.ifEmpty { "auth/native-credential-error" })
                put("message", "Could not read Google sign-in token from browser callback.")
            }
            pendingCallbackPayload = failPayload
            emitAuthEvent(failPayload)
            return
        }

        val okPayload = JSONObject().apply {
            put("ok", true)
            put("fromBrowserCallback", true)
            if (idToken.length > 20) put("idToken", idToken)
            if (accessToken.length > 20) put("accessToken", accessToken)
        }
        pendingCallbackPayload = okPayload
        emitAuthEvent(okPayload)
    }

    private fun parseUriFragmentOrQuery(uri: Uri): Map<String, String> {
        val raw = uri.encodedFragment?.takeIf { it.isNotBlank() }
            ?: uri.encodedQuery?.takeIf { it.isNotBlank() }
            ?: return emptyMap()
        val result = mutableMapOf<String, String>()
        for (pair in raw.split('&')) {
            val idx = pair.indexOf('=')
            if (idx <= 0) continue
            val key = runCatching { URLDecoder.decode(pair.substring(0, idx), Charsets.UTF_8.name()) }.getOrNull() ?: continue
            val value = runCatching { URLDecoder.decode(pair.substring(idx + 1), Charsets.UTF_8.name()) }.getOrNull() ?: ""
            result[key] = value
        }
        return result
    }

    private fun savePendingAuthState(context: Context, state: String) {
        runCatching {
            val prefs = context.getSharedPreferences(AUTH_PREFS_NAME, Context.MODE_PRIVATE)
            prefs.edit()
                .putString(KEY_PENDING_AUTH_STATE, state)
                .putLong(KEY_PENDING_AUTH_TIME_MS, System.currentTimeMillis())
                .apply()
        }
    }

    private fun consumePendingAuthState(context: Context): String? {
        return runCatching {
            val prefs = context.getSharedPreferences(AUTH_PREFS_NAME, Context.MODE_PRIVATE)
            val state = prefs.getString(KEY_PENDING_AUTH_STATE, null)
            val savedMs = prefs.getLong(KEY_PENDING_AUTH_TIME_MS, 0L)
            prefs.edit().remove(KEY_PENDING_AUTH_STATE).remove(KEY_PENDING_AUTH_TIME_MS).apply()
            if (state.isNullOrBlank() || (System.currentTimeMillis() - savedMs) > 5 * 60_000L) {
                null
            } else {
                state
            }
        }.getOrNull()
    }

    @JavascriptInterface
    fun clearCredentialStateAsync() {
        val hostActivity = activity ?: return
        if (isDestroyed) return
        mainHandler.post {
            if (isDestroyed || !isTrustedOrigin()) return@post
            hostActivity.lifecycleScope.launch {
                runCatching {
                    CredentialManager.create(hostActivity)
                        .clearCredentialState(ClearCredentialStateRequest())
                }
            }
        }
    }

    private fun getAppSigningSha1(context: Context): String? {
        return runCatching {
            val signatures = PackageInfoCompat.getSignatures(context.packageManager, context.packageName)
            val certBytes = signatures.firstOrNull()?.toByteArray() ?: return@runCatching null
            val digest = MessageDigest.getInstance("SHA-1").digest(certBytes)
            digest.joinToString(":") { b -> "%02X".format(b) }
        }.getOrNull()
    }

    private fun isTrustedOrigin(): Boolean {
        val currentUrl = webView?.url ?: return false
        return currentUrl.startsWith(APP_START_URL)
    }

    private fun emitAuthEvent(payloadJson: JSONObject) {
        if (isDestroyed) return
        val serialized = payloadJson.toString()
            .replace("\u2028", "\\u2028")
            .replace("\u2029", "\\u2029")
        val js = "window.dispatchEvent(new CustomEvent('moryongo:native-auth',{detail:$serialized}));"
        mainHandler.post {
            val view = webView ?: return@post
            if (!isDestroyed && isTrustedOrigin()) {
                runCatching { view.evaluateJavascript(js, null) }
            }
        }
    }

    companion object {
        private const val AUTH_PREFS_NAME = "moryongo_auth_prefs"
        private const val KEY_PENDING_AUTH_STATE = "pending_apk_auth_state"
        private const val KEY_PENDING_AUTH_TIME_MS = "pending_apk_auth_time_ms"
    }
}

private fun serveLocalAsset(context: Context, uri: Uri): WebResourceResponse {
    val rawPath = uri.path.orEmpty()
    val decodedPath = runCatching {
        URLDecoder.decode(rawPath, Charsets.UTF_8.name())
    }.getOrDefault(rawPath)

    val normalizedSegments = decodedPath
        .replace('\\', '/')
        .split('/')
        .filter { it.isNotEmpty() && it != "." }

    if (normalizedSegments.any { it == ".." }) {
        return emptyErrorResponse(403, "Forbidden")
    }

    val relativePath = if (normalizedSegments.isEmpty()) {
        "index.html"
    } else {
        normalizedSegments.joinToString("/")
    }

    val assetPath = "$ASSETS_ROOT/$relativePath"
    val assetManager = context.assets

    return try {
        val stream = assetManager.open(assetPath)
        okAssetResponse(relativePath, stream)
    } catch (_: IOException) {
        val lastSegment = normalizedSegments.lastOrNull().orEmpty()
        val hasExtension = lastSegment.contains('.') && !lastSegment.startsWith('.')
        if (!hasExtension) {
            try {
                val fallbackStream = assetManager.open("$ASSETS_ROOT/index.html")
                okAssetResponse("index.html", fallbackStream)
            } catch (_: IOException) {
                emptyErrorResponse(404, "Not Found")
            }
        } else {
            emptyErrorResponse(404, "Not Found")
        }
    }
}

private fun okAssetResponse(path: String, stream: java.io.InputStream): WebResourceResponse {
    val (mimeType, encoding) = mimeTypeForPath(path)
    val cacheHeader = if (path == "index.html") "no-cache" else "public, max-age=86400"
    val headers = mapOf(
        "Cache-Control" to cacheHeader,
        "X-Content-Type-Options" to "nosniff"
    )
    return WebResourceResponse(mimeType, encoding, 200, "OK", headers, stream)
}

private fun emptyErrorResponse(statusCode: Int, reason: String): WebResourceResponse {
    return WebResourceResponse(
        "text/plain",
        "utf-8",
        statusCode,
        reason,
        mapOf("Cache-Control" to "no-store"),
        ByteArrayInputStream(ByteArray(0))
    )
}

private fun mimeTypeForPath(path: String): Pair<String, String?> {
    val ext = path.substringAfterLast('.', "").lowercase(Locale.ROOT)
    return when (ext) {
        "html", "htm" -> "text/html" to "utf-8"
        "js", "mjs" -> "application/javascript" to "utf-8"
        "css" -> "text/css" to "utf-8"
        "json", "geojson" -> "application/json" to "utf-8"
        "svg" -> "image/svg+xml" to "utf-8"
        "png" -> "image/png" to null
        "jpg", "jpeg" -> "image/jpeg" to null
        "webp" -> "image/webp" to null
        "ico" -> "image/x-icon" to null
        "ttf" -> "font/ttf" to null
        "otf" -> "font/otf" to null
        "woff" -> "font/woff" to null
        "woff2" -> "font/woff2" to null
        "wasm" -> "application/wasm" to null
        "txt" -> "text/plain" to "utf-8"
        else -> "application/octet-stream" to null
    }
}

private val JS_HANDLE_BACK_SCRIPT = """
    (function() {
      var closeBtn = document.querySelector('[role="dialog"] button[aria-label*="Close" i], [aria-modal="true"] button[aria-label*="Close" i]');
      if (closeBtn) { closeBtn.click(); return true; }
      var mapCloseBtn = document.querySelector('[data-map-dismissible="true"] button[aria-label*="Close" i]');
      if (mapCloseBtn) { mapCloseBtn.click(); return true; }
      var backBtn = document.querySelector('header button[aria-label*="Back" i], button[aria-label="Go back" i]');
      if (backBtn) { backBtn.click(); return true; }
      var esc = new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', bubbles: true, cancelable: true });
      var before = document.querySelectorAll('[role="dialog"], [aria-modal="true"], [data-map-dismissible="true"]').length;
      document.dispatchEvent(esc);
      var after = document.querySelectorAll('[role="dialog"], [aria-modal="true"], [data-map-dismissible="true"]').length;
      return before > 0 && after < before;
    })();
""".trimIndent()
