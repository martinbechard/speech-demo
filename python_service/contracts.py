"""Wire contracts shared with the existing React widget and Node service."""
import math
from typing import Any, Literal
from pydantic import BaseModel, Field, model_validator
from .customer_actions import CustomerFormAction, CustomerFormSnapshot

MODELS = ['openai/gpt-6-luna', 'openai/gpt-6.2-sol', 'openai/gpt-6-astra']
TOOL_STATES = {
    'input-streaming', 'input-available', 'output-available', 'output-error',
    'output-denied', 'approval-requested', 'approval-responded',
}
STATIC_TOOLS = {'customer_form', 'navigate', 'ask_user', 'read_page', 'get_current_page_path', 'web_search'}


def _string(part: dict[str, Any], field: str, optional: bool = False) -> bool:
    return (optional and field not in part) or isinstance(part.get(field), str)


def _json_value(value: Any) -> bool:
    if value is None or isinstance(value, (str, bool, int)):
        return True
    if isinstance(value, float):
        return math.isfinite(value)
    if isinstance(value, list):
        return all(_json_value(item) for item in value)
    return (isinstance(value, dict)
            and all(isinstance(key, str) and _json_value(item) for key, item in value.items()))


def _provider_metadata(value: Any) -> bool:
    return (isinstance(value, dict)
            and all(isinstance(provider, str) and isinstance(metadata, dict)
                    and all(isinstance(key, str) and _json_value(item)
                            for key, item in metadata.items())
                    for provider, metadata in value.items()))


def _questions(value: Any) -> bool:
    return (isinstance(value, list) and len(value) >= 1
            and all(isinstance(item, dict)
                    and isinstance(item.get('question'), str)
                    and isinstance(item.get('choices'), list)
                    and len(item['choices']) == 3
                    and all(isinstance(choice, str) for choice in item['choices'])
                    for item in value))


def _validated_tool_input(name: str, value: Any) -> tuple[bool, Any]:
    if not isinstance(value, dict):
        return False, None
    if name == 'customer_form':
        try:
            return True, CustomerFormAction.model_validate(value).model_dump()
        except ValueError:
            return False, None
    if name == 'navigate':
        valid = isinstance(value.get('destination'), str)
        return valid, {'destination': value['destination']} if valid else None
    if name == 'ask_user':
        questions = value.get('questions')
        valid = _questions(questions)
        reconstructed = ([{'question': item['question'], 'choices': item['choices']}
                          for item in questions] if valid else None)
        return valid, {'questions': reconstructed} if valid else None
    return True, {}


def _valid_page(value: Any) -> bool:
    limits = {'title': 300, 'path': 2048, 'text': 16000, 'capturedAt': 40}
    return (isinstance(value, dict)
            and all(isinstance(value.get(field), str) and len(value[field]) <= limit
                    for field, limit in limits.items()))


def _valid_web_search_output(value: Any) -> bool:
    if not isinstance(value, dict):
        return False
    action = value.get('action')
    if 'action' in value:
        if not isinstance(action, dict):
            return False
        kind = action.get('type')
        if kind == 'search':
            if 'query' in action and not isinstance(action['query'], str):
                return False
            if ('queries' in action and
                    (not isinstance(action['queries'], list)
                     or not all(isinstance(query, str) for query in action['queries']))):
                return False
        elif kind == 'openPage':
            if 'url' in action and action['url'] is not None and not isinstance(action['url'], str):
                return False
        elif kind == 'findInPage':
            for field in ('url', 'pattern'):
                if field in action and action[field] is not None and not isinstance(action[field], str):
                    return False
        else:
            return False
    if 'sources' in value:
        sources = value['sources']
        if not isinstance(sources, list):
            return False
        for source in sources:
            if not isinstance(source, dict):
                return False
            if source.get('type') == 'url':
                if not isinstance(source.get('url'), str):
                    return False
            elif source.get('type') == 'api':
                if not isinstance(source.get('name'), str):
                    return False
            else:
                return False
    return True


def _valid_tool_output(name: str, value: Any) -> bool:
    if name == 'customer_form':
        return isinstance(value, dict) and value.get('status') in ('filled', 'added', 'invalid', 'unavailable') and isinstance(value.get('message'), str)
    if name == 'navigate':
        return (isinstance(value, dict) and isinstance(value.get('url'), str)
                and value.get('status') == 'requested')
    if name == 'ask_user':
        return (isinstance(value, list)
                and all(isinstance(item, dict) and isinstance(item.get('question'), str)
                        and isinstance(item.get('answer'), str) for item in value))
    if name == 'read_page':
        return _valid_page(value) or (isinstance(value, dict) and isinstance(value.get('error'), str))
    if name == 'get_current_page_path':
        return (isinstance(value, dict)
                and (isinstance(value.get('path'), str) or isinstance(value.get('error'), str)))
    if name == 'web_search':
        return _valid_web_search_output(value)
    return True


