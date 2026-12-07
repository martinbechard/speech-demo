import json
import unittest
import httpx
from python_service.contracts import Agent, Chat, Message
from python_service.graph import tool_definitions, run_agent, chat_events, model_input
from python_service.voice_reply import reply_format, parse_reply
from test_service import response_events, call

FIELDS = {'name': '', 'company': '', 'city': '', 'email': ''}
PAGE = {'title': 'Customers', 'path': '/customer.html', 'text': 'Customers', 'capturedAt': 'now', 'customerForm': {'fields': FIELDS}}
ACTION = {'fields': {'name': 'Jamie Lane', 'company': None, 'city': None, 'email': 'jamie@example.com'}, 'submit': True}


class CustomerTests(unittest.IsolatedAsyncioTestCase):
    def test_controls_only_on_customer_page(self):
        for page, available in [(PAGE, True), ({**PAGE, 'path': '/index.xhtml'}, False), (None, False)]:
            request = Agent(transcript='Add customer', page='/customer.html', destinations=[], pageContext=page)
            names = [t.get('name') for t in tool_definitions(request, False)]
            self.assertEqual('customer_form' in names, available)
            self.assertNotIn('customer_form', [t.get('name') for t in tool_definitions(request, True)])
            if not available:
                self.assertEqual(reply_format(request)['format']['schema']['properties']['customerForm'], {'type': 'null'})
                with self.assertRaises(ValueError):
                    parse_reply(json.dumps({'text': '', 'navigation': None, 'customerForm': ACTION}), request)

    async def test_voice_final_action_includes_current_fields_and_remains_unexecuted(self):
        request = Agent(currentRequest='Add Jamie', transcript='Add Jamie', page='/customer.html', destinations=[], pageContext=PAGE)
        def upstream(req):
            body = json.loads(req.content)
            self.assertEqual(json.loads(body['input'][0]['content'])['pageContext']['customerForm']['fields'], FIELDS)
            self.assertIn('customerForm', body['text']['format']['schema']['properties'])
            return response_events(text=json.dumps({'text': '', 'navigation': None, 'customerForm': ACTION}))
        async with httpx.AsyncClient(transport=httpx.MockTransport(upstream)) as client:
            result = await run_agent(request, client, 'test')
        self.assertEqual(result['customerForm'], ACTION)
        self.assertNotIn('added', result['text'])

    async def test_typed_tool_waits_for_browser_and_preserves_tool_result(self):
        request = Chat(messages=[{'id': 'u', 'role': 'user', 'parts': [{'type': 'text', 'text': 'Add Jamie'}]}], pageContext=PAGE)
        async with httpx.AsyncClient(transport=httpx.MockTransport(lambda _: response_events(call('customer_form', ACTION)))) as client:
            events = [e async for e in chat_events(request, client, 'test')]
        self.assertTrue(any(e['type'] == 'tool-input-available' and e['toolName'] == 'customer_form' for e in events))
        self.assertFalse(any(e['type'] == 'tool-output-available' for e in events))
        saved = Message(id='a', role='assistant', parts=[{'type': 'tool-customer_form', 'toolCallId': 'c', 'state': 'output-available', 'input': ACTION, 'output': {'status': 'added', 'message': 'Added Jamie.'}}])
        items = model_input(Chat(messages=[saved]))
        self.assertEqual(json.loads(items[0]['arguments']), ACTION)
        self.assertEqual(json.loads(items[1]['output'])['status'], 'added')

    def test_invalid_or_conflicting_actions_rejected(self):
        request = Agent(transcript='Add', page='/customer.html', destinations=[{'id': 'customer', 'label': 'Customers', 'url': '/customer.html'}], pageContext=PAGE)
        with self.assertRaises(ValueError):
            parse_reply(json.dumps({'text': '', 'navigation': {'destination': 'customer'}, 'customerForm': ACTION}), request)
        with self.assertRaises(ValueError):
            parse_reply(json.dumps({'text': '', 'navigation': None, 'customerForm': {**ACTION, 'selector': 'button'}}), request)
