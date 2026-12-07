// AI attribution: Modified with AI assistance.
// Responsibility: Verify voice setup, selected API routing, and resource cleanup.
// Design: public/design.html#api-routing
import assert from "node:assert/strict"
import { test, type TestContext } from "node:test"
import { openVoiceConnection } from "../lib/voice-connection"

function replaceGlobal(t: TestContext, name: string, value: unknown) {
  const previous = Object.getOwnPropertyDescriptor(globalThis, name)
  Object.defineProperty(globalThis, name, {
    configurable: true,
    writable: true,
    value,
  })
  t.after(() => {
    if (previous) Object.defineProperty(globalThis, name, previous)
    else Reflect.deleteProperty(globalThis, name)
  })
}

// Fake only the browser transport. Tests never access a microphone or OpenAI.
class FakeChannel {
  readyState = "open"
  onmessage?: (event: { data: string }) => void
  onclose?: () => void
  onerror?: () => void
  sent: string[] = []
  send(text: string) {
    this.sent.push(text)
  }
  close() {
    this.readyState = "closed"
    this.onclose?.()
  }
  emit(event: object) {
    this.onmessage?.({ data: JSON.stringify(event) })
  }
}
class FakePeer {
  static current: FakePeer
  channel = new FakeChannel()
  iceGatheringState = "complete"
  connectionState = "new"
  localDescription = { sdp: "v=0 offer" }
  onconnectionstatechange?: () => void
  constructor() {
    FakePeer.current = this
  }
  createDataChannel() {
    return this.channel
  }
  sender = {
    track: null as unknown,
    async replaceTrack(track: unknown) {
      this.track = track
    },
  }
  addTransceiver() {
    return { sender: this.sender }
  }
  addTrack() {}
  async createOffer() {
    return this.localDescription
  }
  async setLocalDescription() {}
  async setRemoteDescription() {}
  close() {
    this.connectionState = "closed"
    this.onconnectionstatechange?.()
  }
}
const tick = () => new Promise((resolve) => setTimeout(resolve, 0))

test("voice handshakes use the selected Node server and close aborts the request", async (t) => {
  replaceGlobal(t, "RTCPeerConnection", FakePeer)
  let signal: AbortSignal | null | undefined
  const request = t.mock.method(
    globalThis,
    "fetch",
    async (url: Parameters<typeof fetch>[0], init?: RequestInit) => {
      assert.equal(url, "https://ai.example/api/speech/session")
      signal = init?.signal
      return Response.json({ sdp: "v=0 answer" })
    }
  )
  const connection = openVoiceConnection({
    apiBase: "https://ai.example",
    mode: "realtime",
    prepareOnly: true,
    onEvent() {},
    onError: assert.fail,
  })
  await tick()
  assert.equal(request.mock.callCount(), 1)
  connection.close()
  assert.equal(signal?.aborted, true)
})

test("voice connection waits for session readiness, sends close and releases microphone", async (t) => {
  const track = {
    enabled: true,
    stopped: false,
    stop() {
      this.stopped = true
    },
  }
  replaceGlobal(t, "RTCPeerConnection", FakePeer)
  replaceGlobal(t, "navigator", {
    mediaDevices: {
      getUserMedia: async () => ({
        getAudioTracks: () => [track],
        getTracks: () => [track],
      }),
    },
  })
  t.mock.method(globalThis, "fetch", async () =>
    Response.json({ sdp: "v=0 answer" })
  )
  const errors: string[] = []
  const connection = openVoiceConnection({
    mode: "live",
    onEvent() {},
    onError: (error) => errors.push(error),
  })
  await tick()
  assert.equal(connection.send({ type: "session.close" }), false)
  FakePeer.current.channel.emit({ type: "session.started" })
  connection.mute()
  assert.equal(track.enabled, false)
  assert.equal(connection.send({ type: "session.close" }), true)
  assert.deepEqual(JSON.parse(FakePeer.current.channel.sent[0]), {
    type: "session.close",
  })
  connection.close()
  assert.equal(track.stopped, true)
  assert.equal(FakePeer.current.connectionState, "closed")
  assert.deepEqual(errors, [])
})

test("cancelling during microphone permission releases a late stream without connecting", async (t) => {
  let allow: (value: unknown) => void = () => {}
  let stopped = false
  replaceGlobal(t, "RTCPeerConnection", FakePeer)
  replaceGlobal(t, "navigator", {
    mediaDevices: {
      getUserMedia: () =>
        new Promise((resolve) => {
          allow = resolve
        }),
    },
  })
  const fetch = t.mock.method(globalThis, "fetch", async () => {
    throw new Error("Must not connect")
  })
  const connection = openVoiceConnection({
    mode: "realtime",
    onEvent() {},
    onError() {},
  })
  connection.close()
  allow({
    getTracks: () => [
      {
        stop() {
          stopped = true
        },
      },
    ],
  })
  await tick()
  assert.equal(stopped, true)
  assert.equal(fetch.mock.callCount(), 0)
})

