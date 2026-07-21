# Keep all classes and members in our main package to prevent any reflection, serialization, or JavaScript interface issues in release builds
-keep class com.tosify.aiagent.** { *; }

# Keep JavascriptInterface annotations and methods explicitly
-keepattributes JavascriptInterface
-keepclassmembers class * {
    @android.webkit.JavascriptInterface <methods>;
}

# Keep Gson serialization and deserialization support
-keepattributes Signature, *Annotation*, InnerClasses, EnclosingMethod
-keepclassmembers class * {
    @com.google.gson.annotations.SerializedName <fields>;
}

# Keep any Android system classes used by reflection or WebView
-keep class android.webkit.** { *; }
-keep class androidx.webkit.** { *; }
