import asyncio
import json
import os
import subprocess
import unittest
from unittest.mock import patch

import httpx
from fastapi.testclient import TestClient
from pydantic import ValidationError

from python_service.app import app, cancellable
from python_service.contracts import Agent, Chat
from python_service.graph import chat_events, model_input, run_agent

PAGE = {'title': 'Projects', 'path': '/projects?q=1', 'text': 'Visible projects', 'capturedAt': 'now'}


def response_events(*items, text='', event_type='response.completed', response=None):
    events = []
    if text:
        events.append({'type': 'response.output_text.delta', 'item_id': 'message', 'delta': text})
        items += ({'id': 'message', 'type': 'message', 'role': 'assistant', 'content': [{'type': 'output_text', 'text': text, 'annotations': []}]},)
    events += [{'type': 'response.output_item.done', 'item': item} for item in items]
    events.append({'type': event_type, 'response': response or {'usage': {'input_tokens': 100, 'output_tokens': 20}}})
    return httpx.Response(200, text=''.join('data: ' + json.dumps(event) + '\n\n' for event in events))


def call(name, args=None):
    return {'type': 'function_call', 'name': name, 'call_id': 'call_' + name, 'arguments': json.dumps(args or {})}


class GraphTests(unittest.IsolatedAsyncioTestCase):
    async def test_server_tool_then_text(self):
        requests = []
        def upstream(request):
            requests.append(json.loads(request.content))
            return response_events(call('get_current_page_path')) if len(requests) == 1 else response_events(text='You are on Projects.')
        data = Chat(messages=[{'id': 'u1', 'role': 'user', 'parts': [{'type': 'text', 'text': 'Where am I?'}]}], pageContext=PAGE, costConnection='connection')
        async with httpx.AsyncClient(transport=httpx.MockTransport(upstream)) as client:
            events = [event async for event in chat_events(data, client, 'test')]
        self.assertEqual(len(requests), 2)
        self.assertEqual(json.loads(requests[1]['input'][-1]['output']), {'path': '/projects?q=1'})
        self.assertIn({'type': 'text-delta', 'id': 'message', 'delta': 'You are on Projects.'}, events)
        self.assertEqual(events[-1]['finishReason'], 'stop')
        costs = events[-1]['messageMetadata']['costEvents']
        self.assertEqual(next(iter(costs.values()))['connection'], 'connection')
        self.assertGreater(next(iter(costs.values()))['usd'], 0)

    async def test_questionnaire_resume_keeps_call_id_and_costs(self):
        questions = {'questions': [{'question': 'Which?', 'choices': ['A', 'B', 'C']}]}
        data = Chat(messages=[], destinations=[])
        async with httpx.AsyncClient(transport=httpx.MockTransport(lambda _: response_events(call('ask_user', questions)))) as client:
            events = [event async for event in chat_events(data, client, 'test')]
        self.assertEqual(events[-1]['finishReason'], 'tool-calls')
        resumed = Chat(messages=[{'id': 'a1', 'role': 'assistant', 'parts': [{'type': 'tool-ask_user', 'toolCallId': 'call_ask_user', 'state': 'output-available', 'input': questions, 'output': [{'question': 'Which?', 'answer': 'B'}]}], 'metadata': events[-1]['messageMetadata']}])
        self.assertEqual(model_input(resumed)[1]['call_id'], 'call_ask_user')
        async with httpx.AsyncClient(transport=httpx.MockTransport(lambda _: response_events(text='B selected'))) as client:
            continued = [event async for event in chat_events(resumed, client, 'test')]
        self.assertEqual(continued[0]['messageId'], 'a1')
        self.assertEqual(len(continued[-1]['messageMetadata']['costEvents']), 2)

    async def test_unusable_prior_cost_events_start_a_fresh_cost_map(self):
        for cost_events in (None, [], 'invalid'):
            with self.subTest(cost_events=cost_events):
                data = Chat(messages=[{
                    'id': 'a1', 'role': 'assistant', 'parts': [],
                    'metadata': {'costEvents': cost_events},
                }])
                async with httpx.AsyncClient(transport=httpx.MockTransport(
                        lambda _: response_events(text='Finished'))) as client:
                    events = [event async for event in chat_events(data, client, 'test')]
                self.assertEqual(events[-1]['type'], 'finish')
                self.assertEqual(len(events[-1]['messageMetadata']['costEvents']), 1)

    async def test_voice_navigation_and_no_questionnaire(self):
        def upstream(request):
            body = json.loads(request.content)
            self.assertNotIn('ask_user', [tool.get('name') for tool in body['tools']])
            context = json.loads(body['input'][0]['content'])
            self.assertEqual(context['currentRequest'], 'Open projects')
            self.assertIn('Handle currentRequest as the active user request', body['instructions'])
            self.assertIn('not a tool', body['instructions'])
            self.assertNotIn('navigate', [tool.get('name') for tool in body['tools']])
            return response_events(text=json.dumps({'text': '', 'navigation': {'destination': 'projects'}}))
        data = Agent(currentRequest='Open projects', transcript='user: Open projects\nassistant: Okay.', page='/', destinations=[{'id': 'projects', 'label': 'Projects', 'url': '/projects'}])
        async with httpx.AsyncClient(transport=httpx.MockTransport(upstream)) as client:
            result = await run_agent(data, client, 'test')
        self.assertEqual(result['navigation'], {'destination': 'projects'})
        self.assertEqual(result['tools'], [])

    async def test_five_step_limit_and_upstream_failure(self):
        count = 0
        def upstream(_):
            nonlocal count
            count += 1
            return response_events(call('read_page'))
        async with httpx.AsyncClient(transport=httpx.MockTransport(upstream)) as client:
            events = [event async for event in chat_events(Chat(messages=[]), client, 'test')]
        self.assertEqual(count, 5)
        self.assertEqual(events[-1]['type'], 'finish')
        async with httpx.AsyncClient(transport=httpx.MockTransport(lambda _: httpx.Response(429))) as client:
            events = [event async for event in chat_events(Chat(messages=[]), client, 'test')]
        self.assertEqual(events[-1]['type'], 'error')

    async def test_partial_stream_failure_is_not_reported_as_success(self):
        partial = 'data: ' + json.dumps({'type': 'response.output_text.delta', 'item_id': 'm', 'delta': 'Partial'}) + '\n\n'
        async with httpx.AsyncClient(transport=httpx.MockTransport(lambda _: httpx.Response(200, text=partial))) as client:
            events = [event async for event in chat_events(Chat(messages=[]), client, 'test')]
        self.assertEqual(events[-1]['type'], 'error')
        self.assertFalse(any(event['type'] == 'finish' for event in events))

    async def test_disconnect_cancels_upstream(self):
        cancelled = asyncio.Event()
        class Disconnected:
            async def is_disconnected(self):
                return True
        async def upstream():
            try:
                await asyncio.Event().wait()
            finally:
                cancelled.set()
        with self.assertRaises(TimeoutError):
            await cancellable(Disconnected(), upstream(), 60)
        self.assertTrue(cancelled.is_set())

    async def test_search_sources_and_cost(self):
        item = {'type': 'web_search_call', 'id': 'search1', 'action': {'type': 'search', 'query': 'test'}}
        message = {'type': 'message', 'role': 'assistant', 'content': [{'type': 'output_text', 'text': 'Found', 'annotations': [{'type': 'url_citation', 'url': 'https://example.com', 'title': 'Example'}]}]}
        async with httpx.AsyncClient(transport=httpx.MockTransport(lambda _: response_events(item, message))) as client:
            events = [event async for event in chat_events(Chat(messages=[]), client, 'test')]
        self.assertTrue(any(event['type'] == 'source-url' for event in events))
        self.assertGreater(next(iter(events[-1]['messageMetadata']['costEvents'].values()))['usd'], .01)

    async def test_web_search_uses_ai_sdk_shapes_and_keeps_raw_model_item(self):
        searches = [
            ({'type': 'web_search_call', 'id': 'missing'}, {}),
            ({'type': 'web_search_call', 'id': 'null', 'action': None}, {}),
            ({'type': 'web_search_call', 'id': 'search', 'action': {
                'type': 'search', 'query': None, 'queries': ['first', 'second'],
                'sources': [{'type': 'url', 'url': 'https://example.com'}],
            }}, {'action': {'type': 'search', 'queries': ['first', 'second']},
                 'sources': [{'type': 'url', 'url': 'https://example.com'}]}),
            ({'type': 'web_search_call', 'id': 'open', 'action': {
                'type': 'open_page', 'url': 'https://example.com/page',
            }}, {'action': {'type': 'openPage', 'url': 'https://example.com/page'}}),
            ({'type': 'web_search_call', 'id': 'open-omitted', 'action': {
                'type': 'open_page',
            }}, {'action': {'type': 'openPage'}}),
            ({'type': 'web_search_call', 'id': 'open-null', 'action': {
                'type': 'open_page', 'url': None,
            }}, {'action': {'type': 'openPage', 'url': None}}),
            ({'type': 'web_search_call', 'id': 'find', 'action': {
                'type': 'find_in_page', 'url': 'https://example.com/page', 'pattern': 'answer',
            }}, {'action': {'type': 'findInPage', 'url': 'https://example.com/page', 'pattern': 'answer'}}),
            ({'type': 'web_search_call', 'id': 'find-omitted', 'action': {
                'type': 'find_in_page',
            }}, {'action': {'type': 'findInPage'}}),
            ({'type': 'web_search_call', 'id': 'find-null', 'action': {
                'type': 'find_in_page', 'url': None, 'pattern': None,
            }}, {'action': {'type': 'findInPage', 'url': None, 'pattern': None}}),
        ]
        for item, expected in searches:
            with self.subTest(search=item['id']):
                async with httpx.AsyncClient(transport=httpx.MockTransport(lambda _, item=item: response_events(item))) as client:
                    events = [event async for event in chat_events(Chat(messages=[]), client, 'test')]
                tool_input = next(event for event in events if event['type'] == 'tool-input-available')
                tool_output = next(event for event in events if event['type'] == 'tool-output-available')
                self.assertEqual(tool_input['input'], {})
                self.assertEqual(tool_output['output'], expected)
                self.assertEqual(events[-1]['finishReason'], 'stop')

        requests = []
        raw = {'type': 'web_search_call', 'id': 'search1', 'action': {'type': 'search', 'query': 'test'}}
        def upstream(request):
            requests.append(json.loads(request.content))
            return response_events(raw, call('read_page')) if len(requests) == 1 else response_events(text='Done')
        async with httpx.AsyncClient(transport=httpx.MockTransport(upstream)) as client:
            await self._collect(Chat(messages=[]), client)
        self.assertIn(raw, requests[1]['input'])

    async def test_web_search_parts_validate_and_convert_with_installed_ai_sdk(self):
        item = {'type': 'web_search_call', 'id': 'search1', 'action': {
            'type': 'search', 'queries': ['test'], 'sources': [{'type': 'url', 'url': 'https://example.com'}],
        }}
        async with httpx.AsyncClient(transport=httpx.MockTransport(lambda _: response_events(item))) as client:
            events = [event async for event in chat_events(Chat(messages=[]), client, 'test')]
        tool_input = next(event for event in events if event['type'] == 'tool-input-available')
        tool_output = next(event for event in events if event['type'] == 'tool-output-available')
        message = {'id': 'a1', 'role': 'assistant', 'parts': [{
            'type': 'tool-web_search', 'toolCallId': 'search1',
            'state': 'output-available', 'input': tool_input['input'], 'output': tool_output['output'],
            'providerExecuted': True,
        }]}
        script = """
import { safeValidateUIMessages, convertToModelMessages } from 'ai';
let body = '';
for await (const chunk of process.stdin) body += chunk;
const messages = [JSON.parse(body)];
const validation = await safeValidateUIMessages({ messages });
if (!validation.success) throw validation.error;
const converted = await convertToModelMessages(validation.data);
process.stdout.write(JSON.stringify(converted));
"""
        completed = subprocess.run(
            ['node', '--input-type=module', '--eval', script], input=json.dumps(message),
            text=True, capture_output=True, check=True,
        )
        converted = json.loads(completed.stdout)
        self.assertEqual(converted[0]['content'][0]['toolName'], 'web_search')
        self.assertEqual(converted[0]['content'][1]['output']['value'], tool_output['output'])

    async def test_chat_suppresses_new_cost_after_unknown_usage_but_voice_uses_zero(self):
        requests = 0
        unknown = {'usage': {'input_tokens': None, 'input_tokens_details': None, 'output_tokens': None}}
        def upstream(_):
            nonlocal requests
            requests += 1
            return (response_events(call('read_page'), response=unknown) if requests == 1
                    else response_events(text='Done'))

        prior = {'prior': {'connection': 'old', 'usd': .25}}
        data = Chat(messages=[{
            'id': 'a1', 'role': 'assistant', 'parts': [], 'metadata': {'costEvents': prior},
        }], pageContext=PAGE)
        async with httpx.AsyncClient(transport=httpx.MockTransport(upstream)) as client:
            events = await self._collect(data, client)
        self.assertEqual(events[-1]['messageMetadata']['costEvents'], prior)

        search = {'type': 'web_search_call', 'id': 'search1',
                  'action': {'type': 'search', 'query': 'unknown-cost'}}
        async with httpx.AsyncClient(transport=httpx.MockTransport(
                lambda _: response_events(search, text=json.dumps({'text': 'Hello.', 'navigation': None}), response=unknown))) as client:
            result = await run_agent(Agent(transcript='Hi', page='/', destinations=[]), client, 'test')
        self.assertEqual(result['costUsd'], 0)

    async def test_chat_treats_nullable_cached_token_details_as_known_zero(self):
        usages = [
            {'input_tokens': 10, 'input_tokens_details': None, 'output_tokens': 2},
            {'input_tokens': 10, 'input_tokens_details': {'cached_tokens': None}, 'output_tokens': 2},
        ]
        for usage in usages:
            with self.subTest(usage=usage):
                async with httpx.AsyncClient(transport=httpx.MockTransport(
                        lambda _, usage=usage: response_events(
                            text='Chat', response={'usage': usage}))) as client:
                    events = await self._collect(Chat(messages=[]), client)
                costs = events[-1]['messageMetadata']['costEvents']
                self.assertEqual(len(costs), 1)
                self.assertGreater(next(iter(costs.values()))['usd'], 0)

    async def test_finish_reason_comes_from_final_model_step(self):
        cases = [
            ('max_output_tokens', call('navigate'), 'length'),
            ('content_filter', call('navigate'), 'content-filter'),
            ('new_reason', call('navigate'), 'tool-calls'),
            ('new_reason', None, 'other'),
            (None, call('navigate'), 'tool-calls'),
            (None, None, 'stop'),
        ]
        for reason, item, expected in cases:
            with self.subTest(reason=reason, has_call=item is not None):
                args = (item,) if item else ()
                response = {'usage': None, 'incomplete_details': {'reason': reason}}
                async with httpx.AsyncClient(transport=httpx.MockTransport(
                        lambda _, args=args, response=response: response_events(
                            *args, text='Partial', event_type='response.incomplete', response=response))) as client:
                    events = await self._collect(Chat(messages=[]), client)
                self.assertEqual(events[-1]['finishReason'], expected)
                self.assertTrue(any(event['type'] == 'text-delta' for event in events))

        async with httpx.AsyncClient(transport=httpx.MockTransport(
                lambda _: response_events(call('navigate')))) as client:
            self.assertEqual((await self._collect(Chat(messages=[]), client))[-1]['finishReason'], 'tool-calls')

        requests = 0
        def earlier_call(_):
            nonlocal requests
            requests += 1
            return response_events(call('read_page')) if requests == 1 else response_events(text='Finished')
        async with httpx.AsyncClient(transport=httpx.MockTransport(earlier_call)) as client:
            self.assertEqual((await self._collect(Chat(messages=[], pageContext=PAGE), client))[-1]['finishReason'], 'stop')

    async def _collect(self, request, client):
        return [event async for event in chat_events(request, client, 'test')]


