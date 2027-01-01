package id.jammasjid.digital

import android.Manifest
import android.app.Activity
import android.app.AlertDialog
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.net.ConnectivityManager
import android.net.LinkProperties
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.util.Base64
import android.view.WindowManager
import android.webkit.GeolocationPermissions
import android.webkit.JavascriptInterface
import android.webkit.ValueCallback
import android.webkit.WebChromeClient
import android.webkit.WebView
import android.webkit.WebViewClient
import fi.iki.elonen.NanoHTTPD
import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import java.net.Inet4Address
import java.net.NetworkInterface
import java.util.UUID

class MainActivity : Activity() {
    private lateinit var server: LocalServer
    private lateinit var webView: WebView
    private lateinit var cloudSync: CloudSync
    private var fileUploadCallback: ValueCallback<Array<Uri>>? = null

    companion object {
        private const val REQ_PICK_IMAGE = 1001
        private const val REQ_LOCATION = 1002
        const val PREFS_NAME = "smart_masjid_prefs"
        const val KEY_AUTO_START_ASKED = "auto_start_asked"
        const val KEY_AUTO_START_ENABLED = "auto_start_enabled"
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)

        // Layar tetap menyala dan mode fullscreen
        window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
        @Suppress("DEPRECATION")
        window.decorView.systemUiVisibility = 5894 or 1024 or 512

        // Minta izin lokasi GPS (untuk koordinat jadwal salat otomatis)
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
            if (checkSelfPermission(Manifest.permission.ACCESS_FINE_LOCATION) != PackageManager.PERMISSION_GRANTED) {
                requestPermissions(
                    arrayOf(
                        Manifest.permission.ACCESS_FINE_LOCATION,
                        Manifest.permission.ACCESS_COARSE_LOCATION
                    ),
                    REQ_LOCATION
                )
            }
        }

        // Jalankan server lokal NanoHTTPD pada port 8081 (bind 0.0.0.0 agar bisa diakses HP di Wi-Fi yang sama)
        server = LocalServer(this) { eventType ->
            runOnUiThread {
                if (::webView.isInitialized) {
                    if (eventType == "reload") {
                        webView.reload()
                    } else {
                        webView.evaluateJavascript("window.syncFromServer && window.syncFromServer(true);", null)
                    }
                }
            }
        }
        server.start(NanoHTTPD.SOCKET_READ_TIMEOUT, false)
        cloudSync = CloudSync(this, server)
        server.cloudPairRequest = cloudSync::requestPairing
        cloudSync.start()

        // Konfigurasi WebView
        webView = WebView(this)
        webView.settings.apply {
            javaScriptEnabled = true
            domStorageEnabled = true
            databaseEnabled = true
            allowFileAccess = true
            setGeolocationEnabled(true)
            mediaPlaybackRequiresUserGesture = false
        }

        webView.addJavascriptInterface(AndroidBridge(server, cloudSync), "AndroidBridge")
        webView.webViewClient = object : WebViewClient() {
            override fun shouldOverrideUrlLoading(view: WebView, request: android.webkit.WebResourceRequest): Boolean {
                if (!request.isForMainFrame) return false
                return request.url.host != "127.0.0.1" || request.url.port != 8081
            }
        }

        // Tangani pemilihan foto dari galeri & izin GPS dari halaman web
        webView.webChromeClient = object : WebChromeClient() {
            override fun onShowFileChooser(
                webView: WebView?,
                filePathCallback: ValueCallback<Array<Uri>>?,
                fileChooserParams: FileChooserParams?
            ): Boolean {
                fileUploadCallback?.onReceiveValue(null)
                fileUploadCallback = filePathCallback

                val intent = Intent(Intent.ACTION_GET_CONTENT).apply {
                    addCategory(Intent.CATEGORY_OPENABLE)
                    type = "image/*"
                    putExtra(Intent.EXTRA_ALLOW_MULTIPLE, true)
                }

                return try {
                    @Suppress("DEPRECATION")
                    startActivityForResult(
                        Intent.createChooser(intent, "Pilih Foto Latar"),
                        REQ_PICK_IMAGE
                    )
                    true
                } catch (_: Exception) {
                    fileUploadCallback = null
                    false
                }
            }

            override fun onGeolocationPermissionsShowPrompt(
                origin: String?,
                callback: GeolocationPermissions.Callback?
            ) {
                callback?.invoke(origin, true, false)
            }
        }

        setContentView(webView)
        webView.loadUrl("http://127.0.0.1:8081/")

        // Tampilkan pilihan auto-start saat pertama kali aplikasi dibuka
        showAutoStartDialogIfFirstRun()
    }

    private fun showAutoStartDialogIfFirstRun() {
        val prefs = getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
        val alreadyAsked = prefs.getBoolean(KEY_AUTO_START_ASKED, false)
        if (alreadyAsked) return

        AlertDialog.Builder(this)
            .setTitle("Auto-Start Saat TV Menyala")
            .setMessage("Apakah aplikasi Smart Masjid ingin otomatis tampil saat TV Android dinyalakan?")
            .setCancelable(false)
            .setPositiveButton("Ya, Auto-Start") { _, _ ->
                prefs.edit()
                    .putBoolean(KEY_AUTO_START_ASKED, true)
                    .putBoolean(KEY_AUTO_START_ENABLED, true)
                    .apply()
            }
            .setNegativeButton("Tidak") { _, _ ->
                prefs.edit()
                    .putBoolean(KEY_AUTO_START_ASKED, true)
                    .putBoolean(KEY_AUTO_START_ENABLED, false)
                    .apply()
            }
            .show()
    }

    @Deprecated("Deprecated in Java")
    override fun onActivityResult(requestCode: Int, resultCode: Int, data: Intent?) {
        super.onActivityResult(requestCode, resultCode, data)
        if (requestCode == REQ_PICK_IMAGE) {
            val results = mutableListOf<Uri>()
            if (resultCode == RESULT_OK && data != null) {
                val clipData = data.clipData
                if (clipData != null) {
                    for (i in 0 until clipData.itemCount) {
                        clipData.getItemAt(i).uri?.let { results.add(it) }
                    }
                } else {
                    data.data?.let { results.add(it) }
                }
            }
            fileUploadCallback?.onReceiveValue(results.toTypedArray())
            fileUploadCallback = null
        }
    }

    override fun onDestroy() {
        if (::cloudSync.isInitialized) cloudSync.stop()
        try {
            server.stop()
        } catch (_: Exception) {
        }
        super.onDestroy()
    }
}

