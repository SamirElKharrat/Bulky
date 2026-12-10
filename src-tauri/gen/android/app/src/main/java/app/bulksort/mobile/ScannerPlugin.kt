package app.bulksort.mobile

import android.Manifest
import android.app.Activity
import android.content.Intent
import android.content.pm.ActivityInfo
import android.graphics.Bitmap
import android.util.Log
import android.graphics.Color
import android.graphics.Matrix
import android.net.Uri
import android.provider.Settings
import android.util.Size
import android.view.ViewGroup
import android.webkit.WebView
import androidx.annotation.OptIn
import androidx.camera.core.Camera
import androidx.camera.core.CameraSelector
import androidx.camera.core.ExperimentalGetImage
import androidx.camera.core.ImageAnalysis
import androidx.camera.core.ImageProxy
import androidx.camera.core.Preview
import androidx.camera.core.resolutionselector.ResolutionSelector
import androidx.camera.core.resolutionselector.ResolutionStrategy
import androidx.camera.lifecycle.ProcessCameraProvider
import androidx.camera.view.PreviewView
import androidx.core.content.ContextCompat
import androidx.lifecycle.LifecycleOwner
import app.tauri.PermissionState
import app.tauri.annotation.Command
import app.tauri.annotation.InvokeArg
import app.tauri.annotation.Permission
import app.tauri.annotation.PermissionCallback
import app.tauri.annotation.TauriPlugin
import app.tauri.plugin.Channel
import app.tauri.plugin.Invoke
import app.tauri.plugin.JSArray
import app.tauri.plugin.JSObject
import app.tauri.plugin.Plugin
import com.google.mediapipe.framework.image.BitmapImageBuilder
import com.google.mediapipe.tasks.core.BaseOptions
import com.google.mediapipe.tasks.vision.core.RunningMode
import com.google.mediapipe.tasks.vision.imageembedder.ImageEmbedder
import com.google.mlkit.vision.common.InputImage
import com.google.mlkit.vision.objects.ObjectDetection
import com.google.mlkit.vision.objects.defaults.ObjectDetectorOptions
import com.google.mlkit.vision.text.TextRecognition
import com.google.mlkit.vision.text.latin.TextRecognizerOptions
import java.util.concurrent.ExecutorService
import java.util.concurrent.Executors

/**
 * Escáner de cartas: la cámara se ve DETRÁS del WebView (que se vuelve transparente) y cada
 * foto se pasa por el lector de texto de Google (ML Kit, modelo incluido: funciona sin internet).
 * Las líneas leídas se mandan a la web por el canal `onRead`; la web decide qué carta es.
 * Lo usa src-tauri/src/scanner.rs. La cámara va atada al ciclo de vida de la actividad:
 * se para sola al ir a segundo plano y vuelve al regresar.
 */
@InvokeArg
class StartArgs {
  lateinit var onRead: Channel
}

@InvokeArg
class TorchArgs {
  var on: Boolean = false
}

@TauriPlugin(permissions = [Permission(strings = [Manifest.permission.CAMERA], alias = "camera")])
class ScannerPlugin(private val activity: Activity) : Plugin(activity) {
  private var webView: WebView? = null
  private var preview: PreviewView? = null
  private var provider: ProcessCameraProvider? = null
  private var camera: Camera? = null
  // Un solo hilo de cámara para toda la vida de la app: si se cerrara al cerrar el escáner, una foto que
  // aún se estaba procesando intentaría terminar en un hilo ya parado (RejectedExecutionException).
  private val analysis: ExecutorService by lazy { Executors.newSingleThreadExecutor() }
  private val reader by lazy { TextRecognition.getClient(TextRecognizerOptions.DEFAULT_OPTIONS) }
  // Dónde está la carta en la foto, para que el marco rosa se pegue a ella
  private val finder by lazy {
    ObjectDetection.getClient(ObjectDetectorOptions.Builder().setDetectorMode(ObjectDetectorOptions.STREAM_MODE).build())
  }
  @Volatile private var busy = false
  // Fase B: huella de la ilustración y las de todas las cartas (assets/scan, generadas en el PC)
  private val artIndex by lazy { runCatching { ArtIndex.load(activity.assets) }.onFailure { Log.e("BulkyScan", "índice", it) }.getOrNull() }
  private var embedderTried = false
  private var embedderInst: ImageEmbedder? = null
  /** El modelo de la huella; se crea la primera vez (en el hilo de la cámara). */
  private fun embedder(): ImageEmbedder? {
    if (!embedderTried) {
      embedderTried = true
      try {
        embedderInst = ImageEmbedder.createFromOptions(
          activity,
          ImageEmbedder.ImageEmbedderOptions.builder()
            .setBaseOptions(BaseOptions.builder().setModelAssetPath("scan/model.tflite").build())
            .setRunningMode(RunningMode.IMAGE)
            .setL2Normalize(true)
            .setQuantize(false)
            .build(),
        )
      } catch (e: Throwable) {
        Log.e("BulkyScan", "no se pudo crear el modelo de la ilustración", e)
      }
    }
    return embedderInst
  }
  private var lastArt = 0L

