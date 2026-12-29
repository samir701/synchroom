# SyncRoom — Database Design

## Overview

SyncRoom uses **PostgreSQL** managed by **Prisma 6 ORM** (`backend/prisma/schema.prisma`). This document describes the Phase 02 relational schema, including all models, enums, relationships, indexing/uniqueness strategies, referential integrity rules, and migration workflows.

No application APIs, auth flows, or real-time business logic are implemented in Phase 02.

## Entity-Relationship Diagram

```mermaid
erDiagram
    User ||--o| UserProfile : has
    User ||--o{ Room : owns
    User ||--o{ RoomMember : joins
    Room ||--o{ RoomMember : has_members
    Room ||--o{ QueueItem : has_queue
    User ||--o{ QueueItem : added_by
    Room ||--o| PlaybackState : has_playback_state
    User ||--o{ PlaybackState : updated_by
    Room ||--o{ ChatMessage : has_messages
    User ||--o{ ChatMessage : sends
    User ||--o{ UserFriend : requester
    User ||--o{ UserFriend : receiver
```

## Enums

| Enum | Values | Purpose |
| --- | --- | --- |
| `RoomRole` | `OWNER`, `MEMBER` | Distinguishes room owners from regular listeners |
| `PlaybackStatus` | `PLAYING`, `PAUSED`, `BUFFERING`, `ENDED` | Tracks authoritative room playback state |
| `FriendStatus` | `PENDING`, `ACCEPTED`, `BLOCKED` | Tracks status of directed friend relationships |

## Models

### `User` (`users`)
Stores internal SyncRoom user identity independently from Supabase Auth.
- `id`: UUID primary key (`@default(uuid())`)
- `supabaseId`: Unique external Supabase user ID (`supabase_id`)
- `email`: Unique email address
- `createdAt`, `updatedAt`: Automatic timestamps

### `UserProfile` (`user_profiles`)
One-to-one public profile for a `User`.
- `id`: UUID primary key
- `userId`: Unique foreign key to `users.id`
- `username`: Unique handle (`VARCHAR(32)`)
- `displayName`: Display name (`VARCHAR(64)`)
- `avatarUrl`: Optional URL
- `bio`: Optional bio (`VARCHAR(500)`)
- `createdAt`, `updatedAt`: Automatic timestamps

### `Room` (`rooms`)
Collaborative listening room.
- `id`: UUID primary key
- `name`: Room name (`VARCHAR(100)`)
- `code`: Unique invite/join code (`VARCHAR(16)`)
- `description`: Optional description (`VARCHAR(500)`)
- `ownerId`: Foreign key to `users.id`
- `isPrivate`: Boolean, default `true`
- `maxMembers`: Integer, default `50`
- `expiresAt`: Optional expiration timestamp
- `createdAt`, `updatedAt`: Automatic timestamps

### `RoomMember` (`room_members`)
Membership join table between `Room` and `User`.
- `id`: UUID primary key
- `roomId`: Foreign key to `rooms.id`
- `userId`: Foreign key to `users.id`
- `role`: `RoomRole`, default `MEMBER`
- `joinedAt`: Timestamp, default `now()`
- `lastActiveAt`: Optional timestamp

### `QueueItem` (`queue_items`)
YouTube track queued in a room.
- `id`: UUID primary key
- `roomId`: Foreign key to `rooms.id`
- `videoId`: YouTube video ID (`VARCHAR(32)`)
- `title`: Track title (`VARCHAR(255)`)
- `channelTitle`: Channel name (`VARCHAR(255)`)
- `thumbnailUrl`: Optional thumbnail URL
- `durationSeconds`: Optional duration in seconds
- `position`: Integer queue ordering index
- `addedById`: Foreign key to `users.id`
- `addedAt`: Timestamp, default `now()`

> **Rearranging note:** `(room_id, position)` has a composite unique constraint to prevent conflicting queue slots. Future reorder operations should execute inside a database transaction (e.g., shifting to temporary negative positions or offsets before writing final indices).

### `PlaybackState` (`playback_states`)
Authoritative server-side playback state (at most one per room).
- `id`: UUID primary key
- `roomId`: Unique foreign key to `rooms.id`
- `videoId`: Optional current YouTube video ID (`VARCHAR(32)`)
- `status`: `PlaybackStatus`, default `PAUSED`
- `positionSeconds`: Float, default `0`
- `serverTimestamp`: DateTime, default `now()`
- `version`: Monotonic integer version for optimistic concurrency / conflict resolution, default `0`
- `updatedById`: Nullable foreign key to `users.id`
- `updatedAt`: Automatic timestamp