class ContractTests(unittest.TestCase):
    def test_supported_part_shapes_and_dynamic_tool_replay(self):
        valid_parts = [
            {'type': 'text', 'text': 'hello'},
            {'type': 'reasoning', 'text': 'summary'},
            {'type': 'step-start'},
            {'type': 'source-url', 'sourceId': 's1', 'url': 'https://example.com'},
            {'type': 'source-document', 'sourceId': 's2', 'mediaType': 'text/plain', 'title': 'Doc'},
            {'type': 'file', 'mediaType': 'image/png', 'url': 'data:image/png;base64,AA=='},
            {'type': 'data-status', 'data': {'ready': True}},
            {'type': 'tool-read_page', 'toolCallId': 'streaming', 'state': 'input-streaming'},
            {'type': 'tool-read_page', 'toolCallId': 'failed', 'state': 'output-error', 'errorText': 'failed'},
            {'type': 'dynamic-tool', 'toolName': 'failed_lookup', 'toolCallId': 'dynamic-error',
             'state': 'output-error', 'errorText': 'failed'},
            {'type': 'dynamic-tool', 'toolName': 'custom_lookup', 'toolCallId': 'dynamic',
             'state': 'output-available', 'input': {'term': 'x'}, 'output': {'value': 1}},
        ]
        chat = Chat(messages=[{'id': 'a1', 'role': 'assistant', 'parts': valid_parts}])
        replay = model_input(chat)
        self.assertIn({
            'type': 'function_call', 'call_id': 'failed', 'name': 'read_page',
            'arguments': json.dumps({}),
        }, replay)
        self.assertIn({
            'type': 'function_call_output', 'call_id': 'dynamic-error',
            'output': json.dumps({'error': 'failed'}),
        }, replay)
        self.assertEqual(replay[-2], {
            'type': 'function_call', 'call_id': 'dynamic', 'name': 'custom_lookup',
            'arguments': json.dumps({'term': 'x'}),
        })
        self.assertEqual(replay[-1], {
            'type': 'function_call_output', 'call_id': 'dynamic',
            'output': json.dumps({'value': 1}),
        })

    def test_sdk_valid_terminal_history_normalizes_and_round_trips(self):
        parts = [
            {'type': 'tool-navigate', 'toolCallId': 'streaming',
             'state': 'input-streaming', 'input': None},
            {'type': 'tool-retired', 'toolCallId': 'retired',
             'state': 'output-available', 'input': {'old': True}, 'output': {'value': 1}},
            {'type': 'tool-navigate', 'toolCallId': 'failed', 'state': 'output-error',
             'input': {'destination': 7}, 'errorText': 'Invalid destination'},
            {'type': 'tool-navigate', 'toolCallId': 'empty', 'state': 'output-available',
             'input': {}, 'output': {'url': '/projects', 'status': 'requested'}},
            {'type': 'tool-navigate', 'toolCallId': 'raw', 'state': 'output-error',
             'rawInput': {'destination': 'projects'}, 'errorText': 'Tool failed'},
        ]
        chat = Chat(messages=[{'id': 'a1', 'role': 'assistant', 'parts': parts}])
        normalized = chat.messages[0].parts
        self.assertEqual(normalized[0]['type'], 'tool-navigate')
        for part, name in zip(normalized[1:4], ('retired', 'navigate', 'navigate')):
            self.assertEqual(part['type'], 'dynamic-tool')
            self.assertEqual(part['toolName'], name)

        script = """
import { safeValidateUIMessages, tool } from 'ai';
import { z } from 'zod';
let body = '';
for await (const chunk of process.stdin) body += chunk;
const tools = { navigate: tool({
  inputSchema: z.object({ destination: z.string() }),
  outputSchema: z.object({ url: z.string(), status: z.literal('requested') }),
}) };
const validation = await safeValidateUIMessages({
  messages: [{ id: 'a1', role: 'assistant', parts: JSON.parse(body) }], tools,
});
if (!validation.success) throw validation.error;
process.stdout.write(JSON.stringify(validation.data[0].parts));
"""
        completed = subprocess.run(
            ['node', '--input-type=module', '--eval', script], input=json.dumps(parts),
            text=True, capture_output=True, check=True,
        )
        sdk_parts = json.loads(completed.stdout)
        self.assertEqual(
            [(part['type'], part.get('toolName')) for part in normalized],
            [(part['type'], part.get('toolName')) for part in sdk_parts],
        )

        replay = model_input(chat)
        self.assertNotIn('streaming', {item.get('call_id') for item in replay})
        calls = {item['call_id']: item for item in replay if item['type'] == 'function_call'}
        self.assertEqual(json.loads(calls['retired']['arguments']), {'old': True})
        self.assertEqual(json.loads(calls['failed']['arguments']), {'destination': 7})
        self.assertEqual(json.loads(calls['empty']['arguments']), {})
        self.assertEqual(json.loads(calls['raw']['arguments']), {'destination': 'projects'})

    def test_denied_static_and_dynamic_tools_round_trip_without_execution(self):
        parts = [
            {'type': 'tool-navigate', 'toolCallId': 'static-denied', 'state': 'output-denied',
             'input': {'destination': 'projects'},
             'approval': {'id': 'approval-static', 'approved': False,
                          'reason': 'Stay on this page.',
                          'inputSchemaInput': {'destination': 'projects'}}},
            {'type': 'dynamic-tool', 'toolName': 'custom_lookup',
             'toolCallId': 'dynamic-denied', 'state': 'output-denied',
             'input': {'term': 'private'},
             'approval': {'id': 'approval-dynamic', 'approved': False}},
            {'type': 'dynamic-tool', 'toolName': 'nullable_lookup',
             'toolCallId': 'dynamic-null-denied', 'state': 'output-denied',
             'input': None,
             'approval': {'id': 'approval-null', 'approved': False,
                          'reason': 'Null input denied.'}},
        ]
        replay = model_input(Chat(messages=[{
            'id': 'a1', 'role': 'assistant', 'parts': parts,
        }]))
        self.assertEqual(replay, [
            {'type': 'function_call', 'call_id': 'static-denied', 'name': 'navigate',
             'arguments': json.dumps({'destination': 'projects'})},
            {'type': 'function_call_output', 'call_id': 'static-denied',
             'output': 'Stay on this page.'},
            {'type': 'function_call', 'call_id': 'dynamic-denied', 'name': 'custom_lookup',
             'arguments': json.dumps({'term': 'private'})},
            {'type': 'function_call_output', 'call_id': 'dynamic-denied',
             'output': 'Tool call execution denied.'},
            {'type': 'function_call', 'call_id': 'dynamic-null-denied',
             'name': 'nullable_lookup', 'arguments': json.dumps(None)},
            {'type': 'function_call_output', 'call_id': 'dynamic-null-denied',
             'output': 'Null input denied.'},
        ])

    def test_static_approval_schema_input_must_reconstruct_stored_input(self):
        valid = {
            'type': 'tool-navigate', 'toolCallId': 'approved', 'state': 'output-denied',
            'input': {'destination': 'projects'},
            'approval': {'id': 'approval', 'approved': False,
                         'inputSchemaInput': {'destination': 'projects'}},
        }
        Chat(messages=[{'id': 'a1', 'role': 'assistant', 'parts': [valid]}])

        mismatch = json.loads(json.dumps(valid))
        mismatch['approval']['inputSchemaInput'] = {'destination': 'settings'}
        with self.assertRaises(ValidationError):
            Chat(messages=[{'id': 'a1', 'role': 'assistant', 'parts': [mismatch]}])

        unrefined = json.loads(json.dumps(valid))
        unrefined['input']['ignored'] = True
        unrefined['approval']['inputSchemaInput']['ignored'] = True
        with self.assertRaises(ValidationError):
            Chat(messages=[{'id': 'a1', 'role': 'assistant', 'parts': [unrefined]}])

        failed = json.loads(json.dumps(valid))
        failed.update(state='output-error', input={'destination': 7},
                      errorText='Invalid destination')
        failed['approval']['approved'] = True
        chat = Chat(messages=[{'id': 'a1', 'role': 'assistant', 'parts': [failed]}])
        self.assertEqual(chat.messages[0].parts[0]['type'], 'dynamic-tool')
        self.assertEqual(chat.messages[0].parts[0]['toolName'], 'navigate')

    def test_malformed_parts_raise_validation_error_and_search_is_not_replayed(self):
        malformed = [
            {'type': 4},
            {'type': 'source-url', 'sourceId': 's1'},
            {'type': 'source-document', 'sourceId': 's1', 'mediaType': 'text/plain'},
            {'type': 'file', 'mediaType': 'image/png'},
            {'type': 'data-status'},
            {'type': 'tool-read_page', 'toolCallId': 'c1', 'state': 'input-available'},
            {'type': 'tool-read_page', 'toolCallId': 'c1', 'state': 'output-available', 'input': {}},
            {'type': 'tool-read_page', 'toolCallId': 'c1', 'state': 'output-error'},
            {'type': 'tool-read_page', 'toolCallId': 'c1', 'state': 'input-streaming', 'output': {}},
            {'type': 'tool-read_page', 'toolCallId': 'c1', 'state': 'input-available', 'input': {}, 'errorText': 'bad'},
            {'type': 'tool-read_page', 'toolCallId': 'c1', 'state': 'output-error', 'errorText': 'bad', 'output': {}},
            {'type': 'tool-read_page', 'toolCallId': 'c1', 'state': 'output-error', 'errorText': 'bad',
             'approval': {'id': 'approval', 'approved': False}},
            {'type': 'dynamic-tool', 'toolCallId': 'c1', 'state': 'output-available', 'input': {}, 'output': {}},
        ]
        for part in malformed:
            with self.subTest(part=part), self.assertRaises(ValidationError):
                Chat(messages=[{'id': 'u1', 'role': 'user', 'parts': [part]}])

        chat = Chat(messages=[{'id': 'a1', 'role': 'assistant', 'parts': [
            {'type': 'tool-web_search', 'toolCallId': 'static', 'state': 'output-available',
             'input': {}, 'output': {}},
            {'type': 'dynamic-tool', 'toolName': 'web_search', 'toolCallId': 'dynamic',
             'state': 'output-available', 'input': {}, 'output': {}},
        ]}])
        self.assertEqual(model_input(chat), [])


