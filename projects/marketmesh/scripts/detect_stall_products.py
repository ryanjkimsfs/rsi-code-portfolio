#!/usr/bin/env python3
"""Local open-vocabulary detection; outputs are unverified candidates, never prices."""

import argparse
from datetime import datetime, timezone
import hashlib
from importlib.metadata import version
import io
import json
import math
import os
from pathlib import Path
import sys
import tempfile


MODEL_ID = 'IDEA-Research/grounding-dino-tiny'
# Official HF snapshot, shared by the tokenizer, processor and safetensors weights.
REVISION = 'a2bb814dd30d776dcf7e30523b00659f4f141c71'
DEFAULT_PROMPT = (
    'apple. pear. banana. grape. persimmon. tangerine. orange. pomegranate. '
    'melon. mango. pineapple. kiwi. dragon fruit. chestnut. tomato. price sign.'
)
IMAGE_SUFFIXES = {'.jpg', '.jpeg', '.png', '.webp', '.tif', '.tiff', '.bmp'}
WEBROOT = Path(__file__).resolve().parents[1]
SCHEMA_VERSION = 1


def positive_int(value):
    number = int(value)
    if number < 1:
        raise argparse.ArgumentTypeError('must be at least 1')
    return number


def probability(value):
    number = float(value)
    if not 0 <= number <= 1:
        raise argparse.ArgumentTypeError('must be between 0 and 1')
    return number


def parse_args(argv=None):
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('source', type=Path, help='local image folder (recursive)')
    parser.add_argument('--output', required=True, type=Path,
                        help='JSON folder outside the website and source folder')
    parser.add_argument('--limit', type=positive_int,
                        help='maximum new/retried images; completed skips do not count')
    parser.add_argument('--device', choices=('cpu', 'mps', 'auto'), default='auto')
    parser.add_argument('--prompt', default=DEFAULT_PROMPT,
                        help='period-separated labels; at most 256 tokenizer tokens')
    parser.add_argument('--box-threshold', type=probability, default=0.25)
    parser.add_argument('--text-threshold', type=probability, default=0.25)
    parser.add_argument('--threads', type=int, choices=range(1, 5), default=4)
    parser.add_argument('--max-edge', type=positive_int, default=1024,
                        help='maximum inference image edge, 64–1024 (default: 1024)')
    parser.add_argument('--local-files-only', action='store_true',
                        help='use cached HF files without network access')
    args = parser.parse_args(argv)
    args.source = args.source.expanduser().resolve()
    args.output = args.output.expanduser().resolve()
    if not args.source.is_dir():
        parser.error('source must be an existing local directory')
    if args.output.is_relative_to(WEBROOT) or args.output.is_relative_to(args.source):
        parser.error('output must be outside the website and source folder')
    if not 64 <= args.max_edge <= 1024:
        parser.error('--max-edge must be between 64 and 1024')
    args.prompt = '. '.join(part.strip().lower() for part in args.prompt.split('.')
                            if part.strip()) + '.'
    if args.prompt == '.':
        parser.error('--prompt must contain at least one label')
    return args


def image_paths(source):
    # Ignore partial-download suffixes, hidden files and symlinks outside the pack.
    return sorted(path for path in source.rglob('*')
                  if path.suffix.lower() in IMAGE_SUFFIXES and path.is_file()
                  and not path.is_symlink()
                  and not any(p.startswith('.') for p in path.relative_to(source).parts))


def configure_runtime(threads):
    # Set these before importing any numerical libraries; do not inherit huge pools.
    for name in ('OMP_NUM_THREADS', 'MKL_NUM_THREADS', 'OPENBLAS_NUM_THREADS',
                 'VECLIB_MAXIMUM_THREADS', 'NUMEXPR_NUM_THREADS'):
        os.environ[name] = str(threads)
    os.environ['TOKENIZERS_PARALLELISM'] = 'false'
    os.environ['RAYON_NUM_THREADS'] = '1'
    os.environ['HF_HUB_DISABLE_TELEMETRY'] = '1'
    os.environ['HF_HUB_DISABLE_IMPLICIT_TOKEN'] = '1'
    os.environ['HF_HUB_DISABLE_PROGRESS_BARS'] = '1'
    os.environ['HF_XET_HIGH_PERFORMANCE'] = '0'
    os.environ['HF_XET_NUM_CONCURRENT_RANGE_GETS'] = '2'
    # Auto fallback is handled explicitly and recorded, not hidden per-operation.
    os.environ['PYTORCH_ENABLE_MPS_FALLBACK'] = '0'


def read_source(path, source):
    before = path.stat()
    data = path.read_bytes()
    after = path.stat()
    if (before.st_size, before.st_mtime_ns) != (after.st_size, after.st_mtime_ns):
        raise ValueError('source changed while reading; retry after download finishes')
    return data, {
        'relative_path': path.relative_to(source).as_posix(),
        'sha256': hashlib.sha256(data).hexdigest(),
        'size_bytes': len(data),
        'mtime_ns': after.st_mtime_ns,
    }


