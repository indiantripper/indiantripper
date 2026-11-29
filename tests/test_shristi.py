import datetime
import hashlib
import html
import importlib.util
import json
from pathlib import Path
import re
import tempfile
from types import SimpleNamespace
import unittest
import warnings
from unittest.mock import patch

ROOT = Path(__file__).resolve().parents[1]
spec = importlib.util.spec_from_file_location('shristi_blog', ROOT / 'build.py')
blog = importlib.util.module_from_spec(spec)
spec.loader.exec_module(blog)

class ShristiArchive(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        with warnings.catch_warnings():
            warnings.simplefilter('ignore', ResourceWarning)
            cls.site = blog.Site(SimpleNamespace(preview='', out='/tmp/unused-shristi-test'))
        cls.manifest = json.loads((ROOT / 'content/shristi-archive.json').read_text())

    def setUp(self):
        self.warning_scope = warnings.catch_warnings()
        self.warning_scope.__enter__()
        warnings.simplefilter('ignore', ResourceWarning)

    def tearDown(self):
        self.warning_scope.__exit__(None, None, None)

    def test_inline_emojis_do_not_become_cover_images(self):
        post = next(p for p in self.site.posts if p['id']=='shristi-snippet-03')
        self.assertEqual(self.site.post_image(post)[0], '/images/share/time-turner.jpg')
        self.assertEqual(self.site.thumbnail(post), '')

    def test_all_original_pieces_keep_exact_text_order_author_and_no_date(self):
        posts = {p['id']: p for p in self.site.posts}
        self.assertEqual(len(self.manifest['posts']), 77)
        counts = {}
        for item in self.manifest['posts']:
            post = posts[item['id']]
            self.assertEqual(post['author'], 'Shristi')
            self.assertIsNone(post['date'])
            self.assertTrue(post['undated'])
            self.assertEqual(post['title'], item['title'])
            self.assertEqual(post['path'], item['path'])
            self.assertEqual(post['shristi_section'], item['section'])
            text = re.sub(r'\s+', '', html.unescape(re.sub('<[^>]+>', '', post['raw'])))
            self.assertEqual(hashlib.sha256(text.encode()).hexdigest(), item['text_sha256'])
            counts[item['section']] = counts.get(item['section'], 0) + 1
        self.assertEqual(counts, {'Snippets':34,'Poems':21,'Tribute':17,'Travel':5})
        self.assertFalse({'165','181','3593'} & set(posts))

    def test_undated_article_has_shristi_credit_without_harsh_biography_or_time(self):
        with tempfile.TemporaryDirectory() as folder:
            site = blog.Site(SimpleNamespace(preview='',out=folder))
            idx = next(i for i,p in enumerate(site.posts) if p['id']=='shristi-tribute-04')
            post = site.posts[idx]
            site.single(idx)
            output = (Path(folder) / post['path'].strip('/') / 'index.html').read_text()
            self.assertIn('<meta name="author" content="Shristi">',output)
            self.assertIn('Written by Shristi', output)
            self.assertNotIn('I’ve been keeping these pages since 2008',output)
            byline = output.split('class="byline"',1)[1].split('class="entry-content"',1)[0]
            self.assertNotIn('<time',byline)
            self.assertIn('>S</span>',byline)

    def test_future_shristi_post_retains_normal_date_and_category(self):
        with tempfile.TemporaryDirectory() as folder:
            root=Path(folder);(root/'posts').mkdir()
            file=root/'posts/2026-12-01-next.html'
            file.write_text('---\ntitle: Next\nauthor: Shristi\ndate: 2026-12-01 10:30:00\ncategories: [travel]\n---\n<p>Her future words.</p>')
            with patch.object(blog,'CONTENT',str(root)):
                posts,problems=blog.load({'author':'Harsh'})
            self.assertEqual(problems,[])
            self.assertEqual(posts[0]['author'],'Shristi')
            self.assertEqual(posts[0]['date'],datetime.datetime(2026,12,1,10,30))
            self.assertFalse(posts[0]['undated'])
            self.assertEqual(posts[0]['cats'],['travel'])
            self.assertEqual(posts[0]['path'],'/2026/12/01/next/')

    def test_every_shristi_piece_offers_two_other_pieces_from_her_section(self):
        for post in self.site.posts:
            if post['author'] != 'Shristi':
                continue
            output = self.site.related_posts_html(post)
            links = re.findall(r'<a href="([^"]+)"', output)
            self.assertEqual(len(links), 2, post['title'])
            self.assertEqual(len(set(links)), 2)
            self.assertNotIn(post['path'], links)
            eligible = {p['path'] for p in self.site.posts if p['author'] == 'Shristi'
                        and self.site.shristi_section(p) == self.site.shristi_section(post)}
            self.assertTrue(set(links) <= eligible)
