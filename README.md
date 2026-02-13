# Real-Time Chat Application

A production-grade real-time chat application using **Native WebSockets**, **NestJS**, **React**, and **Supabase**.

## Architecture Overview

```
┌─────────────────┐     WebSocket      ┌─────────────────┐     PostgreSQL     ┌─────────────────┐
│   React App     │◄──────────────────►│  NestJS Backend │◄──────────────────►│    Supabase     │
│   (Frontend)    │    (JWT Auth)      │   (WS Gateway)  │    (Source of     │   (Database +   │
│                 │                    │                 │      Truth)       │      Auth)      │
└─────────────────┘                    └─────────────────┘                    └─────────────────┘
```

### Key Design Decisions

1. **Native WebSockets**: Using `@nestjs/platform-ws` for real-time transport (NO Firebase, NO Socket.IO, NO Supabase Realtime)
2. **Database as Source of Truth**: Messages are persisted to PostgreSQL BEFORE WebSocket delivery
3. **Supabase Auth**: Email + password authentication with JWT tokens
4. **In-Memory Presence**: Connection tracking via `Map<userId, Set<WebSocket>>`
5. **Message State Machine**: `SENT → DELIVERED → READ` with server-controlled transitions

## Message Delivery Flow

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

## Database Schema

### Tables

| Table | Purpose |
|-------|---------|
| `profiles` | User profiles (extends auth.users) |
| `conversations` | Chat rooms/conversations |
| `conversation_participants` | Many-to-many: users ↔ conversations |
| `messages` | Chat messages with delivery status |

### Message Status

| Status | Description |
|--------|-------------|
| `sent` | Message persisted to database |
| `delivered` | Recipient received via WebSocket |
| `read` | Recipient viewed the conversation |

## Tech Stack

### Frontend
- React 18 + TypeScript
- Vite (build tool)
- TailwindCSS (styling)
- Lucide React (icons)
- Supabase JS SDK (auth only)
- Native WebSocket API

### Backend
- NestJS + TypeScript
- Native WebSockets (`@nestjs/platform-ws`)
- Supabase JS SDK (database + auth validation)

### Database
- PostgreSQL (via Supabase)
- Supabase Auth (email + password)

## Project Structure

```
websockets/
├── frontend/                 # React application
│   ├── src/
│   │   ├── contexts/        # React contexts (Auth)
│   │   ├── hooks/           # Custom hooks (useWebSocket)
│   │   ├── lib/             # Supabase client
│   │   ├── pages/           # Page components
│   │   ├── types/           # TypeScript types
│   │   ├── App.tsx          # Main app with routing
│   │   └── main.tsx         # Entry point
│   └── .env.example
│
├── backend/                  # NestJS application
│   ├── src/
│   │   ├── auth/            # Auth module + guards
│   │   ├── chat/            # Chat module (gateway + service)
│   │   ├── presence/        # Presence module
│   │   ├── supabase/        # Supabase service
│   │   ├── types/           # WebSocket types
│   │   └── main.ts          # Entry point
│   └── .env.example
│
└── README.md
```

## Getting Started

### Prerequisites
- Node.js 18+
- npm or yarn
- Supabase project

### 1. Clone and Install

```bash
# Frontend
cd frontend
npm install

# Backend
cd ../backend
npm install
```

### 2. Environment Setup

Copy `.env.example` files and fill in your Supabase credentials:

```bash
# Frontend
cp frontend/.env.example frontend/.env

# Backend
cp backend/.env.example backend/.env
```

### 3. Start the Applications

```bash
# Terminal 1 - Backend
cd backend
npm run start:dev

# Terminal 2 - Frontend
cd frontend
npm run dev
```

### 4. Access the Application

- Frontend: http://localhost:5173
- Backend API: http://localhost:3001
- WebSocket: ws://localhost:3001/ws

## WebSocket Events

### Client → Server

| Event | Payload | Description |
|-------|---------|-------------|
| `send_message` | `{ conversation_id, content, client_message_id }` | Send a chat message |
| `mark_read` | `{ conversation_id, message_ids[] }` | Mark messages as read |
| `typing` | `{ conversation_id, is_typing }` | Typing indicator |

### Server → Client

| Event | Payload | Description |
|-------|---------|-------------|
| `authenticated` | `{ userId }` | WebSocket auth successful |
| `new_message` | Message object | New message received |
| `message_delivered` | `{ message_id, delivered_at }` | Message was delivered |
| `messages_read` | `{ message_ids[], read_at }` | Messages were read |
| `pending_messages` | `{ messages[] }` | Undelivered messages on reconnect |
| `typing` | `{ conversation_id, user_id, is_typing }` | Someone is typing |
| `user_online` | `{ user_id }` | User came online |
| `user_offline` | `{ user_id, last_seen }` | User went offline |

## Authentication Flow

1. User signs up/logs in via Supabase Auth (email + password)
2. Frontend receives JWT access token
3. WebSocket connection includes JWT in query string: `ws://host/ws?token=JWT`
4. Backend validates JWT using Supabase public key
5. Unauthenticated connections are rejected with code 4001/4002

## Security Features

- JWT validation during WebSocket handshake
- Sender ID verified against authenticated user
- Conversation membership checked before message send
- Server-controlled delivery/read status (never trust client)
- Input validation on all WebSocket payloads

## Edge Cases Handled

1. **Socket Disconnect Mid-Send**: Message already persisted; client retries; server deduplicates via `client_message_id`
2. **Page Refresh**: Reconnect WebSocket, fetch pending messages from DB
3. **Duplicate Delivery Prevention**: Track delivered message IDs in memory
4. **Multiple Tabs**: Support multiple connections per user via `Set<WebSocket>`
5. **Token Expiry**: Frontend detects close code 4002, triggers re-auth flow
6. **Offline Messages**: Messages stored with `status='sent'`, delivered on reconnect

## API Endpoints (REST)

### Auth (via Supabase Client)
- Signup: `supabase.auth.signUp()`
- Login: `supabase.auth.signInWithPassword()`
- Logout: `supabase.auth.signOut()`

### Chat
| Method | Endpoint | Description |
|--------|----------|-------------|
| GET | `/chat/conversations` | List all conversations |
| GET | `/chat/conversations/:id` | Get conversation details |
| POST | `/chat/conversations` | Create new conversation |
| GET | `/chat/conversations/:id/messages` | Get messages |
| POST | `/chat/messages` | Send message (REST fallback) |
| GET | `/chat/users/search` | Search users |

## Memory Hook

> "WebSockets for transport, PostgreSQL for truth."

The architecture ensures message durability by persisting to the database FIRST, then attempting WebSocket delivery. This guarantees no messages are lost, even during network issues or server restarts.
