package id.my.ourverse.ours

import android.Manifest
import android.annotation.SuppressLint
import android.app.DownloadManager
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.os.Environment
import android.os.Handler
import android.os.Looper
import android.provider.MediaStore
import android.provider.Settings
import android.view.Gravity
import android.view.View
import android.webkit.CookieManager
import android.webkit.GeolocationPermissions
import android.webkit.JavascriptInterface
import android.webkit.PermissionRequest
import android.webkit.URLUtil
import android.webkit.ValueCallback
import android.webkit.WebChromeClient
import android.webkit.WebResourceError
import android.webkit.WebResourceRequest
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.Button
import android.widget.FrameLayout
import android.widget.LinearLayout
import android.widget.ProgressBar
import android.widget.TextView
import android.widget.Toast
import androidx.activity.OnBackPressedCallback
import androidx.activity.result.contract.ActivityResultContracts
import androidx.appcompat.app.AlertDialog
import androidx.appcompat.app.AppCompatActivity
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import androidx.core.content.ContextCompat
import androidx.core.content.FileProvider
import androidx.core.view.ViewCompat
import androidx.core.view.WindowInsetsCompat
import org.json.JSONObject
import java.io.File
import java.io.FileOutputStream
import java.net.HttpURLConnection
import java.net.URL
import java.util.concurrent.Executors
import java.util.concurrent.atomic.AtomicInteger

class MainActivity : AppCompatActivity() {

    companion object {
        private const val PREFS_NAME = "ours_android_prefs"
        private const val KEY_LAST_WEB_VERSION = "last_web_version"
        private const val KEY_ASKED_NOTIF_ONCE = "asked_notif_once"
        private const val NOTIFICATION_CHANNEL_ID = "ours_notifications"
        private const val EXTRA_TARGET_URL = "extra_target_url"
        private val ALLOWED_IN_APP_HOSTS = setOf("ourverse.my.id", "www.ourverse.my.id")
    }

    private lateinit var rootContainer: FrameLayout
    private lateinit var webView: WebView
    private lateinit var splashOverlay: View
    private lateinit var offlineOverlay: View
    private lateinit var offlineMessage: TextView
    private lateinit var btnRetry: Button

    private val mainHandler = Handler(Looper.getMainLooper())
    private val ioExecutor = Executors.newSingleThreadExecutor()
    private val notifIdCounter = AtomicInteger(1000)

    private var splashHidden = false
    private var lastBackPressMs = 0L

    // File chooser & camera capture state
    private var filePathCallback: ValueCallback<Array<Uri>>? = null
    private var cameraPhotoUri: Uri? = null

    // Runtime permission callbacks
    private var pendingWebPermissionRequest: PermissionRequest? = null
    private var pendingGeoOrigin: String? = null
    private var pendingGeoCallback: GeolocationPermissions.Callback? = null

    // Self-updater state
    private var pendingInstallApk: File? = null
    private var updateDialogShowing = false

    private val fileChooserLauncher = registerForActivityResult(
        ActivityResultContracts.StartActivityForResult()
    ) { result ->
        val callback = filePathCallback ?: return@registerForActivityResult
        filePathCallback = null

        if (result.resultCode != RESULT_OK) {
            callback.onReceiveValue(null)
            return@registerForActivityResult
        }

        val data = result.data
        val uris = mutableListOf<Uri>()

        val clipData = data?.clipData
        if (clipData != null) {
            for (i in 0 until clipData.itemCount) {
                clipData.getItemAt(i).uri?.let { uris.add(it) }
            }
        } else if (data?.data != null) {
            uris.add(data.data!!)
        } else if (cameraPhotoUri != null) {
            uris.add(cameraPhotoUri!!)
        }

        cameraPhotoUri = null
        callback.onReceiveValue(if (uris.isEmpty()) null else uris.toTypedArray())
    }

