package app.bulksort.mobile

import android.app.Activity
import androidx.activity.result.ActivityResult
import androidx.activity.result.IntentSenderRequest
import app.tauri.annotation.ActivityCallback
import app.tauri.annotation.Command
import app.tauri.annotation.InvokeArg
import app.tauri.annotation.TauriPlugin
import app.tauri.plugin.Invoke
import app.tauri.plugin.JSObject
import app.tauri.plugin.Plugin
import com.google.android.gms.auth.api.identity.AuthorizationRequest
import com.google.android.gms.auth.api.identity.AuthorizationResult
import com.google.android.gms.auth.api.identity.Identity
import com.google.android.gms.common.api.ApiException
import com.google.android.gms.common.api.CommonStatusCodes
import com.google.android.gms.common.api.Scope

/**
 * Entrar con Google en Android sin navegador: Google Play Services enseña su propia
 * ventana de cuentas, recuerda el permiso y da el token de acceso a Drive.
 * Lo usa src-tauri/src/google.rs (módulo `android`).
 *
 * Errores: "cancel" si el usuario cierra la ventana; "auth:…" si hay que volver a entrar.
 */
@InvokeArg
class AuthorizeArgs {
  var interactive: Boolean = false
}

@TauriPlugin
class GoogleAuthPlugin(private val activity: Activity) : Plugin(activity) {
  private val scopes = listOf(
    Scope("openid"),
    Scope("email"),
    Scope("https://www.googleapis.com/auth/drive.appdata"),
  )

  @Command
  fun authorize(invoke: Invoke) {
    val args = invoke.parseArgs(AuthorizeArgs::class.java)
    val request = AuthorizationRequest.builder().setRequestedScopes(scopes).build()
    Identity.getAuthorizationClient(activity)
      .authorize(request)
      .addOnSuccessListener { result ->
        val pending = result.pendingIntent
        if (result.hasResolution() && pending != null) {
          if (!args.interactive) {
            invoke.reject("auth:needs-consent")
          } else {
            startIntentSenderForResult(invoke, IntentSenderRequest.Builder(pending.intentSender).build(), "onAuthorized")
          }
        } else {
          resolveWith(invoke, result)
        }
      }
      .addOnFailureListener { e -> invoke.reject(failure(e)) }
  }

  @ActivityCallback
  fun onAuthorized(invoke: Invoke, result: ActivityResult) {
    if (result.resultCode != Activity.RESULT_OK) {
      invoke.reject("cancel")
      return
    }
    try {
      resolveWith(invoke, Identity.getAuthorizationClient(activity).getAuthorizationResultFromIntent(result.data))
    } catch (e: Exception) {
      invoke.reject("auth:${e.message}")
    }
  }

  /** Sin conexión no es «vuelve a entrar»: se marca como error de red y se reintenta más tarde. */
  private fun failure(e: Exception): String {
    val code = (e as? ApiException)?.statusCode
    return if (code == CommonStatusCodes.NETWORK_ERROR || code == CommonStatusCodes.TIMEOUT) "network: ${e.message}" else "auth:${e.message}"
  }

  private fun resolveWith(invoke: Invoke, result: AuthorizationResult) {
    val token = result.accessToken
    if (token == null) {
      invoke.reject("auth:Google no devolvió el acceso")
      return
    }
    val out = JSObject()
    out.put("accessToken", token)
    invoke.resolve(out)
  }
}