### `ChatMessage` (`chat_messages`)
Room chat message designed for paginated history queries.
- `id`: UUID primary key
- `roomId`: Foreign key to `rooms.id`
- `senderId`: Foreign key to `users.id`
- `content`: Message body (`VARCHAR(2000)`)
- `createdAt`: Timestamp, default `now()`

### `UserFriend` (`user_friends`)
Directed friendship or block relationship between two users.
- `id`: UUID primary key
- `requesterId`: Foreign key to `users.id`
- `receiverId`: Foreign key to `users.id`
- `status`: `FriendStatus`, default `PENDING`
- `createdAt`, `updatedAt`: Automatic timestamps

A PostgreSQL `CHECK` constraint (`user_friends_no_self_friend`) is included in the initial migration SQL to reject rows where `requester_id = receiver_id`.

## Indexes & Uniqueness Strategy

- **`users`**: Unique on `supabase_id`, `email`
- **`user_profiles`**: Unique on `user_id`, `username`
- **`rooms`**: Unique on `code`; indexes on `owner_id`, `code`, `created_at`
- **`room_members`**: Composite unique on `(room_id, user_id)`; indexes on `room_id`, `user_id`
- **`queue_items`**: Composite unique on `(room_id, position)`; indexes on `room_id`, `position`, `added_by_id`
- **`playback_states`**: Unique on `room_id`; index on `updated_by_id`
- **`chat_messages`**: Indexes on `room_id`, `sender_id`, `created_at`, and composite `(room_id, created_at)` for cursor/offset pagination
- **`user_friends`**: Composite unique on `(requester_id, receiver_id)`; indexes on `requester_id`, `receiver_id`

## Referential Integrity & Deletion Policies

| Relation | `onDelete` | Rationale |
| --- | --- | --- |
| `UserProfile.user` | `Cascade` | A profile cannot exist without its owning user |
| `Room.owner` | `Restrict` | Room ownership must never silently transfer or be orphaned when a user is deleted; ownership must be transferred or the room deleted explicitly first |
| `RoomMember.room` | `Cascade` | Deleting a room removes all of its memberships |
| `RoomMember.user` | `Cascade` | Deleting a user removes their memberships |
| `QueueItem.room` | `Cascade` | Deleting a room removes its queued tracks |
| `QueueItem.addedBy` | `Cascade` | Deleting a user removes queue items they added without leaving orphaned foreign keys |
| `PlaybackState.room` | `Cascade` | Deleting a room removes its playback state |
| `PlaybackState.updatedBy` | `SetNull` | Deleting the user who last updated playback preserves the room's active playback state |
| `ChatMessage.room` | `Cascade` | Deleting a room removes its chat history |
| `ChatMessage.sender` | `Cascade` | Deleting a user removes their chat messages without leaving orphaned rows |
| `UserFriend.requester` | `Cascade` | Deleting either user removes the friendship record |
| `UserFriend.receiver` | `Cascade` | Deleting either user removes the friendship record |

## Database Setup & Migration Workflow

1. Copy `backend/.env.example` to `backend/.env` and configure valid PostgreSQL credentials for `DATABASE_URL` and `DIRECT_URL`.
2. Apply existing migrations to the target database:
   ```bash
   cd backend
   npx prisma migrate deploy
   ```
   For local development databases:
   ```bash
   npx prisma migrate dev
   ```
3. Regenerate Prisma Client after schema changes:
   ```bash
   npm run prisma:generate
   ```
4. Format and validate schema changes before committing:
   ```bash
   npm run prisma:format
   npm run prisma:validate
   ```

## Creating Future Migrations

When modifying `backend/prisma/schema.prisma` with a live development database:

```bash
cd backend
npm run prisma:format
npm run prisma:validate
npx prisma migrate dev --name <descriptive_migration_name>
npm run prisma:generate
```

When a live database is unavailable, generate reviewable migration SQL offline using:

```bash
npx prisma migrate diff --from-schema-datamodel prisma/schema.prisma --to-schema-datamodel <next_schema> --script
```
