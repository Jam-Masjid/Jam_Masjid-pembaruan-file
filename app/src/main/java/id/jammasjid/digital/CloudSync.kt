package id.jammasjid.digital

import android.app.Activity
import android.app.AlertDialog
import android.content.Context
import android.content.ClipboardManager
import android.content.ClipData
import android.content.Intent
import android.text.InputType
import android.widget.EditText
import android.widget.LinearLayout
import android.widget.Toast
import android.os.Handler
import android.os.Looper
import java.util.concurrent.atomic.AtomicBoolean
import org.json.JSONObject
import java.text.DateFormat
import java.util.Date
import java.net.URI
import java.net.URL
import javax.net.ssl.HttpsURLConnection
import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit

/** Outbound HTTPS only. No LAN PIN, photos, or arbitrary commands leave the TV. */
class CloudSync(private val activity: Activity, private val server: LocalServer) {
    companion object { const val DEFAULT_URL = "https://jam-masjid-relay.donyfar90.workers.dev" }
    private val pairingInProgress = AtomicBoolean(false)
    private val prefs = activity.getSharedPreferences("masjid_cloud_private", Context.MODE_PRIVATE)
    private val executor = Executors.newSingleThreadScheduledExecutor()
    @Volatile private var lastStatus = "Aktivasi TV satu kali diperlukan"
    @Volatile private var generation = 0L
    private val fields = setOf("announcement", "report", "message", "jumatKhatib", "jumatImam",
        "jumatMuadzin", "jumatTema", "pengajianTanggal", "pengajianJam", "pengajianPenceramah",
        "pengajianTema", "displayMode", "frameStyle", "mosque", "location", "slideDuration",
        "infoSlideDuration", "fridayMode", "youtube", "backgroundUrl", "scheduleMode", "latitude",
        "longitude", "timezone", "hijriOffset", "times", "iq", "offsets", "kasAwal", "kasMasuk",
        "kasKeluar", "kasNote", "barangTinggal", "barangInfo", "kehilanganList", "kehilanganInfo", "refreshNonce",
        "kasPeriode", "kasRincianMasuk", "kasRincianKeluar", "donasiRekening", "donasiNote", "nasihatJudul", "nasihatIsi", "nasihatSumber", "infoLayout", "kajianAgenda", "ramadanPlan")

    fun start() { executor.scheduleWithFixedDelay({ sync() }, 0, 15, TimeUnit.SECONDS) }
    fun stop() { executor.shutdownNow() }
    fun status(): String = lastStatus

    private fun cleanUrl(raw: String): String {
        val uri = URI(raw.trim())
        require(uri.scheme == "https" && !uri.host.isNullOrBlank() && uri.userInfo == null &&
                uri.query == null && uri.fragment == null && uri.port == -1 &&
                (uri.path.isNullOrEmpty() || uri.path == "/"))
        return "https://" + uri.host
    }

    fun openSettings() {
        activity.runOnUiThread {
            val layout = LinearLayout(activity).apply {
                orientation = LinearLayout.VERTICAL
                setPadding(32, 12, 32, 12)
            }
            val url = EditText(activity).apply {
                hint = "https://jam-masjid-relay.…workers.dev"
                inputType = InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_VARIATION_URI
                setSingleLine(true)
                setText(prefs.getString("url", DEFAULT_URL))
            }
            val token = EditText(activity).apply {
                hint = "Kode aktivasi JM-… atau token lama"
                inputType = InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_VARIATION_PASSWORD
                setSingleLine(true)
            }
            layout.addView(url)
            layout.addView(token)
            val dialog = AlertDialog.Builder(activity)
                .setTitle("Koneksi online Jam Masjid")
                .setMessage("Status: " + lastStatus + "\nKode aktivasi admin hanya dipakai satu kali. Setelah aktif, koneksi TV tidak memiliki batas waktu. Jika sudah aktif, biarkan kolom kosong. Token lama tetap didukung. Kelola akses remot untuk membuat undangan online atau pairing Wi-Fi seperti biasa.")
                .setView(layout)
                .setPositiveButton("Simpan", null)
                .setNegativeButton("Batal", null)
                .setNeutralButton("Kelola akses remot", null).create()
            dialog.setOnShowListener {
                dialog.getButton(AlertDialog.BUTTON_NEUTRAL).setOnClickListener {
                    dialog.dismiss()
                    manageAccess()
                }
                dialog.getButton(AlertDialog.BUTTON_POSITIVE).setOnClickListener {
                    try {
                        val endpoint = cleanUrl(url.text.toString())
                        val entered = token.text.toString().trim()
                        if (entered.startsWith("JM-", ignoreCase = true)) {
                            require(endpoint == DEFAULT_URL) { "Kode aktivasi hanya untuk server resmi Jam Masjid" }
                            require(entered.matches(Regex("(?i)JM-(?:[a-f0-9]{4}-){4}[a-f0-9]{4}")))
                            activateCode(dialog, endpoint, entered.uppercase())
                            return@setOnClickListener
                        }
                        val oldUrl = prefs.getString("url", DEFAULT_URL)
                        val secret = token.text.toString().trim().ifEmpty {
                            if (endpoint == oldUrl) prefs.getString("token", "") ?: "" else ""
                        }
                        require(secret.length >= 32 && secret.length <= 256 && secret.all { it.isLetterOrDigit() || it in "-_" })
                        generation++
                        prefs.edit().putString("url", endpoint).putString("token", secret)
                            .remove("ack").apply()
                        lastStatus = "Menghubungkan..."
                        dialog.dismiss()
                        if (!executor.isShutdown) executor.execute { sync() }
                    } catch (_: Exception) {
                        Toast.makeText(activity, "URL HTTPS atau kode/token tidak valid", Toast.LENGTH_LONG).show()
                    }
                }
            }
            dialog.show()
        }
    }

