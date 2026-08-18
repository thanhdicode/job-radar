package com.jobradar.companion.storage

import androidx.room.TypeConverter

/** Room type converters for List<String> and EventState. */
class Converters {

    @TypeConverter
    fun fromStringList(value: List<String>?): String? =
        value?.joinToString("\u0001")

    @TypeConverter
    fun toStringList(value: String?): List<String>? =
        value?.split("\u0001")?.filter { it.isNotEmpty() }
            ?.takeIf { it.isNotEmpty() }

    @TypeConverter
    fun fromEventState(state: EventState): String = state.name

    @TypeConverter
    fun toEventState(value: String): EventState = EventState.valueOf(value)
}
