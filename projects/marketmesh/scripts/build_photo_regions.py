"""Join DINO, OWLv2 and Korean OCR by source hash. Never write unreviewed OCR strings."""
import argparse
import json
import re
import unicodedata
from collections import Counter
from pathlib import Path
from locate_produce import ROOT, ALIASES, photos

DINO_MIN = .25


def rect(values):
    if len(values) != 4 or not all(0 <= x <= 1 for x in values):
        return None
    x,y,r,b = values
    if r-x < .009 or b-y < .009:
        return None
    return [round(v,5) for v in values]


def iou(a,b):
    w = max(0, min(a[2], b[2])-max(a[0], b[0]))
    h = max(0, min(a[3], b[3])-max(a[1], b[1]))
    union = sum((r-x)*(s-y) for x,y,r,s in [a,b])-w*h
    return w*h/union if union else 0


def won(token):
    """Parse a whole price line only. Reject phone numbers, units and malformed commas."""
    token = unicodedata.normalize('NFKC',token).strip()
    m = re.fullmatch(r'₩?\s*([1-9]\d{0,2}(?:,\d{3})+|[1-9]\d{0,5})\s*([천만]?)\s*원?',token)
    if m:
        amount = int(m[1].replace(',',''))*{'':1, '천':1000, '만':10000}[m[2]]
        if 100 <= amount <= 999999:
            return amount


def text_regions(ocr,stall,pid, reviewed_amounts=()):
    prices=Counter(p['amountWon'] for p in stall['prices'] if p['photoId']==pid)
    options=[]
    for obs in ocr['observations']:
        value=obs['raw_text']
        amount=won(value)
        # Lower-confidence reads need an explicit crop review for this image.
        if not .5 <= obs['confidence'] <= 1:
            if amount not in reviewed_amounts or not .30 <= obs['confidence'] < .5:
                continue
        if amount and prices[amount]==1:
            tag='amount'
        elif ''.join(value.split())==''.join(stall['name'].split()):
            tag='store'
        else:
            continue
        b=obs['bounding_box']
        x,y=b['x'],1-b['y']-b['height']
        box=rect([x,y,x+b['width'],y+b['height']])
        if box:
            options.append(dict(kind=tag,box=box,**({'won':amount} if amount else {})))
    counts=Counter(x.get('won') for x in options)
    return [x for x in options if counts[x.get('won')]==1]


def proposals(raw, allowed, threshold):
    for c in raw['candidates']:
        label=ALIASES.get(c['label'])
        if label not in allowed or not threshold <= c['score'] <= 1:
            continue
        box=rect(c['bbox_normalized_xyxy'])
        if box and (box[2]-box[0])*(box[3]-box[1]) < .45:
            yield label,box,c['score']


def product_regions(dino,owl,allowed):
    # Compare normalized, top-left boxes. A product needs agreement on class AND location.
    candidates=[]
    for name,a,sa in proposals(dino,allowed,DINO_MIN):
        for other,b,sb in proposals(owl,allowed,.14):
            overlap=iou(a,b)
            if name==other and overlap >= .5:
                score=(sa*sb)**.5*overlap
                box=[round((x+y)/2,5) for x,y in zip(a,b)]
                candidates.append((score,name,box))
    selected=[]
    for _,name,box in sorted(candidates,reverse=True):
        if any(x['product']==name or iou(x['box'],box)>.30 for x in selected):
            continue
        selected.append(dict(kind='product',product=name,box=box))
    return selected[:5]


def load(folder,sha):
    results={}
    for f in folder.glob('*.json'):
        data=json.loads(f.read_text())
        if isinstance(data,dict) and sha(data):
            results[sha(data)]=data
    return results


def reviewed_products(rows, decisions):
    rejected = decisions.get('excludeProducts', {})
    return [r for r in rows if r['product'] not in rejected]


def build(review,owl_folder):
    decisions=json.loads((ROOT/'scripts'/'region-review.json').read_text())
    dino=load(review/'detections',lambda d:d.get('source',{}).get('sha256'))
    ocr=load(review/'ocr',lambda d:d.get('source_sha256'))
    out={}
    for stall,p in photos():
        pid=p['id']
        if p['privacy']['status']!='reviewed' or stall['status']!='reviewed':
            continue
        key=p['sha256']
        if dino[key]['status']!='completed' or ocr[key]['status']!='ok':
            raise ValueError(f'Incomplete detection or OCR record for {pid}')
        decision = decisions.get(key,{})
        regions=text_regions(ocr[key],stall,pid,decision.get('reviewedAmounts',[]))
        excluded = decision.get('excludeAmounts', {})
        regions=[r for r in regions if str(r.get('won')) not in excluded]
        path=owl_folder/(pid+'.json')
        second=json.loads(path.read_text())
        if second['sha256'] not in (key,p['processedSha256']['fullUrl']):
            raise ValueError(f'Unexpected source digest for {pid}')
        if second.get('status')=='skipped_no_matching_proposal' and list(
                proposals(dino[key],set(stall['products']),DINO_MIN)):
            raise ValueError(f'Run the proposal filter again for {pid}')
        objects=product_regions(dino[key],second,set(stall['products']))
        regions+=reviewed_products(objects,decision)
        if regions:
            out[pid]={'vendor':stall['vendorId'],'regions':regions}
    return out


if __name__=='__main__':
    cli=argparse.ArgumentParser(description=__doc__)
    cli.add_argument('review',type=Path)
    cli.add_argument('owl',type=Path)
    args=cli.parse_args()
    records=build(args.review,args.owl)
    print(len(records),Counter(r['kind'] for p in records.values() for r in p['regions']))
    (ROOT/'assets/data/photo-regions.json').write_text(json.dumps(records,ensure_ascii=False,indent=2)+'\n')