def _valid_approval(part: dict[str, Any], approved: bool | None) -> bool:
    approval = part.get('approval')
    if not isinstance(approval, dict) or not isinstance(approval.get('id'), str):
        return False
    for field in ('requestReason', 'reason', 'signature'):
        if field in approval and not isinstance(approval[field], str):
            return False
    if 'isAutomatic' in approval and not isinstance(approval['isAutomatic'], bool):
        return False
    if approved is None:
        return 'approved' not in approval
    return approval.get('approved') is approved


def _same_json(left: Any, right: Any) -> bool:
    if isinstance(left, bool) or isinstance(right, bool):
        return type(left) is type(right) and left == right
    if isinstance(left, (int, float)) and isinstance(right, (int, float)):
        return left == right
    if type(left) is not type(right):
        return False
    if isinstance(left, list):
        return len(left) == len(right) and all(
            _same_json(left_item, right_item)
            for left_item, right_item in zip(left, right)
        )
    if isinstance(left, dict):
        return (left.keys() == right.keys()
                and all(_same_json(value, right[key]) for key, value in left.items()))
    return left == right


def _as_dynamic(part: dict[str, Any], name: str) -> None:
    part['type'] = 'dynamic-tool'
    part['toolName'] = name


def _validate_tool_part(part: dict[str, Any], dynamic: bool, name: str | None = None) -> None:
    if not _string(part, 'toolCallId'):
        raise ValueError('Invalid tool call')
    if dynamic:
        if not _string(part, 'toolName'):
            raise ValueError('Invalid tool name')
    state = part.get('state')
    if not isinstance(state, str) or state not in TOOL_STATES:
        raise ValueError('Invalid tool state')
    if not _string(part, 'title', optional=True):
        raise ValueError('Invalid tool title')
    if 'toolMetadata' in part and (not isinstance(part['toolMetadata'], dict)
                                   or not all(isinstance(key, str) and _json_value(value)
                                              for key, value in part['toolMetadata'].items())):
        raise ValueError('Invalid tool metadata')
    for field in ('callProviderMetadata', 'resultProviderMetadata'):
        if field in part and not _provider_metadata(part[field]):
            raise ValueError('Invalid tool metadata')
    if 'providerExecuted' in part and not isinstance(part['providerExecuted'], bool):
        raise ValueError('Invalid provider execution flag')
    if 'preliminary' in part and (state != 'output-available' or not isinstance(part['preliminary'], bool)):
        raise ValueError('Invalid preliminary output flag')
    if 'rawInput' in part and state != 'output-error':
        raise ValueError('Invalid raw tool input')

    input_required = state not in ('input-streaming', 'output-error')
    if input_required and 'input' not in part:
        raise ValueError('Invalid tool input')
    if state == 'output-available' and 'output' not in part:
        raise ValueError('Invalid tool output')
    if state != 'output-available' and 'output' in part:
        raise ValueError('Invalid tool output')
    if state == 'output-error' and not _string(part, 'errorText'):
        raise ValueError('Invalid tool error')
    if state != 'output-error' and 'errorText' in part:
        raise ValueError('Invalid tool error')
    if state == 'approval-requested' and not _valid_approval(part, None):
        raise ValueError('Invalid tool approval')
    if state == 'approval-responded':
        approval = part.get('approval')
        if (not isinstance(approval, dict) or not isinstance(approval.get('approved'), bool)
                or not _valid_approval(part, approval['approved'])):
            raise ValueError('Invalid tool approval')
    if state == 'output-denied' and not _valid_approval(part, False):
        raise ValueError('Invalid tool approval')
    if state == 'output-available' and 'approval' in part and not _valid_approval(part, True):
        raise ValueError('Invalid tool approval')
    if state == 'output-error' and 'approval' in part and not _valid_approval(part, True):
        raise ValueError('Invalid tool approval')
    if state in ('input-streaming', 'input-available') and 'approval' in part:
        raise ValueError('Invalid tool approval')

    if dynamic:
        return
    if name not in STATIC_TOOLS:
        if state in ('output-available', 'output-error', 'output-denied'):
            _as_dynamic(part, name or '')
            return
        raise ValueError('Unknown tool')

    approval = part.get('approval')
    has_schema_input = (isinstance(approval, dict)
                        and 'inputSchemaInput' in approval)
    input_to_validate = (approval['inputSchemaInput'] if has_schema_input
                         else part.get('input'))
    convert_to_dynamic = False
    should_validate_input = (state != 'input-streaming'
                             and (state != 'output-error'
                                  or has_schema_input
                                  or 'input' in part))
    valid_input, reconstructed_input = _validated_tool_input(name, input_to_validate)
    invalid_input = should_validate_input and not valid_input
    if (should_validate_input and has_schema_input and not invalid_input
            and not _same_json(reconstructed_input, part.get('input'))):
        invalid_input = True
    if invalid_input:
        if state == 'output-error' or (state == 'output-available' and part.get('input') == {}):
            convert_to_dynamic = True
        else:
            raise ValueError('Invalid tool input')
    if state == 'output-available' and not _valid_tool_output(name, part['output']):
        raise ValueError('Invalid tool output')
    if convert_to_dynamic:
        _as_dynamic(part, name)