    /** Exchange a one-time activation code over HTTPS; do not alter old access on failure. */
    private fun activateCode(dialog: AlertDialog, endpoint: String, code: String) {
        if (executor.isShutdown) return
        val requestedGeneration = generation
        val saveButton = dialog.getButton(AlertDialog.BUTTON_POSITIVE)
        val cancelButton = dialog.getButton(AlertDialog.BUTTON_NEGATIVE)
        val manageButton = dialog.getButton(AlertDialog.BUTTON_NEUTRAL)
        saveButton.isEnabled = false
        cancelButton.isEnabled = false
        manageButton.isEnabled = false
        dialog.setCancelable(false)
        saveButton.text = "Mengaktifkan…"
        executor.execute {
            var connection: HttpsURLConnection? = null
            try {
                val conn = URL(cleanUrl(endpoint) + "/tv/activate").openConnection() as HttpsURLConnection
                connection = conn
                conn.instanceFollowRedirects = false
                conn.connectTimeout = 8000
                conn.readTimeout = 8000
                conn.requestMethod = "POST"
                conn.setRequestProperty("Content-Type", "application/json")
                conn.doOutput = true
                conn.outputStream.use { it.write(JSONObject().put("code", code).toString().toByteArray(Charsets.UTF_8)) }
                if (conn.responseCode !in 200..299) {
                    if (conn.responseCode == 401) error("Kode salah, kedaluwarsa, atau sudah dipakai")
                    error("Server belum siap atau tidak terjangkau")
                }
                val reply = JSONObject(conn.inputStream.bufferedReader().use { it.readText() })
                val credential = reply.optString("token")
                check(reply.optBoolean("ok") && credential.matches(Regex("mt_[a-f0-9]{24}_[a-f0-9]{64}")))
                activity.runOnUiThread {
                    if (requestedGeneration != generation || activity.isDestroyed || executor.isShutdown) return@runOnUiThread
                    generation++
                    prefs.edit().putString("url", endpoint).putString("token", credential).remove("ack").apply()
                    lastStatus = "Aktivasi berhasil — menghubungkan..."
                    dialog.dismiss()
                    Toast.makeText(activity, "TV diaktifkan permanen. Buat undangan Remote di Kelola akses remot, atau pairing melalui Wi-Fi.", Toast.LENGTH_LONG).show()
                    if (!executor.isShutdown) executor.execute { sync() }
                }
            } catch (e: Exception) {
                val reason = when(e.message) {
                    "Kode salah, kedaluwarsa, atau sudah dipakai" -> e.message
                    else -> "Aktivasi belum berhasil. Periksa internet atau buat kode baru."
                }
                activity.runOnUiThread {
                    if (activity.isDestroyed || !dialog.isShowing) return@runOnUiThread
                    saveButton.isEnabled = true
                    cancelButton.isEnabled = true
                    manageButton.isEnabled = true
                    dialog.setCancelable(true)
                    saveButton.text = "Simpan"
                    Toast.makeText(activity, reason, Toast.LENGTH_LONG).show()
                }
            } finally { connection?.disconnect() }
        }
    }

