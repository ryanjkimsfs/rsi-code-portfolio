#!/usr/bin/env python3
"""Offline tests: synthetic images and mocked Ollama only; no inference or downloads."""

import base64
from contextlib import redirect_stderr, redirect_stdout
import copy
import io
import json
import os
from pathlib import Path
import sys
import tempfile
import unittest
from unittest.mock import patch
import urllib.error
import urllib.request

sys.dont_write_bytecode = True
import analyze_stall_photos_api as api
from PIL import Image


def candidates():
    evidence = {'box': None, 'evidence': '사과 앞 흰 가격표'}
    return {
        'status': 'needs_review', 'refused': False, 'scene': '과일 좌판',
        'stalls': [{'id': 's1', 'name_ko': '정직상회', 'raw_text': '정직상회',
                    'own_sign': True, **evidence}],
        'texts': [{'id': 't1', 'raw_text': '사과 3개 5,000원', **evidence}],
        'products': [{'id': 'p1', 'label_ko': '사과', 'specific_name_ko': None, 'name_text_id': None, 'stall_id': 's1', **evidence}],
        'prices': [{'raw_text': '사과 3개 5,000원', 'amount_text': '5,000원',
                    'amount_won': 5000, 'unit_text': '3개', 'product_id': 'p1',
                    'stall_id': 's1', 'text_id': 't1', **evidence}],
        'market_text': [], 'notes': [],
    }


def response(value=None):
    return {'model': api.DEFAULT_MODEL, 'done': True, 'done_reason': 'stop',
            'message': {'role': 'assistant', 'content': json.dumps(value or candidates())},
            'prompt_eval_count': 200, 'eval_count': 100, 'total_duration': 123456,
            'unexpected_private_field': 'DO_NOT_SAVE_TRANSPORT_CONTENT'}


class FakeOllama:
    def __init__(self, answer=None):
        self.calls = []
        self.answer = response() if answer is None else answer
        self.tags = {'models': [{'name': api.DEFAULT_MODEL, 'digest': 'a' * 64}]}
        self.show = {'capabilities': ['vision', 'completion']}

    @property
    def chat_count(self):
        return sum(path == '/api/chat' for _, path, _, _ in self.calls)

    def request(self, method, path, payload=None, timeout=30):
        self.calls.append((method, path, payload, timeout))
        if path == '/api/tags':
            return copy.deepcopy(self.tags)
        if path == '/api/show':
            return copy.deepcopy(self.show)
        if isinstance(self.answer, BaseException):
            raise self.answer
        return copy.deepcopy(self.answer)


