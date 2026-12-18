"""Offline importer contracts and reconciliation against the recovered source."""
import copy
import hashlib
import importlib.util
import json
from pathlib import Path
import struct
import sys
import unittest
import zlib

ROOT = Path(__file__).resolve().parents[1]
sys.dont_write_bytecode = True
spec = importlib.util.spec_from_file_location("import_onnuri", ROOT / "scripts/import_onnuri.py")
imp = importlib.util.module_from_spec(spec)
spec.loader.exec_module(imp)


def archive_entry(name, raw):
    encoded = name.encode()
    compressed = zlib.compress(raw)[2:-4]
    return struct.pack("<IHHHHHIIIHH", 0x04034B50, 20, 0, 8, 0, 0,
                       zlib.crc32(raw), len(compressed), len(raw), len(encoded), 0) + encoded + compressed


def store(name="(주)한빛", **changes):
    row = dict(store_id="s_0000001", market_id="incoming", name=name,
               source_market_name="시장", region="서울", products=None,
               paper_voucher="Y", digital_voucher="N", registration_year="2026",
               address=None, latitude=None, longitude=None, match_status="region_name_exact",
               identical_source_rows=1, source_row=1)
    row.update(changes)
    return row


class ImportContracts(unittest.TestCase):
    def test_local_headers_verify_crc_and_recover_before_truncation(self):
        first = archive_entry("stores.json", b"[]")
        entries, report = imp.read_local_headers(first + archive_entry("by_market/x.json", b"[]")[:-1])
        self.assertEqual(entries, {"stores.json": b"[]"})
        self.assertEqual(report["errors"][0]["file"], "by_market/x.json")
        broken = bytearray(first)
        broken[14] ^= 1
        entries, report = imp.read_local_headers(bytes(broken))
        self.assertFalse(entries)
        self.assertIn("CRC", report["errors"][0]["reason"])

    def test_corporate_variants_only_and_market_scoping(self):
        self.assertEqual(imp.normalized_name("㈜ 한빛"), imp.normalized_name("한빛 주식회사"))
        self.assertNotEqual(imp.normalized_name("한빛수산"), imp.normalized_name("한빛"))
        curated = [dict(id="curated", marketId="kr-test", name="한빛", products=["김"], phone="02-123-4567")]
        before = copy.deepcopy(curated)
        listings = imp.reconcile([store()], {"incoming": "kr-test"}, curated)
        self.assertEqual(listings[0]["curatedId"], "curated")
        self.assertEqual(curated, before)
        other = imp.reconcile([store()], {"incoming": "kr-other"}, curated)
        self.assertIsNone(other[0]["curatedId"])

    def test_ambiguity_remains_separate_and_ids_ignore_source_order(self):
        rows = [store(), store(products="생선", source_row=2, store_id="s_2")]
        curated = [dict(id="curated", marketId="kr-test", name="한빛")]
        listings = imp.reconcile(rows, {"incoming": "kr-test"}, curated)
        self.assertTrue(all(row["curatedId"] is None and row["matchReview"] == "ambiguous-name" for row in listings))
        shifted = [dict(row, source_row=100 + i, store_id=f"changed-{i}") for i, row in enumerate(reversed(rows))]
        self.assertEqual({row["id"] for row in listings}, {row["id"] for row in imp.reconcile(shifted, {"incoming": "kr-test"}, curated)})
        duplicate_curated = curated + [dict(curated[0], id="other")]
        self.assertIsNone(imp.reconcile([store()], {"incoming": "kr-test"}, duplicate_curated)[0]["curatedId"])

    def test_exact_rows_are_counted_once_with_all_provenance(self):
        rows = [store(), store(source_row=3, store_id="s_3")]
        listing, = imp.reconcile(rows, {"incoming": "kr-test"}, [])
        self.assertEqual(listing["sourceRows"], [1, 3])
        self.assertIsNone(listing["productsRaw"])
        self.assertEqual(imp.category_for(None), "other")
        self.assertEqual(imp.category_for("해피농산"), "other")
        self.assertEqual(imp.category_for("수산물"), "seafood")

    def test_generated_counts_and_raw_row_conservation(self):
        data = ROOT / "assets/data"
        summary = json.loads((data / "onnuri-summary.json").read_text())
        catalog = json.loads((data / "onnuri-catalog.json").read_text())
        raw = json.loads((data / "onnuri-raw.json").read_text())
        self.assertEqual(summary["totals"]["rawRowCount"], 71477)
        self.assertEqual(summary["totals"]["uniqueListingCount"], 70915)
        self.assertEqual(summary["totals"]["exactDuplicateExcess"], 562)
        self.assertEqual(len(summary["markets"]), 926)
        self.assertEqual(len(raw["rows"]), 225803)
        self.assertEqual(len(raw["review"]), 154326)
        cols = {name: i for i, name in enumerate(catalog["columns"])}
        rows = catalog["rows"]
        self.assertEqual(len(rows), 70915)
        self.assertEqual(len({row[cols["id"]] for row in rows}), len(rows))
        linked_rows = [n for row in rows for n in row[cols["sourceRows"]]]
        review_rows = [row[0] for row in raw["review"]]
        self.assertEqual(len(set(linked_rows)), 71477)
        self.assertEqual(sorted(linked_rows + review_rows), list(range(1, 225804)))
        fields = ["name", "sourceMarketName", "region", "productsRaw", "paperVoucher", "digitalVoucher", "registrationYear"]
        for row in rows:
            expected = [row[cols[field]] or "" for field in fields]
            for number in row[cols["sourceRows"]]:
                self.assertEqual(raw["rows"][number - 1], expected)
        self.assertEqual(zlib.decompress((data / "onnuri-catalog.json.gz").read_bytes(), 31), (data / "onnuri-catalog.json").read_bytes())
        report = json.loads((data / "onnuri-reconciliation.json").read_text())
        self.assertEqual(report["marketRawSha256"], json.loads((data / "markets.json").read_text())["rawSha256"])
        self.assertEqual(report["canonicalMarketCount"], 1394)
        self.assertEqual(report["curatedVendorCount"], 1700)
        for name, digest in report["preservedInputSha256"].items():
            self.assertEqual(hashlib.sha256((data / name).read_bytes()).hexdigest(), digest, "Existing input changed: " + name)
        packed_ids = []
        market_cols = {name: i for i, name in enumerate(summary["marketColumns"])}
        for counts in summary["markets"]:
            market_id = counts[0]
            pack = json.loads((data / "onnuri-markets" / (market_id + ".json")).read_text())
            self.assertEqual(pack["marketId"], market_id)
            self.assertEqual(len(pack["rows"]), counts[market_cols["uniqueListingCount"]])
            packed_ids.extend(row[cols["id"]] for row in pack["rows"])
            self.assertEqual(sum(len(row[cols["sourceRows"]]) for row in pack["rows"]), counts[market_cols["rawRowCount"]])
            self.assertEqual(counts[market_cols["combinedListingCount"]], counts[market_cols["curatedVendorCount"]] + counts[market_cols["newListingCount"]])
        self.assertEqual(sorted(packed_ids), sorted(row[cols["id"]] for row in rows))


if __name__ == "__main__":
    unittest.main()