    /** Called only after LAN PIN verification. The phone sends a SHA-256 hash, never its token. */
    fun requestPairing(hash: String): Boolean {
        if (!hash.matches(Regex("[a-f0-9]{64}")) ||
            prefs.getString("token", "").isNullOrBlank() ||
            prefs.getString("url", DEFAULT_URL) != DEFAULT_URL ||
            executor.isShutdown || !pairingInProgress.compareAndSet(false, true)) return false
        val requestedGeneration = generation
        activity.runOnUiThread {
            if (activity.isFinishing || activity.isDestroyed || requestedGeneration != generation) {
                pairingInProgress.set(false)
                return@runOnUiThread
            }
            val code = hash.take(12).uppercase().chunked(4).joinToString("-")
            var approved = false
            val dialog = AlertDialog.Builder(activity)
                .setTitle("Izinkan HP mengontrol Jam Masjid dari internet?")
                .setMessage("Cocokkan kode ini dengan yang tampil di HP:\n\n$code\n\nIzinkan hanya HP milik pengurus yang Anda kenal.")
                .setNegativeButton("Tolak", null)
                .setPositiveButton("Izinkan") { _, _ ->
                    approved = true
                    if (!executor.isShutdown) executor.execute {
                        try {
                            check(requestedGeneration == generation)
                            tvRequest("/tv/pair", JSONObject().put("hash", hash))
                            activity.runOnUiThread { Toast.makeText(activity, "Akses online HP diberikan", Toast.LENGTH_LONG).show() }
                        } catch (_: Exception) {
                            activity.runOnUiThread { Toast.makeText(activity, "Pairing online gagal. Coba lagi saat TV terhubung internet.", Toast.LENGTH_LONG).show() }
                        } finally { pairingInProgress.set(false) }
                    } else pairingInProgress.set(false)
                }.create()
            dialog.setOnDismissListener { if (!approved) pairingInProgress.set(false) }
            dialog.show()
            Handler(Looper.getMainLooper()).postDelayed({ if (dialog.isShowing) dialog.dismiss() }, 90_000L)
        }
        return true
    }

    private fun manageAccess() {
        val managed = prefs.getString("url", DEFAULT_URL) == DEFAULT_URL &&
            (prefs.getString("token", "") ?: "").matches(Regex("mt_[a-f0-9]{24}_[a-f0-9]{64}"))
        val items = mutableListOf("Cabut akses semua HP hasil pairing", "Nonaktifkan koneksi TV")
        if (managed) items.addAll(0, listOf("Buat kode undangan Remote", "Kelola HP terhubung", "Batalkan undangan yang belum dipakai"))
        AlertDialog.Builder(activity)
            .setTitle(if (managed) "Kelola akses online — aktivasi permanen" else "Kelola akses online")
            .setItems(items.toTypedArray()) { _, choice ->
                if (managed && choice < 3) {
                    when (choice) {
                        0 -> confirmRemoteInvite()
                        1 -> listRemoteDevices()
                        2 -> AlertDialog.Builder(activity)
                            .setTitle("Batalkan undangan?")
                            .setMessage("Hanya kode undangan yang belum dipakai yang dibatalkan. HP yang sudah terhubung tetap aktif.")
                            .setNegativeButton("Batal", null)
                            .setPositiveButton("Batalkan undangan") { _, _ ->
                                managedAccessRequest("/tv/invite/cancel", JSONObject()) {
                                    Toast.makeText(activity, "Undangan dibatalkan", Toast.LENGTH_LONG).show()
                                }
                            }.show()
                    }
                } else if (items[choice] == "Cabut akses semua HP hasil pairing") {
                    AlertDialog.Builder(activity)
                        .setTitle("Cabut akses semua HP?")
                        .setMessage("Semua remot hasil pairing harus dipasangkan ulang. Untuk TV versi lama, token remot utama tetap berlaku.")
                        .setNegativeButton("Batal", null)
                        .setPositiveButton("Cabut") { _, _ ->
                            if (!executor.isShutdown) executor.execute {
                                val ok = try { tvRequest("/tv/revoke", JSONObject()); true } catch (_: Exception) { false }
                                activity.runOnUiThread { Toast.makeText(activity, if (ok) "Akses pairing dicabut" else "Gagal mencabut; pastikan TV online", Toast.LENGTH_LONG).show() }
                            }
                        }.show()
                } else {
                    AlertDialog.Builder(activity).setTitle("Nonaktifkan koneksi TV?")
                        .setMessage("TV berhenti sinkronisasi online, tetapi jam dan remot lokal tetap bekerja.")
                        .setNegativeButton("Batal", null)
                        .setPositiveButton("Nonaktifkan") { _, _ ->
                            generation++
                            prefs.edit().clear().apply()
                            lastStatus = "Dinonaktifkan — mode lokal"
                        }.show()
                }
            }.show()
    }

