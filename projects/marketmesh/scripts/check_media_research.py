"""Offline regression checks for conservative public-source image extraction."""
import unittest
from research_media_sources import Page


class ArticleImageChecks(unittest.TestCase):
    def test_metadata_alone_is_insufficient(self):
        page = Page('<meta property="og:image" content="/photo.jpg">', 'https://example.com/article')
        self.assertIsNone(page.candidate())

    def test_original_page_image(self):
        page = Page('<meta property="og:image" content="/photo.jpg"><img src="/photo.jpg" alt="Market stall">', 'https://example.com/article')
        self.assertEqual(page.candidate()['url'], 'https://example.com/photo.jpg')

    def test_logo_rejected(self):
        page = Page('<meta property="og:image" content="/logo.jpg"><img src="/logo.jpg">', 'https://example.com/article')
        self.assertIsNone(page.candidate())

    def test_related_story_is_not_article_image(self):
        page = Page('<img width="120" src="/uploads/mediahub/related.jpg">', 'https://mediahub.seoul.go.kr/archives/123')
        self.assertIsNone(page.candidate())

    def test_mediahub_full_width_article_body(self):
        page = Page('<img width="100%" src="https://nmedia.eseoul.go.kr/uploads/mediahub/article.jpg" alt="Original caption">', 'https://mediahub.seoul.go.kr/archives/123')
        self.assertEqual(page.candidate()['basis'], 'article-body-image')


if __name__ == '__main__':
    unittest.main()
