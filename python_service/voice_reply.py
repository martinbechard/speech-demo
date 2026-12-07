"""Validate the complete voice reply before exposing an optional browser action."""
from pydantic import BaseModel, ConfigDict

from .contracts import Agent
from .customer_actions import CustomerFormAction, form_available, action_schema


class Navigation(BaseModel):
    model_config = ConfigDict(extra='forbid', strict=True)
    destination: str


class VoiceReply(BaseModel):
    model_config = ConfigDict(extra='forbid', strict=True)
    text: str
    navigation: Navigation | None
    customerForm: CustomerFormAction | None = None


def reply_format(request: Agent) -> dict:
    destinations = list(dict.fromkeys(item.id for item in request.destinations))
    navigation = {'type': 'null'}
    if destinations:
        navigation = {'anyOf': [
            {'type': 'object', 'properties': {'destination': {'type': 'string', 'enum': destinations}},
             'required': ['destination'], 'additionalProperties': False},
            {'type': 'null'},
        ]}
    return {'format': {'type': 'json_schema', 'name': 'voice_reply', 'strict': True,
                       'schema': {'type': 'object', 'properties': {
                           'text': {'type': 'string'}, 'navigation': navigation,
                           'customerForm': {'anyOf': [action_schema(), {'type': 'null'}]} if form_available(request.pageContext) else {'type': 'null'}},
                           'required': ['text', 'navigation', 'customerForm'], 'additionalProperties': False}}}


def parse_reply(text: str, request: Agent) -> dict:
    reply = VoiceReply.model_validate_json(text)
    if reply.navigation and reply.navigation.destination not in {item.id for item in request.destinations}:
        raise ValueError('Unknown navigation destination')
    if reply.customerForm and (reply.navigation or not form_available(request.pageContext)):
        raise ValueError('Customer form action is unavailable or conflicts with navigation')
    return reply.model_dump()
