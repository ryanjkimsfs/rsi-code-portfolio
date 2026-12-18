import unittest
from build_photo_regions import iou, won, product_regions, text_regions, reviewed_products


class RegionTest(unittest.TestCase):
    def test_currency(self):
        self.assertEqual([won(t) for t in ('₩3,500','3천원','2만원','６０００')],[3500,3000,20000,6000])
        for t in ('02-1234-5678','3개','5,00','2026.11.02','1kg 5000','500 g','-300원','A300'):
            self.assertIsNone(won(t))

    def test_overlap(self):
        self.assertEqual(iou([0,0,.5,.5],[.6,.6,.8,.8]),0)
        a=dict(candidates=[dict(label='apple',score=.56,bbox_normalized_xyxy=[.1,.1,.4,.4])]*2)
        self.assertEqual(len(product_regions(a,a,{'사과'})),1)
        self.assertFalse(product_regions(a,a,{'포도'}))
        b=dict(candidates=[dict(label='apple',score=.56,bbox_normalized_xyxy=[.5,.5,.8,.8])])
        self.assertFalse(product_regions(a,b,{'사과'}))

    def test_printed_fruit_and_low_confidence_read(self):
        products = [dict(product='사과'), dict(product='포도')]
        decisions = dict(excludeProducts={'포도':'Box artwork'})
        self.assertEqual(reviewed_products(products, decisions), products[:1])
        self.assertEqual(reviewed_products(products, {}), products)
        stall=dict(name='A',prices=[dict(photoId='p',amountWon=5000)])
        obs=dict(observations=[dict(confidence=.3,raw_text='5,000',bounding_box=dict(x=.1,y=.3,width=.3,height=.1))])
        self.assertFalse(text_regions(obs,stall,'p'))
        self.assertFalse(text_regions(obs,stall,'p',[4000]))
        self.assertEqual(text_regions(obs,stall,'p',[5000])[0]['won'],5000)
        obs['observations']*=2
        self.assertFalse(text_regions(obs,stall,'p',[5000]))

    def test_duplicate_and_unreviewed_signs(self):
        stall=dict(name='A',prices=[dict(photoId='p',amountWon=5000)])
        obs=dict(observations=[dict(confidence=.9,raw_text='5,000',bounding_box=dict(x=.1,y=.3,width=.3,height=.1))])
        self.assertEqual(text_regions(obs,stall,'p')[0]['box'],[.1,.6,.4,.7])
        self.assertFalse(text_regions(obs,stall,'q'))
        self.assertFalse(text_regions(dict(observations=obs['observations']*2),stall,'p'))
        stall['prices']*=2
        self.assertFalse(text_regions(obs,stall,'p'))


if __name__=='__main__':
    unittest.main()
