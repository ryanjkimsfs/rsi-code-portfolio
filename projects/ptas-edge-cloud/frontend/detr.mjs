// COCO class labels (DETR uses COCO 91-class set, index 0 = background/N/A)
const COCO_LABELS = [
  'N/A','person','bicycle','car','motorcycle','airplane','bus','train','truck',
  'boat','traffic light','fire hydrant','N/A','stop sign','parking meter','bench',
  'bird','cat','dog','horse','sheep','cow','elephant','bear','zebra','giraffe',
  'N/A','backpack','umbrella','N/A','N/A','handbag','tie','suitcase','frisbee',
  'skis','snowboard','sports ball','kite','baseball bat','baseball glove',
  'skateboard','surfboard','tennis racket','bottle','N/A','wine glass','cup',
  'fork','knife','spoon','bowl','banana','apple','sandwich','orange','broccoli',
  'carrot','hot dog','pizza','donut','cake','chair','couch','potted plant','bed',
  'N/A','dining table','N/A','N/A','toilet','N/A','tv','laptop','mouse','remote',
  'keyboard','cell phone','microwave','oven','toaster','sink','refrigerator',
  'N/A','book','clock','vase','scissors','teddy bear','hair drier','toothbrush',
];

function softmaxBestClass(logitsData, offset, numClasses) {
  let maxLogit = -Infinity;
  for (let c = 0; c < numClasses; c++) maxLogit = Math.max(maxLogit, logitsData[offset + c]);

  let denom = 0;
  let bestClass = -1;
  let bestExp = -Infinity;
  for (let c = 0; c < numClasses; c++) {
    const e = Math.exp(logitsData[offset + c] - maxLogit);
    denom += e;
    if (c < numClasses - 1 && e > bestExp) { // exclude last no-object class
      bestExp = e;
      bestClass = c;
    }
  }
  return { bestClass, score: bestExp / denom };
}

/**
 * Convert DETR output tensors → Detection[] with normalised boxes.
 * DETR outputs: logits [1, num_queries, num_classes+1], pred_boxes [1, num_queries, 4] (cx,cy,w,h, 0-1 normalised).
 */
export function parseDetrOutput(logitsTensor, boxesTensor, scoreThreshold) {
  const numQueries  = logitsTensor.dims[1];
  const numClasses  = logitsTensor.dims[2]; // includes background (last class in DETR)
  const logitsData  = logitsTensor.data;
  const boxesData   = boxesTensor.data;

  const detections = [];

  for (let q = 0; q < numQueries; q++) {
    const base = q * numClasses;
    const { bestClass, score } = softmaxBestClass(logitsData, base, numClasses);
    if (score < scoreThreshold) continue;

    // pred_boxes: cx, cy, w, h (all 0-1 normalised)
    const cx = boxesData[q * 4 + 0];
    const cy = boxesData[q * 4 + 1];
    const w  = boxesData[q * 4 + 2];
    const h  = boxesData[q * 4 + 3];

    // Convert to x1,y1,x2,y2 (clamped to 0-1)
    const x1 = Math.max(0, cx - w / 2);
    const y1 = Math.max(0, cy - h / 2);
    const x2 = Math.min(1, cx + w / 2);
    const y2 = Math.min(1, cy + h / 2);

    // Map class index to COCO label (DETR uses 1-indexed COCO ids; logit index is the COCO category ID)
    const label = COCO_LABELS[bestClass] ?? `class_${bestClass}`;
    if (label === 'N/A') continue;

    detections.push({ label, score, box: [x1, y1, x2, y2] });
  }

  return detections;
}
