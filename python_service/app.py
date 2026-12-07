"""Python API and SPA host. Credentials remain in this process."""
import asyncio
import json
import os
from contextlib import asynccontextmanager
from pathlib import Path

import httpx
from dotenv import load_dotenv
from fastapi import FastAPI, Request
from fastapi.responses import FileResponse, JSONResponse, Response, StreamingResponse
from pydantic import ValidationError

from .contracts import Agent, Chat, Session
from .graph import chat_events, run_agent

ROOT = Path(__file__).resolve().parent.parent
load_dotenv(ROOT / '.env.local')
load_dotenv(ROOT / '.env')


@asynccontextmanager
async def lifespan(app):
    async with httpx.AsyncClient(timeout=60) as client:
        app.state.client = client
        yield


app = FastAPI(lifespan=lifespan, docs_url=None, redoc_url=None, openapi_url=None)


def error(message, status=400):
    return JSONResponse({'error': message}, status_code=status)


def json_object(response):
    value = response.json()
    if not isinstance(value, dict):
        raise ValueError('Expected a JSON object')
    return value


@app.middleware('http')
async def api_boundary(request: Request, call_next):
    if not request.url.path.startswith('/api/'):
        return await call_next(request)
    headers = {'Cache-Control': 'no-store', 'Access-Control-Allow-Origin': '*',
               'Access-Control-Expose-Headers': 'x-vercel-ai-ui-message-stream'}
    if request.method == 'OPTIONS':
        return Response(status_code=204, headers={**headers, 'Access-Control-Allow-Methods': 'POST, OPTIONS', 'Access-Control-Allow-Headers': 'Content-Type'})
    limit = {'/api/speech/whisper': 24 * 1024 * 1024, '/api/speech/session': 64 * 1024, '/api/speech/agent': 256 * 1024}.get(request.url.path, 1024 * 1024)
    body = bytearray()
    async for chunk in request.stream():
        body.extend(chunk)
        if len(body) > limit:
            return JSONResponse({'error': 'Request body is too large.'}, status_code=413, headers=headers)
    request._body = bytes(body)
    response = await call_next(request)
    response.headers.update(headers)
    return response


async def parse(request, schema, message):
    try:
        body = await request.json()
    except (ValueError, UnicodeDecodeError):
        return error('Invalid JSON body.')
    try:
        return schema.model_validate(body, strict=True)
    except ValidationError:
        return error(message)


@app.post('/api/chat')
async def chat(request: Request):
    data = await parse(request, Chat, 'Invalid messages, model, destinations, or app context.')
    if isinstance(data, Response):
        return data

    async def stream():
        async for event in chat_events(data, request.app.state.client, os.getenv('OPENAI_API_KEY', '')):
            yield 'data: ' + json.dumps(event) + '\n\n'
        yield 'data: [DONE]\n\n'

    return StreamingResponse(stream(), media_type='text/event-stream', headers={'x-vercel-ai-ui-message-stream': 'v1', 'X-Accel-Buffering': 'no'})


async def cancellable(request, operation, timeout):
    """Cancel upstream voice work when its browser disconnects or deadline expires."""
    async def disconnected():
        while not await request.is_disconnected():
            await asyncio.sleep(.1)
    task = asyncio.create_task(operation)
    disconnect = asyncio.create_task(disconnected())
    try:
        done, _ = await asyncio.wait([task, disconnect], timeout=timeout, return_when=asyncio.FIRST_COMPLETED)
        if task in done:
            return task.result()
        raise TimeoutError('Request disconnected or timed out')
    finally:
        for pending in (task, disconnect):
            if not pending.done():
                pending.cancel()
        await asyncio.gather(task, disconnect, return_exceptions=True)


@app.post('/api/speech/agent')
async def agent(request: Request):
    data = await parse(request, Agent, 'Invalid voice agent request.')
    if isinstance(data, Response):
        return data
    key = os.getenv('OPENAI_API_KEY')
    if not key:
        return error('OpenAI is not configured.', 503)
    try:
        return await cancellable(request, run_agent(data, request.app.state.client, key), 60)
    except (httpx.HTTPError, ValueError, RuntimeError, KeyError, TimeoutError):
        return error('The voice backend could not complete the request. Please try again.', 502)


