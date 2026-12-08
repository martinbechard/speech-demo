import json
import unittest

import httpx

from python_service.contracts import Agent
from python_service.graph import run_agent
from test_service import response_events, call


class VoiceReplyTests(unittest.IsolatedAsyncioTestCase):
    def request(self):
        return Agent(currentRequest='Open Customer', transcript='user: Open Customer',
                     page='/index.xhtml', destinations=[
                         {'id': 'customer', 'label': 'Customer', 'url': '/customer.html'}])

    async def test_navigation_is_final_structured_output_not_a_tool(self):
        def upstream(request):
            body = json.loads(request.content)
            self.assertNotIn('navigate', [tool.get('name') for tool in body['tools']])
            self.assertTrue(body['text']['format']['strict'])
            self.assertEqual(body['text']['format']['type'], 'json_schema')
            return response_events(text=json.dumps({'text': '', 'navigation': {'destination': 'customer'}}))
        async with httpx.AsyncClient(transport=httpx.MockTransport(upstream)) as client:
            result = await run_agent(self.request(), client, 'test')
        self.assertEqual(result['navigation'], {'destination': 'customer'})
        self.assertEqual(result['text'], '')
        self.assertNotIn('navigate', result['tools'])
        self.assertNotIn('destination', result)

    async def test_read_tool_then_final_reply(self):
        calls = []
        def upstream(request):
            calls.append(json.loads(request.content))
            if len(calls) == 1:
                return response_events(call('get_current_page_path'))
            return response_events(text=json.dumps({'text': 'Overview.', 'navigation': None}))
        async with httpx.AsyncClient(transport=httpx.MockTransport(upstream)) as client:
            result = await run_agent(self.request(), client, 'test')
        self.assertEqual(result['text'], 'Overview.')
        self.assertIsNone(result['navigation'])
        self.assertEqual(result['tools'], ['get_current_page_path'])

    async def test_rejects_invalid_and_incomplete_actions(self):
        invalid = [
            ('not json', 'response.completed'),
            ('{"text":"Okay"}', 'response.completed'),
            ('{"text":"","navigation":{"destination":"unknown"}}', 'response.completed'),
            ('{"text":"","navigation":{"destination":"customer","url":"https://evil.invalid"}}', 'response.completed'),
            ('{"text":"","navigation":{"destination":"customer"}}', 'response.incomplete'),
        ]
        for text, event_type in invalid:
            with self.subTest(text=text, event_type=event_type):
                async with httpx.AsyncClient(transport=httpx.MockTransport(
                        lambda _, text=text, event_type=event_type: response_events(text=text, event_type=event_type))) as client:
                    with self.assertRaises((ValueError, RuntimeError)):
                        await run_agent(self.request(), client, 'test')

    async def test_empty_destinations_only_allow_null_navigation(self):
        request = self.request()
        request.destinations = []
        def upstream(request):
            body = json.loads(request.content)
            self.assertEqual(body['text']['format']['schema']['properties']['navigation'], {'type': 'null'})
            return response_events(text='{"text":"Navigation is unavailable.","navigation":null}')
        async with httpx.AsyncClient(transport=httpx.MockTransport(upstream)) as client:
            result = await run_agent(request, client, 'test')
        self.assertIsNone(result['navigation'])

    async def test_delegation_model_and_effort_reach_every_upstream_step(self):
        for model in ('openai/gpt-6-luna', 'openai/gpt-6.2-sol', 'openai/gpt-6-astra'):
            for effort in (None, 'low', 'medium', 'high'):
                with self.subTest(model=model, effort=effort):
                    agent = self.request()
                    agent.model = model
                    agent.reasoningEffort = effort
                    calls = []
                    def upstream(request):
                        body = json.loads(request.content)
                        calls.append(body)
                        self.assertEqual(body['model'], model.removeprefix('openai/'))
                        if effort:
                            self.assertEqual(body['reasoning'], {'effort': effort})
                        else:
                            self.assertNotIn('reasoning', body)
                        if len(calls) == 1:
                            return response_events(call('get_current_page_path'))
                        return response_events(text='{"text":"","navigation":{"destination":"customer"},"customerForm":null}')
                    async with httpx.AsyncClient(transport=httpx.MockTransport(upstream)) as client:
                        result = await run_agent(agent, client, 'test')
                    self.assertEqual(len(calls), 2)
                    self.assertEqual(result['navigation']['destination'], 'customer')

    def test_rejects_unsupported_thinking_level(self):
        with self.assertRaises(ValueError):
            Agent.model_validate({**self.request().model_dump(), 'reasoningEffort': 'extreme'})
