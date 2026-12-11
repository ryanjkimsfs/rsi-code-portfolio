"""Gemini adapter (Gemini 3.1 Pro, Gemini 3.5 Flash) via google-genai.

Console: https://aistudio.google.com/prompts/new_chat

Coordinate note (handled in models.yaml, not here): Gemini returns `box_2d`
as [ymin, xmin, ymax, xmax] normalized to 0-1000, hence
`coord_order: yxyx` and `coord_norm: thousand`. The parser converts to pixels.
"""

from __future__ import annotations

import os

from ...config import load_dotenv
from .base_lvlm import BaseLVLM


class GeminiLVLM(BaseLVLM):
    def __init__(self, name, params=None, prompt_file=None):
        super().__init__(name, params, prompt_file)
        self._client = None

    def _client_or_load(self):
        if self._client is None:
            load_dotenv()
            from google import genai  # optional dependency: google-genai
            from google.genai import types

            api_key = os.environ.get(self.params.get("api_key_env", "GOOGLE_API_KEY"))
            # Request timeout so a stalled call fails (and is retried) instead of
            # hanging forever — a single hang otherwise freezes a low-worker run.
            # Default is generous for slow thinking models (Gemma); fast models
            # set a shorter params.timeout_s for quick hang recovery.
            timeout_ms = int(float(self.params.get("timeout_s", 240)) * 1000)
            self._client = genai.Client(
                api_key=api_key,
                http_options=types.HttpOptions(timeout=timeout_ms),
            )
        return self._client

    @staticmethod
    def _image_part(path):
        from google.genai import types
        mime = "image/png" if str(path).lower().endswith(".png") else "image/jpeg"
        return types.Part.from_bytes(data=open(path, "rb").read(), mime_type=mime)

    def _generate(self, image_path, prompt, examples=None) -> str:
        client = self._client_or_load()
        contents = []
        if examples:
            contents.append(
                "Here are labeled examples of the target produce classes. "
                "Study them, then detect in the FINAL image.")
            for i, (ex_path, ex_text) in enumerate(examples, 1):
                contents.append(f"Example {i}:")
                contents.append(self._image_part(ex_path))
                contents.append(ex_text)
            contents.append("Now detect the target produce in THIS image:")
        contents.append(self._image_part(image_path))
        contents.append(prompt)
        resp = client.models.generate_content(
            model=self.params["model"], contents=contents,
        )
        return resp.text or ""