class ApiTests(unittest.TestCase):
    def setUp(self):
        self.env = patch.dict(os.environ, {'OPENAI_API_KEY': 'test'})
        self.env.start()
        self.client = TestClient(app)
        self.client.__enter__()

    def tearDown(self):
        self.client.__exit__(None, None, None)
        self.env.stop()

    def upstream(self, handler):
        app.state.client = httpx.AsyncClient(transport=httpx.MockTransport(handler))

    def test_validation_limits_and_cors(self):
        self.assertEqual(self.client.post('/api/chat', content='{').status_code, 400)
        self.assertEqual(self.client.post('/api/chat', json={'messages': [], 'model': 'unknown'}).status_code, 400)
        self.assertEqual(self.client.post('/api/chat', content=b'x' * (1024 * 1024 + 1)).status_code, 413)
        response = self.client.options('/api/chat')
        self.assertEqual(response.status_code, 204)
        self.assertEqual(response.headers['access-control-allow-origin'], '*')
        self.assertEqual(self.client.get('/api/missing').status_code, 404)
        with self.assertRaises(ValidationError):
            Chat(messages=[{'id': 'u', 'role': 'user', 'parts': [{'type': 'text', 'text': 4}]}])

    def test_malformed_part_is_rejected_before_stream_or_upstream(self):
        called = False
        def handler(_):
            nonlocal called
            called = True
            return response_events(text='unexpected')
        self.upstream(handler)
        response = self.client.post('/api/chat', json={
            'messages': [{'id': 'u1', 'role': 'user', 'parts': [{'type': 4}]}],
        })
        self.assertEqual(response.status_code, 400)
        self.assertFalse(called)

    def test_sdk_tool_and_metadata_boundaries_are_rejected_before_upstream(self):
        calls = 0
        def handler(_):
            nonlocal calls
            calls += 1
            return response_events(text='unexpected')
        self.upstream(handler)
        invalid_parts = [
            {'type': 'tool-navigate', 'toolCallId': 'state', 'state': []},
            {'type': 'text', 'text': 'hello', 'providerMetadata': {'openai': 7}},
            {'type': 'tool-navigate', 'toolCallId': 'input', 'state': 'output-available',
             'input': {'destination': 7}, 'output': {'url': '/projects', 'status': 'requested'}},
            {'type': 'tool-navigate', 'toolCallId': 'output', 'state': 'output-available',
             'input': {'destination': 'projects'}, 'output': {'url': '/projects', 'status': 'wrong'}},
            {'type': 'tool-navigate', 'toolCallId': 'approval-input', 'state': 'output-denied',
             'input': {'destination': 'projects'},
             'approval': {'id': 'approval', 'approved': False,
                          'inputSchemaInput': {'destination': 'settings'}}},
        ]
        for part in invalid_parts:
            with self.subTest(part=part):
                response = self.client.post('/api/chat', json={
                    'messages': [{'id': 'a1', 'role': 'assistant', 'parts': [part]}],
                })
                self.assertEqual(response.status_code, 400)
        self.assertEqual(calls, 0)

    def test_chat_wire_stream(self):
        self.upstream(lambda _: response_events(text='Hello'))
        response = self.client.post('/api/chat', json={'messages': []})
        self.assertEqual(response.headers['x-vercel-ai-ui-message-stream'], 'v1')
        self.assertIn('text-delta', response.text)
        self.assertTrue(response.text.endswith('data: [DONE]\n\n'))

    def test_whisper(self):
        def handler(request):
            self.assertIn(b'whisper-1', request.content)
            self.assertIn(b'recording.webm', request.content)
            return httpx.Response(200, json={'text': 'hello', 'duration': 3})
        self.upstream(handler)
        result = self.client.post('/api/speech/whisper', content=b'audio', headers={'content-type': 'audio/webm'})
        self.assertEqual(result.json(), {'text': 'hello', 'duration': 3})
        self.upstream(lambda _: httpx.Response(200, json={'text': 'hello', 'duration': True}))
        result = self.client.post('/api/speech/whisper', content=b'audio', headers={'content-type': 'audio/webm'})
        self.assertEqual(result.json(), {'text': 'hello'})
        self.assertEqual(self.client.post('/api/speech/whisper', content=b'').status_code, 400)

    def test_realtime_session_keeps_token_private(self):
        def handler(request):
            if request.url.path.endswith('client_secrets'):
                return httpx.Response(200, json={'value': 'private-token'})
            self.assertEqual(request.headers['authorization'], 'Bearer private-token')
            return httpx.Response(200, text='v=0 answer')
        self.upstream(handler)
        result = self.client.post('/api/speech/session', json={'mode': 'realtime', 'sdp': 'v=0 offer'})
        self.assertEqual(result.status_code, 201)
        self.assertEqual(result.json(), {'sdp': 'v=0 answer'})

    def test_invalid_success_json_uses_existing_502_envelopes(self):
        voice_error = {'error': 'Could not connect to OpenAI voice. Please try again.'}
        live_payloads = [
            [],
            {'session': [], 'transport': {'sdp': 'v=0 answer'}},
            {'session': {'id': 'session'}, 'transport': []},
        ]
        for payload in live_payloads:
            with self.subTest(live=payload):
                self.upstream(lambda _, payload=payload: httpx.Response(200, json=payload))
                result = self.client.post('/api/speech/session', json={'mode': 'live', 'sdp': 'v=0 offer'})
                self.assertEqual(result.status_code, 502)
                self.assertEqual(result.json(), voice_error)

        calls = []
        def invalid_secret(request):
            calls.append(request.url.path)
            return httpx.Response(200, json=[])
        self.upstream(invalid_secret)
        result = self.client.post('/api/speech/session', json={'mode': 'realtime', 'sdp': 'v=0 offer'})
        self.assertEqual(result.status_code, 502)
        self.assertEqual(result.json(), voice_error)
        self.assertEqual(calls, ['/v1/realtime/client_secrets'])

        for payload in ([], {'text': 7}):
            with self.subTest(whisper=payload):
                self.upstream(lambda _, payload=payload: httpx.Response(200, json=payload))
                result = self.client.post('/api/speech/whisper', content=b'audio', headers={'content-type': 'audio/webm'})
                self.assertEqual(result.status_code, 502)
                self.assertEqual(result.json(), {'error': 'Could not transcribe the recording. Please try again.'})

    def test_live_context_and_missing_key(self):
        def handler(request):
            body = json.loads(request.content)
            self.assertEqual(body['session']['input'][1]['content'][0]['text'], 'hello')
            self.assertIn('There is no pending user request', body['session']['input'][-1]['content'][0]['text'])
            self.assertEqual(body['session']['delegation'], {'type': 'client'})
            self.assertEqual(body['session']['model'], 'gpt-live-1.1')
            self.assertIn('Every navigation request requires a client delegation', body['session']['instructions'])
            self.assertIn('acknowledge at most once', body['session']['instructions'])
            self.assertIn('naming the destination you understood', body['session']['instructions'])
            self.assertIn('Do not reply with only Sure or Okay', body['session']['instructions'])
            self.assertIn('Background page updates and navigation results require no spoken response', body['session']['instructions'])
            return httpx.Response(200, json={'session': {'id': 'session'}, 'transport': {'sdp': 'v=0 answer'}})
        self.upstream(handler)
        result = self.client.post('/api/speech/session', json={'mode': 'live', 'sdp': 'v=0 offer', 'context': {'page': {'title': 'App', 'path': '/'}, 'history': [{'role': 'user', 'text': 'hello'}]}})
        self.assertEqual(result.status_code, 201)
        with patch.dict(os.environ, {'OPENAI_API_KEY': ''}):
            result = self.client.post('/api/speech/agent', json={'transcript': 'Hi', 'page': '/', 'destinations': []})
            self.assertEqual(result.status_code, 503)


if __name__ == '__main__':
    unittest.main()
