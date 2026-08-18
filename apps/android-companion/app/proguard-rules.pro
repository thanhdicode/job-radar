# Keep Room generated classes.
-keep class * extends androidx.room.RoomDatabase { <init>(); }
-keep @androidx.room.Entity class * { *; }
-keepclassmembers class * { @androidx.room.Dao *; }

# Keep kotlinx.serialization.
-keepattributes *Annotation*, InnerClasses
-dontnote kotlinx.serialization.**
-keepclassmembers class **$$serializer { *; }
-keepclasseswithmembers class * {
    kotlinx.serialization.KSerializer serializer(...);
}

# Keep model classes used in JSON.
-keep class com.jobradar.companion.bridge.dto.** { *; }
-keep class com.jobradar.companion.notification.NotificationPayload { *; }
