package id.jammasjid.digital

import android.media.MediaExtractor
import fi.iki.elonen.NanoHTTPD
import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import java.util.UUID

/** Separate storage for MP4 uploads. Existing photos and settings are untouched. */
internal class LocalVideoStore(root: File) {
    private val dir = File(root, "local_videos").apply { mkdirs() }
    private val idPattern = Regex("^[a-f0-9]{32}__[A-Za-z0-9_.-]{1,80}\\.mp4$")
    private val maxBytes = 100L * 1024 * 1024
    private val reserve = 64L * 1024 * 1024

    init { dir.listFiles()?.filter { it.name.endsWith(".part") }?.forEach { it.delete() } }

    private fun files() = dir.listFiles()?.filter { it.isFile && idPattern.matches(it.name) }
        ?.sortedWith(compareBy<File> { it.lastModified() }.thenBy { it.name }) ?: emptyList()

    fun list(): JSONArray = JSONArray().apply {
        files().forEach { f ->
            put(JSONObject().put("id", f.name).put("name", f.name.substringAfter("__"))
                .put("url", "/videos/${f.name}").put("size", f.length()))
        }
    }

    @Synchronized
    fun upload(session: NanoHTTPD.IHTTPSession): JSONObject {
        val length = session.headers["content-length"]?.toLongOrNull() ?: 0L
        require(length in 1..maxBytes) { "Ukuran video maksimal 100 MB" }
        require(files().size < 5) { "Maksimal 5 video. Hapus video lama terlebih dahulu." }
        require(dir.usableSpace >= length + reserve) { "Ruang penyimpanan TV tidak cukup" }
        val original = session.parms["name"] ?: "video.mp4"
        require(original.endsWith(".mp4", ignoreCase = true)) { "Pilih file MP4" }
        val title = original.dropLast(4).replace(Regex("[^A-Za-z0-9_.-]"), "_").take(80).ifBlank { "video" }
        val id = UUID.randomUUID().toString().replace("-", "") + "__" + title + ".mp4"
        val temp = File(dir, "$id.part")
        val target = File(dir, id)
        try {
            temp.outputStream().buffered().use { output ->
                val buffer = ByteArray(64 * 1024)
                var remaining = length
                while (remaining > 0) {
                    val n = session.inputStream.read(buffer, 0, minOf(buffer.size.toLong(), remaining).toInt())
                    require(n > 0) { "Transfer terputus, silakan ulangi" }
                    output.write(buffer, 0, n)
                    remaining -= n
                }
            }
            val extractor = MediaExtractor()
            try {
                extractor.setDataSource(temp.absolutePath)
                require((0 until extractor.trackCount).any {
                    extractor.getTrackFormat(it).getString("mime") == "video/avc"
                }) { "Gunakan video MP4 dengan codec H.264" }
            } finally { extractor.release() }
            check(temp.renameTo(target)) { "Tidak dapat menyimpan video" }
            return JSONObject().put("ok", true).put("videos", list())
        } finally { temp.delete() }
    }

    @Synchronized
    fun delete(id: String): JSONObject {
        require(idPattern.matches(id)) { "ID video tidak valid" }
        val f = File(dir, id)
        check(!f.exists() || f.delete()) { "Tidak dapat menghapus video" }
        return JSONObject().put("ok", true).put("videos", list())
    }

    fun stream(id: String, range: String?): NanoHTTPD.Response {
        val f = File(dir, id)
        if (!idPattern.matches(id) || !f.isFile || f.length() == 0L)
            return NanoHTTPD.newFixedLengthResponse(NanoHTTPD.Response.Status.NOT_FOUND, "text/plain", "Video tidak ditemukan")
        val size = f.length()
        val interval = parseRange(range, size)
        if (interval == null) return NanoHTTPD.newFixedLengthResponse(
            NanoHTTPD.Response.Status.RANGE_NOT_SATISFIABLE, "text/plain", "Range tidak valid"
        ).apply { addHeader("Content-Range", "bytes */$size"); addHeader("Accept-Ranges", "bytes") }
        val (start, end) = interval
        val input = f.inputStream()
        try { input.channel.position(start) } catch (e: Exception) { input.close(); throw e }
        val status = if (range == null) NanoHTTPD.Response.Status.OK else NanoHTTPD.Response.Status.PARTIAL_CONTENT
        return NanoHTTPD.newFixedLengthResponse(status, "video/mp4", input, end - start + 1).apply {
            addHeader("Accept-Ranges", "bytes")
            if (range != null) addHeader("Content-Range", "bytes $start-$end/$size")
            addHeader("Cache-Control", "no-store")
            addHeader("X-Content-Type-Options", "nosniff")
        }
    }

    companion object {
        internal fun parseRange(range: String?, length: Long): Pair<Long, Long>? {
            if (length <= 0) return null
            if (range == null) return 0L to (length - 1)
            val m = Regex("^bytes=(\\d*)-(\\d*)$").matchEntire(range.trim()) ?: return null
            val a = m.groupValues[1]
            val b = m.groupValues[2]
            if (a.isEmpty()) {
                val suffix = b.toLongOrNull() ?: return null
                if (suffix <= 0) return null
                return maxOf(0L, length - suffix) to (length - 1)
            }
            val start = a.toLongOrNull() ?: return null
            val end = if (b.isEmpty()) length - 1 else minOf(b.toLongOrNull() ?: return null, length - 1)
            return if (start in 0 until length && end >= start) start to end else null
        }
    }
}
