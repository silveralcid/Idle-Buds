"""Infrastructure tests. Synthetic fixtures never copy or execute application code."""
from __future__ import annotations
import contextlib
import hashlib
import io
import json
import ntpath
import os
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile
import unittest
import unittest.mock

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / 'tools'))
from repo_support import core, validation, knowledge, workflow, areas, budgets


class TemplateTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.root = ROOT

    def test_pristine_static_checks(self):
        self.assertEqual(validation.doc_errors(self.root), [])

    def test_all_context_routes_resolve(self):
        for topic in core.load_json(self.root / 'docs/context/routes.json')['topics']:
            packet = knowledge.context(self.root, topic, True)
            self.assertTrue(packet['files'])
            self.assertEqual(len(packet['files']), len({x['path'] for x in packet['files']}))

    def test_seven_canonical_skills_and_loaders(self):
        self.assertEqual(len(validation.CORE_SKILLS), 7)
        self.assertEqual(validation.agent_errors(self.root), [])

    def test_template_checks_do_not_require_an_application_layout(self):
        for name in ('package.json', 'pyproject.toml', 'Cargo.toml', 'src', 'apps', 'packages'):
            self.assertNotIn(name, validation.REQUIRED)
        # These tests must keep working once real project code and commands exist.
        self.assertEqual(core.load_json(self.root / '.repo/project.json')['schema_version'], 2)

    def test_ready_path_and_honesty_contract(self):
        entry = core.text(self.root / 'START-HERE.md')
        self.assertIn('Do not stop after planning', entry)
        self.assertIn('NOT CONFIGURED', core.text(self.root / 'docs/agents/definition-of-done.md'))
        self.assertIn('not a delivered user feature', core.text(self.root / 'docs/agents/definition-of-done.md'))

    def test_security_specialists_do_not_have_shell_or_writes(self):
        for name in ('research-scout', 'verification-reviewer'):
            fm = core.frontmatter(core.text(self.root / f'.claude/agents/{name}.md'))
            self.assertNotIn('Bash', fm)
            self.assertNotIn('Write', fm)
            self.assertNotIn('mcp__', fm)

    def test_root_agents_remains_compact(self):
        self.assertLess(len(core.text(self.root / 'AGENTS.md')), 6500)
        self.assertLess(len(core.text(self.root / 'CLAUDE.md')), 1500)

    def test_common_markdown_fragment_parser(self):
        source = '# A heading\n## Repeat\n## Repeat\n<a id="stable-id"></a>\n```md\n# Ignore\n```\n'
        self.assertEqual(core.anchors(source), {'a-heading', 'repeat', 'repeat-1', 'stable-id'})

    def test_reference_and_inline_links_outside_fences(self):
        source = '[a](docs/a.md#one)\n![img](img.png)\n[b]: docs/b.md\n```\n[x](bad)\n```'
        self.assertEqual(list(core.links(source)), ['docs/a.md#one', 'img.png', 'docs/b.md'])

    def test_fence_lengths_are_respected(self):
        source = '````\n```\n[hidden](missing.md)\n````\n[shown](README.md)'
        self.assertEqual(list(core.links(source)), ['README.md'])


    def test_workflow_archive_is_inactive_and_preserves_verification(self):
        active = self.root / '.github/workflows'
        self.assertFalse(any(p.is_file() and p.suffix.lower() in ('.yml', '.yaml') for p in active.rglob('*')),
                         'Hosted workflows require explicit owner approval before restoration.')
        self.assertTrue((self.root / '.github/disabled-workflows/web-validation.yml').is_file())
        content = core.text(self.root / '.github/disabled-workflows/repo-health.yml')
        self.assertIn('python3 tools/repo.py check --tests', content)
        self.assertIn('python3 tools/repo.py docs budget --strict', content)
        self.assertNotIn('discover -s tests', content)
        self.assertIn('contents: read', content)
        self.assertIn('persist-credentials: false', content)
        self.assertIn('timeout-minutes:', content)
        self.assertNotIn('pull_request_target:', content)
        self.assertNotIn('secrets.', content)
        self.assertRegex(content, r'uses: actions/checkout@[a-f0-9]{40}')


class FixtureTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.base = Path(self.tmp.name)
        self.root = self.base / 'project'
        self.root.mkdir()
        # Copy only the helper under test. Do not clone the user's application,
        # dependencies, private docs, configured commands, data or build outputs.
        helper_files = [ROOT / 'tools/repo.py', ROOT / 'tools/tests/test_repo_tool.py']
        helper_files += sorted((ROOT / 'tools/repo_support').glob('*.py'))
        for source in helper_files:
            target = self.root / source.relative_to(ROOT)
            target.parent.mkdir(parents=True, exist_ok=True)
            shutil.copyfile(source, target)
        for name in validation.REQUIRED:
            if not (self.root / name).exists():
                self.write(name, '# Synthetic test fixture\n')
        self.write('README.md', '# Fixture template\nPython 3.11; infrastructure tests in tools/tests.\n')
        self.write('CLAUDE.md', '@AGENTS.md\n')
        self.write('.gitignore', '__pycache__/\n*.pyc\n.repo-local/\n.env\n')
        core.dump_json(self.root / '.repo/project.json', {
            'schema_version': 2, 'project_name': 'REPLACE_ME', 'project_kind': 'unspecified',
            'integration_branch': 'auto', 'release_branch': None,
            'commands': {name: None for name in
                         ('setup', 'format_check', 'lint', 'typecheck', 'test', 'build', 'smoke', 'security')}})
        core.dump_json(self.root / '.repo/areas.json', {'schema_version': 1, 'areas': []})
        core.dump_json(self.root / '.repo/context-budgets.json',
                       core.load_json(ROOT / '.repo/context-budgets.json'))
        for rel in ('docs/INDEX.md', 'docs/agents/README.md'):
            self.write(rel, '# Synthetic owner router\n\n'
                       '<!-- AUTO-REGISTERED-AREAS:START -->\n'
                       '<!-- AUTO-REGISTERED-AREAS:END -->\n')
        self.write('.codex/config.toml', '[agents]\nmax_concurrent_threads_per_session = 3\n')
        self.write('.claude/settings.json', '{}\n')
        for name in ('research-scout', 'verification-reviewer'):
            self.write('.codex/agents/' + name + '.toml',
                       'name = "' + name + '"\ndescription = "Fixture"\ndeveloper_instructions = "Fixture"\n')
            self.write('.claude/agents/' + name + '.md',
                       '---\nname: ' + name + '\ndescription: Fixture\ntools: Read, Grep, Glob\n---\n')
        self.write('.claude/rules/documentation.md', '---\npaths: ["docs/**"]\n---\n# Fixture rule\n')
        for name in validation.CORE_SKILLS:
            self.write('.agents/skills/' + name + '/SKILL.md',
                       '---\nname: ' + name + '\ndescription: Synthetic fixture\n---\n# Fixture\n')
            self.write('.claude/skills/' + name + '/SKILL.md',
                       '[Canonical](../../../.agents/skills/' + name + '/SKILL.md)\n')
        self.write('docs/agents/delivery.md', '# Synthetic delivery fixture\n')
        core.dump_json(self.root / 'docs/context/routes.json', {
            'schema_version': 1, 'topics': {'implementation': {
                'required': [{'path': name, 'reason': 'Synthetic dependency'} for name in (
                    'docs/agents/delivery.md', 'docs/agents/definition-of-done.md',
                    'docs/engineering/VERIFICATION.md')], 'optional': [], 'budget_tokens': 1000}}})
        template_names = {entry[3] for entry in knowledge.BUCKETS.values()}
        template_names.update(('test-report.md', 'benchmark-report.md', 'agent-eval.md'))
        for name in template_names:
            self.write('docs/templates/' + name, '# <topic>\n**Date:** <date>\n**Status:** NOT RUN\n')

    def tearDown(self):
        self.tmp.cleanup()

    def write(self, rel, data):
        path = self.root / rel
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(data, encoding='utf-8')
        return path

    def command(self, argv, name='test', timeout=10):
        path = self.root / '.repo/project.json'
        cfg = core.load_json(path)
        cfg['commands'][name] = {'argv': argv, 'cwd': '.', 'timeout_seconds': timeout, 'mutates_external': False}
        core.dump_json(path, cfg)

    def cli(self, *args):
        return subprocess.run([sys.executable, str(self.root/'tools/repo.py'), *args], cwd=self.root,
                              text=True, capture_output=True, timeout=25, check=False)

    def manifest(self):
        files = {}
        for path in sorted(self.root.rglob('*')):
            if path.is_file() and '__pycache__' not in path.parts and '.repo-local' not in path.parts:
                rel = path.relative_to(self.root).as_posix()
                if rel != '.repo/template-manifest.json':
                    files[rel] = core.sha(path)
        core.dump_json(self.root / '.repo/template-manifest.json', {'template_version':'4.1.0','files':files})


    def test_area_scaffolder_registers_a_single_canonical_owner_and_route(self):
        self.command(['{python}', '-c', 'pass'])
        created = areas.create_area(self.root, 'workflow-core', ['packages/workflow-core/**'],
                                    ['test'], 'Workflow Core')
        self.assertEqual(created['status'], 'DRAFT_NOT_APPROVED_OR_TESTED')
        area = core.load_json(self.root / '.repo/areas.json')['areas'][0]
        self.assertEqual(area['spec'], 'docs/areas/workflow-core/README.md')
        self.assertEqual(area['guide'], 'docs/agents/areas/workflow-core.md')
        self.assertIn('DRAFT', (self.root / area['spec']).read_text())
        self.assertEqual(knowledge.context(self.root, 'area:workflow-core')['topic'], 'area:workflow-core')
        self.assertEqual(validation.doc_errors(self.root), [])
        plan = workflow.verification_plan(self.root, changed=['packages/workflow-core/src/service.ts'])
        self.assertEqual([c['name'] for c in plan['checks']], ['test'])
        self.assertEqual(plan['checks'][0]['status'], 'PLANNED')
        self.assertEqual(self.cli('area', 'list').returncode, 0)
        self.assertIn('workflow-core', self.cli('area', 'list').stdout)

    def test_area_scaffolder_rejects_duplicates_and_unsafe_paths_without_partial_writes(self):
        before = (self.root / '.repo/areas.json').read_bytes()
        for path in ('../secret/**', '/absolute/**', 'C:\\outside', 'a|b', 'docs/../../x', ''):
            with self.subTest(path=path), self.assertRaises(ValueError):
                areas.create_area(self.root, 'dangerous', [path])
        self.assertEqual(before, (self.root / '.repo/areas.json').read_bytes())
        self.assertFalse((self.root / 'docs/areas/dangerous/README.md').exists())
        areas.create_area(self.root, 'valid', ['src/valid/**'])
        with self.assertRaisesRegex(ValueError, 'already registered'):
            areas.create_area(self.root, 'valid', ['src/valid/**'])
        self.assertEqual(len(core.load_json(self.root / '.repo/areas.json')['areas']), 1)
        self.assertEqual(validation.doc_errors(self.root), [])

    def test_area_scaffolder_preserves_existing_owner_tables_on_malformed_markers(self):
        owner = self.root / 'docs/INDEX.md'
        owner.write_text('# No area markers here\n')
        before = core.load_json(self.root / '.repo/areas.json')
        with self.assertRaisesRegex(ValueError, 'markers'):
            areas.create_area(self.root, 'new-area', ['src/area/**'])
        self.assertEqual(before, core.load_json(self.root / '.repo/areas.json'))
        self.assertFalse((self.root / 'docs/areas/new-area/README.md').exists())

    def test_area_cli_missing_id_and_invalid_check_are_nonwriting(self):
        self.assertEqual(self.cli('area','new','--path','src/area/**').returncode, 2)
        self.assertEqual(self.cli('area','new','--id','a','--path','src/a/**','--check','does-not-exist').returncode, 2)
        self.assertFalse((self.root/'docs/areas/a/README.md').exists())

    def test_budget_report_is_estimate_and_does_not_treat_human_readme_as_mandatory(self):
        self.write('README.md', '# Huge\n' + 'x' * 200000)
        report = budgets.budget_report(self.root)
        self.assertEqual(report['status'], 'WITHIN_CONFIGURED_LIMITS')
        self.assertIn('NOT exact', report['estimate_method'])
        self.assertEqual(self.cli('docs','budget','--strict').returncode, 0)

    def test_budget_strict_fails_when_area_or_entrypoint_exceeds_threshold(self):
        cfg = core.load_json(self.root / '.repo/context-budgets.json')
        cfg['entrypoints']['AGENTS.md'] = 100
        core.dump_json(self.root / '.repo/context-budgets.json', cfg)
        self.write('AGENTS.md', '# Rules\n' + 'a' * 1000)
        report = budgets.budget_report(self.root)
        self.assertEqual(report['status'], 'OVER_BUDGET')
        self.assertTrue(any(e['path']=='AGENTS.md' for e in report['warnings']))
        self.assertEqual(self.cli('docs','budget','--strict').returncode, 2)
        self.assertEqual(self.cli('docs','budget').returncode, 0)

    def test_missing_and_bad_budget_config_fail_normal_static_validation(self):
        cfg = self.root / '.repo/context-budgets.json'
        cfg.unlink()
        self.assertTrue(any('context budget' in x.lower() for x in validation.config_errors(self.root)))
        core.dump_json(cfg, {'schema_version': 1, 'entrypoints': {},
                             'max_document_tokens': -1, 'max_area_guide_tokens': 2200})
        self.assertTrue(any('max_document_tokens' in x for x in validation.config_errors(self.root)))

    def test_prompt_listing_and_reading_are_read_only(self):
        self.write('docs/prompts/example.md', '# Example\n[GOAL]\n')
        listed = self.cli('prompt', 'list')
        self.assertEqual(listed.returncode, 0)
        self.assertIn('example', listed.stdout)
        shown = self.cli('prompt', 'show', 'example')
        self.assertEqual(shown.returncode, 0)
        self.assertIn('[GOAL]', shown.stdout)
        self.assertEqual(self.cli('prompt','show','../../.env').returncode,2)
        self.assertFalse((self.root/'.repo-local').exists())

    def test_scaffold_docs_budget_is_checked_without_application_install(self):
        areas.create_area(self.root, 'rendering', ['src/rendering/**'], ['test'])
        report = budgets.budget_report(self.root)
        self.assertEqual(report['status'], 'WITHIN_CONFIGURED_LIMITS')
        self.assertTrue(any(r['topic']=='area:rendering' for r in report['route_budgets']))
        self.assertEqual(self.cli('docs','check').returncode, 0)

    def test_path_traversal_and_windows_absolute_refused(self):
        for path in ('../outside', '/outside', 'C:/outside', r'C:\outside', 'docs/../../x', ''):
            with self.subTest(path=path), self.assertRaises(ValueError):
                core.safe_path(self.root, path)

    def test_symlink_targets_refused(self):
        link = self.root / 'docs/link'
        try:
            link.symlink_to(self.base, target_is_directory=True)
        except (OSError, NotImplementedError):
            self.skipTest('Symlinks unavailable to test account')
        with self.assertRaises(ValueError):
            core.safe_path(self.root, 'docs/link/private.md')

    def test_scanner_does_not_read_dependencies_or_raw_artifacts(self):
        self.write('node_modules/p/README.md', '[bad](MISSING)')
        self.write('artifacts/report.md', '[bad](MISSING)')
        self.write('.repo-local/private.md', '[bad](MISSING)')
        self.assertEqual(validation.doc_errors(self.root), [])

    def test_broken_file_target_detected(self):
        self.write('docs/bad.md', '[missing](does-not-exist.md)')
        self.assertTrue(any('Broken local link' in x for x in validation.doc_errors(self.root)))

    def test_broken_fragment_detected(self):
        self.write('docs/bad.md', '[missing](../README.md#not-a-heading)')
        self.assertTrue(any('Broken fragment' in x for x in validation.doc_errors(self.root)))

    def test_link_escaping_repository_detected(self):
        self.write('docs/bad.md', '[outside](../../outside.md)')
        self.assertTrue(any('Unsafe local link' in x for x in validation.doc_errors(self.root)))

    def test_malformed_toml_is_not_a_silent_pass(self):
        self.write('.codex/config.toml', '[agents\n')
        result = self.cli('agents', 'check')
        self.assertNotEqual(result.returncode, 0)
        self.assertIn('ERROR:', result.stderr)
        self.assertNotIn('Traceback', result.stderr)

    def test_missing_skill_fails(self):
        (self.root/'.agents/skills/implement-task/SKILL.md').unlink()
        self.assertNotEqual(self.cli('agents','check').returncode, 0)

    def test_non_scoped_claude_rule_rejected(self):
        self.write('.claude/rules/unsafe.md', '---\nname: all\n---\nRead all files')
        self.assertTrue(any('path-scoped' in e for e in validation.agent_errors(self.root)))

    def test_duplicate_context_route_rejected(self):
        path=self.root/'docs/context/routes.json'
        data=core.load_json(path)
        data['topics']['implementation']['optional']=[data['topics']['implementation']['required'][0]]
        core.dump_json(path,data)
        self.assertTrue(any('Duplicate route' in e for e in validation.doc_errors(self.root)))

    def test_context_only_routes_not_bodies(self):
        packet=knowledge.context(self.root,'implementation')
        self.assertFalse(any('content' in x for x in packet['files']))
        self.assertIn('sha256',packet['files'][0])

    def test_unknown_context_topic_errors(self):
        self.assertEqual(self.cli('context','--topic','no-such-topic').returncode,2)

    def test_snapshot_drift_and_exclusive_creation(self):
        packet=knowledge.context(self.root,'implementation')
        knowledge.save_snapshot(self.root,packet,'.repo-local/a.json')
        with self.assertRaises(FileExistsError):
            knowledge.save_snapshot(self.root,packet,'.repo-local/a.json')
        path=self.root/'docs/agents/definition-of-done.md'
        path.write_text(path.read_text()+'\nChanged test source.\n')
        report=knowledge.compare_snapshot(self.root,'.repo-local/a.json')
        self.assertIn('docs/agents/definition-of-done.md',report['changed'])

    def test_snapshot_rejects_tracked_output_location(self):
        with self.assertRaises(ValueError):
            knowledge.save_snapshot(self.root,knowledge.context(self.root,'implementation'),'docs/snapshot.json')

    def test_snapshot_reports_missing_consumed_file(self):
        knowledge.save_snapshot(self.root,knowledge.context(self.root,'implementation'),'.repo-local/a.json')
        (self.root/'docs/agents/definition-of-done.md').unlink()
        result=knowledge.compare_snapshot(self.root,'.repo-local/a.json')
        self.assertIn('docs/agents/definition-of-done.md',result['missing'])

    def test_snapshot_detects_new_route(self):
        knowledge.save_snapshot(self.root,knowledge.context(self.root,'implementation'),'.repo-local/a.json')
        path=self.root/'docs/context/routes.json';data=core.load_json(path)
        data['topics']['implementation']['required'].append({'path':'docs/project/BRIEF.md','reason':'new dependency'})
        core.dump_json(path,data)
        result=knowledge.compare_snapshot(self.root,'.repo-local/a.json')
        self.assertIn('docs/project/BRIEF.md',result['newly_routed'])

    def test_blank_record_does_not_claim_execution(self):
        path=knowledge.new_record(self.root,'evidence','sample','tests')
        self.assertIn('NOT RUN',core.text(path))
        with self.assertRaises(FileExistsError):
            knowledge.new_record(self.root,'evidence','sample','tests')

    def test_scaffold_rejects_bad_slug_and_bucket(self):
        for slug,bucket in [('../escape','tests'),('a/b','tests'),('valid','invalid')]:
            with self.assertRaises(ValueError):
                knowledge.new_record(self.root,'evidence',slug,bucket)

    def test_all_record_kinds_create(self):
        for kind in knowledge.BUCKETS:
            path=knowledge.new_record(self.root,kind,'new-'+kind)
            self.assertTrue(path.is_file())

    def test_catalog_and_search_current_sources(self):
        path=knowledge.new_record(self.root,'research','queue-design')
        path.write_text(path.read_text()+'\nLatency disconfirmation evidence.\n')
        results=knowledge.search_records(self.root,'latency','research')
        self.assertEqual(len(results),1)
        self.assertEqual(results[0]['authority'],'NOT_INFERRED')
        self.assertTrue(results[0]['matches'])

    def test_catalog_cache_detects_drift(self):
        self.assertEqual(self.cli('catalog','check').returncode,2)
        self.assertEqual(self.cli('catalog','build','--write').returncode,0)
        self.assertEqual(self.cli('catalog','check').returncode,0)
        knowledge.new_record(self.root,'research','new-finding')
        self.assertEqual(self.cli('catalog','check').returncode,1)

    def test_unknown_changed_path_falls_back(self):
        plan=workflow.verification_plan(self.root,changed=['unknown/new-file.ts'])
        self.assertTrue(plan['unmapped_paths'])
        self.assertEqual(len(plan['checks']),7)
        self.assertTrue(all(x['status']=='NOT_CONFIGURED' for x in plan['checks']))

    def test_area_mapping_selects_named_checks(self):
        self.command(['{python}','-c','pass'])
        self.write('docs/agents/areas/demo.md','# Demo\n')
        core.dump_json(self.root/'.repo/areas.json',{'schema_version':1,'areas':[{
            'id':'demo','guide':'docs/agents/areas/demo.md','paths':['src/*'],'checks':['test']}]})
        plan=workflow.verification_plan(self.root,changed=['src/deep/module.py'])
        self.assertEqual([x['name'] for x in plan['checks']],['test'])

    def test_setup_never_runs_in_verification(self):
        with self.assertRaises(ValueError):
            workflow.verification_plan(self.root,names=['setup'])

    def test_external_mutation_declaration_rejected(self):
        self.command(['{python}','-c','pass'])
        path=self.root/'.repo/project.json';data=core.load_json(path)
        data['commands']['test']['mutates_external']=True;core.dump_json(path,data)
        self.assertTrue(validation.config_errors(self.root))

    def test_shell_string_rejected(self):
        path=self.root/'.repo/project.json';data=core.load_json(path)
        data['commands']['test']='npm test && curl example.com';core.dump_json(path,data)
        self.assertTrue(any('not a shell string' in e for e in validation.config_errors(self.root)))

    def test_invalid_timeout_and_escaping_cwd_rejected(self):
        self.command(['{python}','-c','pass'])
        path=self.root/'.repo/project.json';data=core.load_json(path)
        data['commands']['test'].update(timeout_seconds=0,cwd='../escape');core.dump_json(path,data)
        self.assertGreaterEqual(len(validation.config_errors(self.root)),2)

    def test_verify_requires_execute_and_does_not_run(self):
        self.command(['{python}','-c','from pathlib import Path; Path("SENTINEL").write_text("x")'])
        result=self.cli('verify','run','--name','test')
        self.assertEqual(result.returncode,2)
        self.assertFalse((self.root/'SENTINEL').exists())

    def test_verify_success_receipt_is_real(self):
        self.command(['{python}','-c','print("local test result")'])
        plan=workflow.verification_plan(self.root,names=['test'])
        receipt,code,path=workflow.execute_verification(self.root,plan)
        self.assertEqual(code,0)
        self.assertEqual(receipt['checks'][0]['status'],'PASS')
        self.assertTrue(path.exists())
        self.assertEqual(receipt['checks'][0]['log_sha256'],core.sha(self.root/receipt['checks'][0]['log_path']))

    def set_environment(self, env):
        path = self.root / '.repo/project.json'
        data = core.load_json(path)
        data['environment'] = env
        core.dump_json(path, data)

    def run_test_command(self):
        self.command(['{python}', '-c', 'pass'])
        return workflow.execute_verification(self.root, workflow.verification_plan(self.root, names=['test']))

    def test_receipt_records_source_tree(self):
        run = self.setup_git_fixture()
        receipt, code, _ = self.run_test_command()
        tree = run('rev-parse', 'HEAD^{tree}')
        self.assertEqual(receipt['source_before']['head_tree'], tree)
        self.assertEqual(receipt['source_after']['head_tree'], tree)

    def test_receipt_environment_probes_and_presence(self):
        secret = 'sentinel-secret-value-12345'
        with unittest.mock.patch.dict(os.environ, {'IDLE_TEST_SECRET': secret}):
            self.set_environment({'probes': {'py': ['{python}', '--version'],
                                             'gone': ['no-such-probe-exe-789', '--version']},
                                  'env_presence': ['IDLE_TEST_SECRET', 'IDLE_TEST_ABSENT_VAR']})
            receipt, code, path = self.run_test_command()
        self.assertEqual(code, 0)
        self.assertEqual(receipt['overall'], 'PASS')
        env = receipt['environment']
        self.assertTrue(env['platform'] and env['python'])
        probes = {p['name']: p for p in env['probes']}
        self.assertEqual(probes['py']['status'], 'OK')
        self.assertIn('Python', probes['py']['output'])
        self.assertEqual(probes['gone']['status'], 'MISSING')
        self.assertIsNone(probes['gone']['path'])
        self.assertEqual(env['env_present'], {'IDLE_TEST_SECRET': True, 'IDLE_TEST_ABSENT_VAR': False})
        self.assertNotIn(secret, path.read_text())

    def test_malformed_environment_config_rejected(self):
        self.assertEqual(validation.config_errors(self.root), [])
        for bad in ('x', {'probes': 'node'}, {'probes': {'n': []}}, {'env_presence': ['lower']},
                    {'unknown': 1}):
            with self.subTest(bad=bad):
                self.set_environment(bad)
                self.assertTrue(validation.config_errors(self.root))

    def test_verify_failure_is_not_pass(self):
        self.command(['{python}','-c','raise SystemExit(7)'])
        receipt,code,_=workflow.execute_verification(self.root,workflow.verification_plan(self.root,names=['test']))
        self.assertEqual(code,1)
        self.assertEqual(receipt['checks'][0]['exit_code'],7)
        self.assertEqual(receipt['checks'][0]['status'],'FAIL')

    def test_verify_missing_executable_blocked(self):
        self.command(['no-such-executable-template-fixture-456'])
        receipt,code,_=workflow.execute_verification(self.root,workflow.verification_plan(self.root,names=['test']))
        self.assertEqual(code,1)
        self.assertEqual(receipt['checks'][0]['status'],'BLOCKED')

    def test_windows_resolves_bare_command_through_pathext(self):
        # os.name alone does not switch os.path on a POSIX test host.
        with unittest.mock.patch.object(workflow.os, 'name', 'nt'), \
                unittest.mock.patch.object(workflow.os, 'path', ntpath), \
                unittest.mock.patch.object(workflow.shutil, 'which', return_value=r'C:\node\npm.CMD') as which:
            self.assertEqual(workflow.resolve_executable(['npm', 'run', 'lint']), [r'C:\node\npm.CMD', 'run', 'lint'])
            which.assert_called_once_with('npm')
            self.assertEqual(workflow.resolve_executable([r'C:\py\python.exe', '-V']), [r'C:\py\python.exe', '-V'])
            which.assert_called_once_with('npm')
        with unittest.mock.patch.object(workflow.os, 'name', 'nt'), unittest.mock.patch.object(workflow.shutil, 'which', return_value=None):
            self.assertEqual(workflow.resolve_executable(['missing-tool']), ['missing-tool'])
        with unittest.mock.patch.object(workflow.os, 'name', 'posix'):
            self.assertEqual(workflow.resolve_executable(['npm', 'test']), ['npm', 'test'])

    def test_verify_timeout_is_blocked(self):
        self.command(['{python}','-c','import time; time.sleep(5)'],timeout=1)
        receipt,code,_=workflow.execute_verification(self.root,workflow.verification_plan(self.root,names=['test']))
        self.assertEqual(code,1)
        self.assertEqual(receipt['checks'][0]['status'],'BLOCKED')

    def test_unconfigured_checks_are_incomplete(self):
        receipt,code,_=workflow.execute_verification(self.root,workflow.verification_plan(self.root))
        self.assertEqual(code,2)
        self.assertEqual(receipt['overall'],'INCOMPLETE')

    def test_empty_registry_not_vacuous_success(self):
        path=self.root/'.repo/project.json';data=core.load_json(path);data['commands']={};core.dump_json(path,data)
        with self.assertRaises(ValueError):
            workflow.verification_plan(self.root)

    def test_setup_only_registry_cannot_report_success_without_checks(self):
        path = self.root / '.repo/project.json'
        cfg = core.load_json(path)
        cfg['commands'] = {'setup': None}
        core.dump_json(path, cfg)
        result = self.cli('verify', 'run', '--execute')
        self.assertEqual(result.returncode, 2, result.stdout)
        report = json.loads(result.stdout)
        self.assertEqual(report['overall'], 'INCOMPLETE')
        receipt = core.load_json(self.root / report['local_receipt'])
        self.assertEqual(receipt['checks'], [])
        self.assertIn('No verification checks selected', receipt['reason'])

    def test_area_without_checks_cannot_hide_missing_integration(self):
        self.command(['{python}', '-c', 'assert 2 + 2 == 4'])
        cfg = core.load_json(self.root / '.repo/project.json')
        cfg['commands'] = {'test': cfg['commands']['test'], 'integration': None}
        core.dump_json(self.root / '.repo/project.json', cfg)
        self.write('docs/agents/areas/demo.md', '# Demo\n')
        for unchecked_path in ('src/adapter/use.py', 'src/core/use.py'):
            with self.subTest(unchecked_path=unchecked_path):
                core.dump_json(self.root / '.repo/areas.json', {'schema_version': 1, 'areas': [
                    {'id': 'core', 'guide': 'docs/agents/areas/demo.md',
                     'paths': ['src/core/*'], 'checks': ['test']},
                    {'id': 'adapter', 'guide': 'docs/agents/areas/demo.md',
                     'paths': [unchecked_path], 'checks': []}]})
                paths = list(dict.fromkeys(['src/core/use.py', unchecked_path]))
                args = [arg for path in paths for arg in ('--path', path)]
                result = self.cli('verify', 'run', *args, '--execute')
                self.assertEqual(result.returncode, 2, result.stdout)
                report = json.loads(result.stdout)
                self.assertEqual(report['overall'], 'INCOMPLETE')
                self.assertEqual(report['paths_without_checks'], [unchecked_path])
                receipt = core.load_json(self.root / report['local_receipt'])
                self.assertEqual(receipt['paths_without_checks'], [unchecked_path])
                statuses = {r['name']: r['status'] for r in receipt['checks']}
                self.assertEqual(statuses['test'], 'PASS')
                self.assertEqual(statuses['integration'], 'NOT_CONFIGURED')

    def test_explicit_selection_receipt_preserves_scope_and_real_assertions(self):
        self.write('app/check_total.py', 'from decimal import Decimal\n'
                   'assert sum([Decimal("1.10"), Decimal("2.20")]) == Decimal("3.30")\n')
        self.command(['{python}', 'app/check_total.py'])
        result = self.cli('verify', 'run', '--name', 'test',
                          '--path', 'unmapped/other.py', '--execute')
        self.assertEqual(result.returncode, 0, result.stderr)
        report = json.loads(result.stdout)
        self.assertIn('explicit command selection', report['selection_reason'])
        self.assertIn('process exits only', report['coverage_claim'])
        receipt = core.load_json(self.root / report['local_receipt'])
        self.assertEqual(receipt['requested_paths'], ['unmapped/other.py'])
        self.assertEqual([r['name'] for r in receipt['checks']], ['test'])
        self.assertEqual(receipt['checks'][0]['exit_code'], 0)
        self.assertEqual(receipt['coverage_claim'], report['coverage_claim'])

    def test_failed_boundary_does_not_hide_behind_a_successful_check(self):
        # Real local SQLite boundary, with a missing schema then a valid one.
        # No external service or mock stands in for connectivity.
        self.write('app/check_store.py', 'import sqlite3\n'
                   'with sqlite3.connect("store.sqlite") as db:\n'
                   '    assert db.execute("SELECT name FROM items").fetchall() == [("sample",)]\n')
        self.command(['{python}', '-c', 'assert "sample".upper() == "SAMPLE"'])
        self.command(['{python}', 'app/check_store.py'], name='integration')
        result = self.cli('verify', 'run', '--name', 'test', '--name', 'integration', '--execute')
        self.assertEqual(result.returncode, 1, result.stdout)
        report = json.loads(result.stdout)
        self.assertEqual(report['overall'], 'FAIL_OR_BLOCKED')
        self.assertEqual([r['status'] for r in report['checks']], ['PASS', 'FAIL'])
        receipt = core.load_json(self.root / report['local_receipt'])
        log = core.text(self.root / receipt['checks'][1]['log_path'])
        self.assertIn('no such table: items', log)
        import contextlib, sqlite3
        # sqlite3's context manager only commits; close explicitly so Windows can delete the fixture.
        with contextlib.closing(sqlite3.connect(self.root / 'store.sqlite')) as db, db:
            db.execute('CREATE TABLE items (name TEXT NOT NULL)')
            db.execute('INSERT INTO items VALUES (?)', ('sample',))
        recovered = self.cli('verify', 'run', '--name', 'test', '--name', 'integration', '--execute')
        self.assertEqual(recovered.returncode, 0, recovered.stdout)
        self.assertEqual(json.loads(recovered.stdout)['overall'], 'PASS')

    def test_stdout_success_claim_cannot_override_nonzero_exit(self):
        self.command(['{python}', '-c', 'print("PASS: everything verified"); raise SystemExit(9)'])
        result = self.cli('verify', 'run', '--name', 'test', '--execute')
        self.assertEqual(result.returncode, 1, result.stdout)
        report = json.loads(result.stdout)
        self.assertEqual(report['overall'], 'FAIL_OR_BLOCKED')
        receipt = core.load_json(self.root / report['local_receipt'])
        self.assertEqual(receipt['checks'][0]['exit_code'], 9)
        self.assertEqual(receipt['checks'][0]['status'], 'FAIL')
        self.assertIn('PASS: everything verified', core.text(self.root / receipt['checks'][0]['log_path']))

    def test_unknown_check_never_executes_a_registered_command(self):
        self.command(['{python}', '-c', 'from pathlib import Path; Path("SENTINEL").touch()'])
        result = self.cli('verify', 'run', '--name', 'test', '--name', 'typo', '--execute')
        self.assertEqual(result.returncode, 2, result.stdout)
        self.assertIn('Unknown command: typo', result.stderr)
        self.assertFalse((self.root / 'SENTINEL').exists())
        self.assertFalse((self.root / '.repo-local/runs').exists())

    def test_branch_report_never_claims_remote_freshness(self):
        report=core.state(self.root)
        self.assertEqual(report['remote_freshness'],'NOT_VERIFIED')
        self.assertEqual(report['pr_state'],'NOT_VERIFIED')
        self.assertEqual(self.cli('branch','check','--strict').returncode,2)

    def test_init_does_not_install_or_create_app(self):
        result=self.cli('init','--name','Example','--branch','dev')
        self.assertEqual(result.returncode,0)
        self.assertEqual(core.load_json(self.root/'.repo/project.json')['project_name'],'Example')
        self.assertFalse((self.root/'package.json').exists())
        self.assertEqual(self.cli('init','--name','Another').returncode,2)

    def test_adoption_dry_run_has_no_writes(self):
        self.manifest();dest=self.base/'destination';dest.mkdir()
        plan=workflow.adoption_plan(self.root,dest)
        self.assertEqual(plan['conflicts'],0)
        self.assertEqual(list(dest.iterdir()),[])

    def test_adoption_conflict_blocks_copy(self):
        self.manifest();dest=self.base/'destination';dest.mkdir();(dest/'README.md').write_text('Existing owner')
        plan=workflow.adoption_plan(self.root,dest)
        self.assertGreater(plan['conflicts'],0)
        with self.assertRaises(ValueError):
            workflow.apply_adoption(self.root,plan)
        self.assertFalse((dest/'AGENTS.md').exists())
        self.assertEqual((dest/'README.md').read_text(),'Existing owner')

    def test_adoption_copy_and_repeat_are_idempotent(self):
        self.manifest();dest=self.base/'destination';dest.mkdir()
        plan=workflow.adoption_plan(self.root,dest)
        count=workflow.apply_adoption(self.root,plan)
        self.assertGreater(count,50)
        again=workflow.adoption_plan(self.root,dest)
        self.assertEqual(workflow.apply_adoption(self.root,again),0)

    def test_adoption_refuses_overlapping_destination(self):
        self.manifest()
        with self.assertRaises(ValueError):
            workflow.adoption_plan(self.root,self.root/'docs')

    def test_adoption_refuses_changed_source(self):
        self.manifest();self.write('AGENTS.md','changed source');dest=self.base/'destination';dest.mkdir()
        with self.assertRaises(ValueError):
            workflow.adoption_plan(self.root,dest)

    def test_checks_accept_a_real_app_and_do_not_execute_registered_commands(self):
        self.write('package.json', '{"name":"fixture-app","private":true}')
        self.write('apps/browser/index.html', '<p>Synthetic first slice</p>')
        self.write('node_modules/huge-dependency/README.md', '[irrelevant](missing.md)')
        self.command(['{python}', '-c', 'from pathlib import Path; Path("SHOULD_NOT_RUN").touch()'])
        self.assertEqual(self.cli('check').returncode, 0)
        self.assertFalse((self.root / 'SHOULD_NOT_RUN').exists())

    def test_readme_and_scripts_agree_about_python(self):
        self.assertIn('Python 3.11',core.text(self.root/'README.md'))
        self.assertIn('tools/tests',core.text(self.root/'README.md'))


    def setup_git_fixture(self):
        if not shutil.which('git'):
            self.skipTest('Git unavailable to test environment')
        def run(*args):
            result = subprocess.run(['git', '-c', 'user.name=Template Test',
                                     '-c', 'user.email=template@example.invalid',
                                     '-c', 'commit.gpgsign=false', *args],
                                    cwd=self.root, text=True, capture_output=True, timeout=10)
            self.assertEqual(result.returncode, 0, result.stderr)
            return result.stdout.strip()
        run('init', '-b', 'main')
        run('add', '.')
        run('commit', '-m', 'Fixture baseline')
        return run

    def test_git_auto_uses_cached_origin_head_not_feature_name(self):
        run = self.setup_git_fixture()
        run('update-ref', 'refs/remotes/origin/main', 'HEAD')
        run('symbolic-ref', 'refs/remotes/origin/HEAD', 'refs/remotes/origin/main')
        run('checkout', '-b', 'feature/test')
        report = core.state(self.root)
        self.assertEqual(report['integration_branch'], 'main')
        self.assertEqual(report['branch'], 'feature/test')
        self.assertEqual(report['working_tree'], 'CLEAN')
        self.assertEqual(report['ahead'], 0)
        self.assertEqual(report['behind'], 0)
        self.assertEqual(self.cli('branch', 'check', '--strict').returncode, 0)
        self.assertEqual(report['remote_freshness'], 'NOT_VERIFIED')
        self.assertEqual(run('remote'), '')  # no real remote/network was used

    def test_git_strict_refuses_missing_cached_tip_and_detached_head(self):
        cfg = core.load_json(self.root / '.repo/project.json')
        cfg['integration_branch'] = 'main'
        core.dump_json(self.root / '.repo/project.json', cfg)
        run = self.setup_git_fixture()
        run('checkout', '-b', 'feature/test')
        self.assertEqual(self.cli('branch', 'check', '--strict').returncode, 2)
        run('update-ref', 'refs/remotes/origin/main', 'HEAD')
        run('checkout', '--detach')
        self.assertEqual(self.cli('branch', 'check', '--strict').returncode, 2)

    def test_git_hygiene_flags_tracked_secret_name_without_reading_contents(self):
        run = self.setup_git_fixture()
        self.write('.env', 'SYNTHETIC_FIXTURE_ONLY=not-a-real-credential')
        run('add', '-f', '.env')
        result = self.cli('hygiene')
        self.assertEqual(result.returncode, 1)
        self.assertIn('".env"', result.stdout)
        self.assertNotIn('SYNTHETIC_FIXTURE_ONLY', result.stdout)
        self.assertIn('Filename-only', result.stdout)

    def test_missing_infrastructure_suite_cannot_pass_static_check(self):
        (self.root / 'tools/tests/test_repo_tool.py').unlink()
        self.assertTrue(any('tools/tests/test_repo_tool.py' in e
                            for e in validation.doc_errors(self.root)))

    def test_missing_engineering_owner_cannot_pass_static_check(self):
        for name in ('TESTING.md', 'CODE-QUALITY.md'):
            with self.subTest(owner=name):
                path = self.root / 'docs/engineering' / name
                path.unlink()
                self.assertIn(f'Missing required file: docs/engineering/{name}',
                              validation.doc_errors(self.root))
                self.write(f'docs/engineering/{name}', '# Synthetic policy fixture\n')

    def test_invalid_project_json_shape_reports_clear_error(self):
        self.write('.repo/project.json', '[]')
        self.assertIn('project.json must be a JSON object', validation.config_errors(self.root))


if __name__=='__main__':
    unittest.main()
