package com.jobradar.companion.security

import android.content.Context
import android.util.Log
import java.security.SecureRandom

/**
 * Generates cryptographically random nonce values for request anti-replay.
 * Uses [SecureRandom] with a 128-bit (16-byte) output rendered as hex.
 */
object NonceGenerator {

    private const val TAG = "NonceGenerator"
    private val random = SecureRandom()

    fun generate(): String {
        val bytes = ByteArray(16)
        random.nextBytes(bytes)
        val sb = StringBuilder(bytes.size * 2)
        for (b in bytes) {
            sb.append(HEX[(b.toInt() ushr 4) and 0x0F])
            sb.append(HEX[b.toInt() and 0x0F])
        }
        return sb.toString()
    }

    private val HEX = "0123456789abcdef".toCharArray()
}

/**
 * Utility to redact personal information in debug logs.
 * Replaces notification text/title with a placeholder when redaction is enabled.
 */
object LogRedactor {

    fun redact(text: String?, enabled: Boolean): String {
        if (text == null) return "null"
        if (!enabled) return text
        return if (text.length <= 4) "[redacted:${text.length}ch]" else "[redacted:${text.length}ch:${text.take(2)}…]"
    }

    fun redactMap(fields: Map<String, String?>, enabled: Boolean): String {
        return fields.entries.joinToString(", ") { (k, v) ->
            val safe = when (k) {
                "packageName", "category", "groupKey", "channelId", "eventId", "payloadHash", "state" -> v ?: "null"
                "title", "text", "bigText", "subText", "summaryText" -> redact(v, enabled)
                else -> redact(v, enabled)
            }
            "$k=$safe"
        }
    }
}
