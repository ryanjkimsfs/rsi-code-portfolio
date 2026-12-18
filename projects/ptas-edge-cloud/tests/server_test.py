import io
import unittest
from unittest.mock import patch
from fastapi import HTTPException, UploadFile
from PIL import Image
from server import main


class ServerTests(unittest.TestCase):
    def test_bad_data(self):
        for raw, status in [(b"bad",400),(b"x"*(main.MAX_BYTES+1),413)]:
            with self.assertRaises(HTTPException) as err:
                main.infer(UploadFile(io.BytesIO(raw)))
            self.assertEqual(err.exception.status_code,status)

    def test_valid_frame(self):
        b = io.BytesIO()
        Image.new("RGB",(80,100)).save(b,"JPEG")
        b.seek(0)
        with patch.object(main,"predict",return_value=[]):
            out = main.infer(UploadFile(b))
        self.assertEqual(out["detections"],[])
        self.assertGreaterEqual(out["inference_ms"],0)
