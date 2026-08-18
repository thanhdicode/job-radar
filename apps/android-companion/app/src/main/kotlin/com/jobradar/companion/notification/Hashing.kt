package com.jobradar.companion.notification

import java.security.MessageDigest

/**
 * SHA-256 helper producing a lowercase hex digest.
 * Used for payload hashes and stable event IDs.
 */
internal fun sha256(input: String): String {
    val bytes = MessageDigest.getInstance("SHA-256")
        .digest(input.toByteArray(Charsets.UTF_8))
    val sb = StringBuilder(bytes.size * 2)
    for (b in bytes) {
        sb.append(HEX[(b.toInt() ushr 4) and 0x0F])
        sb.append(HEX[b.toInt() and 0x0F])
    }
    return sb.toString()
}

private val HEX = "0123456789abcdef".toCharArray()
