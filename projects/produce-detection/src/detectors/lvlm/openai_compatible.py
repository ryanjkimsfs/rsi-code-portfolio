"""OpenAI-compatible LVLM adapter.

Covers three cases with one class, chosen by `params` in models.yaml:
  * Closed GPT (GPT 5.5, GPT 5.4 mini):  api_key_env: OPENAI_API_KEY, default URL
  * Open gpt-oss-120b / Gemma served locally: base_url_env pointing at your
    vLLM / Ollama / TGI OpenAI-compatible endpoint.

Both use the Chat Completions image-input format.
"""

from __future__ import annotations

import os
from typing import Optional

from ...config import load_dotenv
from .base_lvlm import BaseLVLM, encode_image_data_url


class OpenAICompatibleLVLM(BaseLVLM):
    def __init__(self, name, params=None, prompt_file=None):
        super().__init__(name, params, prompt_file)
        self._client = None

    def _client_or_load(self):
        if self._client is None:
            load_dotenv()
            from openai import OpenAI  # optional dependency

            base_url: Optional[str] = None
            if self.params.get("base_url_env"):
                base_url = os.environ.get(self.params["base_url_env"]) or None
            api_key = os.environ.get(self.params.get("api_key_env", "OPENAI_API_KEY"))
            self._client = OpenAI(api_key=api_key, base_url=base_url)
        return self._client

    @staticmethod
    def _img(path):
        return {"type": "image_url",
                "image_url": {"url": encode_image_data_url(path)}}

    def _generate(self, image_path, prompt, examples=None) -> str:
        client = self._client_or_load()
        content = []
        if examples:
            content.append({"type": "text", "text": (
                "Here are labeled examples of the target produce classes. "
                "Study them, then detect in the FINAL image.")})
            for i, (ex_path, ex_text) in enumerate(examples, 1):
                content.append({"type": "text", "text": f"Example {i}:"})
                content.append(self._img(ex_path))
                content.append({"type": "text", "text": ex_text})
            content.append({"type": "text", "text": "Now detect in THIS image:"})
        content.append(self._img(image_path))
        content.append({"type": "text", "text": prompt})
        kwargs = {
            "model": self.params["model"],
            "messages": [{"role": "user", "content": content}],
        }
        # Only send temperature when explicitly configured. GPT-5 reasoning
        # models (e.g. gpt-5.5) reject any value other than the default 1, so by
        # default we omit it and let the API use the model's default.
        if "temperature" in self.params:
            kwargs["temperature"] = self.params["temperature"]
        resp = client.chat.completions.create(**kwargs)
        return resp.choices[0].message.content or ""
