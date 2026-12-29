import fs from 'fs';
import path from 'path';
import { describe, it, expect } from 'vitest';
import {
  Prisma,
  RoomRole,
  PlaybackStatus,
  FriendStatus,
} from '@prisma/client';

describe('SyncRoom Database Schema — Phase 02', () => {
  const schemaPath = path.resolve(__dirname, '../prisma/schema.prisma');
  const schemaContent = fs.readFileSync(schemaPath, 'utf-8');

  const migrationPath = path.resolve(
    __dirname,
    '../prisma/migrations/20261228054100_init_syncroom_database/migration.sql',
  );
  const migrationSql = fs.readFileSync(migrationPath, 'utf-8');

  it('defines all eight required Prisma models', () => {
    const modelNames = Prisma.dmmf.datamodel.models.map((m) => m.name);

    expect(modelNames).toEqual(
      expect.arrayContaining([
        'User',
        'UserProfile',
        'Room',
        'RoomMember',
        'QueueItem',
        'PlaybackState',
        'ChatMessage',
        'UserFriend',
      ]),
    );
    expect(modelNames).toHaveLength(8);
  });

  it('defines all required enums with exact values', () => {
    expect(Object.values(RoomRole)).toEqual(['OWNER', 'MEMBER']);
    expect(Object.values(PlaybackStatus)).toEqual([
      'PLAYING',
      'PAUSED',
      'BUFFERING',
      'ENDED',
    ]);
    expect(Object.values(FriendStatus)).toEqual(['PENDING', 'ACCEPTED', 'BLOCKED']);
  });

  it('configures required unique constraints and indexes in schema and migration SQL', () => {
    expect(migrationSql).toContain('CREATE UNIQUE INDEX "users_supabase_id_key"');
    expect(migrationSql).toContain('CREATE UNIQUE INDEX "users_email_key"');
    expect(migrationSql).toContain('CREATE UNIQUE INDEX "user_profiles_user_id_key"');
    expect(migrationSql).toContain('CREATE UNIQUE INDEX "user_profiles_username_key"');
    expect(migrationSql).toContain('CREATE UNIQUE INDEX "rooms_code_key"');
    expect(migrationSql).toContain('CREATE INDEX "rooms_owner_id_idx"');
    expect(migrationSql).toContain('CREATE INDEX "rooms_code_idx"');
    expect(migrationSql).toContain('CREATE INDEX "rooms_created_at_idx"');
    expect(migrationSql).toContain(
      'CREATE UNIQUE INDEX "room_members_room_id_user_id_key"',
    );
    expect(migrationSql).toContain(
      'CREATE UNIQUE INDEX "queue_items_room_id_position_key"',
    );
    expect(migrationSql).toContain('CREATE UNIQUE INDEX "playback_states_room_id_key"');
    expect(migrationSql).toContain(
      'CREATE INDEX "chat_messages_room_id_created_at_idx"',
    );
    expect(migrationSql).toContain(
      'CREATE UNIQUE INDEX "user_friends_requester_id_receiver_id_key"',
    );
  });

  it('enforces self-friendship prevention CHECK constraint in migration SQL', () => {
    expect(migrationSql).toContain('user_friends_no_self_friend');
    expect(migrationSql).toContain('CHECK ("requester_id" <> "receiver_id")');
  });

  it('uses PostgreSQL provider with DATABASE_URL and DIRECT_URL', () => {
    expect(schemaContent).toContain('provider  = "postgresql"');
    expect(schemaContent).toContain('url       = env("DATABASE_URL")');
    expect(schemaContent).toContain('directUrl = env("DIRECT_URL")');
  });

  it('enforces expected referential integrity foreign keys', () => {
    expect(migrationSql).toContain(
      'FOREIGN KEY ("owner_id") REFERENCES "users"("id") ON DELETE RESTRICT',
    );
    expect(migrationSql).toContain(
      'FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE',
    );
    expect(migrationSql).toContain(
      'FOREIGN KEY ("updated_by_id") REFERENCES "users"("id") ON DELETE SET NULL',
    );
    expect(migrationSql).toContain(
      'FOREIGN KEY ("requester_id") REFERENCES "users"("id") ON DELETE CASCADE',
    );
    expect(migrationSql).toContain(
      'FOREIGN KEY ("receiver_id") REFERENCES "users"("id") ON DELETE CASCADE',
    );
  });
});