    /** Only an authenticated, Token Manager-activated TV can issue a shareable invitation. */
    private fun managedAccessRequest(path: String, body: JSONObject, onSuccess: (JSONObject) -> Unit) {
        if (executor.isShutdown) return
        val requestedGeneration = generation
        executor.execute {
            try {
                check(requestedGeneration == generation)
                val result = tvRequest(path, body)
                activity.runOnUiThread {
                    if (requestedGeneration == generation && !activity.isFinishing && !activity.isDestroyed) onSuccess(result)
                }
            } catch (_: Exception) {
                activity.runOnUiThread {
                    if (!activity.isFinishing && !activity.isDestroyed)
                        Toast.makeText(activity, "Permintaan belum berhasil. Periksa internet, aktivasi TV, versi server, atau batas 20 HP.", Toast.LENGTH_LONG).show()
                }
            }
        }
    }

    private fun confirmRemoteInvite() {
        AlertDialog.Builder(activity)
            .setTitle("Buat undangan Remote online?")
            .setMessage("Undangan berlaku 24 jam dan hanya dapat dipakai oleh satu HP. Setelah tersambung, akses HP tidak memiliki batas waktu. Undangan baru membatalkan undangan lama yang belum dipakai, bukan akses HP yang sudah terdaftar. Bagikan hanya kepada takmir yang berwenang.")
            .setNegativeButton("Batal", null)
            .setPositiveButton("Buat kode") { _, _ ->
                managedAccessRequest("/tv/invite", JSONObject()) { result ->
                    val code = result.optString("code")
                    if (!code.matches(Regex("JR-(?:[A-F0-9]{8}-){3}[A-F0-9]{8}"))) {
                        Toast.makeText(activity, "Kode undangan tidak valid", Toast.LENGTH_LONG).show()
                        return@managedAccessRequest
                    }
                    val expiry = DateFormat.getDateTimeInstance().format(Date(result.optLong("expires")))
                    val mosque = result.optString("masjid", "Jam Masjid")
                    val shareText = "Undangan Remote $mosque\n$code\nBuka APK Remote Jam Masjid > Online > Koneksi TV > Kode undangan Remote. Berlaku sampai $expiry, sekali pakai."
                    AlertDialog.Builder(activity)
                        .setTitle("Undangan Remote — $mosque")
                        .setMessage("$code\n\nBerlaku sampai $expiry (sekali pakai). Akses HP yang berhasil pairing tetap aktif.")
                        .setNegativeButton("Tutup", null)
                        .setNeutralButton("Salin kode") { _, _ ->
                            val clipboard = activity.getSystemService(Context.CLIPBOARD_SERVICE) as ClipboardManager
                            clipboard.setPrimaryClip(ClipData.newPlainText("Undangan Remote", code))
                            Toast.makeText(activity, "Kode disalin", Toast.LENGTH_SHORT).show()
                        }
                        .setPositiveButton("Bagikan") { _, _ ->
                            try {
                                val send = Intent(Intent.ACTION_SEND).apply {
                                    type = "text/plain"
                                    putExtra(Intent.EXTRA_TEXT, shareText)
                                }
                                activity.startActivity(Intent.createChooser(send, "Bagikan ke takmir"))
                            } catch (_: Exception) {
                                val clipboard = activity.getSystemService(Context.CLIPBOARD_SERVICE) as ClipboardManager
                                clipboard.setPrimaryClip(ClipData.newPlainText("Undangan Remote", shareText))
                                Toast.makeText(activity, "TV tidak punya aplikasi berbagi. Kode disalin; kirim manual dari HP.", Toast.LENGTH_LONG).show()
                            }
                        }.show()
                }
            }.show()
    }

