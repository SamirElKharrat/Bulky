package app.bulksort.mobile

import org.junit.Assert.assertEquals
import org.junit.Test

class ArtIndexTest {
  // Tres cartas de 2 números: la 2.ª es (0, 1)
  private val index = ArtIndex(listOf("A", "B", "C"), 2, byteArrayOf(127, 0, 0, 127, 90, 90))

  @Test fun top_ordena_por_parecido() {
    val top = index.top(floatArrayOf(0f, 1f), 3)
    assertEquals(listOf("B", "C", "A"), top.map { it.first })
    assertEquals(1f, top[0].second, 0.01f)
  }

  @Test fun top_normaliza_la_consulta() {
    val a = index.top(floatArrayOf(0f, 1f), 3).map { it.second }
    val b = index.top(floatArrayOf(0f, 5f), 3).map { it.second }
    for (i in a.indices) assertEquals(a[i], b[i], 0.001f)
  }

  @Test fun top_devuelve_como_mucho_k() {
    assertEquals(2, index.top(floatArrayOf(1f, 0f), 2).size)
  }

  @Test(expected = IllegalArgumentException::class)
  fun un_indice_incompleto_no_se_acepta() {
    ArtIndex(listOf("A", "B"), 2, byteArrayOf(127, 0, 0))
  }
}