    private val notifPermissionLauncher = registerForActivityResult(
        ActivityResultContracts.RequestPermission()
    ) { _ ->
        // Notify web app immediately so ProfilePage push status updates without reload
        mainHandler.post {
            webView.evaluateJavascript(
                "window.dispatchEvent(new CustomEvent('ours-android-notif-permission'));",
                null
            )
        }
    }

    private val mediaPermissionLauncher = registerForActivityResult(
        ActivityResultContracts.RequestMultiplePermissions()
    ) { grants ->
        val req = pendingWebPermissionRequest
        pendingWebPermissionRequest = null
        if (req != null) {
            val allGranted = grants.values.all { it }
            if (allGranted) {
                req.grant(req.resources)
            } else {
                req.deny()
            }
        }
    }

    private val geoPermissionLauncher = registerForActivityResult(
        ActivityResultContracts.RequestMultiplePermissions()
    ) { grants ->
        val origin = pendingGeoOrigin
        val callback = pendingGeoCallback
        pendingGeoOrigin = null
        pendingGeoCallback = null
        if (origin != null && callback != null) {
            val granted = grants.values.any { it }
            callback.invoke(origin, granted, false)
        }
    }

    private val installPermissionLauncher = registerForActivityResult(
        ActivityResultContracts.StartActivityForResult()
    ) {
        val apkFile = pendingInstallApk
        pendingInstallApk = null
        if (apkFile != null && apkFile.exists()) {
            if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O || packageManager.canRequestPackageInstalls()) {
                launchApkInstaller(apkFile)
            } else {
                Toast.makeText(
                    this,
                    "Aktifkan izin install dari sumber ini untuk memasang update Ours.",
                    Toast.LENGTH_LONG
                ).show()
            }
        }
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setContentView(R.layout.activity_main)

        rootContainer = findViewById(R.id.rootContainer)
        webView = findViewById(R.id.webView)
        splashOverlay = findViewById(R.id.splashOverlay)
        offlineOverlay = findViewById(R.id.offlineOverlay)
        offlineMessage = findViewById(R.id.offlineMessage)
        btnRetry = findViewById(R.id.btnRetry)

        applySystemBarInsets()
        createNotificationChannel()
        setupWebView()
        setupBackHandler()

        btnRetry.setOnClickListener {
            offlineOverlay.visibility = View.GONE
            webView.loadUrl(BuildConfig.APP_BASE_URL)
        }

        // Load initial URL (or deep-link from tapped notification)
        val initialUrl = resolveTargetUrl(intent?.getStringExtra(EXTRA_TARGET_URL))
        webView.loadUrl(initialUrl)

        // Safety fallback so splash never hangs indefinitely on slow connections
        mainHandler.postDelayed({ hideSplash() }, 5500L)

        // Ask Android 13+ notification permission once cleanly so native notifications work right away
        requestNotificationPermissionOnFirstLaunch()