test("primed connection sends no microphone audio until recording and reuses its transport", async (t) => {
  let captures = 0
  const tracks: { stopped: boolean; stop: () => void }[] = []
  replaceGlobal(t, "RTCPeerConnection", FakePeer)
  replaceGlobal(t, "navigator", {
    mediaDevices: {
      getUserMedia: async () => {
        captures++
        const track = {
          stopped: false,
          stop() {
            this.stopped = true
          },
        }
        tracks.push(track)
        return { getAudioTracks: () => [track], getTracks: () => [track] }
      },
    },
  })
  const request = t.mock.method(globalThis, "fetch", async () =>
    Response.json({ sdp: "v=0 answer" })
  )
  const connection = openVoiceConnection({
    mode: "realtime",
    prepareOnly: true,
    onEvent() {},
    onError(message) {
      assert.fail(message)
    },
  })
  await tick()
  assert.equal(captures, 0)
  assert.equal(FakePeer.current.sender.track, null)
  FakePeer.current.channel.emit({ type: "session.created" })
  await connection.startCapture()
  assert.equal(FakePeer.current.sender.track, tracks[0])
  await connection.stopCapture()
  assert.equal(tracks[0].stopped, true)
  assert.equal(FakePeer.current.sender.track, null)
  assert.notEqual(FakePeer.current.connectionState, "closed")
  await connection.startCapture()
  assert.equal(captures, 2)
  assert.equal(request.mock.callCount(), 1)
  assert.equal(FakePeer.current.sender.track, tracks[1])
  connection.close()
  assert.equal(tracks[1].stopped, true)
})

test("closing a primed session during permission prevents a late microphone from being attached", async (t) => {
  let allow: (value: unknown) => void = () => {}
  let stopped = false
  replaceGlobal(t, "RTCPeerConnection", FakePeer)
  replaceGlobal(t, "navigator", {
    mediaDevices: {
      getUserMedia: () =>
        new Promise((resolve) => {
          allow = resolve
        }),
    },
  })
  t.mock.method(globalThis, "fetch", async () =>
    Response.json({ sdp: "v=0 answer" })
  )
  const connection = openVoiceConnection({
    mode: "realtime",
    prepareOnly: true,
    onEvent() {},
    onError(message) {
      assert.fail(message)
    },
  })
  await tick()
  FakePeer.current.channel.emit({ type: "session.created" })
  const capture = connection.startCapture()
  connection.close()
  allow({
    getTracks: () => [
      {
        stop() {
          stopped = true
        },
      },
    ],
  })
  await assert.rejects(capture, /cancelled/)
  assert.equal(stopped, true)
  assert.equal(FakePeer.current.sender.track, null)
})

test("handoff playback monitoring distinguishes speech, silence and blocked playback", async (t) => {
  let level = 128
  let closed = false
  const context = {
    state: "running",
    createAnalyser: () => ({
      fftSize: 2048,
      getByteTimeDomainData: (samples: Uint8Array) => samples.fill(level),
    }),
    createMediaStreamSource: () => ({ connect() {} }),
    async resume() {
      this.state = "running"
    },
    async close() {
      closed = true
    },
  }
  replaceGlobal(
    t,
    "AudioContext",
    class {
      constructor() {
        return context
      }
    }
  )
  replaceGlobal(t, "MediaStream", class {})
  replaceGlobal(t, "RTCPeerConnection", FakePeer)
  replaceGlobal(t, "navigator", {
    mediaDevices: {
      getUserMedia: async () => ({
        getAudioTracks: () => [],
        getTracks: () => [],
      }),
    },
  })
  t.mock.method(globalThis, "fetch", async () =>
    Response.json({ sdp: "v=0 answer" })
  )
  const audio = {
    paused: false,
    srcObject: null,
    async play() {
      this.paused = false
    },
    pause() {
      this.paused = true
    },
  }
  const connection = openVoiceConnection({
    mode: "live",
    audio: audio as unknown as HTMLAudioElement,
    onEvent() {},
    onError(message) {
      assert.fail(message)
    },
  })
  await tick()
  assert.equal(connection.playbackActive(), null)
  ;(
    FakePeer.current as unknown as { ontrack: (event: object) => void }
  ).ontrack({ track: {} })
  assert.equal(connection.playbackActive(), false)
  level = 150
  assert.equal(connection.playbackActive(), true)
  audio.paused = true
  assert.equal(connection.playbackActive(), null)
  await connection.resumePlayback()
  assert.equal(connection.playbackActive(), true)
  connection.close()
  assert.equal(closed, true)
})