def valid_candidates(candidates):
    if not isinstance(candidates, list):
        return False
    for candidate in candidates:
        if not isinstance(candidate, dict) or set(candidate) != {
            'label', 'score', 'bbox_pixels_xyxy', 'bbox_normalized_xyxy'
        }:
            return False
        if not isinstance(candidate['label'], str):
            return False
        score = candidate['score']
        if not isinstance(score, (int, float)) or not 0 <= score <= 1:
            return False
        for key in ('bbox_pixels_xyxy', 'bbox_normalized_xyxy'):
            box = candidate[key]
            if not isinstance(box, list) or len(box) != 4:
                return False
            if not all(isinstance(v, (int, float)) and math.isfinite(v) for v in box):
                return False
            if box[0] > box[2] or box[1] > box[3]:
                return False
    return True


def is_completed(output, source_info, settings):
    try:
        record = json.loads(output.read_text(encoding='utf-8'))
        return (record['schema_version'] == SCHEMA_VERSION
                and record['status'] == 'completed'
                and record['result_type'] == 'raw_unverified_candidates'
                and record['source'] == source_info
                and all(record['provenance'].get(k) == v for k, v in settings.items())
                and record['provenance']['device'] in ('cpu', 'mps')
                and 0 < record['provenance']['prompt_token_count'] <= 256
                and record['image']['width'] > 0 and record['image']['height'] > 0
                and valid_candidates(record['candidates']))
    except (OSError, ValueError, KeyError, TypeError, AttributeError):
        return False


def atomic_json(path, value, output_root):
    # Resolve each destination too, so existing output subdirectory symlinks cannot
    # redirect a write into the website, originals or another unrelated location.
    if (not path.resolve().is_relative_to(output_root)
            or path.resolve().is_relative_to(WEBROOT)):
        raise ValueError('output destination escapes the output folder')
    path.parent.mkdir(parents=True, exist_ok=True)
    temporary = None
    try:
        with tempfile.NamedTemporaryFile(mode='w', encoding='utf-8', dir=path.parent,
                                         prefix='.' + path.name, suffix='.tmp',
                                         delete=False) as handle:
            temporary = Path(handle.name)
            json.dump(value, handle, ensure_ascii=False, indent=2, allow_nan=False)
            handle.write('\n')
            handle.flush()
            os.fsync(handle.fileno())
        os.replace(temporary, path)
    finally:
        if temporary is not None:
            temporary.unlink(missing_ok=True)


class Detector:
    def __init__(self, args):
        import torch
        from transformers import AutoModelForZeroShotObjectDetection, AutoProcessor

        self.torch = torch
        torch.set_num_threads(args.threads)
        torch.set_num_interop_threads(1)
        available = torch.backends.mps.is_available()
        if args.device == 'mps' and not available:
            raise ValueError('MPS is unavailable; use --device cpu')
        self.device = 'mps' if available and args.device != 'cpu' else 'cpu'
        self.args = args
        self.fallback_error_type = None
        kwargs = dict(revision=REVISION, token=False, trust_remote_code=False,
                      local_files_only=args.local_files_only)
        self.processor = AutoProcessor.from_pretrained(MODEL_ID, use_fast=False, **kwargs)
        tokens = self.processor.tokenizer(args.prompt, add_special_tokens=True,
                                          truncation=False)['input_ids']
        self.prompt_token_count = len(tokens)
        if not 0 < self.prompt_token_count <= 256:
            raise ValueError(f'prompt uses {len(tokens)} tokens; maximum is 256')
        # https://huggingface.co/docs/transformers/v4.57.1/en/main_classes/model
        self.model = AutoModelForZeroShotObjectDetection.from_pretrained(
            MODEL_ID, use_safetensors=True, **kwargs).eval()
        self.model.to(self.device)
        print(f'Loaded {MODEL_ID}@{REVISION} on {self.device}; '
              f'prompt={len(tokens)} tokens', file=sys.stderr, flush=True)

    def predict(self, data):
        from PIL import Image, ImageOps

        with Image.open(io.BytesIO(data)) as original:
            # Coordinates match how a viewer displays the original EXIF rotation.
            image = ImageOps.exif_transpose(original).convert('RGB')
        width, height = image.size
        image.thumbnail((self.args.max_edge, self.args.max_edge), Image.Resampling.LANCZOS)
        # Disable the processor's default 1333px resize after our bounded resize.
        inputs = self.processor(images=image, text=self.args.prompt,
                                do_resize=False, return_tensors='pt')
        try:
            candidates = self.forward(inputs, width, height)
        except (RuntimeError, NotImplementedError) as error:
            if self.args.device != 'auto' or self.device != 'mps':
                raise
            self.fallback_error_type = type(error).__name__
            self.device = 'cpu'
            self.model.to('cpu')
            self.torch.mps.empty_cache()
            print(f'MPS inference failed ({self.fallback_error_type}); '
                  'retrying on CPU for the rest of this run', file=sys.stderr, flush=True)
            candidates = self.forward(inputs, width, height)
        return candidates, {
            'width': width, 'height': height,
            'coordinate_frame': 'exif_transposed_original',
            'inference_width': image.width, 'inference_height': image.height,
        }

    def forward(self, inputs, width, height):
        # BatchEncoding.to mutates; preserve the CPU inputs for an auto retry.
        device_inputs = {k: v.to(self.device) for k, v in inputs.items()}
        with self.torch.inference_mode():
            outputs = self.model(**device_inputs)
        # The installed 4.57.1 API uses threshold and text_labels, not the older
        # model-card box_threshold argument. target_sizes is (height, width).
        # https://huggingface.co/docs/transformers/model_doc/grounding-dino
        result = self.processor.post_process_grounded_object_detection(
            outputs, device_inputs['input_ids'], threshold=self.args.box_threshold,
            text_threshold=self.args.text_threshold, target_sizes=[(height, width)])[0]
        candidates = []
        for label, score, box in zip(result['text_labels'], result['scores'].cpu().tolist(),
                                     result['boxes'].cpu().tolist()):
            candidates.append({
                'label': label, 'score': score, 'bbox_pixels_xyxy': box,
                'bbox_normalized_xyxy': [v / scale for v, scale in
                                         zip(box, (width, height, width, height))],
            })
        if not valid_candidates(candidates):
            raise ValueError('model returned invalid candidate values')
        return candidates