class PageIdentity(BaseModel):
    title: str = Field(max_length=300)
    path: str = Field(max_length=2048)


class Page(PageIdentity):
    customerForm: CustomerFormSnapshot | None = None
    text: str = Field(max_length=16000)
    capturedAt: str = Field(max_length=40)


class Destination(BaseModel):
    id: str = Field(min_length=1, max_length=80)
    label: str = Field(max_length=120)
    url: str = Field(max_length=2048)


class Context(BaseModel):
    model: str = MODELS[0]
    destinations: list[Destination] = Field(default_factory=list, max_length=30)
    pageContext: Page | None = None

    @model_validator(mode='after')
    def allowed_model(self):
        if self.model not in MODELS:
            raise ValueError(f'Model {self.model} is not available.')
        return self


class Message(BaseModel):
    id: str
    role: Literal['system', 'user', 'assistant']
    parts: list[dict[str, Any]]
    metadata: dict[str, Any] | None = None

    @model_validator(mode='after')
    def valid_parts(self):
        for part in self.parts:
            kind = part.get('type')
            if not isinstance(kind, str):
                raise ValueError('Invalid message part type')
            if 'providerMetadata' in part and not _provider_metadata(part['providerMetadata']):
                raise ValueError('Invalid provider metadata')
            if kind in ('text', 'reasoning'):
                if not isinstance(part.get('text'), str):
                    raise ValueError('Invalid text')
                if 'state' in part and part['state'] not in ('streaming', 'done'):
                    raise ValueError('Invalid text state')
                if kind == 'reasoning' and not _string(part, 'id', optional=True):
                    raise ValueError('Invalid reasoning ID')
            elif kind.startswith('tool-'):
                name = kind[5:]
                _validate_tool_part(part, dynamic=False, name=name)
            elif kind == 'dynamic-tool':
                _validate_tool_part(part, dynamic=True)
            elif kind == 'source-url':
                if not _string(part, 'sourceId') or not _string(part, 'url') or not _string(part, 'title', optional=True):
                    raise ValueError('Invalid URL source')
            elif kind == 'source-document':
                if (not _string(part, 'sourceId') or not _string(part, 'mediaType')
                        or not _string(part, 'title') or not _string(part, 'filename', optional=True)):
                    raise ValueError('Invalid document source')
            elif kind == 'file':
                reference = part.get('providerReference')
                if (not _string(part, 'mediaType') or not _string(part, 'url')
                        or not _string(part, 'filename', optional=True)
                        or ('providerReference' in part and
                            (not isinstance(reference, dict)
                             or not all(isinstance(key, str) and isinstance(value, str)
                                        for key, value in reference.items())))):
                    raise ValueError('Invalid file')
            elif kind.startswith('data-'):
                if 'data' not in part or not _string(part, 'id', optional=True):
                    raise ValueError('Invalid data part')
            elif kind != 'step-start':
                raise ValueError('Invalid message part')
        return self


class Chat(Context):
    messages: list[Message]
    voiceHistory: str = Field(default='', max_length=30000)
    costConnection: str = ''


class Agent(Context):
    reasoningEffort: Literal['low', 'medium', 'high'] | None = None
    currentRequest: str | None = Field(default=None, min_length=1, max_length=6000)
    transcript: str = Field(min_length=1, max_length=60000)
    history: str = Field(default='', max_length=30000)
    page: str = Field(max_length=2048)
    destinations: list[Destination] = Field(max_length=30)


class History(BaseModel):
    role: Literal['user', 'assistant']
    text: str = Field(max_length=6000)


class LiveContext(BaseModel):
    page: PageIdentity
    history: list[History] = Field(max_length=64)

    @model_validator(mode='after')
    def bounded_history(self):
        if sum(len(item.text) for item in self.history) > 6000:
            raise ValueError('History too long')
        return self


class Session(BaseModel):
    mode: Literal['live', 'realtime']
    sdp: str = Field(pattern='^v=0')
    context: LiveContext | None = None
