<div align="center">
  
# 🛑 mcp-circuit-breaker 🔌

**A lightweight, zero-dependency-style protective proxy for AI Agents using Anthropic's API.**  
*Stop infinite reasoning loops. Prevent token exhaustion. Save your API budget.*

[![TypeScript](https://img.shields.io/badge/TypeScript-007ACC?style=for-the-badge&logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![Node.js](https://img.shields.io/badge/Node.js-43853D?style=for-the-badge&logo=node.js&logoColor=white)](https://nodejs.org/)
[![Anthropic](https://img.shields.io/badge/Anthropic_Claude-D4A373?style=for-the-badge&logo=anthropic&logoColor=white)](https://anthropic.com/)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg?style=for-the-badge)](https://opensource.org/licenses/MIT)

</div>

---

## 💸 The Problem: The Infinite Tool Loop

When building autonomous AI Agents (like Paperclip, AutoGPT, etc.) with tool-use (Function Calling), they sometimes encounter errors and hallucinate. Instead of recovering, they get stuck executing the **exact same tool with the exact same arguments... forever.**

Because Anthropic's API charges per token (including the context history), these repeating loops exponentially blow up your token usage and burn through your API budget in minutes.

---

## 🛡️ The Solution: `mcp-circuit-breaker`

`mcp-circuit-breaker` is a local Node.js proxy that sits between your Agent and the Anthropic API. 

It intercepts every `/v1/messages` request, hashes the payload the AI is trying to send, and monitors repetitions. **If it detects the exact same payload 3 times within a 2-minute window**, it blocks the request and sends a **synthetic error message** back to the agent:

> *"ERROR: You are stuck in a repetitive loop. Please halt execution immediately, summarize your failure clearly, and wait for human intervention before continuing."*

---

## 📐 Architecture overview

```mermaid
sequenceDiagram
    participant Agent as 🤖 AI Agent
    participant Proxy as 🛑 Circuit Breaker
    participant Anthropic as 🧠 Anthropic API

    Agent->>Proxy: POST /v1/messages<br/>(Tool: search("X"))
    Proxy->>Proxy: Hash Payload (e.g. 3c010b...)<br/>Cache Hit=1
    Proxy->>Anthropic: Forward Request
    Anthropic-->>Agent: Returns result error

    Agent->>Proxy: POST /v1/messages<br/>(Tool: search("X"))
    Proxy->>Proxy: Cache Hit=2
    Proxy->>Anthropic: Forward Request
    Anthropic-->>Agent: Returns result error

    Agent->>Proxy: POST /v1/messages<br/>(Tool: search("X"))
    Proxy->>Proxy: Cache Hit=3 (Tripped! 🚨)
    Proxy-->>Agent: SYNTHETIC RESPONSE:<br/>"ERROR: Loop detected. Halt."
```

---

## 🚀 Quick Start

### 1️⃣ Installation

Clone the repository and install the dependencies:

```bash
git clone https://github.com/your-username/mcp-circuit-breaker.git
cd mcp-circuit-breaker
npm install
```

### 2️⃣ Configuration

Create a `.env` file based on the example:

```bash
cp .env.example .env
```

| Variable | Default | Description |
| :--- | :--- | :--- |
| `PROXY_PORT` | `3131` | The local port this proxy will run on. |
| `ANTHROPIC_BASE_URL` | `https://api.anthropic.com` | Target upstream (only change if mocking). |
| `ANTHROPIC_API_KEY` | *(empty)* | Optional. If set, the proxy injects it for you! |
| `LOG_LEVEL` | `info` | Set to `silent`, `info`, or `verbose`. |

### 3️⃣ Running the Proxy

For local development/testing:
```bash
npm run dev
```

For production builds:
```bash
npm run build && npm start
```

### 4️⃣ Protecting Your Agent

To use the proxy, simply change your agent's Anthropic host URL to point to the local server. Almost all SDKs (including Anthropic's official SDKs) support this.

```bash
export ANTHROPIC_BASE_URL="http://localhost:3131"
```

---

## 🔍 Diagnostic & Control Endpoints

The proxy isn't just a black box; it exposes endpoints to help you monitor agent behavior in real-time.

### View the Cache
See exactly what hashes your agent is currently spamming:
```bash
GET http://localhost:3131/status
```
```json
{
  "uptime_seconds": 142,
  "tracked_hashes": 1,
  "entries": [
    { "hash": "3c010b84285df...", "count": 2, "window_started_ms_ago": 45000 }
  ]
}
```

### Reset a Hash manually
If a human steps in, fixes the issue, and wants the agent to try that exact command again, you can manually clear the hash memory:
```bash
DELETE http://localhost:3131/reset/<hash>
```

---

## 🛠️ The Synthetic Response

When the proxy trips, it doesn't just error out with a `500`. It actively shapes an Anthropic-compliant JSON response so your Agent framework gracefully parses the "error" as a standard response from Claude:

```json
{
  "id": "cbr_1711234567890",
  "type": "message",
  "role": "assistant",
  "model": "circuit-breaker-v1",
  "content": [
    {
      "type": "text",
      "text": "ERROR: You are stuck in a repetitive loop. The same tool call has been detected 3 times within a 2-minute window. Please halt execution immediately..."
    }
  ],
  "stop_reason": "end_turn"
}
```

---

<div align="center">
  <i>Built to support safe autonomous AI research and keep your tokens where they belong.</br>
  MIT Licensed. Contributions welcome.</i>
</div>
