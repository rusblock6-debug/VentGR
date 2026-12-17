"""Additional migration checks."""
import copy,io,json,unittest,zipfile
from pathlib import Path
from fastapi import HTTPException
import test_service as support
from ventgr_docs import storage,exports,access
from ventgr_docs.schema import steps_in

class MigrationTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        support.DocumentationTests.setUpClass()
        cls.fixture=support.DocumentationTests()
    @classmethod
    def tearDownClass(cls):support.DocumentationTests.tearDownClass()
    def setUp(self):
        self.fixture.setUp()
        self.data=self.fixture.data
        self.client=self.fixture.client
        self.headers=self.fixture.headers
    def test_empty_sections_remain_visible_without_revealing_filtered_sections(self):
        self.data['sections'].extend([
            {'id':'empty-public','title':'Empty public','articles':[]},
            {'id':'empty-private','title':'Empty private','articles':[], 'requires':{'all':['admin']}},
            {'id':'filtered-private','title':'Filtered private','articles':[
                {'id':'hidden-only','title':'Hidden only','requires':{'all':['admin']}}
            ]},
        ])
        model=storage.validate(self.data)
        public_ids={s.id for s in access.visible(model,access.Principal()).sections}
        self.assertIn('empty-public',public_ids)
        self.assertNotIn('empty-private',public_ids)
        self.assertNotIn('filtered-private',public_ids)
        author_ids={s.id for s in access.visible(model,access.Principal('author',{'admin'})).sections}
        self.assertTrue({'empty-public','empty-private','filtered-private'} <= author_ids)
    def rich(self):
        a=self.data['sections'][0]['articles'][0]
        for key in ('paragraphs','steps','warnings','images','videos','items'):a[key]=[]
        a['note']=None;a['table']=None
        a['blocks']=[{'type':'paragraph','text':'BEFORE_BLOCK'},{'type':'step','step':{'id':'nested-root','title':'Root','blocks':[{'type':'warning','text':'WARNING_INSIDE'},{'type':'image','image':{'src':'media/projects.png','caption':'MIDDLE_IMAGE'}},{'type':'step','step':{'id':'nested-child','title':'Child','text':'CHILD_TEXT'}},{'type':'table','table':{'columns':['COLUMN'],'rows':[['TABLE_TEXT']]}},{'type':'paragraph','text':'AFTER_IMAGE'}]}},{'type':'paragraph','text':'AFTER_BLOCK'}]
        return a
    def test_ordered_blocks_nested_steps_and_exports(self):
        a=self.rich();a['images_export_only']=True;model=storage.validate(self.data,files=True)
        self.assertEqual([s.id for s in steps_in(model.sections[0].articles[0])],['nested-root','nested-child'])
        sequence=list(exports.blocks(model.sections[0].articles[0]))
        self.assertEqual([x[0] for x in sequence],['text','step','text','image','step','text','table','text','text'])
        self.assertIn('media/projects.png',storage.assets(model))
        docx=exports.export_docx(exports.selected(model,articles=a['id']))
        xml=zipfile.ZipFile(io.BytesIO(docx)).read('word/document.xml').decode()
        self.assertLess(xml.index('WARNING_INSIDE'),xml.index('MIDDLE_IMAGE'))
        self.assertLess(xml.index('MIDDLE_IMAGE'),xml.index('CHILD_TEXT'))
        pdf=support.PdfReader(io.BytesIO(exports.export_pdf(exports.selected(model,articles=a['id']))))
        text=' '.join(page.extract_text() for page in pdf.pages)
        self.assertIn('1.1. Child',text)
        self.assertLess(text.index('WARNING_INSIDE'),text.index('MIDDLE_IMAGE'))
    def test_nested_ids_and_reference_validation(self):
        a=self.rich();a['blocks'][1]['step']['reference_ids']=['ref-pressure']
        a['blocks'][1]['step']['blocks'][2]['step']['reference_ids']=['missing-reference']
        with self.assertRaises(HTTPException):storage.validate(self.data)
        a['blocks'][1]['step']['blocks'][2]['step']['reference_ids']=[]
        a['blocks'][1]['step']['blocks'][2]['step']['id']='nested-root'
        with self.assertRaises(HTTPException):storage.validate(self.data)
    def test_context_references_filter_and_selected_export(self):
        a=self.rich();a['reference_ids']=['ref-pressure','ref-private']
        self.data['references'][0]['links']=[]
        self.data['references'].append({'id':'ref-private','title':'PRIVATE_REF','description':'PRIVATE','requires':{'all':['admin']}})
        model=storage.validate(self.data,files=True)
        user=access.Principal()
        allowed=access.visible(model,user)
        self.assertEqual(allowed.sections[0].articles[0].reference_ids,['ref-pressure'])
        chosen=exports.selected(allowed,articles=a['id'])
        self.assertEqual([r.id for r in chosen.references],['ref-pressure'])
    def test_hidden_reference_is_author_only_and_restorable(self):
        a=self.rich()
        a['reference_ids']=['ref-pressure','ref-hidden']
        self.data['references'].append({'id':'ref-hidden','title':'HIDDEN_FORMULA',
            'description':'HIDDEN_DEFINITION','formula':'HIDDEN_EQUATION',
            'links':[a['id']],'hidden':True,'source':'HIDDEN_SOURCE',
            'specification_numbers':[9,11]})
        model=storage.validate(self.data,files=True)
        _,revision=storage.load();storage.save(self.data,revision)
        # Hidden is an editorial flag, even an administrator cannot read it in
        # reader data, search data, a preview, or an offline/export snapshot.
        for user in (access.Principal(),access.Principal('author',set(access.CATALOG))):
            allowed=access.visible(model,user)
            self.assertNotIn('HIDDEN_FORMULA',allowed.model_dump_json())
            self.assertNotIn('HIDDEN_SOURCE',allowed.model_dump_json())
            self.assertEqual(allowed.sections[0].articles[0].reference_ids,['ref-pressure'])
            chosen=exports.selected(allowed,articles=a['id'])
            self.assertNotIn('HIDDEN_EQUATION',exports.export_html(chosen,Path('/app/web')).decode())
            xml=zipfile.ZipFile(io.BytesIO(exports.export_docx(chosen))).read('word/document.xml').decode()
            self.assertNotIn('HIDDEN_EQUATION',xml)
            pdf=support.PdfReader(io.BytesIO(exports.export_pdf(chosen)))
            self.assertNotIn('HIDDEN_EQUATION',' '.join(p.extract_text() for p in pdf.pages))
        self.assertNotIn('HIDDEN_FORMULA',self.client.get('/data.json').text)
        self.assertIn('HIDDEN_FORMULA',self.fixture.get('/api/editor',self.fixture.key).text)
        self.data['references'][-1]['hidden']=False
        restored=access.visible(storage.validate(self.data),access.Principal())
        self.assertIn('HIDDEN_FORMULA',restored.model_dump_json())
        self.assertNotIn('HIDDEN_SOURCE',restored.model_dump_json())
        self.assertEqual(storage.load()[0].references[-1].source,'')
        self.assertIn('ref-hidden',restored.sections[0].articles[0].reference_ids)

    def test_reference_notes_and_internal_metadata_not_published(self):
        self.rich()
        self.data['references'][0].update(directory='formulas',influence='PRIVATE_NOTE',
            source='PRIVATE_SOURCE',specification_numbers=[9])
        model=storage.validate(self.data,files=True)
        allowed=access.visible(model,access.Principal())
        self.assertNotIn('PRIVATE_NOTE',allowed.model_dump_json())
        self.assertNotIn('PRIVATE_SOURCE',allowed.model_dump_json())
        html=exports.export_html(allowed,Path('/app/web')).decode()
        self.assertNotIn('PRIVATE_NOTE',html)
        self.assertNotIn('PRIVATE_SOURCE',html)
        xml=zipfile.ZipFile(io.BytesIO(exports.export_docx(allowed))).read('word/document.xml').decode()
        self.assertNotIn('PRIVATE_NOTE',xml)
        self.assertNotIn('PRIVATE_SOURCE',xml)

    def test_gif_and_video_parts_and_offline(self):
        from PIL import Image
        out=io.BytesIO();Image.new('RGB',(5,5),'red').save(out,format='GIF')
        response=self.client.post('/api/files?name=record.gif',content=out.getvalue(),headers=self.headers)
        self.assertEqual(response.status_code,200)
        src=response.json()['src']
        self.assertEqual(self.client.get('/'+src,headers=self.headers).status_code,200)
        self.assertEqual(self.client.get('/'+src).status_code,404)
        a=self.rich();a['blocks'].append({'type':'image','image':{'src':src,'caption':'GIF_FRAME'}})
        a['blocks'].append({'type':'video','video':{'src':'media/one.mp4','caption':'Video','tab':'Part 1','poster':src}})
        (storage.ROOT/'media/one.mp4').write_bytes(b'0000ftypTEST')
        model=storage.validate(self.data,files=True);self.assertIn(src,storage.assets(model))
        self.assertTrue(exports.export_docx(model).startswith(b'PK'))
        raw=exports.export_html(model,Path('/app/web')).decode()
        self.assertIn('data:image/gif;base64',raw)
        self.assertIn('Part 1',raw)
        for name in ('jszip.min.js','docx-preview.min.js','xlsx.mini.min.js'):
            self.assertNotIn('src="assets/vendor/'+name+'"',raw)
    def test_draft_document_requires_editor(self):
        path='/api/editor/file?src=documents/private.txt'
        self.assertEqual(self.client.get(path).status_code,403)
        self.assertEqual(self.client.get(path,headers=self.headers).text,'СЕКРЕТНЫЙ ФАЙЛ')
        self.assertEqual(self.client.get('/api/editor/file?src=../data.json',headers=self.headers).status_code,404)
        self.assertEqual(self.client.get('/api/editor/file?src=documents/missing.txt',headers=self.headers).status_code,404)
        preview=self.client.get(path+'&preview=true',headers=self.headers)
        self.assertEqual(preview.status_code,200)
        self.assertIn("default-src 'none'",preview.headers['content-security-policy'])
    def test_word_fallback_preserves_numbered_list(self):
        from docx import Document
        d=Document();d.add_paragraph('FIRST_ACTION',style='List Number');d.add_paragraph('SECOND_ACTION',style='List Number');p=storage.ROOT/'documents/list.docx';d.save(p)
        raw=exports.preview_file(p)
        self.assertIn('1. FIRST_ACTION',raw);self.assertIn('2. SECOND_ACTION',raw)
    def test_change_highlights_validation_and_filter(self):
        public=self.data['sections'][0]['articles'][0]['id']
        self.data['changelog']=[{'date':'2026-12-07','version':'1','section':'Test','text':'Changes','articles':[public,'secret-article'],'highlights':{public:['public text'],'secret-article':['PRIVATE_CHANGE']}}]
        model=storage.validate(self.data)
        data=access.visible(model,access.Principal()).model_dump(mode='json')
        self.assertNotIn('PRIVATE_CHANGE',json.dumps(data))
        self.data['changelog'][0]['highlights']['missing']=['invalid']
        with self.assertRaises(HTTPException):storage.validate(self.data)

    def test_draft_documents_archive_requires_editor(self):
        path='/api/editor/documents.zip?files=documents/private.txt,documents/draft.txt'
        (storage.ROOT/'documents/draft.txt').write_text('UNSAVED_DRAFT')
        self.assertEqual(self.client.get(path).status_code,403)
        response=self.client.get(path,headers=self.headers)
        self.assertEqual(response.status_code,200)
        archive=zipfile.ZipFile(io.BytesIO(response.content))
        self.assertEqual(set(archive.namelist()),{'private.txt','draft.txt'})
        self.assertEqual(archive.read('draft.txt').decode(),'UNSAVED_DRAFT')
        self.assertEqual(self.client.get('/api/editor/documents.zip?files=../data.json',headers=self.headers).status_code,404)
        self.assertEqual(self.client.get('/api/editor/documents.zip?files=documents/missing.txt',headers=self.headers).status_code,404)
    def test_selected_html_omits_other_change_highlights(self):
        first=self.data['sections'][0]['articles'][0]['id']
        self.data['changelog']=[{'date':'2026-12-07','version':'1','section':'Test','text':'Changes','articles':[first,'secret-article'],'highlights':{first:['SELECTED'],'secret-article':['OMITTED_ARTICLE_CHANGE']}}]
        model=access.visible(storage.validate(self.data),access.Principal('author',set(access.CATALOG)))
        chosen=exports.selected(model,articles=first)
        raw=exports.export_html(chosen,Path('/app/web')).decode()
        self.assertIn('SELECTED',raw)
        self.assertNotIn('OMITTED_ARTICLE_CHANGE',raw)

    def test_pdf_page_counts_match_actual_selected_exports(self):
        response=self.client.get('/api/export/pages')
        self.assertEqual(response.status_code,200)
        counts=response.json()
        allowed=access.visible(storage.validate(self.data),access.Principal())
        self.assertEqual(set(counts['sections']),{s.id for s in allowed.sections})
        self.assertEqual(set(counts['articles']),{a.id for s in allowed.sections for a in s.articles})
        article=allowed.sections[0].articles[0]
        expected=len(support.PdfReader(io.BytesIO(exports.export_pdf(exports.selected(allowed,articles=article.id)))).pages)
        self.assertEqual(counts['articles'][article.id],expected)

    def test_grouped_changes_filter_and_validate(self):
        first=self.data['sections'][0]['articles'][0]['id']
        self.data['changelog']=[{'date':'2026-12-07','version':'1','section':'Test','text':'Changes','changes':[{'label':'Changed','articles':[first,'secret-article']},{'label':'PRIVATE_GROUP','articles':['secret-article']}],'highlights':{first:['PUBLIC_LINE'],'secret-article':['PRIVATE_LINE']}}]
        model=storage.validate(self.data)
        allowed=access.visible(model,access.Principal())
        self.assertEqual(len(allowed.changelog[0].changes),1)
        self.assertEqual(allowed.changelog[0].changes[0].articles,[first])
        self.assertNotIn('PRIVATE_GROUP',allowed.model_dump_json())
        self.assertNotIn('PRIVATE_LINE',allowed.model_dump_json())
        chosen=exports.selected(access.visible(model,access.Principal('author',set(access.CATALOG))),articles=first)
        self.assertEqual(len(chosen.changelog[0].changes),1)
        self.assertEqual(chosen.changelog[0].changes[0].articles,[first])
        self.data['changelog'][0]['changes'][0]['articles']=['missing']
        with self.assertRaises(HTTPException):storage.validate(self.data)

if __name__=='__main__':unittest.main(verbosity=2)
