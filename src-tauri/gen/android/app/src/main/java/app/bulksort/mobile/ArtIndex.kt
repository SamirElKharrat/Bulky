package app.bulksort.mobile

import android.content.res.AssetManager
import org.json.JSONObject
import kotlin.math.sqrt

/**
 * Huellas de la ilustración de todas las cartas (generadas en el PC con scripts/scan_index.py).
 * `rows`: una fila de `dim` bytes int8 por carta = huella normalizada × 127.
 */
class ArtIndex(val keys: List<String>, val dim: Int, private val rows: ByteArray, val art: FloatArray = floatArrayOf(0f, 0f, 1f, 1f), val card: IntArray = intArrayOf(240, 336), private val rep: IntArray? = null,
  // Tipo de cada huella: 0 = carta normal, 1 = campo de batalla (recorte `bfArt` sobre la carta apaisada `bfCard`)
  private val kind: IntArray? = null, val bfCard: IntArray = intArrayOf(336, 240), val bfArt: FloatArray = floatArrayOf(0.40f, 0.20f, 0.95f, 0.70f)) {
  // Un fichero incompleto haría fallar cada comparación: mejor no cargarlo (la carta sigue entrando por código)
  init {
    require(rows.size == keys.size * dim) { "index.bin: ${rows.size} bytes, se esperaban ${keys.size * dim}" }
    require(rep == null || rep.size == keys.size) { "rep no cuadra con keys" }
    require(kind == null || kind.size == keys.size) { "kind no cuadra con keys" }
  }

  /**
   * Las `k` cartas más parecidas a la huella `query` (coseno, 0–1 aprox.), de más a menos.
   * Las versiones con el mismo dibujo (`rep`) cuentan como una sola: la normal, con la mejor nota del grupo.
   */
  fun top(query: FloatArray, k: Int = 3, kind: Int = 0): List<Pair<String, Float>> {
    var n = 0f
    for (x in query) n += x * x
    val inv = if (n > 0f) 1f / sqrt(n) else 0f
    val byGroup = HashMap<Int, Float>()
    for (r in keys.indices) {
      // Cada vista solo se compara con las huellas hechas con su mismo recorte
      if ((this.kind?.get(r) ?: 0) != kind) continue
      var dot = 0f
      val off = r * dim
      for (i in 0 until dim) dot += query[i] * rows[off + i]
      val score = dot * inv / 127f
      val g = rep?.get(r) ?: r
      if (score > (byGroup[g] ?: Float.NEGATIVE_INFINITY)) byGroup[g] = score
    }
    return byGroup.entries.sortedByDescending { it.value }.take(k).map { keys[it.key] to it.value }
  }

  /** Hay alguna huella de campo de batalla (índices antiguos no las tienen). */
  val hasBattlefields: Boolean get() = kind?.any { it == 1 } == true

  companion object {
    /** Nota mínima para que la vista de campo de batalla se imponga a la de carta normal. */
    const val BF_MIN = 0.58f

    /**
     * Una carta de pie puede ser normal o un campo de batalla girado: se miran las dos vistas y gana la de
     * campo de batalla solo si llega al mínimo y se parece más que la normal.
     */
    fun choose(normal: List<Pair<String, Float>>, bf: List<Pair<String, Float>>, min: Float = BF_MIN): List<Pair<String, Float>> {
      val b = bf.firstOrNull()?.second ?: return normal
      val n = normal.firstOrNull()?.second ?: Float.NEGATIVE_INFINITY
      return if (b >= min && b > n) bf else normal
    }

    fun load(assets: AssetManager): ArtIndex {
      val meta = JSONObject(assets.open("scan/index.json").bufferedReader().use { it.readText() })
      val keysJson = meta.getJSONArray("keys")
      val keys = List(keysJson.length()) { keysJson.getString(it) }
      val artJson = meta.getJSONArray("art")
      val art = FloatArray(4) { artJson.getDouble(it).toFloat() }
      val rows = assets.open("scan/index.bin").use { it.readBytes() }
      val cardJson = meta.optJSONArray("card")
      val card = if (cardJson != null) IntArray(2) { cardJson.getInt(it) } else intArrayOf(240, 336)
      val repJson = meta.optJSONArray("rep")
      val rep = if (repJson != null && repJson.length() == keys.size) IntArray(keys.size) { repJson.getInt(it) } else null
      val kindJson = meta.optJSONArray("kind")
      val kind = if (kindJson != null && kindJson.length() == keys.size) IntArray(keys.size) { kindJson.getInt(it) } else null
      val bfCardJson = meta.optJSONArray("bfCard")
      val bfCard = if (bfCardJson != null) IntArray(2) { bfCardJson.getInt(it) } else intArrayOf(336, 240)
      val bfArtJson = meta.optJSONArray("bfArt")
      val bfArt = if (bfArtJson != null) FloatArray(4) { bfArtJson.getDouble(it).toFloat() } else floatArrayOf(0.40f, 0.20f, 0.95f, 0.70f)
      return ArtIndex(keys, meta.getInt("dim"), rows, art, card, rep, kind, bfCard, bfArt)
    }
  }
}
