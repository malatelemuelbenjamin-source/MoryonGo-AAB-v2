package com.example

import android.Manifest
import android.annotation.SuppressLint
import android.app.Activity
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.graphics.Color as AndroidColor
import android.net.Uri
import android.os.Bundle
import android.view.View
import android.view.ViewGroup
import android.webkit.GeolocationPermissions
import android.webkit.WebChromeClient
import android.webkit.WebResourceError
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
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
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleEventObserver
import androidx.lifecycle.compose.LocalLifecycleOwner
import java.io.ByteArrayInputStream
import java.io.IOException
import java.net.URLDecoder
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

private data class PendingGeoRequest(
    val origin: String,
    val callback: GeolocationPermissions.Callback
)

class MainActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        enableEdgeToEdge()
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
    val activity = context as? Activity
    val lifecycleOwner = LocalLifecycleOwner.current

    var isLoading by remember { mutableStateOf(true) }
    var hasLoadError by remember { mutableStateOf(false) }
    var showLocationDeniedNotice by remember { mutableStateOf(false) }
    val pendingGeoRequests = remember { mutableStateListOf<PendingGeoRequest>() }
    var webViewRef by remember { mutableStateOf<WebView?>(null) }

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
    }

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
                    if (scheme in ALLOWED_EXTERNAL_SCHEMES) {
                        runCatching {
                            context.startActivity(
                                Intent(Intent.ACTION_VIEW, uri).apply {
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

            loadUrl(APP_START_URL)
        }
    }

    DisposableEffect(lifecycleOwner, webView) {
        webViewRef = webView
        val observer = LifecycleEventObserver { _, event ->
            when (event) {
                Lifecycle.Event.ON_RESUME -> webView.onResume()
                Lifecycle.Event.ON_PAUSE -> webView.onPause()
                else -> Unit
            }
        }
        lifecycleOwner.lifecycle.addObserver(observer)
        onDispose {
            lifecycleOwner.lifecycle.removeObserver(observer)
            val stale = pendingGeoRequests.toList()
            pendingGeoRequests.clear()
            stale.forEach { pending ->
                runCatching { pending.callback.invoke(pending.origin, false, false) }
            }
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

private fun hasLocationPermission(context: Context): Boolean {
    val fine = ContextCompat.checkSelfPermission(
        context,
        Manifest.permission.ACCESS_FINE_LOCATION
    ) == PackageManager.PERMISSION_GRANTED
    val coarse = ContextCompat.checkSelfPermission(
        context,
        Manifest.permission.ACCESS_COARSE_LOCATION
    ) == PackageManager.PERMISSION_GRANTED
    return fine || coarse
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
      var backBtn = document.querySelector('header button[aria-label*="Back" i], button[aria-label="Go back" i]');
      if (backBtn) { backBtn.click(); return true; }
      var esc = new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', bubbles: true, cancelable: true });
      var before = document.querySelectorAll('[role="dialog"], [aria-modal="true"]').length;
      document.dispatchEvent(esc);
      var after = document.querySelectorAll('[role="dialog"], [aria-modal="true"]').length;
      return before > 0 && after < before;
    })();
""".trimIndent()
