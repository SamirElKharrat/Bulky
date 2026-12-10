package app.bulksort.mobile

import org.junit.Assert.assertEquals
import org.junit.Test

class ArtIndexTwinTest {
  // A y A* tienen el mismo dibujo (representante: A); B es otra carta
  private val index = ArtIndex(listOf("A", "A*", "B"), 2, byteArrayOf(127, 0, 120, 10, 0, 127), rep = intArrayOf(0, 0, 2))

  @Test fun top_cuenta_los_gemelos_como_una_sola_opcion() {
    val top = index.top(floatArrayOf(1f, 0.05f), 3)
    assertEquals(listOf("A", "B"), top.map { it.first })
  }
}
