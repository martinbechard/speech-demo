"""Validate the complete voice reply before exposing an optional browser action."""
from pydantic import BaseModel, ConfigDict

from .contracts import Agent


class Navigation(BaseModel):
    model_config = ConfigDict(extra='forbid', strict=True)
    destination: str


class VoiceReply(BaseModel):
    model_config = ConfigDict(extra='forbid', strict=True)
    text: str
    navigation: Navigation | None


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
                           'text': {'type': 'string'}, 'navigation': navigation},
                           'required': ['text', 'navigation'], 'additionalProperties': False}}}


def parse_reply(text: str, request: Agent) -> dict:
    reply = VoiceReply.model_validate_json(text)
    if reply.navigation and reply.navigation.destination not in {item.id for item in request.destinations}:
        raise ValueError('Unknown navigation destination')
    return reply.model_dump()
