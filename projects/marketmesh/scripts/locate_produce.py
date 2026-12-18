"""Second-pass open-vocabulary detector. Keep raw predictions outside the website."""
from pathlib import Path
import argparse
import json

MODEL = 'google/owlv2-base-patch16-ensemble'
ROOT = Path(__file__).resolve().parents[1]
VOCAB = dict(zip(
    '사과 배 포도 귤 감 오렌지 석류 멜론 바나나 키위 파인애플 용과 토마토 방울토마토 수박 자두 무화과 파파야 블루베리 라임 레몬 아보카도 당근 시금치 양파 배추 무 감자 고구마 생강 오이 파프리카 쪽파'.split(),
    'apple|asian pear|grapes|tangerine|persimmon|orange|pomegranate|melon|banana|kiwi fruit|pineapple|dragon fruit|tomato|cherry tomato|watermelon|plum|fig|papaya|blueberries|lime|lemon|avocado|carrot|spinach|onion|napa cabbage|radish|potato|sweet potato|ginger root|cucumber|bell pepper|green onion'.split('|'),strict=True))
ALIASES = {v:k for k,v in VOCAB.items()} | {'pear':'배','grape':'포도','kiwi':'키위'}

def photos():
    pack = json.loads((ROOT/'assets/data/stall-observations.json').read_text())
    for stall in pack['stalls']:
        for p in stall['photos']:
            yield stall,p

def run(folder, originals=None):
    from PIL import Image, ImageOps
    from transformers import Owlv2ForObjectDetection, Owlv2Processor
    import torch
    import hashlib
    torch.set_num_threads(3)
    device = 'mps' if torch.backends.mps.is_available() else 'cpu'
    print('Running on',device,flush=True)
    processor = Owlv2Processor.from_pretrained(MODEL)
    model = Owlv2ForObjectDetection.from_pretrained(MODEL, use_safetensors=True).to(device).eval()
    folder.mkdir(parents=True, exist_ok=True)
    paths = {}
    if originals:
        for row in json.loads((originals/'photo-index.json').read_text()):
            paths['photo-%03d'%row['number']] = originals/'originals'/row['filename']
    for stall,p in photos():
        target = folder/(p['id']+'.json')
        # Include distractors even when a shop lists only one product.
        words = list(dict.fromkeys([VOCAB[k] for k in stall['products'] if k in VOCAB]+
                                   ['apple','banana','orange','grapes','cardboard box','price sign','person','plastic bag']))
        path = paths.get(p['id'],ROOT/p['fullUrl'])
        digest = hashlib.sha256(path.read_bytes()).hexdigest()
        assert digest == (p['sha256'] if originals else p['processedSha256']['fullUrl'])
        if target.exists() and json.loads(target.read_text())['sha256']==digest:
            continue
        with Image.open(path) as raw:
            im=ImageOps.exif_transpose(raw).convert('RGB')
        inputs=processor(text=[['a photo of a '+w for w in words]],images=im,return_tensors='pt').to(device)
        with torch.inference_mode():
            out=model(**inputs)
            found=processor.post_process_object_detection(out,threshold=.10,target_sizes=torch.tensor([[im.height,im.width]], device=device))[0]
        rows=[]
        for score,lab,box in zip(found['scores'].tolist(),found['labels'].tolist(),found['boxes'].tolist()):
            if words[lab] not in ALIASES: continue
            rect=[min(1,max(0,v/d)) for v,d in zip(box,[im.width,im.height]*2)]
            rows.append(dict(label=words[lab],score=score,bbox_normalized_xyxy=rect))
        target.write_text(json.dumps(dict(sha256=digest,model=MODEL,candidates=rows)))
        print(p['id'],len(rows),flush=True)

if __name__=='__main__':
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('output',type=Path)
    parser.add_argument('--originals',type=Path,help='Optional source directory with photo-index.json and originals/')
    args=parser.parse_args()
    if args.output.resolve().is_relative_to(ROOT):
        parser.error('Keep model checkpoints outside the served directory')
    run(args.output,args.originals)