class AndroidBridge(private val server: LocalServer, private val cloudSync: CloudSync) {
    @JavascriptInterface
    fun openCloudSettings() { cloudSync.openSettings() }

    @JavascriptInterface
    fun getCloudStatus(): String = cloudSync.status()
    @JavascriptInterface
    fun getNetworkInfo(): String {
        return server.getNetworkInfoJson().toString()
    }
}

class LocalServer(
    private val activity: Activity,
    private val onStateChanged: (String) -> Unit
) : NanoHTTPD("0.0.0.0", 8081) {

    @Volatile var cloudPairRequest: ((String) -> Boolean)? = null
    private val configFile = File(activity.filesDir, "settings_v2.json")
    private val legacyConfigFile = File(activity.filesDir, "settings.json")
    private val photosDir = File(activity.filesDir, "photos").apply { mkdirs() }
    private val videos = LocalVideoStore(activity.filesDir)
    private val ramadanMedia = RamadanMedia(activity.filesDir)
    private val prefs = activity.getSharedPreferences(MainActivity.PREFS_NAME, Context.MODE_PRIVATE)

    private fun getOrCreatePairingPin(): String {
        var pin = prefs.getString("pairing_pin", null)
        if (pin.isNullOrBlank()) {
            pin = (1000..9999).random().toString()
            prefs.edit().putString("pairing_pin", pin).apply()
        }
        return pin
    }

    private fun setPairingPin(newPin: String) {
        val clean = newPin.trim().filter { it.isDigit() }.take(8)
        if (clean.length >= 4) {
            prefs.edit().putString("pairing_pin", clean).apply()
        }
    }

    private fun getLocalIpAddresses(): List<String> {
        val ips = mutableListOf<String>()
        try {
            val interfaces = NetworkInterface.getNetworkInterfaces()
            while (interfaces != null && interfaces.hasMoreElements()) {
                val intf = interfaces.nextElement()
                if (!intf.isUp || intf.isLoopback) continue
                val addrs = intf.inetAddresses
                while (addrs.hasMoreElements()) {
                    val addr = addrs.nextElement()
                    if (!addr.isLoopbackAddress && addr is Inet4Address) {
                        val ip = addr.hostAddress
                        if (!ip.isNullOrBlank() && !ips.contains(ip)) {
                            ips.add(ip)
                        }
                    }
                }
            }
        } catch (_: Exception) {
        }
        return ips
    }

    fun getNetworkInfoJson(): JSONObject {
        val ips = getLocalIpAddresses()
        val primaryIp = ips.firstOrNull { it.startsWith("192.168.") || it.startsWith("10.") || it.startsWith("172.") }
            ?: ips.firstOrNull()
            ?: "127.0.0.1"
        val pin = getOrCreatePairingPin()
        val urls = JSONArray()
        ips.forEach { ip ->
            urls.put("http://$ip:8081/remote")
        }
        return JSONObject().apply {
            put("ok", true)
            put("port", 8081)
            put("primaryIp", primaryIp)
            put("ips", JSONArray(ips))
            put("remoteUrl", "http://$primaryIp:8081/remote")
            put("adminUrl", "http://$primaryIp:8081/admin")
            put("allRemoteUrls", urls)
            put("pin", pin)
        }
    }

    private fun defaultConfig(): JSONObject {
        return JSONObject().apply {
            put("displayMode", "background")
            put("ramadanPlan", "")
            put("frameStyle", "classic")
            put("infoSlideDuration", 12)
            put("infoLayout", "panel")
            put("kajianAgenda", "")
            put("mosque", "Masjid Nurul Himmah")
            put("location", "Surabaya, Jawa Timur")
            put("scheduleMode", "auto")
            put("latitude", -7.2575)
            put("longitude", 112.7521)
            put("timezone", 7)
            put("hijriOffset", 0)
            put("fridayMode", "auto")
            put("times", JSONArray(listOf("04:05", "05:23", "11:44", "15:07", "17:57", "19:11")))
            put("iq", JSONArray(listOf("15", "0", "10", "10", "5", "10")))
            put("offsets", JSONArray(listOf("2", "0", "2", "2", "2", "2")))
            put("kasAwal", 12500000)
            put("kasMasuk", 2350000)
            put("kasKeluar", 850000)
            put("kasPeriode", "")
            put("kasRincianMasuk", "")
            put("kasRincianKeluar", "")
            put("donasiRekening", "")
            put("donasiNote", "")
            put("nasihatJudul", "")
            put("nasihatIsi", "")
            put("nasihatSumber", "")
            put("donasiQr", "")
            put("kasNote", "Infaq Jumat & Kotak Amal Masjid")
            put("jumatKhatib", "Ustadz H. Ahmad Fauzi, Lc.")
            put("jumatImam", "Ustadz Muhammad Ridwan")
            put("jumatMuadzin", "Bapak Sutrisno")
            put("jumatTema", "Memakmurkan Masjid sebagai Pusat Peradaban Umat")
            put("announcement", "1. Kajian Rutin Ahad Ba'da Subuh bersama Ustadz Ahmad.\n2. Mari jaga kebersihan dan ketertiban lingkungan masjid.")
            put("report", "Program Santunan Anak Yatim & Dhuafa akan dilaksanakan pada hari Ahad pekan depan pukul 09.00 WIB.")
            put("message", "Selamat datang di masjid kami • Harap matikan atau senyapkan nada dering ponsel saat memasuki area salat • Luruskan dan rapatkan shaf.")
            put("youtube", "")
            put("backgroundUrl", "")
            put("slideDuration", 15)
            put("updatedAt", 0L)
        }
    }

    @Synchronized
    private fun readConfig(): JSONObject {
        val base = defaultConfig()
        try {
            if (configFile.exists()) {
                val saved = JSONObject(configFile.readText())
                val keys = saved.keys()
                while (keys.hasNext()) {
                    val k = keys.next()
                    base.put(k, saved.get(k))
                }
            } else if (legacyConfigFile.exists()) {
                val legacy = JSONObject(legacyConfigFile.readText())
                if (legacy.has("mosque")) base.put("mosque", legacy.optString("mosque"))
                if (legacy.has("location")) base.put("location", legacy.optString("location"))
                if (legacy.has("text")) base.put("message", legacy.optString("text"))
            }
        } catch (_: Exception) {
        }
        if (base.optString("frameStyle") !in setOf("modern", "panorama", "left", "right", "heritage", "digital", "classic", "serambi")) base.put("frameStyle", "classic")
        if (base.optString("infoLayout") !in setOf("panel", "fullscreen")) base.put("infoLayout", "panel")
        base.put("serverPhotos", listPhotosJson())
        base.put("serverVideos", videos.list())
        base.put("ramadanVersion", 1)
        base.put("videoVersion", 1)
        base.put("signageVersion", 1)
        base.put("fullscreenVersion", 1)
        base.put("pairingPin", getOrCreatePairingPin())
        return base
    }

    @Synchronized
    private fun writeConfig(incoming: JSONObject): JSONObject {
        val current = readConfig()
        val keys = incoming.keys()
        while (keys.hasNext()) {
            val k = keys.next()
            if (k == "ramadanPlan") require(RamadanPlan.valid(incoming.opt(k))) { "Jadwal Ramadan tidak valid" }
            if (k == "frameStyle") {
                require(incoming.opt(k) is String && incoming.optString(k) in setOf("modern", "panorama", "left", "right", "heritage", "digital", "classic", "serambi")) { "Frame tidak valid" }
            }
            if (k == "infoLayout") require(incoming.opt(k) in setOf("panel", "fullscreen")) { "Ukuran slide tidak valid" }
            if (k == "kajianAgenda") require(incoming.opt(k) is String && incoming.optString(k).length <= 2400) { "Daftar kajian terlalu panjang" }
            if (k in signageTextLimits) require(incoming.opt(k) is String && incoming.optString(k).length <= signageTextLimits.getValue(k)) { "Teks informasi terlalu panjang" }
            if (k == "donasiQr") {
                val qr = incoming.optString(k)
                require(incoming.opt(k) is String && (qr.isEmpty() || (qr.length <= 550000 &&
                    qr.matches(Regex("data:image/(png|jpeg|webp);base64,[A-Za-z0-9+/]+={0,2}"))))) { "Format QRIS tidak valid" }
            }
            if (k !in setOf("serverPhotos", "serverVideos", "videoVersion", "signageVersion", "fullscreenVersion", "ramadanVersion")) {
                current.put(k, incoming.get(k))
            }
        }
        if (incoming.has("newPairingPin")) {
            setPairingPin(incoming.optString("newPairingPin"))
            current.remove("newPairingPin")
        }
        current.put("updatedAt", maxOf(System.currentTimeMillis(), current.optLong("updatedAt", 0L) + 1))
        current.remove("serverVideos")
        current.remove("videoVersion")
        current.remove("signageVersion")
        current.remove("fullscreenVersion")
        current.remove("ramadanVersion")
        val atomicFile = android.util.AtomicFile(configFile)
        val stream = atomicFile.startWrite()
        try {
            stream.write(current.toString(2).toByteArray(Charsets.UTF_8))
            atomicFile.finishWrite(stream)
        } catch (e: Exception) {
            atomicFile.failWrite(stream)
            throw e
        }
        current.put("serverPhotos", listPhotosJson())
        current.put("serverVideos", videos.list())
        current.put("ramadanVersion", 1)
        current.put("videoVersion", 1)
        current.put("signageVersion", 1)
        current.put("fullscreenVersion", 1)
        current.put("pairingPin", getOrCreatePairingPin())
        return current
    }

    // Additional cloud settings are explicitly allowlisted and validated; local API is unchanged.
    private val signageTextLimits = mapOf("kasPeriode" to 100, "kasRincianMasuk" to 1200, "kasRincianKeluar" to 1200, "donasiRekening" to 1000, "donasiNote" to 500, "nasihatJudul" to 160, "nasihatIsi" to 2000, "nasihatSumber" to 200)
    private val cloudTextLimits = mapOf("mosque" to 200, "location" to 300, "youtube" to 2048,
        "backgroundUrl" to 2048, "kasNote" to 6000, "barangTinggal" to 6000, "barangInfo" to 1000,
        "kehilanganList" to 6000, "kehilanganInfo" to 1000, "refreshNonce" to 64, "kajianAgenda" to 2400) + signageTextLimits
    private val cloudNumberRanges = mapOf("slideDuration" to (5.0..86400.0), "infoSlideDuration" to (5.0..86400.0),
        "latitude" to (-90.0..90.0), "longitude" to (-180.0..180.0), "hijriOffset" to (-3.0..3.0),
        "kasAwal" to (-1e12..1e12), "kasMasuk" to (-1e12..1e12), "kasKeluar" to (-1e12..1e12))
    private val cloudArrays = setOf("times", "iq", "offsets")
    private fun extendedCloudField(field: String): Boolean = field in cloudTextLimits || field in cloudNumberRanges ||
        field == "ramadanPlan" || field in cloudArrays || field in setOf("scheduleMode", "fridayMode", "timezone", "infoLayout")

    private fun validCloudValue(field: String, value: Any?): Boolean {
        if (field == "ramadanPlan") return RamadanPlan.valid(value)
        if (field in cloudTextLimits) {
            if (value !is String || value.length > cloudTextLimits.getValue(field)) return false
            if (field == "mosque" && value.isBlank()) return false
            if (field == "refreshNonce") return value.isEmpty() || value.matches(Regex("[a-zA-Z0-9_-]{1,64}"))
            if (field in setOf("youtube", "backgroundUrl") && value.isNotEmpty()) {
                return try { val uri = java.net.URI(value); uri.scheme in setOf("http", "https") &&
                    !uri.host.isNullOrBlank() && uri.userInfo == null } catch (_: Exception) { false }
            }
            return true
        }
        if (field in cloudNumberRanges) {
            if (value !is Number) return false
            val n = value.toDouble()
            return n.isFinite() && n in cloudNumberRanges.getValue(field) &&
                (field !in setOf("slideDuration", "infoSlideDuration", "hijriOffset") || n % 1.0 == 0.0)
        }
        if (field == "timezone") return value is Number && value.toDouble() in setOf(7.0, 8.0, 9.0)
        if (field == "scheduleMode") return value in setOf("auto", "manual")
        if (field == "infoLayout") return value in setOf("panel", "fullscreen")
        if (field == "fridayMode") return value in setOf("auto", "always_jumuah", "always_dzuhur")
        if (field in cloudArrays) {
            if (value !is JSONArray || value.length() != 6) return false
            return (0..5).all { i ->
                val v = value.opt(i)
                if (v !is String) false
                else if (field == "times") v.matches(Regex("([01][0-9]|2[0-3]):[0-5][0-9]"))
                else {
                    val n = v.toIntOrNull()
                    v.matches(Regex("-?[0-9]{1,2}")) && n != null &&
                        (if (field == "iq") n in 0..60 && (i != 1 || n == 0) else n in -30..30)
                }
            }
        }
        return value is String && value.length <= 6000 &&
            (field != "displayMode" || value in setOf("background", "info", "youtube", "auto", "video")) &&
            (field != "frameStyle" || value in setOf("modern", "panorama", "left", "right", "heritage", "digital", "classic", "serambi"))
    }

    @Synchronized
    fun cloudSnapshot(fields: Set<String>): JSONObject {
        val config = readConfig()
        val result = JSONObject().put("mosque", config.optString("mosque")).put("videoVersion", 1).put("signageVersion", 1).put("fullscreenVersion", 1).put("configVersion", 2).put("ramadanVersion", 1)
        fields.forEach { field ->
            val value: Any = when {
                field in cloudNumberRanges || field == "timezone" -> config.optDouble(field)
                field in cloudArrays -> {
                    val arr = config.optJSONArray(field) ?: JSONArray()
                    JSONArray((0 until arr.length()).map { arr.optString(it) })
                }
                else -> config.optString(field, "")
            }
            if (!extendedCloudField(field) || validCloudValue(field, value)) result.put(field, value)
        }
        return result
    }

    @Synchronized
    fun applyCloudPatch(patch: JSONObject, fields: Set<String>) {
        val clean = JSONObject()
        for (field in fields) {
            if (patch.has(field) && validCloudValue(field, patch.opt(field))) clean.put(field, patch.get(field))
        }
        require(clean.length() == patch.length())
        if (clean.length() > 0) {
            writeConfig(clean)
            onStateChanged(if (clean.has("refreshNonce")) "reload" else "config")
        }
    }

    @Synchronized
    private fun saveRamadanPlan(base: String, plan: String): Boolean {
        require(RamadanPlan.valid(plan))
        if (readConfig().optString("ramadanPlan") != base) return false
        writeConfig(JSONObject().put("ramadanPlan", plan))
        onStateChanged("config")
        return true
    }

    private fun listPhotosJson(): JSONArray {
        val arr = JSONArray()
        val files = photosDir.listFiles()?.filter { it.isFile }?.sortedBy { it.name } ?: emptyList()
        for (f in files) {
            arr.put(JSONObject().apply {
                put("id", f.name)
                put("url", "/photos/${f.name}?t=${f.lastModified()}")
                put("size", f.length())
            })
        }
        return arr
    }

    private fun isAuthorized(session: IHTTPSession): Boolean {
        val remoteIp = session.remoteIpAddress ?: ""
        if (remoteIp == "127.0.0.1" || remoteIp == "::1" || remoteIp == "0:0:0:0:0:0:0:1" || remoteIp == "localhost") {
            return true
        }
        val expectedPin = getOrCreatePairingPin()
        val headerPin = session.headers["x-pairing-pin"] ?: ""
        val queryPin = session.parms["pin"] ?: ""
        return headerPin == expectedPin || queryPin == expectedPin
    }

    private fun jsonResponse(status: Response.IStatus, content: String): Response {
        return newFixedLengthResponse(status, "application/json; charset=utf-8", content).apply {
            addHeader("Access-Control-Allow-Origin", "*")
            addHeader("Access-Control-Allow-Methods", "GET, POST, PUT, DELETE, HEAD, OPTIONS")
            addHeader("Access-Control-Allow-Headers", "Content-Type, X-Pairing-Pin")
            addHeader("Cache-Control", "no-store, no-cache, must-revalidate")
        }
    }

    private fun parseJsonBody(session: IHTTPSession): JSONObject {
        val files = HashMap<String, String>()
        session.parseBody(files)
        val raw = files["postData"] ?: "{}"
        return if (raw.isBlank()) JSONObject() else JSONObject(raw)
    }

    override fun serve(session: IHTTPSession): Response {
        val uri = session.uri ?: "/"
        val method = session.method

        if (method == Method.OPTIONS) {
            return jsonResponse(Response.Status.OK, """{"ok":true}""")
        }

        // Endpoint info pairing & discovery (tanpa PIN agar HP bisa menemukan TV/perangkat)
        if (uri == "/api/info" || uri == "/api/ping") {
            val info = getNetworkInfoJson()
            info.remove("pin") // Jangan bocorkan PIN sebelum pairing
            info.put("app", "Smart Masjid V2")
            info.put("mosque", readConfig().optString("mosque", "Smart Masjid"))
            return jsonResponse(Response.Status.OK, info.toString())
        }

        // Endpoint verifikasi pairing PIN
        if (uri == "/api/pair" && method == Method.POST) {
            return try {
                val body = parseJsonBody(session)
                val pin = body.optString("pin", "").trim()
                if (pin == getOrCreatePairingPin()) {
                    val res = getNetworkInfoJson()
                    res.put("paired", true)
                    res.put("mosque", readConfig().optString("mosque", "Smart Masjid"))
                    val cloudHash = body.optString("cloudHash", "")
                    if (cloudHash.matches(Regex("[a-f0-9]{64}"))) {
                        res.put("cloudPairPending", cloudPairRequest?.invoke(cloudHash) == true)
                    }
                    jsonResponse(Response.Status.OK, res.toString())
                } else {
                    jsonResponse(Response.Status.UNAUTHORIZED, """{"ok":false,"error":"PIN Pairing salah"}""")
                }
            } catch (e: Exception) {
                jsonResponse(Response.Status.BAD_REQUEST, """{"ok":false,"error":"${e.message}"}""")
            }
        }

        // Seasonal editing and images use the existing PIN, but a separate storage namespace.
        if (uri == "/api/ramadan/plan" || uri == "/api/ramadan/photo" || uri.startsWith("/ramadan-media/")) {
            if (!isAuthorized(session)) return jsonResponse(Response.Status.UNAUTHORIZED, """{"ok":false,"error":"PIN Pairing diperlukan"}""")
            return try {
                when {
                    uri == "/api/ramadan/plan" && method == Method.POST -> {
                        require((session.headers["content-length"]?.toLongOrNull() ?: 0L) in 1..100000)
                        val body = parseJsonBody(session)
                        require(body.opt("base") is String && body.opt("plan") is String)
                        if (!saveRamadanPlan(body.getString("base"), body.getString("plan")))
                            jsonResponse(Response.Status.CONFLICT, """{"ok":false,"error":"Jadwal TV berubah; muat ulang"}""")
                        else jsonResponse(Response.Status.OK, """{"ok":true}""")
                    }
                    uri == "/api/ramadan/photo" && method == Method.POST -> {
                        require((session.headers["content-length"]?.toLongOrNull() ?: 0L) in 1..500000)
                        val id = ramadanMedia.upload(parseJsonBody(session).getString("dataUrl"))
                        jsonResponse(Response.Status.OK, JSONObject().put("ok", true).put("id", id).toString())
                    }
                    uri.startsWith("/ramadan-media/") && method == Method.GET -> {
                        val image = ramadanMedia.find(uri.removePrefix("/ramadan-media/"))
                        if (image == null) newFixedLengthResponse(Response.Status.NOT_FOUND, "text/plain", "Foto tidak ditemukan")
                        else newChunkedResponse(Response.Status.OK, "image/jpeg", image.inputStream()).apply {
                            addHeader("Cache-Control", "private, max-age=3600")
                            addHeader("X-Content-Type-Options", "nosniff")
                        }
                    }
                    else -> jsonResponse(Response.Status.NOT_FOUND, """{"ok":false}""")
                }
            } catch (_: Exception) {
                jsonResponse(Response.Status.BAD_REQUEST, """{"ok":false,"error":"Data Ramadan tidak valid atau penyimpanan penuh"}""")
            }
        }

        // Endpoint baca/simpan pengaturan lengkap
        if (uri == "/api/config" || uri == "/api/settings") {
            if (!isAuthorized(session)) {
                return jsonResponse(Response.Status.UNAUTHORIZED, """{"ok":false,"error":"PIN Pairing diperlukan"}""")
            }
            if (method == Method.GET) {
                return jsonResponse(Response.Status.OK, readConfig().toString())
            }
            if (method == Method.POST) {
                return try {
                    val incoming = parseJsonBody(session)
                    val updated = writeConfig(incoming)
                    onStateChanged("config")
                    jsonResponse(Response.Status.OK, JSONObject().apply {
                        put("ok", true)
                        put("config", updated)
                    }.toString())
                } catch (e: Exception) {
                    jsonResponse(Response.Status.BAD_REQUEST, """{"ok":false,"error":"${e.message}"}""")
                }
            }
        }

        // Video lokal: PIN yang sama dengan Remote. Upload langsung ke TV, tidak melalui Cloudflare.
        if (uri == "/api/videos" || uri.startsWith("/api/videos/") || uri.startsWith("/videos/")) {
            if (!isAuthorized(session)) {
                return jsonResponse(Response.Status.UNAUTHORIZED, """{"ok":false,"error":"PIN Pairing diperlukan"}""").apply {
                    if (method == Method.PUT) closeConnection(true)
                }
            }
            return try {
                when {
                    uri == "/api/videos" && method == Method.GET -> jsonResponse(
                        Response.Status.OK, JSONObject().put("ok", true).put("videos", videos.list()).toString())
                    uri == "/api/videos/upload" && method == Method.PUT -> {
                        val uploaded = videos.upload(session)
                        writeConfig(JSONObject())
                        onStateChanged("videos")
                        jsonResponse(Response.Status.OK, uploaded.toString()).apply { closeConnection(true) }
                    }
                    uri == "/api/videos/delete" && method == Method.POST -> {
                        val deleted = videos.delete(parseJsonBody(session).optString("id"))
                        writeConfig(JSONObject())
                        onStateChanged("videos")
                        jsonResponse(Response.Status.OK, deleted.toString())
                    }
                    uri.startsWith("/videos/") && (method == Method.GET || method == Method.HEAD) ->
                        videos.stream(uri.removePrefix("/videos/"), session.headers["range"])
                    else -> jsonResponse(Response.Status.NOT_FOUND, """{"ok":false,"error":"Tidak ditemukan"}""")
                }
            } catch (e: Exception) {
                jsonResponse(Response.Status.BAD_REQUEST, JSONObject().put("ok", false)
                    .put("error", e.message ?: "Gagal memproses video").toString()).apply {
                    if (method == Method.PUT) closeConnection(true)
                }
            }
        }

        // Endpoint daftar foto
        if (uri == "/api/photos" && method == Method.GET) {
            if (!isAuthorized(session)) {
                return jsonResponse(Response.Status.UNAUTHORIZED, """{"ok":false,"error":"PIN Pairing diperlukan"}""")
            }
            return jsonResponse(Response.Status.OK, JSONObject().apply {
                put("ok", true)
                put("photos", listPhotosJson())
            }.toString())
        }

        // Endpoint upload foto (JSON base64 dataUrl agar stabil di semua HP & Android TV)
        if (uri == "/api/photos/upload" && method == Method.POST) {
            if (!isAuthorized(session)) {
                return jsonResponse(Response.Status.UNAUTHORIZED, """{"ok":false,"error":"PIN Pairing diperlukan"}""")
            }
            return try {
                val body = parseJsonBody(session)
                val dataUrl = body.optString("dataUrl", "")
                if (dataUrl.isBlank()) {
                    return jsonResponse(Response.Status.BAD_REQUEST, """{"ok":false,"error":"Data gambar kosong"}""")
                }
                val base64Part = if (dataUrl.contains(",")) dataUrl.substringAfter(",") else dataUrl
                val bytes = Base64.decode(base64Part, Base64.DEFAULT)
                val ext = when {
                    dataUrl.startsWith("data:image/png") -> "png"
                    dataUrl.startsWith("data:image/webp") -> "webp"
                    else -> "jpg"
                }
                val fileName = "bg_${System.currentTimeMillis()}_${UUID.randomUUID().toString().take(6)}.$ext"
                val outFile = File(photosDir, fileName)
                outFile.writeBytes(bytes)

                // Perbarui timestamp config agar layar TV langsung memuat slideshow baru
                writeConfig(JSONObject())
                onStateChanged("photos")

                jsonResponse(Response.Status.OK, JSONObject().apply {
                    put("ok", true)
                    put("id", fileName)
                    put("url", "/photos/$fileName")
                    put("photos", listPhotosJson())
                }.toString())
            } catch (e: Exception) {
                jsonResponse(Response.Status.INTERNAL_ERROR, """{"ok":false,"error":"Gagal simpan foto: ${e.message}"}""")
            }
        }

        // Endpoint hapus satu atau semua foto
        if (uri == "/api/photos/delete" && method == Method.POST) {
            if (!isAuthorized(session)) {
                return jsonResponse(Response.Status.UNAUTHORIZED, """{"ok":false,"error":"PIN Pairing diperlukan"}""")
            }
            return try {
                val body = parseJsonBody(session)
                val id = body.optString("id", "")
                if (id == "ALL" || id.isBlank()) {
                    photosDir.listFiles()?.forEach { it.delete() }
                } else {
                    val safeName = File(id).name
                    File(photosDir, safeName).delete()
                }
                writeConfig(JSONObject())
                onStateChanged("photos")
                jsonResponse(Response.Status.OK, JSONObject().apply {
                    put("ok", true)
                    put("photos", listPhotosJson())
                }.toString())
            } catch (e: Exception) {
                jsonResponse(Response.Status.BAD_REQUEST, """{"ok":false,"error":"${e.message}"}""")
            }
        }

        // Endpoint aksi cepat (reload layar TV, tes iqomah, dll)
        if (uri == "/api/action" && method == Method.POST) {
            if (!isAuthorized(session)) {
                return jsonResponse(Response.Status.UNAUTHORIZED, """{"ok":false,"error":"PIN Pairing diperlukan"}""")
            }
            val body = parseJsonBody(session)
            val action = body.optString("action", "reload")
            onStateChanged(action)
            return jsonResponse(Response.Status.OK, """{"ok":true,"action":"$action"}""")
        }

        // Sajikan file gambar yang diupload dari HP/TV
        if (uri.startsWith("/photos/")) {
            val fileName = File(uri.removePrefix("/photos/")).name
            val targetFile = File(photosDir, fileName)
            if (targetFile.exists() && targetFile.isFile) {
                return newChunkedResponse(Response.Status.OK, mime(fileName), targetFile.inputStream()).apply {
                    addHeader("Access-Control-Allow-Origin", "*")
                    addHeader("Cache-Control", "public, max-age=3600")
                }
            }
            return newFixedLengthResponse(Response.Status.NOT_FOUND, "text/plain", "Foto tidak ditemukan")
        }

        // Halaman Remote / Pairing untuk HP
        if (uri == "/remote" || uri == "/remote/" || uri == "/pair" || uri == "/setting") {
            return try {
                val stream = activity.assets.open("remote.html")
                newChunkedResponse(Response.Status.OK, "text/html; charset=utf-8", stream).apply {
                    addHeader("Access-Control-Allow-Origin", "*")
                    addHeader("Cache-Control", "no-store")
                }
            } catch (_: Exception) {
                newFixedLengthResponse(Response.Status.NOT_FOUND, "text/plain", "remote.html tidak ditemukan")
            }
        }

        // Halaman Utama & Admin Lokal di TV/Perangkat
        val assetPath = when (uri) {
            "/", "/admin", "/admin/" -> "index.html"
            else -> uri.trimStart('/')
        }

        return try {
            val stream = activity.assets.open(assetPath)
            newChunkedResponse(Response.Status.OK, mime(assetPath), stream).apply {
                addHeader("Access-Control-Allow-Origin", "*")
                addHeader("Cache-Control", "no-store")
            }
        } catch (_: Exception) {
            newFixedLengthResponse(Response.Status.NOT_FOUND, "text/plain", "File tidak ditemukan: $assetPath")
        }
    }

    private fun mime(p: String) = when {
        p.endsWith(".html") -> "text/html; charset=utf-8"
        p.endsWith(".css") -> "text/css; charset=utf-8"
        p.endsWith(".js") -> "application/javascript; charset=utf-8"
        p.endsWith(".json") -> "application/json; charset=utf-8"
        p.endsWith(".png") -> "image/png"
        p.endsWith(".jpg") || p.endsWith(".jpeg") -> "image/jpeg"
        p.endsWith(".webp") -> "image/webp"
        p.endsWith(".svg") -> "image/svg+xml"
        else -> "application/octet-stream"
    }
}

class BootReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        val action = intent.action
        if (action == Intent.ACTION_BOOT_COMPLETED ||
            action == "android.intent.action.QUICKBOOT_POWERON" ||
            action == "com.htc.intent.action.QUICKBOOT_POWERON"
        ) {
            val prefs = context.getSharedPreferences(MainActivity.PREFS_NAME, Context.MODE_PRIVATE)
            val autoStartEnabled = prefs.getBoolean(MainActivity.KEY_AUTO_START_ENABLED, true)
            if (!autoStartEnabled) return

            val launchIntent = Intent(context, MainActivity::class.java).apply {
                addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            }
            context.startActivity(launchIntent)
        }
    }
}

