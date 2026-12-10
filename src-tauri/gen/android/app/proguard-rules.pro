# Add project specific ProGuard rules here.
# You can control the set of applied configuration files using the
# proguardFiles setting in build.gradle.
#
# For more details, see
#   http://developer.android.com/guide/developing/tools/proguard.html

# If your project uses WebView with JS, uncomment the following
# and specify the fully qualified class name to the JavaScript interface
# class:
#-keepclassmembers class fqcn.of.javascript.interface.for.webview {
#   public *;
#}

# Uncomment this to preserve the line number information for
# debugging stack traces.
#-keepattributes SourceFile,LineNumberTable

# If you keep the line number information, uncomment this to
# hide the original source file name.
#-renamesourcefileattribute SourceFile
# Entrar con Google: Tauri carga el plugin por su nombre
-keep class app.bulksort.mobile.GoogleAuthPlugin { *; }
-keep class app.bulksort.mobile.AuthorizeArgs { *; }

# Escáner fase B: MediaPipe usa JNI y protobuf por reflexión; R8 no debe quitar nada
-keep class com.google.mediapipe.** { *; }
-keep class com.google.protobuf.** { *; }
-dontwarn com.google.mediapipe.**
-dontwarn com.google.protobuf.**
-keep class com.google.common.flogger.** { *; }
-dontwarn com.google.common.flogger.**
