"""Skip the second model if no Grounding DINO box can pass the category filter."""
import argparse
import json
from pathlib import Path
from build_photo_regions import load, photos, proposals, DINO_MIN, ROOT


def screen(review, folder):
    if folder.resolve().is_relative_to(ROOT):
        raise ValueError("Raw checkpoints must be outside the website")
    folder.mkdir(parents=True, exist_ok=True)
    results=load(review/'detections',lambda d:d.get('source',{}).get('sha256'))
    count=0
    for stall,p in photos():
        row=results[p['sha256']]
        if row['status']!='completed':
            raise ValueError(p['id'])
        dest=folder/(p['id']+'.json')
        if list(proposals(row,set(stall['products']),DINO_MIN)):
            if dest.exists() and json.loads(dest.read_text()).get('status')=='skipped_no_matching_proposal':
                dest.unlink()
            continue
        if not dest.exists():
            dest.write_text(json.dumps(dict(sha256=p['sha256'], status='skipped_no_matching_proposal',
                                            candidates=[], threshold=DINO_MIN)))
            count+=1
    print(count, 'images excluded before the second pass')


if __name__=='__main__':
    cli=argparse.ArgumentParser(description=__doc__)
    cli.add_argument('review',type=Path)
    cli.add_argument('output',type=Path)
    args=cli.parse_args()
    screen(args.review,args.output)