async def session_exchange(data, client, key):
    headers = {'Authorization': f'Bearer {key}'}
    if data.mode == 'live':
        history = []
        if data.context:
            page = data.context.page
            history = [{'type': 'message', 'role': 'developer', 'content': [{'type': 'input_text', 'text': f'You are embedded in {page.title}, currently at {page.path}. The supplied conversation is history, not a new request. On connection or reconnection, wait silently for fresh user input. Do not repeat a navigation request or announce the current page. The backend read_page tool can inspect visible workspace content.'}]}]
            history += [{'type': 'message', 'role': item.role, 'content': [{'type': 'output_text' if item.role == 'assistant' else 'input_text', 'text': item.text}]} for item in data.context.history]
            history.append({'type': 'message', 'role': 'developer', 'content': [{'type': 'input_text', 'text': 'End of historical conversation. There is no pending user request. Wait silently for fresh user speech; do not finish, repeat, or acknowledge any historical navigation.'}]})
        response = await client.post('https://api.openai.com/v1/live/sessions', headers=headers, json={
            'session': {'model': 'gpt-live-1.1', 'input': history, 'instructions': 'You are the workspace voice assistant. Your backend agent can reason, search the web, read the current workspace page, and navigate workspace pages. Delegate all app actions, lookups, and reasoning tasks to the client backend. Every navigation request requires a client delegation, including retries; saying Okay or Sure alone does not execute navigation. Requests to go to, open, switch to, or visit a workspace page, in any language, must be delegated to the backend, which returns any navigation action in its final response. Requests to fill customer fields or add/save a customer also require client delegation. The backend returns a form action; the browser fills the controls and validates the Add customer button. Do not say a customer was saved until the browser result confirms it. You cannot navigate by speaking. Do not treat your acknowledgement as task completion. Continue listening while it works. For each fresh navigation request, acknowledge at most once with a short sentence naming the destination you understood, in the same language as the user. For example: Opening the Customer page, or Taking you to Settings. Do not reply with only Sure or Okay. Confirm the requested destination, not successful arrival. Keep it to one short sentence and do not explain navigation timing. Background page updates and navigation results require no spoken response. Do not automatically check or announce navigation completion. After a page change or reconnection, stay silent about the previous navigation: do not say heading there, opening, already there, or any other follow-up. A fresh navigation request may receive its own destination acknowledgement. Restored messages belong to the previous session and do not require an answer. Only answer location questions when the user asks. Ask clarifying questions naturally when needed.', 'delegation': {'type': 'client'}},
            'transport': {'type': 'webrtc', 'sdp': data.sdp},
        })
        if not response.is_success:
            return error(f'GPT-Live-1.1 connection failed (HTTP {response.status_code}). Check model access, key, and quota.', 502)
        result = json_object(response)
        session = result.get('session')
        transport = result.get('transport')
        if (not isinstance(session, dict) or not isinstance(session.get('id'), str)
                or not isinstance(transport, dict) or not isinstance(transport.get('sdp'), str)):
            raise ValueError('Invalid Live response')
        sdp = transport['sdp']
    else:
        response = await client.post('https://api.openai.com/v1/realtime/client_secrets', headers=headers, json={'session': {'type': 'transcription', 'audio': {'input': {'transcription': {'model': 'gpt-live-transcribe', 'delay': 'low'}, 'turn_detection': None}}}})
        if not response.is_success:
            return error(f'Real-time dictation setup failed (HTTP {response.status_code}). Check model access, key, and quota.', 502)
        token = json_object(response).get('value')
        if not isinstance(token, str) or not token:
            raise ValueError('Invalid credential')
        response = await client.post('https://api.openai.com/v1/realtime/calls', headers={'Authorization': f'Bearer {token}', 'Content-Type': 'application/sdp'}, content=data.sdp)
        if not response.is_success:
            return error(f'Real-time dictation connection failed (HTTP {response.status_code}). Please try again.', 502)
        sdp = response.text
        if not sdp.startswith('v=0'):
            raise ValueError('Invalid SDP')
    return JSONResponse({'sdp': sdp}, status_code=201)


@app.post('/api/speech/session')
async def session(request: Request):
    data = await parse(request, Session, 'A supported voice mode and SDP offer are required.')
    if isinstance(data, Response):
        return data
    key = os.getenv('OPENAI_API_KEY')
    if not key:
        return error('OpenAI speech input is not configured on the server.', 503)
    try:
        return await cancellable(request, session_exchange(data, request.app.state.client, key), 45)
    except (httpx.HTTPError, ValueError, KeyError, TimeoutError):
        return error('Could not connect to OpenAI voice. Please try again.', 502)


@app.post('/api/speech/whisper')
async def whisper(request: Request):
    media = request.headers.get('content-type', '').split(';')[0]
    extensions = {'audio/webm': 'webm', 'video/webm': 'webm', 'audio/mp4': 'mp4', 'audio/ogg': 'ogg', 'audio/wav': 'wav'}
    body = await request.body()
    if media not in extensions or not body:
        return error('Send a nonempty audio recording in WebM, MP4, Ogg, or WAV format.')
    key = os.getenv('OPENAI_API_KEY')
    if not key:
        return error('OpenAI speech input is not configured on the server.', 503)
    try:
        response = await cancellable(request, request.app.state.client.post('https://api.openai.com/v1/audio/transcriptions', headers={'Authorization': f'Bearer {key}'}, data={'model': 'whisper-1', 'response_format': 'verbose_json'}, files={'file': (f'recording.{extensions[media]}', body, media)}), 60)
        if not response.is_success:
            return error(f'OpenAI transcription failed (HTTP {response.status_code}). Check your key, access, and quota.', 502)
        value = json_object(response)
        if not isinstance(value.get('text'), str):
            raise ValueError('Invalid transcript')
        result = {'text': value['text']}
        if (isinstance(value.get('duration'), (int, float))
                and not isinstance(value['duration'], bool)):
            result['duration'] = value['duration']
        return result
    except (httpx.HTTPError, ValueError, TimeoutError):
        return error('Could not transcribe the recording. Please try again.', 502)


@app.api_route('/api/{path:path}', methods=['GET', 'POST', 'PUT', 'DELETE', 'PATCH'])
async def missing_api(path: str):
    return error('Not found', 404)


@app.get('/{path:path}')
async def frontend(path: str):
    dist = (ROOT / 'dist').resolve()
    file = (dist / path).resolve()
    if not file.is_relative_to(dist):
        return error('Not found', 404)
    if file.is_file():
        return FileResponse(file)
    if (dist / 'index.html').is_file():
        return FileResponse(dist / 'index.html')
    return error('Build the frontend with pnpm build first.', 503)