    private fun listRemoteDevices() {
        managedAccessRequest("/tv/devices", JSONObject()) { result ->
            val devices = result.optJSONArray("devices")
            if (devices == null || devices.length() == 0) {
                AlertDialog.Builder(activity).setTitle("HP terhubung").setMessage("Belum ada HP Remote terdaftar.").setPositiveButton("Tutup", null).show()
                return@managedAccessRequest
            }
            val ids = (0 until devices.length()).map { devices.getJSONObject(it).getString("id") }
            val labels = (0 until devices.length()).map { i ->
                val date = DateFormat.getDateTimeInstance().format(Date(devices.getJSONObject(i).optLong("addedAt")))
                "HP ${ids[i].take(8).uppercase()} — $date"
            }
            AlertDialog.Builder(activity).setTitle("HP terhubung (${ids.size}/20)")
                .setItems(labels.toTypedArray()) { _, index ->
                    AlertDialog.Builder(activity).setTitle("Cabut akses ${labels[index]}?")
                        .setMessage("Hanya HP ini yang dicabut. HP lain dan aktivasi TV tetap aktif.")
                        .setNegativeButton("Batal", null)
                        .setPositiveButton("Cabut") { _, _ ->
                            managedAccessRequest("/tv/devices/remove", JSONObject().put("deviceId", ids[index])) {
                                Toast.makeText(activity, "Akses HP dicabut", Toast.LENGTH_LONG).show()
                            }
                        }.show()
                }.setNegativeButton("Tutup", null).show()
        }
    }

    private fun tvRequest(path: String, body: JSONObject): JSONObject {
        val base = prefs.getString("url", DEFAULT_URL) ?: DEFAULT_URL
        val token = prefs.getString("token", "") ?: ""
        require(token.length >= 32)
        val conn = URL(cleanUrl(base) + path).openConnection() as HttpsURLConnection
        try {
            conn.instanceFollowRedirects = false
            conn.connectTimeout = 8000
            conn.readTimeout = 8000
            conn.requestMethod = "POST"
            conn.setRequestProperty("Authorization", "Bearer " + token)
            conn.setRequestProperty("Content-Type", "application/json")
            conn.doOutput = true
            conn.outputStream.use { it.write(body.toString().toByteArray(Charsets.UTF_8)) }
            check(conn.responseCode in 200..299)
            return JSONObject(conn.inputStream.bufferedReader().use { it.readText() }).also { check(it.optBoolean("ok")) }
        } finally { conn.disconnect() }
    }

    private fun sync() {
        val gen = generation
        val base = prefs.getString("url", DEFAULT_URL) ?: DEFAULT_URL
        val token = prefs.getString("token", "") ?: ""
        if (base.isBlank() || token.isBlank()) return
        var conn: HttpsURLConnection? = null
        try {
            val payload = JSONObject().put("config", server.cloudSnapshot(fields))
                .put("ack", prefs.getString("ack", "") ?: "")
            val connection = URL(cleanUrl(base) + "/tv/sync").openConnection() as HttpsURLConnection
            conn = connection
            connection.instanceFollowRedirects = false
            connection.connectTimeout = 8000
            connection.readTimeout = 8000
            connection.requestMethod = "POST"
            connection.setRequestProperty("Authorization", "Bearer " + token)
            connection.setRequestProperty("Content-Type", "application/json")
            connection.doOutput = true
            connection.outputStream.use { it.write(payload.toString().toByteArray(Charsets.UTF_8)) }
            if (connection.responseCode == 401) {
                if (gen == generation) lastStatus = "Token TV ditolak — periksa aktivasi"
                return
            }
            if (connection.responseCode != 200) error("HTTP " + connection.responseCode)
            val response = JSONObject(connection.inputStream.bufferedReader().use { it.readText() })
            check(response.optBoolean("ok"))
            if (gen != generation || executor.isShutdown) return
            val pending = response.optJSONObject("pending")
            if (pending != null) {
                val id = pending.getString("id")
                if (id != prefs.getString("ack", "")) {
                    server.applyCloudPatch(pending.getJSONObject("patch"), fields)
                    prefs.edit().putString("ack", id).apply()
                    lastStatus = "Perubahan diterapkan; menunggu konfirmasi"
                }
            } else lastStatus = "Online — sinkronisasi berhasil"
        } catch (_: Exception) {
            if (gen == generation) lastStatus = "Lokal — internet/server tidak terjangkau; mencoba kembali"
        } finally { conn?.disconnect() }
    }
}
