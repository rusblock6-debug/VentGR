"""Integration checks run on temporary content, never on the working Docker volume."""
import copy, io, json, os, shutil, tempfile, threading, time, unittest, zipfile
from pathlib import Path
from unittest.mock import patch
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

sandbox = tempfile.TemporaryDirectory()
os.environ['VENTGR_CONTENT_DIR'] = sandbox.name
os.environ['VENTGR_LOCAL_AUTHORING'] = 'true'
from fastapi.testclient import TestClient
from ventgr_docs import access, exports, storage
from ventgr_docs.main import app
from pypdf import PdfReader

provider_state = {'mode':'ok', 'codes':['model'], 'variant':'full'}
class Provider(BaseHTTPRequestHandler):
    def do_GET(self):
        if provider_state['mode']=='down':
            self.send_response(503); self.end_headers(); return
        self.send_response(200); self.end_headers()
        token=self.headers.get('Authorization')
        payload={'active':token=='Bearer external' and provider_state['mode']!='revoked','subject':'arbitrary-name','permissions':provider_state['codes'],'ui_variant':provider_state['variant']}
        if provider_state['mode']=='expired': payload['expires_at']=0
        self.wfile.write(json.dumps(payload).encode())
    def log_message(self,*args): pass
server = ThreadingHTTPServer(('127.0.0.1',0),Provider)
threading.Thread(target=server.serve_forever,daemon=True).start()
access.PROVIDER='http://127.0.0.1:'+str(server.server_port)

class DocumentationTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.client=TestClient(app)
        cls.client.__enter__()
        cls.key=access.author_key()
        cls.headers={'Authorization':'Bearer '+cls.key}
        cls.example=json.loads(Path('/examples/data.json').read_text())
    @classmethod
    def tearDownClass(cls):
        cls.client.__exit__(None,None,None)
        server.shutdown();server.server_close()
        sandbox.cleanup()
    def setUp(self):
        self.client.cookies.clear()
        provider_state.update(mode='ok',codes=['model'],variant='full')
        for p in storage.ROOT.iterdir():
            if p.name!='.state':
                if p.is_dir():shutil.rmtree(p)
                else:p.unlink()
        shutil.copytree('/examples/media',storage.ROOT/'media')
        (storage.ROOT/'documents').mkdir()
        (storage.ROOT/'documents'/'public.txt').write_text('<script>untrusted</script>\nПубличный файл')
        (storage.ROOT/'documents'/'private.txt').write_text('СЕКРЕТНЫЙ ФАЙЛ')
        self.data=copy.deepcopy(self.example)
        self.data['sections'][0]['articles'].append({'id':'secret-article','title':'СЕКРЕТНАЯ СТАТЬЯ','paragraphs':['НЕ ВЫДАВАТЬ БЕЗ ПРАВА'],'requires':{'all':['model'],'any':['results','admin']},'images':[{'src':'media/private.png','caption':'Закрытая иллюстрация'}]})
        shutil.copyfile(storage.ROOT/'media'/'projects.png',storage.ROOT/'media'/'private.png')
        self.data['terms']=[{'id':'term-air','term':'Воздух','definition':'Определение'},{'id':'term-secret','term':'СЕКРЕТНЫЙ ТЕРМИН','definition':'Закрыто','requires':{'all':['admin']}}]
        self.data['references']=[{'id':'ref-pressure','title':'Давление','unit':'Па','description':'Описание','formula':'P = Q²R','influence':'Влияние','links':[self.data['sections'][0]['articles'][0]['id']]}]
        self.data['documents']=[{'id':'file-public','title':'Открытый','category':'Документы','src':'documents/public.txt'},{'id':'file-private','title':'Закрытый','category':'Документы','src':'documents/private.txt','requires':{'all':['admin']}}]
        self.data['catalog']=[{'id':'cat-main','title':'Модуль','description':'Описание','links':[self.data['sections'][0]['articles'][0]['id']]}]
        storage.validate(self.data,files=True)
        self.publish(self.data)
    def publish(self,data):
        (storage.ROOT/'data.json').write_text(json.dumps(data,ensure_ascii=False))
    def get(self,path,token=None):
        return self.client.get(path,headers={'Authorization':'Bearer '+token} if token else {})
    def test_existing_content_and_original_ids(self):
        model=storage.validate(self.example,files=True)
        self.assertEqual(sum(len(s.articles) for s in model.sections),14)
        self.assertEqual(sum(len(a.steps) for s in model.sections for a in s.articles),18)
        self.assertEqual(model.introduction,[])
    def test_title_only_instruction_survives_reading_and_exports(self):
        title='В меню учётной записи выберите «Выйти»'
        article=self.data['sections'][0]['articles'][0]
        article.update(paragraphs=[],blocks=[],steps=[{'id':'short-action','title':title}])
        storage.validate(self.data)
        self.publish(self.data)
        visible=self.get('/data.json').json()
        step=visible['sections'][0]['articles'][0]['steps'][0]
        self.assertEqual(step['title'],title)
        self.assertEqual(step['text'],'')
        response=self.get('/api/export/html')
        self.assertEqual(response.status_code,200)
        self.assertIn(title,response.text)
        response=self.get('/api/export/word')
        self.assertEqual(response.status_code,200)
        with zipfile.ZipFile(io.BytesIO(response.content)) as archive:
            from xml.etree import ElementTree
            xml=archive.read('word/document.xml')
            ns={'w':'http://schemas.openxmlformats.org/wordprocessingml/2006/main'}
            paragraph=next(p for p in ElementTree.fromstring(xml).findall('.//w:p',ns)
                           if ''.join(t.text or '' for t in p.findall('.//w:t',ns))=='1. '+title)
            style=paragraph.find('w:pPr/w:pStyle',ns)
            self.assertFalse(style is not None and style.get('{'+ns['w']+'}val','').startswith('Heading'))
        response=self.get('/api/export/pdf')
        self.assertEqual(response.status_code,200)
        text=''.join(page.extract_text() or '' for page in PdfReader(io.BytesIO(response.content)).pages)
        self.assertIn('В меню учётной записи',text)
        article['steps'][0]['title']='   '
        with self.assertRaises(storage.HTTPException) as error:
            storage.validate(self.data)
        self.assertEqual(error.exception.status_code,422)
    def test_callouts_are_hidden_from_readers_search_and_exports(self):
        article=self.data['sections'][0]['articles'][0]
        article.update(paragraphs=['HIDDEN_TIP_INTRO'],note='HIDDEN_TIP_END',blocks=[],
                       steps=[{'id':'tips-legacy-step','title':'KEPT_STEP','text':'KEPT_ACTION',
                               'note':'HIDDEN_TIP_STEP','warnings':['KEPT_WARNING']}])
        block_article={'id':'tips-block','title':'Blocks','blocks':[
            {'type':'paragraph','text':'HIDDEN_TIP_BLOCK_INTRO'},
            {'type':'note','text':'HIDDEN_TIP_BLOCK_NOTE'},
            {'type':'step','step':{'id':'tips-block-step','title':'KEPT_BLOCK_STEP',
                'text':'KEPT_BLOCK_ACTION','blocks':[
                    {'type':'note','text':'HIDDEN_TIP_NESTED'},
                    {'type':'paragraph','text':'KEPT_STEP_PARAGRAPH'}]}},
            {'type':'paragraph','text':'KEPT_FOLLOWING'},
            {'type':'note','text':'HIDDEN_TIP_TRAILING'},
            {'type':'warning','text':'KEPT_BLOCK_WARNING'}]}
        tips_only={'id':'tips-only','title':'Tips only',
                   'paragraphs':['HIDDEN_TIP_FALLBACK'],
                   'steps':[{'id':'tips-unused-step','title':'HIDDEN_TIP_UNUSED_STEP'}],
                   'blocks':[{'type':'note','text':'HIDDEN_TIP_ONLY'}]}
        self.data['sections'][0]['articles'].extend([block_article,tips_only])
        storage.validate(self.data)
        self.publish(self.data)
        original=(storage.ROOT/'data.json').read_bytes()
        response=self.get('/data.json')
        self.assertEqual(response.status_code,200)
        self.assertNotIn('HIDDEN_TIP',response.text)
        for text in ('KEPT_ACTION','KEPT_WARNING','KEPT_STEP_PARAGRAPH','KEPT_FOLLOWING','KEPT_BLOCK_WARNING'):
            self.assertIn(text,response.text)
        source=self.get('/api/editor',self.key).json()['data']
        self.assertEqual(source['sections'][0]['articles'][0]['paragraphs'],['HIDDEN_TIP_INTRO'])
        self.assertEqual(source['sections'][0]['articles'][0]['steps'][0]['note'],'HIDDEN_TIP_STEP')
        preview=self.client.post('/api/editor/preview',headers=self.headers,
            json={'data':self.data,'permissions':['model'],'ui_variant':'full'})
        self.assertEqual(preview.status_code,200)
        self.assertNotIn('HIDDEN_TIP',preview.text)
        selected=','.join([article['id'],'tips-block','tips-only'])
        for kind in ('html','word','pdf'):
            response=self.get('/api/export/'+kind+'?articles='+selected)
            self.assertEqual(response.status_code,200)
            if kind=='html':
                text=response.text
            elif kind=='word':
                with zipfile.ZipFile(io.BytesIO(response.content)) as archive:
                    text=archive.read('word/document.xml').decode()
            else:
                text=''.join(p.extract_text() or '' for p in PdfReader(io.BytesIO(response.content)).pages)
            self.assertNotIn('HIDDEN_TIP',text)
            self.assertIn('KEPT_ACTION',text)
            self.assertIn('KEPT_STEP_PARAGRAPH',text)
            self.assertIn('KEPT_FOLLOWING',text)
        self.assertEqual((storage.ROOT/'data.json').read_bytes(),original)
    def test_hidden_articles_keep_source_and_filter_every_reader_surface(self):
        article=self.data['sections'][0]['articles'][0]
        article.update(hidden=True, title='HIDDEN_DRAFT_ARTICLE', paragraphs=['HIDDEN_DRAFT_BODY'])
        article['images']=[{'src':'media/private.png','caption':'Hidden image'}]
        article['steps']=[]
        article['blocks']=[]
        self.data['sections'][0]['articles'][1]['links']=[article['id']]
        self.publish(self.data)
        visible=self.get('/data.json').json()
        self.assertNotIn(article['id'],[a['id'] for s in visible['sections'] for a in s['articles']])
        self.assertNotIn(article['id'],[key for s in visible['sections'] for a in s['articles'] for key in a['links']])
        self.assertEqual(self.get('/media/private.png').status_code,404)
        for kind in ('html','word','pdf'):
            response=self.get('/api/export/'+kind)
            self.assertEqual(response.status_code,200)
            if kind=='html':self.assertNotIn(b'HIDDEN_DRAFT_BODY',response.content)
            if kind=='word':
                with zipfile.ZipFile(io.BytesIO(response.content)) as archive:
                    self.assertNotIn(b'HIDDEN_DRAFT_BODY',archive.read('word/document.xml'))
            if kind=='pdf':self.assertNotIn('HIDDEN_DRAFT_BODY',''.join(p.extract_text() or '' for p in PdfReader(io.BytesIO(response.content)).pages))
        source=self.get('/api/editor',self.key).json()['data']
        self.assertTrue(source['sections'][0]['articles'][0]['hidden'])
        self.assertEqual(source['sections'][0]['articles'][0]['paragraphs'],['HIDDEN_DRAFT_BODY'])
        self.data['sections'][0]['articles'][0]['hidden']=False
        self.publish(self.data)
        self.assertIn(article['id'],[a['id'] for s in self.get('/data.json').json()['sections'] for a in s['articles']])
        self.assertEqual(self.get('/media/private.png').status_code,200)
    def test_hidden_section_is_reversible_and_empty_groups_disappear(self):
        self.data['sections'][0]['hidden']=True
        self.publish(self.data)
        self.assertNotIn(self.data['sections'][0]['id'],[s['id'] for s in self.get('/data.json').json()['sections']])
        self.assertTrue(self.get('/api/editor',self.key).json()['data']['sections'][0]['hidden'])
        self.data['sections'][0]['hidden']=False
        self.publish(self.data)
        self.assertIn(self.data['sections'][0]['id'],[s['id'] for s in self.get('/data.json').json()['sections']])
    def test_page_counts_do_not_block_downloads(self):
        started,release=threading.Event(),threading.Event()
        def count(documentation,*,count_pages=False):
            self.assertTrue(count_pages)
            started.set()
            self.assertTrue(release.wait(10))
            return 1
        results=[]
        with patch.object(exports,'export_pdf',side_effect=count):
            worker=threading.Thread(target=lambda:results.append(self.get('/api/export/pages')))
            worker.start()
            try:
                self.assertTrue(started.wait(5))
                for format in ('word','html'):
                    response=self.get('/api/export/'+format)
                    self.assertEqual(response.status_code,200,response.text[:200] if not response.is_success else '')
                    self.assertIn('attachment',response.headers['content-disposition'])
            finally:
                release.set();worker.join(10)
        self.assertFalse(worker.is_alive())
        self.assertEqual(results[0].status_code,200)
    def test_large_html_is_streamed_with_all_media(self):
        path=storage.ROOT/'media'/'large.mp4'
        with path.open('wb') as file:file.truncate(49*1024*1024)
        model=storage.validate(self.data,files=True)
        from ventgr_docs.schema import Video
        model.sections[0].articles[0].videos.append(Video(src='media/large.mp4',caption='Large recording'))
        from ventgr_docs.main import WEB_ROOT
        sizes=[len(chunk) for chunk in exports.export_html_chunks(model,WEB_ROOT)]
        self.assertGreater(sum(sizes),49*1024*1024*4//3)
        self.assertLess(max(sizes),4*1024*1024)
    def test_same_visible_set_json_files_export(self):
        response=self.get('/data.json');self.assertEqual(response.status_code,200)
        raw=response.text
        self.assertNotIn('СЕКРЕТ',raw)
        self.assertNotIn('private.png',raw)
        self.assertEqual(self.get('/media/private.png').status_code,404)
        self.assertEqual(self.get('/api/documents/file-private/download').status_code,404)
        self.assertEqual(self.get('/api/documents/file-private/preview').status_code,404)
        self.assertEqual(self.get('/api/documents.zip?ids=file-public,file-private').status_code,404)
        self.assertEqual(self.get('/api/export/pdf?articles=secret-article').status_code,404)
        self.assertEqual(self.get('/documents/private.txt').status_code,404)
        self.assertEqual(self.get('/.history/anything.json').status_code,404)
        archive=self.get('/api/documents.zip?ids=file-public')
        self.assertEqual(zipfile.ZipFile(io.BytesIO(archive.content)).namelist(),['file-public.txt'])
    def test_all_any_codes_without_dot(self):
        provider_state['codes']=['model']
        self.assertNotIn('secret-article',self.get('/data.json','external').text)
        provider_state['codes']=['results']
        self.assertNotIn('secret-article',self.get('/data.json','external').text)
        provider_state['codes']=['model','results']
        self.assertIn('secret-article',self.get('/data.json','external').text)
        self.assertEqual(self.get('/media/private.png','external').status_code,200)
        provider_state['codes']=['model','admin']
        self.assertIn('secret-article',self.get('/data.json','external').text)
    def test_authenticated_documentation(self):
        self.data['access']='authenticated';self.publish(self.data)
        self.assertEqual(self.get('/data.json').status_code,401)
        self.assertEqual(self.get('/media/projects.png').status_code,401)
        self.assertEqual(self.get('/api/export/pdf').status_code,401)
        self.assertEqual(self.get('/data.json','external').status_code,200)
    def test_external_session_revocation_expiration_failure(self):
        response=self.client.post('/api/session',json={'token':'external'});self.assertEqual(response.status_code,200)
        self.assertTrue(self.get('/api/context').json()['authenticated'])
        provider_state['mode']='revoked';self.assertEqual(self.get('/data.json').status_code,401)
        provider_state['mode']='expired';self.assertEqual(self.get('/data.json').status_code,401)
        provider_state['mode']='down';self.assertEqual(self.get('/data.json').status_code,503)
        provider_state.update(mode='ok',codes=['unknown.code']);self.assertEqual(self.get('/data.json').status_code,503)
    def test_editor_separate_grant_and_csrf(self):
        provider_state['codes']=['admin']
        self.assertEqual(self.get('/api/editor','external').status_code,403)
        provider_state['codes']=['documentation.edit']
        self.assertEqual(self.get('/api/editor','external').status_code,200)
        self.assertEqual(self.client.put('/api/editor',json=self.data).status_code,403)
        self.client.post('/api/session',json={'token':self.key})
        self.assertEqual(self.client.put('/api/editor',json=self.data).status_code,403)
        self.assertEqual(self.client.put('/api/editor',json=self.data,headers={'X-Ventgr-Action':'edit','Origin':'https://evil.invalid'}).status_code,403)
    def test_author_ticket_single_use(self):
        response=self.client.post('/api/author-ticket',headers=self.headers)
        self.assertEqual(response.status_code,200)
        ticket=response.json()['ticket']
        self.assertEqual(self.client.post('/api/session',json={'ticket':ticket}).status_code,200)
        self.assertTrue(self.get('/api/context').json()['editor'])
        self.assertEqual(self.client.post('/api/session',json={'ticket':ticket},headers={'X-Ventgr-Action':'edit'}).status_code,401)
    def test_variant_whole_instruction(self):
        a=self.data['sections'][0]['articles'][0]
        a['variants']={'mvp':{'paragraphs':['MVP: другое расположение команды'],'steps':[{'id':'mvp-step','title':'Команда','text':'Сохранён полный порядок действий'}]}}
        self.publish(self.data);provider_state['variant']='mvp'
        response=self.get('/data.json','external');self.assertEqual(response.status_code,200)
        article=response.json()['sections'][0]['articles'][0]
        self.assertEqual(article['steps'][0]['id'],'mvp-step')
        self.assertEqual(article['variants'],{})
        self.assertEqual(article['paragraphs'],[])
        self.assertNotIn('MVP:',response.text)
        self.assertEqual(article['steps'][0]['text'],'Сохранён полный порядок действий')
    def test_schema_links_duplicates_and_missing_files(self):
        tests=[]
        bad=copy.deepcopy(self.data);bad['sections'][0]['articles'][0]['links']=['missing'];tests.append(bad)
        bad=copy.deepcopy(self.data);bad['sections'][0]['articles'][0]['requires']={'all':['not-real']};tests.append(bad)
        bad=copy.deepcopy(self.data);bad['sections'][1]['articles'][0]['id']=bad['sections'][0]['articles'][0]['id'];tests.append(bad)
        bad=copy.deepcopy(self.data);bad['sections'][0]['articles'][0]['images']=[{'src':'media/missing.png','caption':'a'}];tests.append(bad)
        bad=copy.deepcopy(self.data);bad['sections'][0]['articles'][0]['images']=[{'src':'../escape.png','caption':'a'}];tests.append(bad)
        bad=copy.deepcopy(self.data);bad['sections'][0]['articles'][0]['description']='bad\x00text';tests.append(bad)
        for data in tests:
            result=self.client.post('/api/editor/validate',headers=self.headers,json=data)
            self.assertEqual(result.status_code,422,result.text)
    @patch("ventgr_docs.storage.KEEP_HISTORY", True)
    def test_atomic_conflict_and_restore(self):
        first=self.get('/api/editor',self.key).json();self.data['version']='changed'
        saved=self.client.put('/api/editor',headers={**self.headers,'If-Match':first['revision']},json=self.data)
        self.assertEqual(saved.status_code,200,saved.text)
        self.assertEqual(self.client.put('/api/editor',headers={**self.headers,'If-Match':first['revision']},json=self.data).status_code,409)
        history=self.get('/api/history',self.key).json();self.assertEqual(len(history),1)
        restored=self.client.post('/api/history/'+history[0]['revision'],headers={**self.headers,'If-Match':saved.json()['revision']})
        self.assertEqual(restored.status_code,200,restored.text)
        self.assertEqual(self.get('/api/editor',self.key).json()['data']['version'],self.example['version'])
        self.assertEqual(len(self.get('/api/history',self.key).json()),2)
    @patch("ventgr_docs.storage.KEEP_HISTORY", False)
    def test_save_without_local_history(self):
        first=self.get('/api/editor',self.key).json()
        self.data['version']='without-local-history'
        saved=self.client.put('/api/editor',headers={**self.headers,'If-Match':first['revision']},json=self.data)
        self.assertEqual(saved.status_code,200,saved.text)
        self.assertEqual(self.get('/api/editor',self.key).json()['data']['version'],self.data['version'])
        self.assertFalse((storage.ROOT/'.history').exists())
        self.assertEqual(self.get('/api/history',self.key).json(),[])
        directory=storage.ROOT/'.history';directory.mkdir()
        (directory/(first['revision']+'.json')).write_text(json.dumps(self.example))
        self.assertEqual(self.get('/api/history',self.key).json(),[])
        response=self.client.post('/api/history/'+first['revision'],headers={**self.headers,'If-Match':saved.json()['revision']})
        self.assertEqual(response.status_code,404)
        self.assertEqual(self.get('/api/editor',self.key).json()['data']['version'],self.data['version'])
    def test_concurrent_writers_only_one_wins(self):
        from concurrent.futures import ThreadPoolExecutor
        _,revision=storage.load()
        def save(i):
            data=copy.deepcopy(self.data);data['version']='thread-'+str(i)
            try:storage.save(data,revision);return 200
            except Exception as e:return getattr(e,'status_code',500)
        with ThreadPoolExecutor(max_workers=4) as pool:statuses=list(pool.map(save,range(4)))
        self.assertEqual(sorted(statuses),[200,409,409,409])
        storage.load()
    def test_external_json_change_conflicts(self):
        _,revision=storage.load();self.data['version']='manual';self.publish(self.data)
        response=self.client.put('/api/editor',json=self.data,headers={**self.headers,'If-Match':revision})
        self.assertEqual(response.status_code,409)
    def test_upload_and_preview_escaped_documents(self):
        image=(storage.ROOT/'media'/'projects.png').read_bytes()
        response=self.client.post('/api/files?name=uploaded.png',headers=self.headers,content=image)
        self.assertEqual(response.status_code,200,response.text)
        self.assertTrue(storage.safe_path(response.json()['src']).is_file())
        self.assertEqual(self.client.post('/api/files?name=wrong.png',headers=self.headers,content=b'wrong').status_code,422)
        self.assertEqual(self.client.post('/api/files?name=wrong.exe',headers=self.headers,content=b'wrong').status_code,415)
        self.assertEqual(self.client.post('/api/files?name=wrong.docx',headers=self.headers,content=b'wrong').status_code,422)
        preview=self.get('/api/documents/file-public/preview')
        self.assertEqual(preview.status_code,200);self.assertIn('&lt;script&gt;',preview.text);self.assertNotIn('<script>',preview.text)
    def test_word_excel_previews(self):
        from docx import Document
        from openpyxl import Workbook
        d=Document();d.add_heading('Документ',1);d.add_paragraph('<script>');d.add_table(1,1).cell(0,0).text='Ячейка'
        path=storage.ROOT/'documents'/'preview.docx';d.save(path)
        html=exports.preview_file(path);self.assertIn('Ячейка',html);self.assertIn('&lt;script&gt;',html)
        wb=Workbook();ws=wb.active;ws['A1']='Кириллица';ws['B1']='<img onerror=bad>'
        path=storage.ROOT/'documents'/'preview.xlsx';wb.save(path)
        html=exports.preview_file(path);self.assertIn('Кириллица',html);self.assertNotIn('<img onerror',html)
    def test_exports_pdf_word_html(self):
        first=self.data['sections'][0]['articles'][0]['id']
        pdf=self.get('/api/export/pdf');self.assertEqual(pdf.status_code,200,pdf.text[:200] if pdf.status_code!=200 else '')
        reader=PdfReader(io.BytesIO(pdf.content));text='\n'.join(p.extract_text() for p in reader.pages)
        self.assertIn(self.example['title'],text);self.assertIn('Оглавление',text);self.assertTrue(reader.outline);self.assertNotIn('СЕКРЕТ',text)
        docx=self.get('/api/export/word?articles='+first);self.assertEqual(docx.status_code,200)
        with zipfile.ZipFile(io.BytesIO(docx.content)) as archive:
            xml=archive.read('word/document.xml').decode();self.assertIn('Heading1',xml);self.assertNotIn('СЕКРЕТ',xml)
        html=self.get('/api/export/html');self.assertEqual(html.status_code,200)
        self.assertIn('window.__VENTGR_OFFLINE__',html.text);self.assertIn('data:image/png;base64,',html.text)
        self.assertNotIn('СЕКРЕТ',html.text);self.assertNotIn('src="assets/',html.text);self.assertNotIn('href="assets/',html.text)
        self.assertNotIn(self.key,html.text);self.assertNotIn('private.png',html.text)
        if os.environ.get('VENTGR_VERIFY_OUTPUT'):
            target=Path(os.environ['VENTGR_VERIFY_OUTPUT']);target.mkdir(exist_ok=True)
            (target/'documentation.pdf').write_bytes(pdf.content)
            (target/'documentation.docx').write_bytes(docx.content)
            (target/'documentation.html').write_bytes(html.content)
    def test_word_reference_labels_match_included_articles(self):
        from xml.etree import ElementTree
        first = self.data['sections'][0]['articles'][0]
        other = next(a for section in self.data['sections'] for a in section['articles']
                     if a['id'] not in {first['id'], 'secret-article'})
        self.data['references'][0]['shown_in'] = [
            {'tag': 'Руководство', 'text': first['title']},
            {'tag': 'Руководство', 'text': other['title']},
            {'tag': 'Руководство', 'text': 'СЕКРЕТНАЯ СТАТЬЯ'},
            {'tag': 'Руководство', 'text': 'MISSING_GUIDE_TARGET'},
            {'tag': 'Интерфейс', 'text': 'KEEP_INTERFACE_LABEL'},
        ]
        self.publish(self.data)
        response = self.get('/api/export/word?articles=' + first['id'])
        self.assertEqual(response.status_code, 200)
        with zipfile.ZipFile(io.BytesIO(response.content)) as package:
            root = ElementTree.fromstring(package.read('word/document.xml'))
        ns = {'w': 'http://schemas.openxmlformats.org/wordprocessingml/2006/main'}
        text = '\n'.join(''.join(n.text or '' for n in p.findall('.//w:t', ns))
                         for p in root.findall('.//w:p', ns))
        self.assertIn('Руководство ' + first['title'], text)
        for title in (other['title'], 'СЕКРЕТНАЯ СТАТЬЯ', 'MISSING_GUIDE_TARGET'):
            self.assertNotIn('Руководство ' + title, text)
        self.assertIn('Интерфейс KEEP_INTERFACE_LABEL', text)

    def test_video_is_omitted_from_word_and_pdf_exports(self):
        article = self.data['sections'][0]['articles'][0]
        article['videos'] = [{'src': 'media/export-video.mp4', 'caption': 'EXPORT_VIDEO_CAPTION'}]
        (storage.ROOT / 'media' / 'export-video.mp4').write_bytes(b'0000ftypTEST')
        self.publish(self.data)
        query = '?articles=' + article['id']

        word = self.get('/api/export/word' + query)
        self.assertEqual(word.status_code, 200)
        with zipfile.ZipFile(io.BytesIO(word.content)) as package:
            word_text = package.read('word/document.xml').decode()
            relationships = package.read('word/_rels/document.xml.rels')
        self.assertNotIn(b'/hyperlink', relationships)

        pdf = self.get('/api/export/pdf' + query)
        self.assertEqual(pdf.status_code, 200)
        pdf_text = '\n'.join(page.extract_text() for page in PdfReader(io.BytesIO(pdf.content)).pages)

        for text in (word_text, pdf_text):
            self.assertNotIn('EXPORT_VIDEO_CAPTION', text)
            self.assertNotIn('export-video.mp4', text)

        html = self.get('/api/export/html' + query)
        self.assertEqual(html.status_code, 200)
        self.assertIn('EXPORT_VIDEO_CAPTION', html.text)

    def test_offline_policy(self):
        self.data['sections'][0]['articles'][0]['offline_allowed']=False;self.publish(self.data)
        self.assertEqual(self.get('/api/export/html').status_code,403)
        self.assertEqual(self.get('/api/export/pdf').status_code,200)
    def test_preview_not_authorization(self):
        response=self.client.post('/api/editor/preview',headers=self.headers,json={'data':self.data,'permissions':['model','results'],'ui_variant':'full'})
        self.assertEqual(response.status_code,200,response.text);self.assertIn('secret-article',response.text)
        self.assertNotIn('secret-article',self.get('/data.json').text)
    def test_ranges_and_no_service_files(self):
        r=self.client.get('/media/projects.png',headers={'Range':'bytes=0-9'});self.assertEqual(r.status_code,206);self.assertEqual(len(r.content),10)
        for path in ['/media/../.state/author.key','/.state/author.key','/assets/../../src/ventgr_docs/access.py']:
            self.assertEqual(self.get(path).status_code,404)

    def test_native_word_lists_and_inline_step_media(self):
        from docx import Document
        from docx.oxml.ns import qn
        data=copy.deepcopy(self.example)
        article=next(a for s in data['sections'] for a in s['articles'] if a.get('steps'))
        article['items']=['Первый пункт','Второй пункт'];article['ordered']=True
        article['warnings']=['Важное условие']
        article['steps'][0]['images']=[{'src':'media/projects.png','caption':'Иллюстрация действия'}]
        article['steps'][0]['items']=['Включить «Редактирование».','Нажать кнопку сценариев.']
        article['steps'][0]['ordered']=False
        article['steps'].append({'id':'next-list-step','title':'Следующий шаг',
                                 'items':['Третий пункт','Четвёртый пункт'],'ordered':True})
        model=storage.validate(data,files=True)
        word=exports.export_docx(model)
        document=Document(io.BytesIO(word))
        xml=document.element.xml
        self.assertIn('numPr',xml);self.assertEqual(len(document.inline_shapes),3)
        numbering=document.part.numbering_part.element
        self.assertEqual(list(numbering).index(numbering.findall(qn('w:abstractNum'))[-1]) + 1,
                         list(numbering).index(numbering.findall(qn('w:num'))[0]))
        list_ids = {}
        for paragraph in document.paragraphs:
            if paragraph.text in ('Первый пункт','Второй пункт','Третий пункт','Четвёртый пункт'):
                list_ids[paragraph.text] = paragraph._p.pPr.numPr.numId.val
        self.assertEqual(list_ids['Первый пункт'], list_ids['Второй пункт'])
        self.assertEqual(list_ids['Третий пункт'], list_ids['Четвёртый пункт'])
        self.assertNotEqual(list_ids['Первый пункт'], list_ids['Третий пункт'])
        for num_id in set(list_ids.values()):
            override = numbering.xpath(f'./w:num[@w:numId="{num_id}"]/w:lvlOverride[@w:ilvl="0"]/w:startOverride')
            self.assertEqual([start.get(qn('w:val')) for start in override], ['1'])
        bullets=numbering.xpath('./w:abstractNum/w:lvl[w:numFmt/@w:val="bullet"]')
        self.assertTrue(any(lvl.xpath('./w:rPr/w:color[@w:val="FF6F31"]',namespaces={'w':'http://schemas.openxmlformats.org/wordprocessingml/2006/main'}) for lvl in bullets))
        self.assertIn('Важное условие',xml)
        self.assertLess(xml.index('Иллюстрация действия'),xml.index('Важное условие'))
        path=storage.ROOT/'documents'/'preview.docx';path.write_bytes(word)
        self.assertIn('data:image/png;base64,',exports.preview_file(path))

    def test_selected_word_section_starts_with_section_heading(self):
        from docx import Document
        from urllib.parse import unquote
        section = self.data['sections'][0]
        self.data['description'] = 'Описание продукта'
        self.publish(self.data)
        response = self.get('/api/export/word?section=' + section['id'])
        self.assertEqual(response.status_code, 200)
        name = response.headers['content-disposition'].split("UTF-8''", 1)[1]
        self.assertEqual(unquote(name), section['title'].replace(' ', '_') + '.docx')
        document = Document(io.BytesIO(response.content))
        heading = next(p for p in document.paragraphs if p.style.name == 'Heading 1')
        self.assertEqual(heading.text, section['title'])
        self.assertFalse(heading.paragraph_format.page_break_before)
        self.assertFalse(any(p.style.name == 'Title' for p in document.paragraphs))
        self.assertEqual([p.text for p in document.paragraphs[:3]],
                         [self.data['product'], section['title'], self.data['description']])
        self.assertRegex(document.paragraphs[3].text, r'^Сформировано: \d{2}\.\d{2}\.\d{4}')

        article = next(a for a in section['articles'] if a['id'] == 'project-create')
        response = self.get('/api/export/word?articles=' + article['id'])
        self.assertEqual(response.status_code, 200)
        name = response.headers['content-disposition'].split("UTF-8''", 1)[1]
        self.assertEqual(unquote(name), 'Создание_проекта.docx')

    def test_all_export_formats_name_the_selected_content(self):
        from urllib.parse import unquote
        cases = (
            ('?articles=project-create', 'Создание_проекта'),
            ('?section=projects', 'Общее_руководство'),
            ('?articles=project-create,project-save', 'Создание_проекта_и_Открытие_и_сохранение_проекта'),
            ('', self.data['title'].replace(' ', '_')),
        )
        for query, stem in cases:
            for kind, extension in (('word', 'docx'), ('pdf', 'pdf'), ('html', 'html')):
                with self.subTest(query=query, kind=kind):
                    response = self.get('/api/export/' + kind + query)
                    self.assertEqual(response.status_code, 200)
                    name = response.headers['content-disposition'].split("UTF-8''", 1)[1]
                    self.assertEqual(unquote(name), stem + '.' + extension)
    def test_cross_process_writers(self):
        import subprocess,sys
        _,revision=storage.load()
        code="from ventgr_docs import storage; import time; from fastapi import HTTPException; d,_=storage.load(); d.version='child'; time.sleep(.15);\ntry: storage.save(d.model_dump(mode='json'),'"+revision+"'); print(200)\nexcept HTTPException as e: print(e.status_code)"
        children=[subprocess.Popen([sys.executable,'-c',code],stdout=subprocess.PIPE,stderr=subprocess.PIPE) for _ in range(2)]
        responses=[p.communicate(timeout=10) for p in children]
        self.assertEqual(sorted(int(out.strip()) for out,err in responses),[200,409],responses)
    def test_invalid_api_shapes_and_variant_identifiers(self):
        self.assertEqual(self.client.post('/api/session',json=[]).status_code,422)
        self.assertEqual(self.client.post('/api/session',json={'ticket':{}}).status_code,401)
        self.assertEqual(self.client.post('/api/editor/preview',headers=self.headers,json={}).status_code,422)
        self.assertEqual(self.client.post('/api/editor/preview',headers=self.headers,json={'data':self.data,'permissions':[{}]}).status_code,422)
        data=copy.deepcopy(self.data);a=data['sections'][0]['articles'][0]
        a['variants']={'mvp':{'steps':[{'id':next(s for s in reversed(data['sections']) if s['articles'])['articles'][-1]['id'],'title':'x','text':'y'}]}}
        self.assertEqual(self.client.post('/api/editor/validate',headers=self.headers,json=data).status_code,422)
    def test_pdf_long_table_cell(self):
        data=copy.deepcopy(self.example);data['sections']=data['sections'][:1];data['sections'][0]['articles']=data['sections'][0]['articles'][:1]
        article=data['sections'][0]['articles'][0];article['links']=[];article['table']={'columns':['Текст'],'rows':[['Длинное содержимое. '*450]]}
        data['changelog']=[]
        model=storage.validate(data,files=True)
        reader=PdfReader(io.BytesIO(exports.export_pdf(model)))
        self.assertGreater(len(reader.pages),3)

    def test_print_exports_use_readable_image_preview(self):
        from PIL import Image
        Image.new('RGB',(800,600),'red').save(storage.ROOT/'media/full.png')
        Image.new('RGB',(240,120),'green').save(storage.ROOT/'media/readable.png')
        self.data={k:self.data[k] for k in ('schema_version','access','title','product','version','updated')}
        self.data['sections']=[{'id':'guide','title':'Guide','articles':[{
            'id':'example','title':'Example','images':[{
                'src':'media/full.png','preview_src':'media/readable.png','caption':'Readable fields'}]}]}]
        model=storage.validate(self.data,files=True)
        with zipfile.ZipFile(io.BytesIO(exports.export_docx(model))) as package:
            images=[package.read(n) for n in package.namelist() if n.startswith('word/media/')]
        self.assertEqual(len(images),1)
        self.assertEqual(Image.open(io.BytesIO(images[0])).size,(240,120))
        pdf=PdfReader(io.BytesIO(exports.export_pdf(model)))
        self.assertEqual([im.image.size for page in pdf.pages for im in page.images],[(240,120)])

    def test_prefix_and_restart_preserve_saved_materials(self):
        import subprocess,sys,urllib.request,urllib.error
        _,revision=storage.load();self.data['version']='persisted-version';storage.save(self.data,revision)
        env=dict(os.environ,VENTGR_BASE_PATH='/manual')
        def start():
            child=subprocess.Popen([sys.executable,'-m','ventgr_docs'],env=env,stdout=subprocess.DEVNULL,stderr=subprocess.PIPE)
            deadline=time.monotonic()+15
            while time.monotonic()<deadline:
                if child.poll() is not None:self.fail(child.communicate()[1].decode())
                try:
                    with urllib.request.urlopen('http://127.0.0.1:8000/healthz',timeout=.2):return child
                except (OSError,urllib.error.URLError):time.sleep(.05)
            child.terminate();self.fail(child.communicate()[1].decode())
        for i in range(2):
            child=start()
            try:
                for path in ['/manual/','/manual/assets/js/features.js','/manual/media/projects.png']:
                    with urllib.request.urlopen('http://127.0.0.1:8000'+path) as response:self.assertEqual(response.status,200)
                with urllib.request.urlopen('http://127.0.0.1:8000/manual/data.json') as response:self.assertEqual(json.load(response)['version'],'persisted-version')
                with self.assertRaises(urllib.error.HTTPError):urllib.request.urlopen('http://127.0.0.1:8000/data.json')
            finally:child.terminate();child.communicate(timeout=5)

    def test_https_proxy_origin_and_secure_cookie(self):
        import ventgr_docs.main as main
        previous=main.PUBLIC_ORIGIN;main.PUBLIC_ORIGIN='https://docs.example.invalid'
        try:
            rejected=self.client.post('/api/session',json={'token':self.key},headers={'Origin':'https://other.invalid'})
            self.assertEqual(rejected.status_code,403)
            response=self.client.post('/api/session',json={'token':self.key},headers={'Origin':main.PUBLIC_ORIGIN})
            self.assertEqual(response.status_code,200);self.assertIn('Secure',response.headers['set-cookie'])
        finally:main.PUBLIC_ORIGIN=previous

if __name__=='__main__':unittest.main(verbosity=2)