        // Check cPanel for live web version bump + native APK update
        mainHandler.postDelayed({ checkAppUpdates(manual = false) }, 1800L)
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        setIntent(intent)
        val target = intent.getStringExtra(EXTRA_TARGET_URL)
        if (!target.isNullOrBlank()) {
            webView.loadUrl(resolveTargetUrl(target))
        }
    }

    override fun onPause() {
        super.onPause()
        try {
            CookieManager.getInstance().flush()
        } catch (_: Exception) {
        }
    }

    override fun onDestroy() {
        super.onDestroy()
        ioExecutor.shutdownNow()
    }

    private fun applySystemBarInsets() {
        ViewCompat.setOnApplyWindowInsetsListener(rootContainer) { view, insets ->
            val bars = insets.getInsets(
                WindowInsetsCompat.Type.systemBars() or WindowInsetsCompat.Type.ime()
            )
            view.setPadding(bars.left, bars.top, bars.right, bars.bottom)
            insets
        }
    }

    private fun resolveTargetUrl(rawPath: String?): String {
        if (rawPath.isNullOrBlank()) return BuildConfig.APP_BASE_URL
        if (rawPath.startsWith("https://") || rawPath.startsWith("http://")) {
            val host = Uri.parse(rawPath).host?.lowercase()
            if (host != null && ALLOWED_IN_APP_HOSTS.contains(host)) {
                return rawPath
            }
            return BuildConfig.APP_BASE_URL
        }
        val cleanPath = if (rawPath.startsWith("/")) rawPath else "/$rawPath"
        return "${BuildConfig.APP_BASE_URL}$cleanPath"
    }

    private fun hideSplash() {
        if (splashHidden) return
        splashHidden = true
        splashOverlay.animate()
            .alpha(0f)
            .setDuration(220)
            .withEndAction { splashOverlay.visibility = View.GONE }
            .start()
    }

    @SuppressLint("SetJavaScriptEnabled")
    private fun setupWebView() {
        val cookieManager = CookieManager.getInstance()
        cookieManager.setAcceptCookie(true)
        cookieManager.setAcceptThirdPartyCookies(webView, true)

        with(webView.settings) {
            javaScriptEnabled = true
            domStorageEnabled = true
            cacheMode = WebSettings.LOAD_DEFAULT
            mediaPlaybackRequiresUserGesture = false
            allowFileAccess = false
            allowContentAccess = true
            setSupportZoom(false)
            builtInZoomControls = false
            displayZoomControls = false
            useWideViewPort = true
            loadWithOverviewMode = true
            mixedContentMode = WebSettings.MIXED_CONTENT_NEVER_ALLOW
            userAgentString = "$userAgentString OursAndroid/${BuildConfig.VERSION_NAME}"
        }

        webView.setBackgroundColor(ContextCompat.getColor(this, R.color.ours_bg))
        webView.addJavascriptInterface(OursAndroidBridge(), "OursAndroid")

        webView.webViewClient = object : WebViewClient() {
            override fun shouldOverrideUrlLoading(
                view: WebView?,
                request: WebResourceRequest?
            ): Boolean {
                val uri = request?.url ?: return false
                val scheme = uri.scheme?.lowercase() ?: ""
                val host = uri.host?.lowercase() ?: ""

                // Handle non-HTTP schemes (WhatsApp, tel, mailto, geo, intent, etc.) natively
                if (scheme != "http" && scheme != "https") {
                    openExternalUri(uri)
                    return true
                }

                // Keep ourverse.my.id inside the Ours app
                if (ALLOWED_IN_APP_HOSTS.contains(host)) {
                    // Direct APK download or explicit report downloads should use DownloadManager
                    val path = uri.path ?: ""
                    if (path.endsWith(".apk", ignoreCase = true)) {
                        enqueueDownload(uri.toString(), "Ours-latest.apk", "application/vnd.android.package-archive")
                        return true
                    }
                    return false
                }

                // Open external links (Shopee, Tokopedia, Google Maps, wa.me, etc.) in external app/browser
                openExternalUri(uri)
                return true
            }

            override fun onPageFinished(view: WebView?, url: String?) {
                super.onPageFinished(view, url)
                offlineOverlay.visibility = View.GONE
                hideSplash()
                try {
                    CookieManager.getInstance().flush()
                } catch (_: Exception) {
                }
            }

            override fun onReceivedError(
                view: WebView?,
                request: WebResourceRequest?,
                error: WebResourceError?
            ) {
                super.onReceivedError(view, request, error)
                if (request?.isForMainFrame == true) {
                    hideSplash()
                    offlineMessage.text =
                        "Tidak bisa terhubung ke ourverse.my.id (${error?.description ?: "offline"}). Periksa koneksi lalu coba lagi."
                    offlineOverlay.visibility = View.VISIBLE
                }
            }
        }

        webView.webChromeClient = object : WebChromeClient() {
            override fun onShowFileChooser(
                webView: WebView?,
                filePathCallback: ValueCallback<Array<Uri>>?,
                fileChooserParams: FileChooserParams?
            ): Boolean {
                this@MainActivity.filePathCallback?.onReceiveValue(null)
                this@MainActivity.filePathCallback = filePathCallback

                val acceptTypes = fileChooserParams?.acceptTypes?.filter { it.isNotBlank() } ?: emptyList()
                val allowsMultiple = fileChooserParams?.mode == FileChooserParams.MODE_OPEN_MULTIPLE
                val wantsImage = acceptTypes.isEmpty() || acceptTypes.any { it.startsWith("image") || it == "*/*" }

                val contentIntent = Intent(Intent.ACTION_GET_CONTENT).apply {
                    addCategory(Intent.CATEGORY_OPENABLE)
                    type = if (acceptTypes.size == 1) acceptTypes.first() else "*/*"
                    if (acceptTypes.size > 1) {
                        putExtra(Intent.EXTRA_MIME_TYPES, acceptTypes.toTypedArray())
                    }
                    if (allowsMultiple) {
                        putExtra(Intent.EXTRA_ALLOW_MULTIPLE, true)
                    }
                }

                val extraIntents = mutableListOf<Intent>()
                if (wantsImage && hasPermission(Manifest.permission.CAMERA)) {
                    createCameraCaptureIntent()?.let { extraIntents.add(it) }
                }

                val chooser = Intent.createChooser(contentIntent, "Pilih File").apply {
                    if (extraIntents.isNotEmpty()) {
                        putExtra(Intent.EXTRA_INITIAL_INTENTS, extraIntents.toTypedArray())
                    }
                }

                return try {
                    fileChooserLauncher.launch(chooser)
                    true
                } catch (_: Exception) {
                    this@MainActivity.filePathCallback = null
                    false
                }
            }

            override fun onPermissionRequest(request: PermissionRequest?) {
                if (request == null) return
                val needed = mutableListOf<String>()
                for (res in request.resources) {
                    if (res == PermissionRequest.RESOURCE_VIDEO_CAPTURE && !hasPermission(Manifest.permission.CAMERA)) {
                        needed.add(Manifest.permission.CAMERA)
                    }
                    if (res == PermissionRequest.RESOURCE_AUDIO_CAPTURE && !hasPermission(Manifest.permission.RECORD_AUDIO)) {
                        needed.add(Manifest.permission.RECORD_AUDIO)
                    }
                }
                if (needed.isEmpty()) {
                    request.grant(request.resources)
                } else {
                    pendingWebPermissionRequest = request
                    mediaPermissionLauncher.launch(needed.toTypedArray())
                }
            }

            override fun onGeolocationPermissionsShowPrompt(
                origin: String?,
                callback: GeolocationPermissions.Callback?
            ) {
                if (origin == null || callback == null) return
                if (hasPermission(Manifest.permission.ACCESS_FINE_LOCATION) ||
                    hasPermission(Manifest.permission.ACCESS_COARSE_LOCATION)
                ) {
                    callback.invoke(origin, true, false)
                } else {
                    pendingGeoOrigin = origin
                    pendingGeoCallback = callback
                    geoPermissionLauncher.launch(
                        arrayOf(
                            Manifest.permission.ACCESS_FINE_LOCATION,
                            Manifest.permission.ACCESS_COARSE_LOCATION
                        )
                    )
                }
            }
        }

        webView.setDownloadListener { url, userAgent, contentDisposition, mimeType, _ ->
            if (url.startsWith("blob:") || url.startsWith("data:")) {
                Toast.makeText(
                    this,
                    "Mengunduh file dari halaman...",
                    Toast.LENGTH_SHORT
                ).show()
                return@setDownloadListener
            }
            val filename = URLUtil.guessFileName(url, contentDisposition, mimeType)
            enqueueDownload(url, filename, mimeType, userAgent)
        }
    }

    private fun setupBackHandler() {
        onBackPressedDispatcher.addCallback(this, object : OnBackPressedCallback(true) {
            override fun handleOnBackPressed() {
                if (offlineOverlay.visibility == View.VISIBLE) {
                    finish()
                    return
                }
                if (webView.canGoBack()) {
                    webView.goBack()
                    return
                }
                val now = System.currentTimeMillis()
                if (now - lastBackPressMs < 2000L) {
                    finish()
                } else {
                    lastBackPressMs = now
                    Toast.makeText(
                        this@MainActivity,
                        "Tekan sekali lagi untuk keluar",
                        Toast.LENGTH_SHORT
                    ).show()
                }
            }
        })
    }

    private fun createCameraCaptureIntent(): Intent? {
        return try {
            val cameraDir = File(cacheDir, "camera").apply { mkdirs() }
            val photoFile = File(cameraDir, "ours_${System.currentTimeMillis()}.jpg")
            val uri = FileProvider.getUriForFile(
                this,
                "${BuildConfig.APPLICATION_ID}.fileprovider",
                photoFile
            )
            cameraPhotoUri = uri
            Intent(MediaStore.ACTION_IMAGE_CAPTURE).apply {
                putExtra(MediaStore.EXTRA_OUTPUT, uri)
                addFlags(Intent.FLAG_GRANT_WRITE_URI_PERMISSION)
            }
        } catch (_: Exception) {
            null
        }
    }

    private fun openExternalUri(uri: Uri) {
        try {
            val intent = Intent(Intent.ACTION_VIEW, uri).apply {
                addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            }
            startActivity(intent)
        } catch (_: Exception) {
            Toast.makeText(this, "Tidak ada aplikasi untuk membuka tautan ini.", Toast.LENGTH_SHORT).show()
        }
    }

    private fun enqueueDownload(
        url: String,
        filename: String,
        mimeType: String?,
        userAgent: String? = null
    ) {
        try {
            val request = DownloadManager.Request(Uri.parse(url)).apply {
                setTitle(filename)
                setDescription("Mengunduh dari Ours")
                if (!mimeType.isNullOrBlank()) setMimeType(mimeType)
                val cookies = CookieManager.getInstance().getCookie(url)
                if (!cookies.isNullOrBlank()) addRequestHeader("Cookie", cookies)
                if (!userAgent.isNullOrBlank()) addRequestHeader("User-Agent", userAgent)
                setNotificationVisibility(DownloadManager.Request.VISIBILITY_VISIBLE_NOTIFY_COMPLETED)
                setDestinationInExternalPublicDir(Environment.DIRECTORY_DOWNLOADS, filename)
            }
            val dm = getSystemService(Context.DOWNLOAD_SERVICE) as DownloadManager
            dm.enqueue(request)
            Toast.makeText(this, "Mengunduh $filename...", Toast.LENGTH_SHORT).show()
        } catch (_: Exception) {
            openExternalUri(Uri.parse(url))
        }
    }

    private fun hasPermission(permission: String): Boolean {
        return ContextCompat.checkSelfPermission(this, permission) == PackageManager.PERMISSION_GRANTED
    }

    private fun hasPostNotificationsPermission(): Boolean {
        return if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            hasPermission(Manifest.permission.POST_NOTIFICATIONS)
        } else {
            NotificationManagerCompat.from(this).areNotificationsEnabled()
        }
    }

    private fun requestNotificationPermissionOnFirstLaunch() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU) return
        if (hasPostNotificationsPermission()) return
        val prefs = getSharedPreferences(PREFS_NAME, MODE_PRIVATE)
        if (prefs.getBoolean(KEY_ASKED_NOTIF_ONCE, false)) return
        prefs.edit().putBoolean(KEY_ASKED_NOTIF_ONCE, true).apply()
        mainHandler.postDelayed({
            notifPermissionLauncher.launch(Manifest.permission.POST_NOTIFICATIONS)
        }, 1200L)
    }

    private fun createNotificationChannel() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            val channel = NotificationChannel(
                NOTIFICATION_CHANNEL_ID,
                "Notifikasi Ours",
                NotificationManager.IMPORTANCE_HIGH
            ).apply {
                description = "Pesan chat, story, kalender, keuangan, dan update Ours"
                enableVibration(true)
            }
            val nm = getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
            nm.createNotificationChannel(channel)
        }
    }

    private fun showNativeNotification(title: String, body: String, targetPath: String) {
        if (!hasPostNotificationsPermission()) return

        val openIntent = Intent(this, MainActivity::class.java).apply {
            flags = Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_CLEAR_TOP
            putExtra(EXTRA_TARGET_URL, targetPath)
        }

        val notifId = notifIdCounter.incrementAndGet()
        val pendingFlags = PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        val pendingIntent = PendingIntent.getActivity(this, notifId, openIntent, pendingFlags)

        val notification = NotificationCompat.Builder(this, NOTIFICATION_CHANNEL_ID)
            .setSmallIcon(R.mipmap.ic_launcher)
            .setContentTitle(title.ifBlank { "Ours ✨" })
            .setContentText(body.ifBlank { "Ada pembaruan baru di Ours" })
            .setStyle(NotificationCompat.BigTextStyle().bigText(body))
            .setPriority(NotificationCompat.PRIORITY_HIGH)
            .setAutoCancel(true)
            .setContentIntent(pendingIntent)
            .build()

        try {
            NotificationManagerCompat.from(this).notify(notifId, notification)
        } catch (_: SecurityException) {
            // Permission revoked
        }
    }

    // ── 2-Layer cPanel Auto-Updater ──
    private fun checkAppUpdates(manual: Boolean) {
        ioExecutor.execute {
            try {
                val url = URL("${BuildConfig.APP_BASE_URL}/api/app/version?t=${System.currentTimeMillis()}")
                val conn = (url.openConnection() as HttpURLConnection).apply {
                    requestMethod = "GET"
                    connectTimeout = 8000
                    readTimeout = 8000
                    useCaches = false
                    setRequestProperty("Cache-Control", "no-cache")
                }

                if (conn.responseCode != 200) {
                    if (manual) {
                        mainHandler.post {
                            Toast.makeText(this, "Gagal mengecek update dari server.", Toast.LENGTH_SHORT).show()
                        }
                    }
                    return@execute
                }

                val body = conn.inputStream.bufferedReader().use { it.readText() }
                conn.disconnect()

                val json = JSONObject(body)
                val serverWebVersion = json.optString("webVersion", "")
                val serverApkCode = json.optInt("apkVersionCode", 0)
                val serverApkName = json.optString("apkVersionName", "")
                val apkAvailable = json.optBoolean("apkAvailable", false)
                val apkDownloadPath = json.optString("apkDownloadUrl", "/downloads/Ours-latest.apk")
                val releaseNotes = json.optString("releaseNotes", "Pembaruan terbaru Ours sudah siap dipasang.")

                // Layer 1: Live Web Auto-Update cache bust (cookies & login stay intact!)
                if (serverWebVersion.isNotBlank()) {
                    val prefs = getSharedPreferences(PREFS_NAME, MODE_PRIVATE)
                    val previousWebVersion = prefs.getString(KEY_LAST_WEB_VERSION, "")
                    if (!previousWebVersion.isNullOrBlank() && previousWebVersion != serverWebVersion) {
                        prefs.edit().putString(KEY_LAST_WEB_VERSION, serverWebVersion).apply()
                        mainHandler.post {
                            webView.clearCache(true)
                            webView.reload()
                            Toast.makeText(
                                this,
                                "Ours diperbarui ke versi terbaru ✨",
                                Toast.LENGTH_SHORT
                            ).show()
                        }
                    } else if (previousWebVersion.isNullOrBlank()) {
                        prefs.edit().putString(KEY_LAST_WEB_VERSION, serverWebVersion).apply()
                    }
                }

                // Layer 2: Native APK Self-Update prompt when newer APK exists on cPanel
                if (apkAvailable && serverApkCode > BuildConfig.VERSION_CODE) {
                    val fullApkUrl = if (apkDownloadPath.startsWith("http")) {
                        apkDownloadPath
                    } else {
                        "${BuildConfig.APP_BASE_URL}$apkDownloadPath"
                    }
                    mainHandler.post {
                        promptApkUpdate(serverApkName, releaseNotes, fullApkUrl)
                    }
                } else if (manual) {
                    mainHandler.post {
                        Toast.makeText(
                            this,
                            "Aplikasi Ours sudah versi terbaru (v${BuildConfig.VERSION_NAME})",
                            Toast.LENGTH_SHORT
                        ).show()
                    }
                }
            } catch (_: Exception) {
                if (manual) {
                    mainHandler.post {
                        Toast.makeText(this, "Tidak bisa terhubung ke server update.", Toast.LENGTH_SHORT).show()
                    }
                }
            }
        }
    }

    private fun promptApkUpdate(versionName: String, releaseNotes: String, apkUrl: String) {
        if (updateDialogShowing || isFinishing || isDestroyed) return
        updateDialogShowing = true

        AlertDialog.Builder(this)
            .setTitle("Update Ours v$versionName Tersedia")
            .setMessage(releaseNotes)
            .setCancelable(true)
            .setNegativeButton("Nanti") { dialog, _ ->
                updateDialogShowing = false
                dialog.dismiss()
            }
            .setPositiveButton("Update Sekarang") { dialog, _ ->
                updateDialogShowing = false
                dialog.dismiss()
                downloadAndInstallApk(apkUrl, versionName)
            }
            .setOnCancelListener {
                updateDialogShowing = false
            }
            .show()
    }

    private fun downloadAndInstallApk(apkUrl: String, versionName: String) {
        val container = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(56, 36, 56, 36)
        }
        val statusText = TextView(this).apply {
            text = "Mengunduh Ours v$versionName (0%)..."
            textSize = 14f
            gravity = Gravity.START
        }
        val progressBar = ProgressBar(this, null, android.R.attr.progressBarStyleHorizontal).apply {
            isIndeterminate = false
            max = 100
            progress = 0
        }
        container.addView(statusText)
        container.addView(progressBar)

        val progressDialog = AlertDialog.Builder(this)
            .setTitle("Mengunduh Update")
            .setView(container)
            .setCancelable(false)
            .create()
        progressDialog.show()

        ioExecutor.execute {
            try {
                val updatesDir = File(cacheDir, "updates").apply { mkdirs() }
                val apkFile = File(updatesDir, "Ours-latest.apk")
                if (apkFile.exists()) apkFile.delete()

                val conn = (URL(apkUrl).openConnection() as HttpURLConnection).apply {
                    requestMethod = "GET"
                    connectTimeout = 15000
                    readTimeout = 30000
                    instanceFollowRedirects = true
                    useCaches = false
                }

                if (conn.responseCode !in 200..299) {
                    throw RuntimeException("HTTP ${conn.responseCode}")
                }

                val totalBytes = conn.contentLengthLong
                var downloadedBytes = 0L

                conn.inputStream.use { input ->
                    FileOutputStream(apkFile).use { output ->
                        val buffer = ByteArray(8192)
                        var bytesRead: Int
                        while (input.read(buffer).also { bytesRead = it } != -1) {
                            output.write(buffer, 0, bytesRead)
                            downloadedBytes += bytesRead
                            if (totalBytes > 0) {
                                val pct = ((downloadedBytes * 100L) / totalBytes).toInt().coerceIn(0, 100)
                                mainHandler.post {
                                    progressBar.progress = pct
                                    statusText.text = "Mengunduh Ours v$versionName ($pct%)..."
                                }
                            }
                        }
                    }
                }
                conn.disconnect()

                mainHandler.post {
                    progressDialog.dismiss()
                    installApk(apkFile)
                }
            } catch (e: Exception) {
                mainHandler.post {
                    progressDialog.dismiss()
                    Toast.makeText(
                        this,
                        "Gagal mengunduh update (${e.message ?: "error"}). Coba lagi nanti.",
                        Toast.LENGTH_LONG
                    ).show()
                }
            }
        }
    }

    private fun installApk(apkFile: File) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O && !packageManager.canRequestPackageInstalls()) {
            pendingInstallApk = apkFile
            AlertDialog.Builder(this)
                .setTitle("Izinkan Pemasangan Update")
                .setMessage("Aktifkan izin \"Install unknown apps\" untuk Ours agar pembaruan otomatis bisa langsung terpasang.")
                .setNegativeButton("Batal", null)
                .setPositiveButton("Buka Pengaturan") { _, _ ->
                    val intent = Intent(
                        Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
                        Uri.parse("package:$packageName")
                    )
                    installPermissionLauncher.launch(intent)
                }
                .show()
            return
        }
        launchApkInstaller(apkFile)
    }

    private fun launchApkInstaller(apkFile: File) {
        try {
            val apkUri = FileProvider.getUriForFile(
                this,
                "${BuildConfig.APPLICATION_ID}.fileprovider",
                apkFile
            )
            val installIntent = Intent(Intent.ACTION_VIEW).apply {
                setDataAndType(apkUri, "application/vnd.android.package-archive")
                addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
                addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            }
            startActivity(installIntent)
        } catch (e: Exception) {
            Toast.makeText(
                this,
                "Gagal membuka installer: ${e.message}",
                Toast.LENGTH_LONG
            ).show()
        }
    }

    // ── JavaScript Bridge exposed to WebView as window.OursAndroid ──
    inner class OursAndroidBridge {
        private fun isTrustedOrigin(): Boolean {
            var trusted = false
            val latch = java.util.concurrent.CountDownLatch(1)
            mainHandler.post {
                val host = webView.url?.let { Uri.parse(it).host?.lowercase() }
                trusted = host != null && ALLOWED_IN_APP_HOSTS.contains(host)
                latch.countDown()
            }
            try {
                latch.await(1500, java.util.concurrent.TimeUnit.MILLISECONDS)
            } catch (_: InterruptedException) {
                return false
            }
            return trusted
        }

        @JavascriptInterface
        fun showNotification(title: String, body: String, url: String) {
            if (!isTrustedOrigin()) return
            mainHandler.post {
                showNativeNotification(title, body, url)
            }
        }

        @JavascriptInterface
        fun hasNotificationPermission(): Boolean {
            if (!isTrustedOrigin()) return false
            return hasPostNotificationsPermission()
        }

        @JavascriptInterface
        fun requestNotificationPermission() {
            if (!isTrustedOrigin()) return
            mainHandler.post {
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                    if (!hasPostNotificationsPermission()) {
                        notifPermissionLauncher.launch(Manifest.permission.POST_NOTIFICATIONS)
                    } else {
                        webView.evaluateJavascript(
                            "window.dispatchEvent(new CustomEvent('ours-android-notif-permission'));",
                            null
                        )
                    }
                } else if (!NotificationManagerCompat.from(this@MainActivity).areNotificationsEnabled()) {
                    val intent = Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS).apply {
                        putExtra(Settings.EXTRA_APP_PACKAGE, packageName)
                    }
                    startActivity(intent)
                }
            }
        }

        @JavascriptInterface
        fun getAppVersion(): String {
            if (!isTrustedOrigin()) return "{}"
            return JSONObject().apply {
                put("versionCode", BuildConfig.VERSION_CODE)
                put("versionName", BuildConfig.VERSION_NAME)
                put("applicationId", BuildConfig.APPLICATION_ID)
            }.toString()
        }

        @JavascriptInterface
        fun checkForUpdate() {
            if (!isTrustedOrigin()) return
            checkAppUpdates(manual = true)
        }
    }
}
