package id.jammasjid.digital

import android.app.Activity
import android.app.AlertDialog
import android.content.Context
import android.text.InputType
import android.widget.EditText
import android.widget.LinearLayout
import android.widget.Toast
import org.json.JSONObject
import java.net.URI
import java.net.URL
import javax.net.ssl.HttpsURLConnection
import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit

/** Outbound HTTPS only. No LAN PIN, photos, or arbitrary commands leave the TV. */
class CloudSync(private val activity: Activity, private val server: LocalServer) {
    private val prefs = activity.getSharedPreferences("masjid_cloud_private", Context.MODE_PRIVATE)
    private val executor = Executors.newSingleThreadScheduledExecutor()
    @Volatile private var lastStatus = "Belum dikonfigurasi"
    @Volatile private var generation = 0L
    private val fields = setOf("announcement", "report", "message", "jumatKhatib", "jumatImam",
        "jumatMuadzin", "jumatTema", "pengajianTanggal", "pengajianJam", "pengajianPenceramah",
        "pengajianTema", "displayMode")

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
                setText(prefs.getString("url", ""))
            }
            val token = EditText(activity).apply {
                hint = "TV_TOKEN (minimal 32 karakter)"
                inputType = InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_VARIATION_PASSWORD
                setSingleLine(true)
            }
            layout.addView(url)
            layout.addView(token)
            val dialog = AlertDialog.Builder(activity)
                .setTitle("Koneksi online Cloudflare")
                .setMessage("Status: " + lastStatus + "\nMasukkan alamat Worker dan token TV. Token lama dipakai jika kolom token kosong.")
                .setView(layout)
                .setPositiveButton("Simpan", null)
                .setNegativeButton("Batal", null)
                .setNeutralButton("Nonaktifkan") { _, _ ->
                    generation++
                    prefs.edit().clear().apply()
                    lastStatus = "Dinonaktifkan"
                }.create()
            dialog.setOnShowListener {
                dialog.getButton(AlertDialog.BUTTON_POSITIVE).setOnClickListener {
                    try {
                        val endpoint = cleanUrl(url.text.toString())
                        val oldUrl = prefs.getString("url", "")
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
                        Toast.makeText(activity, "URL HTTPS atau token tidak valid", Toast.LENGTH_LONG).show()
                    }
                }
            }
            dialog.show()
        }
    }

    private fun sync() {
        val gen = generation
        val base = prefs.getString("url", "") ?: ""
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
            if (gen == generation) lastStatus = "Offline / URL atau token belum valid"
        } finally { conn?.disconnect() }
    }
}
