<div align="center">

# 💬 Real-Time Chat Application

[![Node.js](https://img.shields.io/badge/Node.js-18+-339933?style=for-the-badge&logo=node.js&logoColor=white)](https://nodejs.org)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.3-3178C6?style=for-the-badge&logo=typescript&logoColor=white)](https://typescriptlang.org)
[![NestJS](https://img.shields.io/badge/NestJS-10-E0234E?style=for-the-badge&logo=nestjs&logoColor=white)](https://nestjs.com)
[![React](https://img.shields.io/badge/React-18-61DAFB?style=for-the-badge&logo=react&logoColor=black)](https://react.dev)
[![Supabase](https://img.shields.io/badge/Supabase-Auth%20+%20DB-3FCF8E?style=for-the-badge&logo=supabase&logoColor=white)](https://supabase.com)
[![WebSocket](https://img.shields.io/badge/WebSocket-Native-FF6F00?style=for-the-badge&logo=websocket&logoColor=white)](https://developer.mozilla.org/en-US/docs/Web/API/WebSockets_API)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow?style=for-the-badge)](LICENSE)

A production-grade real-time chat application using **Native WebSockets**, **NestJS**, **React**, and **Supabase** — no Socket.IO, no Firebase, no Supabase Realtime.

</div>

---

## 📖 Table of Contents

- [🏗️ Architecture Overview](#️-architecture-overview)
- [✨ Features](#-features)
- [🛠️ Tech Stack](#️-tech-stack)
- [📁 Project Structure](#-project-structure)
- [🚀 Getting Started](#-getting-started)
- [🔌 WebSocket Events](#-websocket-events)
- [🌐 REST API Endpoints](#-rest-api-endpoints)
- [🔐 Authentication Flow](#-authentication-flow)
- [🔒 Security Features](#-security-features)
- [🤝 Friend System](#-friend-system)
- [📡 Presence Tracking](#-presence-tracking)
- [⚠️ Edge Cases Handled](#️-edge-cases-handled)
- [🗄️ Database Schema](#️-database-schema)
- [🤝 Contributing](#-contributing)
- [📝 License](#-license)

---

## 🏗️ Architecture Overview

```
┌─────────────────┐     WebSocket      ┌─────────────────┐     PostgreSQL     ┌─────────────────┐
│   React App     │◄──────────────────►│  NestJS Backend │◄──────────────────►│    Supabase     │
│   (Frontend)    │    (JWT Auth)      │   (WS Gateway)  │    (Source of     │   (Database +   │
│                 │                    │                 │      Truth)       │      Auth)      │
└─────────────────┘                    └─────────────────┘                    └─────────────────┘
```

### 🧠 Key Design Decisions

| Decision | Rationale |
|----------|-----------|
| **Native WebSockets** | Using `@nestjs/platform-ws` for real-time transport — zero abstraction overhead |
| **Database as Source of Truth** | Messages are persisted to PostgreSQL **before** WebSocket delivery |
| **Supabase Auth** | Email + password authentication with JWT tokens |
| **In-Memory Presence** | Connection tracking via `Map<userId, Set<WebSocket>>` |
| **Message State Machine** | `SENT → DELIVERED → READ` with server-controlled transitions |

---

## ✨ Features

- 💬 **Real-time Messaging** — Instant message delivery via native WebSockets
- 📨 **Message State Machine** — `SENT → DELIVERED → READ` with server-controlled transitions
- 👥 **Friend System** — Send/accept friend requests, search by phone number
- 🟢 **Presence Tracking** — Real-time online/offline status and last seen
- ⌨️ **Typing Indicators** — See when someone is typing in real-time
- 🔄 **Offline Message Queue** — Messages stored and delivered on reconnect
- 📱 **Multi-Tab Support** — Multiple connections per user
- 🔐 **JWT Authentication** — Secure WebSocket handshake with token validation
- 🎯 **Deduplication** — Client-generated message IDs prevent duplicate delivery
- 💓 **Heartbeat Monitoring** — Automatic stale connection detection (30s intervals)

---

## 🛠️ Tech Stack

### 🎨 Frontend
| Technology | Purpose |
|------------|---------|
| React 18 + TypeScript | UI framework |
| Vite | Build tool & dev server |
| TailwindCSS | Utility-first CSS |
| Lucide React | Icon library |
| Supabase JS SDK | Auth client |
| Native WebSocket API | Real-time transport |

### ⚙️ Backend
| Technology | Purpose |
|------------|---------|
| NestJS + TypeScript | Server framework |
| `@nestjs/platform-ws` | Native WebSocket gateway |
| `@nestjs/websockets` | WebSocket decorators & utilities |
| Supabase JS SDK | Database + auth validation |
| `class-validator` | Request payload validation |
| `ioredis` | Redis client (presence/events) |

### 🗄️ Database
| Technology | Purpose |
|------------|---------|
| PostgreSQL (via Supabase) | Primary data store |
| Supabase Auth | Email + password authentication |

---

## 📁 Project Structure

```
websockets/
├── 📂 frontend/                          # React application
│   ├── 📂 src/
│   │   ├── 📂 components/
│   │   │   ├── AddFriendModal.tsx        # Friend request modal (phone search)
│   │   │   └── FriendRequestsList.tsx    # Pending friend requests UI
│   │   ├── 📂 contexts/
│   │   │   └── AuthContext.tsx           # Auth state provider
│   │   ├── 📂 hooks/
│   │   │   └── useWebSocket.ts          # WebSocket connection hook
│   │   ├── 📂 lib/
│   │   │   └── supabase.ts             # Supabase client config
│   │   ├── 📂 pages/
│   │   │   ├── Chat.tsx                 # Main chat view
│   │   │   ├── Login.tsx                # Login page
│   │   │   └── Signup.tsx               # Signup page
│   │   ├── 📂 types/
│   │   │   └── websocket.ts            # WebSocket event type definitions
│   │   ├── App.tsx                      # Router + auth guard
│   │   ├── main.tsx                     # Entry point
│   │   └── index.css                    # Global styles
│   ├── .env.example                     # Frontend env template
│   ├── index.html                       # HTML entry
│   ├── package.json
│   ├── vite.config.ts
│   ├── tailwind.config.js
│   ├── postcss.config.js
│   └── tsconfig.json
│
├── 📂 backend/                           # NestJS application
│   ├── 📂 src/
│   │   ├── 📂 auth/
│   │   │   ├── auth.controller.ts       # Auth REST endpoints
│   │   │   ├── auth.guard.ts            # HTTP auth guard
│   │   │   ├── auth.module.ts
│   │   │   ├── auth.service.ts          # JWT validation logic
│   │   │   └── ws-auth.guard.ts         # WebSocket auth guard
│   │   ├── 📂 chat/
│   │   │   ├── chat.controller.ts       # Chat REST endpoints
│   │   │   ├── chat.gateway.ts          # WebSocket gateway (core)
│   │   │   ├── chat.module.ts
│   │   │   └── chat.service.ts          # Chat business logic
│   │   ├── 📂 presence/
│   │   │   ├── presence.controller.ts   # Presence REST endpoints
│   │   │   ├── presence.module.ts
│   │   │   └── presence.service.ts      # Online/offline + typing tracking
│   │   ├── 📂 supabase/
│   │   │   ├── supabase.module.ts
│   │   │   └── supabase.service.ts      # Supabase client factory
│   │   ├── 📂 types/
│   │   │   └── websocket.types.ts       # Server-side WS types
│   │   ├── app.module.ts                # Root module
│   │   └── main.ts                      # Entry point
│   ├── .env.example                     # Backend env template
│   ├── nest-cli.json
│   ├── package.json
│   └── tsconfig.json
│
├── .gitignore
└── README.md
```

---

## 🚀 Getting Started

### 📋 Prerequisites

- **Node.js** 18+ ([download](https://nodejs.org))
- **npm** or **yarn**
- **Supabase** project ([create one](https://supabase.com/dashboard))

### 1️⃣ Clone & Install

```bash
git clone https://github.com/balu-16/websockets.git
cd websockets

# Install frontend dependencies
cd frontend
npm install

# Install backend dependencies
cd ../backend
npm install
```

### 2️⃣ Environment Setup

#### 🎨 Frontend (`.env`)

```bash
cp frontend/.env.example frontend/.env
```

| Variable | Description | Example |
|----------|-------------|---------|
| `VITE_SUPABASE_URL` | Your Supabase project URL | `https://xxxx.supabase.co` |
| `VITE_SUPABASE_ANON_KEY` | Supabase anonymous/public key | `eyJhbGciOi...` |
| `VITE_WS_URL` | WebSocket server endpoint | `ws://localhost:3001/ws` |

#### ⚙️ Backend (`.env`)

```bash
cp backend/.env.example backend/.env
```

| Variable | Description | Example |
|----------|-------------|---------|
| `SUPABASE_URL` | Your Supabase project URL | `https://xxxx.supabase.co` |
| `SUPABASE_ANON_KEY` | Supabase anonymous/public key | `eyJhbGciOi...` |
| `SUPABASE_SERVICE_ROLE_KEY` | Supabase service role key (privileged) | `eyJhbGciOi...` |
| `PORT` | Backend server port | `3001` |

> ⚠️ **Important**: The `SUPABASE_SERVICE_ROLE_KEY` has admin access — **never** expose it in the frontend or commit it to version control.

### 3️⃣ Supabase Database Setup

Create the required tables in your Supabase project:

```sql
-- Profiles (extends auth.users)
CREATE TABLE profiles (
  id UUID REFERENCES auth.users PRIMARY KEY,
  display_name TEXT,
  avatar_url TEXT,
  phone_number TEXT UNIQUE,
  is_online BOOLEAN DEFAULT FALSE,
  last_seen TIMESTAMPTZ DEFAULT NOW(),
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- Conversations
CREATE TABLE conversations (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  name TEXT,
  is_group BOOLEAN DEFAULT FALSE,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- Conversation Participants
CREATE TABLE conversation_participants (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  conversation_id UUID REFERENCES conversations(id) ON DELETE CASCADE,
  user_id UUID REFERENCES profiles(id) ON DELETE CASCADE,
  joined_at TIMESTAMPTZ DEFAULT NOW(),
  UNIQUE(conversation_id, user_id)
);

-- Messages
CREATE TABLE messages (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  conversation_id UUID REFERENCES conversations(id) ON DELETE CASCADE,
  sender_id UUID REFERENCES profiles(id),
  content TEXT NOT NULL,
  message_type TEXT DEFAULT 'text',
  status TEXT DEFAULT 'sent' CHECK (status IN ('sent', 'delivered', 'read')),
  client_message_id TEXT,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  delivered_at TIMESTAMPTZ,
  read_at TIMESTAMPTZ
);

-- Friend Requests
CREATE TABLE friend_requests (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  sender_id UUID REFERENCES profiles(id) ON DELETE CASCADE,
  receiver_id UUID REFERENCES profiles(id) ON DELETE CASCADE,
  status TEXT DEFAULT 'pending' CHECK (status IN ('pending', 'accepted', 'rejected')),
  created_at TIMESTAMPTZ DEFAULT NOW(),
  UNIQUE(sender_id, receiver_id)
);
```

### 4️⃣ Start the Applications

```bash
# Terminal 1 — Backend
cd backend
npm run start:dev

# Terminal 2 — Frontend
cd frontend
npm run dev
```

### 5️⃣ Access the Application

| Service | URL |
|---------|-----|
| 🎨 Frontend | [http://localhost:5173](http://localhost:5173) |
| ⚙️ Backend API | [http://localhost:3001](http://localhost:3001) |
| 🔌 WebSocket | `ws://localhost:3001/ws` |

---

## 🔌 WebSocket Events

### 📤 Client → Server

| Event | Payload | Description |
|-------|---------|-------------|
| `send_message` | `{ conversation_id, content, client_message_id, message_type? }` | Send a chat message |
| `mark_read` | `{ conversation_id, message_ids[] }` | Mark messages as read |
| `typing` | `{ conversation_id, is_typing }` | Typing indicator |
| `join_conversation` | `{ conversation_id }` | Join a conversation room |
| `leave_conversation` | `{ conversation_id }` | Leave a conversation room |

### 📥 Server → Client

| Event | Payload | Description |
|-------|---------|-------------|
| `authenticated` | `{ userId, message }` | WebSocket auth successful |
| `auth_error` | `{ message }` | Authentication failed |
| `new_message` | `{ id, conversation_id, sender_id, content, status, created_at, sender? }` | New message received |
| `message_sent_ack` | `{ client_message_id, message_id, conversation_id, status, created_at }` | Server acknowledged message |
| `message_delivered` | `{ message_id, conversation_id, delivered_at }` | Message was delivered to recipient |
| `message_read` | `{ message_id, conversation_id, read_at, read_by }` | Single message was read |
| `messages_read` | `{ conversation_id, message_ids[], read_at, read_by }` | Batch messages marked as read |
| `pending_messages` | `{ messages[] }` | Undelivered messages on reconnect |
| `typing` | `{ conversation_id, user_id, is_typing }` | Someone is typing |
| `user_online` | `{ user_id }` | User came online |
| `user_offline` | `{ user_id, last_seen }` | User went offline |
| `error` | `{ code, message }` | Generic error event |

### 🔌 WebSocket Close Codes

| Code | Constant | Description |
|------|----------|-------------|
| `4001` | `MISSING_TOKEN` | No JWT token provided in connection |
| `4002` | `INVALID_TOKEN` | JWT token is invalid |
| `4003` | `TOKEN_EXPIRED` | JWT token has expired |
| `4004` | `UNAUTHORIZED` | User not authorized for this action |

### 🔄 Connection States

```
connecting → connected → authenticated → disconnected
                            ↓                 ↓
                         error           reconnecting
```

---

## 🌐 REST API Endpoints

All REST endpoints require a valid JWT in the `Authorization: Bearer <token>` header.

### 🔐 Auth

| Method | Endpoint | Description |
|--------|----------|-------------|
| — | `supabase.auth.signUp()` | Register a new user |
| — | `supabase.auth.signInWithPassword()` | Log in with email + password |
| — | `supabase.auth.signOut()` | Log out |

### 💬 Chat

| Method | Endpoint | Description |
|--------|----------|-------------|
| `GET` | `/chat/conversations` | List all conversations for the authenticated user |
| `GET` | `/chat/conversations/:id` | Get conversation details |
| `POST` | `/chat/conversations` | Create a new conversation |
| `POST` | `/chat/conversations/direct` | Start a direct conversation by email |
| `GET` | `/chat/conversations/:id/messages` | Get messages (supports `?limit=` & `?before=` pagination) |
| `POST` | `/chat/messages` | Send a message (REST fallback) |
| `PUT` | `/chat/messages/:id` | Edit a message |
| `DELETE` | `/chat/messages/:id` | Delete a message |
| `GET` | `/chat/users/search` | Search users by name (`?q=`) |
| `POST` | `/chat/conversations/:id/read` | Mark conversation as read |

### 🟢 Presence

| Method | Endpoint | Description |
|--------|----------|-------------|
| `POST` | `/presence/online` | Set user status to online |
| `POST` | `/presence/offline` | Set user status to offline |
| `POST` | `/presence/typing` | Set typing indicator for a conversation |
| `GET` | `/presence/typing/:conversationId` | Get users currently typing in a conversation |

---

## 🔐 Authentication Flow

```
┌──────────┐   1. signUp / signIn   ┌──────────┐   2. JWT Token   ┌──────────┐
│  Client  │───────────────────────►│ Supabase │─────────────────►│  Client  │
└──────────┘                        └──────────┘                  └────┬─────┘
                                                                      │
                           3. ws://host/ws?token=<JWT>                │
                                                                      ▼
                                                                ┌──────────┐
                           6. authenticated { userId }          │  Server  │
                              ◄─────────────────────────────────│ (WS GW)  │
                                                                │          │
                           or auth_error / close(4001-4004)     │          │
                              ◄─────────────────────────────────│          │
                                                                └──────────┘
```

1. 👤 User signs up/logs in via Supabase Auth (email + password)
2. 🎫 Frontend receives JWT access token
3. 🔌 WebSocket connection includes JWT in query string: `ws://host/ws?token=<JWT>`
4. ✅ Backend validates JWT using Supabase public key
5. ❌ Unauthenticated connections are rejected with close codes `4001`–`4004`

---

## 🔒 Security Features

- 🔐 **JWT validation** during WebSocket handshake
- 🆔 **Sender ID verification** against authenticated user
- 👥 **Conversation membership** checked before message send
- 🖥️ **Server-controlled** delivery/read status (never trust the client)
- ✅ **Input validation** on all WebSocket payloads (`class-validator`)
- 🛡️ **Service role key** isolated to backend only

---

## 🤝 Friend System

The application includes a full friend request system:

### 📱 Adding Friends

Users can search for friends by **phone number** via the `AddFriendModal` component:

1. Open the friend request modal
2. Enter the phone number of the user you want to add
3. System searches the `profiles` table for a matching phone number
4. Send a friend request (stored in `friend_requests` table)

### ✅ Managing Requests

The `FriendRequestsList` component displays pending friend requests:

- 📥 **Incoming requests** — Accept or reject
- 📤 **Outgoing requests** — View status (pending/accepted/rejected)
- 🔄 **Real-time updates** — Requests appear without page refresh

### 📊 Friend Request States

| Status | Description |
|--------|-------------|
| `pending` | Request sent, awaiting response |
| `accepted` | Users are now friends |
| `rejected` | Request declined |

---

## 📡 Presence Tracking

Real-time presence is managed via in-memory connection tracking:

### 🟢 How It Works

1. **Connection** → User connects via WebSocket → `user_online` event broadcast
2. **Heartbeat** → Server pings every 30 seconds → stale connections terminated
3. **Disconnection** → User disconnects → `user_offline` event broadcast with `last_seen`
4. **Multi-Tab** → Multiple connections per user supported via `Set<WebSocket>`
5. **Database Sync** → `is_online` and `last_seen` persisted to `profiles` table

### ⌨️ Typing Indicators

- Sent via `typing` event with `{ conversation_id, is_typing }`
- Broadcast to conversation participants in real-time
- Also available via REST: `POST /presence/typing`

---

## ⚠️ Edge Cases Handled

| Scenario | Solution |
|----------|----------|
| 🔌 **Socket Disconnect Mid-Send** | Message already persisted; client retries; server deduplicates via `client_message_id` |
| 🔄 **Page Refresh** | Reconnect WebSocket, fetch pending messages from DB |
| 📨 **Duplicate Delivery Prevention** | Track delivered message IDs in memory (`recentlyDelivered` map) |
| 📱 **Multiple Tabs** | Support multiple connections per user via `Set<WebSocket>` |
| ⏰ **Token Expiry** | Frontend detects close code `4002`, triggers re-auth flow |
| 📴 **Offline Messages** | Messages stored with `status='sent'`, delivered on reconnect |
| 💀 **Stale Connections** | Heartbeat ping every 30s; unresponsive sockets terminated |

---

## 🗄️ Database Schema

### 📊 Tables

| Table | Purpose |
|-------|---------|
| `profiles` | User profiles (extends `auth.users`) |
| `conversations` | Chat rooms/conversations |
| `conversation_participants` | Many-to-many: users ↔ conversations |
| `messages` | Chat messages with delivery status |
| `friend_requests` | Friend request management |

### 📨 Message Status Flow

```
┌──────────┐      ┌──────────────┐      ┌──────────┐
│   SENT   │─────►│  DELIVERED   │─────►│   READ   │
│          │      │              │      │          │
│ Persisted│      │  Recipient   │      │ Recipient│
│ to DB    │      │  received    │      │ viewed   │
│          │      │  via WS      │      │ chat     │
└──────────┘      └──────────────┘      └──────────┘
```

| Status | Description |
|--------|-------------|
| `sent` | ✅ Message persisted to database |
| `delivered` | 📨 Recipient received via WebSocket |
| `read` | 👁️ Recipient viewed the conversation |

---

## 🤝 Contributing

Contributions are welcome! Here's how to get started:

### 🍴 Fork & Clone

```bash
git clone https://github.com/<your-username>/websockets.git
cd websockets
```

### 🌿 Create a Branch

```bash
git checkout -b feature/your-feature-name
```

### 📝 Commit Guidelines

Use conventional commits:

| Prefix | Description |
|--------|-------------|
| `feat:` | New feature |
| `fix:` | Bug fix |
| `docs:` | Documentation changes |
| `style:` | Code style (formatting, semicolons, etc.) |
| `refactor:` | Code refactoring |
| `test:` | Adding or updating tests |
| `chore:` | Maintenance tasks |

```bash
git commit -m "feat: add message reactions support"
```

### ✅ Before Submitting

- [ ] Code compiles without errors (`npm run build`)
- [ ] No TypeScript errors
- [ ] Environment variables documented if added
- [ ] README updated if adding new features

### 📬 Submit a Pull Request

```bash
git push origin feature/your-feature-name
```

Then open a PR on GitHub against the `main` branch.

---

## 📝 License

This project is licensed under the **MIT License** — see the [LICENSE](LICENSE) file for details.

---

<div align="center">

**💡 "WebSockets for transport, PostgreSQL for truth."**

The architecture ensures message durability by persisting to the database **first**, then attempting WebSocket delivery. No messages are lost — even during network issues or server restarts.

</div>
