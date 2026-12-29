# Keep JavascriptInterface methods exposed to WebView
-keepclassmembers class * {
    @android.webkit.JavascriptInterface <methods>;
}
-keepattributes *Annotation*
-keep public class id.my.ourverse.ours.MainActivity$OursAndroidBridge { *; }
