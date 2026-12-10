"""Pruebas del índice de huellas del escáner (fase B). python -m unittest scripts/test_scan_index.py"""
import sys, unittest
from pathlib import Path
sys.path.insert(0, str(Path(__file__).parent))
from PIL import Image
from scan_index import art_region, art_regions, bf_region, quantize, twin_reps


class ScanIndexTest(unittest.TestCase):
    def test_apaisada_se_pone_de_pie(self):
        out = art_region(Image.new("RGB", (880, 630)))
        self.assertGreater(out.height, 0)
        # Recorte de una carta de pie: la ilustración de una carta 630×880
        ref = art_region(Image.new("RGB", (630, 880)))
        self.assertEqual(out.size, ref.size)

    def test_recorte_de_la_ilustracion(self):
        img = Image.new("RGB", (630, 880), (0, 0, 255))
        img.paste((255, 0, 0), (0, 0, 630, 440))
        r, g, b = art_region(img).resize((1, 1)).getpixel((0, 0))
        self.assertGreater(r, 200)
        self.assertLess(b, 60)

    def test_el_recorte_no_depende_del_tamano_de_la_foto(self):
        # Móvil y PC reducen la carta al mismo tamaño antes de recortar: misma nitidez en los dos
        self.assertEqual(art_region(Image.new("RGB", (630, 880))).size, art_region(Image.new("RGB", (300, 420))).size)

    def test_quantize_normaliza(self):
        self.assertEqual(list(quantize([3, 4])), [76, 102])

    def test_quantize_es_int8_con_signo(self):
        self.assertEqual(list(quantize([-1, 0])), [256 - 127, 0])


    def test_gemelos_de_dibujo_van_a_la_normal(self):
        keys = ["OGN-P001", "OGN-001*", "OGN-001", "OGN-002"]
        sim = [[1, .97, .96, .2], [.97, 1, .98, .2], [.96, .98, 1, .2], [.2, .2, .2, 1]]
        self.assertEqual(twin_reps(keys, sim), [2, 2, 2, 3])

    def test_parecidos_de_distinto_numero_no_se_juntan(self):
        # 0.85 basta si comparten número (promo con sello), no si son cartas distintas
        keys = ["UNL-087", "UNL-P087", "OGN-287", "RAD-160"]
        sim = [[1, .85, .1, .1], [.85, 1, .1, .1], [.1, .1, 1, .85], [.1, .1, .85, 1]]
        self.assertEqual(twin_reps(keys, sim), [0, 0, 2, 3])


    def test_reimpresiones_de_otra_expansion_no_se_juntan(self):
        # Mismo dibujo en dos expansiones: sin código no se sabe cuál es, así que compiten (y no entra ninguna)
        keys = ["VEN-R04", "UNL-R04", "UNL-R04C"]
        sim = [[1, .97, .97], [.97, 1, .97], [.97, .97, 1]]
        self.assertEqual(twin_reps(keys, sim), [0, 1, 1])


    def test_campo_de_batalla_en_los_dos_sentidos_con_su_recorte(self):
        # Puede estar de una forma o del revés: se guardan las dos, con el recorte de campo de batalla (tipo 1)
        img = Image.new("RGB", (880, 630), (0, 0, 255))
        img.paste((255, 0, 0), (0, 0, 880, 315))  # mitad de arriba roja
        (ka, a), (kb, b) = art_regions(img)
        self.assertEqual((ka, kb), (1, 1))
        self.assertEqual(a.size, bf_region(Image.new("RGB", (880, 630))).size)
        self.assertGreater(a.width, a.height)
        self.assertNotEqual(a.resize((1, 1)).getpixel((0, 0)), b.resize((1, 1)).getpixel((0, 0)))
        [(kind, _)] = art_regions(Image.new("RGB", (630, 880)))
        self.assertEqual(kind, 0)

    def test_no_se_juntan_huellas_de_distinto_tipo(self):
        keys = ["OGN-001", "OGN-281"]
        sim = [[1, .99], [.99, 1]]
        self.assertEqual(twin_reps(keys, sim, kinds=[0, 1]), [0, 1])

    def test_la_misma_carta_en_dos_sentidos_cuenta_como_una(self):
        keys = ["OGN-281", "OGN-281", "OGN-282"]
        sim = [[1, .1, .1], [.1, 1, .1], [.1, .1, 1]]
        self.assertEqual(twin_reps(keys, sim), [0, 0, 2])


if __name__ == "__main__":
    unittest.main()
