"""Navigation metadata checks on an isolated model, without working content."""
import copy, unittest
from pydantic import ValidationError
from ventgr_docs.schema import Documentation
from ventgr_docs import access, exports

class NavigationTopicsTests(unittest.TestCase):
    def setUp(self):
        self.data = {'schema_version':2,'access':'public','title':'Guide','product':'Product','version':'1','updated':'2026-12-09','sections':[{'id':'guide','title':'Guide','layout':'articles','navigation_groups':[{'id':'topic-open','title':'Open'},{'id':'topic-private','title':'Private'}],'articles':[{'id':'first','title':'First','navigation_group':'topic-open','steps':[{'id':'first-step','title':'Open it','navigation_title':'Open','text':'Action'}],'table':{'id':'first-table','navigation_title':'Check values','columns':['Value'],'rows':[['One']]}},{'id':'second','title':'Second','navigation_group':'topic-private','paragraphs':['Private content'],'requires':{'all':['admin']}}]}]}
    def test_group_references_and_global_anchor_ids(self):
        Documentation.model_validate(self.data)
        for mutate in [lambda d:d['sections'][0]['articles'][0].update(navigation_group='unknown'),lambda d:d['sections'][0]['navigation_groups'][0].update(id='first-step'),lambda d:d['sections'][0]['articles'][0]['table'].update(id='first-step')]:
            value=copy.deepcopy(self.data);mutate(value)
            with self.assertRaises(ValidationError):Documentation.model_validate(value)
    def test_table_navigation_requires_identifier_and_title(self):
        for field in ['id','navigation_title']:
            value=copy.deepcopy(self.data);value['sections'][0]['articles'][0]['table'].pop(field)
            with self.assertRaises(ValidationError):Documentation.model_validate(value)
    def test_hidden_and_unselected_groups_are_removed(self):
        model=Documentation.model_validate(self.data)
        view=access.visible(model,access.Principal())
        self.assertEqual([g.id for g in view.sections[0].navigation_groups],['topic-open'])
        self.assertNotIn('Private',view.model_dump_json())
        selection=exports.selected(model,articles='second')
        self.assertEqual([g.id for g in selection.sections[0].navigation_groups],['topic-private'])
        self.assertEqual(len(model.sections[0].navigation_groups),2)
    def test_old_content_defaults_and_variant_table_ownership(self):
        value=copy.deepcopy(self.data);value['sections'][0].pop('navigation_groups')
        for article in value['sections'][0]['articles']:article.pop('navigation_group')
        model=Documentation.model_validate(value)
        self.assertEqual(model.sections[0].navigation_groups,[])
        self.assertEqual(model.sections[0].articles[1].navigation_group,'')
        value=copy.deepcopy(self.data);table=copy.deepcopy(value['sections'][0]['articles'][0]['table'])
        value['sections'][0]['articles'][0]['variants']={'mvp':{'table':table}}
        Documentation.model_validate(value)
        value['sections'][0]['articles'][1]['variants']={'mvp':{'table':table}}
        with self.assertRaises(ValidationError):Documentation.model_validate(value)

if __name__=='__main__':unittest.main()