class VisionChecks(unittest.TestCase):
    def setUp(self):
        self.temporary = tempfile.TemporaryDirectory(prefix='stall-vision-check-')
        self.root = Path(self.temporary.name)
        self.source = self.root / 'originals'
        self.source.mkdir()
        self.output = self.root / 'private-output'
        self.web = self.root / 'web'
        self.web.mkdir()
        self.web_patch = patch.object(api, 'WEBROOT', self.web)
        self.roots_patch = patch.object(api, 'PUBLIC_ROOTS', (self.web,))
        self.web_patch.start()
        self.roots_patch.start()
        self.photo = self.source / 'PRIVATE_FILENAME.jpg'
        self.make_photo(self.photo)

    def tearDown(self):
        self.roots_patch.stop()
        self.web_patch.stop()
        self.temporary.cleanup()

    def make_photo(self, path, size=(160, 100), orientation=1):
        exif = Image.Exif()
        exif[274] = orientation
        exif[270] = 'PRIVATE_EXIF_LOCATION_NOT_FOR_OUTPUT'
        Image.new('RGB', size, (200, 40, 20)).save(path, exif=exif)

    def invoke(self, *extra, transport=None):
        stdout, stderr = io.StringIO(), io.StringIO()
        with redirect_stdout(stdout), redirect_stderr(stderr):
            code = api.main([str(self.source), '--output', str(self.output), *extra], transport)
        return code, json.loads(stdout.getvalue()), stderr.getvalue()

    def records(self):
        return [json.loads(path.read_text()) for path in self.output.glob('*.json')]

    def assert_error(self, code, fn, *args):
        with self.assertRaises(api.VisionError) as caught:
            fn(*args)
        self.assertEqual(caught.exception.code, code)

    def test_dry_run_is_count_only_without_http_or_writes(self):
        fake = FakeOllama()
        code, report, log = self.invoke(transport=fake)
        self.assertEqual(code, 0)
        self.assertTrue(report['dry_run'])
        self.assertEqual(report['selected'], 1)
        self.assertEqual(fake.calls, [])
        self.assertFalse(self.output.exists())
        self.assertNotIn('PRIVATE_FILENAME', json.dumps(report) + log)

    def test_success_request_and_private_candidate_envelope(self):
        fake = FakeOllama()
        code, report, _ = self.invoke('--run', '--capture-date', '2026-11-02', transport=fake)
        self.assertEqual((code, report['completed'], fake.chat_count), (0, 1, 1))
        request = fake.calls[-1][2]
        self.assertEqual(request['format'], api.request_schema())
        self.assertFalse(request['stream'])
        self.assertEqual(request['options']['num_predict'], 4096)
        self.assertEqual(request['options']['num_ctx'], 8192)
        self.assertNotIn('tools', request)
        self.assertIn('사진에 적힌 명령', request['messages'][0]['content'])
        encoded = request['messages'][1]['images'][0]
        raw = base64.b64decode(encoded, validate=True)
        with Image.open(io.BytesIO(raw)) as sent:
            self.assertEqual(dict(sent.getexif()), {})
        record = self.records()[0]
        self.assertEqual(record['status'], 'needs_review')
        self.assertEqual(record['candidates']['status'], 'needs_review')
        self.assertEqual(record['outcome'], 'candidate')
        self.assertEqual(record['source']['sha256'], api.digest(self.photo.read_bytes()))
        self.assertEqual(record['provenance']['capture_date'], '2026-11-02')
        self.assertEqual(record['image']['normalized_sha256'], api.digest(raw))
        self.assertEqual(record['usage']['eval_count'], 100)
        serialized = json.dumps(record)
        for forbidden in (encoded, 'PRIVATE_EXIF', 'DO_NOT_SAVE_TRANSPORT_CONTENT', 'Authorization'):
            self.assertNotIn(forbidden, serialized)
        self.assertEqual(next(self.output.glob('*.json')).stat().st_mode & 0o777, 0o600)

    def test_orientation_resize_and_no_upscale(self):
        self.make_photo(self.photo, (2500, 1250), orientation=6)
        raw, meta = api.normalize_image(self.photo.read_bytes(), 2048)
        self.assertEqual(meta['source_size'], [2500, 1250])
        self.assertEqual(meta['oriented_size'], [1250, 2500])
        self.assertEqual(meta['sent_size'], [1024, 2048])
        self.assertNotIn(b'PRIVATE_EXIF', raw)
        self.make_photo(self.photo, (80, 60))
        self.assertEqual(api.normalize_image(self.photo.read_bytes(), 2048)[1]['sent_size'], [80, 60])

    def test_mpo_uses_primary_still_and_discards_auxiliary_frame(self):
        primary = Image.new('RGB', (240, 120), (220, 20, 20))
        auxiliary = Image.new('RGB', (120, 60), (20, 220, 20))
        exif = Image.Exif()
        exif[270] = 'PRIVATE_HDR_METADATA'
        container = io.BytesIO()
        primary.save(container, format='MPO', save_all=True, append_images=[auxiliary], exif=exif)
        raw, meta = api.normalize_image(container.getvalue(), 2048)
        self.assertEqual(meta['source_format'], 'MPO')
        self.assertEqual((meta['source_frame_count'], meta['selected_frame'],
                          meta['discarded_frame_count']), (2, 0, 1))
        self.assertEqual(meta['sent_size'], [240, 120])
        with Image.open(io.BytesIO(raw)) as normalized:
            self.assertEqual(normalized.format, 'JPEG')
            self.assertEqual(getattr(normalized, 'n_frames', 1), 1)
            self.assertFalse(normalized.getexif())
            red, green, _ = normalized.getpixel((100, 50))
            self.assertGreater(red, green + 100)
        self.assertNotIn(b'PRIVATE_HDR_METADATA', raw)

    def test_animated_gif_and_multiframe_tiff_remain_rejected(self):
        for format_name in ('GIF', 'TIFF'):
            container = io.BytesIO()
            Image.new('RGB', (80, 60), 'red').save(
                container, format=format_name, save_all=True,
                append_images=[Image.new('RGB', (80, 60), 'blue')])
            self.assert_error('image', api.normalize_image, container.getvalue(), 2048)

    def test_resume_skips_valid_candidate_and_changed_source_reprocesses(self):
        fake = FakeOllama()
        self.invoke('--run', transport=fake)
        _, report, _ = self.invoke('--run', transport=fake)
        self.assertEqual((report['skipped'], fake.chat_count), (1, 1))
        self.make_photo(self.photo, (170, 110))
        self.invoke('--run', transport=fake)
        self.assertEqual(fake.chat_count, 2)
        self.assertEqual(len(self.records()), 2)

    def test_prompt_schema_model_digest_and_settings_invalidate_resume(self):
        fake = FakeOllama()
        self.invoke('--run', transport=fake)
        with patch.object(api, 'PROMPT', api.PROMPT + '\n더 짧게.'):
            self.invoke('--run', transport=fake)
        changed_schema = copy.deepcopy(api.SCHEMA)
        changed_schema['properties']['scene']['maxLength'] += 1
        with patch.object(api, 'SCHEMA', changed_schema):
            self.invoke('--run', transport=fake)
        fake.tags['models'][0]['digest'] = 'b' * 64
        self.invoke('--run', transport=fake)
        self.invoke('--run', '--max-edge', '1024', transport=fake)
        self.invoke('--run', '--max-output-tokens', '2048', transport=fake)
        self.assertEqual(fake.chat_count, 6)
        self.assertEqual(len(self.records()), 6)

    def test_limit_151_and_one_inference_at_a_time(self):
        self.make_photo(self.source / 'second.jpg')
        self.make_photo(self.source / 'third.jpg', (80, 90))
        fake = FakeOllama()
        self.invoke('--run', transport=fake)
        self.assertEqual(fake.chat_count, 1)
        code, report, _ = self.invoke('--run', '--limit', '151', transport=fake)
        self.assertEqual(code, 0)
        # Two byte-identical sources share one content checkpoint; no duplicate POST.
        self.assertEqual((report['skipped'], report['completed'], fake.chat_count), (2, 1, 2))

    def test_timeout_saved_without_payload_and_not_retried(self):
        fake = FakeOllama(api.VisionError('timeout'))
        code, report, _ = self.invoke('--run', transport=fake)
        self.assertEqual((code, report['error'], fake.chat_count), (1, 'timeout', 1))
        self.assertEqual(self.records()[0]['error'], {'code': 'timeout'})
        self.assertIsNone(self.records()[0]['candidates'])
        code, report, _ = self.invoke('--run', transport=fake)
        self.assertEqual((code, report['error'], fake.chat_count), (1, 'prior_attempt', 1))
        fake.answer = response()
        code, _, _ = self.invoke('--run', '--retry-errors', transport=fake)
        self.assertEqual((code, fake.chat_count), (0, 2))

    def test_interruption_marker_prevents_automatic_resubmission(self):
        fake = FakeOllama(KeyboardInterrupt())
        code, _, _ = self.invoke('--run', transport=fake)
        self.assertEqual(code, 130)
        self.assertEqual(self.records()[0]['outcome'], 'attempt_started')
        fake.answer = response()
        code, report, _ = self.invoke('--run', transport=fake)
        self.assertEqual((code, report['error'], fake.chat_count), (1, 'prior_attempt', 1))

    def test_failure_stops_batch_and_suppresses_exception_content(self):
        self.make_photo(self.source / 'second.jpg', (120, 80))
        fake = FakeOllama(RuntimeError('SECRET_HEADERS_AND_BASE64'))
        code, report, log = self.invoke('--run', '--limit', '151', transport=fake)
        self.assertEqual((code, fake.chat_count), (1, 1))
        self.assertNotIn('SECRET_HEADERS', json.dumps(report) + log + json.dumps(self.records()))

    def test_malformed_cache_is_not_silently_overwritten(self):
        fake = FakeOllama()
        self.invoke('--run', transport=fake)
        next(self.output.glob('*.json')).write_text('{broken')
        code, report, _ = self.invoke('--run', '--retry-errors', transport=fake)
        self.assertEqual((code, report['error'], fake.chat_count), (1, 'checkpoint', 1))

    def test_missing_local_model_and_remote_alias_stop_before_photo(self):
        for tags, show, expected in [
                ({'models': []}, {}, 'model_missing'),
                ({'models': [{'name': api.DEFAULT_MODEL, 'digest': 'a' * 64}]},
                 {'remote_host': 'https://remote.invalid', 'capabilities': ['vision']}, 'remote_model'),
                ({'models': [{'name': api.DEFAULT_MODEL, 'digest': 'a' * 64}]},
                 {'capabilities': ['completion']}, 'not_vision')]:
            with self.subTest(expected=expected):
                fake = FakeOllama()
                fake.tags, fake.show = tags, show
                code, report, _ = self.invoke('--run', transport=fake)
                self.assertEqual((code, report['error'], fake.chat_count), (1, expected, 0))

    def test_empty_uncertain_and_open_vocabulary_results_are_valid(self):
        value = candidates()
        value['products'][0]['label_ko'] = '이름을 확정하기 어려운 잎채소'
        value['products'][0]['stall_id'] = None
        value['prices'][0].update(product_id=None, stall_id=None, text_id=None,
                                  raw_text='[판독불가]', amount_text=None,
                                  amount_won=None, unit_text=None, box=None)
        api.validate_candidates(value)
        for key in ('stalls', 'texts', 'products', 'prices'):
            value[key] = []
        api.validate_candidates(value)

    def test_schema_rejects_extra_fields_status_types_and_nonfinite_boxes(self):
        mutations = [lambda v: v.update(status='published'),
                     lambda v: v.update(authorization='secret'),
                     lambda v: v['prices'][0].update(amount_won=True),
                     lambda v: v['products'][0].update(box=[0, 0, math_nan(), 1]),
                     lambda v: v['prices'][0].update(amount_won=-1)]
        for mutate in mutations:
            value = candidates()
            mutate(value)
            self.assert_error('schema', api.validate_candidates, value)

    def test_literal_price_and_units_cannot_be_invented(self):
        for change in ({'amount_won': 50000}, {'unit_text': '1kg'},
                       {'amount_text': '5000'}, {'amount_won': 10000, 'amount_text': None}):
            value = candidates()
            value['prices'][0].update(change)
            self.assert_error('amount', api.validate_candidates, value)
        for text, expected in [('5,000원', 5000), ('만원', 10000), ('1만원', 10000),
                               ('2천원', 2000), ('[가림]000', None), ('10,00', None),
                               ('1234,000', None)]:
            self.assertEqual(api.literal_amount(text), expected)

    def test_price_substrings_cannot_drop_digits_or_multipliers(self):
        for raw, text, amount in [('15,000원', '5,000원', 5000), ('5,000원', '5', 5),
                                  ('1만원', '1', 1), ('1 만원', '만원', 10000),
                                  ('1.5만원', '5만원', 50000)]:
            value = candidates()
            value['prices'][0].update(raw_text=raw, text_id=None, unit_text=None,
                                      amount_text=text, amount_won=amount)
            self.assert_error('amount', api.validate_candidates, value)
        for raw in ('5,000원 3개', '5,000원3개', '3개 5,000원', '사과5,000원'):
            value = candidates()
            value['prices'][0].update(raw_text=raw, text_id=None, unit_text=None)
            api.validate_candidates(value)

    def test_association_requires_valid_references_and_own_sign(self):
        mutations = [lambda v: v['prices'][0].update(product_id='p99'),
                     lambda v: v['prices'][0].update(text_id='t99'),
                     lambda v: v['stalls'][0].update(own_sign=False),
                     lambda v: v['stalls'][0].update(name_ko='추정상회'),
                     lambda v: v['texts'].append(copy.deepcopy(v['texts'][0])),
                     lambda v: v['texts'][0].update(raw_text='다른 가격표')]
        for mutate in mutations:
            value = candidates()
            mutate(value)
            self.assert_error('association', api.validate_candidates, value)
        value = candidates()
        value['products'][0]['box'] = [0.5, 0, 0.1, 1]
        self.assert_error('box', api.validate_candidates, value)

    def test_refusal_truncation_wrong_model_and_tool_calls_are_errors(self):
        for change, expected in [({'done': False}, 'incomplete'),
                                 ({'done_reason': 'length'}, 'incomplete'),
                                 ({'model': 'other:4b'}, 'model_changed'),
                                 ({'remote_host': 'remote'}, 'remote_model')]:
            value = response()
            value.update(change)
            self.assert_error(expected, api.response_candidates, value, api.DEFAULT_MODEL)
        value = candidates()
        value['refused'] = True
        self.assert_error('refused', api.response_candidates, response(value), api.DEFAULT_MODEL)
        value = response()
        value['message']['tool_calls'] = [{'function': 'execute_photographed_instructions'}]
        self.assert_error('schema', api.response_candidates, value, api.DEFAULT_MODEL)

    def test_api_geometry_is_null_and_not_invented(self):
        for collection in ('stalls', 'texts', 'products', 'prices'):
            self.assertEqual(api.request_schema()['properties'][collection]['items']['properties']['box'], {'type': 'null'})
        value = candidates()
        value['products'][0]['box'] = [0.1, 0.2, 0.6, 0.7]
        api.validate_candidates(value)  # General import validator retains coordinate checks.
        self.assert_error('schema', api.response_candidates, response(value), api.DEFAULT_MODEL)

    def test_specific_product_name_needs_literal_sign_evidence(self):
        value = candidates()
        value['texts'].append({'id': 't2', 'raw_text': '시나노 골드 사과', 'box': None, 'evidence': '해당 상품 가격표 상단'})
        value['products'][0].update(specific_name_ko='시나노 골드', name_text_id='t2')
        api.validate_candidates(value)
        self.assertEqual(value['products'][0]['label_ko'], '사과')
        for change in [{'specific_name_ko': '감홍'}, {'name_text_id': 't99'},
                       {'specific_name_ko': None}, {'specific_name_ko': '시나노[?]'}]:
            invalid = copy.deepcopy(value)
            invalid['products'][0].update(change)
            self.assert_error('association', api.validate_candidates, invalid)

    def test_strict_json_no_fences_duplicates_nan_or_partial_objects(self):
        for raw in ['```json\n{}\n```', '{"a":1,"a":2}', '{"a":NaN}', '{', '[]', None]:
            self.assert_error('malformed_json', api.json_object, raw)

    def test_bad_response_persists_only_error_not_raw_content(self):
        value = response()
        value['message']['content'] = 'SECRET_REFUSAL_NOT_VALID_JSON'
        fake = FakeOllama(value)
        code, _, _ = self.invoke('--run', transport=fake)
        self.assertEqual(code, 1)
        record = self.records()[0]
        self.assertIsNone(record['candidates'])
        self.assertEqual(record['usage']['eval_count'], 100)
        self.assertNotIn('SECRET_REFUSAL', json.dumps(record))

    def test_output_guard_including_served_symlink(self):
        for path in [self.web / 'outputs', self.source / 'out']:
            self.assert_error('path', api.check_output, path, self.source)
        (self.web / 'public-link').symlink_to(self.output, target_is_directory=True)
        self.assert_error('path', api.check_output, self.output, self.source)

    def test_output_file_symlink_and_parallel_writer_rejected(self):
        self.output.mkdir()
        target = self.web / 'data.json'
        target.write_text('unchanged')
        link = self.output / 'candidate.json'
        link.symlink_to(target)
        self.assert_error('path', api.atomic_json, link, {}, self.output)
        self.assertEqual(target.read_text(), 'unchanged')
        with api.output_lock(self.output):
            with self.assertRaises(api.VisionError) as caught:
                with api.output_lock(self.output):
                    self.fail('second writer entered')
            self.assertEqual(caught.exception.code, 'locked')

    def test_atomic_failure_preserves_old_file(self):
        self.output.mkdir()
        destination = self.output / 'result.json'
        destination.write_text('previous')
        with patch.object(api.os, 'replace', side_effect=OSError('private details')):
            with self.assertRaises(OSError):
                api.atomic_json(destination, {'status': 'needs_review'}, self.output)
        self.assertEqual(destination.read_text(), 'previous')
        self.assertEqual(list(self.output.glob('.vision-*')), [])

    def test_corrupt_image_stops_before_inference(self):
        self.photo.write_bytes(b'not an image')
        fake = FakeOllama()
        code, report, _ = self.invoke('--run', transport=fake)
        self.assertEqual((code, report['error'], fake.chat_count), (1, 'image', 0))
        self.assertEqual(self.records()[0]['status'], 'needs_review')

    def test_source_changed_after_response_is_not_accepted(self):
        fake = FakeOllama()
        original_request = fake.request

        def mutate(method, path, payload=None, timeout=30):
            answer = original_request(method, path, payload, timeout)
            if path == '/api/chat':
                self.make_photo(self.photo, (200, 200))
            return answer

        fake.request = mutate
        code, report, _ = self.invoke('--run', transport=fake)
        self.assertEqual((code, report['error']), (1, 'source_changed'))
        self.assertIsNone(self.records()[0]['candidates'])

    def test_discovery_ignores_hidden_symlinks_and_unsupported(self):
        self.make_photo(self.source / '.hidden.jpg')
        (self.source / 'linked.jpg').symlink_to(self.photo)
        (self.source / 'upload.jpg.part').write_text('partial')
        (self.source / 'nested-link').symlink_to(self.web, target_is_directory=True)
        self.assertEqual(api.image_paths(self.source), [self.photo])

    def test_transport_fixed_endpoint_no_proxy_auth_or_redirect(self):
        request = urllib.request.Request(api.ENDPOINT + '/api/chat')
        self.assert_error('redirect', api.NoRedirect().redirect_request,
                          request, None, 307, 'redirect', {}, 'https://remote.invalid')
        with patch.dict(os.environ, {'HTTP_PROXY': 'http://remote.invalid:8888',
                                    'OLLAMA_HOST': 'https://remote.invalid',
                                    'OPENAI_API_KEY': 'PRIVATE_KEY_SENTINEL'}):
            transport = api.OllamaTransport()
            with patch.object(transport.opener, 'open', side_effect=urllib.error.HTTPError(
                    api.ENDPOINT, 500, 'SECRET_HEADERS', {}, io.BytesIO(b'SECRET_BODY'))) as mocked:
                self.assert_error('http_error', transport.request, 'POST', '/api/chat', {}, 20)
            self.assertEqual(mocked.call_count, 1)
            sent = mocked.call_args.args[0]
            self.assertEqual(sent.full_url, 'http://127.0.0.1:11434/api/chat')
            self.assertNotIn('Authorization', sent.headers)
            self.assertNotIn('Proxy-authorization', sent.headers)
        self.assert_error('path', transport.request, 'POST', 'https://remote.invalid')

    def test_transport_timeout_is_single_attempt(self):
        transport = api.OllamaTransport()
        with patch.object(transport.opener, 'open', side_effect=TimeoutError('SECRET')) as mocked:
            self.assert_error('timeout', transport.request, 'POST', '/api/chat', {}, 10)
        self.assertEqual(mocked.call_count, 1)


def math_nan():
    return float('nan')


if __name__ == '__main__':
    unittest.main(verbosity=2)
