# 💬 Real-Time Chat Application

[![NestJS](https://img.shields.io/badge/NestJS-10.3-e0234e?logo=nestjs&logoColor=white)](https://nestjs.com)
[![React](https://img.shields.io/badge/React-18.2-61dafb?logo=react&logoColor=black)](https://react.dev)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.3-3178c6?logo=typescript&logoColor=white)](https://www.typescriptlang.org)
[![Supabase](https://img.shields.io/badge/Supabase-2.39-3fcf8e?logo=supabase&logoColor=white)](https://supabase.com)
[![Vite](https://img.shields.io/badge/Vite-5.0-646cff?logo=vite&logoColor=white)](https://vitejs.dev)
[![TailwindCSS](https://img.shields.io/badge/TailwindCSS-3.4-06b6d4?logo=tailwindcss&logoColor=white)](https://tailwindcss.com)
[![License: MIT](https://img.shields.io/badge/License-MIT-green.svg)](#-license)

A production-grade real-time chat application using **Native WebSockets**, **NestJS**, **React**, and **Supabase**.

> 🚀 No Socket.IO. No Firebase. No Supabase Realtime. Just raw WebSockets done right.

---

## 📐 Architecture Overview

```
┌─────────────────┐     WebSocket      ┌─────────────────┐     PostgreSQL     ┌─────────────────┐
│   React App     │◄──────────────────►│  NestJS Backend │◄──────────────────►│    Supabase     │
│   (Frontend)    │    (JWT Auth)      │   (WS Gateway)  │    (Source of     │   (Database +   │
│                 │                    │                 │      Truth)       │      Auth)      │
└─────────────────┘                    └─────────────────┘                    └─────────────────┘
```

### 🎯 Key Design Decisions

1. **Native WebSockets**: Using `@nestjs/platform-ws` for real-time transport (NO Firebase, NO Socket.IO, NO Supabase Realtime)
2. **Database as Source of Truth**: Messages are persisted to PostgreSQL BEFORE WebSocket delivery
3. **Supabase Auth**: Email + password authentication with JWT tokens
4. **In-Memory Presence**: Connection tracking via `Map<userId, Set<WebSocket>>`
5. **Message State Machine**: `SENT → DELIVERED → READ` with server-controlled transitions

---

## 📨 Message Delivery Flow

```
┌──────────┐     1. send_message      ┌──────────┐     2. INSERT        ┌──────────┐
│  Client  │─────────────────────────►│  Server  │────────────────────►│ Database │
│          │                          │          │    status='sent'    │          │
│          │◄─────────────────────────│          │◄────────────────────│          │
│          │    3. message_sent_ack   │          │     message_id      │          │
└──────────┘                          └──────────┘                      └──────────┘
                                           │
                                           │ 4. If recipient online
                                           ▼
                                      ┌──────────┐
                                      │ Recipient│
                                      │  Client  │
                                      │          │◄── 5. new_message
                                      └──────────┘
                                           │
                                           │ 6. UPDATE status='delivered'
                                           ▼
                                      ┌──────────┐
                                      │  Sender  │◄── 7. message_delivered
                                      │  Client  │
                                      └──────────┘
```

---

## 🗄️ Database Schema

### Tables

| Table | Purpose |
|-------|---------|
| `profiles` | User profiles (extends auth.users) |
| `conversations` | Chat rooms/conversations |
| `conversation_participants` | Many-to-many: users ↔ conversations |
| `messages` | Chat messages with delivery status |

### Message Status

| Status | Emoji | Description |
|--------|-------|-------------|
| `sent` | ✉️ | Message persisted to database |
| `delivered` | ✅ | Recipient received via WebSocket |
| `read` | 👁️ | Recipient viewed the conversation |

---

## 🛠️ Tech Stack

### Frontend
| Technology | Purpose |
|------------|---------|
| ⚛️ React 18 + TypeScript | UI framework |
| ⚡ Vite 5 | Build tool & dev server |
| 🎨 TailwindCSS 3.4 | Utility-first styling |
| 🔷 Lucide React | Icon library |
| 🔐 Supabase JS SDK | Auth client |
| 🔌 Native WebSocket API | Real-time transport |

### Backend
| Technology | Purpose |
|------------|---------|
| 🐱 NestJS 10 + TypeScript | Server framework |
| 🔌 Native WebSockets (`@nestjs/platform-ws`) | Real-time gateway |
| 🗄️ Supabase JS SDK | Database + auth validation |
| ✅ class-validator | Input validation |

### Database
| Technology | Purpose |
|------------|---------|
| 🐘 PostgreSQL (via Supabase) | Persistent storage |
| 🔑 Supabase Auth | Email + password auth |

---

## 📁 Project Structure

```
websockets/
├── 📂 frontend/                  # React application
│   ├── src/
│   │   ├── components/          # UI components
│   │   │   ├── AddFriendModal.tsx
│   │   │   └── FriendRequestsList.tsx
│   │   ├── contexts/            # React contexts (Auth)
│   │   │   └── AuthContext.tsx
│   │   ├── hooks/               # Custom hooks
│   │   │   └── useWebSocket.ts  # WebSocket connection manager
│   │   ├── lib/                 # Utility libraries
│   │   │   └── supabase.ts      # Supabase client config
│   │   ├── pages/               # Route pages
│   │   │   ├── Chat.tsx
│   │   │   ├── Login.tsx
│   │   │   └── Signup.tsx
│   │   ├── types/               # TypeScript types
│   │   │   └── websocket.ts
│   │   ├── App.tsx              # Main app with routing
│   │   └── main.tsx             # Entry point
│   ├── .env.example
│   ├── package.json
│   ├── vite.config.ts
│   └── tailwind.config.js
│
├── 📂 backend/                   # NestJS application
│   ├── src/
│   │   ├── auth/                # Authentication module
│   │   │   ├── auth.controller.ts
│   │   │   ├── auth.guard.ts    # HTTP JWT guard
│   │   │   ├── auth.module.ts
│   │   │   ├── auth.service.ts
│   │   │   └── ws-auth.guard.ts # WebSocket JWT guard
│   │   ├── chat/                # Chat module
│   │   │   ├── chat.controller.ts
│   │   │   ├── chat.gateway.ts  # WebSocket gateway
│   │   │   ├── chat.module.ts
│   │   │   └── chat.service.ts
│   │   ├── presence/            # Online presence module
│   │   │   ├── presence.controller.ts
│   │   │   ├── presence.module.ts
│   │   │   └── presence.service.ts
│   │   ├── supabase/            # Supabase integration
│   │   │   ├── supabase.module.ts
│   │   │   └── supabase.service.ts
│   │   ├── types/               # WebSocket types
│   │   │   └── websocket.types.ts
│   │   ├── app.module.ts        # Root module
│   │   └── main.ts              # Entry point
│   ├── .env.example
│   ├── package.json
│   └── nest-cli.json
│
├── .gitignore
└── README.md
```

---

## 🚀 Getting Started

### Prerequisites

- **Node.js** 18+ ([download](https://nodejs.org))
- **npm** 9+ (comes with Node.js)
- **Supabase** project ([create one](https://supabase.com/dashboard))

### 1️⃣ Clone the Repository

```bash
git clone https://github.com/balu-16/websockets.git
cd websockets
```

### 2️⃣ Set Up Supabase

1. Go to [supabase.com/dashboard](https://supabase.com/dashboard) and create a new project
2. Navigate to **Settings → API** and copy:
   - **Project URL** → `SUPABASE_URL`
   - **anon public** key → `SUPABASE_ANON_KEY`
   - **service_role** key → `SUPABASE_SERVICE_ROLE_KEY`
3. In the Supabase SQL Editor, run the database schema to create the required tables

### 3️⃣ Configure Environment Variables

**Backend** (`backend/.env`):

```bash
cp backend/.env.example backend/.env
```

| Variable | Description | Example |
|----------|-------------|---------|
| `SUPABASE_URL` | Your Supabase project URL | `https://xxxx.supabase.co` |
| `SUPABASE_ANON_KEY` | Supabase anon/public key | `eyJhbGciOi...` |
| `SUPABASE_SERVICE_ROLE_KEY` | Supabase service role key (privileged) | `eyJhbGciOi...` |
| `PORT` | Backend server port | `3001` |

**Frontend** (`frontend/.env`):

```bash
cp frontend/.env.example frontend/.env
```

| Variable | Description | Example |
|----------|-------------|---------|
| `VITE_SUPABASE_URL` | Same Supabase project URL | `https://xxxx.supabase.co` |
| `VITE_SUPABASE_ANON_KEY` | Same anon/public key | `eyJhbGciOi...` |
| `VITE_WS_URL` | WebSocket server URL | `ws://localhost:3001/ws` |

> ⚠️ **Important**: The `VITE_` prefix is required for Vite to expose env vars to the client bundle. Never put `SUPABASE_SERVICE_ROLE_KEY` in the frontend `.env`!

### 4️⃣ Install Dependencies

```bash
# Frontend
cd frontend
npm install

# Backend
cd ../backend
npm install
```

### 5️⃣ Start the Applications

Open two terminal windows:

```bash
# Terminal 1 — Backend (NestJS)
cd backend
npm run start:dev
# → Server running on http://localhost:3001
# → WebSocket on ws://localhost:3001/ws

# Terminal 2 — Frontend (React + Vite)
cd frontend
npm run dev
# → App running on http://localhost:5173
```

### 6️⃣ Open the App

Navigate to [http://localhost:5173](http://localhost:5173) in your browser. Sign up with an email and start chatting!

---

## 🔌 WebSocket Events

### Client → Server

| Event | Payload | Description |
|-------|---------|-------------|
| `send_message` | `{ conversation_id, content, client_message_id }` | 💬 Send a chat message |
| `mark_read` | `{ conversation_id, message_ids[] }` | 👁️ Mark messages as read |
| `typing` | `{ conversation_id, is_typing }` | ⌨️ Typing indicator |

### Server → Client

| Event | Payload | Description |
|-------|---------|-------------|
| `authenticated` | `{ userId }` | 🔐 WebSocket auth successful |
| `new_message` | Message object | 📨 New message received |
| `message_delivered` | `{ message_id, delivered_at }` | ✅ Message was delivered |
| `messages_read` | `{ message_ids[], read_at }` | 👁️ Messages were read |
| `pending_messages` | `{ messages[] }` | 📬 Undelivered messages on reconnect |
| `typing` | `{ conversation_id, user_id, is_typing }` | ⌨️ Someone is typing |
| `user_online` | `{ user_id }` | 🟢 User came online |
| `user_offline` | `{ user_id, last_seen }` | 🔴 User went offline |

### WebSocket Close Codes

| Code | Description |
|------|-------------|
| `4001` | Authentication failed |
| `4002` | Token expired — triggers client re-auth |

---

## 🔐 Authentication Flow

```
┌──────────┐     1. Login/Signup       ┌──────────┐
│  Client  │──────────────────────────►│ Supabase │
│          │◄──────────────────────────│   Auth   │
│          │     2. JWT access token   │          │
└────┬─────┘                           └──────────┘
     │
     │ 3. Connect: ws://host/ws?token=<jwt>
     ▼
┌──────────┐     4. Validate JWT        ┌──────────┐
│ NestJS   │──────────────────────────►│ Supabase │
│ WS Auth  │◄──────────────────────────│   Auth   │
│  Guard   │     5. Public key verify   │          │
└──────────┘                            └──────────┘
```

1. User signs up/logs in via Supabase Auth (email + password)
2. Frontend receives JWT access token
3. WebSocket connection includes JWT in query string: `ws://host/ws?token=<jwt>`
4. Backend validates JWT using Supabase public key
5. Unauthenticated connections are rejected with code `4001`/`4002`

---

## 🛡️ Security Features

- 🔐 JWT validation during WebSocket handshake
- 🆔 Sender ID verified against authenticated user
- 👥 Conversation membership checked before message send
- 🖥️ Server-controlled delivery/read status (never trust client)
- ✅ Input validation on all WebSocket payloads (`class-validator`)

---

## 🧩 Edge Cases Handled

| Scenario | Solution |
|----------|----------|
| 📡 Socket disconnect mid-send | Message persisted first; client retries; server deduplicates via `client_message_id` |
| 🔄 Page refresh | Reconnect WebSocket, fetch pending messages from DB |
| 📨 Duplicate delivery prevention | Track delivered message IDs in memory |
| 🪟 Multiple tabs | Support multiple connections per user via `Set<WebSocket>` |
| ⏰ Token expiry | Frontend detects close code `4002`, triggers re-auth flow |
| 📭 Offline messages | Messages stored with `status='sent'`, delivered on reconnect |

---

## 🌐 API Endpoints (REST)

### Auth (via Supabase Client)

| Action | Method |
|--------|--------|
| Signup | `supabase.auth.signUp()` |
| Login | `supabase.auth.signInWithPassword()` |
| Logout | `supabase.auth.signOut()` |

### Chat

| Method | Endpoint | Description |
|--------|----------|-------------|
| `GET` | `/chat/conversations` | 📋 List all conversations |
| `GET` | `/chat/conversations/:id` | 🔍 Get conversation details |
| `POST` | `/chat/conversations` | ➕ Create new conversation |
| `GET` | `/chat/conversations/:id/messages` | 💬 Get messages |
| `POST` | `/chat/messages` | ✉️ Send message (REST fallback) |
| `GET` | `/chat/users/search` | 🔎 Search users |

---

## 🤝 Contributing

Contributions are welcome! Here's how to get started:

1. **Fork** this repository
2. **Clone** your fork:
   ```bash
   git clone https://github.com/<your-username>/websockets.git
   ```
3. **Create a branch** for your feature:
   ```bash
   git checkout -b feat/my-feature
   ```
4. **Make your changes** and test locally
5. **Commit** with a clear message:
   ```bash
   git commit -m "feat: add message reactions"
   ```
6. **Push** and open a **Pull Request**:
   ```bash
   git push origin feat/my-feature
   ```

### Commit Convention

We follow [Conventional Commits](https://www.conventionalcommits.org/):

| Prefix | Use case |
|--------|----------|
| `feat:` | New feature |
| `fix:` | Bug fix |
| `docs:` | Documentation changes |
| `refactor:` | Code refactor (no behavior change) |
| `test:` | Adding or updating tests |
| `chore:` | Maintenance tasks |

---

## 📜 License

This project is licensed under the **MIT License**.

---

## 💡 Memory Hook

> *"WebSockets for transport, PostgreSQL for truth."*

The architecture ensures message durability by persisting to the database FIRST, then attempting WebSocket delivery. This guarantees no messages are lost, even during network issues or server restarts.