  override fun load(webView: WebView) {
    this.webView = webView
  }

  /** granted | denied (se puede pedir) | blocked (negado para siempre: solo desde Ajustes). */
  private fun state(): String = when (getPermissionState("camera")) {
    PermissionState.GRANTED -> "granted"
    PermissionState.DENIED -> "blocked"
    else -> "denied"
  }

  private fun resolveState(invoke: Invoke) {
    val out = JSObject()
    out.put("state", state())
    invoke.resolve(out)
  }

  @Command
  fun permission(invoke: Invoke) = resolveState(invoke)

  @Command
  fun requestPermission(invoke: Invoke) {
    if (state() == "granted") resolveState(invoke)
    else requestPermissionForAlias("camera", invoke, "onPermission")
  }

  @PermissionCallback
  fun onPermission(invoke: Invoke) = resolveState(invoke)

  @Command
  fun openSettings(invoke: Invoke) {
    val i = Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.fromParts("package", activity.packageName, null))
    i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
    activity.startActivity(i)
    invoke.resolve()
  }

  @Command
  fun start(invoke: Invoke) {
    val args = invoke.parseArgs(StartArgs::class.java)
    if (state() != "granted") {
      invoke.reject("permission")
      return
    }
    activity.runOnUiThread {
      try {
        stopCamera()
        // Mientras se escanea la pantalla no gira, aunque el móvil tenga la rotación automática
        savedOrientation = activity.requestedOrientation
        activity.requestedOrientation = ActivityInfo.SCREEN_ORIENTATION_PORTRAIT
        val root = activity.findViewById<ViewGroup>(android.R.id.content)
        val view = PreviewView(activity).apply {
          layoutParams = ViewGroup.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT)
          scaleType = PreviewView.ScaleType.FILL_CENTER
        }
        root.addView(view, 0)
        preview = view
        webView?.setBackgroundColor(Color.TRANSPARENT)
        val future = ProcessCameraProvider.getInstance(activity)
        future.addListener({
          try {
            val p = future.get()
            provider = p
            bind(p, view, args.onRead)
            invoke.resolve()
          } catch (e: Exception) {
            invoke.reject("camera: ${e.message}")
          }
        }, ContextCompat.getMainExecutor(activity))
      } catch (e: Exception) {
        invoke.reject("camera: ${e.message}")
      }
    }
  }

  private fun bind(p: ProcessCameraProvider, view: PreviewView, onRead: Channel) {
    val prev = Preview.Builder().build().also { it.setSurfaceProvider(view.surfaceProvider) }
    val selector = ResolutionSelector.Builder()
      .setResolutionStrategy(ResolutionStrategy(Size(1280, 720), ResolutionStrategy.FALLBACK_RULE_CLOSEST_HIGHER_THEN_LOWER))
      .build()
    val exec = analysis
    // El modelo de la ilustración se carga ya, en el hilo de la cámara (que es el único que lo usa),
    // y no con la primera carta, que se quedaría parada un momento
    exec.execute { artIndex; embedder() }
    // Si la cámara se apagó a mitad de una foto, la marca de «ocupado» se quedó puesta
    busy = false
    val an = ImageAnalysis.Builder()
      .setResolutionSelector(selector)
      .setBackpressureStrategy(ImageAnalysis.STRATEGY_KEEP_ONLY_LATEST)
      .build()
    an.setAnalyzer(exec) { img -> read(img, onRead) }
    p.unbindAll()
    camera = p.bindToLifecycle(activity as LifecycleOwner, CameraSelector.DEFAULT_BACK_CAMERA, prev, an)
  }

  @OptIn(ExperimentalGetImage::class)
  private fun read(img: ImageProxy, onRead: Channel) {
    val media = img.image
    if (media == null || busy) {
      img.close()
      return
    }
    busy = true
    val rot = img.imageInfo.rotationDegrees
    val input = InputImage.fromMediaImage(media, rot)
    // Tamaño de la foto ya girada, para pasar el recuadro a la pantalla
    val iw = if (rot % 180 == 0) img.width else img.height
    val ih = if (rot % 180 == 0) img.height else img.width
    val lines = JSArray()
    reader.process(input)
      .continueWithTask { t ->
        if (t.isSuccessful) t.result?.let { text -> for (b in text.textBlocks) for (l in b.lines) lines.put(l.text) }
        finder.process(input)
      }
      // En el hilo de la cámara, no en el de la pantalla: la huella tarda unos milisegundos
      .addOnCompleteListener(analysis) { t ->
        val out = JSObject()
        out.put("lines", lines)
        val obj = if (t.isSuccessful) t.result?.maxByOrNull { it.boundingBox.width() * it.boundingBox.height() } else null
        // Como mucho ~4 comparaciones por segundo, y solo con la carta localizada
        val now = System.currentTimeMillis()
        if (obj != null && now - lastArt >= 250) {
          lastArt = now
          matchArt(img, rot, obj.boundingBox)?.let { out.put("art", it) }
        }
        val view = preview
        if (obj != null && view != null && view.width > 0 && view.height > 0) {
          // La vista previa llena la pantalla recortando (FILL_CENTER): misma escala y centrado
          val vw = view.width.toFloat()
          val vh = view.height.toFloat()
          val s = maxOf(vw / iw, vh / ih)
          val dx = (vw - iw * s) / 2
          val dy = (vh - ih * s) / 2
          val r = obj.boundingBox
          val box = JSObject()
          box.put("x", (r.left * s + dx) / vw)
          box.put("y", (r.top * s + dy) / vh)
          box.put("w", r.width() * s / vw)
          box.put("h", r.height() * s / vh)
          out.put("box", box)
        }
        onRead.send(out)
        busy = false
        img.close()
      }
  }

  /** Recorta la carta, la pone de pie, recorta la ilustración y devuelve las 3 cartas más parecidas. */
  private fun matchArt(img: ImageProxy, rot: Int, r: android.graphics.Rect): JSArray? = try {
    val index = artIndex
    val emb = embedder()
    if (index == null || emb == null) null else {
      val raw = img.toBitmap()
      // Se recorta la carta de la foto sin girar y se gira solo ese trozo (no se copia la foto entera)
      val c = ArtCrop.unrotate(intArrayOf(r.left, r.top, r.right, r.bottom), rot, raw.width, raw.height)
      val turn = Matrix().apply { postRotate(rot.toFloat()) }
      val card = Bitmap.createBitmap(raw, c[0], c[1], c[2] - c[0], c[3] - c[1], turn, true)
      if (raw !== card) raw.recycle()
      // Los campos de batalla se comparan apaisados con su propio recorte; el índice guarda cada uno en
      // los dos sentidos (scripts/scan_index.py), así que da igual hacia qué lado esté girado
      val top = when {
        !index.hasBattlefields -> topOf(index, emb, card, index.card, index.art, 0)
        ArtCrop.isLandscape(card.width, card.height) -> topOf(index, emb, card, index.bfCard, index.bfArt, 1)
        else -> {
          // De pie puede ser una carta normal o un campo de batalla girado: se miran las dos vistas
          val lying = Bitmap.createBitmap(card, 0, 0, card.width, card.height, Matrix().apply { postRotate(-90f) }, true)
          val normal = topOf(index, emb, card, index.card, index.art, 0)
          ArtIndex.choose(normal, topOf(index, emb, lying, index.bfCard, index.bfArt, 1))
        }
      }
      val list = JSArray()
      for ((key, score) in top) {
        val o = JSObject()
        o.put("key", key)
        o.put("score", score.toDouble())
        list.put(o)
      }
      list
    }
  } catch (e: Throwable) {
    Log.e("BulkyScan", "matchArt", e)
    null
  }

  /** Las 3 más parecidas de tipo `kind` a la carta `img` (que se libera), con el tamaño y recorte del PC. */
  private fun topOf(index: ArtIndex, emb: ImageEmbedder, img: Bitmap, size: IntArray, rect: FloatArray, kind: Int): List<Pair<String, Float>> {
    val card = swap(img, Bitmap.createScaledBitmap(img, size[0], size[1], true))
    val a = ArtCrop.artRect(card.width, card.height, rect)
    val art = Bitmap.createBitmap(card, a[0], a[1], a[2] - a[0], a[3] - a[1])
    val q = emb.embed(BitmapImageBuilder(art).build()).embeddingResult().embeddings()[0].floatEmbedding()
    if (art !== card) art.recycle()
    card.recycle()
    return index.top(q, 3, kind)
  }

  /** Devuelve `next` y libera `old` si es otra imagen (Bitmap.createBitmap puede devolver la misma). */
  private fun swap(old: Bitmap, next: Bitmap): Bitmap {
    if (next !== old) old.recycle()
    return next
  }

  @Command
  fun stop(invoke: Invoke) {
    activity.runOnUiThread {
      stopCamera()
      invoke.resolve()
    }
  }

  @Command
  fun torch(invoke: Invoke) {
    val args = invoke.parseArgs(TorchArgs::class.java)
    camera?.cameraControl?.enableTorch(args.on)
    invoke.resolve()
  }

  private var savedOrientation: Int? = null

  private fun stopCamera() {
    savedOrientation?.let { activity.requestedOrientation = it }
    savedOrientation = null
    provider?.unbindAll()
    camera = null
    preview?.let { (it.parent as? ViewGroup)?.removeView(it) }
    preview = null
    webView?.setBackgroundColor(Color.WHITE)
  }
}