def run(args):
    configure_runtime(args.threads)
    paths = image_paths(args.source)
    summary = dict(discovered=len(paths), attempted=0, completed=0,
                   skipped_completed=0, failed=0, not_attempted=0, errors=[])
    settings = {
        'model_id': MODEL_ID, 'revision': REVISION, 'weights_format': 'safetensors',
        'trust_remote_code': False, 'requested_device': args.device,
        'prompt': args.prompt, 'box_threshold': args.box_threshold,
        'text_threshold': args.text_threshold, 'max_edge': args.max_edge,
        'cpu_threads': args.threads, 'interop_threads': 1,
        'versions': {name: version(name) for name in
                     ('transformers', 'torch', 'Pillow', 'huggingface-hub', 'safetensors')},
    }
    detector = None
    exit_code = 0
    try:
        for path in paths:
            if args.limit is not None and summary['attempted'] >= args.limit:
                break
            relative = path.relative_to(args.source)
            output = args.output / relative.parent / (relative.name + '.json')
            stage = 'read_source'
            try:
                data, source_info = read_source(path, args.source)
                if is_completed(output, source_info, settings):
                    summary['skipped_completed'] += 1
                    continue
                summary['attempted'] += 1
                if detector is None:
                    stage = 'load_model_or_validate_prompt'
                    detector = Detector(args)
                stage = 'inference'
                candidates, image_info = detector.predict(data)
                current = path.stat()
                if (current.st_size, current.st_mtime_ns) != (
                    source_info['size_bytes'], source_info['mtime_ns']
                ):
                    raise ValueError('source changed during inference; retry after download')
                stage = 'write_output'
                provenance = dict(settings, device=detector.device,
                                  prompt_token_count=detector.prompt_token_count)
                if detector.fallback_error_type:
                    provenance['mps_fallback_error_type'] = detector.fallback_error_type
                atomic_json(output, {
                    'schema_version': SCHEMA_VERSION, 'status': 'completed',
                    'result_type': 'raw_unverified_candidates',
                    'completed_at': datetime.now(timezone.utc).isoformat(),
                    'source': source_info, 'image': image_info,
                    'provenance': provenance, 'candidates': candidates,
                }, args.output)
                summary['completed'] += 1
                print(f'Completed {relative}: {len(candidates)} raw candidates '
                      f'({detector.device})', file=sys.stderr, flush=True)
            except Exception as error:
                if stage == 'read_source':
                    summary['attempted'] += 1
                summary['failed'] += 1
                summary['errors'].append({'file': relative.as_posix(), 'stage': stage,
                                          'error_type': type(error).__name__})
                # Do not echo arbitrary HF exceptions/URLs or credential-bearing text.
                print(f'Failed {relative} at {stage}: {type(error).__name__}',
                      file=sys.stderr, flush=True)
                exit_code = 1
                if stage == 'load_model_or_validate_prompt':
                    print('Check dependencies, cached public model, device and the '
                          '256-token prompt limit; no further images attempted.',
                          file=sys.stderr)
                    break
    except KeyboardInterrupt:
        exit_code = 130
        print('Interrupted; completed JSON checkpoints are preserved.', file=sys.stderr)
    summary['not_attempted'] = (summary['discovered'] - summary['completed']
                                - summary['skipped_completed'] - summary['failed'])
    summary['interrupted'] = exit_code == 130
    summary['source'] = str(args.source)
    summary['output'] = str(args.output)
    print(json.dumps(summary, ensure_ascii=False), flush=True)
    return exit_code


def main():
    args = parse_args()
    try:
        return run(args)
    except Exception as error:
        print(json.dumps({'fatal_error_type': type(error).__name__}), file=sys.stderr)
        return 1


if __name__ == '__main__':
    sys.exit(main())
